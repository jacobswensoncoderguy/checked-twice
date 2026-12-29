-- The Library's pictures, stories and puzzles take turns with the feeds by themselves (Jake, 2026-12-29). Safe to run twice.
-- With it on, every other turn is a picture. A story plays its boards a minute apart as one turn, and a puzzle shows its answer for the last minutes of its turn.
-- The drawings at the end are written by: node scripts/board/art-seed.mjs (from web/src/board/sets.js). After drawing more, run that into a new migration.
-- Remove with: delete from vestaboard.feeds where id='art'; drop function public.board_art(jsonb), private.board_art(jsonb), vestaboard.art_play(int), vestaboard.art_tail(text,text); drop table vestaboard.art;
--   and put feed_tick(), sun_tick(), story_say() and story_step() back from 20270120 and 20270121.
create table if not exists vestaboard.art(shelf text not null, title text not null, frames jsonb not null, sort int not null, is_on boolean not null default true,
  round int not null default 0, shown_at timestamptz, primary key(shelf, title));
alter table vestaboard.art enable row level security;
revoke all on vestaboard.art from public, anon, authenticated;
alter table vestaboard.story add column if not exists source text not null default 'remote';

-- The later boards of an automatic story, and any answer, belong to the turn they are part of.
create or replace function vestaboard.art_tail(p_source text, p_label text) returns boolean language sql immutable set search_path='' as $$
  select coalesce(p_source in ('feed','art') and p_label ~ '( \(answer\)| [2-8] of [2-8])$', false) $$;

-- Puts up board n and remembers which message it was. For a story started by hand, everything else waits; an automatic one gives way to anything that is due.
create or replace function vestaboard.story_say(p_title text, p_n int) returns void language plpgsql set search_path='' as $$
declare s vestaboard.story;
begin
  select * into s from vestaboard.story;
  if s.source = 'remote' then update vestaboard.config set hold_until = greatest(hold_until, now() + interval '4 minutes') where one; end if;
  perform vestaboard.push(coalesce(s.frames->(p_n - 1)->>'label', p_title || ' ' || p_n || ' of ' || jsonb_array_length(s.frames)), s.source, s.frames->(p_n - 1)->>'f', upper(left(p_title, 15)));
  update vestaboard.story set step = p_n, box = (select max(id) from vestaboard.outbox), swept = false where one;
end $$;

-- Runs every ten seconds while a story plays, and takes itself off the list when it is over. A board can ask for a longer wait before it.
create or replace function vestaboard.story_step() returns void language plpgsql set search_path='' as $$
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
    perform net.http_post(url:=c.url, body:='{"transition":{"transition":"wave","transitionSpeed":"gentle"}}'::jsonb,
      headers:=jsonb_build_object('Content-Type','application/json','x-board-key',c.key), timeout_milliseconds:=60000);
    return;
  end if;
  if now() >= due then perform vestaboard.story_say(s.title, s.step + 1); end if;
end $$;

-- Takes the next picture and puts it up; false when there is nothing to show. feed_tick() has already checked every rule about when.
-- Each one is shown once before any comes back, in a mixed order, and never a story straight after a story.
create or replace function vestaboard.art_play(p_every int) returns boolean language plpgsql set search_path='' as $$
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
end $$;

-- Changes to the live functions, each made once and only if the text is the one this was written for.
create or replace function pg_temp.swap(p_fn text, p_old text, p_new text) returns void language plpgsql as $$
declare s text := replace(pg_get_functiondef(p_fn::regprocedure), chr(13), '');
begin
  if strpos(s, p_new) > 0 then return; end if;
  if (length(s) - length(replace(s, p_old, ''))) / length(p_old) <> 1 then raise exception '% is not the version this was written for.', p_fn; end if;
  execute replace(s, p_old, p_new);
