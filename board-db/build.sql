-- Turns the board as it was built in Checked Twice (supabase/migrations) into the walled-off version in install.sql:
-- everything in schema vestaboard, nothing in public, and no way in but the edge function "board", which connects as the owner.
do $do$
declare p record; s text; n int := 0;
begin
  for p in select oid, proname from pg_proc where pronamespace = 'private'::regnamespace and proname like 'board%' or pronamespace = 'public'::regnamespace and proname = 'board_read' loop
    s := replace(pg_get_functiondef(p.oid), chr(13), '');
    s := regexp_replace(s, 'FUNCTION (private|public)\.', 'FUNCTION vestaboard.');
    s := replace(s, ' SECURITY DEFINER' || chr(10), '');
    s := replace(s, '(p jsonb)', '(p jsonb DEFAULT ''{}''::jsonb)'); s := replace(s, '(p_do text, p jsonb)', '(p_do text, p jsonb DEFAULT ''{}''::jsonb)');
    -- the edge function has already checked who is asking
    s := regexp_replace(s, '\n\s*?if not exists \(select 1 from private\.app_admins.*?end if;', '');
    if length(s) < length(pg_get_functiondef(p.oid)) - 260 or s ~ '(private|public|auth)\.' or s ~ 'SECURITY DEFINER' then raise exception '% was not changed whole: %', p.proname, s; end if;
    execute s; n := n + 1;
  end loop;
  if n <> 8 then raise exception 'expected 8 functions, found %', n; end if;
end $do$;
drop function public.board, public.board_feeds, public.board_plans, public.board_rotate, public.board_sun, public.board_story, public.board_art, public.board_read;
drop function private.board, private.board_feeds, private.board_plans, private.board_rotate, private.board_sun, private.board_story, private.board_art;

-- pg_net keeps each request where any login of this database could look, headers too. So a request holds no key and no words, only what to look up:
-- {id} a message that is waiting, {flips} how the flaps should move, {look} what the board shows. Asking twice, or by a stranger, does nothing.
alter table vestaboard.song add column flips jsonb;
do $do$
declare p record; s text; n int := 0;
begin
  for p in select oid, proname from pg_proc where pronamespace = 'vestaboard'::regnamespace and prosrc ~ 'x-board-key' loop
    s := replace(pg_get_functiondef(p.oid), chr(13), '');
    s := regexp_replace(s, 'headers:=jsonb_build_object\(''Content-Type'',''application/json'',''x-board-key'',\w\.key\),\s*', '', 'g');
    s := regexp_replace(s, 'perform net\.http_post\(url:=(\w)\.url, body:=''\{"transition":(\{[^}]*\})\}''::jsonb', 'update vestaboard.song set flips = ''\2'' where one; perform net.http_post(url:=\1.url, body:=''{"flips":true}''::jsonb', 'g');
    s := regexp_replace(s, 'url:=replace\((\w)\.url,''/vestaboard'',''/board-now''\), body:=''\{\}''', 'url:=\1.url, body:=''{"look":true}''', 'g');
    if s ~ 'x-board-key|"transition":\{|board-now' then raise exception '% was not changed whole: %', p.proname, s; end if;
    execute s; n := n + 1; raise notice '%', p.proname;
  end loop;
end $do$;
alter table vestaboard.config drop column key;

-- Who is signed in on which phone, and wrong passwords. Only fingerprints are kept, and a new password ends every sign-in.
create table vestaboard.door(mark text primary key, seen_at timestamptz not null default now());
create table vestaboard.door_try(at timestamptz not null default clock_timestamp(), place text not null);
-- Books one try before the password is looked at. False when there were too many: 5 from one place or 20 from anywhere in 15 minutes, 60 in a day.
create function vestaboard.door_knock(p_place text) returns boolean language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('vestaboard.door'));
  delete from vestaboard.door_try where at < now() - interval '1 day';
  if (select count(*) filter (where place = p_place and at > now() - interval '15 minutes') >= 5 or count(*) filter (where at > now() - interval '15 minutes') >= 20 or count(*) >= 60 from vestaboard.door_try) then return false; end if;
  insert into vestaboard.door_try(place) values (p_place);
  return true;
end $$;
-- Is this sign-in known? One that has not been used for 180 days is forgotten.
create function vestaboard.door_open(p_mark text) returns boolean language plpgsql set search_path = '' as $$
begin
  update vestaboard.door set seen_at = now() where mark = p_mark and seen_at between now() - interval '180 days' and now() - interval '1 hour';
  return exists (select 1 from vestaboard.door where mark = p_mark and seen_at > now() - interval '180 days');
end $$;

-- One timer instead of six. The parts run one after the other, each on its own, so one that fails does not stop the rest.
create procedure vestaboard.minute() language plpgsql as $$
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
do $$ declare n text; begin foreach n in array array['tick','feeds','plans','rotation','song','sun'] loop perform cron.unschedule('vestaboard-' || n); end loop; end $$;

-- the calendar link was never saved, so its edge function is not here
update vestaboard.cal set running = false where one;
