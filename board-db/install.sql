-- The family board, whole: schema vestaboard for the database it shares with another app. Made by board-db/build.sh; do not edit by hand.
-- Needs the extensions pg_cron, pg_net and pgcrypto. Remove everything with:
--   select cron.unschedule(jobname) from cron.job where jobname like 'vestaboard%'; drop schema vestaboard cascade;
set local check_function_bodies = false;
CREATE SCHEMA vestaboard;
CREATE FUNCTION vestaboard.api(action text, p text DEFAULT 'e30='::text) RETURNS jsonb
    LANGUAGE plpgsql
    AS $$
declare j jsonb := convert_from(decode(p,'base64'),'UTF8')::jsonb; m vestaboard.messages; c vestaboard.config;
begin
  if action='send' then
    select * into strict m from vestaboard.messages where id=j->>'id';
    perform vestaboard.push(m.title,'remote',m.f,m.n);
  elsif action='text' then
    perform vestaboard.push(left(j->>'label',60),'remote',left(j->>'f',200),left(j->>'n',80));
  elsif action='run' then update vestaboard.config set running=(j->>'on')::boolean where one;
  elsif action='size' then update vestaboard.config set rows=(j->>'rows')::int, cols=case when (j->>'rows')::int=6 then 22 else 15 end where one;
  elsif action='quiet' then perform vestaboard.quiet_set(j);
  elsif action='pause' and (j->>'lineup')::boolean then
    -- a mute that ends a minute before the next lineup message
    perform vestaboard.mail_do('mail_pause','{}');
    update vestaboard.config set pause_until=l.t, hold_until=l.t from (select min(at) - interval '1 minute' t from vestaboard.schedule where status='waiting' and at > now()) l where one and l.t is not null;
    if not found then raise exception 'No lineup is waiting.'; end if;
  elsif action='pause' and (j->>'forever')::boolean then
    -- no end time: it lasts until someone taps Resume
    perform vestaboard.mail_do('mail_pause','{}');
    update vestaboard.config set pause_until='infinity', hold_until='infinity' where one;
  elsif action='pause' then
    if coalesce((j->>'minutes')::int not in (10,30,60,90,120), true) then raise exception 'Pick 10, 30, 60, 90 or 120 minutes.'; end if;
    perform vestaboard.mail_do('mail_pause','{}');
    update vestaboard.config set pause_until=now()+make_interval(mins=>(j->>'minutes')::int), hold_until=now()+make_interval(mins=>(j->>'minutes')::int) where one;
  elsif action='extend' then
    if coalesce((j->>'minutes')::int not in (10,30,60,90,120), true) then raise exception 'Pick 10, 30, 60, 90 or 120 minutes.'; end if;
    update vestaboard.config set pause_until=pause_until+make_interval(mins=>(j->>'minutes')::int),
      hold_until=greatest(hold_until, pause_until+make_interval(mins=>(j->>'minutes')::int)) where one and pause_until > now();
    if not found then raise exception 'The mute already ended.'; end if;
  elsif action='resume' then
    update vestaboard.config set pause_until=null,
      hold_until=case when (select playing from vestaboard.reader) then now()+interval '3 minutes' end where pause_until is not null;
  end if;
  if action in('send','text') then update vestaboard.config set hold_until=greatest(hold_until, now()+interval '4 minutes') where one; end if;
  -- ask the board what it shows, at most every 20 seconds and only while the app is open
  update vestaboard.config set live_asked=now() where live_asked is null or live_asked < now()-interval '20 seconds' returning * into c;
  if found then
    perform net.http_post(url:=c.url, body:='{"look":true}'::jsonb,
      timeout_milliseconds:=20000);
  end if;
  select * into c from vestaboard.config;
  return jsonb_build_object(
    'running',c.running, 'rows',c.rows, 'paused',case when c.pause_until>now() then c.pause_until end, 'live',c.live, 'extend',true, 'quiet',jsonb_build_object('blocks',c.quiet, 'all',c.quiet_all, 'force',c.force, 'until',vestaboard.quiet_until()), 'forever',true,
    'last',(select to_jsonb(o)-'n'-'f'||jsonb_build_object('f',o.f,'n',o.n) from vestaboard.outbox o order by id desc limit 1),
    'shown',(select jsonb_build_object('label',label,'f',f,'n',n,'at',sent_at) from vestaboard.outbox where status='sent' order by id desc limit 1),
    'day',(select jsonb_agg(jsonb_build_object('at',at,'id',msg,'s',status) order by at) from vestaboard.schedule));
end $$;
CREATE FUNCTION vestaboard.art_play(p_every integer) RETURNS boolean
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $_$
declare a vestaboard.art; last vestaboard.outbox; f jsonb; n int; gap int := least(p_every, 20) - 3;
begin
  if (select rows from vestaboard.config) = 3 or (select playing from vestaboard.story) then return false; end if;
  select * into last from vestaboard.outbox where source is distinct from 'rotate' order by id desc limit 1;
  select x.* into a from vestaboard.art x where x.is_on
      -- a story or a puzzle needs time to finish before quiet hours
      and (jsonb_array_length(x.frames) = 1 or vestaboard.quiet_until(now() + make_interval(mins => case when x.shelf = 'Puzzle' then gap + 2 else 5 end)) is null)
    order by jsonb_array_length(x.frames) > 1 and x.shelf <> 'Puzzle' and coalesce(last.source = 'art' and last.label ~ ' [2-8] of [2-8]$', false), x.round, x.shown_at > now() - interval '1 day' nulls first, random() limit 1;
  if a.title is null then return false; end if;
  -- one that was off for a while joins the round the others are in, so it does not come up again and again to catch up
  update vestaboard.art set shown_at = now(), round = greatest(a.round + 1, (select max(round) from vestaboard.art)) where shelf = a.shelf and title = a.title;
  f := a.frames; n := jsonb_array_length(f);
  if n = 1 then perform vestaboard.push(a.title, 'art', f->0->>'f', upper(left(a.title, 15))); return true; end if;
  if a.shelf = 'Puzzle' then
    f := jsonb_build_array(f->0 || jsonb_build_object('label', a.title), f->1 || jsonb_build_object('label', a.title || ' (answer)', 'wait', gap * 60));
  end if;
  update vestaboard.story set playing = true, title = a.title, frames = f, step = 0, swept = false, source = 'art' where one;
  perform vestaboard.story_say(a.title, 1);
  perform cron.schedule('vestaboard-story', '10 seconds', 'select vestaboard.story_step()');
  return true;
end $_$;
CREATE FUNCTION vestaboard.art_tail(p_source text, p_label text) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $_$
  select coalesce(p_source in ('feed','art') and p_label ~ '( \(answer\)| [2-8] of [2-8])$', false) $_$;
