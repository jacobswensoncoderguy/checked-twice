-- Messages the board's owner schedules: once, every day, on certain days of the week, or every year, plus a daily forecast.
-- Adds its own tables, functions, cron job and RPC, and changes none of the others. Safe to run twice.
-- Remove with: select cron.unschedule('vestaboard-plans'); drop function public.board_plans(jsonb), private.board_plans(jsonb);
--   drop table vestaboard.plans, vestaboard.weather; drop function vestaboard.plan_tick(timestamptz), vestaboard.weather_step(boolean), vestaboard.weather_draw(timestamptz), vestaboard.pickup_holiday(date);
create table if not exists vestaboard.plans(id bigint generated always as identity primary key,
  kind text not null default 'text' check (kind in ('text','weather')),
  label text not null, f text not null default '', n text not null default '',
  txt text, edge text not null default '',                          -- what was typed, so it can be edited; null for a picture or a saved message
  repeat text not null check (repeat in ('once','day','week','year')),
  day date, days int[] not null default '{}', at time not null,     -- days: 0 is Sunday
  pickup boolean not null default false,                            -- the evening before trash pickup, which a holiday pushes back a day
  is_on boolean not null default true, next_at timestamptz,
  last_at timestamptz, missed text, box bigint, made_at timestamptz not null default now(),
  check (repeat not in ('once','year') or day is not null), check (repeat <> 'week' or cardinality(days) > 0), check (not pickup or repeat = 'week'));
create table if not exists vestaboard.weather(one boolean primary key default true check(one), place text not null, url text not null,
  periods jsonb, at timestamptz, asked_at timestamptz, req bigint, error text);
alter table vestaboard.plans enable row level security;
alter table vestaboard.weather enable row level security;
revoke all on vestaboard.plans, vestaboard.weather from public, anon, authenticated;

-- The six holidays that delay pickup by a day for the rest of their week. One on a weekend changes nothing.
create or replace function vestaboard.pickup_holiday(d date) returns boolean language sql immutable set search_path='' as $$
  select extract(isodow from d) < 6 and (to_char(d,'MM-DD') in ('01-01','07-04','12-25')
    or (extract(isodow from d) = 1 and extract(month from d) = 5 and extract(day from d) > 24)
    or (extract(isodow from d) = 1 and extract(month from d) = 9 and extract(day from d) < 8)
    or (extract(isodow from d) = 4 and extract(month from d) = 11 and extract(day from d) between 22 and 28)) $$;

-- The first time a plan is due after p_after. Clock times are Boise's, so daylight saving never moves them.
create or replace function vestaboard.plan_next(p vestaboard.plans, p_after timestamptz) returns timestamptz language sql stable set search_path='' as $$
  select min(t) from (
    select (d + case when p.pickup and exists (select 1 from generate_series(date_trunc('week', d + 1), d + 1, interval '1 day') h
        where vestaboard.pickup_holiday(h::date)) then 1 else 0 end + p.at) at time zone 'America/Boise' t
    from (
      select p.day d where p.repeat = 'once'
      union all select (p.day + make_interval(years => y))::date from generate_series(0, 200) y where p.repeat = 'year'
      union all select (p_after at time zone 'America/Boise')::date + i from generate_series(-2, 9) i where p.repeat in ('day','week')
    ) x where p.repeat <> 'week' or extract(dow from d)::int = any(p.days)
  ) y where t > p_after $$;

-- The day's forecast as board text: f for six rows, n for three. Null when there is none, or it is over six hours old.
create or replace function vestaboard.weather_draw(p_now timestamptz default now()) returns jsonb language plpgsql stable set search_path='' as $$
declare w vestaboard.weather; d jsonb; low text; s text; a text[]; b text[]; hi text; wet text; pct int; head text;
begin
  select * into w from vestaboard.weather;
  if w.at is null or w.at < p_now - interval '6 hours' then return null; end if;
  select e into d from jsonb_array_elements(w.periods) e where (e->>'isDaytime')::boolean and (e->>'endTime')::timestamptz > p_now order by (e->>'startTime')::timestamptz limit 1;
  if d is null then return null; end if;
  select e->>'temperature' into low from jsonb_array_elements(w.periods) e where not (e->>'isDaytime')::boolean and (e->>'startTime')::timestamptz > (d->>'startTime')::timestamptz order by (e->>'startTime')::timestamptz limit 1;
  head := upper(w.place) || case when ((d->>'startTime')::timestamptz at time zone 'America/Boise')::date = (p_now at time zone 'America/Boise')::date then ' TODAY' else ' TOMORROW' end;
  hi := 'HIGH ' || (d->>'temperature') || coalesce(' LOW ' || low, '');
  s := vestaboard.board_text(d->>'shortForecast');
  a := coalesce(vestaboard.wrap(s, 22, 2), vestaboard.wrap(split_part(s, ' THEN ', 1), 22, 2), '{}');
  b := coalesce(vestaboard.wrap(s, 15, 1), vestaboard.wrap(split_part(s, ' THEN ', 1), 15, 1));
  pct := round(coalesce((d->'probabilityOfPrecipitation'->>'value')::numeric, 0) / 10) * 10;
  wet := case when s ~ 'SNOW' and s ~ 'RAIN|SHOWERS' and s !~ '^[^R]*SNOW SHOWERS[^R]*$' then 'RAIN OR SNOW ' when s ~ 'SNOW|FLURRIES' then 'SNOW ' else 'RAIN ' end || pct || '%';
  return jsonb_build_object('f', array_to_string(array[head, '', hi] || a || case when pct >= 20 then array[wet] else '{}' end, '|'),
    'n', array_to_string(array[case when b is null or pct < 20 then head end, hi, b[1], case when pct >= 20 then replace(wet, ' OR ', '/') end], '|'));
