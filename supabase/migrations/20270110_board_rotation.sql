-- Rotation: borders that change around whatever message is up, and pictures that take a turn now and then.
-- It runs in the database, so the owner's phone can be closed. The app draws the borders and sends them here; this file holds none.
-- It never touches the lineup, the feeds or the pause. push() puts the current border on automatic messages, and if anything
-- goes wrong there the message goes out exactly as it was. Safe to run twice.
-- Needs 20270109_board_quiet.sql. Remove with: select cron.unschedule('vestaboard-rotation'); drop function public.board_rotate(jsonb), private.board_rotate(jsonb);
--   put push() back from 20270106 and feed_tick() from 20270107 with the changes in 20270109; drop the rot_ functions; drop table vestaboard.rotation, vestaboard.designs;
create table if not exists vestaboard.designs(code text primary key, title text not null,
  art text not null,            -- six rows of 22, "." where words may go
  pat text not null,            -- the same as a LIKE pattern, to recognize a board that wears it
  rooms jsonb not null);        -- open rectangles [top, bottom, left, right] from 0, biggest first
create table if not exists vestaboard.rotation(one boolean primary key default true check(one), is_on boolean not null default false, until timestamptz,
  borders text[] not null default '{}', pics jsonb not null default '[]', border_every int not null default 10, pic_every int not null default 30, hours int,
  cur int not null default 0, border_at timestamptz,              -- which border is up, and when it last changed
  pic int not null default 0, pic_at timestamptz, pic_until timestamptz, pic_box bigint,
  base_box bigint, base_f text, base_label text,                   -- a message another app put up, kept so its words can be used again
  arts text);                                                      -- the version of the drawings the app last sent
insert into vestaboard.rotation(one) values(true) on conflict do nothing;
alter table vestaboard.designs enable row level security;
alter table vestaboard.rotation enable row level security;
revoke all on vestaboard.designs, vestaboard.rotation from public, anon, authenticated;

-- Board text as six rows of 22, centered the way the sender does it.
create or replace function vestaboard.rot_grid(t text) returns text[] language sql immutable set search_path='' as $$
  with l as (select (string_to_array(coalesce(t,''),'|'))[1:6] a), n as (select a, cardinality(a) c, (6 - cardinality(a)) / 2 up from l)
  select array(select rpad(repeat(' ', (22 - length(s)) / 2) || s, 22) from (select left(coalesce(a[i - up], ''), 22) s, i from n, generate_series(1, 6) i) x order by i) from n $$;

-- The words on a board, with any border taken off. Null when it is a picture, or its colors mean something.
create or replace function vestaboard.rot_words(t text) returns text[] language plpgsql stable set search_path='' as $$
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
end $$;

-- Paragraphs in even lines of at most p_cols. Null when a word is wider than that, or it takes more than p_max lines.
create or replace function vestaboard.rot_lay(p text[], p_cols int, p_max int) returns text[] language plpgsql immutable set search_path='' as $$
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

-- Words inside one design, as board text. Null when they do not fit.
create or replace function vestaboard.rot_dress(p_words text[], p_code text) returns text language plpgsql stable set search_path='' as $$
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

-- The first picked border that fits the words, starting at p_from. n is 0 when none does.
create or replace function vestaboard.rot_pick(p_words text[], p_borders text[], p_from int, out n int, out f text) language plpgsql stable set search_path='' as $$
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

-- Why the rotation is waiting, in words for the app. Null when it may act.
create or replace function vestaboard.rot_wait(p_quiet timestamptz default vestaboard.quiet_until()) returns text language plpgsql stable set search_path='' as $$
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

-- What is up now, not counting the rotation's own changes.
create or replace function vestaboard.rot_base(out box bigint, out label text, out f text) language plpgsql stable set search_path='' as $$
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

create or replace function vestaboard.rot_tick() returns void language plpgsql set search_path='' as $$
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
  select f into shown from vestaboard.outbox where status = 'sent' order by id desc limit 1;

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
      and not ((select running from vestaboard.config) and exists (select 1 from vestaboard.schedule where status = 'waiting' and at < now() + interval '60 minutes'))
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

