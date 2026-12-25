-- Supabase refuses any UPDATE or DELETE without a WHERE when it comes from the app (safeupdate, loaded for the authenticator role).
-- Every board statement now names its row. Also adds 'extend', which adds time to a running pause. Safe to run twice.
create or replace function vestaboard.tick() returns void language plpgsql as $$
declare s record; c vestaboard.config; prev text;
begin
  select * into c from vestaboard.config;
  if c.later is not null and not coalesce(greatest(c.hold_until, c.pause_until) > now(), false) then
    update vestaboard.config set later = null, hold_until = now() + interval '4 minutes' where one returning hold_until into c.hold_until;
    perform vestaboard.push(c.later->>'label', 'mail', c.later->>'f', '');
  end if;
  update vestaboard.schedule set status='missed' where status='waiting' and at < now()-interval '3 minutes';
  for s in select x.at, m.* from vestaboard.schedule x join vestaboard.messages m on m.id=x.msg
           where x.status='waiting' and x.at<=now() order by x.at limit 1 loop
    select status into prev from vestaboard.schedule where at<s.at order by at desc limit 1;
    if not c.running or coalesce(c.hold_until>now(),false) or (s.kind='answer' and prev is distinct from 'sent') then
      update vestaboard.schedule set status='skipped' where at=s.at;
    else
      update vestaboard.schedule set status='sent' where at=s.at;
      perform vestaboard.push(s.title,'schedule',s.f,s.n);
    end if;
  end loop;
end $$;

create or replace function vestaboard.mail_add(p_id text, p_sender text, p_subject text, p_at timestamptz, p_body text, p_show boolean default true) returns text language plpgsql as $$
declare who text; pg jsonb; note jsonb;
begin
  select name into who from vestaboard.mail_from where address = lower(btrim(p_sender));
  if who is null then return 'refused: sender is not on the list'; end if;
  pg := vestaboard.mail_pages(p_body);
  if jsonb_array_length(pg) = 0 then return 'nothing to show'; end if;
  insert into vestaboard.mail values (p_id, who, p_subject, p_at, p_body, pg) on conflict do nothing;
  if not found then return 'already here'; end if;
  if not p_show then return 'filed'; end if;
  note := jsonb_build_object('label', left(who || ': new email', 60), 'f', concat_ws('|', repeat('y', 22), 'NEW EMAIL FROM',
    left(upper(who), 16) || case when (p_at at time zone 'America/Boise')::date = (now() at time zone 'America/Boise')::date then ' TODAY' else '' end,
    'READ IT?', 'SCAN THE CARD', repeat('y', 22)));
  update vestaboard.config set later = note where pause_until > now();
  if found then return 'announced when the pause ends'; end if;
  update vestaboard.config set hold_until = greatest(hold_until, now() + interval '4 minutes') where one;
  update vestaboard.reader set playing = false where one;
  perform vestaboard.push(note->>'label', 'mail', note->>'f', '');
  return 'announced';
end $$;