CREATE FUNCTION vestaboard.board(p_do text, p jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  if p_do = 'lib' then
    return (select jsonb_agg(jsonb_build_object('id',id,'title',title,'kind',kind,'f',f,'n',n) order by sort) from vestaboard.messages);
  end if;
  if p_do in ('send','text') then perform vestaboard.mail_do('mail_pause', '{}'); end if;
  if p_do in ('mail_play','mail_pause','mail_resume','mail_back','mail_skip','mail_speed') then perform vestaboard.mail_do(p_do, coalesce(p,'{}')); end if;
  return vestaboard.api(p_do, encode(convert_to(coalesce(p,'{}')::text,'UTF8'),'base64')) || jsonb_build_object('mail', vestaboard.mail_state());
end $$;
CREATE FUNCTION vestaboard.board_art(p jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  if p ? 'on' then update vestaboard.art set is_on = (p->>'on')::boolean where shelf = p->>'shelf' and (title = p->>'title' or not p ? 'title'); end if;
  return (select jsonb_agg(jsonb_build_object('shelf', shelf, 'title', title, 'on', is_on) order by sort) from vestaboard.art);
end $$;
CREATE FUNCTION vestaboard.board_feeds(p jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  if p ? 'id' then update vestaboard.feeds set is_on=(p->>'on')::boolean where id=p->>'id'; end if;
  if p ? 'every' then update vestaboard.feed_cfg set every=(p->>'every')::int where one; end if;
  -- Opening the app refreshes the headlines to preview, even while News is off.
  update vestaboard.feeds set asked_at=null where id='news' and not is_on and asked_at < now()-interval '1 hour';
  return jsonb_build_object('every',(select every from vestaboard.feed_cfg),
    'feeds',(select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'note',s.note,'on',s.is_on,'error',s.error,
      'next',case when s.id='chime' then (select jsonb_agg(jsonb_build_object('f',vestaboard.chime_draw(h)) order by (h - extract(hour from now() at time zone 'America/Boise')::int + 23) % 24) from generate_series(7,21) h) else (select jsonb_agg(jsonb_build_object('f',vestaboard.feed_draw(z.i),'a',case when (z.i).answer is not null then vestaboard.feed_draw(z.i,true) end) order by turn, mix)
        from (select x i, random() mix, row_number() over (partition by vestaboard.feed_voice(x) order by random()) turn from vestaboard.feed_items x
          where x.feed=s.id and (x.feed<>'news' or x.fresh_until > now()) and (x.feed<>'trivia' or x.shown_at is null) order by turn, mix limit 12) z) end) order by s.sort) from vestaboard.feeds s));
end $$;
CREATE FUNCTION vestaboard.board_plans(p jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare r vestaboard.plans; old vestaboard.plans; what text := p->>'do';
begin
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
CREATE FUNCTION vestaboard.board_read(p_key text, p_do text DEFAULT 'state'::text, p_id text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  if not exists (select 1 from vestaboard.read_link where key = p_key) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_do in ('mail_play','mail_pause','mail_resume','mail_back','mail_skip') then perform vestaboard.mail_do(p_do, jsonb_build_object('id', p_id)); end if;
  return vestaboard.mail_state();
end $$;
CREATE FUNCTION vestaboard.board_rotate(p jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $_$
declare r vestaboard.rotation; what text := p->>'do'; b record; k record; w text[]; n int; due timestamptz; pdue timestamptz;
begin
  if jsonb_typeof(p->'designs') = 'array' then
    if exists (select 1 from jsonb_array_elements(p->'designs') e where coalesce(e->>'art','') !~ '^([.a-zA-Z0-9+♥]{22}\|){5}[.a-zA-Z0-9+♥]{22}$' or coalesce(e->>'code','') !~ '^[A-Za-z0-9]{1,2}$' or jsonb_typeof(e->'rooms') is distinct from 'array') then raise exception 'A drawing did not arrive whole. Try again.'; end if;
    insert into vestaboard.designs(code, title, art, pat, rooms)
      select e->>'code', left(e->>'title', 60), e->>'art', replace(e->>'art', '.', '_'), e->'rooms' from jsonb_array_elements(p->'designs') e
      on conflict (code) do update set title = excluded.title, art = excluded.art, pat = excluded.pat, rooms = excluded.rooms;
    update vestaboard.rotation set arts = left(p->>'arts', 40) where one;
  end if;
  if what = 'start' then
    select * into r from vestaboard.rotation for update;
    r.borders := array(select e from jsonb_array_elements_text(coalesce(p->'borders','[]')) with ordinality x(e, i) where exists (select 1 from vestaboard.designs where code = e) order by i);
    r.pics := coalesce((select jsonb_agg(jsonb_build_object('title', left(e->>'title', 60), 'f', left(e->>'f', 200)) order by i) from jsonb_array_elements(coalesce(p->'pics','[]')) with ordinality x(e, i) where i <= 60 and btrim(translate(coalesce(e->>'f',''), '|', '')) <> ''), '[]');
    if cardinality(r.borders) = 0 and jsonb_array_length(r.pics) = 0 then raise exception 'Pick at least one border or picture.'; end if;
    if coalesce((p->>'border_every')::int not in (1,2,5,10,15,30,60), true) or coalesce((p->>'pic_every')::int not in (5,10,15,30,60,120), true) then raise exception 'Pick how often they change.'; end if;
    if (p->>'hours')::int not in (1,2,4,8,24) then raise exception 'Pick how long it runs.'; end if;
    update vestaboard.rotation set is_on = true, borders = r.borders, pics = r.pics, border_every = (p->>'border_every')::int, pic_every = (p->>'pic_every')::int, hours = (p->>'hours')::int,
      until = now() + make_interval(hours => (p->>'hours')::int), cur = 0, border_at = null, pic = 0,
      -- the first picture waits its turn, unless there are only pictures
      pic_at = case when cardinality(r.borders) > 0 then now() end where one;
  elsif what = 'stop' then update vestaboard.rotation set is_on = false, pic_until = case when pic_until is not null then now() end where one;
  end if;
  select * into r from vestaboard.rotation;
  r.is_on := r.is_on and coalesce(r.until > now(), true);
  select * into b from vestaboard.rot_base(); w := vestaboard.rot_words(b.f); n := cardinality(r.borders);
  select * into k from vestaboard.rot_pick(case when r.is_on then w end, r.borders, r.cur % greatest(n, 1) + 1);
  due := coalesce(r.border_at + make_interval(mins => r.border_every), now()); pdue := coalesce(r.pic_at + make_interval(mins => r.pic_every), now());
  return jsonb_build_object('on', r.is_on, 'until', r.until, 'borders', to_jsonb(r.borders), 'pics', r.pics, 'border_every', r.border_every, 'pic_every', r.pic_every, 'hours', r.hours, 'arts', r.arts)
    || case when not r.is_on then '{}' else jsonb_build_object(
      'wait', vestaboard.rot_wait(), 'lineup', not vestaboard.pic_room(), 'fresh', vestaboard.rot_new(), 'after', case when n > 0 then r.borders[r.cur % n + 1] end,
      'plain', w is null and b.f is not null, 'none', w is not null and n > 0 and k.n = 0,
      'now', case when r.cur > 0 then r.borders[r.cur] end, 'showing', case when r.pic_until is not null then r.pics->((r.pic - 1 + jsonb_array_length(r.pics)) % jsonb_array_length(r.pics))->>'title' end,
      'next', case when n > 0 and k.n > 0 then r.borders[k.n] end, 'next_at', greatest(due, now()),
      'pic', case when jsonb_array_length(r.pics) > 0 then r.pics->(r.pic % jsonb_array_length(r.pics))->>'title' end, 'pic_at', greatest(pdue, now())) end;
end $_$;
CREATE FUNCTION vestaboard.board_story(p jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $_$
declare f jsonb := p->'frames'; c vestaboard.config;
begin
  if f is not null then
    if jsonb_typeof(f) <> 'array' or jsonb_array_length(f) not between 2 and 8 or btrim(coalesce(p->>'title','')) = ''
      or exists (select 1 from jsonb_array_elements(f) e where coalesce(e->>'f','') !~ '^([^|]{22}[|]){5}[^|]{22}$') then raise exception 'The story did not arrive whole. Try again.'; end if;
    select * into c from vestaboard.config;
    if c.rows = 3 then raise exception 'Stories are drawn for the large board.'; end if;
    if exists (select 1 from vestaboard.song where restore_at > now() + interval '90 seconds') and not (select playing from vestaboard.story) then raise exception 'A song is playing on the board. Stop it first.'; end if;
    if c.running and exists (select 1 from vestaboard.schedule where status = 'waiting' and at between now() - interval '3 minutes' and now() + make_interval(mins => jsonb_array_length(f) + 3))
      then raise exception 'A lineup message is due in a few minutes. Try after it.'; end if;
    if exists (select 1 from vestaboard.outbox where status in ('pending','sending') and created_at > now() - interval '90 seconds') then raise exception 'A message is on its way to the board. Try again in a minute.'; end if;
    update vestaboard.reader set playing = false where one;
    update vestaboard.story set playing = true, title = left(btrim(p->>'title'), 40), frames = f, step = 0, swept = false, source = 'remote' where one;
    perform vestaboard.story_say(left(btrim(p->>'title'), 40), 1);
    perform cron.schedule('vestaboard-story', '10 seconds', 'select vestaboard.story_step()');
  end if;
  return (select jsonb_build_object('playing', playing, 'title', title, 'step', step, 'of', jsonb_array_length(frames)) from vestaboard.story);
end $_$;
CREATE FUNCTION vestaboard.board_sun(p jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare d date := (now() at time zone 'America/Boise')::date;
begin
  if p ? 'on' then update vestaboard.sun set is_on = (p->>'on')::boolean where one; end if;
  return (select jsonb_build_object('on', s.is_on, 'next', (select jsonb_build_object('id', v.id, 'at', v.at) from (select * from vestaboard.sun_views(d) union all select * from vestaboard.sun_views(d + 1)) v
    where v.at > now() and vestaboard.quiet_until(v.at) is null order by v.at limit 1)) from vestaboard.sun s);
end $$;
CREATE FUNCTION vestaboard.board_text(t text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $_$
  select case when s ~ '[^A-Z0-9 !@#$()+&=;:''"%,./?-]' then null else s end from (select upper(btrim(regexp_replace(
    translate(replace(replace(replace(t,'…','...'),'—',' - '),'–','-'),
      '’‘“”éèêëáàâäãåíìîïóòôöõúùûüñçếÉÈÁÀÖÜÓÍÇÑōūô','''''""eeeeaaaaaaiiiiooooouuuunceEEAAOUOICNouo'),'\s+',' ','g'))) s) x $_$;
CREATE FUNCTION vestaboard.cal_store(p jsonb) RETURNS void
    LANGUAGE sql
    AS $$
  delete from vestaboard.cal_event where uid is not null;
  insert into vestaboard.cal_event select x->>'uid', (x->>'at')::timestamptz, x->>'title', coalesce(x->>'place','') from jsonb_array_elements(p) x on conflict do nothing;
$$;
CREATE FUNCTION vestaboard.cal_tick() RETURNS void
    LANGUAGE plpgsql
    AS $$
declare c vestaboard.cal; b vestaboard.config; due record; t time := (now() at time zone 'America/Boise')::time; edge text; f text; who text;
begin
  select * into c from vestaboard.cal; select * into b from vestaboard.config;
  if not c.running then return; end if;
  if extract(minute from now())::int % 5 = 0 then
    perform net.http_post(url:=replace(b.url,'/vestaboard','/board-calendar'), body:='{}'::jsonb,
      timeout_milliseconds:=60000);
  end if;
  if coalesce(b.hold_until > now(), false) or vestaboard.quiet_until() is not null then return; end if;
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
CREATE FUNCTION vestaboard.chime_draw(p_hour integer) RETURNS text
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO ''
    AS $$
declare t text := (array['TWELVE','ONE','TWO','THREE','FOUR','FIVE','SIX','SEVEN','EIGHT','NINE','TEN','ELEVEN'])[p_hour % 12 + 1] || ' O''CLOCK';
  d text := case when p_hour < 12 then 'IN THE MORNING' when p_hour < 18 then 'IN THE AFTERNOON' else 'IN THE EVENING' end;
  w int; e text; c text := repeat('y',22);
begin
  t := case when length(t) % 2 = 1 then 'IT''S ' else 'IT IS ' end || t;
  w := length(t) + 2; e := repeat('y', (22-w)/2);
  return concat_ws('|', c, c, e||' '||t||' '||e, e||repeat(' ',(w-length(d))/2)||d||repeat(' ',(w-length(d))/2)||e, c, c);
end $$;
CREATE FUNCTION vestaboard.chime_note(p_hour integer) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
  select concat_ws('|', repeat('y',15), (array['TWELVE','ONE','TWO','THREE','FOUR','FIVE','SIX','SEVEN','EIGHT','NINE','TEN','ELEVEN'])[p_hour % 12 + 1] || ' O''CLOCK', repeat('y',15)) $$;
CREATE FUNCTION vestaboard.door_knock(p_place text) RETURNS boolean
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  perform pg_advisory_xact_lock(hashtext('vestaboard.door'));
  delete from vestaboard.door_try where at < now() - interval '1 day';
  if (select count(*) filter (where place = p_place and at > now() - interval '15 minutes') >= 5 or count(*) filter (where at > now() - interval '15 minutes') >= 20 or count(*) >= 60 from vestaboard.door_try) then return false; end if;
  insert into vestaboard.door_try(place) values (p_place);
  return true;
end $$;
CREATE FUNCTION vestaboard.door_open(p_mark text) RETURNS boolean
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  update vestaboard.door set seen_at = now() where mark = p_mark and seen_at between now() - interval '180 days' and now() - interval '1 hour';
  return exists (select 1 from vestaboard.door where mark = p_mark and seen_at > now() - interval '180 days');
end $$;
CREATE FUNCTION vestaboard.feed_ask() RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare s record; u text;
begin
  for s in select * from vestaboard.feeds x where cardinality(x.urls) > 0 and coalesce(x.asked_at < now()-x.every, true)
      and (x.is_on or x.asked_at is null) and (x.id<>'trivia' or (select count(*) from vestaboard.feed_items where feed='trivia' and shown_at is null) < 15) loop
    foreach u in array s.urls loop insert into vestaboard.feed_reqs(id,feed,url) values (net.http_get(url:=u, timeout_milliseconds:=20000), s.id, u); end loop;
    update vestaboard.feeds set asked_at=now() where id=s.id;
  end loop;
end $$;
CREATE TABLE vestaboard.feed_items (
    id bigint NOT NULL,
    feed text NOT NULL,
    head text DEFAULT ''::text NOT NULL,
    body text NOT NULL,
    credit text DEFAULT ''::text NOT NULL,
    answer text,
    born timestamp with time zone DEFAULT now() NOT NULL,
    shown_at timestamp with time zone,
    fresh_until timestamp with time zone,
    src text
);
CREATE FUNCTION vestaboard.feed_draw(i vestaboard.feed_items, p_answer boolean DEFAULT false) RETURNS text
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO ''
    AS $$
declare h text := case when i.feed='trivia' then 'TRIVIA' else vestaboard.board_text(i.head) end;
  a text[]; r text[]; n int; must boolean := i.feed='news' or (i.feed='sayings' and coalesce(i.head,'') <> '');
begin
  a := vestaboard.wrap(vestaboard.board_text(i.body), 22, case when must then 5 else 6 end);
  if a is null then return null; end if;
  n := cardinality(a);
  if i.feed='trivia' then
    r := vestaboard.wrap(vestaboard.board_text(i.answer), 22, 6 - n);
    if r is null then return null; end if;
    -- an empty line between them whenever there is one to spare
    if p_answer then return array_to_string(a || case when n + cardinality(r) < 6 then array[''] else '{}'::text[] end || r, '|'); end if;
  end if;
  if h <> '' and n <= 4 then a := array[h,'']||a; n := n+2; elsif must then a := h||a; n := n+1; end if;
  if i.credit <> '' and n <= 4 then a := a||array['','- '||i.credit]; elsif i.credit <> '' and n = 5 then a := a||('- '||i.credit); end if;
  return array_to_string(a,'|');
end $$;
CREATE FUNCTION vestaboard.feed_next(p_feed text) RETURNS vestaboard.feed_items
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  select i from vestaboard.feed_items i
    left join (select vestaboard.feed_voice(x) voice, max(x.shown_at) heard from vestaboard.feed_items x where x.feed=p_feed group by 1) v on v.voice=vestaboard.feed_voice(i)
  where i.feed=p_feed
    and (i.shown_at is null or (p_feed='odd' and i.shown_at < now()-interval '30 days') or (p_feed in ('sayings','facts','news') and i.shown_at < now()-interval '5 days'))
    and (p_feed<>'news' or (i.fresh_until > now() and not exists (select 1 from vestaboard.feed_items s
      where s.feed='news' and s.shown_at > now()-interval '2 days' and vestaboard.same_story(s.body,i.body))))
  order by v.heard nulls first, i.shown_at nulls first, case when p_feed='news' then i.born end desc, md5(i.id::text) limit 1 $$;
CREATE FUNCTION vestaboard.feed_take() RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $_$
declare r record;
begin
  for r in select q.feed, q.id, q.url, c.name, c.keep, h.status_code, h.content from vestaboard.feed_reqs q join net._http_response h on h.id=q.id
      left join vestaboard.feed_sources c on c.url=q.url loop
    delete from vestaboard.feed_reqs where id=r.id;
    begin
      if r.status_code is distinct from 200 then raise exception 'answered %', coalesce(r.status_code::text,'nothing'); end if;
      if r.feed='odd' then perform vestaboard.odd_take(r.content);
      elsif r.feed='news' then
        -- Entities and tags like (LOOK) are cleaned up. A Squirrel News title holds three stories with commas between them, so each becomes its own.
        insert into vestaboard.feed_items(feed,head,body,born,fresh_until)
          select 'news', r.name, h, d, d+r.keep
          from (select btrim((xpath('/item/title/text()',x))[1]::text) t0, ((xpath('/item/pubDate/text()',x))[1]::text)::timestamptz d
            from unnest(xpath('//item', regexp_replace(ltrim(r.content,E'\uFEFF \n\r\t'),'^<\?xml[^>]*\?>','')::xml)) x) y,
            lateral (select regexp_replace(replace(replace(replace(replace(regexp_replace(regexp_replace(y.t0,'^<!\[CDATA\[(.*)\]\]>$','\1'),'(&amp;|&|and)#0?39;','''','g'),'&lt;','<'),'&gt;','>'),'&quot;','"'),'&amp;','&'),'\s*[–—]\s*',' - ','g') t1) a,
            lateral (select regexp_replace(regexp_replace(t1,'^(what went right this week|best of [a-z]+):\s*','','i'),'(,? plus more|\s*\((look|watch|listen|photos|video)\))$','','i') t2) b,
            lateral (select btrim(p) h from unnest(case when r.name='SQUIRREL NEWS' then string_to_array(t2,', ') else array[t2] end) p) c
          where r.name is not null and vestaboard.news_ok(h) and d > now()-r.keep
          on conflict do nothing;
      else
        insert into vestaboard.feed_items(feed,body,answer)
          select 'trivia', e->'question'->>'text', e->>'correctAnswer' from jsonb_array_elements(r.content::jsonb) e
          where e->'question'->>'text' !~* '\y(of these|the following|which of|what does .* look like)\y' and coalesce(e->>'isNiche','false')='false'
          on conflict do nothing;
      end if;
      delete from vestaboard.feed_items i where i.feed=r.feed and i.shown_at is null
        and (vestaboard.feed_draw(i) is null or (i.feed='trivia' and vestaboard.feed_draw(i,true) is null));
      update vestaboard.feed_sources set error=null where url=r.url;
      update vestaboard.feeds set error=null where id=r.feed;
    exception when others then
      update vestaboard.feed_sources set error=left(sqlerrm,200) where url=r.url;
      -- The app only hears about it when nothing in the feed is answering.
      update vestaboard.feeds f set error=left(sqlerrm,200) where id=r.feed
        and not exists (select 1 from vestaboard.feed_sources c where c.url=any(f.urls) and c.error is null);
    end;
  end loop;
  delete from vestaboard.feed_items where feed='news' and fresh_until < now()-interval '2 days';
end $_$;
CREATE FUNCTION vestaboard.feed_tick() RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare c vestaboard.feed_cfg; g vestaboard.config; last vestaboard.outbox; s record; i vestaboard.feed_items; hr int := extract(hour from now() at time zone 'America/Boise');
  mi int := extract(minute from now()); chime timestamptz; chiming boolean;
begin
  perform vestaboard.feed_take();
  perform vestaboard.feed_ask();
  select * into c from vestaboard.feed_cfg; select * into g from vestaboard.config;
  select * into last from vestaboard.outbox where source is distinct from 'rotate' order by id desc limit 1;
  if c.answer_id is not null and (last.id is distinct from c.asked_box or last.status in ('failed') or vestaboard.quiet_until() is not null
      or not (select is_on from vestaboard.feeds where id='trivia')) then
    update vestaboard.feed_cfg set answer_id=null, answer_at=null, asked_box=null where one; c.answer_id := null;
  end if;
  if vestaboard.quiet_until() is not null or coalesce(g.hold_until > now(), false) then return; end if;
  if g.running and exists(select 1 from vestaboard.schedule where status='waiting' and at < now()+interval '60 minutes') then return; end if;
  if c.answer_id is not null then
    if c.answer_at > now() then return; end if;
    select * into i from vestaboard.feed_items where id=c.answer_id;
    update vestaboard.feed_cfg set answer_id=null, answer_at=null, asked_box=null where one;
    perform vestaboard.push('Trivia (answer)','feed',vestaboard.feed_draw(i,true),coalesce(array_to_string(vestaboard.wrap(vestaboard.board_text(i.answer),15,3),'|'),' '));
    return;
  end if;
  -- After a message from anywhere else, leave it up: 10 minutes, or 30 for mail and reminders. After a failure, wait 30.
  if last.id is not null and last.created_at > now() - (case when last.status='failed' then interval '30 minutes' when last.source in ('feed','sun','art') then interval '2 minutes'
      when last.source in ('remote','schedule') then interval '10 minutes' else interval '30 minutes' end) then return; end if;
  -- The chime comes at the top of the hour, not in turn. Nothing new starts just before it, and trivia only when its answer has time to be read.
  select is_on, last_at into chiming, chime from vestaboard.feeds where id='chime';
  if chiming and mi < 2 and coalesce(chime < date_trunc('hour', now()), true) then
    update vestaboard.feeds set last_at=now() where id='chime';
    perform vestaboard.push('Hourly chime','feed',vestaboard.chime_draw(hr),vestaboard.chime_note(hr));
    return;
  end if;
  -- the chime and anything sent by hand count as a turn; the 20 minutes before a chime belong to it
  c.every := least(c.every, vestaboard.rot_pace()); if chiming and mi > 60 - least(c.every, 20) or exists (select 1 from vestaboard.outbox where source is distinct from 'rotate' and not vestaboard.art_tail(source, label) and created_at > now() - make_interval(mins => least(c.every, 20), secs => -20)) then return; end if; if (select max(last_at) from vestaboard.feeds where id<>'chime') > now() - make_interval(mins => c.every, secs => -20) or vestaboard.rot_turn(c.every) then return; end if;
  for s in select * from vestaboard.feeds where is_on order by id='art' and coalesce(last_at < (select max(o.last_at) from vestaboard.feeds o where o.id not in ('art','chime')), false) desc, last_at nulls first, sort loop
    if s.id='art' then
      continue when not vestaboard.art_play(c.every);
      update vestaboard.feeds set last_at=now() where id='art';
      return;
    end if;
    continue when s.id='chime' or (s.id='trivia' and (chiming and mi >= 55 or vestaboard.quiet_until(now() + interval '4 minutes') is not null));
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
CREATE FUNCTION vestaboard.feed_voice(i vestaboard.feed_items) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
  select case i.feed when 'news' then i.head when 'sayings' then i.credit else '' end $$;
CREATE FUNCTION vestaboard.mail_add(p_id text, p_sender text, p_subject text, p_at timestamp with time zone, p_body text, p_show boolean DEFAULT true) RETURNS text
    LANGUAGE plpgsql
    AS $$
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
  update vestaboard.config set later = note where pause_until > now() or vestaboard.quiet_until() is not null;
  if found then return 'announced when the pause ends'; end if;
  update vestaboard.config set hold_until = greatest(hold_until, now() + interval '4 minutes') where one;
  update vestaboard.reader set playing = false where one;
  perform vestaboard.push(note->>'label', 'mail', note->>'f', '');
  return 'announced';
end $$;
CREATE FUNCTION vestaboard.mail_clean(t text) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $_$
  select regexp_replace(regexp_replace(translate(
    upper(regexp_replace(normalize(translate(regexp_replace(regexp_replace(regexp_replace(translate(t, '❤💖💕💗💓💞💘💝🧡💛💚💙💜🤍🖤🤎🩷🩵', '♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥'),
      '° ?(?=[CFcf]\M)', '', 'g'), ' ?°', ' DEG', 'g'), '([[:alnum:])])[\u200d\u2190-\u2664\u2666-\u2bff\ufe0f\U0001F000-\U0001FAFF]+ +(?=[A-Z])', '\1. ', 'g'), '’‘“”–—•*' || chr(160), '''''""--- '), nfkd), '[\u0300-\u036f]', '', 'g')),
    '🟥🟧☀🟨🟩🟦🟪⬜', 'royygbvw'), '[^♥A-Zroygbvw0-9 \n!@#$()+&=;:''"%,./?-]', '', 'g'), '[ \t]+', ' ', 'g');
$_$;
CREATE FUNCTION vestaboard.mail_do(p_do text, p jsonb) RETURNS void
    LANGUAGE plpgsql
    AS $$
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
CREATE FUNCTION vestaboard.mail_job() RETURNS void
    LANGUAGE sql
    AS $$
  select cron.schedule('vestaboard-reader', case secs when 60 then '* * * * *' else secs || ' seconds' end, 'select vestaboard.mail_step(true)') from vestaboard.reader;
$$;
CREATE FUNCTION vestaboard.mail_pages(body text) RETURNS jsonb
    LANGUAGE plpgsql IMMUTABLE
    AS $_$
declare o jsonb := '[]'; block text; ln text; raw text; prev text; para text; s text; cur text; add text; ls text[]; fresh boolean; first boolean; n int;
begin
  body := regexp_replace(replace(body, chr(13), ''), '\n(>|On [^\n]{5,200}(\n[^\n]{0,120})?wrote:).*$', '');
  foreach block in array regexp_split_to_array(body, '\n[ \t]*\n\s*') loop
    para := null; prev := '';
    foreach raw in array string_to_array(block, E'\n') loop
      ln := btrim(raw);
      -- email programs fold long lines at about 75 characters; only those are joined back together
      para := case when para is null then ln when length(prev) + 1 + length(split_part(ln, ' ', 1)) > 70 then para || ' ' || ln else para || E'\n' || ln end;
      prev := ln;
    end loop;
    if para ~* 'https?://' then
      para := btrim(regexp_replace(para, 'https?://\S+', '', 'gi'), E' \n');
      if length(para) < 40 then continue; end if;
    end if;
    cur := ''; fresh := true;
    foreach ln in array string_to_array(vestaboard.mail_clean(para), E'\n') loop
      first := true;
      foreach s in array regexp_split_to_array(btrim(ln), '(?<=[.!?]) +') loop
        if s !~ '[♥A-Zroygbvw0-9]' then continue; end if;
        add := case when cur = '' then s when first then cur || E'\n' || s else cur || ' ' || s end;
        first := false;
        if cardinality(vestaboard.mail_wrap(add)) > 6 then
          if cur <> '' then o := o || jsonb_build_object('t', array_to_string(vestaboard.mail_wrap(cur), '|'), 's', fresh); fresh := false; end if;
          ls := vestaboard.mail_wrap(s);
          -- a sentence too long for one page is split evenly, so no page is left with a single word
          while cardinality(ls) > 6 loop
            n := ceil(cardinality(ls) / ceil(cardinality(ls) / 6.0));
            o := o || jsonb_build_object('t', array_to_string(ls[1:n], '|'), 's', fresh); fresh := false; ls := ls[n+1:];
          end loop;
          cur := array_to_string(ls, ' ');
        else cur := add; end if;
      end loop;
    end loop;
    if cur <> '' then o := o || jsonb_build_object('t', array_to_string(vestaboard.mail_wrap(cur), '|'), 's', fresh); end if;
  end loop;
  return o;
end $_$;
CREATE FUNCTION vestaboard.mail_state() RETURNS jsonb
    LANGUAGE sql STABLE
    AS $$
  select jsonb_build_object('secs', (select secs from vestaboard.reader),
    'list', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', name || ': ' || subject, 'at', at, 'pages', jsonb_array_length(pages)) order by at desc), '[]')
             from (select * from vestaboard.mail order by at desc limit 20) x),
    'now', (select jsonb_build_object('id', m.id, 'title', m.name || ': ' || m.subject, 'page', r.page, 'pages', jsonb_array_length(m.pages), 'playing', r.playing,
              'text', m.pages->greatest(r.page - 1, 0)->>'t')
            from vestaboard.reader r join vestaboard.mail m on m.id = r.mail
            where r.playing or (r.page < jsonb_array_length(m.pages) and (select max(o.created_at) from vestaboard.outbox o where o.source = 'mail') > now() - interval '30 minutes')),
    'trouble', (select case when o.status = 'failed' and o.source = 'mail' then o.detail end from vestaboard.outbox o order by o.id desc limit 1));
$$;
CREATE FUNCTION vestaboard.mail_step(p_job boolean DEFAULT false) RETURNS void
    LANGUAGE plpgsql
    AS $$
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
CREATE FUNCTION vestaboard.mail_wrap(t text) RETURNS text[]
    LANGUAGE plpgsql IMMUTABLE
    AS $$
declare o text[] := '{}'; l text; w text; p text;
begin
  foreach p in array string_to_array(t, E'\n') loop
    l := '';
    foreach w in array regexp_split_to_array(btrim(p), ' +') loop
      while length(w) > 22 loop
        if l <> '' then o := o || l; l := ''; end if;
        o := o || left(w, 22); w := substr(w, 23);
      end loop;
      if length(btrim(l || ' ' || w)) > 22 then o := o || l; l := w; else l := btrim(l || ' ' || w); end if;
    end loop;
    if l <> '' then o := o || l; end if;
  end loop;
  return o;
end $$;
CREATE PROCEDURE vestaboard.minute()
    LANGUAGE plpgsql
    AS $$
declare what text;
begin
  foreach what in array array['cal_tick', 'tick', 'song_tick', 'sun_tick', 'feed_tick', 'plan_tick', 'rot_tick'] loop
    begin execute format('select vestaboard.%I()', what); exception when others then raise warning 'vestaboard.%: %', what, sqlerrm; end;
    commit;
  end loop;
  -- the timer's own log, which nobody else clears
  if extract(hour from now()) = 10 and extract(minute from now()) = 0 then
    delete from cron.job_run_details d using cron.job j where j.jobid = d.jobid and j.jobname like 'vestaboard%' and d.start_time < now() - interval '2 days';
  end if;
end $$;
CREATE FUNCTION vestaboard.news_ok(t text) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
  select length(t) >= 20 and t ~ '\S+ \S+ \S+'
    -- something good has to happen in it
    and t ~* '\y(return(s|ed|ing)?|rescu\w*|sav(e|es|ed|ing)|restor\w*|rebuil\w*|reviv\w*|recover\w*|thriv\w*|flourish\w*|protect\w*|preserv\w*|sanctuar\w*|refuge|boost\w*|grow\w*|grew|bloom\w*|win|wins|won|award\w*|honou?r\w*|celebrat\w*|gift\w*|giv(es|en|ing)|gave|donat\w*|rais(es|ed|ing)|free|reunit\w*|united?|hope\w*|help\w*|hero\w*|joy\w*|kindness|smil\w*|hugs?|love\w*|adopt\w*|reopen\w*|opens?|comeback|bounceback|doubl\w*|triples?|miracle|discover\w*|unearth\w*|record|first|best|better|improv\w*|encouraging|success\w*|eliminat\w*|defeat\w*|triumph\w*|saved|cleared|clears|cleaner|cure[ds]?|breakthrough|solar|wind farm|welcom\w*|born|chicks|cubs|hatchlings|new home|teach\w*|graduat\w*|sing(s|ing)|volunteer\w*|surpris\w*|feeds?|inspir\w*|rises|halted|reclaim\w*|legally recognises|rewild\w*|conserv\w*|increas\w*|(malaria|emissions|hunger|poverty|pollution|deforestation|illiteracy)( \w+){0,4} (drops?|falls?|fell|down|low|lowest)|(drops?|falls?|fell|cuts?)( \w+){0,4} (malaria|emissions|hunger|poverty|pollution|deforestation|illiteracy))\y'
    -- whole stories only: no features, lists, teasers, quotes or questions
    and t !~* '^(watch|listen|in pictures|photos?|why|how|what|who|when|where|is|are|can|could|should|the papers|your|inside|meet|a look|download|opinion|news wrap|here''?s|follow|live|ranking|top|the [0-9]+|[0-9]+ (things|ways|best|teams|players|smart|feel-good|books))\y'
    and t !~ '^[''"‘“]' and t !~ '\?'
    and t !~* '\y(live|newsletter|podcast|webcam|commentary|horoscope|astrology|good news|annual report|we.?re reading|transcript|full episode|movies|recipes|what happens next|did next|changed (her|his|their|everything)|scientists confirm|concerns?|urges?|despite)\y'
    -- nothing gloomy
    and t !~* '\y(kill\w*|dead|deadly|death\w*|dies|died|dying|murder\w*|homicide\w*|manslaughter|slain|fatal\w*|mortality|shot|shoot\w*|gun\w*|stab\w*|rap(e|ed|es|ist|ists)|sex\w*|strip.club\w*|penis\w*|semen|pee|poop|suicid\w*|bomb\w*|explosi\w*|missiles?|airstrikes?|massacre|genocide|abus\w*|assault\w*|attack\w*|tortur\w*|hang(ed|ing)|bodies|body|corpse\w*|tombs?|jawbone|drown\w*|overdos\w*|drugs?|hostages?|execut(ed|ion|ions)|cancer\w*|tumou?rs?|disease\w*|dementia|alzheimer\w*|illness\w*|sick|paraly[sz]ed|amput\w*|injur\w*|wound\w*|orphan\w*|widow\w*|grief|griev\w*|mourn\w*|funeral|losing|loses|victims?|tragi\w*|traum\w*|disaster\w*|tsunami\w*|earthquake\w*|hurricane\w*|tornado\w*|flood\w*|burn(ing|ed|s)?|fires?|wildfires?|fireball|famine|drought\w*|crisis|crises|collaps\w*|crash\w*|accident\w*|inevitable|warn\w*|threat|threats|threatens|fear\w*|terror\w*|isis|war|wars|wartime|war-torn|truce|ceasefire|troops|military|weapons?|racial|racis\w*|crime\w*|criminal\w*|theft|thie(f|ves)|steal\w*|stole|stolen|prison\w*|inmates?|jail\w*|arrest\w*|wrongful\w*|convict\w*|court|lawsuit\w*|poach\w*|vandal\w*|coyotes|buried|trapped|stranded|covid\S*|pandemic|whaling|surveillance|gloom|slums?|extinct)\y'
    -- and no politics
    and t !~* '\y(trump\S*|biden\S*|harris|vance|congress\w*|senat\w*|republicans?|democrats?|gop|maga|elections?|president\w*|white house|supreme court|immigra\w*|migrants?|deport\w*|abortion\w*|gaza\w*|israel\w*|palestin\w*|hamas|ukrain\w*|russia\w*|putin\S*|iran\w*|tax(es)?|ban(s|ned)?|climate|cop[0-9]+|tobacco|cannabis|marijuana|dead.?nam\w*)\y' $$;
CREATE FUNCTION vestaboard.odd_ok(t text) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
  select t ~* '\y(allegedly|accidentally|by mistake|mistaken for|mistook|corpses?|coffins?|undertakers?|skulls?|mummified|poison(ed|ing)?|toothache|false teeth|wooden leg|glass eye|bitten|swallowed|exploded|fell (into|off|asleep)|struck by lightning|duel|slapped|stole|stolen|faked|pretended|hoax|impost[eo]r|declared dead|(own|mock) funeral|died (after|while) \w+ing|killed by (a|his|her) (\w+ )?(bear|bull|goat|pig|goose|cow|horse|parrot|tortoise)|drunk|sued (a|an|the) \w+|cursed?|haunted|embalmed|taxidermi\w+|obituary|toilets?|sewers?|manure|disguised (as|himself|herself)|escaped (from )?(jail|prison|the zoo)|revenge|insulted|smuggled)\y'
    and t !~* '\y(rap(e|ed|ist)|sex\w*|porn\w*|genital\w*|penis|penile|testic\w*|vagina\w*|breasts?|nipple\w*|incest|prostitut\w*|brothels?|condoms?|erotic\w*|nude|naked|genocide|holocaust|nazis?|hitler|massacre\w*|lynch\w*|slave\w*|suicid\w*|(killed|hanged|shot) (himself|herself|themselves)|shooting|gunman|terroris\w*|abus\w*|tortur\w*|child\w*|bab(y|ies)|infants?|sons?|daughters?|boys?|girls?|toddler|teen\w*|murder\w*|homicide|serial killer|assassin\w*|stabb\w*|dismember\w*|mutilat\w*|behead\w*|decapitat\w*|castrat\w*|blood\w*|executed|cancer|aids|hiv|epidemic|pandemic|covid\w*|disease|virus|syndrome|patients?|injur\w*|victims?|survivors?|camps?|refugees?|migrants?|racis\w*|klan|mormon\w*|latter|church|bible|islam\w*|muslim\w*|jew\w*|christ|jesus|muhammad|trump|biden|obama|clinton|republicans?|democrats?|elections?|elected|president|minister|senator|parliament|protest\w*|activist\w*|police|abortion|gay|lesbian|trans\w*|drugs?|cocaine|heroin|overdos\w*|fuck\w*|shit|ass|vulva|far-right|supremacist|beaten|edibles|died of|year-old|fatal\w*|fractured|pregnan\w*|cut off|corpses|bitch|bastard|hell|damn\w*|wars?|battle|siege|troops|soldiers|army|navy|bomb\w*|earthquake|tsunami|hurricane|flood\w*|crash\w*|disaster|famine|israel\w*|palestin\w*|ukrain\w*|russia\w*|iran\w*|iraq\w*|afghan\w*|people|passengers|film|movie|episode|video|game|album|song|music|novel|singer|character|series|television|tv|manga|anime|species|genus|plant|mushroom|fungus|fish|sharks?|rats?|frogs?|beetle|spider|moth)\y'
    and t !~ '\d\d+ (men|women|dead|deaths)' $$;
CREATE FUNCTION vestaboard.odd_take(p_page text) RETURNS void
    LANGUAGE sql
    SET search_path TO ''
    AS $_$
  insert into vestaboard.feed_items(feed, body, src)
  select 'odd', upper(left(b, 1)) || substr(b, 2) || case when b ~ '[."!]$' then '' else '.' end, s
  from (select (regexp_match(l, '''''''[^\[]*\[\[([^]|#]+)'))[1] s, regexp_replace(l, '\{\{[`'']?''?s\}\}', chr(1) || 's', 'g') a from regexp_split_to_table(p_page, '\n') l where l ~ '^\*\s*\.\.\.\s*that ') x,
    lateral (select replace(regexp_replace(regexp_replace(a, '\[\[(?:[^]|]*\|)?([^]]*)\]\]', '\1', 'g'), '''''+', '', 'g'), chr(1), '''') c) y,
    lateral (select regexp_replace(replace(replace(c, '&nbsp;', ' '), chr(160), ' '), '\s*\([^)]*(pictured|shown|depicted|example|illustrated|video|audio)[^)]*\)', '', 'gi') d) z,
    lateral (select btrim(regexp_replace(regexp_replace(d, '^\*\s*\.\.\.\s*that,?\s+', ''), '\s*\?.*$', '')) b) w
  where b <> '' and b !~ '[][{}|<>]' and vestaboard.odd_ok(b)
    and not exists (select 1 from vestaboard.feed_items i where i.feed = 'facts' and i.body = b || '.')
  on conflict do nothing $_$;
CREATE FUNCTION vestaboard.pic_room() RETURNS boolean
    LANGUAGE plpgsql STABLE
    SET search_path TO ''
    AS $$
declare s record; o vestaboard.outbox;
begin
  if not vestaboard.rot_lineup() then return true; end if;
  select x.at, m.kind into s from vestaboard.schedule x join vestaboard.messages m on m.id = x.msg where x.status = 'waiting' order by x.at limit 1;
  -- never between a question and its answer
  if s.kind = 'answer' or s.at < now() + interval '4 minutes' then return false; end if;
  select * into o from vestaboard.outbox where source is distinct from 'rotate' order by id desc limit 1;
  -- people are still busy with a puzzle or a challenge, and a picture does not give the board back
  if o.source = 'schedule' and (select m.kind from vestaboard.schedule x join vestaboard.messages m on m.id = x.msg where x.status = 'sent' order by x.at desc limit 1) in ('mystery','challenge','hunt') then return false; end if;
  return coalesce(o.created_at < now() - interval '285 seconds', true);
end $$;
CREATE FUNCTION vestaboard.pickup_holiday(d date) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
  select extract(isodow from d) < 6 and (to_char(d,'MM-DD') in ('01-01','07-04','12-25')
    or (extract(isodow from d) = 1 and extract(month from d) = 5 and extract(day from d) > 24)
    or (extract(isodow from d) = 1 and extract(month from d) = 9 and extract(day from d) < 8)
    or (extract(isodow from d) = 4 and extract(month from d) = 11 and extract(day from d) between 22 and 28)) $$;
CREATE TABLE vestaboard.plans (
    id bigint NOT NULL,
    kind text DEFAULT 'text'::text NOT NULL,
    label text NOT NULL,
    f text DEFAULT ''::text NOT NULL,
    n text DEFAULT ''::text NOT NULL,
    txt text,
    edge text DEFAULT ''::text NOT NULL,
    repeat text NOT NULL,
    day date,
    days integer[] DEFAULT '{}'::integer[] NOT NULL,
    at time without time zone NOT NULL,
    pickup boolean DEFAULT false NOT NULL,
    is_on boolean DEFAULT true NOT NULL,
    next_at timestamp with time zone,
    last_at timestamp with time zone,
    missed text,
    box bigint,
    made_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT plans_check CHECK (((repeat <> ALL (ARRAY['once'::text, 'year'::text])) OR (day IS NOT NULL))),
    CONSTRAINT plans_check1 CHECK (((repeat <> 'week'::text) OR (cardinality(days) > 0))),
    CONSTRAINT plans_check2 CHECK (((NOT pickup) OR (repeat = 'week'::text))),
    CONSTRAINT plans_kind_check CHECK ((kind = ANY (ARRAY['text'::text, 'weather'::text]))),
    CONSTRAINT plans_repeat_check CHECK ((repeat = ANY (ARRAY['once'::text, 'day'::text, 'week'::text, 'year'::text])))
);
CREATE FUNCTION vestaboard.plan_next(p vestaboard.plans, p_after timestamp with time zone) RETURNS timestamp with time zone
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  select min(t) from (
    select (d + case when p.pickup and exists (select 1 from generate_series(date_trunc('week', d + 1), d + 1, interval '1 day') h
        where vestaboard.pickup_holiday(h::date)) then 1 else 0 end + p.at) at time zone 'America/Boise' t
    from (
      select p.day d where p.repeat = 'once'
      union all select (p.day + make_interval(years => y))::date from generate_series(0, 200) y where p.repeat = 'year'
      union all select (p_after at time zone 'America/Boise')::date + i from generate_series(-2, 9) i where p.repeat in ('day','week')
    ) x where p.repeat <> 'week' or extract(dow from d)::int = any(p.days)
  ) y where t > p_after $$;
CREATE FUNCTION vestaboard.plan_tick(p_now timestamp with time zone DEFAULT now()) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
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
      when greatest(c.hold_until, c.pause_until) > p_now then 'The board was muted or busy.' when c.quiet_all and vestaboard.quiet_until(p_now) is not null then 'It was quiet hours.'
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
CREATE FUNCTION vestaboard.push(p_label text, p_source text, p_f text, p_n text) RETURNS void
    LANGUAGE plpgsql
    AS $$
declare i bigint; c vestaboard.config;
begin
  select * into c from vestaboard.config;
  -- every automatic sender already waits for hold_until; this stops one that starts in the same second as a pause
  if c.pause_until > now() and p_source not in ('remote','mail') then return; end if;
  if p_source in ('schedule','feed','plan') then p_f := vestaboard.rot_wear(p_f); end if;
  insert into vestaboard.outbox(label,source,f,n) values(p_label,p_source,p_f,p_n) returning id into i;
  perform net.http_post(url:=c.url, body:=jsonb_build_object('id',i),
    timeout_milliseconds:=60000);
end $$;
CREATE FUNCTION vestaboard.quiet_set(p jsonb) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $_$
begin
  if jsonb_typeof(p->'blocks') is distinct from 'array' or jsonb_array_length(p->'blocks') > 12
      or exists (select 1 from jsonb_array_elements(p->'blocks') b where coalesce(b->>'from','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(b->>'to','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') then
    raise exception 'Give every quiet time a start and an end.'; end if;
  if exists (select 1 from jsonb_array_elements(p->'blocks') b where b->>'from' = b->>'to') then raise exception 'A quiet time can''t start and end at the same minute.'; end if;
  update vestaboard.config set quiet = (select coalesce(jsonb_agg(jsonb_build_object('from', b->>'from', 'to', b->>'to') order by b->>'from'), '[]') from jsonb_array_elements(p->'blocks') b),
    quiet_all = coalesce((p->>'all')::boolean, false), force = coalesce((p->>'force')::boolean, false) where one;
  if vestaboard.quiet_until() >= now() + interval '23 hours 59 minutes' then raise exception 'That covers the whole day. Use Mute for that.'; end if;
end $_$;
CREATE FUNCTION vestaboard.quiet_until(p_at timestamp with time zone DEFAULT now()) RETURNS timestamp with time zone
    LANGUAGE plpgsql STABLE
    SET search_path TO ''
    AS $$
declare q jsonb := (select quiet from vestaboard.config); t timestamp := p_at at time zone 'America/Boise'; e timestamp; z timestamp := t + interval '1 day';
begin
  loop
    select max(t::date + (b->>'to')::time + case when (b->>'to')::time <= t::time then interval '1 day' else interval '0' end) into e
      from jsonb_array_elements(q) b
      where case when (b->>'from')::time < (b->>'to')::time then t::time >= (b->>'from')::time and t::time < (b->>'to')::time
        else t::time >= (b->>'from')::time or t::time < (b->>'to')::time end;
    exit when e is null;
    t := e;
    exit when t >= z;
  end loop;
  return case when t > p_at at time zone 'America/Boise' then t at time zone 'America/Boise' end;
end $$;
CREATE FUNCTION vestaboard.rot_base(OUT box bigint, OUT label text, OUT f text) RETURNS record
    LANGUAGE plpgsql STABLE
    SET search_path TO ''
    AS $$
declare r vestaboard.rotation; o vestaboard.outbox; last vestaboard.outbox; c vestaboard.config;
begin
  select * into r from vestaboard.rotation; select * into c from vestaboard.config;
  select * into o from vestaboard.outbox where source is distinct from 'rotate' and status = 'sent' order by id desc limit 1;
  select * into last from vestaboard.outbox where status = 'sent' order by id desc limit 1;
  box := coalesce(o.id, 0); label := o.label; f := o.f;
  if r.base_box = box and r.base_f is not null then label := r.base_label; f := r.base_f; end if;
  -- the Vestaboard app can change the board too, and its message counts
  if (c.live->>'at')::timestamptz > coalesce(last.sent_at, '-infinity') + interval '3 seconds'
      and vestaboard.rot_grid(c.live->>'f') is distinct from vestaboard.rot_grid(last.f) then label := 'Message'; f := c.live->>'f'; end if;
end $$;
CREATE FUNCTION vestaboard.rot_dress(p_words text[], p_code text) RETURNS text
    LANGUAGE plpgsql STABLE
    SET search_path TO ''
    AS $$
declare d vestaboard.designs; f text[]; para text[]; fixed boolean; m jsonb; roomy int; h int; w int; x int; a text[]; g text[]; up int; at int; wide int; fwide int;
begin
  select * into d from vestaboard.designs where code = p_code;
  if d.code is null or p_words is null then return null; end if;
  f := array(select u.x from unnest(p_words) with ordinality u(x, i) where u.x <> '' order by i);
  select max(length(q)) into wide from unnest(p_words) q; select max(length(q)) into fwide from unnest(f) q;
  -- choices, columns, puzzles and lines that were broken on purpose (the next word would have fit) stay as they are
  fixed := exists (select 1 from unnest(f) q where q ~ '  |--|^[A-F1-9][).:] ')
    or exists (select 1 from regexp_split_to_table(array_to_string(p_words, '|'), '\|\|+') q, lateral (select string_to_array(q, '|') l, (select max(length(y)) from string_to_table(q, '|') y) most) z,
      generate_series(2, cardinality(z.l)) j where length(z.l[j - 1]) + 1 + length(split_part(z.l[j], ' ', 1)) <= z.most);
  para := array(select regexp_replace(btrim(q), '\s+', ' ', 'g') from string_to_table(array_to_string(array(select case when u.x = '' then chr(10) else u.x end from unnest(p_words) with ordinality u(x, i) order by i), ' '), chr(10)) q where btrim(q) <> '');
  for roomy in reverse 1..0 loop
    for m in select e from jsonb_array_elements(d.rooms) with ordinality r(e, o) order by o loop
      h := (m->>1)::int - (m->>0)::int + 1; w := (m->>3)::int - (m->>2)::int + 1; x := case when w < 22 then roomy else 0 end; w := w - 2 * x;
      a := case when cardinality(p_words) <= h and wide <= w then p_words when cardinality(f) <= h and fwide <= w then f when not fixed then vestaboard.rot_lay(para, w, h) end;
      continue when a is null;
      g := string_to_array(replace(d.art, '.', ' '), '|'); up := (m->>0)::int + (h - cardinality(a)) / 2;
      for i in 1..cardinality(a) loop
        at := (m->>2)::int + x + (w - length(a[i])) / 2;
        g[up + i] := left(g[up + i], at) || a[i] || substr(g[up + i], at + length(a[i]) + 1);
      end loop;
      return array_to_string(g, '|');
    end loop;
  end loop;
  return null;
end $$;
CREATE FUNCTION vestaboard.rot_fresh() RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare r vestaboard.rotation; last vestaboard.outbox; o vestaboard.outbox; pace int := vestaboard.rot_pace(); p jsonb; n int; box bigint; idle interval;
begin
  select * into r from vestaboard.rotation; n := jsonb_array_length(r.pics);
  if pace is null then update vestaboard.rotation set pic_until = null, pic_box = null where one; return; end if;
  if n = 0 or vestaboard.quiet_until() is not null or vestaboard.quiet_until(now() + interval '3 minutes') is not null then return; end if;
  select * into last from vestaboard.outbox order by id desc limit 1;
  select * into o from vestaboard.outbox where source is distinct from 'rotate' order by id desc limit 1;
  idle := coalesce(now() - last.created_at, interval '1 day') + interval '20 seconds';
  if vestaboard.rot_lineup() then
    if not vestaboard.pic_room() or not (vestaboard.rot_pic_due() or idle >= make_interval(mins => pace)) then return; end if;
  else
    pace := least(pace, (select every from vestaboard.feed_cfg));
    if idle < make_interval(mins => pace) or (o.source in ('remote','schedule') and o.created_at > now() - interval '10 minutes') then return; end if;
    if not (vestaboard.rot_pic_due() or idle >= make_interval(mins => 2 * pace)) then return; end if;
  end if;
  p := r.pics->(r.pic % n);
  perform vestaboard.push(p->>'title', 'rotate', p->>'f', ' ');
  select max(id) into box from vestaboard.outbox;
  if box is distinct from last.id then
    update vestaboard.rotation set pic = r.pic % n + 1, pic_at = now(), pic_until = now() + interval '110 seconds', pic_box = box where one;
  end if;
end $$;
CREATE FUNCTION vestaboard.rot_grid(t text) RETURNS text[]
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
  with l as (select (string_to_array(coalesce(t,''),'|'))[1:6] a), n as (select a, cardinality(a) c, (6 - cardinality(a)) / 2 up from l)
  select array(select rpad(repeat(' ', (22 - length(s)) / 2) || s, 22) from (select left(coalesce(a[i - up], ''), 22) s, i from n, generate_series(1, 6) i) x order by i) from n $$;
CREATE FUNCTION vestaboard.rot_lay(p text[], p_cols integer, p_max integer) RETURNS text[]
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO ''
    AS $$
declare a text[]; best text[]; l text; w text; t text; c int := p_cols; longest int;
begin
  select max(length(x)) into longest from unnest(p) q, string_to_table(q, ' ') x;
  while c >= greatest(longest, 1) and (best is null or c > 5) loop
    a := '{}';
    foreach t in array p loop
      l := '';
      foreach w in array string_to_array(t, ' ') loop
        if l = '' then l := w; elsif length(l) + 1 + length(w) <= c then l := l || ' ' || w; else a := a || l; l := w; end if;
      end loop;
      a := a || l;
    end loop;
    exit when cardinality(a) > coalesce(cardinality(best), p_max);
    best := a; c := c - 1;
  end loop;
  return best;
end $$;
CREATE FUNCTION vestaboard.rot_lineup() RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  select (select running from vestaboard.config) and exists (select 1 from vestaboard.schedule where status = 'waiting' and at < now() + interval '60 minutes') $$;
CREATE FUNCTION vestaboard.rot_new() RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  select vestaboard.rot_lineup() or exists (select 1 from vestaboard.feeds where is_on and id <> 'chime') $$;
CREATE FUNCTION vestaboard.rot_pace() RETURNS integer
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  select least(case when cardinality(borders) > 0 then border_every end, case when jsonb_array_length(pics) > 0 then pic_every end)
  from vestaboard.rotation where is_on and coalesce(until > now(), true) and (select rows from vestaboard.config) = 6 $$;
CREATE FUNCTION vestaboard.rot_pic_due() RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  select jsonb_array_length(pics) > 0 and vestaboard.rot_pace() is not null and coalesce(pic_at <= now() - make_interval(mins => pic_every, secs => -20), true) from vestaboard.rotation $$;
CREATE FUNCTION vestaboard.rot_pick(p_words text[], p_borders text[], p_from integer, OUT n integer, OUT f text) RETURNS record
    LANGUAGE plpgsql STABLE
    SET search_path TO ''
    AS $$
declare i int; c int := cardinality(p_borders);
begin
  n := 0;
  if p_words is null or c = 0 then return; end if;
  for i in 0..c - 1 loop
    n := (greatest(p_from, 1) - 1 + i) % c + 1;
    f := vestaboard.rot_dress(p_words, p_borders[n]);
    if f is not null then return; end if;
  end loop;
  n := 0;
end $$;
CREATE FUNCTION vestaboard.rot_tick() RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare r vestaboard.rotation; b record; w text[]; k record; p jsonb; n int; shown text; is_over boolean; was bigint; box bigint;
begin
  select * into r from vestaboard.rotation;
  is_over := r.until <= now();
  if r.is_on and is_over then update vestaboard.rotation set is_on = false where one; end if;
  if not r.is_on and r.pic_until is null then return; end if;
  -- anything that went up after the picture has already replaced it
  if r.pic_until is not null and exists (select 1 from vestaboard.outbox where id > r.pic_box and source is distinct from 'rotate') then
    update vestaboard.rotation set pic_until = null, pic_box = null where one; r.pic_until := null;
    if not r.is_on then return; end if;
  end if;
  if (select created_at from vestaboard.outbox order by id desc limit 1) > now() - interval '50 seconds' then return; end if;
  -- a picture that is up still comes down when quiet hours start
  if vestaboard.rot_wait(case when r.pic_until is null then vestaboard.quiet_until() end) is not null then return; end if;
  select * into b from vestaboard.rot_base(); w := vestaboard.rot_words(b.f);
  if b.label is distinct from (select label from vestaboard.outbox where id = b.box) or r.base_box is distinct from b.box then
    update vestaboard.rotation set base_box = b.box, base_label = b.label, base_f = b.f where one;
  end if;
  n := jsonb_array_length(r.pics); was := coalesce((select max(id) from vestaboard.outbox), 0);
  select f into shown from vestaboard.outbox where status = 'sent' order by id desc limit 1; if vestaboard.rot_new() and not (r.is_on and not coalesce(is_over, false) and r.cur = 0 and (select q.n from vestaboard.rot_pick(w, r.borders, 1) q) > 0) then perform vestaboard.rot_fresh(); return; end if;
  if r.pic_until is not null then
    if r.pic_until > now() and r.is_on and not is_over then return; end if;
    if b.f is not null and btrim(translate(b.f, '|', '')) <> '' then
      select * into k from vestaboard.rot_pick(w, r.borders, r.cur);
      perform vestaboard.push(b.label, 'rotate', coalesce(k.f, b.f), ' ');
      if (select max(id) from vestaboard.outbox) > was then
        update vestaboard.rotation set pic_until = null, pic_box = null, cur = case when k.n > 0 then k.n else cur end where one;
      end if;
      return;
    end if;
    update vestaboard.rotation set pic_until = null, pic_box = null where one;
  end if;
  if not r.is_on or is_over then return; end if;
  -- A picture goes up for two minutes, then the message comes back. The lineup has its own pictures, so ours wait for it.
  if n > 0 and coalesce(r.pic_at <= now() - make_interval(mins => r.pic_every, secs => -20), true)
      and vestaboard.pic_room()
      and vestaboard.quiet_until(now() + interval '3 minutes') is null then
    p := r.pics->(r.pic % n);
    perform vestaboard.push(p->>'title', 'rotate', p->>'f', ' ');
    select max(id) into box from vestaboard.outbox;
    if box > was then update vestaboard.rotation set pic = r.pic % n + 1, pic_at = now(), pic_until = now() + interval '110 seconds', pic_box = box where one; end if;
    return;
  end if;
  if cardinality(r.borders) > 0 and coalesce(r.border_at <= now() - make_interval(mins => r.border_every, secs => -20), true) then
    select * into k from vestaboard.rot_pick(w, r.borders, r.cur % cardinality(r.borders) + 1);
    if k.n = 0 then return; end if;
    if k.f is distinct from array_to_string(vestaboard.rot_grid(shown), '|') then
      perform vestaboard.push(b.label, 'rotate', k.f, ' ');
      if (select coalesce(max(id), 0) from vestaboard.outbox) = was then return; end if;
    end if;
    update vestaboard.rotation set cur = k.n, border_at = now() where one;
  end if;
end $$;
CREATE FUNCTION vestaboard.rot_turn(p_pace integer) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  select vestaboard.rot_pace() is not null and (vestaboard.rot_pic_due()
    or coalesce((select source = 'rotate' and created_at > now() - make_interval(mins => p_pace, secs => -20) from vestaboard.outbox order by id desc limit 1), false)) $$;
CREATE FUNCTION vestaboard.rot_wait(p_quiet timestamp with time zone DEFAULT vestaboard.quiet_until()) RETURNS text
    LANGUAGE plpgsql STABLE
    SET search_path TO ''
    AS $$
declare c vestaboard.config; last vestaboard.outbox; o vestaboard.outbox;
begin
  select * into c from vestaboard.config;
  select * into last from vestaboard.outbox order by id desc limit 1;
  select * into o from vestaboard.outbox where source is distinct from 'rotate' order by id desc limit 1;
  return case
    when c.pause_until > now() then 'Waiting: the board is muted.'
    when p_quiet is not null then 'Quiet hours until ' || to_char(p_quiet at time zone 'America/Boise', 'FMHH12:MI AM') || '.'
    when c.rows <> 6 then 'Designs are made for the large board.'
    when last.status in ('pending','sending') and last.created_at > now() - interval '5 minutes' then 'Waiting: a message is on its way.'
    when last.status = 'failed' and last.created_at > now() - interval '10 minutes' then 'Waiting: the last message did not go through.'
    when o.source in ('mail','calendar') and o.created_at > now() - interval '30 minutes' then 'Waiting: an email or a reminder is up.'
    -- a message sent by hand holds the board, and a new border around it does not replace it
    when c.hold_until > now() and o.source is distinct from 'remote' then 'Waiting: another message has the board for a few minutes.'
    when (select answer_id from vestaboard.feed_cfg) is not null then 'Waiting: a trivia answer is coming up.'
    when c.running and exists (select 1 from vestaboard.schedule where status = 'waiting' and at < now() + interval '70 seconds') then 'Waiting: the lineup is about to change.'
  end;
end $$;
CREATE FUNCTION vestaboard.rot_wear(p_f text) RETURNS text
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare r vestaboard.rotation; k record;
begin
  select * into r from vestaboard.rotation;
  if not r.is_on or r.until <= now() or cardinality(r.borders) = 0 or (select rows from vestaboard.config) <> 6 then return p_f; end if;
  select * into k from vestaboard.rot_pick(vestaboard.rot_words(p_f), r.borders, r.cur % cardinality(r.borders) + 1);
  if k.f is null then return p_f; end if;
  update vestaboard.rotation set cur = k.n, border_at = now() where one;
  return k.f;
exception when others then return p_f;
end $$;
CREATE FUNCTION vestaboard.rot_words(t text) RETURNS text[]
    LANGUAGE plpgsql STABLE
    SET search_path TO ''
    AS $_$
declare g text[] := vestaboard.rot_grid(t); flat text := array_to_string(g, '|'); a text;
begin
  select d.art into a from vestaboard.designs d where flat like d.pat order by length(replace(d.art, '.', '')) desc limit 1;
  if a is not null then
    select string_agg(case when substr(a, i, 1) in ('.', '|') then substr(flat, i, 1) else ' ' end, '' order by i) into flat from generate_series(1, length(flat)) i;
    g := string_to_array(flat, '|');
  end if;
  if g[1] ~ '^[a-z]{22}$' then g[1] := ''; end if;
  if g[6] ~ '^[a-z]{22}$' then g[6] := ''; end if;
  if array_to_string(g, '') ~ '[a-z]' or btrim(array_to_string(g, '')) = '' then return null; end if;
  while btrim(g[1]) = '' loop g := g[2:]; end loop;
  while btrim(g[cardinality(g)]) = '' loop g := g[1:cardinality(g) - 1]; end loop;
  return array(select btrim(x) from unnest(g) with ordinality u(x, i) order by i);
end $_$;
CREATE FUNCTION vestaboard.same_story(a text, b text) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
  select count(*) >= 3 from (select m[1] from regexp_matches(lower(a),'([a-z0-9]{5,})','g') m intersect select m[1] from regexp_matches(lower(b),'([a-z0-9]{5,})','g') m) x $$;
CREATE FUNCTION vestaboard.say_time(t timestamp with time zone) RETURNS text
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  select replace(to_char(t at time zone 'America/Boise', 'FMHH12:MI AM'), ':00', '') || case (t at time zone 'America/Boise')::date - (now() at time zone 'America/Boise')::date when 0 then '' when 1 then ' tomorrow' else ' ' || to_char(t at time zone 'America/Boise', 'FMDay') end $$;
CREATE FUNCTION vestaboard.song_tick() RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare c vestaboard.config;
begin
  update vestaboard.song set restore_at = null where one and restore_at < now();
  if not found then return; end if;
  select * into c from vestaboard.config;
  update vestaboard.song set flips = '{"transition":"classic","transitionSpeed":"fast"}' where one; perform net.http_post(url:=c.url, body:='{"flips":true}'::jsonb,
    timeout_milliseconds:=60000);
end $$;
CREATE FUNCTION vestaboard.story_say(p_title text, p_n integer) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare s vestaboard.story;
begin
  select * into s from vestaboard.story;
  if s.source = 'remote' then update vestaboard.config set hold_until = greatest(hold_until, now() + interval '4 minutes') where one; end if;
  perform vestaboard.push(coalesce(s.frames->(p_n - 1)->>'label', p_title || ' ' || p_n || ' of ' || jsonb_array_length(s.frames)), s.source, s.frames->(p_n - 1)->>'f', upper(left(p_title, 15)));
  update vestaboard.story set step = p_n, box = (select max(id) from vestaboard.outbox), swept = false where one;
end $$;
CREATE FUNCTION vestaboard.story_step() RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare s vestaboard.story; c vestaboard.config; x vestaboard.outbox; due timestamptz;
begin
  select * into s from vestaboard.story for update;
  select * into c from vestaboard.config;
  select * into x from vestaboard.outbox order by id desc limit 1;
  if s.playing and x.id = s.box and x.status in ('pending','sending') and x.created_at > now() - interval '90 seconds' then return; end if;
  if not s.playing or x.id is distinct from s.box or x.status <> 'sent' or c.pause_until > now() or s.step >= jsonb_array_length(s.frames)
    or (s.source = 'art' and vestaboard.quiet_until() is not null) then
    update vestaboard.story set playing = false where one;
    -- half a minute for a sweep to finish, then song_tick() puts the usual flips back. A song that has just started set a later time, and keeps it.
    update vestaboard.song set restore_at = least(restore_at, now() + interval '30 seconds') where one and restore_at <= now() + interval '3 minutes' and s.playing;
    perform cron.unschedule(jobname) from cron.job where jobname = 'vestaboard-story';
    return;
  end if;
  due := x.sent_at + make_interval(secs => coalesce((s.frames->s.step->>'wait')::int, 60));
  -- the flip style has to be set before the message it is for, and after the last one has finished moving
  if (s.frames->s.step->>'sweep')::boolean and not s.swept then
    if now() < due - interval '25 seconds' then return; end if;
    update vestaboard.story set swept = true where one;
    update vestaboard.song set restore_at = now() + interval '3 minutes' where one;
    update vestaboard.song set flips = '{"transition":"wave","transitionSpeed":"gentle"}' where one; perform net.http_post(url:=c.url, body:='{"flips":true}'::jsonb,
      timeout_milliseconds:=60000);
    return;
  end if;
  if now() >= due then perform vestaboard.story_say(s.title, s.step + 1); end if;
end $$;
CREATE FUNCTION vestaboard.sun_tick(p_now timestamp with time zone DEFAULT now()) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare s vestaboard.sun; c vestaboard.config; v record; k text; was bigint; d date := (p_now at time zone 'America/Boise')::date;
begin
  select * into s from vestaboard.sun for update;
  if not s.is_on then return; end if;
  select * into v from vestaboard.sun_views(d) x where p_now >= x.opens and p_now < x.closes order by x.at desc limit 1;
  k := d || ' ' || v.id;
  if v.id is null or s.shown is not distinct from k then return; end if;
  select * into c from vestaboard.config;
  if vestaboard.rot_wait(vestaboard.quiet_until(p_now)) is not null or greatest(c.hold_until, c.pause_until) > p_now
    or (c.running and exists (select 1 from vestaboard.schedule where status = 'waiting' and at < p_now + interval '60 minutes'))
    or (extract(minute from p_now) > 40 and (select is_on from vestaboard.feeds where id = 'chime'))
    or exists (select 1 from vestaboard.outbox where source is distinct from 'rotate' and not vestaboard.art_tail(source, label) and created_at > p_now - interval '19 minutes 40 seconds') then return; end if;
  was := coalesce((select max(id) from vestaboard.outbox), 0);
  perform vestaboard.push(v.title, 'sun', v.f, ' ');
  if exists (select 1 from vestaboard.outbox where id > was and source = 'sun') then update vestaboard.sun set shown = k, shown_at = p_now where one; end if;
end $$;
CREATE FUNCTION vestaboard.sun_times(d date, OUT sunrise timestamp with time zone, OUT noon timestamp with time zone, OUT sunset timestamp with time zone, OUT dark timestamp with time zone) RETURNS record
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO ''
    AS $$
declare lat float8 := 43.615; j float8 := (d - date '2000-01-01') + 116.202 / 360; m float8; l float8; t float8; s float8;
  zero timestamptz := timestamptz '2000-01-01 12:00:00+00';
begin
  m := (357.5291 + 0.98560028 * j)::numeric % 360;
  l := m + 1.9148 * sind(m) + 0.02 * sind(2 * m) + 0.0003 * sind(3 * m) + 282.9372;
  t := j + 0.0053 * sind(m) - 0.0069 * sind(2 * l);
  s := asind(sind(l) * sind(23.4397));
  noon := zero + t * interval '1 day';
  sunrise := noon - acosd((sind(-0.833) - sind(lat) * sind(s)) / (cosd(lat) * cosd(s))) / 360 * interval '1 day';
  sunset := noon + (noon - sunrise);
  dark := noon + acosd((sind(-12) - sind(lat) * sind(s)) / (cosd(lat) * cosd(s))) / 360 * interval '1 day';
end $$;
CREATE FUNCTION vestaboard.sun_views(d date) RETURNS TABLE(id text, title text, at timestamp with time zone, opens timestamp with time zone, closes timestamp with time zone, f text)
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  select v.id, v.title, v.at, v.at - v.a * interval '1 minute', v.at + v.b * interval '1 minute', v.f from vestaboard.sun_times(d) t, lateral (values
    ('dawn', 'Mountain at dawn', t.sunrise, 15, 45, 'ooooooowwwoooooooooooo|oooooowwwwwooooooooooo|ooooowwvwvwwooowwwoooo|yyoovvvvvvvvvovvvvvooo|yyyvvvvvvvvvvvvvvvvvoo|gggggggggggggggggggggg'),
    ('noon', 'Mountain at noon', t.noon, 30, 60, 'bbbbbbbwwwbbbbbbbbyybb|bbbbbbwwwwwbbbbbbbyybb|bbbbbwwvwvwwbbbwwwbbbb|bbbbvvvvvvvvvbvvvvvbbb|bbbvvvvvvvvvvvvvvvvvbb|gggggggggggggggggggggg'),
    ('dusk', 'Mountain at dusk', t.sunset, 15, 45, 'bbbbbbbwwwbbbbbbbbbbbb|bbbbbbwwwwwbbbbbbbbbbb|bbbbbwwvwvwwbbbwwwbbbb|oooovvvvvvvvvovvvvvoyy|ooovvvvvvvvvvvvvvvvvyy|gggggggggggggggggggggg'),
    ('night', 'Mountain at night', t.dark, 0, 90, ' .     www   .    ww  |    . wwwww    .  ww  | +   wwvwvww   www    |    vvvvvvvvv vvvvv   |   vvvvvvvvvvvvvvvvv  |gggggggggggggggggggggg')
  ) v(id, title, at, a, b, f) $$;
CREATE FUNCTION vestaboard.tick() RETURNS void
    LANGUAGE plpgsql
    AS $$
declare s record; c vestaboard.config; prev text;
begin
  select * into c from vestaboard.config;
  if c.later is not null and vestaboard.quiet_until() is null and not coalesce(greatest(c.hold_until, c.pause_until) > now(), false) then
    update vestaboard.config set later = null, hold_until = now() + interval '4 minutes' where one returning hold_until into c.hold_until;
    perform vestaboard.push(c.later->>'label', 'mail', c.later->>'f', '');
  end if;
  update vestaboard.schedule set status='missed' where status='waiting' and at < now()-interval '3 minutes';
  for s in select x.at, m.* from vestaboard.schedule x join vestaboard.messages m on m.id=x.msg
           where x.status='waiting' and x.at<=now() order by x.at limit 1 loop
    select status into prev from vestaboard.schedule where at<s.at order by at desc limit 1;
    if not c.running or (c.quiet_all and vestaboard.quiet_until() is not null) or coalesce(c.hold_until>now(),false) or (s.kind='answer' and prev is distinct from 'sent') then
      update vestaboard.schedule set status='skipped' where at=s.at;
    else
      update vestaboard.schedule set status='sent' where at=s.at;
      perform vestaboard.push(s.title,'schedule',s.f,s.n);
    end if;
  end loop;
end $$;
CREATE FUNCTION vestaboard.voice(p jsonb) RETURNS text
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare what text := p->>'do'; mins int := round((p->>'minutes')::numeric); c vestaboard.config; f vestaboard.feeds; i vestaboard.feed_items; w vestaboard.weather;
  till timestamptz; slot timestamptz; early boolean := false; d jsonb; s text; was bigint;
  quiet timestamptz := vestaboard.quiet_until();
begin
  select * into c from vestaboard.config;
  if c.pause_until <= now() then c.pause_until := null; end if;
  if what = 'pause' then
    if p ? 'minutes' then
      if mins not between 1 and 1440 then return 'I can pause for up to a day. For longer, say pause until I say resume.'; end if;
      till := now() + make_interval(mins => mins);
    elsif p ? 'until' then
      -- the next time any clock it could mean comes round, so "until eight" said at noon is this evening
      select min(z.t + case when z.t <= now() + interval '1 minute' then interval '1 day' else interval '0' end) into till
        from (select ((now() at time zone 'America/Boise')::date + u::time) at time zone 'America/Boise' t from jsonb_array_elements_text(p->'until') u) z;
    else till := 'infinity'; end if;
    -- as in the app, a pause never runs over the start of a lineup: it ends a minute before
    if c.running then
      select min(at) into slot from vestaboard.schedule where status = 'waiting' and at > now();
      if slot > now() + interval '2 minutes' and till > slot - interval '1 minute' and not exists (select 1 from vestaboard.schedule where at >= slot - interval '2 hours' and at < slot) then
        till := slot - interval '1 minute'; early := true;
      end if;
    end if;
    perform vestaboard.mail_do('mail_pause', '{}');
    update vestaboard.config set pause_until = till, hold_until = till where one;
    return case when till = 'infinity' then 'Paused until you say resume.' else 'Paused until ' || vestaboard.say_time(till) || case when early then ', when the lineup starts.' else '.' end end;
  elsif what = 'extend' then
    if c.pause_until is null then return 'The board isn''t paused. Say pause for 30 minutes.'; end if;
    if c.pause_until = 'infinity' then return 'It''s already paused until you say resume.'; end if;
    if mins not between 1 and 1440 then return 'I can add up to a day.'; end if;
    till := c.pause_until + make_interval(mins => mins);
    update vestaboard.config set pause_until = till, hold_until = greatest(hold_until, till) where one;
    return 'Now paused until ' || vestaboard.say_time(till) || '.';
  elsif what = 'resume' then
    s := case when quiet is not null then ' Quiet hours last until ' || vestaboard.say_time(quiet) || '.' else '' end;
    if c.pause_until is null then return 'The board isn''t paused.' || s; end if;
    perform vestaboard.api('resume');
    return 'The board is back on.' || s;
  elsif what = 'status' then
    if c.pause_until = 'infinity' then return 'The board is paused until you say resume.'; end if;
    if c.pause_until is not null then return 'The board is paused until ' || vestaboard.say_time(c.pause_until) || '.'; end if;
    if quiet is not null then return 'It''s quiet hours until ' || vestaboard.say_time(quiet) || '.'; end if;
    select string_agg(lower(name), ', ' order by sort) into s from vestaboard.feeds where is_on;
    return 'The board is on.' || coalesce(' These take turns: ' || s || '.', ' No feeds are on.');
  elsif what = 'read' then
    -- lowercase letters and signs are colored tiles, not words
    select btrim(regexp_replace(regexp_replace(o.f, '[a-z♥_+]|\.{2,}|\|', ' ', 'g'), '\s+', ' ', 'g')) into s from vestaboard.outbox o where o.status = 'sent' order by o.id desc limit 1;
    return case when s is null then 'I haven''t put anything up yet.' when s !~ '[A-Z0-9]' then 'It''s showing a picture.' else 'It says: ' || lower(s) end;
  elsif what = 'feed' then
    update vestaboard.feeds set is_on = (p->>'on')::boolean where id = p->>'id' returning * into f;
    if not found then return 'The board doesn''t have that.'; end if;
    return f.name || case when f.is_on then ' is on.' else ' is off.' end || case when f.is_on and c.pause_until is not null then ' The board is still paused.' else '' end;
  elsif what = 'pace' then
    if mins not in (15,20,30,45,60,75,90,105,120) then return 'I can change it every 15 minutes, 20 minutes, 30 minutes, 45 minutes, or up to every 2 hours.'; end if;
    update vestaboard.feed_cfg set every = mins where one;
    return 'A new message every ' || case mins when 60 then 'hour.' when 120 then '2 hours.' else mins || ' minutes.' end;
  elsif what = 'borders' then
    if (p->>'on')::boolean then
      update vestaboard.rotation set is_on = true, until = now() + make_interval(hours => hours), cur = 0, border_at = null, pic = 0, pic_at = now()
        where one and cardinality(borders) > 0 returning until into till;
      if not found then return 'Pick some borders in the app first.'; end if;
      return 'The borders are on until ' || vestaboard.say_time(till) || '.' || case when c.pause_until is not null then ' The board is still paused.' else '' end;
    end if;
    update vestaboard.rotation set is_on = false, pic_until = case when pic_until is not null then now() end where one;
    return 'The borders are off.';
  elsif what = 'next' then
    if p->>'id' = 'trivia' then
      if c.pause_until is not null then return 'The board is paused, so the answer couldn''t follow. Say resume first.'; end if;
      if quiet is not null then return 'It''s quiet hours, so the answer couldn''t follow.'; end if;
      if not (select is_on from vestaboard.feeds where id = 'trivia') then return 'Trivia is off. Say turn on trivia first.'; end if;
    end if;
    was := coalesce((select max(id) from vestaboard.outbox), 0);
    for f in select * from vestaboard.feeds where case when p ? 'id' then id = p->>'id' else is_on and id <> 'chime' and (id <> 'trivia' or (c.pause_until is null and quiet is null)) end order by last_at nulls first, sort loop
      for n in 1..5 loop
        i := vestaboard.feed_next(f.id);
        exit when i.id is null;
        update vestaboard.feed_items set shown_at = now() where id = i.id;
        s := vestaboard.feed_draw(i);
        exit when s is not null;
      end loop;
      continue when i.id is null or s is null;
      perform vestaboard.mail_do('mail_pause', '{}');
      update vestaboard.feeds set last_at = now() where id = f.id;
      -- asked for by hand, so it goes up during a pause too
      perform vestaboard.push(f.name, case when c.pause_until is null then 'feed' else 'remote' end, s, coalesce(array_to_string(vestaboard.wrap(vestaboard.board_text(i.body), 15, 3), '|'), ' '));
      if f.id = 'trivia' then
        update vestaboard.feed_cfg set answer_id = i.id, answer_at = now() + interval '170 seconds', asked_box = (select max(id) from vestaboard.outbox where id > was) where one;
        return 'A trivia question is going up. The answer follows in 3 minutes.';
      end if;
      return 'It''s going on the board.';
    end loop;
    return case when p ? 'id' then 'There''s nothing new for that right now.' else 'There''s nothing to show. Say turn on the news.' end;
  elsif what = 'weather' then
    perform vestaboard.weather_step(true);
    select * into w from vestaboard.weather;
    if coalesce(w.at < now() - interval '1 hour', true) then
      if w.req is not null then return null; end if;
      return 'The forecast isn''t answering. Try again in a few minutes.';
    end if;
    d := vestaboard.weather_draw();
    if d is null then return 'The forecast isn''t answering. Try again in a few minutes.'; end if;
    perform vestaboard.mail_do('mail_pause', '{}');
    perform vestaboard.api('text', encode(convert_to(jsonb_build_object('label', 'Weather', 'f', d->>'f', 'n', d->>'n')::text, 'UTF8'), 'base64'));
    return initcap(split_part(d->>'f', '|', 1)) || ': ' || lower(replace(replace(split_part(d->>'f', '||', 2), ' LOW ', ', LOW '), '|', ', ')) || '.';
  elsif what = 'email' then
    select id into s from vestaboard.mail order by at desc limit 1;
    if s is null then return 'There are no emails.'; end if;
    perform vestaboard.mail_do('mail_play', jsonb_build_object('id', s));
    return 'Playing the latest email.';
  elsif what = 'email_stop' then
    if not coalesce((select playing from vestaboard.reader), false) then return 'No email is playing.'; end if;
    perform vestaboard.mail_do('mail_pause', '{}');
    return 'Stopped.';
  elsif what = 'email_next' then
    if not coalesce((select playing from vestaboard.reader), false) then return 'No email is playing.'; end if;
    perform vestaboard.mail_do('mail_resume', '{}');
    return 'Next page.';
  elsif what = 'unclear' then return 'For how long? Say pause for 90 minutes, or pause until eight.';
  elsif what = 'help' then return 'Say pause for 90 minutes, resume, show the weather, show trivia, turn off the news, or what''s on the board. Or say a message, or ask a question.';
  end if;
  return null;
end $$;
CREATE FUNCTION vestaboard.weather_draw(p_now timestamp with time zone DEFAULT now()) RETURNS jsonb
    LANGUAGE plpgsql STABLE
    SET search_path TO ''
    AS $_$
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
end $_$;
CREATE FUNCTION vestaboard.weather_step(p_ask boolean) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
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
CREATE FUNCTION vestaboard.wrap(t text, p_cols integer, p_max integer) RETURNS text[]
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO ''
    AS $$
declare w text; l text; a text[]; best text[]; c int := p_cols;
begin
  if t is null or t = '' then return null; end if;
  loop
    a := '{}'; l := '';
    foreach w in array string_to_array(t,' ') loop
      if length(w) > c then return best; end if;
      if l = '' then l := w; elsif length(l)+1+length(w) <= c then l := l||' '||w; else a := a||l; l := w; end if;
    end loop;
    a := a||l;
    if cardinality(a) > p_max or (best is not null and cardinality(a) > cardinality(best)) then return best; end if;
    best := a; c := c-1;
  end loop;
end $$;
CREATE TABLE vestaboard.art (
    shelf text NOT NULL,
    title text NOT NULL,
    frames jsonb NOT NULL,
    sort integer NOT NULL,
    is_on boolean DEFAULT true NOT NULL,
    round integer DEFAULT 0 NOT NULL,
    shown_at timestamp with time zone
);
CREATE TABLE vestaboard.cal (
    one boolean DEFAULT true NOT NULL,
    running boolean DEFAULT true NOT NULL,
    name text DEFAULT ''::text NOT NULL,
    quiet_from time without time zone DEFAULT '22:00:00'::time without time zone NOT NULL,
    quiet_to time without time zone DEFAULT '06:00:00'::time without time zone NOT NULL,
    checked_at timestamp with time zone,
    error text,
    CONSTRAINT cal_one_check CHECK (one)
);
CREATE TABLE vestaboard.cal_event (
    uid text NOT NULL,
    at timestamp with time zone NOT NULL,
    title text NOT NULL,
    place text DEFAULT ''::text NOT NULL
);
CREATE TABLE vestaboard.cal_shown (
    uid text NOT NULL,
    at timestamp with time zone NOT NULL,
    lead integer NOT NULL,
    shown_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE vestaboard.config (
    one boolean DEFAULT true NOT NULL,
    running boolean DEFAULT false NOT NULL,
    rows integer,
    cols integer,
    hold_until timestamp with time zone,
    url text,
    pause_until timestamp with time zone,
    later jsonb,
    live jsonb,
    live_asked timestamp with time zone,
    quiet jsonb DEFAULT '[{"to": "07:00", "from": "22:00"}]'::jsonb NOT NULL,
    quiet_all boolean DEFAULT false NOT NULL,
    force boolean DEFAULT false NOT NULL,
    CONSTRAINT config_one_check CHECK (one)
);
CREATE TABLE vestaboard.designs (
    code text NOT NULL,
    title text NOT NULL,
    art text NOT NULL,
    pat text NOT NULL,
    rooms jsonb NOT NULL
);
CREATE TABLE vestaboard.door (
    mark text NOT NULL,
    seen_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE vestaboard.door_try (
    at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    place text NOT NULL
);
CREATE TABLE vestaboard.feed_cfg (
    one boolean DEFAULT true NOT NULL,
    every integer DEFAULT 10 NOT NULL,
    answer_id bigint,
    answer_at timestamp with time zone,
    asked_box bigint,
    CONSTRAINT feed_cfg_every_check CHECK (((every >= 5) AND (every <= 120))),
    CONSTRAINT feed_cfg_one_check CHECK (one)
);
ALTER TABLE vestaboard.feed_items ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME vestaboard.feed_items_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);
CREATE TABLE vestaboard.feed_reqs (
    id bigint NOT NULL,
    feed text NOT NULL,
    url text
);
CREATE TABLE vestaboard.feed_sources (
    url text NOT NULL,
    name text NOT NULL,
    keep interval NOT NULL,
    error text
);
CREATE TABLE vestaboard.feeds (
    id text NOT NULL,
    name text NOT NULL,
    note text NOT NULL,
    sort integer NOT NULL,
    is_on boolean DEFAULT false NOT NULL,
    last_at timestamp with time zone,
    urls text[] DEFAULT '{}'::text[] NOT NULL,
    every interval,
    asked_at timestamp with time zone,
    error text
);
CREATE TABLE vestaboard.mail (
    id text NOT NULL,
    name text NOT NULL,
    subject text NOT NULL,
    at timestamp with time zone NOT NULL,
    body text NOT NULL,
    pages jsonb NOT NULL
);
CREATE TABLE vestaboard.mail_from (
    address text NOT NULL,
    name text NOT NULL,
    CONSTRAINT mail_from_address_check CHECK ((address = lower(address)))
);
CREATE TABLE vestaboard.messages (
    id text NOT NULL,
    title text NOT NULL,
    kind text NOT NULL,
    f text NOT NULL,
    n text NOT NULL,
    sort integer
);
CREATE TABLE vestaboard.outbox (
    id bigint NOT NULL,
    label text,
    source text,
    f text NOT NULL,
    n text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    detail text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    sent_at timestamp with time zone
);
ALTER TABLE vestaboard.outbox ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME vestaboard.outbox_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);
ALTER TABLE vestaboard.plans ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME vestaboard.plans_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);
CREATE TABLE vestaboard.read_link (
    one boolean DEFAULT true NOT NULL,
    key text DEFAULT encode(extensions.gen_random_bytes(16), 'hex'::text) NOT NULL,
    CONSTRAINT read_link_one_check CHECK (one)
);
CREATE TABLE vestaboard.reader (
    one boolean DEFAULT true NOT NULL,
    mail text,
    page integer DEFAULT 0 NOT NULL,
    playing boolean DEFAULT false NOT NULL,
    since bigint DEFAULT 0 NOT NULL,
    secs integer DEFAULT 20 NOT NULL,
    CONSTRAINT reader_one_check CHECK (one),
    CONSTRAINT reader_secs_check CHECK ((secs = ANY (ARRAY[20, 30, 60])))
);
CREATE TABLE vestaboard.rotation (
    one boolean DEFAULT true NOT NULL,
    is_on boolean DEFAULT false NOT NULL,
    until timestamp with time zone,
    borders text[] DEFAULT '{}'::text[] NOT NULL,
    pics jsonb DEFAULT '[]'::jsonb NOT NULL,
    border_every integer DEFAULT 10 NOT NULL,
    pic_every integer DEFAULT 30 NOT NULL,
    hours integer,
    cur integer DEFAULT 0 NOT NULL,
    border_at timestamp with time zone,
    pic integer DEFAULT 0 NOT NULL,
    pic_at timestamp with time zone,
    pic_until timestamp with time zone,
    pic_box bigint,
    base_box bigint,
    base_f text,
    base_label text,
    arts text,
    CONSTRAINT rotation_one_check CHECK (one)
);
CREATE TABLE vestaboard.schedule (
    at timestamp with time zone NOT NULL,
    msg text NOT NULL,
    status text DEFAULT 'waiting'::text NOT NULL
);
CREATE TABLE vestaboard.song (
    one boolean DEFAULT true NOT NULL,
    restore_at timestamp with time zone,
    heard jsonb,
    flips jsonb,
    CONSTRAINT song_one_check CHECK (one)
);
CREATE TABLE vestaboard.story (
    one boolean DEFAULT true NOT NULL,
    playing boolean DEFAULT false NOT NULL,
    title text,
    frames jsonb,
    step integer DEFAULT 0 NOT NULL,
    box bigint,
    swept boolean DEFAULT false NOT NULL,
    source text DEFAULT 'remote'::text NOT NULL,
    CONSTRAINT story_one_check CHECK (one)
);
CREATE TABLE vestaboard.sun (
    one boolean DEFAULT true NOT NULL,
    is_on boolean DEFAULT false NOT NULL,
    shown text,
    shown_at timestamp with time zone,
    CONSTRAINT sun_one_check CHECK (one)
);
CREATE TABLE vestaboard.weather (
    one boolean DEFAULT true NOT NULL,
    place text NOT NULL,
    url text NOT NULL,
    periods jsonb,
    at timestamp with time zone,
    asked_at timestamp with time zone,
    req bigint,
    error text,
    CONSTRAINT weather_one_check CHECK (one)
);
INSERT INTO vestaboard.art VALUES
	('Tile art', 'Umbrella', '[{"f": "/  /  / rrrrr  /  /  /|  /  /rrrrrrrrr  /  / | /  /rrrrrrrrrrr/  /  |/  /    w I       /  /|  /     b J w    /  / | /  /   b   y   /  /  "}]', 1, true, 0, NULL),
	('Tile art', 'Bookshelf', '[{"f": "rr  w  P  bb       gT |rrbMwggO rbbHw  g  gAr|rrbAwggEyrbbOw ggg gLr|rrbPwggMyrbbMw  g  gEr|rrbSwggSyrbbEw www gSr|oooooooooooooooooooooo"}]', 2, true, 0, NULL),
	('Tile art', 'Piano', '[{"f": "ww  w  wwww  w  w  www|ww  w  wwww  w  w  www|ww  w  wwww  w  w  www|ww  w  wwww  w  w  www|rrrwwwrrrwwwrrrwwwwwww|rrrwwwrrrwwwrrrwwwwwww"}]', 3, true, 0, NULL),
	('Tile art', 'Double helix', '[{"f": "  rr   bb    rr   bb  | r Cr bA b  rG r b Ab |rT   r   Cbr   ArC   b|bA   b   Grb   TbG   r| b Gb rT r  bC b r Tr |  bb   rr    bb   rr  "}]', 4, true, 0, NULL),
	('Tile art', 'Great Wave', '[{"f": "    wwwwww            |  wwbbbbwww           | wbbbbb  w w    ww    |wbbbbb    w    wbbw   |bbbbbbb   yyy bbbbbb w|bbbbbbbwwbbbbbbbbbbwwb"}]', 5, true, 0, NULL),
	('Tile art', 'Big Dipper', '[{"f": "    ..w.              | w..    .w.      ...w |           ..w...   . |              .     . |              w.....w |                      "}]', 6, true, 0, NULL),
	('Tile art', 'Whale', '[{"f": "   w w          bb bb |    w            bbb  |  bbbbbbbbb       bb  | bbbbbbbbbbbbb   bbb  | bkbbbbbbbbbbbbbbbbb  |  wwwwwwwwbbbbbbbb    "}]', 7, true, 0, NULL),
	('Tile art', 'Composition', '[{"f": "rrrrrrrkwwwwwwkwwwwwww|rrrrrrrkwwwwwwkwwwwwww|rrrrrrrkwwwwwwkkkkkkkk|kkkkkkkkkkkkkkkwwwwwww|bbbkwwwwwwwwwwkyyyyyyy|bbbkwwwwwwwwwwkyyyyyyy"}]', 8, true, 0, NULL),
	('Story', 'Safety in numbers', '[{"f": "                      |  r  rrrr             |  rrrrrkrr       y yy |  rrrrrr         yyyky|  r  rrrr        y yy |                      "}, {"f": "             y yy yyy | r  rrrr  y yy  y yy  | rrrrrkrr  yy y yy yyy| rrrrrr   yyy yy  y yy| r  rrrr   y yy yyy   |            yy  y yy  "}, {"f": "         yyyyyyy    yy|rr  r  yyyyyyyyyy  yyy|rrrrr yyykyyyyyyyyyyy |rrrrr    yyyyyyyyyyyy |rr  r  yyyyyyyyyy  yyy|         yyyyyyy    yy"}]', 9, true, 0, NULL),
	('Story', 'Snowball', '[{"f": "                      |  w                   |gggg                  |gggggggg              |gggggggggggg          |gggggggggggggggggggggg"}, {"f": "                      |        ww            |gggg   wwww           |ggggggggww            |gggggggggggg          |gggggggggggggggggggggg"}, {"f": "                www   |               wkwkw  |gggg            wow   |gggggggg      owwwwwo |gggggggggggg   wwwww  |gggggggggggggggggggggg"}]', 10, true, 0, NULL),
	('Story', 'Blue meets yellow', '[{"f": "                      |                      | bbbb            yyyy |bkbbkb          ykyyky|bbbbbb          yyyyyy|bb  bb          yy  yy"}, {"f": "                      |                      |      bbbb  yyyy      |     bkbbkbykyyky     |     bbbbbbyyyyyy     |     bb  bbyy  yy     "}, {"f": "                      |                      |  bbbb          yyyy  | bkbbkb  gggg  ykyyky | bbbbbb gkggkg yyyyyy | bb  bb gg  gg yy  yy "}]', 11, true, 0, NULL),
	('Story', 'Magic trick', '[{"f": "                      |                    y |    vvvvvvvvvvv    w  |      rrrrrrr     w   |      vvvvvvv         |      vvvvvvv         "}, {"f": "       ww ww          |       ww ww        y |    vvvvvvvvvvv    w  |      rrrrrrr     w   |      vvvvvvv         |      vvvvvvv         "}, {"f": "    www  vvv  www     |    www  vvv  www     |    www vvvvv www     |    wwwkwwwwwkwww     |    wwwwwwowwwwww     |      wwwkwkwww       "}]', 12, true, 0, NULL),
	('Story', 'Midnight snack', '[{"f": "    yyyy    .         |   yyyyyy         .   |  yyyyyyyy    . w   w |  yyyyyyyy      wwwww |   yyyyyy       wkwkw |    yyyy        wwwww "}, {"f": "    yy      .         |   yyyy       w   . w |  yyyy        ww   ww |  yyyyy       wwwwwww |   yyyy       wkwwwkw |    yyy        wwwww  "}, {"f": "    yy   . w       w  |   yy      www   www  |  yy       wwwwwwwww  |  yy     . wwkwwwkww  |   yy      wwwwwwwww  |    yy      wwwwwww   "}]', 13, true, 0, NULL),
	('Story', 'Not a hill', '[{"f": "          r           |         rrr          |         www          |  ggg    ggg    ggg   | ggggg  ggggg  ggggg  |bbbbbbbbbbbbbbbbbbbbbb"}, {"f": "          r           |         rrr          |         www    ggg   |  ggg    ggg    gkgg  | ggggg  ggggg  ggggg  |bbbbbbbbbbbbbbbbbbbbbb"}, {"f": "          r    ggggg  |         rrr   ggkggg |         www   gggrr  |  ggg    ggg   ggg    | ggggg  ggggg  ggg    |bbbbbbbbbbbbbbbbbbbbbb"}]', 14, true, 0, NULL),
	('Story', 'The big one', '[{"f": "    w  /              |  ooooo I             |bbbbbbbbbbbbbbbbbbbbbb|        I   yy y      |        J  ykyyy      |            yy y      "}, {"f": "    w  /              |  ooooo I             |bbbbbbbbbbbbbbbbbbbbbb|        I   rrrrrr  rr|        J  rrkrrrrrrr |              rrrrr rr"}, {"f": "           r   rrrr   |           rr rrrrrr  |           rrrrrrrkrr |  w        rr rrrrr   |ooooo----- r   rrrr   |bbbbbbbbbbbbbbbbbbbbbb"}]', 15, true, 0, NULL),
	('Story', 'Room for two', '[{"f": "/  rrr   /  /  /  /  /| rrrrrrr/  /  /  /  / |          /  /  /  /  |/   w    /  /  / w/  /|    b   /  /  /  y  / |    b     /  /  /y /  "}, {"f": "/  /  /  rrr   /  /  /|  /  / rrrrrrr/  /  / | /  /           /  /  |/  /  /   w    / w/  /|  /  /    b   /  y  / | /  /     b     /y /  "}, {"f": "/  /  /  /    rrr    /|  /  /  /  /rrrrrrr / | /  /  /  /        /  |/  /  /  /    w w    /|  /  /  /  /  b y   / | /  /  /  /   b y  /  "}]', 16, true, 0, NULL),
	('Story', 'Lights out', '[{"f": "          gg          |       oooooooo       |      oooooooooo      |     oooooooooooo     |      oooooooooo      |       oooooooo       "}, {"f": "          gg          |       okooooko       |      okkkookkko      |     oooookkooooo     |      okkokkokko      |       okkkkkko       "}, {"f": "                      |        y    y        |       yyy  yyy       |          yy          |       yy yy yy       |        yyyyyy        "}]', 17, true, 0, NULL),
	('Story', 'Planted', '[{"f": "                      |                      |                      |     w                |     b   g            |oooooooooooooooooooooo"}, {"f": "                      |          ggg         |     w   ggggg        |     b     o          |     b     o          |oooooooooooooooooooooo"}, {"f": "          ggggggg     |         ggggrgggg    |   w    ggrggggggrg   |   b  w     ooo       |   b  r     ooo     g |oooooooooooooooooooooo"}]', 18, true, 0, NULL),
	('Story', 'The cloud that gave', '[{"f": "       wwwwwww        |     wwwwwwwwwwww     |    wwwwwwwwwwwwww    |                      |           g          |oooooooooooooooooooooo"}, {"f": "         wwwww        |       wwwwwwwww      |       / / / /        |        /  g  /       |       / / g  / /     |oooooooooooooooooooooo"}, {"f": "          rrr         |         rryrr        |          rrr         |           g          |         ggggg        |oooooooooooooooooooooo"}]', 19, true, 0, NULL),
	('Story', 'The hat', '[{"f": "          rrr         |         rrrrr        |         wkwkw        |         wwoww        |        wwwwwww       |       wwwwwwwww      "}, {"f": "                  yyy |                 yyyyy|          rrr     yyy |         rrrrr        |         wkwkw        |       bbwwowwbb      "}, {"f": "          rrr     yyy |         rrrrr   yyyyy|         vvyvv    yyy |           g          |         g g          |gggggggggggggggggggggg"}]', 20, true, 0, NULL),
	('Story', 'Slow and steady', '[{"f": " w w                 w| w w                 k| www                 w|  ggg                k| gggggo              w|  o o                k"}, {"f": "              w w    w|              w w    k|              www    w|      ggg            k|     gggggo          w|      o o            k"}, {"f": "                Z    w|            wwwZ Z   k|          wwwww      w|                 ggg k|                gggggw|                 o o k"}]', 21, true, 0, NULL),
	('Story', 'A boost', '[{"f": "           gggrggggrgg|           rggggggggrg|            ggrgggrgg |                oo    |   w            oo    |   b            oo    "}, {"f": "           gggrggggrgg|           rggggggggrg|            ggrgggrgg |                oo    |    w   w       oo    |    y   b       oo    "}, {"f": "           gggrggggrgg|           rggggggggrg|           wggrgggrgg |           b    oo    |           w    oo    |           y    oo    "}]', 22, true, 0, NULL),
	('Story', 'Dominoes', '[{"f": "                      | w  w  w  w  w   r    | w  w  w  w  w   r    | w  w  w  w  w   r    | w  w  w  w  w   r    | w  w  w  w  w   r    "}, {"f": "                      |                wr    |               w r    |              w  r    |             w   r    | wwwwwwwwwwww    r    ", "sweep": true}]', 23, true, 0, NULL),
	('Story', 'Pass it on', '[{"f": "                      |  y                   |  yy                  |  ww  ww  ww  ww  ww  |  ww  ww  ww  ww  ww  |  ww  ww  ww  ww  ww  "}, {"f": "                      |  y   y   y           |  yy  yy  yy          |  ww  ww  ww  ww  ww  |  ww  ww  ww  ww  ww  |  ww  ww  ww  ww  ww  "}, {"f": "yyyyyyyyyyyyyyyyyyyyyy|yyoyyyoyyyoyyyoyyyoyyy|yyooyyooyyooyyooyyooyy|yywwyywwyywwyywwyywwyy|yywwyywwyywwyywwyywwyy|yywwyywwyywwyywwyywwyy"}]', 24, true, 0, NULL),
	('Story', 'Wings', '[{"f": "                      |               ggggggg|                ggggg |    gg gg gk          |   gggggggg           |oooooooooooooooooooooo"}, {"f": "oooooooooooooooooooooo|          gg          |          gg          |          gg          |          gg          |                      "}, {"f": "   ooo  k  k  ooo     |   oyyoo kk ooyyo     |   oyyoookkoooyyo     |    oooookkooooo      |     oyookkooyo       |      oo kk oo        "}]', 25, true, 0, NULL),
	('Story', 'Not her egg', '[{"f": "                      |   r          ww      |   wwo       wwww     |   www      wwwwww    |  wwww      wwwwww    |   o o       wwww     "}, {"f": "                      |   r          ww      |   wwo       wwkw     |   www      wwkkww    |  wwww      wkwwkw    |   o o       wwww     "}, {"f": "             ggggg    |   r         ggkgg    |   wwo       gg       |   www      wggw w    |  wwww      wwwwww    |   o o       wwww     "}]', 26, true, 0, NULL),
	('Story', 'Looking back', '[{"f": "bbb                ww |bbggb              ww |bggggb  r             |bbggbb ywww           |bbbgb   r             |bbb                   "}, {"f": "bg     .           www|ggb               wwww|bg        r       wwww|        yywwww     www|          r           |    .         .       "}, {"f": "  bg    .             |  gb           w   .  |     .  rr     w      |        w     rwr     |  wwwwwwwwwwwwwwwwww  |wwwwwwwwwwwwwwwwwwwwww"}]', 27, true, 0, NULL),
	('Story', 'Meet in the middle', '[{"f": "                      |  w                w  |  r                y  |gggggg          gggggg|gggggg          gggggg|ggggggbbbbbbbbbbgggggg"}, {"f": "                      |     w          w     |     r          y     |ggggggooo    ooogggggg|gggggg          gggggg|ggggggbbbbbbbbbbgggggg"}, {"f": "                      |          ww          |          ry          |ggggggoooooooooogggggg|gggggg          gggggg|ggggggbbbbbbbbbbgggggg"}]', 28, true, 0, NULL),
	('Arcade', 'Invasion', '[{"f": "  g g    g g    g g   | ggggg  ggggg  ggggg  | gkgkg  gkgkg  gkgkg  | g g g  g g g  g g g  |      w               |     www              "}, {"f": "  g g   r y r   g g   | ggggg   yry   ggggg  | gkgkg  yr ry  gkgkg  | g g g  r y r  g g g  |          w           |         www          "}, {"f": "       v      v       |      vvvvvvvvvv      |     vvkkvvvvkkvv     |    v  vv    vv  v    |           w          |          www         "}]', 29, true, 0, NULL),
	('Arcade', 'Big air', '[{"f": "    ww                |   rrr            oo  |   rrbbb        oooo  |  bbbbb       oooooo  | ww    ww   oooooooo  |oooooooooooooooooooooo"}, {"f": "               ww ww  |     ooo      rrr ww  |   ooooo     rrrbbb   | ooooooo   wwbbbb     |oooooooo   ww         |oooooooo              "}, {"f": "         ww      wkwk |        rrr      kwkw |  - -   rrbbb    w    |       bbbbb     w    | - -  ww    ww   w    |oooooooooooooooooooooo"}]', 30, true, 0, NULL),
	('Arcade', 'Tables turned', '[{"f": " rrr   ooo   yyy      |rwrwr owowo yykyy     |rrrrr ooooo yyy   . w |rrrrr ooooo yyyyy     |r r r o o o  yyy      |                      "}, {"f": " bbb   bbb      yyy   |bwbwb bwbwb    yykyy  |bbbbb bbbbb    yyy    |bbbbb bbbbb    yyyyy  |b b b b b b     yyy   |                      "}, {"f": " bbb     yyy          |bwbwb   yykyy         |bbbbb     yyy  . . . .|bbbbb   yyyyy         |b b b    yyy          |                      "}]', 31, true, 0, NULL),
	('Arcade', 'The long one', '[{"f": "             w        |             w        |             w        |oobbbbggggvvv rrrrooyy|oyyrrbgggvvvb oorrbbyy|yyrrbbvvooobb ooggggrr"}, {"f": "                      |                      |                      |oobbbbggggvvvwrrrrooyy|oyyrrbgggvvvbwoorrbbyy|yyrrbbvvooobbwooggggrr"}, {"f": "                      |                      |       3 LINES        |                      |                      |oo      gg         yy "}]', 32, true, 0, NULL),
	('Arcade', 'Missed it', '[{"f": "       2  I  2        |w         I           |w    w    I          w|w         I          w|          I          w|          I           "}, {"f": "       2  I  2       w|          I          w|w         I          w|w         I           |w         I      w    |          I           "}, {"f": "       3  I  2       w|          I          w|w         I  MISS    w|w         I           |w         I           |          I           "}]', 33, true, 0, NULL),
	('Arcade', 'Why did the frog', '[{"f": " rrr     yyy     rrr  |rrrrrr  yyyyyy  rrrrrr| w  w    w  w    w  w |                      |          w w         |         ggggg        "}, {"f": "                      |  yyy           rrr   | yyyyyy   w w  rrrrrr |  w  w   ggggg  w  w  |                      |                      "}, {"f": "bbbbbbbbbbwbwbbbbbbbbb|bbbbbbbbbgggggbbbbbbbb|                      | rrr     yyy     rrr  |rrrrrr  yyyyyy  rrrrrr| w  w    w  w    w  w "}]', 34, true, 0, NULL),
	('Arcade', 'Barrel jump', '[{"f": " ooooo                |ookokoo  yy           |oowwwoo  yy     rr    |rrrrrrrrrrrrHH  ww    |            HH  bb    |rrrrrrrrrrrrrrrrrrrrrr"}, {"f": " ooooo                |ookokoo        rr     |oowwwoo        ww     |rrrrrrrrrrrrHH bb     |            HH yy     |rrrrrrrrrrrrrrrrrrrrrr"}, {"f": "  rr ♥ yy             |  ww   ww             |  bb   vv             |rrrrrrrrrrrrHH        |            HH        |rrrrrrrrrrrrrrrrrrrrrr"}]', 35, true, 0, NULL),
	('Arcade', 'Still hungry', '[{"f": "                      |                      |   ggggw      r       |                      |                      |                      "}, {"f": "                      |   ggggggggggg        |   g         g        |   g         g        |   g         w    r   |                      "}, {"f": "g ggg ggg ggg ggg ggg |g g g g g g g g g g w |g g g g g g g g g g   |g g g g g g g g g g   |g g g g g g g g g g   |ggg ggg ggg ggg ggg  r"}]', 36, true, 0, NULL),
	('Puzzle', 'Family night', '[{"f": "WHOMERRTDZSJLNDDMNBTFG|KSLFBCVWHEYJVXIJGTRSFR|TNJABLZMMBJHRQNZFCGTJV|LOBQUNMARDDDJZNKBQPOPQ|VWGZWGGZGRHGMKEQKJHRYJ|MUSICRHWPIZZAQRDTCFYFC"}, {"f": " HOME     S   D       | SL      E    I    S  | N A    M     N    T  | O  U  A      N    O  | W   GG       E    R  |MUSIC H PIZZA R    Y  "}]', 37, true, 0, NULL),
	('Puzzle', 'Breakfast', '[{"f": "BSVWTKJKTJHHMLDHNHKCKH|CWKSJSUSVPANCAKEMMMWKC|RCAHHMIBMPCEREALRSNIWC|XOZWLYCVLXBWJYEGGSCYLP|TMFCYWEXYBACONWAFFLEBK| FIND 8 AT BREAKFAST  "}, {"f": "    T J               |   S  U  PANCAKE  M   |  A   I   CEREAL   I  | O    C       EGGS  L |T     E  BACONWAFFLE K| FIND 8 AT BREAKFAST  "}]', 38, true, 0, NULL),
	('Puzzle', 'Animals', '[{"f": "GKCFCTROUTLLEXWNZBWRDF|OTTERYRFOXMNRAMOOSENRG|MVHMJYKHBEAVERGWMTKARC|THHPPLGNGVHHYSVLTMENPS|YJNBEBHFFXMNDDWGEBYLLS|yyy FIND 8 ANIMALS yyy"}, {"f": "     TROUT  E         |OTTER  FOX   AMOOSE R |      K BEAVERG    A  |     L         L  E   |    E           EB    |yyy FIND 8 ANIMALS yyy"}]', 39, true, 0, NULL),
	('Puzzle', 'Camping', '[{"f": "MBMTCPRJBEVYCOOLERKSCH|MGBPDSBCOFDVLPBKKMPTXI|YZPTENTNOGSNVCHLVFYAWK|SRHBSNAKTKJFIREVMKJRME|YMFPRCFMSHXVLANTERNSPZ|y FIND 8 CAMP THINGS y"}, {"f": "        BE  COOLER S H|        O          T I|   TENTNO          A K|      A T  FIRE    R E|     C  S   LANTERNS  |y FIND 8 CAMP THINGS y"}]', 40, true, 0, NULL),
	('Puzzle', 'Movie night', '[{"f": "MZFKCCCPKTRDYZXZXKTRBS|STNMOAHCMTVPOPCORNHHVB|OTMZUNDKXCFXNNSCREENMN|DVTXCDVJYKBLANKETVXRLH|AHZFHYGWNBJYTICKETWGVD|y FIND 7 FOR A MOVIE y"}, {"f": "    CC                |S   OA     POPCORN    |O   UN        SCREEN  |D   CD    BLANKET     |A   HY      TICKET    |y FIND 7 FOR A MOVIE y"}]', 41, true, 0, NULL),
	('Puzzle', 'Winter', '[{"f": "CVXHZKSCARFXSVCKBCMGYC|YVZZMITTENSTKGBPPOZZSM|JJICICLEHJOPZDSBWCXZLZ|DGVZMFHNCOFROSTNXOKKEH|NSKISDMJBFXHRRLPLAYHDX| FIND 8 WINTER WORDS  "}, {"f": "      SCARF S    C    |    MITTENST     O  S |  ICICLE  O      C  L |         OFROST  O  E | SKIS   B        A  D | FIND 8 WINTER WORDS  "}]', 42, true, 0, NULL),
	('Puzzle', 'Idaho', '[{"f": "NFFGSERBKSHHPOTATOLZKL|JDTEDACOCANYONGYPSZSBH|FLHMDGNIJVFSAWTOOTHZYF|HHYWNLGSHVWTXLZRIVERMJ|FTDXPECEXCYCSSCKVJTHGT|y FIND 7 IDAHO WORDS y"}, {"f": "   G E B    POTATO    |   E A OCANYON        |   M G I   SAWTOOTH   |     L S       RIVER  |     E E              |y FIND 7 IDAHO WORDS y"}]', 43, true, 0, NULL),
	('Puzzle', 'Space', '[{"f": "MORLKRLSATURNGRXPLANET|ACRFGALAXYMNMDTTFGLMDH|RBYBYGVPMRXKBOLHGBBTJM|SNHMIBKCOMETDROCKETPZW|TBMBFTXCDDHSFYJNRKRVMN|yy FIND 8 IN SPACE  yy"}, {"f": "MO     SATURN   PLANET|A R GALAXY  M         |R  B         O        |S   I  COMET ROCKET   |     T         N      |yy FIND 8 IN SPACE  yy"}]', 44, true, 0, NULL),
	('Puzzle', 'Band', '[{"f": "WLNCRMSVDOPOZBANJOGJGY|LZGHJMCBLSNBVIOLINJLSH|DHCDUGXLFAXHFWJFYNFFWP|ZFYRMTECIVCFLUTEYPFCLF|GDDBCCDPGUITARFTHBFZJL|y FIND 7 INSTRUMENTS y"}, {"f": "      S  O O BANJO    |     M  L N VIOLIN    |    U  L A            |   R  E I  FLUTE      |  D  C PGUITAR        |y FIND 7 INSTRUMENTS y"}]', 45, true, 0, NULL),
	('Puzzle', 'Sports', '[{"f": "GTENNISJFVKTCRBHOCKEYX|OCRBFSOCCERRZUSHBOXING|LVRXWSKIINGAKGLNTSFTGD|FFTBGHRSVRXCPBJZWVTGNG|SDVFRPCNBKNKYYLWPTSXND|yyy FIND 8 SPORTS  yyy"}, {"f": "GTENNIS    T R HOCKEY |O    SOCCERR U  BOXING|L    SKIINGA G        |F          C B        |           K Y        |yyy FIND 8 SPORTS  yyy"}]', 46, true, 0, NULL),
	('Puzzle', 'Dessert', '[{"f": "CNDFVBSUNDAEYWJGZHVYVM|PNOZUYVGHVCOOKIEMKGXYM|IMNVPDCBKBNGBROWNIEZMC|EBUJRGGZLVDDFSMCAKEPSB|FSTTMSHESPWJKBLSORBETR|yy FIND 8 DESSERTS  yy"}, {"f": "  DF  SUNDAE          |P O U     COOKIE      |I N  D      BROWNIE   |E U   G        CAKE   |  T    E       SORBET |yy FIND 8 DESSERTS  yy"}]', 47, true, 0, NULL),
	('Puzzle', 'Mini sudoku', '[{"f": " b2bw46      SUDOKU   | 43bwww               | ww165b    EVERY ROW  | 6wwb1b    COLUMN AND | b6b43w   COLOR BLOCK | 3bbwww   USES 1 TO 6 "}, {"f": " 125346      SUDOKU   | 436125      ANSWER   | 241653               | 653214               | 562431               | 314562               "}]', 48, true, 0, NULL);
INSERT INTO vestaboard.cal VALUES
	(true, false, '', '22:00:00', '06:00:00', NULL, NULL);
INSERT INTO vestaboard.feed_cfg VALUES
	(true, 10, NULL, NULL, NULL);
INSERT INTO vestaboard.feed_items OVERRIDING SYSTEM VALUE VALUES
	(16, 'sayings', 'BORE', 'A person who talks when you wish him to listen.', 'AMBROSE BIERCE', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(17, 'sayings', 'BRAIN', 'An apparatus with which we think what we think.', 'AMBROSE BIERCE', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(30, 'sayings', 'DAY', 'A period of twenty-four hours, mostly misspent.', 'AMBROSE BIERCE', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(95, 'sayings', 'POSITIVE', 'Mistaken at the top of one''s voice.', 'AMBROSE BIERCE', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(118, 'sayings', 'YEAR', 'A period of three hundred and sixty-five disappointments.', 'AMBROSE BIERCE', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(119, 'sayings', '', 'Few things are harder to put up with than the annoyance of a good example.', 'MARK TWAIN', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(120, 'sayings', '', 'Nothing so needs reforming as other people''s habits.', 'MARK TWAIN', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(121, 'sayings', '', 'When angry, count four; when very angry, swear.', 'MARK TWAIN', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(122, 'sayings', '', 'As to the adjective: when in doubt, strike it out.', 'MARK TWAIN', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(127, 'sayings', '', 'Cauliflower is nothing but cabbage with a college education.', 'MARK TWAIN', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(129, 'facts', '', 'Sanford Katz was cited for contempt of court for being too sarcastic.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(130, 'facts', '', 'A Japanese newspaper once distributed newspapers made of kelp.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(131, 'facts', '', 'A newly sold Manhattan warehouse needed seven months to thaw out before it could be used.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(132, 'facts', '', 'Roast turkey probably became associated with Thanksgiving only around 1800.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(133, 'facts', '', 'Certain species of African ants farm other insects for direct consumption.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(134, 'facts', '', 'Geoffrey of Sergines ruled Acre as the lieutenant of the regent of the regent of the king of Jerusalem.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(135, 'facts', '', 'Philosophers have discussed whether a hole in a cheese is an entity.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(136, 'facts', '', 'The Morgantown Mall domain name was registered in Brazil until the mall complained.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(137, 'facts', '', 'Bill Meier spoke for 43 hours almost without pause to fight a bill.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(138, 'facts', '', 'Recipes for scripture cakes include steps like "add 6 Jeremiah 17:11"', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(139, 'facts', '', 'Hungary has an EU-funded forest canopy walkway around which the forest was cut down.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(140, 'facts', '', 'The highest scoring game in NFL history, where 113 points were scored, was "a great defensive battle"', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(141, 'facts', '', 'Yamaji Aizan dropped out of his school to teach there.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(142, 'facts', '', 'A well-performing racehorse inspired an Australian slang term for "slow-witted"', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(143, 'facts', '', 'The flag of Tuvalu was changed three times in under two years.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(144, 'facts', '', 'Captain Cook brought carrot jam on his voyages in hopes that it would prevent scurvy.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(145, 'facts', '', 'Joséphine Pencalet won an election 19 years before women were allowed to vote in France.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(146, 'facts', '', 'The city of Busan appointed a shark as an honorary ambassador.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(147, 'facts', '', 'Tillie Voss allegedly responded to a toothache by running head first into a wall of cinder blocks.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(148, 'facts', '', 'The Singaporean government launched a dating service for civil servants.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(149, 'facts', '', 'Frank Lloyd Wright decided to continue building a house on a fault line despite warnings from a geologist neighbor.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(150, 'facts', '', 'The Canadian Space Agency developed Canasnack, an oatmeal cookie made solely out of Canadian ingredients.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(151, 'facts', '', 'The Apollo 11 astronauts were added to the Hollywood Walk of Fame for their contributions to the television industry.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(152, 'facts', '', 'Mexico City''s annual Day of the Dead Parade was inspired by a fictional Day of the Dead parade in the 2015 film Spectre.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(153, 'facts', '', 'Some people in Britain once paid sin-eaters to eat funeral food.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(154, 'facts', '', 'A South Korean civil servant made his city''s YouTube channel go viral by ignoring instructions from his superiors.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(155, 'facts', '', 'A man spent four years trying to make his song "Ode to Massachusetts" the official state ode.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(156, 'facts', '', 'Qi Zai is the world''s only brown-and-white giant panda living in captivity.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(157, 'facts', '', 'Automobiles were banned from 1900 to 1925 in the Swiss canton of Grisons.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(158, 'facts', '', 'The supposed lake associated with El Dorado appeared on European maps of Guiana even though no European had seen it.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(159, 'facts', '', 'Homebuilding company CEO Sheryl Palmer resigned from her role for just one day before returning.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(160, 'facts', '', 'In the 1980s, a baby grand piano was assembled at the top of a mountain in the Mount Bonaparte Lookout.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(161, 'facts', '', 'Cheetahs were once commonly tamed as hunting companions.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(162, 'facts', '', 'The London Life Building included four bowling alleys for employees.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(163, 'facts', '', 'James Buchanan wrote his own presidential memoir despite paying a friend $7,000 to write a biography of him.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(164, 'facts', '', 'There is a Korean Peninsula within the Korean Peninsula.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(165, 'facts', '', 'A New York City mansion once had a tunnel to the Hudson River.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(166, 'facts', '', 'The next series of euro banknotes will feature either people or birds, but not both.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(167, 'facts', '', 'Subscribers chipped in $1 per week to buy a New York City suburb.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(168, 'facts', '', 'Boston City Hall has been compared to Lenin''s Mausoleum, an inverted Lincoln Memorial, and a packing crate.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(169, 'facts', '', 'Ko Arimatsu witnessed an asteroid impact on Jupiter using a telescope that he built out of boredom.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(170, 'facts', '', 'A Creamoata promotion involved dropping silver spoons with parachutes over towns from an aeroplane.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(171, 'facts', '', 'Antiques dealer Obadiah Sypher used an ax to destroy forgeries on the street.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(172, 'facts', '', 'Workers digging a utility tunnel in New York City accidentally created geysers.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(173, 'facts', '', 'The development of the Washington, D.C., suburb of Reston was led in part by an alleged Soviet spy.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(174, 'facts', '', 'In 2021, live yeast was retrieved from beer lost in a shipwreck 126 years before.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(175, 'facts', '', 'The steel frame of a Manhattan skyscraper was completed in 22 workdays.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(176, 'facts', '', 'The steam locomotive Rocket went through a window of the Franklin Institute in Philadelphia.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(177, 'facts', '', 'The designer of the Baranof totem pole did not mean to depict a naked Russian man.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(178, 'facts', '', 'John M. Klineberg commuted to NASA in a Corvette Stingray every day until his retirement.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(179, 'facts', '', 'Glass-fronted buildings with angled walls and sloped projecting roofs are uniquely associated with ice cream stands.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(180, 'facts', '', 'Raymond of Poitiers did not want to win a siege, so he played dice in his tent instead.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(181, 'facts', '', 'Erskine Caldwell once wrote that he had been denied lodging at Hotel Mark Twain because he was a writer.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(182, 'facts', '', 'The Hotel Marcel has been called both Connecticut''s ugliest building and one of New England''s best hotels.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(183, 'facts', '', 'A French soldier''s room has not been touched since World War I.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(184, 'facts', '', 'A replica of an Olmec head crushed a Tesla.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(185, 'facts', '', 'Detective Barbie could say 50,000 different player names in 1998.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(186, 'facts', '', 'Chernobyl and Pripyat have not lost their city status even though they are abandoned.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(187, 'facts', '', 'Vietnamese cattle herder Sô Y Tiết won a Latin Grammy Award.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(188, 'facts', '', 'Only five words are known from the extinct Tabancale language of Peru and Ecuador.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(189, 'facts', '', 'When Chris Williams showed Elizabeth II his church''s narwhal tusk, she reportedly said that she had a longer one.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(190, 'facts', '', 'Three companies settled U.S. government claims that they manipulated the Wall Street of Eggs.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(191, 'facts', '', 'A church in San Francisco begins weekly services by sounding a conch shell.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(192, 'facts', '', 'The United States Supreme Court is not the Highest Court in the Land.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(193, 'facts', '', 'The Green Bay Packers'' second stadium was built using wood from its first stadium.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(194, 'facts', '', 'A prosecutor can get a grand jury to indict a sandwich, but not a sandwich thrower.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(195, 'facts', '', 'A petition to restrict the sale of fireworks in New Zealand included 80,000 pawprints.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(196, 'facts', '', 'A Japanese ministry promotes eating salmon on Christmas.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(197, 'facts', '', 'A website has ranked a giant Santa statue as the world''s most "unintentionally creepy Christmas ornament"', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(198, 'facts', '', 'A restaurant hired Frank Deig to eat its food.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(199, 'facts', '', 'Gynecologist James Findley Nolan delivered babies and, on one occasion, an atomic bomb.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(200, 'facts', '', 'YouTuber Laura Kampf got millions of views on a video in which she built a project that did not work.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(201, 'facts', '', 'A New York railroad once operated a special train to a former train station so that people could see model trains.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(202, 'facts', '', 'An American government database was named after a rock band.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(203, 'facts', '', 'Paul Revere''s daughter had a portrait of him revised, as it depicted him dressed informally.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(204, 'facts', '', 'Bob Comfort, an atheist, made up a religion when ordered to pick one while serving in the United States military.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(205, 'facts', '', 'More than 30 women claimed to have gone into labor within 24 hours of eating a Labor Inducer.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(206, 'facts', '', 'HMAS Emu once rescued a cigarette-smoking chimpanzee and his magician owner.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(207, 'facts', '', 'Harvard''s first modern feeder school cost twice as much as Harvard itself.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(208, 'facts', '', 'An Arizona TV station put a satellite dish in a vacant swimming pool.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(209, 'facts', '', 'A 1924 derailment at Stoughton station was caused by two boys who wanted to "see a real train wreck"', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(210, 'facts', '', 'In 1959 many Americans refused to have cranberry sauce with their Thanksgiving dinner.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(211, 'facts', '', 'Pope Donus II never existed, despite being praised for his honorable conduct by later historians.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(212, 'facts', '', 'Topsy was the longest-surviving member of the United States Camel Corps.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(213, 'facts', '', 'Pope Leo XIV was the editor-in-chief of his high school yearbook.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(214, 'facts', '', 'Greg Jensen went from world cow dung throwing champion to playing in the NFL.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(215, 'facts', '', 'A stray dog named Argo visited the ruins of Pompeii daily for 15 years and was considered its "guardian"', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(216, 'facts', '', 'One night on the planet Venus lasts just over 58 full days on Earth.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(217, 'facts', '', 'The Meitetsu Okoshi Line was closed because there were too many users.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(218, 'facts', '', 'Playwright Jason Grote was involved in releasing 10,000 crickets in New York City.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(219, 'facts', '', 'The two women athletes Liechtenstein sent to the 1976 Summer Olympics were twins.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(220, 'facts', '', 'Costa Rica''s most famous bull killed two men and loved mangos.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(221, 'facts', '', 'A public toilet in Paris is a French national heritage site.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(222, 'facts', '', 'The Oregon Garden obtained the Gordon House because of a misunderstanding.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(223, 'facts', '', 'Herbert Jacobs and his wife paid off the architect''s fee for their house by charging visitors admission.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(224, 'facts', '', 'Thelma Adams protested milk quotas in the United Kingdom by sitting in a bathtub of milk, while dressed as Cleopatra.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(225, 'facts', '', 'A Japanese governor wore a pregnancy simulation suit to encourage men to help out their wives at home.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(226, 'facts', '', 'Hannah Fry used mathematics to compare Elizabeth II''s Christmas messages with the lyrics of Snoop Dogg.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(227, 'facts', '', 'In one year, 166,000 people visited a three-bedroom house with a garage that stood amid New York City''s skyscrapers.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(228, 'facts', '', 'Many people from Madagascar change their names multiple times during their lives.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(229, 'facts', '', 'Ancient Greek playwrights could use a rolling platform to bring scenery or corpses onto the stage.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(230, 'facts', '', 'Swiss painter Alois Lichtsteiner signs his works as "OHMSTAL" because he finds it "a beautiful word"', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(231, 'facts', '', 'Wile E. Coyote was inspired by Japanese paintings.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(232, 'facts', '', 'Some commuters rowed boats to get to a train station in New York City in the early 20th century.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(233, 'facts', '', 'The Great Pumpkin Mystery has never been solved.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(234, 'facts', '', 'Junior archaeologists used to ask John Papadimitriou to walk over their sites for good luck.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(235, 'facts', '', 'Actor Pierce Wallace was inducted into ESPN''s Fan Hall of Fame for attending college football games dressed as the Joker.', '', NULL, '2026-12-31 20:05:13.060108+00', NULL, NULL, NULL),
	(236, 'sayings', '', 'Truth is the most valuable thing we have. Let us economize it.', 'MARK TWAIN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(237, 'sayings', '', 'The man with a new idea is a Crank until the idea succeeds.', 'MARK TWAIN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(238, 'sayings', '', 'Man is the Only Animal that Blushes. Or needs to.', 'MARK TWAIN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(239, 'sayings', '', 'Let us be thankful for the fools. But for them the rest of us could not succeed.', 'MARK TWAIN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(240, 'sayings', '', 'There are several good protections against temptations, but the surest is cowardice.', 'MARK TWAIN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(241, 'sayings', '', 'Wrinkles should merely indicate where smiles have been.', 'MARK TWAIN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(245, 'sayings', '', 'The truth is rarely pure and never simple.', 'OSCAR WILDE', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(246, 'sayings', '', 'I never travel without my diary. One should always have something sensational to read in the train.', 'OSCAR WILDE', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(247, 'sayings', '', 'The only way to get rid of a temptation is to yield to it.', 'OSCAR WILDE', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(248, 'sayings', '', 'Nowadays people know the price of everything and the value of nothing.', 'OSCAR WILDE', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(249, 'sayings', '', 'A man cannot be too careful in the choice of his enemies.', 'OSCAR WILDE', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(250, 'sayings', '', 'I like men who have a future and women who have a past.', 'OSCAR WILDE', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(251, 'sayings', '', 'To love oneself is the beginning of a lifelong romance.', 'OSCAR WILDE', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(252, 'sayings', '', 'I always pass on good advice. It is the only thing to do with it.', 'OSCAR WILDE', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(253, 'sayings', '', 'When the gods wish to punish us they answer our prayers.', 'OSCAR WILDE', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(254, 'sayings', '', 'Moderation is a fatal thing.', 'OSCAR WILDE', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(255, 'sayings', '', 'After a good dinner one can forgive anybody, even one''s own relations.', 'OSCAR WILDE', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(256, 'sayings', '', 'The Income Tax has made more Liars out of the American people than Golf has.', 'WILL ROGERS', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(257, 'sayings', '', 'You will have to look to the Washington dispatches from Congress for your humor.', 'WILL ROGERS', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(258, 'sayings', '', 'Creditors have better memories than debtors.', 'BEN FRANKLIN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(259, 'sayings', '', 'Laziness travels so slowly, that Poverty soon overtakes him.', 'BEN FRANKLIN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(260, 'sayings', '', 'A small leak will sink a great ship.', 'BEN FRANKLIN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(261, 'sayings', '', 'God helps them that help themselves.', 'BEN FRANKLIN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(262, 'sayings', '', 'Three removes are as bad as a fire.', 'BEN FRANKLIN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(263, 'sayings', '', 'Experience keeps a dear school, but fools will learn in no other.', 'BEN FRANKLIN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(264, 'sayings', '', 'There never was a good war or a bad peace.', 'BEN FRANKLIN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(265, 'sayings', '', 'Everything''s got a moral, if only you can find it.', 'LEWIS CARROLL', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(266, 'sayings', '', 'Sometimes I''ve believed as many as six impossible things before breakfast.', 'LEWIS CARROLL', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(267, 'sayings', '', 'It''s a poor sort of memory that only works backwards.', 'LEWIS CARROLL', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(268, 'sayings', '', 'It takes all the running you can do, to keep in the same place.', 'LEWIS CARROLL', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(269, 'sayings', '', 'For what do we live, but to make sport for our neighbours, and laugh at them in our turn?', 'JANE AUSTEN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(270, 'sayings', '', 'I could easily forgive his pride, if he had not mortified mine.', 'JANE AUSTEN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(271, 'sayings', '', 'Beware of all enterprises that require new clothes.', 'HENRY DAVID THOREAU', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(272, 'sayings', '', 'Our life is frittered away by detail.', 'HENRY DAVID THOREAU', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(273, 'sayings', '', 'I would rather sit on a pumpkin and have it all to myself, than be crowded on a velvet cushion.', 'HENRY DAVID THOREAU', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(274, 'sayings', '', 'Time is but the stream I go a-fishing in.', 'HENRY DAVID THOREAU', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(275, 'sayings', '', 'A foolish consistency is the hobgoblin of little minds.', 'RALPH WALDO EMERSON', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(276, 'sayings', '', 'To be great is to be misunderstood.', 'RALPH WALDO EMERSON', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(277, 'sayings', '', 'The only way to have a friend is to be one.', 'RALPH WALDO EMERSON', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(278, 'sayings', '', 'In skating over thin ice, our safety is in our speed.', 'RALPH WALDO EMERSON', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(279, 'sayings', '', 'The Christian ideal has not been tried and found wanting. It has been found difficult; and left untried.', 'G.K. CHESTERTON', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(280, 'sayings', '', 'Do not do unto others as you would that they should do unto you. Their tastes may not be the same.', 'GEORGE BERNARD SHAW', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(281, 'sayings', '', 'He who can, does. He who cannot, teaches.', 'GEORGE BERNARD SHAW', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(282, 'sayings', '', 'Beware of the man who does not return your blow.', 'GEORGE BERNARD SHAW', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(283, 'sayings', '', 'Liberty means responsibility. That is why most men dread it.', 'GEORGE BERNARD SHAW', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(284, 'sayings', '', 'Though this be madness, yet there is method in ''t.', 'WILLIAM SHAKESPEARE', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(285, 'sayings', '', 'Lord, what fools these mortals be!', 'WILLIAM SHAKESPEARE', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(286, 'sayings', '', 'Misery acquaints a man with strange bedfellows.', 'WILLIAM SHAKESPEARE', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(287, 'sayings', '', 'There was never yet philosopher That could endure the toothache patiently.', 'WILLIAM SHAKESPEARE', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(288, 'sayings', '', 'Being in a ship is being in a jail, with the chance of being drowned.', 'SAMUEL JOHNSON', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(289, 'sayings', '', 'No man but a blockhead ever wrote except for money.', 'SAMUEL JOHNSON', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(290, 'sayings', '', 'Let us have faith that right makes might.', 'ABRAHAM LINCOLN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(291, 'sayings', '', 'Hypocrisy is the homage vice pays to virtue.', 'LA ROCHEFOUCAULD', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(292, 'sayings', '', 'Everyone blames his memory, no one blames his judgment.', 'LA ROCHEFOUCAULD', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(293, 'sayings', '', 'The best kind of revenge is, not to become like unto them.', 'MARCUS AURELIUS', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(294, 'sayings', '', 'Rotten wood cannot be carved.', 'CONFUCIUS', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(295, 'sayings', '', 'In this world nothing is certain but death and taxes.', 'BEN FRANKLIN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(296, 'sayings', '', 'When you have an elephant on hand, and he wants to run away, better let him run.', 'ABRAHAM LINCOLN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(297, 'sayings', '', 'If I was less thin-skinned I should get along much better.', 'ABRAHAM LINCOLN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(298, 'sayings', '', 'Give us a little more light, and a little less noise.', 'ABRAHAM LINCOLN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(299, 'sayings', '', 'When I hear a man preach, I like to see him act as if he were fighting bees.', 'ABRAHAM LINCOLN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(300, 'sayings', '', 'I don''t know anything about money. I never had enough of my own to fret me.', 'ABRAHAM LINCOLN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(301, 'sayings', '', 'I have more pegs than holes to put them in.', 'ABRAHAM LINCOLN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(302, 'sayings', '', 'I say "try," for if we never try, we never succeed.', 'ABRAHAM LINCOLN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(303, 'sayings', '', 'It is not best to swap horses while crossing a stream.', 'ABRAHAM LINCOLN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(304, 'sayings', '', 'Better give your path to a dog than to be bitten by him in contesting for the right.', 'ABRAHAM LINCOLN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(305, 'sayings', '', 'The Lord prefers common-looking people. That is why he made so many of them.', 'ABRAHAM LINCOLN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(306, 'sayings', '', 'We have all sufficient strength to support the misfortunes of others.', 'LA ROCHEFOUCAULD', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(307, 'sayings', '', 'We may forgive those who bore us, we cannot forgive those whom we bore.', 'LA ROCHEFOUCAULD', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(308, 'sayings', '', 'Nothing is given so profusely as advice.', 'LA ROCHEFOUCAULD', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(309, 'sayings', '', 'Grammar and I get along like a Russian and a bathtub.', 'WILL ROGERS', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(310, 'sayings', '', 'A man may have no bad habits and have worse.', 'MARK TWAIN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(311, 'sayings', '', 'When in doubt, tell the truth.', 'MARK TWAIN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(312, 'sayings', '', 'It is easier to stay out than get out.', 'MARK TWAIN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(313, 'sayings', '', '"Classic." A book which people praise and don''t read.', 'MARK TWAIN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(314, 'sayings', '', 'In the first place God made idiots. This was for practice. Then He made School Boards.', 'MARK TWAIN', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(317, 'sayings', '', 'As if you could kill time without injuring eternity.', 'HENRY DAVID THOREAU', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(318, 'sayings', '', 'Every fish that escapes appears greater than it is.', 'TURKISH PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(319, 'sayings', '', 'He who builds according to every man''s advice will have a crooked house.', 'DANISH PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(320, 'sayings', '', 'A guest and a fish stink on the third day.', 'SPANISH PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(321, 'sayings', '', 'The day you marry you kill or cure yourself.', 'SPANISH PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(322, 'sayings', '', 'By the street of By-and-by one arrives at the house of Never.', 'SPANISH PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(323, 'sayings', '', 'If you want to flog your dog say he ate the poker.', 'SPANISH PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(324, 'sayings', '', 'A hungry man discovers more than a hundred lawyers.', 'SPANISH PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(325, 'sayings', '', 'Muddy though it be, say not, ''Of this water I will not drink''.', 'SPANISH PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(326, 'sayings', '', 'Ask the host if he has good wine.', 'ITALIAN PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(327, 'sayings', '', 'No good lawyer ever goes to law.', 'ITALIAN PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(328, 'sayings', '', 'A lean agreement is better than a fat lawsuit.', 'ITALIAN PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(329, 'sayings', '', 'Every ten years one man has need of another.', 'ITALIAN PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(330, 'sayings', '', 'He that cannot is always willing.', 'ITALIAN PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(331, 'sayings', '', 'Silence was never written down.', 'ITALIAN PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(332, 'sayings', '', 'Many are brave when the enemy flees.', 'ITALIAN PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(333, 'sayings', '', 'It is easy to frighten a bull from the window.', 'ITALIAN PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(334, 'sayings', '', 'Sit down and dangle your legs, and you will see your revenge.', 'ITALIAN PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(335, 'sayings', '', 'Of judgment every one has a stock for sale.', 'ITALIAN PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(336, 'sayings', '', 'New nets don''t catch old birds.', 'ITALIAN PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(337, 'sayings', '', 'Late fruit keeps well.', 'GERMAN PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(338, 'sayings', '', 'One ass nicknames another Longears.', 'GERMAN PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(339, 'sayings', '', 'The sweetest grapes hang highest.', 'GERMAN PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(340, 'sayings', '', 'Hunger is the best cook.', 'GERMAN PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(341, 'sayings', '', 'Love your neighbour, but do not pull down the hedge.', 'GERMAN PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(342, 'sayings', '', 'He is a bad shot who cannot find an excuse.', 'GERMAN PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(343, 'sayings', '', '''Every beginning is hard,'' as the thief said when he began by stealing an anvil.', 'GERMAN PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(344, 'sayings', '', 'Never give advice unasked.', 'GERMAN PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(345, 'sayings', '', 'Take-it-easy and Live-long are brothers.', 'GERMAN PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(346, 'sayings', '', 'Unlaid eggs are uncertain chickens.', 'GERMAN PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(347, 'sayings', '', 'Today must borrow nothing of tomorrow.', 'GERMAN PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(348, 'sayings', '', 'It takes a good many shovelfuls of earth to bury the truth.', 'GERMAN PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(349, 'sayings', '', 'An ass does not stumble twice over the same stone.', 'FRENCH PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(350, 'sayings', '', 'He that has a good head does not want for hats.', 'FRENCH PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(351, 'sayings', '', 'If youth knew! if age could!', 'FRENCH PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(352, 'sayings', '', 'The absent are always in the wrong.', 'FRENCH PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(353, 'sayings', '', 'Great thieves hang petty thieves.', 'FRENCH PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(354, 'sayings', '', 'He that excuses himself accuses himself.', 'FRENCH PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(355, 'sayings', '', 'Nothing is so burdensome as a secret.', 'FRENCH PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(356, 'sayings', '', 'Between the hand and the mouth the soup is often spilt.', 'FRENCH PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(357, 'sayings', '', 'Some threaten who are afraid.', 'FRENCH PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(358, 'sayings', '', 'It is not the hen which cackles most that lays most eggs.', 'DUTCH PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(359, 'sayings', '', 'Creaking carts last longest.', 'DUTCH PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(360, 'sayings', '', 'Were fools silent they would pass for wise.', 'DUTCH PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(361, 'sayings', '', 'Cry no herring till you have it in the net.', 'DUTCH PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(362, 'sayings', '', 'When the cook and the butler fall out we shall know what is become of the butter.', 'DUTCH PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(363, 'sayings', '', 'He that is at sea must either sail or sink.', 'DANISH PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(364, 'sayings', '', 'Take help of many, counsel of few.', 'DANISH PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(365, 'sayings', '', 'An honest man is not the worse because a dog barks at him.', 'DANISH PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(366, 'sayings', '', 'There''s no catching trouts with dry breeches.', 'PORTUGUESE PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(367, 'sayings', '', 'Marry, marry, and what about the housekeeping?', 'PORTUGUESE PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(368, 'sayings', '', 'Give me the ass that carries me, rather than the horse that throws me.', 'PORTUGUESE PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(369, 'sayings', '', 'The master bids the man, and the man bids the cat, and the cat bids its tail.', 'PORTUGUESE PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(370, 'sayings', '', 'The morning is wiser than the evening.', 'RUSSIAN PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(371, 'sayings', '', 'The burden is light on the shoulders of another.', 'RUSSIAN PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(372, 'sayings', '', 'Make thyself a sheep, and the wolf is ready.', 'RUSSIAN PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(373, 'sayings', '', 'With time a mulberry leaf becomes satin.', 'CHINESE PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(374, 'sayings', '', 'Who is the greatest liar? He that talks most of himself.', 'CHINESE PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(375, 'sayings', '', 'Every one rakes the embers to his own cake.', 'ARABIC PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(376, 'sayings', '', 'If the sailors become too numerous the ship sinks.', 'ARABIC PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(377, 'sayings', '', 'The remedy for hard times is to have patience.', 'ARABIC PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(378, 'sayings', '', 'If my beard is burnt, others try to light their pipes at it.', 'TURKISH PROVERB', NULL, '2026-12-31 20:05:13.069288+00', NULL, NULL, NULL),
	(384, 'odd', '', 'The American E23 munition failed in 1954 field trials causing the crew of an aircraft to be bitten by rat fleas.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'E23 munition'),
	(385, 'odd', '', 'Susanna Montgomery, Lady Eglinton taught rats to come to her table for food.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Susanna Montgomery, Lady Eglinton'),
	(386, 'odd', '', 'In 1908, accountant William Abner Eddy took a kite aerial photograph of two men who had stolen his ice cream.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'William Abner Eddy'),
	(387, 'odd', '', 'The SS Ferret was stolen from Scotland and reappeared several months later in Australia under a new name.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'SS Ferret'),
	(388, 'odd', '', 'Albert Bridge in London is seriously structurally unsound in part because of rotting caused by dog''s urine.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Albert Bridge, London'),
	(389, 'odd', '', 'City employees may attend Rodent Control Academy to learn how to deal with the problem of rats in New York City.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'rats in New York City'),
	(390, 'odd', '', 'The Byzantine general Saborios began a revolt against Constans II, but was killed by his horse.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Saborios'),
	(391, 'odd', '', 'A Vermont window is said to let coffins through, but keep witches out.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Witch window'),
	(392, 'odd', '', 'Inmates of Nantwich Workhouse could be confined in a dungeon for drinking tea.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Nantwich Workhouse'),
	(393, 'odd', '', 'Hindu pilgrims to Pushkar Lake in Rajasthan, India, considered it lucky to be devoured by the crocodiles there.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Pushkar Lake'),
	(394, 'odd', '', 'Daniel Gotthilf Moldenhawer stole books to expand the Royal Danish Library, where he was chief librarian.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Daniel Gotthilf Moldenhawer'),
	(395, 'odd', '', 'A male ghost reputedly haunts the ladies'' toilet at the Brewery Shades in Crawley, West Sussex.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Brewery Shades'),
	(396, 'odd', '', 'Charles Domery ate 174 cats in a year.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Charles Domery'),
	(397, 'odd', '', 'In 1575, Countess Ana von Eck from Brda was killed by a tame bear in the castle courtyard of Zuzemberk Castle.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Žužemberk'),
	(398, 'odd', '', 'Professional wrestler Cueball Carmichael''s championship belt was stolen during one of his matches.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Cueball Carmichael'),
	(399, 'odd', '', 'In 1889 the English judge Samuel Boteler Bristowe was shot in the back by a German maker of false teeth.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Samuel Boteler Bristowe'),
	(400, 'odd', '', 'Shaved drunk bears wearing women''s clothing were exhibited as pig-faced women in the 19th century.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'pig-faced women'),
	(401, 'odd', '', 'A parrot was branded sectarian after being heard whistling "Follow Follow"', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Follow Follow'),
	(402, 'odd', '', 'Two mummified cats hang from the wall in the Stag Inn at Hastings, England.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Stag Inn, Hastings'),
	(403, 'odd', '', 'Millions of chickens have viewed life through rose-colored glasses.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'chicken eyeglasses'),
	(404, 'odd', '', 'The eucalyptus El Grande, Australia''s largest tree, was accidentally killed by forest officials.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'El Grande (tree)'),
	(405, 'odd', '', 'A dachshund named Lump once ate a work by Pablo Picasso.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Lump (dog)'),
	(406, 'odd', '', 'Nonagenarian Edward Proger died of cutting teeth.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Edward Proger'),
	(407, 'odd', '', 'A Nasothek is a collection of noses.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Nasothek'),
	(408, 'odd', '', 'The maiden voyage of Empire Cowdray was delayed because most of her crew were drunk.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, ''),
	(409, 'odd', '', 'During the Siege of Portsmouth, Southsea Castle was captured from a drunken commander.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Siege of Portsmouth'),
	(410, 'odd', '', 'St Cuthbert''s Church in Elsdon, Northumberland, England, had horse skulls in its bell turret.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'St Cuthbert''s Church, Elsdon'),
	(411, 'odd', '', 'So many people used Brighton''s Jubilee Library on its opening day that the toilets stopped flushing.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Jubilee Library, Brighton'),
	(412, 'odd', '', 'A former owner of Ascog House on the Isle of Bute kept a litter of pigs in his bedroom.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Ascog House'),
	(413, 'odd', '', 'National Hero of Indonesia Moestopo convinced his soldiers to use manure-covered bamboo spears and eat cats.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Moestopo'),
	(414, 'odd', '', 'After winning the 1841 Derby Stakes, the Thoroughbred racehorse Coronation kicked and killed a spectator.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Coronation (horse)'),
	(415, 'odd', '', 'Internees at Whitewater went on strike because they thought the guards stole their pyjamas.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Whitewater (POW camp)'),
	(416, 'odd', '', 'J. A. Chapman, a 19th-century mayor of Portland, Oregon, died after driving his buggy into a telephone wire.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'J. A. Chapman'),
	(417, 'odd', '', 'The earliest known variant of "The dog ate my homework" as an excuse dates to 1905.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'The dog ate my homework'),
	(418, 'odd', '', 'Georges Grisez died on stage after playing the opening glissando of Rhapsody in Blue.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Georges Grisez'),
	(419, 'odd', '', 'A fish and a bird sued two United States Federal agencies in Rio Grande Silvery Minnow v. Bureau of Reclamation.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Rio Grande Silvery Minnow v. Bureau of Reclamation'),
	(467, 'odd', '', 'John Rolph was arrested while trying to solve Euclid''s geometry problems.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'John Rolph (politician)'),
	(420, 'odd', '', 'The Prior of Nottingham Carmelite Friary was pardoned after he killed a friar during a drunken fight.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Nottingham Carmelite Friary'),
	(421, 'odd', '', 'A dead elephant is buried under a road junction in Brighton''s Bear Road area.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Bear Road, Brighton'),
	(422, 'odd', '', 'Trolle-Ljungby Castle is allegedly cursed by trolls.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Trolle-Ljungby Castle'),
	(423, 'odd', '', 'Joshua Naples, a British grave robber, was unable to sell a corpse deemed putrid.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Grave robbery in the United Kingdom'),
	(424, 'odd', '', 'After his map was stolen, Harry Yates navigated by the Leaning Tower and landed his plane in a volcano crater.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Harry Yates (pilot)'),
	(425, 'odd', '', 'During a 2010 court case Pyotr Verzilov burst into the court and dumped a bag full of live cockroaches.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Pyotr Verzilov'),
	(426, 'odd', '', 'Sophia Loren punished cat burglar Peter Scott with a ''gypsies'' curse''', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Peter Scott (thief)'),
	(427, 'odd', '', 'College dropout and impostor Leander Tomarkin became the personal physician of the King of Italy.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Leander Tomarkin'),
	(428, 'odd', '', 'The Maggie Murphy hoax involved a photograph of a giant potato.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Maggie Murphy hoax'),
	(429, 'odd', '', 'After a bout with a toothache, Scottish poet Robert Burns wrote "Address to the Toothache"', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'toothache'),
	(430, 'odd', '', 'Saint Boniface allegedly used a book to ward off Frisian sword blows at his martyrdom in 754.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Ragyndrudis Codex'),
	(431, 'odd', '', 'After the death of Benito Mussolini, his body was stolen and was missing for four months.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'death of Benito Mussolini'),
	(432, 'odd', '', 'A 240-million-year-old animal latrine was dubbed "the oldest communal toilet"', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'animal latrine'),
	(433, 'odd', '', 'Commander Alex Stuart-Menteth read his own obituary in the newspaper.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Henry Alexander Stuart-Menteth'),
	(434, 'odd', '', 'Mountaineers Anna and Ellen Pigeon made their most famous traverse in the Swiss Alps by mistake.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Anna and Ellen Pigeon'),
	(435, 'odd', '', 'When tulips reached Antwerp in 1562, they were mistaken for vegetables.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Liliaceae'),
	(436, 'odd', '', 'EPA climate policy expert John C. Beale pretended to be a CIA agent for more than ten years.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'John C. Beale'),
	(437, 'odd', '', 'A special effects expert faked a moon landing using black velvet, a rolling chair, and a heavily made-up actor.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'A Trip to the Moon'),
	(438, 'odd', '', 'A beaver attack killed a fisherman in Belarus.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'beaver attack'),
	(439, 'odd', '', 'Zézé was the first-ever Brazilian player in the Bundesliga but left when he was diagnosed with a snow allergy.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Zézé'),
	(440, 'odd', '', 'Tenor Robert White swallowed a bug while singing the best high note of his career.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Robert White (tenor)'),
	(441, 'odd', '', 'Dick Whittington gave London a public toilet with 128 seats, known as Whittington''s Longhouse.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Whittington''s Longhouse'),
	(442, 'odd', '', 'A man reputedly died riding a horse backwards up a hill at the Mitre Inn in Chipping Barnet.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Mitre Inn, Chipping Barnet'),
	(443, 'odd', '', 'Chinese medical pioneer Zhang Xichun was "very good" at curing vomiting.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Zhang Xichun'),
	(444, 'odd', '', 'In 2014, West Horsley Place was "accidentally" inherited by Bamber Gascoigne.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'West Horsley Place'),
	(445, 'odd', '', 'Vlad Dracula forced Dan III of Wallachia to dig his own grave.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Dan III of Wallachia'),
	(446, 'odd', '', 'The ghost of Henry Trigg is said to roam his house searching for his remains, which were stolen from his coffin.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Henry Trigg (testator)'),
	(447, 'odd', '', 'Duke Huan of Qi''s corpse was left to rot in his bedchamber while his sons fought for the throne of Qi.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'War of Qi''s succession'),
	(448, 'odd', '', 'In 1979, eight people escaped from East Germany to the West in a homemade hot air balloon.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'East German balloon escape'),
	(449, 'odd', '', 'Before taking over Moldavia in 1561, Iacob Heraclid had been executed in effigy and staged his own death.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Iacob Heraclid'),
	(450, 'odd', '', 'The United States once sued 43 gallons of whiskey.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'United States v. Forty-Three Gallons of Whiskey'),
	(451, 'odd', '', 'A woman once threw a dead cat at James Comyn while he was cross-examining her in court.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'James Comyn'),
	(452, 'odd', '', 'The boar-crested Pioneer Helmet was initially mistaken for a bucket.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Pioneer Helmet'),
	(453, 'odd', '', 'John Philip Sousa composed the dirge performed at his own funeral.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'In Memoriam: President Garfield''s Funeral March'),
	(454, 'odd', '', 'According to legend, The Lady Bushranger "escaped from custody while in a locked toilet aboard a moving train"', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Jessie Hickman'),
	(455, 'odd', '', 'Croatia''s first female general joined the army by mistake.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Gordana Garašić'),
	(456, 'odd', '', 'The United States once sued 422 casks of wine, and the wine won.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'United States v. 422 Casks of Wine'),
	(457, 'odd', '', 'Barney Smith was a pastor before opening a museum at his home dedicated to toilet seat art.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Barney Smith (artist)'),
	(458, 'odd', '', 'Tiny the Wonder could kill 200 rats per hour in London''s rat-baiting pits.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Tiny the Wonder'),
	(459, 'odd', '', 'In 1974, a United States Army private first class stole a helicopter and landed it on the White House lawn.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, '1974 White House helicopter incident'),
	(460, 'odd', '', 'Mughal emperor Humayun died after falling down the stairs of his library, Sher Mandal.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Sher Mandal'),
	(461, 'odd', '', 'Soediro stole a limousine to be used as Sukarno''s presidential car, despite not knowing how to drive.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Soediro'),
	(462, 'odd', '', 'South Dakota once sued 15 cats.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'South Dakota v. Fifteen Impounded Cats'),
	(463, 'odd', '', 'Portrait of Jacob de Gheyn III by Rembrandt has been stolen four times from the same place.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'List of heists in the United Kingdom'),
	(464, 'odd', '', 'Frédéric Passy was challenged to a duel over the 1901 Nobel Peace Prize.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Frédéric Passy'),
	(465, 'odd', '', 'A fatberg heavier than an African elephant was removed from a sewer beneath Cadogan Place.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Cadogan Place'),
	(466, 'odd', '', 'Donald Mastick accidentally swallowed plutonium in August 1944, and his breath became radioactive.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Donald Mastick'),
	(468, 'odd', '', 'Donn Piatt threw his mathematics teacher out of the window.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Donn Piatt'),
	(469, 'odd', '', 'Artist Richard Lorenz was nearly killed by a falling tree cut down by workers he had been sketching.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Richard Lorenz (artist)'),
	(470, 'odd', '', 'Hermann Gutzmann died of sepsis after suffering a stab wound from a gramophone needle.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Hermann Gutzmann'),
	(471, 'odd', '', 'The ancient Romans made toothpaste with human urine.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Dentistry in ancient Rome'),
	(472, 'odd', '', 'The Sons of Neptune sailed a giant toilet down the River Thames.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Sons of Neptune (campaign group)'),
	(473, 'odd', '', 'A hoax photograph was created appearing to show Abraham Lincoln''s ghost standing over his widow.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Ghost of Abraham Lincoln (photograph)'),
	(474, 'odd', '', 'Martini Maccomo accidentally shot someone in the eye while performing.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Martini Maccomo'),
	(475, 'odd', '', 'Educationalist Keith Sheen learned how to kill rats with a frying pan at his first job.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Keith Sheen'),
	(476, 'odd', '', 'Getting bitten by an eel led Sean Barber to become an umpire.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Sean Barber'),
	(477, 'odd', '', 'After Ray Hall threw an apple at Jo Jo White, White became Hall''s sports agent.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Ray Hall (basketball)'),
	(478, 'odd', '', 'William Maldon learned to read, which resulted in him almost being killed by his father.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'William Maldon'),
	(479, 'odd', '', 'The James New York – NoMad hotel employed a witch.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'James New York – NoMad'),
	(480, 'odd', '', 'Colonel Sanders created a competing restaurant to KFC, and was sued by KFC.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Claudia Sanders Dinner House'),
	(481, 'odd', '', 'Henk Zwartepoorte quacked at caimans.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Henk Zwartepoorte'),
	(482, 'odd', '', 'The covering of the Robert Parker Coffin Bridge has been struck by vehicles at least 40 times since August 2020.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Robert Parker Coffin Bridge'),
	(483, 'odd', '', 'Exactly how "man of mystery" Max Wenner fell from an airliner flying over Belgium remains a mystery.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Max Wenner'),
	(484, 'odd', '', 'Peter III, a cat employed by the British government, was buried in Ilford with "full honours"', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Peter III (cat)'),
	(485, 'odd', '', 'Edward Dando once ate 300 oysters with a loaf and a half of bread and butter in one sitting.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Edward Dando'),
	(486, 'odd', '', 'Ulysses S. Grant was arrested for speeding in his horse carriage when he was a general.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Arrests of Ulysses S. Grant'),
	(487, 'odd', '', 'The coffin of Elizabeth Siddal was exhumed at her widower''s request to retrieve a book of poetry.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Elizabeth Siddal'),
	(488, 'odd', '', 'A vampire killing kit was donated to the Mercer Museum in the 1980s.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'vampire killing kit'),
	(489, 'odd', '', 'The directors of the Dutchess and Columbia Railroad stole back the railroad from a bankrupt lessee.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Newburgh, Dutchess and Connecticut Railroad'),
	(490, 'odd', '', 'Covanta Hempstead''s predecessor smelled so bad that it caused nearby shoppers to vomit and its workers to strike.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Covanta Hempstead'),
	(491, 'odd', '', 'New York Mets executive Jay Horwitz did not publicly reveal that he had a glass eye until he was in his 70s.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Jay Horwitz'),
	(492, 'odd', '', 'A raven in Anchorage, Alaska, ate tater tots and toast, fought over ice cream, and disassembled a streetlamp.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Anchorage White Raven'),
	(493, 'odd', '', 'Walt Whitman''s brain was donated to the American Anthropometric Society but was accidentally destroyed.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'American Anthropometric Society'),
	(494, 'odd', '', 'The reggae singer Tony Tribe used to have blouses thrown at him while performing.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Tony Tribe'),
	(495, 'odd', '', 'Chopin''s heart was smuggled into Poland by his sister.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Heart of Frédéric Chopin'),
	(496, 'odd', '', 'Elogio del Horizonte has been nicknamed "King Kong''s toilet"', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Elogio del Horizonte'),
	(497, 'odd', '', '"Honest Ike" stole more than $200,000 from the Alabama treasury.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Isaac Vincent'),
	(498, 'odd', '', 'Edwin Rist stole hundreds of rare birds to make into fishing lures.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Edwin Rist'),
	(499, 'odd', '', 'An impostor traded to the Green Bay Packers disappeared after playing one game for the team.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Dolly Gray impostor'),
	(500, 'odd', '', 'Kenneth D. McCullar was killed when a wallaby crashed his bomber on takeoff.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Kenneth D. McCullar'),
	(501, 'odd', '', 'One Tumblr user cursed another for stealing bones for use in curses.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Boneghazi'),
	(502, 'odd', '', 'The roar of the Yeti from Doctor Who was made by slowing down the sound of a flushing toilet.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Yeti (Doctor Who)'),
	(503, 'odd', '', 'The crash of a Bersey Electric Cab in London in 1897 led to the first-ever charge of drunk driving.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Bersey Electric Cab'),
	(504, 'odd', '', 'Home of a Rebel Sharpshooter was staged by moving a corpse.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Home of a Rebel Sharpshooter'),
	(505, 'odd', '', 'Two full freight cars were swallowed in 1918 at what is now Glory Hole Park.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Glory Hole Park'),
	(506, 'odd', '', 'Two library clerks stole George Washington''s diary from Ainsworth Rand Spofford''s desk.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Ainsworth Rand Spofford'),
	(507, 'odd', '', 'Ladislav Zgusta escaped Czechoslovakia to the United States partially by elephant.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Ladislav Zgusta'),
	(508, 'odd', '', 'Haruka No. 2 plays two recorders using her nose, one with each nostril.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Haruka No. 2'),
	(509, 'odd', '', 'HMS Busy''s first naval engagement cost her crew two legs, an arm and a fractured skull.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'HMS Busy (1778)'),
	(510, 'odd', '', 'The corpse of Pierre-Amable de Soubrany was guillotined.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Pierre-Amable de Soubrany'),
	(511, 'odd', '', 'In 1836, a group of schoolboys discovered a hidden cache of tiny coffins, the purpose of which is still unknown.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Arthur''s Seat coffins'),
	(512, 'odd', '', 'Archaeologists found the papyri of Menches wrapped around mummified crocodiles.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Menches'),
	(513, 'odd', '', 'Frank Lloyd Wright used urine in the construction of a college campus.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Child of the Sun'),
	(514, 'odd', '', 'Billy Bragg ate Joe Hill''s ashes.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Joe Hill''s ashes'),
	(515, 'odd', '', 'American artist Duke Riley was arrested for driving his wooden submarine too close to the Queen Mary 2.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Duke Riley'),
	(516, 'odd', '', 'The British lion tamer and politician John Smith Clarke cured Lenin''s dog of an illness.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'John Smith Clarke'),
	(517, 'odd', '', 'Swimming instructor Robert Emmet Odlum died from the first jump off the Brooklyn Bridge.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Robert Emmet Odlum'),
	(518, 'odd', '', 'Harry Lee played his only Test cricket match over 15 years after being declared dead.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Harry Lee (cricketer)'),
	(519, 'odd', '', 'Frank Lloyd Wright designed a dog house—and even its roof leaks.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Eddie''s House'),
	(520, 'odd', '', 'The type specimen of Scolosaurus seriously injured its discoverer, who was excavating it when it fell on him.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Scolosaurus'),
	(521, 'odd', '', 'A judge shot a doctor at Exeter Racecourse during the last duel in Devon.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Exeter Racecourse'),
	(522, 'odd', '', 'The first time Ethel Page met her husband – a future Australian prime minister – he accidentally set her on fire.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Ethel Page'),
	(523, 'odd', '', 'Hu Yan won praise as a loyal and capable advisor in part by getting his prince drunk and kidnapping him.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Hu Yan'),
	(524, 'odd', '', 'It is possible – though potentially injurious – to blow up a hot-water bottle with your nose.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'hot water bottle blowing'),
	(525, 'odd', '', 'George Dashnau started the first mail order delivery service that supplied human skulls.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'George Dashnau'),
	(526, 'odd', '', 'Pierre Kaufmann helped install the first radio telescope in Brazil, which was later destroyed by cows.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Pierre Kaufmann'),
	(527, 'odd', '', 'Intervilles is a French game show in which contestants can get gored by bulls.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Intervilles'),
	(528, 'odd', '', 'The freighter Manasoo is believed to have been sunk by cows.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'SS Manasoo'),
	(529, 'odd', '', 'A civil servant sued his own minister for libel.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Ned Dobbs'),
	(530, 'odd', '', 'In 1809, two ministers leading the British war effort against Napoleon fought a duel against each other.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Castlereagh–Canning duel'),
	(531, 'odd', '', 'A community mural inspired by John Jonik''s pet duck was destroyed by a cleanup crew who mistook it for graffiti.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'John Jonik'),
	(532, 'odd', '', 'The dog Private Chesty was demoted from private first class for willful destruction of government property.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Chesty (mascot)'),
	(533, 'odd', '', 'An emu named Emmanuel Todd Lopez was the target of a death hoax by undercover journalists.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Emmanuel (emu)'),
	(534, 'odd', '', 'Archbishop Letard I died while trying to get his king married.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Letard&nbsp;I'),
	(535, 'odd', '', 'Journalist Ivan Miller was once bitten by a disgruntled Santa Claus.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Ivan Miller (journalist)'),
	(536, 'odd', '', 'US Air Force pilot Alexander Kratz Rupp once kidnapped a goat.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Alexander Kratz Rupp'),
	(537, 'odd', '', 'The English herald Ralph Brooke tricked Sir William Segar into granting a coat of arms to a London hangman.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Ralph Brooke'),
	(538, 'odd', '', 'Walter Powell ended his term as MP for Malmesbury when he vanished over the English Channel in a hot air balloon.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Walter Powell (politician)'),
	(539, 'odd', '', 'Gouffier of Lastours tried to bring home a lion after the First Crusade.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Gouffier of Lastours'),
	(540, 'odd', '', 'It is customary in England to give bees a slice of wedding cake.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Telling the bees'),
	(541, 'odd', '', 'The sternwheeler Eva illegally hauled dynamite through Southern Oregon, in boxes labeled as containing bacon.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Eva (sternwheeler)'),
	(542, 'odd', '', 'The highwayman Tom Cox kicked the ordinary and hangman out of the cart taking him to be hanged at Tyburn.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Tom Cox (highwayman)'),
	(543, 'odd', '', 'The 2017 UK Snooker Championship saw a member of the audience removed for snoring.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, '2017 UK Championship'),
	(544, 'odd', '', 'Anne L. Stevens disguised herself in order to enroll in the male-only mechanics pit crew at a race track.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Anne L. Stevens'),
	(545, 'odd', '', 'Auctioneer Peregrine Pollen once smuggled four Impressionist paintings out of Buenos Aires in a Beatles poster.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Peregrine Pollen'),
	(546, 'odd', '', 'The Battle of Drepana was ill-fated for the Romans because their sacred chickens refused to eat.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Battle of Drepana'),
	(547, 'odd', '', 'Joe the Pigeon was granted a pardon by the Australian government after being sentenced to euthanasia.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Joe the Pigeon'),
	(548, 'odd', '', 'The manager of CitySpire was fined US$220 after the building was found guilty of whistling loudly.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'CitySpire'),
	(549, 'odd', '', 'U.S. Virgin Islands suffragist Ella Gifft smuggled rum during Prohibition by hiding it in her underwear.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Ella Gifft'),
	(550, 'odd', '', 'After LaVere Redfield''s death, 12 tons of silver dollars were found hidden in his garage and home.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'LaVere Redfield'),
	(551, 'odd', '', 'In 1916 the French appointed a pigeon to the Legion of Honour.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Le Vaillant'),
	(552, 'odd', '', 'Twelves, a pet monkey, died and became a diamond.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Twelves'),
	(553, 'odd', '', 'Vice-Admiral Gerald Marescaux was reprimanded for wearing pyjamas.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Gerald Marescaux'),
	(554, 'odd', '', 'An old cookbook recommends eating tiger meat to ward off tigers.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Yinshan zhengyao'),
	(555, 'odd', '', 'During the excavation of the Beulé Gate, a dynamite explosion sent a piece of mortar through one onlooker''s hat.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Beulé Gate'),
	(556, 'odd', '', 'Beavers, mules, and dogs have been parachuted from airplanes.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Parachuting animals'),
	(557, 'odd', '', 'After disappearing in 2019, a donkey is now "living his best life" with a wild elk herd.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Diesel (donkey)'),
	(558, 'odd', '', 'Tyromancy is a form of fortune-telling using cheese.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'tyromancy'),
	(559, 'odd', '', 'Inky the octopus attracted worldwide media attention after escaping from the National Aquarium of New Zealand.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Inky (octopus)'),
	(560, 'odd', '', 'Helena, comtesse de Noailles wrapped silk stockings stuffed with squirrel fur around her forehead to prevent wrinkles.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Helena, comtesse de Noailles'),
	(561, 'odd', '', 'One of the few cases of poisoning by the Montpellier snake occurred when someone stuck his finger into the snake''s mouth.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Malpolon monspessulanus'),
	(562, 'odd', '', 'Pope Adrian VI was so angered by one of the talking statues of Rome that he wanted to have it thrown into the Tiber River.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'talking statues of Rome'),
	(563, 'odd', '', 'The body of Saint Eadnoth was stolen by the monks of Ely Abbey while the guards taking it to Ramsey Abbey were drunk.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Eadnoth the Younger'),
	(564, 'odd', '', 'The kremówka cake gained international recognition after Pope John Paul II noted he once ate 18 of them as part of a bet.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'kremówka'),
	(565, 'odd', '', 'A prospective book agent advised British author Lindsey Kelk to use a pseudonym as her real name sounded like "a cat being sick"', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Lindsey Kelk'),
	(566, 'odd', '', 'Satirist Pastorel Teodoreanu embarrassed his fellow Romanian Masons when he showed up drunk for his initiation ceremony.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Păstorel Teodoreanu'),
	(567, 'odd', '', 'The United States Government brought 11 1/4 Dozen Packages of Mrs. Moffat''s Shoo-Fly Powders for Drunkenness to court.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'United States v. 11 1/4 Dozen Packages of Articles Labeled in Part Mrs. Moffat''s Shoo-Fly Powders for Drunkenness'),
	(568, 'odd', '', 'Pyrrhus of Epirus was killed at Argos after being hit on the head with a tile during Pyrrhus'' invasion of the Peloponnese.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Pyrrhus'' invasion of the Peloponnese'),
	(569, 'odd', '', 'Las Vegas casino manager Carl Cohen became a local folk hero after he knocked the caps off Frank Sinatra''s front teeth.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Carl Cohen (businessman)'),
	(570, 'odd', '', 'The British Army''s first radar system, the Gun Laying radar, used up the nation''s entire stockpile of chicken wire.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'GL Mk. I radar'),
	(571, 'odd', '', 'A founding abbess of the restored convent of Sant''Ambrogio della Massima was convicted of pretending to be a saint.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Sant''Ambrogio della Massima'),
	(572, 'odd', '', 'Classes at Yellowknife''s first school building were once interrupted by two drunk miners who thought it was a bar.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Log School House (Yellowknife)'),
	(573, 'odd', '', 'In 1898 Sir Joseph Terry died of heart failure due to over-exertion while attempting to win a by-election in York.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Joseph Terry'),
	(574, 'odd', '', 'After a drunkard smashed the Portland Vase into hundreds of pieces, John Doubleday was dubbed "the prince of restorers"', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'John Doubleday (restorer)'),
	(575, 'odd', '', 'The navigator and cartographer Matthew Flinders is thought to be buried under Platform 15 at Euston railway station.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Euston railway station'),
	(576, 'odd', '', 'In 1900, a steamboat owned by the Baltimore and Ohio Railroad was stolen by two tugboats during the night from the Erie Basin Marina.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Erie Basin Marina'),
	(577, 'odd', '', 'Big Time Wrestling featured a wrestling bear that escaped and was subdued after a police hunt by putting sugar in its mouth.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Big Time Wrestling (Boston)'),
	(578, 'odd', '', 'Rosa the cow would attack French game show contestants and knock down sets but would not attack people on the ground.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Rosa (cow)'),
	(579, 'odd', '', 'After a guest smuggled a lion into the Hotel Belleclaire using a piano crate, the lion was thrown out of the hotel.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Hotel Belleclaire'),
	(580, 'odd', '', 'The Harvester Vase, a Minoan carved stone rhyton of circa 1550 to 1500 BC, includes a figure who may have fallen over drunk.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Harvester Vase'),
	(581, 'odd', '', 'Laurence Sterne was told to burn all copies of his pamphlet that depicts his patron''s rival with a toilet on his head.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'A Political Romance'),
	(582, 'odd', '', 'Joey Comiso first became interested in science after his village mistook an airplane contrail for the end of the world.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Josefino Comiso'),
	(583, 'odd', '', 'A French engineer who built the Bellary Fort was executed by Hyder Ali because the fort was lower than a nearby hill.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Bellary Fort'),
	(584, 'odd', '', 'The Finland-Swedish admiral Arvid Stålarm was sentenced to death three times, but never actually executed.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Arvid Stålarm the Younger'),
	(585, 'odd', '', 'The Duchess of Norfolk asked Captain James Cook to name an island after her, but died before he discovered Norfolk Island.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Mary Howard, Duchess of Norfolk (d. 1773)'),
	(586, 'odd', '', 'Edward Frank Gillett competed in the 1928 Summer Olympics the year after he died.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Edward Frank Gillett'),
	(587, 'odd', '', 'Cuban exile Orlando Bosch was arrested in 1964 after he was found towing a torpedo through rush-hour traffic.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Orlando Bosch'),
	(588, 'odd', '', 'In 1979 the magazine Seven Days advised, to avoid ingesting plutonium orally, "never make an A-bomb on an empty stomach"', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Seven Days (magazine)'),
	(589, 'odd', '', 'A Work for Curaçao candidate in the 2021 Curaçao general election received 427 votes despite being dead.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Work for Curaçao'),
	(590, 'odd', '', 'According to legend, after one of the Earl de Grey''s parrots was killed, the other never spoke again.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Earl de Grey, Kingston upon Hull'),
	(591, 'odd', '', 'Vincent de Groof successfully tested his bat-like flying machine in 1874, only to die after crashing it 10 days later.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Vincent de Groof'),
	(592, 'odd', '', 'Rome fell in 550 to besieging Gothic forces because some of its defenders had not been paid.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Siege of Rome (549–550)'),
	(593, 'odd', '', 'Xavier Mertz is suspected to have died as a result of eating dog liver.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Xavier Mertz'),
	(594, 'odd', '', 'Vaudeville star Don the Talking Dog once helped rescue a drowning man.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Don the Talking Dog'),
	(595, 'odd', '', 'When Christian Magnus Falsen Sinding-Larsen sustained fatal heart failure, there were numerous doctors present.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Christian Magnus Sinding-Larsen'),
	(596, 'odd', '', 'After being shot in 1881, U.S. President Garfield was treated by Doctor Doctor Bliss.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Doctor Willard Bliss'),
	(597, 'odd', '', 'Professor Pepper could make ghosts appear but could not make it rain despite the use of swivel guns, rockets, and a land mine.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'John Henry Pepper'),
	(598, 'odd', '', 'Singaporean politician Chew Swee Kee got robbed of his trousers while on a family holiday.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Chew Swee Kee'),
	(599, 'odd', '', 'Eloy Mestrelle, the man who introduced machine-struck coinage to England, was executed for coin counterfeiting.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Eloy Mestrelle'),
	(600, 'odd', '', 'Rajah Charles Brooke ordered the firing of cannons to remind the Chinese labourers at Kuching Chinatown to take a bath.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Chinatown, Kuching'),
	(601, 'odd', '', 'Japanese doctor Fukushi Masaichi collected the tattooed skins of 2,000 Japanese people after they died.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Fukushi Masaichi'),
	(602, 'odd', '', 'Executed arsonist Margaret Clark blamed her deeds on "pride and Sabbath breaking"', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Margaret Clark (arsonist)'),
	(603, 'odd', '', 'The only known fossil of Gordodon had its skull accidentally sawed in half while it was being excavated.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Gordodon'),
	(604, 'odd', '', 'A math mistake while fencing with longswords gave cognitive scientist Tom Griffiths a broken right wrist.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Tom Griffiths (cognitive scientist)'),
	(605, 'odd', '', 'Alex Schaefer has never burned down a bank, despite all the evidence suggesting otherwise.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Alex Schaefer'),
	(606, 'odd', '', 'A "welding nun" angered farmers with her garbage-eating goat.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Garbage Goat'),
	(607, 'odd', '', 'King Fulk died in a riding accident during a picnic arranged by his wife, who then swiftly seized power.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Fulk V of Anjou'),
	(608, 'odd', '', 'The sport of ferret legging is open only to sober male contestants, who must first remove their underwear.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'ferret legging'),
	(609, 'odd', '', 'In the 1985 hijacking of Braathens SAFE Flight 139, the hijacker exchanged his gun for beer.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Braathens SAFE Flight 139'),
	(610, 'odd', '', 'An Earl of Barrymore once rode his horse up an imitation bamboo staircase in Steine House, Brighton, to win a bet.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Steine House'),
	(611, 'odd', '', 'Hong Kong''s Fan Lau Fort was captured by the very pirates it was built to repel.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Fan Lau Fort'),
	(612, 'odd', '', 'The Mexico City wrestling commission banned Espectro I from using a casket as part of his entrance ritual.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Espectro I'),
	(613, 'odd', '', 'The 7th Marquess of Bristol once reportedly opened a fridge door by blasting it with a shotgun.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'John Hervey, 7th Marquess of Bristol'),
	(614, 'odd', '', 'John I Doukas, ruler of Thessaly, sneaked out of his fortress during a siege, disguised as a groom seeking a stray horse.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'John I Doukas of Thessaly'),
	(615, 'odd', '', 'Canadian auto racing driver Kat Teasdale reportedly once asked the starter to wait while she applied lipstick.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Kat Teasdale'),
	(616, 'odd', '', 'The first state superintendent of schools for Georgia was a one-armed former dentist.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'John Randolph Lewis'),
	(617, 'odd', '', 'To make the Belasco Theatre comfortable for performers, David Belasco banned spitting onto the floor.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Belasco Theatre'),
	(618, 'odd', '', 'After building Turkey''s first airplane, its builder was sentenced to jail for flying it without a permit.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Vecihi K-VI'),
	(619, 'odd', '', 'At WSTA, the first radio station in the U.S. Virgin Islands, goats and chickens sometimes wandered in during broadcasts.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'WSTA'),
	(620, 'odd', '', 'The screenwriter for Corianton: A Story of Unholy Love went to jail for telling a judge to "shut up"', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Corianton: A Story of Unholy Love'),
	(621, 'odd', '', 'A book about book banning was banned.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Ban This Book'),
	(622, 'odd', '', 'A darts player nicknamed "The Reaper" works at a funeral home.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Adam Sevada'),
	(623, 'odd', '', 'Charles Thau carried a machine-gun bullet in his cheek for six years after the Battle of Berlin before a dentist discovered it.', '', NULL, '2026-12-31 20:05:13.245937+00', NULL, NULL, 'Charles Thau');
INSERT INTO vestaboard.feed_sources VALUES
	('https://www.goodnewsnetwork.org/category/news/world/feed/', 'GOOD NEWS NETWORK', '60 days', NULL),
	('https://www.goodnewsnetwork.org/category/news/animals/feed/', 'GOOD NEWS NETWORK', '60 days', NULL),
	('https://www.goodnewsnetwork.org/category/news/earth/feed/', 'GOOD NEWS NETWORK', '60 days', NULL),
	('https://www.goodnewsnetwork.org/feed/', 'GOOD NEWS NETWORK', '60 days', NULL),
	('https://squirrel-news.net/feed/', 'SQUIRREL NEWS', '60 days', NULL),
	('https://www.positive.news/feed/', 'POSITIVE NEWS', '60 days', NULL),
	('https://news.mongabay.com/feed/?post_type=post&feedtype=bulletpoints&topic=happy-upbeat-environmental', 'MONGABAY', '90 days', NULL),
	('https://www.sunnyskyz.com/rss_tebow.php', 'SUNNY SKYZ', '45 days', NULL),
	('https://en.wikipedia.org/w/index.php?title=Template:Did_you_know&action=raw', 'WIKIPEDIA', '30 days', NULL);
INSERT INTO vestaboard.feeds VALUES
	('facts', 'Facts', 'Wikipedia oddities', 3, false, NULL, '{}', NULL, NULL, NULL),
	('trivia', 'Trivia', 'Answer three minutes later', 4, false, NULL, '{https://the-trivia-api.com/v2/questions?limit=50&difficulties=medium%2Chard}', '01:00:00', NULL, NULL),
	('sayings', 'Sayings', 'Twain, Lincoln, Wilde, old proverbs', 1, false, NULL, '{}', NULL, NULL, NULL),
	('chime', 'Hourly chime', 'On the hour, outside quiet hours', 5, false, NULL, '{}', NULL, NULL, NULL),
	('odd', 'Strange but true', 'Odd, slightly dark, from Wikipedia', 2, false, NULL, '{https://en.wikipedia.org/w/index.php?title=Template:Did_you_know&action=raw}', '08:00:00', NULL, NULL),
	('news', 'News', 'Good news only, from around the world', 6, false, NULL, '{https://www.goodnewsnetwork.org/category/news/world/feed/,https://www.goodnewsnetwork.org/category/news/animals/feed/,https://www.goodnewsnetwork.org/category/news/earth/feed/,https://www.goodnewsnetwork.org/feed/,https://squirrel-news.net/feed/,https://www.positive.news/feed/,https://news.mongabay.com/feed/?post_type=post&feedtype=bulletpoints&topic=happy-upbeat-environmental,https://www.sunnyskyz.com/rss_tebow.php}', '03:00:00', NULL, NULL),
	('art', 'Pictures', 'Art, stories, arcade and puzzles', 0, true, NULL, '{}', NULL, NULL, NULL);
INSERT INTO vestaboard.reader VALUES
	(true, NULL, 0, false, 0, 20);
INSERT INTO vestaboard.rotation VALUES
	(true, false, NULL, '{}', '[]', 10, 30, NULL, 0, NULL, 0, NULL, NULL, NULL, NULL, NULL, NULL, NULL);
INSERT INTO vestaboard.song VALUES
	(true, NULL, NULL, NULL);
INSERT INTO vestaboard.story VALUES
	(true, false, NULL, NULL, 0, NULL, false, 'remote');
INSERT INTO vestaboard.sun VALUES
	(true, false, NULL, NULL);
SELECT pg_catalog.setval('vestaboard.feed_items_id_seq', 623, true);
SELECT pg_catalog.setval('vestaboard.outbox_id_seq', 1, false);
SELECT pg_catalog.setval('vestaboard.plans_id_seq', 1, false);
ALTER TABLE ONLY vestaboard.art
    ADD CONSTRAINT art_pkey PRIMARY KEY (shelf, title);
ALTER TABLE ONLY vestaboard.cal_event
    ADD CONSTRAINT cal_event_pkey PRIMARY KEY (uid, at);
ALTER TABLE ONLY vestaboard.cal
    ADD CONSTRAINT cal_pkey PRIMARY KEY (one);
ALTER TABLE ONLY vestaboard.cal_shown
    ADD CONSTRAINT cal_shown_pkey PRIMARY KEY (uid, at, lead);
ALTER TABLE ONLY vestaboard.config
    ADD CONSTRAINT config_pkey PRIMARY KEY (one);
ALTER TABLE ONLY vestaboard.designs
    ADD CONSTRAINT designs_pkey PRIMARY KEY (code);
ALTER TABLE ONLY vestaboard.door
    ADD CONSTRAINT door_pkey PRIMARY KEY (mark);
ALTER TABLE ONLY vestaboard.feed_cfg
    ADD CONSTRAINT feed_cfg_pkey PRIMARY KEY (one);
ALTER TABLE ONLY vestaboard.feed_items
    ADD CONSTRAINT feed_items_feed_body_key UNIQUE (feed, body);
ALTER TABLE ONLY vestaboard.feed_items
    ADD CONSTRAINT feed_items_pkey PRIMARY KEY (id);
ALTER TABLE ONLY vestaboard.feed_reqs
    ADD CONSTRAINT feed_reqs_pkey PRIMARY KEY (id);
ALTER TABLE ONLY vestaboard.feed_sources
    ADD CONSTRAINT feed_sources_pkey PRIMARY KEY (url);
ALTER TABLE ONLY vestaboard.feeds
    ADD CONSTRAINT feeds_pkey PRIMARY KEY (id);
ALTER TABLE ONLY vestaboard.mail_from
    ADD CONSTRAINT mail_from_pkey PRIMARY KEY (address);
ALTER TABLE ONLY vestaboard.mail
    ADD CONSTRAINT mail_pkey PRIMARY KEY (id);
ALTER TABLE ONLY vestaboard.messages
    ADD CONSTRAINT messages_pkey PRIMARY KEY (id);
ALTER TABLE ONLY vestaboard.outbox
    ADD CONSTRAINT outbox_pkey PRIMARY KEY (id);
ALTER TABLE ONLY vestaboard.plans
    ADD CONSTRAINT plans_pkey PRIMARY KEY (id);
ALTER TABLE ONLY vestaboard.read_link
    ADD CONSTRAINT read_link_pkey PRIMARY KEY (one);
ALTER TABLE ONLY vestaboard.reader
    ADD CONSTRAINT reader_pkey PRIMARY KEY (one);
ALTER TABLE ONLY vestaboard.rotation
    ADD CONSTRAINT rotation_pkey PRIMARY KEY (one);
ALTER TABLE ONLY vestaboard.schedule
    ADD CONSTRAINT schedule_pkey PRIMARY KEY (at);
ALTER TABLE ONLY vestaboard.song
    ADD CONSTRAINT song_pkey PRIMARY KEY (one);
ALTER TABLE ONLY vestaboard.story
    ADD CONSTRAINT story_pkey PRIMARY KEY (one);
ALTER TABLE ONLY vestaboard.sun
    ADD CONSTRAINT sun_pkey PRIMARY KEY (one);
ALTER TABLE ONLY vestaboard.weather
    ADD CONSTRAINT weather_pkey PRIMARY KEY (one);
ALTER TABLE ONLY vestaboard.feed_cfg
    ADD CONSTRAINT feed_cfg_answer_id_fkey FOREIGN KEY (answer_id) REFERENCES vestaboard.feed_items(id) ON DELETE SET NULL;
ALTER TABLE ONLY vestaboard.feed_items
    ADD CONSTRAINT feed_items_feed_fkey FOREIGN KEY (feed) REFERENCES vestaboard.feeds(id);
ALTER TABLE ONLY vestaboard.feed_reqs
    ADD CONSTRAINT feed_reqs_feed_fkey FOREIGN KEY (feed) REFERENCES vestaboard.feeds(id);
ALTER TABLE ONLY vestaboard.reader
    ADD CONSTRAINT reader_mail_fkey FOREIGN KEY (mail) REFERENCES vestaboard.mail(id) ON DELETE SET NULL;
ALTER TABLE ONLY vestaboard.schedule
    ADD CONSTRAINT schedule_msg_fkey FOREIGN KEY (msg) REFERENCES vestaboard.messages(id);
ALTER TABLE vestaboard.art ENABLE ROW LEVEL SECURITY;
ALTER TABLE vestaboard.designs ENABLE ROW LEVEL SECURITY;
ALTER TABLE vestaboard.plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE vestaboard.rotation ENABLE ROW LEVEL SECURITY;
ALTER TABLE vestaboard.song ENABLE ROW LEVEL SECURITY;
ALTER TABLE vestaboard.story ENABLE ROW LEVEL SECURITY;
ALTER TABLE vestaboard.sun ENABLE ROW LEVEL SECURITY;
ALTER TABLE vestaboard.weather ENABLE ROW LEVEL SECURITY;
insert into vestaboard.config(url) values ('https://buevzytfayuszmxedstv.supabase.co/functions/v1/board');
-- The wall. Nobody but the owner may use, read, write or call anything here, and the install undoes itself if that is not so.
revoke all on schema vestaboard from public, anon, authenticated, service_role;
revoke all on all tables in schema vestaboard from public, anon, authenticated, service_role;
revoke all on all sequences in schema vestaboard from public, anon, authenticated, service_role;
revoke all on all routines in schema vestaboard from public, anon, authenticated, service_role;
do $wall$
declare r text; t record;
begin
  for t in select oid::regclass c from pg_class where relnamespace = 'vestaboard'::regnamespace and relkind = 'r' loop execute format('alter table %s enable row level security', t.c); end loop;
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if has_schema_privilege(r, 'vestaboard', 'usage') or has_schema_privilege(r, 'vestaboard', 'create')
      or exists (select 1 from pg_proc p where p.pronamespace = 'vestaboard'::regnamespace and has_function_privilege(r, p.oid, 'execute'))
      or exists (select 1 from pg_class c where c.relnamespace = 'vestaboard'::regnamespace and c.relkind in ('r', 'v') and has_table_privilege(r, c.oid, 'select,insert,update,delete,truncate,references,trigger'))
      then raise exception 'the wall has a hole for %', r; end if;
  end loop;
  if exists (select 1 from pg_proc p where p.pronamespace = 'vestaboard'::regnamespace and p.prosecdef) then raise exception 'a board function runs with somebody else''s rights'; end if;
  if exists (select 1 from pg_proc p where p.pronamespace <> 'vestaboard'::regnamespace and p.pronamespace not in ('pg_catalog'::regnamespace, 'information_schema'::regnamespace) and p.prosrc ~* 'vestaboard') then raise exception 'a function outside the schema reaches into it'; end if;
end $wall$;
select cron.schedule('vestaboard', '* * * * *', 'call vestaboard.minute()');