-- The current border on an automatic message, so it does not go up bare and change again a minute later.
create or replace function vestaboard.rot_wear(p_f text) returns text language plpgsql set search_path='' as $$
declare r vestaboard.rotation; k record;
begin
  select * into r from vestaboard.rotation;
  if not r.is_on or r.until <= now() or r.cur = 0 or cardinality(r.borders) = 0 or (select rows from vestaboard.config) <> 6 then return p_f; end if;
  select * into k from vestaboard.rot_pick(vestaboard.rot_words(p_f), r.borders, r.cur);
  return coalesce(k.f, p_f);
exception when others then return p_f;
end $$;

create or replace function vestaboard.push(p_label text, p_source text, p_f text, p_n text) returns void language plpgsql as $$
declare i bigint; c vestaboard.config;
begin
  select * into c from vestaboard.config;
  -- every automatic sender already waits for hold_until; this stops one that starts in the same second as a pause
  if c.pause_until > now() and p_source not in ('remote','mail') then return; end if;
  if p_source in ('schedule','feed','plan') then p_f := vestaboard.rot_wear(p_f); end if;
  insert into vestaboard.outbox(label,source,f,n) values(p_label,p_source,p_f,p_n) returning id into i;
  perform net.http_post(url:=c.url, body:=jsonb_build_object('id',i),
    headers:=jsonb_build_object('Content-Type','application/json','x-board-key',c.key), timeout_milliseconds:=60000);
end $$;

-- The feeds time themselves from the last message. A border change is not a new message, so they look past it.
do $do$
declare s text := pg_get_functiondef('vestaboard.feed_tick()'::regprocedure); a text := 'from vestaboard.outbox order by id desc limit 1;';
begin
  if position('rotate' in s) > 0 then return; end if;
  if (length(s) - length(replace(s, a, ''))) / length(a) <> 1 then raise exception 'feed_tick is not the version this was written for.'; end if;
  execute replace(s, a, 'from vestaboard.outbox where source is distinct from ''rotate'' order by id desc limit 1;');
end $do$;

-- The app's way in, for the app admin only.
create or replace function private.board_rotate(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare r vestaboard.rotation; what text := p->>'do'; b record; k record; w text[]; n int; due timestamptz; pdue timestamptz;
begin
  if not exists (select 1 from private.app_admins where user_id = (select auth.uid())) then raise exception 'not allowed' using errcode='42501'; end if;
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
      'wait', vestaboard.rot_wait(), 'lineup', (select running from vestaboard.config) and exists (select 1 from vestaboard.schedule where status = 'waiting' and at < now() + interval '60 minutes'),
      'plain', w is null and b.f is not null, 'none', w is not null and n > 0 and k.n = 0,
      'now', case when r.cur > 0 then r.borders[r.cur] end, 'showing', case when r.pic_until is not null then r.pics->((r.pic - 1 + jsonb_array_length(r.pics)) % jsonb_array_length(r.pics))->>'title' end,
      'next', case when n > 0 and k.n > 0 then r.borders[k.n] end, 'next_at', greatest(due, now()),
      'pic', case when jsonb_array_length(r.pics) > 0 then r.pics->(r.pic % jsonb_array_length(r.pics))->>'title' end, 'pic_at', greatest(pdue, now())) end;
end $$;
create or replace function public.board_rotate(p jsonb default '{}') returns jsonb language sql set search_path='' as $$ select private.board_rotate(p); $$;
revoke all on all functions in schema vestaboard from public, anon, authenticated;
revoke all on function private.board_rotate(jsonb), public.board_rotate(jsonb) from public, anon;
grant execute on function private.board_rotate(jsonb), public.board_rotate(jsonb) to authenticated;
-- After the lineup (second 0), the feeds (5) and the scheduled messages (10), so it always gives way to them.
select cron.schedule('vestaboard-rotation','* * * * *','select pg_sleep(15); select vestaboard.rot_tick()');