create or replace function vestaboard.api(action text, p text default 'e30=') returns jsonb language plpgsql as $$
declare j jsonb := convert_from(decode(p,'base64'),'UTF8')::jsonb; m vestaboard.messages; c vestaboard.config;
begin
  if action='send' then
    select * into strict m from vestaboard.messages where id=j->>'id';
    perform vestaboard.push(m.title,'remote',m.f,m.n);
  elsif action='text' then
    perform vestaboard.push(left(j->>'label',60),'remote',left(j->>'f',200),left(j->>'n',80));
  elsif action='run' then update vestaboard.config set running=(j->>'on')::boolean where one;
  elsif action='size' then update vestaboard.config set rows=(j->>'rows')::int, cols=case when (j->>'rows')::int=6 then 22 else 15 end where one;
  elsif action='pause' then
    if coalesce((j->>'minutes')::int not in (10,30,60,90,120), true) then raise exception 'Pick 10, 30, 60, 90 or 120 minutes.'; end if;
    perform vestaboard.mail_do('mail_pause','{}');
    update vestaboard.config set pause_until=now()+make_interval(mins=>(j->>'minutes')::int), hold_until=now()+make_interval(mins=>(j->>'minutes')::int) where one;
  elsif action='extend' then
    if coalesce((j->>'minutes')::int not in (10,30,60,90,120), true) then raise exception 'Pick 10, 30, 60, 90 or 120 minutes.'; end if;
    update vestaboard.config set pause_until=pause_until+make_interval(mins=>(j->>'minutes')::int),
      hold_until=greatest(hold_until, pause_until+make_interval(mins=>(j->>'minutes')::int)) where one and pause_until > now();
    if not found then raise exception 'The pause already ended.'; end if;
  elsif action='resume' then
    update vestaboard.config set pause_until=null,
      hold_until=case when (select playing from vestaboard.reader) then now()+interval '3 minutes' end where pause_until is not null;
  end if;
  if action in('send','text') then update vestaboard.config set hold_until=greatest(hold_until, now()+interval '4 minutes') where one; end if;
  -- ask the board what it shows, at most every 20 seconds and only while the app is open
  update vestaboard.config set live_asked=now() where live_asked is null or live_asked < now()-interval '20 seconds' returning * into c;
  if found then
    perform net.http_post(url:=replace(c.url,'/vestaboard','/board-now'), body:='{}'::jsonb,
      headers:=jsonb_build_object('Content-Type','application/json','x-board-key',c.key), timeout_milliseconds:=20000);
  end if;
  select * into c from vestaboard.config;
  return jsonb_build_object(
    'running',c.running, 'rows',c.rows, 'paused',case when c.pause_until>now() then c.pause_until end, 'live',c.live, 'extend',true,
    'last',(select to_jsonb(o)-'n'-'f'||jsonb_build_object('f',o.f,'n',o.n) from vestaboard.outbox o order by id desc limit 1),
    'shown',(select jsonb_build_object('label',label,'f',f,'n',n,'at',sent_at) from vestaboard.outbox where status='sent' order by id desc limit 1),
    'day',(select jsonb_agg(jsonb_build_object('at',at,'id',msg,'s',status) order by at) from vestaboard.schedule));
end $$;

create or replace function vestaboard.mail_do(p_do text, p jsonb) returns void language plpgsql as $$
declare r vestaboard.reader; pages jsonb; to_page int;
begin
  select * into r from vestaboard.reader for update;
  if p_do = 'mail_speed' then
    update vestaboard.reader set secs = (p->>'secs')::int where one;
    if r.playing then perform vestaboard.mail_job(); end if;
    return;
  elsif p_do = 'mail_play' then
    if not exists (select 1 from vestaboard.mail where id = p->>'id') then raise exception 'That email is not here any more.'; end if;
    r.mail := p->>'id'; to_page := 0;
  elsif p_do = 'mail_pause' then
    update vestaboard.reader set playing = false where one; return;
  else
    select m.pages into pages from vestaboard.mail m where id = r.mail;
    if pages is null then return; end if;
    to_page := case p_do when 'mail_resume' then r.page when 'mail_back' then greatest(r.page - 2, 0)
      when 'mail_skip' then (select min(i)::int - 1 from jsonb_array_elements(pages) with ordinality e(v, i) where i > r.page and (v->>'s')::boolean) end;
    if to_page is null or to_page >= jsonb_array_length(pages) then return; end if;
  end if;
  update vestaboard.reader set mail = r.mail, page = to_page, playing = true, since = coalesce((select max(id) from vestaboard.outbox where status not in ('pending','sending') or created_at < now() - interval '90 seconds'), 0) where one;
  perform vestaboard.mail_job();
  perform vestaboard.mail_step();
end $$;

create or replace function vestaboard.mail_step(p_job boolean default false) returns void language plpgsql as $$
declare r vestaboard.reader; m vestaboard.mail; x vestaboard.outbox; pg text;
begin
  select * into r from vestaboard.reader for update;
  select * into x from vestaboard.outbox where id > r.since order by id desc limit 1;
  if r.playing and x.status in ('pending','sending') and x.created_at > now() - interval '90 seconds' then return; end if;
  if p_job and r.playing and x.created_at > now() - make_interval(secs => r.secs - 5) then return; end if;
  select * into m from vestaboard.mail where id = r.mail;
  pg := m.pages->r.page->>'t';
  if not r.playing or pg is null or x.status in ('failed','pending','sending') then
    update vestaboard.reader set playing = false where one;
    perform cron.unschedule(jobname) from cron.job where jobname = 'vestaboard-reader';
    return;
  end if;
  update vestaboard.reader set page = r.page + 1 where one;
  update vestaboard.config set hold_until = greatest(hold_until, now() + interval '3 minutes') where one;
  perform vestaboard.push(left(m.name || ': ' || m.subject, 60), 'mail', pg, '');
end $$;

