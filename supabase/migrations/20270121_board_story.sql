-- Plays a short picture story: a few boards in order, a minute apart, started by hand from the app.
-- A board marked "sweep" goes up column by column from left to right (Vestaboard's Wave), so dominoes fall one after the next; the usual flips come back by themselves.
-- Anything else that goes up, or a mute, ends the story. Safe to run twice.
-- Remove with: select cron.unschedule('vestaboard-story'); drop function public.board_story(jsonb), private.board_story(jsonb), vestaboard.story_step(), vestaboard.story_say(text,int); drop table vestaboard.story;
create table if not exists vestaboard.story(one boolean primary key default true check(one), playing boolean not null default false, title text, frames jsonb,
  step int not null default 0, box bigint, swept boolean not null default false);
insert into vestaboard.story default values on conflict do nothing;
alter table vestaboard.story enable row level security;
revoke all on vestaboard.story from public, anon, authenticated;

-- Puts up board n and remembers which message it was. The lineup and the feeds wait, as they do for anything sent by hand.
create or replace function vestaboard.story_say(p_title text, p_n int) returns void language plpgsql set search_path='' as $$
declare s vestaboard.story;
begin
  select * into s from vestaboard.story;
  update vestaboard.config set hold_until = greatest(hold_until, now() + interval '4 minutes') where one;
  perform vestaboard.push(p_title || ' ' || p_n || ' of ' || jsonb_array_length(s.frames), 'remote', s.frames->(p_n - 1)->>'f', upper(left(p_title, 15)));
  update vestaboard.story set step = p_n, box = (select max(id) from vestaboard.outbox), swept = false where one;
end $$;

-- Runs every ten seconds while a story plays, and takes itself off the list when it is over.
create or replace function vestaboard.story_step() returns void language plpgsql set search_path='' as $$
declare s vestaboard.story; c vestaboard.config; x vestaboard.outbox; due timestamptz;
begin
  select * into s from vestaboard.story for update;
  select * into c from vestaboard.config;
  select * into x from vestaboard.outbox order by id desc limit 1;
  if s.playing and x.id = s.box and x.status in ('pending','sending') and x.created_at > now() - interval '90 seconds' then return; end if;
  if not s.playing or x.id is distinct from s.box or x.status <> 'sent' or c.pause_until > now() or s.step >= jsonb_array_length(s.frames) then
    update vestaboard.story set playing = false where one;
    -- half a minute for a sweep to finish, then song_tick() puts the usual flips back
    update vestaboard.song set restore_at = least(restore_at, now() + interval '30 seconds') where one and restore_at is not null and s.playing;
    perform cron.unschedule(jobname) from cron.job where jobname = 'vestaboard-story';
    return;
  end if;
  due := x.sent_at + interval '60 seconds';
  -- the flip style has to be set before the message it is for, and after the last one has finished moving
  if (s.frames->s.step->>'sweep')::boolean and not s.swept then
    if now() < due - interval '25 seconds' then return; end if;
    update vestaboard.story set swept = true where one;
    update vestaboard.song set restore_at = now() + interval '3 minutes' where one;
    perform net.http_post(url:=c.url, body:='{"transition":{"transition":"wave","transitionSpeed":"gentle"}}'::jsonb,
      headers:=jsonb_build_object('Content-Type','application/json','x-board-key',c.key), timeout_milliseconds:=60000);
    return;
  end if;
  if now() >= due then perform vestaboard.story_say(s.title, s.step + 1); end if;
end $$;

-- The app's way in, for the app admin only.
create or replace function private.board_story(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare f jsonb := p->'frames'; c vestaboard.config;
begin
  if not exists (select 1 from private.app_admins where user_id = (select auth.uid())) then raise exception 'not allowed' using errcode='42501'; end if;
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
    update vestaboard.story set playing = true, title = left(btrim(p->>'title'), 40), frames = f, step = 0, swept = false where one;
    perform vestaboard.story_say(left(btrim(p->>'title'), 40), 1);
    perform cron.schedule('vestaboard-story', '10 seconds', 'select vestaboard.story_step()');
  end if;
  return (select jsonb_build_object('playing', playing, 'title', title, 'step', step, 'of', jsonb_array_length(frames)) from vestaboard.story);
end $$;
create or replace function public.board_story(p jsonb default '{}') returns jsonb language sql set search_path='' as $$ select private.board_story(p); $$;
revoke all on function vestaboard.story_say(text,int), vestaboard.story_step() from public, anon, authenticated;
revoke all on function private.board_story(jsonb), public.board_story(jsonb) from public, anon;
grant execute on function private.board_story(jsonb), public.board_story(jsonb) to authenticated;
