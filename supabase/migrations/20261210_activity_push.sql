-- Owner-only Activity page (Jake, Dec 10): who signed up and how much each account uses the app.
-- Only private.app_admins may call it (the Usage page's gate); everyone else gets "not allowed",
-- and the app shows the Activity button only when public.is_app_admin() is true.
-- Per account: email, joined, last sign-in, last change to a present they added, presents added,
-- how many lists they're on, AI calls and cost. No list names, present names or contents.
-- A present in a list the owner is on counts only when the owner may see it (private.item_ok),
-- so a present hidden from the owner never shows, even as a number or a time.
-- No new columns or triggers: "last change" is the newest update to a present the account added.
create or replace function private.activity_report() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); r jsonb;
begin
  if not exists (select 1 from private.app_admins where user_id = me) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  with p as (
    select i.created_by u, count(*) n, max(i.updated_at) last_at from public.items i
    where not exists (select 1 from public.household_members m where m.household_id = i.household_id and m.user_id = me)
       or private.item_ok(i.household_id, i.created_by, i.is_private, i.hidden_from, i.data->'for')
    group by i.created_by
  ), l as (select m.user_id u, count(*) n from public.household_members m group by m.user_id
  ), a as (select c.user_id u, count(*) filter (where not c.cached) n, coalesce(sum(c.cost), 0) cost from public.ai_calls c group by c.user_id)
  select jsonb_build_object(
    'now', now(),
    'signups', (select count(*) from auth.users),
    'new_day', (select count(*) from auth.users where created_at >= now() - interval '24 hours'),
    'new_week', (select count(*) from auth.users where created_at >= now() - interval '7 days'),
    'active_week', (select count(*) from auth.users where last_sign_in_at >= now() - interval '7 days'),
    'ai_cost', (select coalesce(sum(cost), 0) from public.ai_calls),
    'ai_cost_week', (select coalesce(sum(cost), 0) from public.ai_calls where at >= now() - interval '7 days'),
    'ai_cost_anon', (select coalesce(sum(cost), 0) from public.ai_calls where user_id is null),
    'people', coalesce((select jsonb_agg(jsonb_build_object(
        'email', u.email, 'joined', u.created_at, 'last_in', u.last_sign_in_at, 'last_change', p.last_at,
        'presents', coalesce(p.n, 0), 'lists', coalesce(l.n, 0), 'ai_calls', coalesce(a.n, 0), 'ai_cost', coalesce(a.cost, 0))
        order by greatest(u.last_sign_in_at, p.last_at, u.created_at) desc nulls last)
      from auth.users u left join p on p.u = u.id left join l on l.u = u.id left join a on a.u = u.id), '[]'::jsonb)
  ) into r;
  return r;
end; $$;
create or replace function public.activity_report() returns jsonb
language sql stable set search_path = '' as $$ select private.activity_report(); $$;
revoke all on function private.activity_report() from public, anon;
grant execute on function private.activity_report() to authenticated;
revoke all on function public.activity_report() from public, anon;
grant execute on function public.activity_report() to authenticated;

-- Push reminders (Jake, Dec 10): fun countdown nudges about presents still to check off. On by default; the phone's own
-- permission is asked only after a tap in the app's setup steps, and people turn reminders off in Household. At most every
-- 3 days, 10 AM to 7 PM in the person's own time zone, Dec 1 to Dec 24. Text uses people's names and counts only,
-- never present names or prices.
-- Counts cover only presents the person added themselves, so a reminder can't give away a present hidden from them.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

create table if not exists public.push_subs (
  endpoint text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  tz text not null default 'America/Boise',
  created_at timestamptz not null default now(),
  last_sent timestamptz
);
create index if not exists push_subs_user on public.push_subs (user_id);
alter table public.push_subs enable row level security;
revoke all on public.push_subs from anon, authenticated;

-- Only real browser push services, so the reminder job never posts anywhere else.
create or replace function private.push_host_ok(p text) returns boolean language sql immutable set search_path = '' as $$
  select p ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)/' and length(p) < 1000;
$$;

