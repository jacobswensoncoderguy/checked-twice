-- Calendar reminders on the board, two hours and one hour before each timed event.
-- The edge function board-calendar refreshes vestaboard.cal_event every five minutes; the reminder itself is timed here, every minute,
-- so a slow or failed refresh does not delay it. Whose calendar it is lives only in vestaboard.cal: this repo is public.
-- Undo: supabase/rollback/20270101_board_calendar.sql
create table vestaboard.cal(one boolean primary key default true check(one), running boolean not null default true, name text not null default '',
  quiet_from time not null default '22:00', quiet_to time not null default '06:00', checked_at timestamptz, error text);
insert into vestaboard.cal default values;
create table vestaboard.cal_event(uid text, at timestamptz, title text not null, place text not null default '', primary key(uid, at));
create table vestaboard.cal_shown(uid text, at timestamptz, lead int, shown_at timestamptz not null default now(), primary key(uid, at, lead));

create function vestaboard.cal_store(p jsonb) returns void language sql as $$
  delete from vestaboard.cal_event;
  insert into vestaboard.cal_event select x->>'uid', (x->>'at')::timestamptz, x->>'title', coalesce(x->>'place','') from jsonb_array_elements(p) x on conflict do nothing;
$$;

-- Puts up whatever is due. A reminder waits up to 30 minutes while something sent by hand, or an email, is on the board.
create function vestaboard.cal_tick() returns void language plpgsql as $$
declare c vestaboard.cal; b vestaboard.config; due record; t time := (now() at time zone 'America/Boise')::time; edge text; f text; who text;
begin
  select * into c from vestaboard.cal; select * into b from vestaboard.config;
  if not c.running then return; end if;
  if extract(minute from now())::int % 5 = 0 then
    perform net.http_post(url:=replace(b.url,'/vestaboard','/board-calendar'), body:='{}'::jsonb,
      headers:=jsonb_build_object('Content-Type','application/json','x-board-key',b.key), timeout_milliseconds:=60000);
  end if;
  if coalesce(b.hold_until > now(), false) or t >= c.quiet_from or t < c.quiet_to then return; end if;
  with x as (
    select e.*, l.lead from vestaboard.cal_event e cross join (values (120),(60)) l(lead)
    where now() >= e.at - make_interval(mins => l.lead) and now() < e.at - make_interval(mins => l.lead - 30)
      and not exists (select 1 from vestaboard.cal_shown s where s.uid=e.uid and s.at=e.at and s.lead=l.lead)
  ), mark as (insert into vestaboard.cal_shown(uid,at,lead) select uid,at,lead from x)
  select count(*) n, min(lead) lead, min(at) at, min(title) title, min(place) place,
    string_agg(left(to_char(at at time zone 'America/Boise','FMHH12:MI') || ' ' || replace(title,'|',' '), 22), '|' order by at, title) list,
    (array_agg(left(to_char(at at time zone 'America/Boise','FMHH12:MI') || ' ' || replace(title,'|',' '), 22) order by at, title))[1:3] top
    into due from x;
  if due.n = 0 then return; end if;
  who := upper(c.name);
  edge := repeat(case when due.lead = 60 then 'r' else 'y' end, 22);
  if due.n = 1 then
    f := concat_ws('|', edge, btrim(who || ' AT ') || ' ' || to_char(due.at at time zone 'America/Boise','FMHH12:MI AM'), due.title, nullif(due.place,''), edge);
  else
    f := concat_ws('|', edge, btrim('COMING UP ' || case when who <> '' then 'FOR ' || who else '' end), array_to_string(due.top,'|'), edge);
  end if;
  perform vestaboard.push('Calendar reminder', 'calendar', f,
    concat_ws('|', left(who,15), to_char(due.at at time zone 'America/Boise','FMHH12:MI AM'), left(split_part(due.title,'|',1),15)));
  update vestaboard.config set hold_until = greatest(hold_until, now() + interval '3 minutes');
exception when others then
  update vestaboard.cal set error = left('Reminder: ' || sqlerrm, 200);
end $$;
revoke all on all tables in schema vestaboard from public, anon, authenticated;
revoke all on all functions in schema vestaboard from public, anon, authenticated;
-- One job, reminder first, so the lineup sees the hold and does not cover it in the same minute.
select cron.schedule('vestaboard-tick','* * * * *','select vestaboard.cal_tick(); select vestaboard.tick()');
