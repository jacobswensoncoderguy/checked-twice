-- Usage page: last login and number of logins (Jake, Dec 22: "I wanna see last logins and number of logins").
-- last_sign_in_at only moves on a fresh sign-in, and people stay signed in, so "last active" comes from their sign-in sessions,
-- which the app refreshes while it's open. "Sign-ins" counts sessions still kept (signing out deletes one), "days" counts days with app use.
-- Admin only, same check as before. Rollback: re-run 20261219_usage_page.sql.
create or replace function private.activity_report() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); r jsonb;
begin
  if me is null or not exists (select 1 from private.app_admins where user_id = me) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  with v as (   -- presents the report may count: everything on lists the admin isn't on, else only what the admin may see
    select i.household_id h, i.id, i.created_by, i.updated_at, i.data,
      (i.id like 'w~%') copy,
      case jsonb_typeof(i.data->'gone') when 'number' then (i.data->>'gone')::numeric > 0 when 'boolean' then (i.data->>'gone')::boolean else false end gone,
      (jsonb_typeof(i.data->'got') = 'object' and i.data->'got' <> '{}'::jsonb) got
    from public.items i
    where not exists (select 1 from public.household_members m where m.household_id = i.household_id and m.user_id = me)
       or private.item_ok(i.household_id, i.created_by, i.is_private, i.hidden_from, i.data->'for')
  ), b as (     -- one row per present (a purchase copy "w~id" counts toward its present)
    select h, case when copy then substr(id, 3) else id end pid, bool_or(got) got, bool_or(gone and not copy) gone, bool_or(not copy) real, max(updated_at) last_at
    from v group by h, case when copy then substr(id, 3) else id end
  ), hl as (
    select h, count(*) filter (where real and not gone) n, count(*) filter (where real and not gone and got) bought, max(last_at) last_at from b group by h
  ), p as (select created_by u, count(*) filter (where not copy and not gone) n, max(updated_at) last_at from v group by created_by
  ), l as (select m.user_id u, count(*) n from public.household_members m group by m.user_id
  ), ob as (select m.user_id u, sum(hl.bought) bought from public.household_members m join hl on hl.h = m.household_id where m.role = 'owner' group by m.user_id
  ), nm as (select distinct on (pe.data->>'member') (pe.data->>'member') u, pe.data->>'name' name from public.people pe
            where coalesce(pe.data->>'member', '') <> '' and coalesce(pe.data->>'name', '') <> '' order by pe.data->>'member', pe.updated_at desc nulls last
  ), a as (select c.user_id u, count(*) filter (where not c.cached) n, coalesce(sum(c.cost), 0) cost from public.ai_calls c group by c.user_id
  ), se as (select s.user_id u, count(*) n, max(greatest(s.updated_at, s.refreshed_at at time zone 'UTC', s.created_at)) last_at from auth.sessions s group by s.user_id
  ), dy as (select rt.user_id::uuid u, count(distinct (rt.created_at at time zone 'America/Boise')::date) d from auth.refresh_tokens rt where rt.user_id ~ '^[0-9a-f-]{36}$' group by 1
  ), t as (select u.id, (u.email ilike '%+cttest%' or split_part(u.email, '@', 1) ilike '%test%') test from auth.users u)
  select jsonb_build_object(
    'now', now(),
    'signups', (select count(*) from auth.users),
    'tests', (select count(*) from t where test),
    'new_day', (select count(*) from auth.users where created_at >= now() - interval '24 hours'),
    'new_week', (select count(*) from auth.users where created_at >= now() - interval '7 days'),
    'active_week', (select count(*) from auth.users u join t on t.id = u.id left join se on se.u = u.id where not t.test and greatest(se.last_at, u.last_sign_in_at) >= now() - interval '7 days'),
    'empty', (select count(*) from auth.users u join t on t.id = u.id left join p on p.u = u.id where not t.test and coalesce(p.n, 0) = 0),
    'ai_cost', (select coalesce(sum(cost), 0) from public.ai_calls),
    'ai_cost_week', (select coalesce(sum(cost), 0) from public.ai_calls where at >= now() - interval '7 days'),
    'ai_cost_anon', (select coalesce(sum(cost), 0) from public.ai_calls where user_id is null),
    'people', coalesce((select jsonb_agg(jsonb_build_object(
        'email', u.email, 'name', nm.name, 'test', t.test, 'joined', u.created_at, 'last_in', u.last_sign_in_at, 'last_active', greatest(se.last_at, u.last_sign_in_at), 'signins', coalesce(se.n, 0), 'days', coalesce(dy.d, 0), 'last_change', p.last_at,
        'presents', coalesce(p.n, 0), 'bought', coalesce(ob.bought, 0), 'lists', coalesce(l.n, 0), 'ai_calls', coalesce(a.n, 0), 'ai_cost', coalesce(a.cost, 0))
        order by t.test, greatest(se.last_at, u.last_sign_in_at, p.last_at, u.created_at) desc nulls last)
      from auth.users u join t on t.id = u.id left join se on se.u = u.id left join dy on dy.u = u.id left join p on p.u = u.id left join l on l.u = u.id left join ob on ob.u = u.id
      left join nm on nm.u = u.id::text left join a on a.u = u.id), '[]'::jsonb),
    'lists', coalesce((select jsonb_agg(jsonb_build_object(
        'name', h.name, 'archived', h.archived, 'owner', coalesce(nm.name, split_part(ou.email, '@', 1)), 'test', coalesce(t.test, false),
        'members', (select count(*) from public.household_members m2 where m2.household_id = h.id),
        'presents', coalesce(hl.n, 0), 'bought', coalesce(hl.bought, 0), 'last_change', hl.last_at)
        order by coalesce(t.test, false), hl.last_at desc nulls last)
      from public.households h left join hl on hl.h = h.id
      left join lateral (select m.user_id from public.household_members m where m.household_id = h.id and m.role = 'owner' limit 1) o on true
      left join auth.users ou on ou.id = o.user_id left join t on t.id = o.user_id left join nm on nm.u = o.user_id::text), '[]'::jsonb)
  ) into r;
  return r;
end; $$;
revoke all on function private.activity_report() from public, anon;
grant execute on function private.activity_report() to authenticated;
