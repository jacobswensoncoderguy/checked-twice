-- Price-check limits and a cost log for the Usage page.
-- Jake (Dec 9): 25 price checks per person per day to start, no hourly refill. People who aren't signed in share one count of 25.
-- The edge function passes the limits, so changing them needs no migration.
-- Checks answered from the shared cache don't count. Every Claude call is logged with its token counts, searches and cost,
-- never with what was asked or answered, so the Usage page can show costs without showing people or presents.
-- A "day" is a calendar day in America/Boise, so "until tomorrow" means the user's own midnight.

-- 1. Price-check counts: one row per person (their user id) or 'anon' per day.
create table if not exists public.price_usage (
  who text not null,
  day date not null,
  count int not null default 0,
  primary key (who, day)
);
alter table public.price_usage enable row level security;
revoke all on public.price_usage from anon, authenticated;

-- Takes one check for p_who. Returns how many checks p_who has used today including this one,
-- -1 when p_who already used p_cap today, -2 when the whole app used p_global today. Nothing is taken on -1 or -2.
create or replace function private.price_take(p_who text, p_cap int, p_global int) returns int
language plpgsql security definer set search_path = '' as $$
declare d date := (now() at time zone 'America/Boise')::date; tot int; n int;
begin
  perform pg_advisory_xact_lock(hashtext('price_take'));
  select coalesce(sum(count), 0) into tot from public.price_usage where day = d;
  if tot >= p_global then return -2; end if;
  insert into public.price_usage(who, day, count) values (p_who, d, 1)
    on conflict (who, day) do update set count = public.price_usage.count + 1
    where public.price_usage.count < p_cap
    returning count into n;
  return coalesce(n, -1);
end; $$;
create or replace function public.price_take(p_who text, p_cap int, p_global int) returns int
language sql set search_path = '' as $$ select private.price_take(p_who, p_cap, p_global); $$;
revoke all on function private.price_take(text, int, int) from public, anon, authenticated;
revoke all on function public.price_take(text, int, int) from public, anon, authenticated;
grant execute on function public.price_take(text, int, int) to service_role;

-- 2. The cost log. Only the edge function (service role) writes it; nobody reads it directly.
create table if not exists public.ai_calls (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid references auth.users(id) on delete set null,
  kind text not null check (kind in ('read', 'best', 'price')),
  model text not null default '',
  in_tok int not null default 0,
  out_tok int not null default 0,
  cache_w int not null default 0,
  cache_r int not null default 0,
  searches int not null default 0,
  cost numeric(10, 6) not null default 0,
  cached boolean not null default false,
  ok boolean not null default true,
  serper int not null default 0,           -- Serper credits this call used (one shared pool for the whole app)
  via text not null default '',            -- price checks: serper, serper+claude or claude
  amazon boolean                           -- price checks: did any Amazon result come back
);
create index if not exists ai_calls_at on public.ai_calls (at);
create index if not exists ai_calls_user on public.ai_calls (user_id);
alter table public.ai_calls enable row level security;
revoke all on public.ai_calls from anon, authenticated;

-- Serper's pool: 2,500 free credits from the day the key was added (Dec 9). After a top-up, raise serper_pool
-- (and reset serper_since if the old credits expired) so "left" and the run-out estimate stay right.
create table if not exists private.app_settings (k text primary key, v text not null);
revoke all on private.app_settings from public, anon, authenticated;
insert into private.app_settings(k, v) values ('serper_pool', '2500'), ('serper_since', '2026-12-09') on conflict do nothing;

-- 3. Who may open the Usage page: the app's owner only (Jake, the owner of the first list).
create table if not exists private.app_admins (user_id uuid primary key references auth.users(id) on delete cascade);
revoke all on private.app_admins from public, anon, authenticated;
insert into private.app_admins(user_id)
  select user_id from public.household_members
  where household_id = '4fe0303b-d084-4fb0-bd97-213a0f2f8445' and role = 'owner'
  on conflict do nothing;

-- The Usage page's numbers: per member and kind, calls and cost today, in the last 7 days and to date,
-- plus how many presents each member has added to date, counting only presents the owner can see, so a hidden present
-- doesn't show even as a number. Counts only: no names of people or presents, no item contents.
-- Needs 20261209_people_table.sql (private.item_ok) applied first.
-- Members show by their account name (set from their sign-in email); people who aren't signed in show as one row.
create or replace function private.usage_report() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t0 timestamptz := date_trunc('day', now() at time zone 'America/Boise') at time zone 'America/Boise';
        w0 timestamptz := t0 - interval '6 days';
        r jsonb;
