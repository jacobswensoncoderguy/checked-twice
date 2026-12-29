-- Flip to a song. The Sweep setting makes the flaps move column by column for the length of a run.
-- The app puts the usual setting back when the song ends; this does it if the phone went away in the middle.
-- Undo: select cron.unschedule('vestaboard-song'); drop function vestaboard.song_tick(); drop table vestaboard.song;
create table if not exists vestaboard.song(one boolean primary key default true check(one), restore_at timestamptz);
insert into vestaboard.song default values on conflict do nothing;
alter table vestaboard.song enable row level security;
revoke all on vestaboard.song from public, anon, authenticated;
create or replace function vestaboard.song_tick() returns void language plpgsql set search_path='' as $$
declare c vestaboard.config;
begin
  update vestaboard.song set restore_at = null where one and restore_at < now();
  if not found then return; end if;
  select * into c from vestaboard.config;
  perform net.http_post(url:=c.url, body:='{"transition":{"transition":"classic","transitionSpeed":"fast"}}'::jsonb,
    headers:=jsonb_build_object('Content-Type','application/json','x-board-key',c.key), timeout_milliseconds:=60000);
end $$;
revoke all on function vestaboard.song_tick() from public, anon, authenticated;
select cron.schedule('vestaboard-song', '* * * * *', 'select vestaboard.song_tick()');