end $$;

-- Takes the forecast that came back, and asks for a new one at most every five minutes.
create or replace function vestaboard.weather_step(p_ask boolean) returns void language plpgsql set search_path='' as $$
declare w vestaboard.weather; r record;
begin
  select * into w from vestaboard.weather for update;
  if not found then return; end if;
  if w.req is not null then
    select h.status_code, h.content into r from net._http_response h where h.id = w.req;
    if found then
      begin
        if r.status_code is distinct from 200 then raise exception 'answered %', coalesce(r.status_code::text, 'nothing'); end if;
        if jsonb_array_length(r.content::jsonb->'properties'->'periods') is null then raise exception 'no forecast in the answer'; end if;
        update vestaboard.weather set periods = r.content::jsonb->'properties'->'periods', at = asked_at, req = null, error = null where one;
      exception when others then
        update vestaboard.weather set req = null, error = left(sqlerrm, 200) where one;
      end;
    end if;
  end if;
  if p_ask then
    update vestaboard.weather set asked_at = now(), req = net.http_get(url := url, headers := '{"User-Agent":"home display board","Accept":"application/geo+json"}'::jsonb, timeout_milliseconds := 20000)
      where one and coalesce(asked_at < now() - interval '5 minutes', true) and coalesce(at < now() - interval '45 minutes', true);
  end if;
end $$;

-- Runs every minute. A plan that can't go up on time waits up to two hours for a pause, another message or a gap in the lineup, then counts as missed.
create or replace function vestaboard.plan_tick(p_now timestamptz default now()) returns void language plpgsql set search_path='' as $$
declare p vestaboard.plans; c vestaboard.config; last vestaboard.outbox; slot timestamptz; slot_kind text; w jsonb; why text; was bigint; v_box bigint;
begin
  perform vestaboard.weather_step(exists (select 1 from vestaboard.plans where kind = 'weather' and is_on and next_at < p_now + interval '20 minutes'));
  select * into c from vestaboard.config;
  for p in select * from vestaboard.plans where is_on and next_at <= p_now order by next_at, id for update skip locked loop
    select * into last from vestaboard.outbox order by id desc limit 1;
    slot := null; slot_kind := null;
    if c.running then
      select x.at, m.kind into slot, slot_kind from vestaboard.schedule x join vestaboard.messages m on m.id = x.msg where x.status = 'waiting' order by x.at limit 1;
    end if;
    why := case
      when greatest(c.hold_until, c.pause_until) > p_now then 'The board was paused or busy.'
      when slot < p_now + interval '5 minutes' or (slot_kind = 'answer' and slot < p_now + interval '15 minutes') then 'The lineup had no gap.'
      when last.created_at > p_now - case when last.source in ('schedule','plan') then interval '3 minutes' else interval '50 seconds' end then 'Another message had just gone up.'
      when (select answer_at from vestaboard.feed_cfg where answer_id is not null) > p_now - interval '2 minutes' then 'A trivia answer was due.' end;
    if why is null and p.kind = 'weather' then
      w := vestaboard.weather_draw(p_now);
      if w is null then why := 'No forecast came back.'; end if;
      p.f := w->>'f'; p.n := w->>'n';
    end if;
    if p.next_at < p_now - interval '2 hours' then
      update vestaboard.plans set missed = coalesce(why, 'The board was not reachable.'), last_at = p.next_at, box = null,
        next_at = vestaboard.plan_next(p, p_now), is_on = p.repeat <> 'once' where id = p.id;
      continue;
    end if;
    continue when why is not null;
    was := coalesce(last.id, 0);
    perform vestaboard.push(p.label, 'plan', p.f, p.n);
    -- push() drops a message when a pause started this very second; the plan then stays due
    select max(id) into v_box from vestaboard.outbox where id > was and source = 'plan';
    continue when v_box is null;
    update vestaboard.plans set missed = null, last_at = p_now, box = v_box, next_at = vestaboard.plan_next(p, p_now), is_on = p.repeat <> 'once' where id = p.id;
    update vestaboard.config set hold_until = greatest(hold_until, p_now + interval '4 minutes') where one;
    return;
  end loop;
