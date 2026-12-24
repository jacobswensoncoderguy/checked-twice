-- Jokes on the board: a setup, the punchline a minute later, a new joke every three minutes while config.jokes is on.
-- To remove: put back vestaboard.tick() and vestaboard.api() from 20261230_vestaboard.sql, then drop table vestaboard.jokes and the three config columns.
create table vestaboard.jokes(id int generated always as identity primary key, f text not null unique, n text not null, shown_at timestamptz);
revoke all on vestaboard.jokes from public, anon, authenticated;
alter table vestaboard.config add column jokes boolean not null default false, add column joke_id int, add column joke_at timestamptz;

create function vestaboard.joke_tick() returns void language plpgsql as $$
declare c vestaboard.config; j vestaboard.jokes; t timestamptz := date_trunc('minute', now());
begin
  select * into c from vestaboard.config;
  if not c.jokes then return; end if;
  -- Anything else on the board stays up for four minutes, and the day's lineup wins while it is running.
  if coalesce(c.hold_until > now(), false)
     or exists (select 1 from vestaboard.outbox where source is distinct from 'jokes' and status <> 'failed' and created_at > now() - interval '4 minutes')
     -- A new email notice stays for an hour, or until something newer replaces it.
     or exists (select 1 from (select * from vestaboard.outbox where status <> 'failed' order by id desc limit 1) o
                where o.source = 'mail' and o.label like '%: new email' and o.created_at > now() - interval '1 hour')
     or (c.running and exists (select 1 from vestaboard.schedule where at <= now() + interval '3 minutes')
                   and exists (select 1 from vestaboard.schedule where at >= now() - interval '3 minutes')) then
    update vestaboard.config set joke_id = null, joke_at = null;
    return;
  end if;
  if c.joke_id is not null and t >= c.joke_at + interval '1 minute' then
    select * into j from vestaboard.jokes where id = c.joke_id;
    update vestaboard.config set joke_id = null;
    if found then perform vestaboard.push('Joke', 'jokes', j.f, j.n); end if;
  elsif c.joke_at is null or t >= c.joke_at + interval '3 minutes' then
    select * into j from vestaboard.jokes order by shown_at nulls first, random() limit 1;
    if not found then return; end if;
    update vestaboard.jokes set shown_at = now() where id = j.id;
    update vestaboard.config set joke_id = j.id, joke_at = t;
    -- The setup alone: the punchline's lines are there but blank, so only they flip a minute later.
    perform vestaboard.push('Joke', 'jokes', split_part(j.f, '||', 1) || '||' || regexp_replace(split_part(j.f, '||', 2), '[^|]', ' ', 'g'),
      array_to_string((string_to_array(split_part(j.f, '||', 1), '|'))[1:3], '|'));
  end if;
end $$;
revoke all on function vestaboard.joke_tick() from public, anon, authenticated;
create or replace function vestaboard.api(action text, p text default 'e30=') returns jsonb language plpgsql as $$
declare j jsonb := convert_from(decode(p,'base64'),'UTF8')::jsonb; m vestaboard.messages;
begin
  if action='send' then
    select * into strict m from vestaboard.messages where id=j->>'id';
    perform vestaboard.push(m.title,'remote',m.f,m.n);
  elsif action='text' then
    perform vestaboard.push(left(j->>'label',60),'remote',left(j->>'f',200),left(j->>'n',80));
  elsif action='run' then update vestaboard.config set running=(j->>'on')::boolean;
  elsif action='jokes' then update vestaboard.config set jokes=(j->>'on')::boolean, joke_id=null, joke_at=null;
  elsif action='size' then update vestaboard.config set rows=(j->>'rows')::int, cols=case when (j->>'rows')::int=6 then 22 else 15 end;
  end if;
  if action in('send','text') then update vestaboard.config set hold_until=now()+interval '4 minutes'; end if;
  return jsonb_build_object(
    'running',(select running from vestaboard.config), 'jokes',(select jokes from vestaboard.config), 'rows',(select rows from vestaboard.config),
    'last',(select to_jsonb(o)-'n'-'f'||jsonb_build_object('f',o.f,'n',o.n) from vestaboard.outbox o order by id desc limit 1),
    'shown',(select jsonb_build_object('label',label,'f',f,'n',n,'at',sent_at) from vestaboard.outbox where status='sent' order by id desc limit 1),
    'day',(select jsonb_agg(jsonb_build_object('at',at,'id',msg,'s',status) order by at) from vestaboard.schedule));
end $$;
-- Its own job, so a joke can never hold up the lineup.
select cron.schedule('vestaboard-jokes','* * * * *','select vestaboard.joke_tick()');
