-- A change never puts the same words back up. While the lineup or a feed runs, every new message arrives with the next border,
-- a picture stays until the next message, and the fastest pace that is switched on sets the pace for all of them.
-- With neither running there is nothing new to show, so borders still change around the message that is up.
-- Needs 20270112_board_pictures_in_lineup.sql. Safe to run twice.
create or replace function vestaboard.rot_lineup() returns boolean language sql stable set search_path='' as $$
  select (select running from vestaboard.config) and exists (select 1 from vestaboard.schedule where status = 'waiting' and at < now() + interval '60 minutes') $$;
create or replace function vestaboard.rot_new() returns boolean language sql stable set search_path='' as $$
  select vestaboard.rot_lineup() or exists (select 1 from vestaboard.feeds where is_on and id <> 'chime') $$;
-- minutes between changes; null while the rotation is off
create or replace function vestaboard.rot_pace() returns int language sql stable set search_path='' as $$
  select least(case when cardinality(borders) > 0 then border_every end, case when jsonb_array_length(pics) > 0 then pic_every end)
  from vestaboard.rotation where is_on and coalesce(until > now(), true) and (select rows from vestaboard.config) = 6 $$;
create or replace function vestaboard.rot_pic_due() returns boolean language sql stable set search_path='' as $$
  select jsonb_array_length(pics) > 0 and vestaboard.rot_pace() is not null and coalesce(pic_at <= now() - make_interval(mins => pic_every, secs => -20), true) from vestaboard.rotation $$;
-- feeds step aside for a picture whose turn it is, and give it its full time
create or replace function vestaboard.rot_turn(p_pace int) returns boolean language sql stable set search_path='' as $$
  select vestaboard.rot_pace() is not null and (vestaboard.rot_pic_due()
    or coalesce((select source = 'rotate' and created_at > now() - make_interval(mins => p_pace, secs => -20) from vestaboard.outbox order by id desc limit 1), false)) $$;

create or replace function vestaboard.pic_room() returns boolean language plpgsql stable set search_path='' as $$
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

create or replace function vestaboard.rot_fresh() returns void language plpgsql set search_path='' as $$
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

-- every new message takes the next border that has room for it
create or replace function vestaboard.rot_wear(p_f text) returns text language plpgsql set search_path='' as $$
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

do $do$
declare x record; s text;
begin
  for x in select * from (values
    ('vestaboard.rot_tick()', 'select f into shown from vestaboard.outbox where status = ''sent'' order by id desc limit 1;',
      'select f into shown from vestaboard.outbox where status = ''sent'' order by id desc limit 1; if vestaboard.rot_new() and not (r.is_on and not coalesce(is_over, false) and r.cur = 0 and (select q.n from vestaboard.rot_pick(w, r.borders, 1) q) > 0) then perform vestaboard.rot_fresh(); return; end if;'),
    ('vestaboard.feed_tick()', 'if (select max(last_at) from vestaboard.feeds where id<>''chime'') > now() - make_interval(mins => c.every, secs => -20) then return; end if;',
      'c.every := least(c.every, vestaboard.rot_pace()); if (select max(last_at) from vestaboard.feeds where id<>''chime'') > now() - make_interval(mins => c.every, secs => -20) or vestaboard.rot_turn(c.every) then return; end if;'),
    ('private.board_rotate(jsonb)', '''lineup'', not vestaboard.pic_room(),',
      '''lineup'', not vestaboard.pic_room(), ''fresh'', vestaboard.rot_new(), ''after'', case when n > 0 then r.borders[r.cur % n + 1] end,')
  ) v(fn, was, becomes) loop
    s := pg_get_functiondef(x.fn::regprocedure);
    continue when position(x.becomes in s) > 0;
    if (length(s) - length(replace(s, x.was, ''))) / length(x.was) <> 1 then raise exception '% is not the version this was written for.', x.fn; end if;
    execute replace(s, x.was, x.becomes);
  end loop;
end $do$;
revoke all on function vestaboard.rot_lineup(), vestaboard.rot_new(), vestaboard.rot_pace(), vestaboard.rot_pic_due(), vestaboard.rot_turn(int), vestaboard.rot_fresh(), vestaboard.pic_room(), vestaboard.rot_wear(text) from public, anon, authenticated;