begin
  if not exists (select 1 from private.app_admins where user_id = (select auth.uid())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  with calls as (
    select c.user_id, c.kind,
      count(*) filter (where not c.cached) n_all, count(*) filter (where not c.cached and c.at >= w0) n_week, count(*) filter (where not c.cached and c.at >= t0) n_today,
      count(*) filter (where c.cached) hits_all, count(*) filter (where c.cached and c.at >= w0) hits_week, count(*) filter (where c.cached and c.at >= t0) hits_today,
      sum(c.cost) c_all, coalesce(sum(c.cost) filter (where c.at >= w0), 0) c_week, coalesce(sum(c.cost) filter (where c.at >= t0), 0) c_today,
      sum(c.searches) searches, min(c.at) first_at
    from public.ai_calls c group by c.user_id, c.kind
  ), names as (
    select distinct on (m.user_id) m.user_id, m.display_name from public.household_members m order by m.user_id, m.display_name
  ), presents as (
    select i.created_by user_id, count(*) n_all from public.items i
    where private.item_ok(i.household_id, i.created_by, i.is_private, i.hidden_from, i.data->'for') group by i.created_by
  )
  select jsonb_build_object(
    'now', now(), 'today_from', t0, 'week_from', w0,
    'first_call', (select min(at) from public.ai_calls),
    'calls', coalesce((select jsonb_agg(jsonb_build_object('user', c.user_id, 'name', coalesce(nm.display_name, case when c.user_id is null then 'Not signed in' else 'Former member' end),
       'kind', c.kind, 'n_all', c.n_all, 'n_week', c.n_week, 'n_today', c.n_today, 'hits_all', c.hits_all, 'hits_week', c.hits_week, 'hits_today', c.hits_today,
       'c_all', c.c_all, 'c_week', c.c_week, 'c_today', c.c_today, 'searches', c.searches)) from calls c left join names nm on nm.user_id = c.user_id), '[]'::jsonb),
    'serper', (select jsonb_build_object(
       'pool', (select v::int from private.app_settings where k = 'serper_pool'),
       'since', (select v from private.app_settings where k = 'serper_since'),
       'used', coalesce(sum(c.serper), 0),
       'used_week', coalesce(sum(c.serper) filter (where c.at >= w0), 0),
       'used_today', coalesce(sum(c.serper) filter (where c.at >= t0), 0))
       from public.ai_calls c where c.at >= (select v::date from private.app_settings where k = 'serper_since')),
    'price', (select jsonb_build_object(
       'checks', count(*) filter (where not c.cached),
       'cached', count(*) filter (where c.cached),
       'found', count(*) filter (where not c.cached and c.ok),
       'amazon', count(*) filter (where c.amazon),
       'via_serper', count(*) filter (where c.via = 'serper'),
       'via_claude', count(*) filter (where c.via in ('claude', 'serper+claude')))
       from public.ai_calls c where c.kind = 'price'),
    'days', coalesce((select jsonb_agg(jsonb_build_object('day', d.day, 'calls', d.calls, 'cost', d.cost, 'serper', d.serper) order by d.day)
       from (select (c.at at time zone 'America/Boise')::date as day, count(*) filter (where not c.cached) calls, sum(c.cost) cost, sum(c.serper) serper
             from public.ai_calls c where c.at >= t0 - interval '13 days' group by 1) d), '[]'::jsonb),
    'presents', coalesce((select jsonb_agg(jsonb_build_object('user', p.user_id, 'name', coalesce(nm.display_name, 'Former member'), 'n_all', p.n_all))
       from presents p left join names nm on nm.user_id = p.user_id), '[]'::jsonb)
  ) into r;
  return r;
end; $$;
create or replace function public.usage_report() returns jsonb
language sql stable set search_path = '' as $$ select private.usage_report(); $$;
revoke all on function private.usage_report() from public, anon;
grant execute on function private.usage_report() to authenticated;
revoke all on function public.usage_report() from public, anon;
grant execute on function public.usage_report() to authenticated;

-- Lets the page know whether to show the Usage button, without revealing anything else.
create or replace function public.is_app_admin() returns boolean
language sql stable security definer set search_path = '' as $$ select exists (select 1 from private.app_admins where user_id = (select auth.uid())); $$;
revoke all on function public.is_app_admin() from public, anon;
grant execute on function public.is_app_admin() to authenticated;