-- The app calls these three. Each works only on the signed-in person's own reminders.
create or replace function public.push_on(p_endpoint text, p_p256dh text, p_auth text, p_tz text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  if me is null or not private.push_host_ok(p_endpoint) or length(p_p256dh) > 200 or length(p_auth) > 100 then return false; end if;
  insert into public.push_subs(endpoint, user_id, p256dh, auth, tz)
  values (p_endpoint, me, p_p256dh, p_auth, case when exists (select 1 from pg_catalog.pg_timezone_names where name = p_tz) then p_tz else 'America/Boise' end)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, tz = excluded.tz;
  return true;
end; $$;
create or replace function public.push_off(p_endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_subs where user_id = (select auth.uid()) and (p_endpoint is null or endpoint = p_endpoint);
$$;
create or replace function public.push_is_on(p_endpoint text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.push_subs where user_id = (select auth.uid()) and endpoint = p_endpoint);
$$;
revoke all on function public.push_on(text, text, text, text), public.push_off(text), public.push_is_on(text) from public, anon;
grant execute on function public.push_on(text, text, text, text), public.push_off(text), public.push_is_on(text) to authenticated;

-- What a reminder would say, per subscription: days to Christmas in the person's time zone, presents they added that are
-- still open (not bought, not "won't get", not in the trash), and the people those are for, most open first.
-- Only due subscriptions, unless p_user is given (the owner's "Send test reminder" sends to that one account now).
create or replace function private.push_due(p_user uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  with s as (
    select ps.*, (now() at time zone ps.tz) lt from public.push_subs ps
    where (p_user is not null and ps.user_id = p_user)
       or (p_user is null and (ps.last_sent is null or ps.last_sent < now() - interval '71 hours'))
  ), d as (
    select * from s where p_user is not null
       or (extract(month from lt) = 12 and extract(day from lt) <= 24 and extract(hour from lt) between 10 and 18)
  ), k as (
    select i.created_by u, i.household_id h, i.id, f.p,
      not (coalesce(nullif(i.data->'got', 'null'::jsonb), '{}'::jsonb) ? (case when i.data->>'mode' = 'each' then f.p else '_' end)) open
    from public.items i
    join public.households hh on hh.id = i.household_id and not coalesce(hh.archived, false)
    cross join lateral (select jsonb_array_elements_text(case when jsonb_typeof(i.data->'for') = 'array' and jsonb_array_length(i.data->'for') > 0 then i.data->'for' else '[""]'::jsonb end) p) f
    where i.created_by in (select user_id from d)
      and coalesce(i.data->>'d', 'will') <> 'wont'
      and (jsonb_typeof(i.data->'gone') is distinct from 'number' or (i.data->>'gone')::numeric = 0)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'endpoint', d.endpoint, 'p256dh', d.p256dh, 'auth', d.auth, 'user', d.user_id,
    'days', (make_date(extract(year from d.lt)::int, 12, 25) - d.lt::date),
    'total', (select count(distinct (k.h, k.id)) from k where k.u = d.user_id),
    'open', (select count(distinct (k.h, k.id)) from k where k.u = d.user_id and k.open),
    'names', coalesce((select jsonb_agg(jsonb_build_object('n', x.n, 'c', x.c) order by x.c desc, x.n) from (
        select pe.data->>'name' n, count(*) c from k join public.people pe on pe.household_id = k.h and pe.id = k.p
        where k.u = d.user_id and k.open and coalesce(pe.data->>'name', '') <> ''
          and (not pe.is_private or pe.created_by = d.user_id) and not (d.user_id = any(coalesce(pe.hidden_from, '{}')))
        group by 1 order by 2 desc, 1 limit 3) x), '[]'::jsonb))), '[]'::jsonb)
  from d;
$$;

-- The reminder function's own calls (service role only): keys, due list, mark sent, drop dead subscriptions.
insert into private.app_settings(k, v) values ('push_cron', encode(extensions.gen_random_bytes(24), 'hex')) on conflict do nothing;
create or replace function public.push_admin(p_do text, p_arg jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_do = 'keys' then
    return (select jsonb_object_agg(k, v) from private.app_settings where k in ('push_cron', 'vapid'));
  elsif p_do = 'set_vapid' then
    insert into private.app_settings(k, v) values ('vapid', p_arg->>'v') on conflict do nothing;
    return (select jsonb_build_object('vapid', v) from private.app_settings where k = 'vapid');
  elsif p_do = 'due' then
    return private.push_due(nullif(p_arg->>'user', '')::uuid);
  elsif p_do = 'sent' then
    update public.push_subs set last_sent = now() where endpoint in (select jsonb_array_elements_text(p_arg->'endpoints'));
  elsif p_do = 'gone' then
    delete from public.push_subs where endpoint in (select jsonb_array_elements_text(p_arg->'endpoints'));
  end if;
  return null;
end; $$;
revoke all on function public.push_admin(text, jsonb) from public, anon, authenticated;
grant execute on function public.push_admin(text, jsonb) to service_role;
revoke all on function private.push_due(uuid) from public, anon, authenticated;

-- Every hour at :07, ask the push function to send whatever is due. The token lets only this job start a run.
select cron.unschedule('push-reminders') where exists (select 1 from cron.job where jobname = 'push-reminders');
select cron.schedule('push-reminders', '7 * * * *', $job$
  select net.http_post(
    url := 'https://jqnjkipqkijndesrhnxe.supabase.co/functions/v1/push',
    headers := jsonb_build_object('content-type', 'application/json', 'x-cron', (select v from private.app_settings where k = 'push_cron')),
    body := '{"action":"run"}'::jsonb)
$job$);
