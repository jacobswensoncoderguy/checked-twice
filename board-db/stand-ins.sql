-- The parts of Supabase the board uses, just real enough to run its database code on a plain local Postgres.
do $$ declare r text; begin foreach r in array array['anon', 'authenticated', 'service_role'] loop if not exists (select 1 from pg_roles where rolname = r) then execute format('create role %I', r); end if; end loop; end $$;
create schema auth; create schema extensions; create schema net; create schema cron;
create extension pgcrypto schema extensions;
-- nothing leaves this copy: web requests are only written down
create table net.sent(id bigint generated always as identity primary key, url text, body jsonb);
create table net._http_response(id bigint, status_code int, content_type text, headers jsonb, content text, timed_out boolean, error_msg text, created timestamptz default now());
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
  returns bigint language sql as $$ insert into net.sent(url, body) values (url, body) returning id $$;
create function net.http_get(url text, params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
  returns bigint language sql as $$ insert into net.sent(url) values (url) returning id $$;
create table cron.job(jobid bigint generated always as identity primary key, jobname text unique, schedule text, command text, active boolean default true);

create function cron.schedule(n text, s text, c text) returns bigint language sql as $$
  insert into cron.job(jobname, schedule, command) values (n, s, c) on conflict (jobname) do update set schedule=excluded.schedule, command=excluded.command returning jobid $$;
create function cron.unschedule(n text) returns boolean language sql as $$ with d as (delete from cron.job where jobname=n returning 1) select exists (select 1 from d) $$;
create table cron.job_run_details(jobid bigint, start_time timestamptz);
