-- See what is really on the board, and pause it for 10 to 120 minutes. Safe to run twice.
-- While it is paused nothing automatic goes up. Anything a person sends or starts by hand still does.
alter table vestaboard.config
  add column if not exists pause_until timestamptz,
  add column if not exists later jsonb,        -- a new-email notice waiting for the pause to end
  add column if not exists live jsonb,         -- {f, at}: what the board itself last said it is showing
  add column if not exists live_asked timestamptz;

create or replace function vestaboard.push(p_label text, p_source text, p_f text, p_n text) returns void language plpgsql as $$
declare i bigint; c vestaboard.config;
begin
  select * into c from vestaboard.config;
  -- every automatic sender already waits for hold_until; this stops one that starts in the same second as a pause
  if c.pause_until > now() and p_source not in ('remote','mail') then return; end if;
  insert into vestaboard.outbox(label,source,f,n) values(p_label,p_source,p_f,p_n) returning id into i;
  perform net.http_post(url:=c.url, body:=jsonb_build_object('id',i),
    headers:=jsonb_build_object('Content-Type','application/json','x-board-key',c.key), timeout_milliseconds:=60000);
end $$;

create or replace function vestaboard.tick() returns void language plpgsql as $$
declare s record; c vestaboard.config; prev text;
begin
  select * into c from vestaboard.config;
  if c.later is not null and not coalesce(greatest(c.hold_until, c.pause_until) > now(), false) then
    update vestaboard.config set later = null, hold_until = now() + interval '4 minutes' returning hold_until into c.hold_until;
    perform vestaboard.push(c.later->>'label', 'mail', c.later->>'f', '');
  end if;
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

create or replace function vestaboard.mail_add(p_id text, p_sender text, p_subject text, p_at timestamptz, p_body text, p_show boolean default true) returns text language plpgsql as $$
declare who text; pg jsonb; note jsonb;
begin
  select name into who from vestaboard.mail_from where address = lower(btrim(p_sender));
  if who is null then return 'refused: sender is not on the list'; end if;
  pg := vestaboard.mail_pages(p_body);
  if jsonb_array_length(pg) = 0 then return 'nothing to show'; end if;
  insert into vestaboard.mail values (p_id, who, p_subject, p_at, p_body, pg) on conflict do nothing;
  if not found then return 'already here'; end if;
  if not p_show then return 'filed'; end if;
  note := jsonb_build_object('label', left(who || ': new email', 60), 'f', concat_ws('|', repeat('y', 22), 'NEW EMAIL FROM',
    left(upper(who), 16) || case when (p_at at time zone 'America/Boise')::date = (now() at time zone 'America/Boise')::date then ' TODAY' else '' end,
    'READ IT?', 'SCAN THE CARD', repeat('y', 22)));
  update vestaboard.config set later = note where pause_until > now();
  if found then return 'announced when the pause ends'; end if;
  update vestaboard.config set hold_until = greatest(hold_until, now() + interval '4 minutes');
  update vestaboard.reader set playing = false;
  perform vestaboard.push(note->>'label', 'mail', note->>'f', '');
  return 'announced';
end $$;

create or replace function vestaboard.api(action text, p text default 'e30=') returns jsonb language plpgsql as $$
declare j jsonb := convert_from(decode(p,'base64'),'UTF8')::jsonb; m vestaboard.messages; c vestaboard.config;
begin
  if action='send' then
    select * into strict m from vestaboard.messages where id=j->>'id';
    perform vestaboard.push(m.title,'remote',m.f,m.n);
  elsif action='text' then
    perform vestaboard.push(left(j->>'label',60),'remote',left(j->>'f',200),left(j->>'n',80));
  elsif action='run' then update vestaboard.config set running=(j->>'on')::boolean;
  elsif action='size' then update vestaboard.config set rows=(j->>'rows')::int, cols=case when (j->>'rows')::int=6 then 22 else 15 end;
  elsif action='pause' then
    if coalesce((j->>'minutes')::int not in (10,30,60,90,120), true) then raise exception 'Pick 10, 30, 60, 90 or 120 minutes.'; end if;
    perform vestaboard.mail_do('mail_pause','{}');
    update vestaboard.config set pause_until=now()+make_interval(mins=>(j->>'minutes')::int), hold_until=now()+make_interval(mins=>(j->>'minutes')::int);
  elsif action='resume' then
    update vestaboard.config set pause_until=null,
      hold_until=case when (select playing from vestaboard.reader) then now()+interval '3 minutes' end where pause_until is not null;
  end if;
  if action in('send','text') then update vestaboard.config set hold_until=greatest(hold_until, now()+interval '4 minutes'); end if;
  -- ask the board what it shows, at most every 20 seconds and only while the app is open
  update vestaboard.config set live_asked=now() where live_asked is null or live_asked < now()-interval '20 seconds' returning * into c;
  if found then
    perform net.http_post(url:=replace(c.url,'/vestaboard','/board-now'), body:='{}'::jsonb,
      headers:=jsonb_build_object('Content-Type','application/json','x-board-key',c.key), timeout_milliseconds:=20000);
  end if;
  select * into c from vestaboard.config;
  return jsonb_build_object(
    'running',c.running, 'rows',c.rows, 'paused',case when c.pause_until>now() then c.pause_until end, 'live',c.live,
    'last',(select to_jsonb(o)-'n'-'f'||jsonb_build_object('f',o.f,'n',o.n) from vestaboard.outbox o order by id desc limit 1),
    'shown',(select jsonb_build_object('label',label,'f',f,'n',n,'at',sent_at) from vestaboard.outbox where status='sent' order by id desc limit 1),
    'day',(select jsonb_agg(jsonb_build_object('at',at,'id',msg,'s',status) order by at) from vestaboard.schedule));
end $$;
