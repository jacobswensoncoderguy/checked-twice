-- A pause with no end time. Safe to run twice.
create or replace function vestaboard.api(action text, p text default 'e30=') returns jsonb language plpgsql as $$
declare j jsonb := convert_from(decode(p,'base64'),'UTF8')::jsonb; m vestaboard.messages; c vestaboard.config;
begin
  if action='send' then
    select * into strict m from vestaboard.messages where id=j->>'id';
    perform vestaboard.push(m.title,'remote',m.f,m.n);
  elsif action='text' then
    perform vestaboard.push(left(j->>'label',60),'remote',left(j->>'f',200),left(j->>'n',80));
  elsif action='run' then update vestaboard.config set running=(j->>'on')::boolean where one;
  elsif action='size' then update vestaboard.config set rows=(j->>'rows')::int, cols=case when (j->>'rows')::int=6 then 22 else 15 end where one;
  elsif action='pause' and (j->>'forever')::boolean then
    -- no end time: it lasts until someone taps Resume
    perform vestaboard.mail_do('mail_pause','{}');
    update vestaboard.config set pause_until='infinity', hold_until='infinity' where one;
  elsif action='pause' then
    if coalesce((j->>'minutes')::int not in (10,30,60,90,120), true) then raise exception 'Pick 10, 30, 60, 90 or 120 minutes.'; end if;
    perform vestaboard.mail_do('mail_pause','{}');
    update vestaboard.config set pause_until=now()+make_interval(mins=>(j->>'minutes')::int), hold_until=now()+make_interval(mins=>(j->>'minutes')::int) where one;
  elsif action='extend' then
    if coalesce((j->>'minutes')::int not in (10,30,60,90,120), true) then raise exception 'Pick 10, 30, 60, 90 or 120 minutes.'; end if;
    update vestaboard.config set pause_until=pause_until+make_interval(mins=>(j->>'minutes')::int),
      hold_until=greatest(hold_until, pause_until+make_interval(mins=>(j->>'minutes')::int)) where one and pause_until > now();
    if not found then raise exception 'The pause already ended.'; end if;
  elsif action='resume' then
    update vestaboard.config set pause_until=null,
      hold_until=case when (select playing from vestaboard.reader) then now()+interval '3 minutes' end where pause_until is not null;
  end if;
  if action in('send','text') then update vestaboard.config set hold_until=greatest(hold_until, now()+interval '4 minutes') where one; end if;
  -- ask the board what it shows, at most every 20 seconds and only while the app is open
  update vestaboard.config set live_asked=now() where live_asked is null or live_asked < now()-interval '20 seconds' returning * into c;
  if found then
    perform net.http_post(url:=replace(c.url,'/vestaboard','/board-now'), body:='{}'::jsonb,
      headers:=jsonb_build_object('Content-Type','application/json','x-board-key',c.key), timeout_milliseconds:=20000);
  end if;
  select * into c from vestaboard.config;
  return jsonb_build_object(
    'running',c.running, 'rows',c.rows, 'paused',case when c.pause_until>now() then c.pause_until end, 'live',c.live, 'extend',true, 'forever',true,
    'last',(select to_jsonb(o)-'n'-'f'||jsonb_build_object('f',o.f,'n',o.n) from vestaboard.outbox o order by id desc limit 1),
    'shown',(select jsonb_build_object('label',label,'f',f,'n',n,'at',sent_at) from vestaboard.outbox where status='sent' order by id desc limit 1),
    'day',(select jsonb_agg(jsonb_build_object('at',at,'id',msg,'s',status) order by at) from vestaboard.schedule));
end $$;
