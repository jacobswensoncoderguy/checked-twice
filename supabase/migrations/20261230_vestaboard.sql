-- Vestaboard engine. Everything lives in its own schema; remove with:
--   select cron.unschedule('vestaboard-tick'); drop schema vestaboard cascade;
create schema vestaboard;
revoke all on schema vestaboard from public, anon, authenticated;
create table vestaboard.config(one boolean primary key default true check(one), running boolean not null default false,
  rows int, cols int, hold_until timestamptz, url text, key text not null default encode(extensions.gen_random_bytes(24),'hex'));
create table vestaboard.messages(id text primary key, title text not null, kind text not null, f text not null, n text not null, sort int);
create table vestaboard.schedule(at timestamptz primary key, msg text not null references vestaboard.messages, status text not null default 'waiting');
create table vestaboard.outbox(id bigint generated always as identity primary key, label text, source text, f text not null, n text not null,
  status text not null default 'pending', detail text, created_at timestamptz not null default now(), sent_at timestamptz);
insert into vestaboard.config(url) values('https://jqnjkipqkijndesrhnxe.supabase.co/functions/v1/vestaboard');

create function vestaboard.push(p_label text, p_source text, p_f text, p_n text) returns void language plpgsql as $$
declare i bigint; c vestaboard.config;
begin
  select * into c from vestaboard.config;
  insert into vestaboard.outbox(label,source,f,n) values(p_label,p_source,p_f,p_n) returning id into i;
  perform net.http_post(url:=c.url, body:=jsonb_build_object('id',i),
    headers:=jsonb_build_object('Content-Type','application/json','x-board-key',c.key), timeout_milliseconds:=60000);
end $$;

-- Runs every minute. Late slots are dropped, and an answer only shows if its question did.
create function vestaboard.tick() returns void language plpgsql as $$
declare s record; c vestaboard.config; prev text;
begin
  select * into c from vestaboard.config;
  update vestaboard.schedule set status='missed' where status='waiting' and at < now()-interval '3 minutes';
  for s in select x.at, m.* from vestaboard.schedule x join vestaboard.messages m on m.id=x.msg
           where x.status='waiting' and x.at<=now() order by x.at limit 1 loop
    select status into prev from vestaboard.schedule where at<s.at order by at desc limit 1;
    if not c.running or coalesce(c.hold_until>now(),false) or (s.kind='answer' and prev is distinct from 'sent') then
      update vestaboard.schedule set status='skipped' where at=s.at;
    else
      update vestaboard.schedule set status='sent' where at=s.at;
      perform vestaboard.push(s.title,'schedule',s.f,s.n);
    end if;
  end loop;
end $$;

-- The one entry point for the phone remote. p is base64 JSON, so typed text can never become SQL.
create function vestaboard.api(action text, p text default 'e30=') returns jsonb language plpgsql as $$
declare j jsonb := convert_from(decode(p,'base64'),'UTF8')::jsonb; m vestaboard.messages;
begin
  if action='send' then
    select * into strict m from vestaboard.messages where id=j->>'id';
    perform vestaboard.push(m.title,'remote',m.f,m.n);
  elsif action='text' then
    perform vestaboard.push(left(j->>'label',60),'remote',left(j->>'f',200),left(j->>'n',80));
  elsif action='run' then update vestaboard.config set running=(j->>'on')::boolean;
  elsif action='size' then update vestaboard.config set rows=(j->>'rows')::int, cols=case when (j->>'rows')::int=6 then 22 else 15 end;
  end if;
  if action in('send','text') then update vestaboard.config set hold_until=now()+interval '4 minutes'; end if;
  return jsonb_build_object(
    'running',(select running from vestaboard.config), 'rows',(select rows from vestaboard.config),
    'last',(select to_jsonb(o)-'n'-'f'||jsonb_build_object('f',o.f,'n',o.n) from vestaboard.outbox o order by id desc limit 1),
    'shown',(select jsonb_build_object('label',label,'f',f,'n',n,'at',sent_at) from vestaboard.outbox where status='sent' order by id desc limit 1),
    'day',(select jsonb_agg(jsonb_build_object('at',at,'id',msg,'s',status) order by at) from vestaboard.schedule));
end $$;
revoke all on all tables in schema vestaboard from public, anon, authenticated;
revoke all on all functions in schema vestaboard from public, anon, authenticated;
select cron.schedule('vestaboard-tick','* * * * *','select vestaboard.tick()');
-- The app's way in. Only the app admin (private.app_admins) can use it; everyone else is refused by the database.
create function private.board(p_do text, p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if not exists (select 1 from private.app_admins where user_id = (select auth.uid())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_do = 'lib' then
    return (select jsonb_agg(jsonb_build_object('id',id,'title',title,'kind',kind,'f',f,'n',n) order by sort) from vestaboard.messages);
  end if;
  return vestaboard.api(p_do, encode(convert_to(coalesce(p,'{}')::text,'UTF8'),'base64'));
end $$;
create function public.board(p_do text, p jsonb default '{}') returns jsonb language sql set search_path='' as $$ select private.board(p_do, p); $$;
revoke all on function private.board(text,jsonb), public.board(text,jsonb) from public, anon;
grant execute on function private.board(text,jsonb), public.board(text,jsonb) to authenticated;