end $$;

-- The app's way in, for the app admin only.
create or replace function private.board_plans(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare r vestaboard.plans; old vestaboard.plans; what text := p->>'do';
begin
  if not exists (select 1 from private.app_admins where user_id = (select auth.uid())) then raise exception 'not allowed' using errcode='42501'; end if;
  if what in ('save','on') then
    if p ? 'id' then
      select * into old from vestaboard.plans where id = (p->>'id')::bigint for update;
      if not found then raise exception 'That message is not scheduled any more.'; end if;
    elsif (select count(*) from vestaboard.plans) >= 100 then raise exception 'That is 100 scheduled messages. Delete one first.'; end if;
  end if;
  if what = 'save' then
    r := old;
    r.kind := coalesce(p->>'kind','text'); r.label := left(btrim(p->>'label'),60); r.f := left(coalesce(p->>'f',''),200); r.n := left(coalesce(p->>'n',''),80);
    r.txt := left(p->>'txt',300); r.edge := left(coalesce(p->>'edge',''),2); r.repeat := p->>'repeat'; r.at := (p->>'at')::time;
    r.day := case when r.repeat in ('once','year') then (p->>'day')::date end;
    r.days := case when r.repeat = 'week' then array(select distinct e::int from jsonb_array_elements_text(p->'days') e where e::int between 0 and 6 order by 1) else '{}' end;
    r.pickup := r.repeat = 'week' and coalesce((p->>'pickup')::boolean, false);
    if r.kind = 'text' and btrim(translate(r.f || r.n, '|', '')) = '' then raise exception 'Write a message first.'; end if;
    if r.repeat = 'week' and cardinality(r.days) = 0 then raise exception 'Pick at least one day.'; end if;
    if r.at is null or (r.repeat in ('once','year') and r.day is null) then raise exception 'Pick a date and a time.'; end if;
    r.next_at := vestaboard.plan_next(r, now());
    if r.next_at is null then raise exception 'That time has already passed.'; end if;
    if old.id is null then
      insert into vestaboard.plans(kind,label,f,n,txt,edge,repeat,day,days,at,pickup,next_at) values (r.kind,r.label,r.f,r.n,r.txt,r.edge,r.repeat,r.day,r.days,r.at,r.pickup,r.next_at);
    else
      -- a one-time message that already ran comes back on with its new date; one switched off by hand stays off
      update vestaboard.plans set kind=r.kind, label=r.label, f=r.f, n=r.n, txt=r.txt, edge=r.edge, repeat=r.repeat, day=r.day, days=r.days, at=r.at, pickup=r.pickup, next_at=r.next_at,
        is_on = old.is_on or old.next_at is null, missed=null where id = old.id;
    end if;
  elsif what = 'on' then
    r := old; r.next_at := vestaboard.plan_next(old, now());
    if (p->>'on')::boolean and r.next_at is null then raise exception 'That time has already passed. Edit it to pick a new one.'; end if;
    update vestaboard.plans set is_on = (p->>'on')::boolean, next_at = r.next_at, missed = null where id = old.id;
  elsif what = 'del' then delete from vestaboard.plans where id = (p->>'id')::bigint;
  end if;
  perform vestaboard.weather_step(true);
  return jsonb_build_object('weather', (select jsonb_build_object('place', place, 'error', error) || coalesce(vestaboard.weather_draw(), '{}') from vestaboard.weather),
    'plans', coalesce((select jsonb_agg(to_jsonb(x) - 'box' - 'made_at' || jsonb_build_object('at', to_char(x.at,'HH24:MI'), 'failed', o.detail) order by x.is_on desc, x.next_at, x.id)
      from vestaboard.plans x left join vestaboard.outbox o on o.id = x.box and o.status = 'failed'), '[]'));
end $$;
create or replace function public.board_plans(p jsonb default '{}') returns jsonb language sql set search_path='' as $$ select private.board_plans(p); $$;
revoke all on all functions in schema vestaboard from public, anon, authenticated;
revoke all on function private.board_plans(jsonb), public.board_plans(jsonb) from public, anon;
grant execute on function private.board_plans(jsonb), public.board_plans(jsonb) to authenticated;
-- After the lineup (second 0) and the feeds (second 5), so it sees what they just sent.
select cron.schedule('vestaboard-plans','* * * * *','select pg_sleep(10); select vestaboard.plan_tick()');
