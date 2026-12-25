-- Rotation pictures may show while the lineup runs, in its longer gaps. Needs 20270110_board_rotation.sql. Safe to run twice.
-- A picture is up for two minutes and then the message comes back, so there has to be room for both before the next one is due.
create or replace function vestaboard.pic_room() returns boolean language plpgsql stable set search_path='' as $$
declare s record; o vestaboard.outbox;
begin
  if not (select running from vestaboard.config) then return true; end if;
  select x.at, m.kind into s from vestaboard.schedule x join vestaboard.messages m on m.id = x.msg where x.status = 'waiting' order by x.at limit 1;
  if s.at is null or s.at > now() + interval '60 minutes' then return true; end if;
  -- never between a question and its answer, and a message gets its time to be read first
  if s.kind = 'answer' or s.at < now() + interval '4 minutes' then return false; end if;
  select * into o from vestaboard.outbox where source is distinct from 'rotate' order by id desc limit 1;
  return coalesce(o.created_at < now() - interval '210 seconds', true);
end $$;
do $do$
declare x record; s text;
begin
  for x in select * from (values
    ('vestaboard.rot_tick()', 'and not ((select running from vestaboard.config) and exists (select 1 from vestaboard.schedule where status = ''waiting'' and at < now() + interval ''60 minutes''))', 'and vestaboard.pic_room()'),
    ('private.board_rotate(jsonb)', '''lineup'', (select running from vestaboard.config) and exists (select 1 from vestaboard.schedule where status = ''waiting'' and at < now() + interval ''60 minutes'')', '''lineup'', not vestaboard.pic_room()')
  ) v(fn, was, becomes) loop
    s := pg_get_functiondef(x.fn::regprocedure);
    continue when position(x.becomes in s) > 0;
    if (length(s) - length(replace(s, x.was, ''))) / length(x.was) <> 1 then raise exception '% is not the version this was written for.', x.fn; end if;
    execute replace(s, x.was, x.becomes);
  end loop;
end $do$;
revoke all on function vestaboard.pic_room() from public, anon, authenticated;
