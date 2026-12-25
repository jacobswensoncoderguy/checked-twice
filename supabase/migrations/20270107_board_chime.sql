-- An hourly chime in the Feeds list: the time in words on a field of one color, so nearly every tile turns over and can be heard.
-- Safe to run twice. Off to start, and running it again keeps the switch as it is.
insert into vestaboard.feeds(id,name,note,sort) values ('chime','Hourly chime','On the hour, 7 AM to 9 PM',5)
  on conflict (id) do update set name=excluded.name, note=excluded.note, sort=excluded.sort;

-- "IT'S" or "IT IS", whichever makes the line an even length, because only even lines sit dead center on 22 columns.
create or replace function vestaboard.chime_draw(p_hour int) returns text language plpgsql immutable set search_path='' as $$
declare t text := (array['TWELVE','ONE','TWO','THREE','FOUR','FIVE','SIX','SEVEN','EIGHT','NINE','TEN','ELEVEN'])[p_hour % 12 + 1] || ' O''CLOCK';
  d text := case when p_hour < 12 then 'IN THE MORNING' when p_hour < 18 then 'IN THE AFTERNOON' else 'IN THE EVENING' end;
  w int; e text; c text := repeat('y',22);
begin
  t := case when length(t) % 2 = 1 then 'IT''S ' else 'IT IS ' end || t;
  w := length(t) + 2; e := repeat('y', (22-w)/2);
  return concat_ws('|', c, c, e||' '||t||' '||e, e||repeat(' ',(w-length(d))/2)||d||repeat(' ',(w-length(d))/2)||e, c, c);
end $$;
-- The same for a Note, 3 rows of 15.
create or replace function vestaboard.chime_note(p_hour int) returns text language sql immutable set search_path='' as $$
  select concat_ws('|', repeat('y',15), (array['TWELVE','ONE','TWO','THREE','FOUR','FIVE','SIX','SEVEN','EIGHT','NINE','TEN','ELEVEN'])[p_hour % 12 + 1] || ' O''CLOCK', repeat('y',15)) $$;
revoke all on function vestaboard.chime_draw(int), vestaboard.chime_note(int) from public, anon, authenticated;

-- Same as in 20270105_board_where.sql, plus the chime.
create or replace function vestaboard.feed_tick() returns void language plpgsql set search_path='' as $$
declare c vestaboard.feed_cfg; g vestaboard.config; last vestaboard.outbox; s record; i vestaboard.feed_items; hr int := extract(hour from now() at time zone 'America/Boise');
  mi int := extract(minute from now()); chime timestamptz; chiming boolean;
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
  -- The chime comes at the top of the hour, not in turn. Nothing new starts just before it, and trivia only when its answer has time to be read.
  select is_on, last_at into chiming, chime from vestaboard.feeds where id='chime';
  if chiming and mi < 2 and coalesce(chime < date_trunc('hour', now()), true) then
    update vestaboard.feeds set last_at=now() where id='chime';
    perform vestaboard.push('Hourly chime','feed',vestaboard.chime_draw(hr),vestaboard.chime_note(hr));
    return;
  end if;
  if chiming and mi >= 57 or chime > now() - make_interval(mins => least(c.every,10), secs => -20) then return; end if;
  if (select max(last_at) from vestaboard.feeds where id<>'chime') > now() - make_interval(mins => c.every, secs => -20) then return; end if;
  for s in select * from vestaboard.feeds where is_on order by last_at nulls first, sort loop
    continue when s.id='chime' or (s.id='trivia' and chiming and mi >= 55);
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
      'next',case when s.id='chime' then (select jsonb_agg(jsonb_build_object('f',vestaboard.chime_draw(h)) order by (h - extract(hour from now() at time zone 'America/Boise')::int + 23) % 24) from generate_series(7,21) h) else (select jsonb_agg(jsonb_build_object('f',vestaboard.feed_draw(z.i),'a',case when (z.i).answer is not null then vestaboard.feed_draw(z.i,true) end) order by turn, mix)
        from (select x i, random() mix, row_number() over (partition by vestaboard.feed_voice(x) order by random()) turn from vestaboard.feed_items x
          where x.feed=s.id and (x.feed<>'news' or x.fresh_until > now()) and (x.feed<>'trivia' or x.shown_at is null) order by turn, mix limit 12) z) end) order by s.sort) from vestaboard.feeds s));
end $$;
