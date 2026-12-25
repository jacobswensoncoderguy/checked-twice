-- Quiet hours the owner sets: any number of blocks a day, followed by everything that sends by itself.
-- They always hold the feeds, borders, pictures, calendar reminders and new-email notices. The lineup and scheduled messages
-- were given their own times, so they still go up unless quiet_all is on. Messages sent by hand always go up.
-- "force" sends through the mute and quiet hours set in Vestaboard's own app, so the ones here are the only ones that count.
-- Times are Boise time. Safe to run twice. Replaces the fixed 10 PM to 7 AM (cal.quiet_from and cal.quiet_to are no longer read).
alter table vestaboard.config add column if not exists quiet jsonb not null default '[{"from":"22:00","to":"07:00"}]',
  add column if not exists quiet_all boolean not null default false, add column if not exists force boolean not null default false;

-- When the quiet block at this moment ends, following blocks that touch or overlap. Null when it is not quiet.
create or replace function vestaboard.quiet_until(p_at timestamptz default now()) returns timestamptz language plpgsql stable set search_path='' as $$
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

create or replace function vestaboard.quiet_set(p jsonb) returns void language plpgsql set search_path='' as $$
begin
  if jsonb_typeof(p->'blocks') is distinct from 'array' or jsonb_array_length(p->'blocks') > 12
      or exists (select 1 from jsonb_array_elements(p->'blocks') b where coalesce(b->>'from','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(b->>'to','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') then
    raise exception 'Give every quiet time a start and an end.'; end if;
  if exists (select 1 from jsonb_array_elements(p->'blocks') b where b->>'from' = b->>'to') then raise exception 'A quiet time can''t start and end at the same minute.'; end if;
  update vestaboard.config set quiet = (select coalesce(jsonb_agg(jsonb_build_object('from', b->>'from', 'to', b->>'to') order by b->>'from'), '[]') from jsonb_array_elements(p->'blocks') b),
    quiet_all = coalesce((p->>'all')::boolean, false), force = coalesce((p->>'force')::boolean, false) where one;
  if vestaboard.quiet_until() >= now() + interval '23 hours 59 minutes' then raise exception 'That covers the whole day. Use Mute for that.'; end if;
end $$;

-- Each sender keeps its own code and asks quiet_until() instead of the clock. Every line changed here must be found, or nothing is.
do $do$
declare x record; s text; n int;
begin
  for x in select * from (values
    ('feed_tick()', 2, 'hr >= 22 or hr < 7', 'vestaboard.quiet_until() is not null'),
    -- no question goes up when its answer would fall in quiet hours
    ('feed_tick()', 1, '(s.id=''trivia'' and chiming and mi >= 55)', '(s.id=''trivia'' and (chiming and mi >= 55 or vestaboard.quiet_until(now() + interval ''4 minutes'') is not null))'),
    ('cal_tick()', 1, 't >= c.quiet_from or t < c.quiet_to', 'vestaboard.quiet_until() is not null'),
    ('tick()', 1, 'if c.later is not null and not', 'if c.later is not null and vestaboard.quiet_until() is null and not'),
    ('tick()', 1, 'if not c.running or', 'if not c.running or (c.quiet_all and vestaboard.quiet_until() is not null) or'),
    ('plan_tick(timestamptz)', 1, 'then ''The board was paused or busy.''', 'then ''The board was muted or busy.'' when c.quiet_all and vestaboard.quiet_until(p_now) is not null then ''It was quiet hours.'''),
    ('mail_add(text,text,text,timestamptz,text,boolean)', 1, 'where pause_until > now();', 'where pause_until > now() or vestaboard.quiet_until() is not null;'),
    ('api(text,text)', 1, 'elsif action=''pause'' and (j->>''forever'')::boolean then', 'elsif action=''quiet'' then perform vestaboard.quiet_set(j);
  elsif action=''pause'' and (j->>''lineup'')::boolean then
    -- a mute that ends a minute before the next lineup message
    perform vestaboard.mail_do(''mail_pause'',''{}'');
    update vestaboard.config set pause_until=l.t, hold_until=l.t from (select min(at) - interval ''1 minute'' t from vestaboard.schedule where status=''waiting'' and at > now()) l where one and l.t is not null;
    if not found then raise exception ''No lineup is waiting.''; end if;
  elsif action=''pause'' and (j->>''forever'')::boolean then'),
    ('api(text,text)', 1, 'The pause already ended.', 'The mute already ended.'),
    ('api(text,text)', 1, '''extend'',true,', '''extend'',true, ''quiet'',jsonb_build_object(''blocks'',c.quiet, ''all'',c.quiet_all, ''force'',c.force, ''until'',vestaboard.quiet_until()),')
  ) v(fn, times, was, becomes) loop
    s := pg_get_functiondef(('vestaboard.' || x.fn)::regprocedure);
    continue when position(x.becomes in replace(s, chr(13), '')) > 0;
    n := (length(s) - length(replace(s, x.was, ''))) / length(x.was);
    if n <> x.times then raise exception '% is not the version this was written for.', x.fn; end if;
    execute replace(s, x.was, x.becomes);
  end loop;
end $do$;
update vestaboard.feeds set note = 'On the hour, outside quiet hours' where id = 'chime';
revoke all on function vestaboard.quiet_until(timestamptz), vestaboard.quiet_set(jsonb) from public, anon, authenticated;
