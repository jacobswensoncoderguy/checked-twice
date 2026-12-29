-- One mountain view that follows the sun: dawn, noon, dusk and night, each once a day, timed by the real sun in Boise.
-- Off until the owner turns it on. Adds a table, functions, a cron job and an RPC, and lets the feeds treat a view as a normal turn. Safe to run twice.
-- Remove with: select cron.unschedule('vestaboard-sun'); drop function public.board_sun(jsonb), private.board_sun(jsonb);
--   drop table vestaboard.sun; drop function vestaboard.sun_tick(timestamptz), vestaboard.sun_views(date), vestaboard.sun_times(date); and put 'feed' back in feed_tick().
create table if not exists vestaboard.sun(one boolean primary key default true check(one), is_on boolean not null default false, shown text, shown_at timestamptz);
insert into vestaboard.sun default values on conflict do nothing;
alter table vestaboard.sun enable row level security;
revoke all on vestaboard.sun from public, anon, authenticated;

-- Sunrise, solar noon, sunset and dark (the sun 12 degrees down) for one day. The standard sunrise equation, right to within about two minutes.
create or replace function vestaboard.sun_times(d date, out sunrise timestamptz, out noon timestamptz, out sunset timestamptz, out dark timestamptz) language plpgsql immutable set search_path='' as $$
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

-- The day's four views and when each may go up. Every window is an hour or more, so one always fits between the hourly chimes.
create or replace function vestaboard.sun_views(d date) returns table(id text, title text, at timestamptz, opens timestamptz, closes timestamptz, f text) language sql stable set search_path='' as $$
  select v.id, v.title, v.at, v.at - v.a * interval '1 minute', v.at + v.b * interval '1 minute', v.f from vestaboard.sun_times(d) t, lateral (values
    ('dawn', 'Mountain at dawn', t.sunrise, 15, 45, 'ooooooowwwoooooooooooo|oooooowwwwwooooooooooo|ooooowwvwvwwooowwwoooo|yyoovvvvvvvvvovvvvvooo|yyyvvvvvvvvvvvvvvvvvoo|gggggggggggggggggggggg'),
    ('noon', 'Mountain at noon', t.noon, 30, 60, 'bbbbbbbwwwbbbbbbbbyybb|bbbbbbwwwwwbbbbbbbyybb|bbbbbwwvwvwwbbbwwwbbbb|bbbbvvvvvvvvvbvvvvvbbb|bbbvvvvvvvvvvvvvvvvvbb|gggggggggggggggggggggg'),
    ('dusk', 'Mountain at dusk', t.sunset, 15, 45, 'bbbbbbbwwwbbbbbbbbbbbb|bbbbbbwwwwwbbbbbbbbbbb|bbbbbwwvwvwwbbbwwwbbbb|oooovvvvvvvvvovvvvvoyy|ooovvvvvvvvvvvvvvvvvyy|gggggggggggggggggggggg'),
    ('night', 'Mountain at night', t.dark, 0, 90, ' .     www   .    ww  |    . wwwww    .  ww  | +   wwvwvww   www    |    vvvvvvvvv vvvvv   |   vvvvvvvvvvvvvvvvv  |gggggggggggggggggggggg')
  ) v(id, title, at, a, b, f) $$;

-- Runs every minute, two seconds before the feeds, so a view that is due takes the next turn. It keeps every rule the feeds keep: quiet hours, a mute, a song,
-- the lineup, a message sent by hand, the 20-minute pace, and the 20 minutes before a chime. A view whose hour passes is skipped, never shown late.
create or replace function vestaboard.sun_tick(p_now timestamptz default now()) returns void language plpgsql set search_path='' as $$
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
    or exists (select 1 from vestaboard.outbox where source is distinct from 'rotate' and created_at > p_now - interval '19 minutes 40 seconds') then return; end if;
  was := coalesce((select max(id) from vestaboard.outbox), 0);
  perform vestaboard.push(v.title, 'sun', v.f, ' ');
  if exists (select 1 from vestaboard.outbox where id > was and source = 'sun') then update vestaboard.sun set shown = k, shown_at = p_now where one; end if;
end $$;

-- A view counts as a turn, like a feed. Without this the feeds would leave it up for 30 minutes and miss the chime.
do $do$
declare s text := pg_get_functiondef('vestaboard.feed_tick()'::regprocedure); a text := 'when last.source=''feed'' then'; b text := 'when last.source in (''feed'',''sun'') then';
begin
  if strpos(s, b) > 0 then return; end if;
  if (length(s) - length(replace(s, a, ''))) / length(a) <> 1 then raise exception 'feed_tick() is not the version this was written for.'; end if;
  execute replace(s, a, b);
end $do$;

-- The app's way in, for the app admin only.
create or replace function private.board_sun(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare d date := (now() at time zone 'America/Boise')::date;
begin
  if not exists (select 1 from private.app_admins where user_id = (select auth.uid())) then raise exception 'not allowed' using errcode='42501'; end if;
  if p ? 'on' then update vestaboard.sun set is_on = (p->>'on')::boolean where one; end if;
  return (select jsonb_build_object('on', s.is_on, 'next', (select jsonb_build_object('id', v.id, 'at', v.at) from (select * from vestaboard.sun_views(d) union all select * from vestaboard.sun_views(d + 1)) v
    where v.at > now() and vestaboard.quiet_until(v.at) is null order by v.at limit 1)) from vestaboard.sun s);
end $$;
create or replace function public.board_sun(p jsonb default '{}') returns jsonb language sql set search_path='' as $$ select private.board_sun(p); $$;
revoke all on function vestaboard.sun_times(date), vestaboard.sun_views(date), vestaboard.sun_tick(timestamptz) from public, anon, authenticated;
revoke all on function private.board_sun(jsonb), public.board_sun(jsonb) from public, anon;
grant execute on function private.board_sun(jsonb), public.board_sun(jsonb) to authenticated;
select cron.schedule('vestaboard-sun','* * * * *','select pg_sleep(3); select vestaboard.sun_tick()');
