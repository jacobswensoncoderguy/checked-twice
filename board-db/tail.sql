insert into vestaboard.config(url) values ('https://buevzytfayuszmxedstv.supabase.co/functions/v1/board');
-- The wall. Nobody but the owner may use, read, write or call anything here, and the install undoes itself if that is not so.
revoke all on schema vestaboard from public, anon, authenticated, service_role;
revoke all on all tables in schema vestaboard from public, anon, authenticated, service_role;
revoke all on all sequences in schema vestaboard from public, anon, authenticated, service_role;
revoke all on all routines in schema vestaboard from public, anon, authenticated, service_role;
do $wall$
declare r text; t record;
begin
  for t in select oid::regclass c from pg_class where relnamespace = 'vestaboard'::regnamespace and relkind = 'r' loop execute format('alter table %s enable row level security', t.c); end loop;
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if has_schema_privilege(r, 'vestaboard', 'usage') or has_schema_privilege(r, 'vestaboard', 'create')
      or exists (select 1 from pg_proc p where p.pronamespace = 'vestaboard'::regnamespace and has_function_privilege(r, p.oid, 'execute'))
      or exists (select 1 from pg_class c where c.relnamespace = 'vestaboard'::regnamespace and c.relkind in ('r', 'v') and has_table_privilege(r, c.oid, 'select,insert,update,delete,truncate,references,trigger'))
      then raise exception 'the wall has a hole for %', r; end if;
  end loop;
  if exists (select 1 from pg_proc p where p.pronamespace = 'vestaboard'::regnamespace and p.prosecdef) then raise exception 'a board function runs with somebody else''s rights'; end if;
  if exists (select 1 from pg_proc p where p.pronamespace <> 'vestaboard'::regnamespace and p.pronamespace not in ('pg_catalog'::regnamespace, 'information_schema'::regnamespace) and p.prosrc ~* 'vestaboard') then raise exception 'a function outside the schema reaches into it'; end if;
end $wall$;
select cron.schedule('vestaboard', '* * * * *', 'call vestaboard.minute()');