create or replace function vestaboard.feed_tick() returns void language plpgsql set search_path='' as $$
declare c vestaboard.feed_cfg; g vestaboard.config; last vestaboard.outbox; s record; i vestaboard.feed_items; hr int := extract(hour from now() at time zone 'America/Boise');
begin
  perform vestaboard.feed_take();
  perform vestaboard.feed_ask();
  select * into c from vestaboard.feed_cfg; select * into g from vestaboard.config;
  select * into last from vestaboard.outbox order by id desc limit 1;
  if c.answer_id is not null and (last.id is distinct from c.asked_box or last.status in ('failed') or hr >= 22 or hr < 7
      or not (select is_on from vestaboard.feeds where id='trivia')) then
    update vestaboard.feed_cfg set answer_id=null, answer_at=null, asked_box=null where one; c.answer_id := null;
  end if;
  if hr >= 22 or hr < 7 or coalesce(g.hold_until > now(), false) then return; end if;
  if g.running and exists(select 1 from vestaboard.schedule where status='waiting' and at < now()+interval '60 minutes') then return; end if;
  if c.answer_id is not null then
    if c.answer_at > now() then return; end if;
    select * into i from vestaboard.feed_items where id=c.answer_id;
    update vestaboard.feed_cfg set answer_id=null, answer_at=null, asked_box=null where one;
    perform vestaboard.push('Trivia (answer)','feed',vestaboard.feed_draw(i,true),coalesce(array_to_string(vestaboard.wrap(vestaboard.board_text(i.answer),15,3),'|'),' '));
    return;
  end if;
  -- After a message from anywhere else, leave it up: 10 minutes, or 30 for mail and reminders. After a failure, wait 30.
  if last.id is not null and last.created_at > now() - (case when last.status='failed' then interval '30 minutes' when last.source='feed' then interval '2 minutes'
      when last.source in ('remote','schedule') then interval '10 minutes' else interval '30 minutes' end) then return; end if;
  if (select max(last_at) from vestaboard.feeds) > now() - make_interval(mins => c.every, secs => -20) then return; end if;
  for s in select * from vestaboard.feeds where is_on order by last_at nulls first, sort loop
    i := vestaboard.feed_next(s.id);
    continue when i.id is null;
    update vestaboard.feed_items set shown_at=now() where id=i.id;
    update vestaboard.feeds set last_at=now() where id=s.id;
    perform vestaboard.push(s.name,'feed',vestaboard.feed_draw(i),coalesce(array_to_string(vestaboard.wrap(vestaboard.board_text(i.body),15,3),'|'),' '));
    if s.id='trivia' then
      update vestaboard.feed_cfg set answer_id=i.id, answer_at=now()+interval '170 seconds', asked_box=(select max(id) from vestaboard.outbox) where one;
    end if;
    return;
  end loop;
end $$;

create or replace function private.board_feeds(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if not exists (select 1 from private.app_admins where user_id = (select auth.uid())) then raise exception 'not allowed' using errcode='42501'; end if;
  if p ? 'id' then update vestaboard.feeds set is_on=(p->>'on')::boolean where id=p->>'id'; end if;
  if p ? 'every' then update vestaboard.feed_cfg set every=(p->>'every')::int where one; end if;
  -- Opening the app refreshes the headlines to preview, even while News is off.
  update vestaboard.feeds set asked_at=null where id='news' and not is_on and asked_at < now()-interval '1 hour';
  return jsonb_build_object('every',(select every from vestaboard.feed_cfg),
    'feeds',(select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'note',s.note,'on',s.is_on,'error',s.error,
      'next',(select jsonb_agg(jsonb_build_object('f',vestaboard.feed_draw(z.i),'a',case when (z.i).answer is not null then vestaboard.feed_draw(z.i,true) end) order by turn, mix)
        from (select x i, random() mix, row_number() over (partition by vestaboard.feed_voice(x) order by random()) turn from vestaboard.feed_items x
          where x.feed=s.id and (x.feed<>'news' or x.fresh_until > now()) and (x.feed<>'trivia' or x.shown_at is null) order by turn, mix limit 12) z)) order by s.sort) from vestaboard.feeds s));
end $$;

create or replace function vestaboard.cal_store(p jsonb) returns void language sql as $$
  delete from vestaboard.cal_event where uid is not null;
  insert into vestaboard.cal_event select x->>'uid', (x->>'at')::timestamptz, x->>'title', coalesce(x->>'place','') from jsonb_array_elements(p) x on conflict do nothing;
$$;

create or replace function vestaboard.cal_tick() returns void language plpgsql as $$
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
  update vestaboard.config set hold_until = greatest(hold_until, now() + interval '3 minutes') where one;
exception when others then
  update vestaboard.cal set error = left('Reminder: ' || sqlerrm, 200) where one;
end $$;