end $$;
select pg_temp.swap('vestaboard.feed_tick()', 'last.source in (''feed'',''sun'')', 'last.source in (''feed'',''sun'',''art'')');
select pg_temp.swap('vestaboard.feed_tick()', 'and label is distinct from ''Trivia (answer)'' and created_at', 'and not vestaboard.art_tail(source, label) and created_at');
select pg_temp.swap('vestaboard.feed_tick()', 'where is_on order by last_at nulls first, sort loop',
  'where is_on order by id=''art'' and coalesce(last_at < (select max(o.last_at) from vestaboard.feeds o where o.id not in (''art'',''chime'')), false) desc, last_at nulls first, sort loop
    if s.id=''art'' then
      continue when not vestaboard.art_play(c.every);
      update vestaboard.feeds set last_at=now() where id=''art'';
      return;
    end if;');
select pg_temp.swap('vestaboard.sun_tick(timestamptz)', 'where source is distinct from ''rotate'' and created_at', 'where source is distinct from ''rotate'' and not vestaboard.art_tail(source, label) and created_at');
select pg_temp.swap('private.board_story(jsonb)', 'step = 0, swept = false where one;', 'step = 0, swept = false, source = ''remote'' where one;');

-- The app's way in, for the app admin only: what is in the mix, and a switch for each one.
create or replace function private.board_art(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if not exists (select 1 from private.app_admins where user_id = (select auth.uid())) then raise exception 'not allowed' using errcode='42501'; end if;
  if p ? 'on' then update vestaboard.art set is_on = (p->>'on')::boolean where shelf = p->>'shelf' and (title = p->>'title' or not p ? 'title'); end if;
  return (select jsonb_agg(jsonb_build_object('shelf', shelf, 'title', title, 'on', is_on) order by sort) from vestaboard.art);
end $$;
create or replace function public.board_art(p jsonb default '{}') returns jsonb language sql set search_path='' as $$ select private.board_art(p); $$;
revoke all on function vestaboard.art_tail(text,text), vestaboard.art_play(int), vestaboard.story_say(text,int), vestaboard.story_step() from public, anon, authenticated;
revoke all on function private.board_art(jsonb), public.board_art(jsonb) from public, anon;
grant execute on function private.board_art(jsonb), public.board_art(jsonb) to authenticated;

insert into vestaboard.feeds(id, name, note, sort, is_on, urls) values ('art', 'Pictures', 'Art, stories, arcade and puzzles', 0, true, '{}') on conflict do nothing;
insert into vestaboard.art(shelf, title, frames, sort) values
('Tile art', 'Umbrella', '[{"f":"/  /  / rrrrr  /  /  /|  /  /rrrrrrrrr  /  / | /  /rrrrrrrrrrr/  /  |/  /    w I       /  /|  /     b J w    /  / | /  /   b   y   /  /  "}]', 1),
('Tile art', 'Bookshelf', '[{"f":"rr  w  P  bb       gT |rrbMwggO rbbHw  g  gAr|rrbAwggEyrbbOw ggg gLr|rrbPwggMyrbbMw  g  gEr|rrbSwggSyrbbEw www gSr|oooooooooooooooooooooo"}]', 2),
('Tile art', 'Piano', '[{"f":"ww  w  wwww  w  w  www|ww  w  wwww  w  w  www|ww  w  wwww  w  w  www|ww  w  wwww  w  w  www|rrrwwwrrrwwwrrrwwwwwww|rrrwwwrrrwwwrrrwwwwwww"}]', 3),
('Tile art', 'Double helix', '[{"f":"  rr   bb    rr   bb  | r Cr bA b  rG r b Ab |rT   r   Cbr   ArC   b|bA   b   Grb   TbG   r| b Gb rT r  bC b r Tr |  bb   rr    bb   rr  "}]', 4),
('Tile art', 'Great Wave', '[{"f":"    wwwwww            |  wwbbbbwww           | wbbbbb  w w    ww    |wbbbbb    w    wbbw   |bbbbbbb   yyy bbbbbb w|bbbbbbbwwbbbbbbbbbbwwb"}]', 5),
('Tile art', 'Big Dipper', '[{"f":"    ..w.              | w..    .w.      ...w |           ..w...   . |              .     . |              w.....w |                      "}]', 6),
('Tile art', 'Whale', '[{"f":"   w w          bb bb |    w            bbb  |  bbbbbbbbb       bb  | bbbbbbbbbbbbb   bbb  | bkbbbbbbbbbbbbbbbbb  |  wwwwwwwwbbbbbbbb    "}]', 7),
('Tile art', 'Composition', '[{"f":"rrrrrrrkwwwwwwkwwwwwww|rrrrrrrkwwwwwwkwwwwwww|rrrrrrrkwwwwwwkkkkkkkk|kkkkkkkkkkkkkkkwwwwwww|bbbkwwwwwwwwwwkyyyyyyy|bbbkwwwwwwwwwwkyyyyyyy"}]', 8),
('Story', 'Safety in numbers', '[{"f":"                      |  r  rrrr             |  rrrrrkrr       y yy |  rrrrrr         yyyky|  r  rrrr        y yy |                      "},{"f":"             y yy yyy | r  rrrr  y yy  y yy  | rrrrrkrr  yy y yy yyy| rrrrrr   yyy yy  y yy| r  rrrr   y yy yyy   |            yy  y yy  "},{"f":"         yyyyyyy    yy|rr  r  yyyyyyyyyy  yyy|rrrrr yyykyyyyyyyyyyy |rrrrr    yyyyyyyyyyyy |rr  r  yyyyyyyyyy  yyy|         yyyyyyy    yy"}]', 9),
('Story', 'Snowball', '[{"f":"                      |  w                   |gggg                  |gggggggg              |gggggggggggg          |gggggggggggggggggggggg"},{"f":"                      |        ww            |gggg   wwww           |ggggggggww            |gggggggggggg          |gggggggggggggggggggggg"},{"f":"                www   |               wkwkw  |gggg            wow   |gggggggg      owwwwwo |gggggggggggg   wwwww  |gggggggggggggggggggggg"}]', 10),
('Story', 'Blue meets yellow', '[{"f":"                      |                      | bbbb            yyyy |bkbbkb          ykyyky|bbbbbb          yyyyyy|bb  bb          yy  yy"},{"f":"                      |                      |      bbbb  yyyy      |     bkbbkbykyyky     |     bbbbbbyyyyyy     |     bb  bbyy  yy     "},{"f":"                      |                      |  bbbb          yyyy  | bkbbkb  gggg  ykyyky | bbbbbb gkggkg yyyyyy | bb  bb gg  gg yy  yy "}]', 11),
('Story', 'Magic trick', '[{"f":"                      |                    y |    vvvvvvvvvvv    w  |      rrrrrrr     w   |      vvvvvvv         |      vvvvvvv         "},{"f":"       ww ww          |       ww ww        y |    vvvvvvvvvvv    w  |      rrrrrrr     w   |      vvvvvvv         |      vvvvvvv         "},{"f":"    www  vvv  www     |    www  vvv  www     |    www vvvvv www     |    wwwkwwwwwkwww     |    wwwwwwowwwwww     |      wwwkwkwww       "}]', 12),
('Story', 'Midnight snack', '[{"f":"    yyyy    .         |   yyyyyy         .   |  yyyyyyyy    . w   w |  yyyyyyyy      wwwww |   yyyyyy       wkwkw |    yyyy        wwwww "},{"f":"    yy      .         |   yyyy       w   . w |  yyyy        ww   ww |  yyyyy       wwwwwww |   yyyy       wkwwwkw |    yyy        wwwww  "},{"f":"    yy   . w       w  |   yy      www   www  |  yy       wwwwwwwww  |  yy     . wwkwwwkww  |   yy      wwwwwwwww  |    yy      wwwwwww   "}]', 13),
('Story', 'Not a hill', '[{"f":"          r           |         rrr          |         www          |  ggg    ggg    ggg   | ggggg  ggggg  ggggg  |bbbbbbbbbbbbbbbbbbbbbb"},{"f":"          r           |         rrr          |         www    ggg   |  ggg    ggg    gkgg  | ggggg  ggggg  ggggg  |bbbbbbbbbbbbbbbbbbbbbb"},{"f":"          r    ggggg  |         rrr   ggkggg |         www   gggrr  |  ggg    ggg   ggg    | ggggg  ggggg  ggg    |bbbbbbbbbbbbbbbbbbbbbb"}]', 14),
('Story', 'The big one', '[{"f":"    w  /              |  ooooo I             |bbbbbbbbbbbbbbbbbbbbbb|        I   yy y      |        J  ykyyy      |            yy y      "},{"f":"    w  /              |  ooooo I             |bbbbbbbbbbbbbbbbbbbbbb|        I   rrrrrr  rr|        J  rrkrrrrrrr |              rrrrr rr"},{"f":"           r   rrrr   |           rr rrrrrr  |           rrrrrrrkrr |  w        rr rrrrr   |ooooo----- r   rrrr   |bbbbbbbbbbbbbbbbbbbbbb"}]', 15),
('Story', 'Room for two', '[{"f":"/  rrr   /  /  /  /  /| rrrrrrr/  /  /  /  / |          /  /  /  /  |/   w    /  /  / w/  /|    b   /  /  /  y  / |    b     /  /  /y /  "},{"f":"/  /  /  rrr   /  /  /|  /  / rrrrrrr/  /  / | /  /           /  /  |/  /  /   w    / w/  /|  /  /    b   /  y  / | /  /     b     /y /  "},{"f":"/  /  /  /    rrr    /|  /  /  /  /rrrrrrr / | /  /  /  /        /  |/  /  /  /    w w    /|  /  /  /  /  b y   / | /  /  /  /   b y  /  "}]', 16),
('Story', 'Lights out', '[{"f":"          gg          |       oooooooo       |      oooooooooo      |     oooooooooooo     |      oooooooooo      |       oooooooo       "},{"f":"          gg          |       okooooko       |      okkkookkko      |     oooookkooooo     |      okkokkokko      |       okkkkkko       "},{"f":"                      |        y    y        |       yyy  yyy       |          yy          |       yy yy yy       |        yyyyyy        "}]', 17),
('Story', 'Planted', '[{"f":"                      |                      |                      |     w                |     b   g            |oooooooooooooooooooooo"},{"f":"                      |          ggg         |     w   ggggg        |     b     o          |     b     o          |oooooooooooooooooooooo"},{"f":"          ggggggg     |         ggggrgggg    |   w    ggrggggggrg   |   b  w     ooo       |   b  r     ooo     g |oooooooooooooooooooooo"}]', 18),
('Story', 'The cloud that gave', '[{"f":"       wwwwwww        |     wwwwwwwwwwww     |    wwwwwwwwwwwwww    |                      |           g          |oooooooooooooooooooooo"},{"f":"         wwwww        |       wwwwwwwww      |       / / / /        |        /  g  /       |       / / g  / /     |oooooooooooooooooooooo"},{"f":"          rrr         |         rryrr        |          rrr         |           g          |         ggggg        |oooooooooooooooooooooo"}]', 19),
('Story', 'The hat', '[{"f":"          rrr         |         rrrrr        |         wkwkw        |         wwoww        |        wwwwwww       |       wwwwwwwww      "},{"f":"                  yyy |                 yyyyy|          rrr     yyy |         rrrrr        |         wkwkw        |       bbwwowwbb      "},{"f":"          rrr     yyy |         rrrrr   yyyyy|         vvyvv    yyy |           g          |         g g          |gggggggggggggggggggggg"}]', 20),
('Story', 'Slow and steady', '[{"f":" w w                 w| w w                 k| www                 w|  ggg                k| gggggo              w|  o o                k"},{"f":"              w w    w|              w w    k|              www    w|      ggg            k|     gggggo          w|      o o            k"},{"f":"                Z    w|            wwwZ Z   k|          wwwww      w|                 ggg k|                gggggw|                 o o k"}]', 21),
('Story', 'A boost', '[{"f":"           gggrggggrgg|           rggggggggrg|            ggrgggrgg |                oo    |   w            oo    |   b            oo    "},{"f":"           gggrggggrgg|           rggggggggrg|            ggrgggrgg |                oo    |    w   w       oo    |    y   b       oo    "},{"f":"           gggrggggrgg|           rggggggggrg|           wggrgggrgg |           b    oo    |           w    oo    |           y    oo    "}]', 22),
('Story', 'Dominoes', '[{"f":"                      | w  w  w  w  w   r    | w  w  w  w  w   r    | w  w  w  w  w   r    | w  w  w  w  w   r    | w  w  w  w  w   r    "},{"f":"                      |                wr    |               w r    |              w  r    |             w   r    | wwwwwwwwwwww    r    ","sweep":true}]', 23),
('Story', 'Pass it on', '[{"f":"                      |  y                   |  yy                  |  ww  ww  ww  ww  ww  |  ww  ww  ww  ww  ww  |  ww  ww  ww  ww  ww  "},{"f":"                      |  y   y   y           |  yy  yy  yy          |  ww  ww  ww  ww  ww  |  ww  ww  ww  ww  ww  |  ww  ww  ww  ww  ww  "},{"f":"yyyyyyyyyyyyyyyyyyyyyy|yyoyyyoyyyoyyyoyyyoyyy|yyooyyooyyooyyooyyooyy|yywwyywwyywwyywwyywwyy|yywwyywwyywwyywwyywwyy|yywwyywwyywwyywwyywwyy"}]', 24),
('Story', 'Wings', '[{"f":"                      |               ggggggg|                ggggg |    gg gg gk          |   gggggggg           |oooooooooooooooooooooo"},{"f":"oooooooooooooooooooooo|          gg          |          gg          |          gg          |          gg          |                      "},{"f":"   ooo  k  k  ooo     |   oyyoo kk ooyyo     |   oyyoookkoooyyo     |    oooookkooooo      |     oyookkooyo       |      oo kk oo        "}]', 25),
('Story', 'Not her egg', '[{"f":"                      |   r          ww      |   wwo       wwww     |   www      wwwwww    |  wwww      wwwwww    |   o o       wwww     "},{"f":"                      |   r          ww      |   wwo       wwkw     |   www      wwkkww    |  wwww      wkwwkw    |   o o       wwww     "},{"f":"             ggggg    |   r         ggkgg    |   wwo       gg       |   www      wggw w    |  wwww      wwwwww    |   o o       wwww     "}]', 26),
('Story', 'Looking back', '[{"f":"bbb                ww |bbggb              ww |bggggb  r             |bbggbb ywww           |bbbgb   r             |bbb                   "},{"f":"bg     .           www|ggb               wwww|bg        r       wwww|        yywwww     www|          r           |    .         .       "},{"f":"  bg    .             |  gb           w   .  |     .  rr     w      |        w     rwr     |  wwwwwwwwwwwwwwwwww  |wwwwwwwwwwwwwwwwwwwwww"}]', 27),
('Story', 'Meet in the middle', '[{"f":"                      |  w                w  |  r                y  |gggggg          gggggg|gggggg          gggggg|ggggggbbbbbbbbbbgggggg"},{"f":"                      |     w          w     |     r          y     |ggggggooo    ooogggggg|gggggg          gggggg|ggggggbbbbbbbbbbgggggg"},{"f":"                      |          ww          |          ry          |ggggggoooooooooogggggg|gggggg          gggggg|ggggggbbbbbbbbbbgggggg"}]', 28),
('Arcade', 'Invasion', '[{"f":"  g g    g g    g g   | ggggg  ggggg  ggggg  | gkgkg  gkgkg  gkgkg  | g g g  g g g  g g g  |      w               |     www              "},{"f":"  g g   r y r   g g   | ggggg   yry   ggggg  | gkgkg  yr ry  gkgkg  | g g g  r y r  g g g  |          w           |         www          "},{"f":"       v      v       |      vvvvvvvvvv      |     vvkkvvvvkkvv     |    v  vv    vv  v    |           w          |          www         "}]', 29),
('Arcade', 'Big air', '[{"f":"    ww                |   rrr            oo  |   rrbbb        oooo  |  bbbbb       oooooo  | ww    ww   oooooooo  |oooooooooooooooooooooo"},{"f":"               ww ww  |     ooo      rrr ww  |   ooooo     rrrbbb   | ooooooo   wwbbbb     |oooooooo   ww         |oooooooo              "},{"f":"         ww      wkwk |        rrr      kwkw |  - -   rrbbb    w    |       bbbbb     w    | - -  ww    ww   w    |oooooooooooooooooooooo"}]', 30),
('Arcade', 'One more coin', '[{"f":"                      |        o?o           |  rrrr         gggggg |   ww           gggg  |  bbbb          gggg  |oooooooooooooooooooooo"},{"f":"         yyy          |         yyy          |       oo?oo          |        rrrr          |         ww           |        bbbb          "},{"f":"        wgggg  o o o  |        wggg   ooooo  |        wrrrr  ooooo  |        w ww   ookoo  |        wbbbb  ookoo  |oooooooooooooooooooooo"}]', 31),
('Arcade', 'Tables turned', '[{"f":" rrr   ooo   yyy      |rwrwr owowo yykyy     |rrrrr ooooo yyy   . w |rrrrr ooooo yyyyy     |r r r o o o  yyy      |                      "},{"f":" bbb   bbb      yyy   |bwbwb bwbwb    yykyy  |bbbbb bbbbb    yyy    |bbbbb bbbbb    yyyyy  |b b b b b b     yyy   |                      "},{"f":" bbb     yyy          |bwbwb   yykyy         |bbbbb     yyy  . . . .|bbbbb   yyyyy         |b b b    yyy          |                      "}]', 32),
('Arcade', 'The long one', '[{"f":"             w        |             w        |             w        |oobbbbggggvvv rrrrooyy|oyyrrbgggvvvb oorrbbyy|yyrrbbvvooobb ooggggrr"},{"f":"                      |                      |                      |oobbbbggggvvvwrrrrooyy|oyyrrbgggvvvbwoorrbbyy|yyrrbbvvooobbwooggggrr"},{"f":"                      |                      |       3 LINES        |                      |                      |oo      gg         yy "}]', 33),
('Arcade', 'Missed it', '[{"f":"       2  I  2        |w         I           |w    w    I          w|w         I          w|          I          w|          I           "},{"f":"       2  I  2       w|          I          w|w         I          w|w         I           |w         I      w    |          I           "},{"f":"       3  I  2       w|          I          w|w         I  MISS    w|w         I           |w         I           |          I           "}]', 34),
('Arcade', 'Why did the frog', '[{"f":" rrr     yyy     rrr  |rrrrrr  yyyyyy  rrrrrr| w  w    w  w    w  w |                      |          w w         |         ggggg        "},{"f":"                      |  yyy           rrr   | yyyyyy   w w  rrrrrr |  w  w   ggggg  w  w  |                      |                      "},{"f":"bbbbbbbbbbwbwbbbbbbbbb|bbbbbbbbbgggggbbbbbbbb|                      | rrr     yyy     rrr  |rrrrrr  yyyyyy  rrrrrr| w  w    w  w    w  w "}]', 35),
('Arcade', 'Barrel jump', '[{"f":" ooooo                |ookokoo  yy           |oowwwoo  yy     rr    |rrrrrrrrrrrrHH  ww    |            HH  bb    |rrrrrrrrrrrrrrrrrrrrrr"},{"f":" ooooo                |ookokoo        rr     |oowwwoo        ww     |rrrrrrrrrrrrHH bb     |            HH yy     |rrrrrrrrrrrrrrrrrrrrrr"},{"f":"  rr ♥ yy             |  ww   ww             |  bb   vv             |rrrrrrrrrrrrHH        |            HH        |rrrrrrrrrrrrrrrrrrrrrr"}]', 36),
('Arcade', 'Still hungry', '[{"f":"                      |                      |   ggggw      r       |                      |                      |                      "},{"f":"                      |   ggggggggggg        |   g         g        |   g         g        |   g         w    r   |                      "},{"f":"g ggg ggg ggg ggg ggg |g g g g g g g g g g w |g g g g g g g g g g   |g g g g g g g g g g   |g g g g g g g g g g   |ggg ggg ggg ggg ggg  r"}]', 37),
('Puzzle', 'Family night', '[{"f":"WHOMERRTDZSJLNDDMNBTFG|KSLFBCVWHEYJVXIJGTRSFR|TNJABLZMMBJHRQNZFCGTJV|LOBQUNMARDDDJZNKBQPOPQ|VWGZWGGZGRHGMKEQKJHRYJ|MUSICRHWPIZZAQRDTCFYFC"},{"f":" HOME     S   D       | SL      E    I    S  | N A    M     N    T  | O  U  A      N    O  | W   GG       E    R  |MUSIC H PIZZA R    Y  "}]', 38),
('Puzzle', 'Breakfast', '[{"f":"BSVWTKJKTJHHMLDHNHKCKH|CWKSJSUSVPANCAKEMMMWKC|RCAHHMIBMPCEREALRSNIWC|XOZWLYCVLXBWJYEGGSCYLP|TMFCYWEXYBACONWAFFLEBK| FIND 8 AT BREAKFAST  "},{"f":"    T J               |   S  U  PANCAKE  M   |  A   I   CEREAL   I  | O    C       EGGS  L |T     E  BACONWAFFLE K| FIND 8 AT BREAKFAST  "}]', 39),
('Puzzle', 'Animals', '[{"f":"GKCFCTROUTLLEXWNZBWRDF|OTTERYRFOXMNRAMOOSENRG|MVHMJYKHBEAVERGWMTKARC|THHPPLGNGVHHYSVLTMENPS|YJNBEBHFFXMNDDWGEBYLLS|yyy FIND 8 ANIMALS yyy"},{"f":"     TROUT  E         |OTTER  FOX   AMOOSE R |      K BEAVERG    A  |     L         L  E   |    E           EB    |yyy FIND 8 ANIMALS yyy"}]', 40),
('Puzzle', 'Camping', '[{"f":"MBMTCPRJBEVYCOOLERKSCH|MGBPDSBCOFDVLPBKKMPTXI|YZPTENTNOGSNVCHLVFYAWK|SRHBSNAKTKJFIREVMKJRME|YMFPRCFMSHXVLANTERNSPZ|y FIND 8 CAMP THINGS y"},{"f":"        BE  COOLER S H|        O          T I|   TENTNO          A K|      A T  FIRE    R E|     C  S   LANTERNS  |y FIND 8 CAMP THINGS y"}]', 41),
('Puzzle', 'Movie night', '[{"f":"MZFKCCCPKTRDYZXZXKTRBS|STNMOAHCMTVPOPCORNHHVB|OTMZUNDKXCFXNNSCREENMN|DVTXCDVJYKBLANKETVXRLH|AHZFHYGWNBJYTICKETWGVD|y FIND 7 FOR A MOVIE y"},{"f":"    CC                |S   OA     POPCORN    |O   UN        SCREEN  |D   CD    BLANKET     |A   HY      TICKET    |y FIND 7 FOR A MOVIE y"}]', 42),
('Puzzle', 'Winter', '[{"f":"CVXHZKSCARFXSVCKBCMGYC|YVZZMITTENSTKGBPPOZZSM|JJICICLEHJOPZDSBWCXZLZ|DGVZMFHNCOFROSTNXOKKEH|NSKISDMJBFXHRRLPLAYHDX| FIND 8 WINTER WORDS  "},{"f":"      SCARF S    C    |    MITTENST     O  S |  ICICLE  O      C  L |         OFROST  O  E | SKIS   B        A  D | FIND 8 WINTER WORDS  "}]', 43),
('Puzzle', 'Idaho', '[{"f":"NFFGSERBKSHHPOTATOLZKL|JDTEDACOCANYONGYPSZSBH|FLHMDGNIJVFSAWTOOTHZYF|HHYWNLGSHVWTXLZRIVERMJ|FTDXPECEXCYCSSCKVJTHGT|y FIND 7 IDAHO WORDS y"},{"f":"   G E B    POTATO    |   E A OCANYON        |   M G I   SAWTOOTH   |     L S       RIVER  |     E E              |y FIND 7 IDAHO WORDS y"}]', 44),
('Puzzle', 'Space', '[{"f":"MORLKRLSATURNGRXPLANET|ACRFGALAXYMNMDTTFGLMDH|RBYBYGVPMRXKBOLHGBBTJM|SNHMIBKCOMETDROCKETPZW|TBMBFTXCDDHSFYJNRKRVMN|yy FIND 8 IN SPACE  yy"},{"f":"MO     SATURN   PLANET|A R GALAXY  M         |R  B         O        |S   I  COMET ROCKET   |     T         N      |yy FIND 8 IN SPACE  yy"}]', 45),
('Puzzle', 'Band', '[{"f":"WLNCRMSVDOPOZBANJOGJGY|LZGHJMCBLSNBVIOLINJLSH|DHCDUGXLFAXHFWJFYNFFWP|ZFYRMTECIVCFLUTEYPFCLF|GDDBCCDPGUITARFTHBFZJL|y FIND 7 INSTRUMENTS y"},{"f":"      S  O O BANJO    |     M  L N VIOLIN    |    U  L A            |   R  E I  FLUTE      |  D  C PGUITAR        |y FIND 7 INSTRUMENTS y"}]', 46),
('Puzzle', 'Sports', '[{"f":"GTENNISJFVKTCRBHOCKEYX|OCRBFSOCCERRZUSHBOXING|LVRXWSKIINGAKGLNTSFTGD|FFTBGHRSVRXCPBJZWVTGNG|SDVFRPCNBKNKYYLWPTSXND|yyy FIND 8 SPORTS  yyy"},{"f":"GTENNIS    T R HOCKEY |O    SOCCERR U  BOXING|L    SKIINGA G        |F          C B        |           K Y        |yyy FIND 8 SPORTS  yyy"}]', 47),
('Puzzle', 'Dessert', '[{"f":"CNDFVBSUNDAEYWJGZHVYVM|PNOZUYVGHVCOOKIEMKGXYM|IMNVPDCBKBNGBROWNIEZMC|EBUJRGGZLVDDFSMCAKEPSB|FSTTMSHESPWJKBLSORBETR|yy FIND 8 DESSERTS  yy"},{"f":"  DF  SUNDAE          |P O U     COOKIE      |I N  D      BROWNIE   |E U   G        CAKE   |  T    E       SORBET |yy FIND 8 DESSERTS  yy"}]', 48),
('Puzzle', 'Mini sudoku', '[{"f":" b2bw46      SUDOKU   | 43bwww               | ww165b    EVERY ROW  | 6wwb1b    COLUMN AND | b6b43w   COLOR BLOCK | 3bbwww   USES 1 TO 6 "},{"f":" 125346      SUDOKU   | 436125      ANSWER   | 241653               | 653214               | 562431               | 314562               "}]', 49)
on conflict (shelf, title) do update set frames = excluded.frames, sort = excluded.sort;
