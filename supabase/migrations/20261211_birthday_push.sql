-- Birthday phone alerts (Jake, Dec 11): "Add a birthday reminder one month before a list recipient's birthday."
-- Rides on the Dec 10 reminders: same subscriptions (so turning reminders off in Household stops these too), same hourly
-- job, same 10 AM to 7 PM window in the person's own time zone. Unlike the Christmas countdown it runs all year.
-- One alert per person per birthday, sent once that birthday is 31 days away or closer (the same window as the in-app note),
-- so someone added late still gets one. The text uses the person's name, the date and the age if the year was given.
-- Who gets it follows the people read rule: a person you added, or, as a Parent on a Family list, anyone not "only for me"
-- and not hidden from you. Never your own birthday.
create table if not exists private.bday_sent (
  user_id uuid not null references auth.users(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  person_id text not null,
  yr int not null,
  at timestamptz not null default now(),
  primary key (user_id, household_id, person_id, yr)
);
alter table private.bday_sent enable row level security;
revoke all on private.bday_sent from public, anon, authenticated;

-- Per subscription: the birthdays due, nearest first, at most 3. p_user (the owner's test) skips the hours and "already sent".
create or replace function private.bday_due(p_user uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  with s as (
    select ps.endpoint, ps.p256dh, ps.auth, ps.user_id, (now() at time zone ps.tz)::date ld
    from public.push_subs ps
    where (p_user is not null and ps.user_id = p_user)
       or (p_user is null and extract(hour from now() at time zone ps.tz) between 10 and 18)
  ), b as (
    select s.*, pe.household_id h, pe.id pid, pe.data->>'name' n, pe.data->>'bd' bd,
      substr(right(pe.data->>'bd', 5), 1, 2)::int mm, right(pe.data->>'bd', 2)::int dd
    from s
    join public.household_members m on m.user_id = s.user_id
    join public.households hh on hh.id = m.household_id and not coalesce(hh.archived, false)
    join public.people pe on pe.household_id = m.household_id
    where coalesce(pe.data->>'bd', '') ~ '^([0-9]{4}-)?(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'
      and coalesce(pe.data->>'name', '') <> ''
      and pe.data->>'member' is distinct from s.user_id::text
      and (pe.created_by = s.user_id
           or (m.kind = 'parent' and hh.kind = 'family' and not pe.is_private and not (s.user_id = any(pe.hidden_from))))
  ), n as (
    -- next birthday on or after today; a Feb 29 birthday falls on Feb 28 in other years
    select b.*, (select min(x) from (
        select make_date(y, b.mm, 1) + (least(b.dd, extract(day from make_date(y, b.mm, 1) + interval '1 month - 1 day')::int) - 1) x
        from generate_series(extract(year from b.ld)::int, extract(year from b.ld)::int + 1) y) c where c.x >= b.ld) nd
    from b
  ), due as (
    select n.*, n.nd - n.ld days from n
    where n.nd - n.ld <= 31
      and (p_user is not null or not exists (select 1 from private.bday_sent t
        where t.user_id = n.user_id and t.household_id = n.h and t.person_id = n.pid and t.yr = extract(year from n.nd)::int))
  )
  select coalesce(jsonb_agg(jsonb_build_object('endpoint', e.endpoint, 'p256dh', e.p256dh, 'auth', e.auth, 'user', e.user_id, 'b', e.b)), '[]'::jsonb)
  from (
    select d.endpoint, d.p256dh, d.auth, d.user_id, jsonb_agg(jsonb_build_object(
        'n', d.n, 'days', d.days, 'date', to_char(d.nd, 'FMMonth FMDD'),
        'turns', case when length(d.bd) = 10 then extract(year from d.nd)::int - left(d.bd, 4)::int end,
        'h', d.h, 'p', d.pid, 'yr', extract(year from d.nd)::int) order by d.days, d.n) b
    from (select distinct on (endpoint, h, pid) * from due order by endpoint, h, pid) d
    group by d.endpoint, d.p256dh, d.auth, d.user_id
  ) e;
$$;
revoke all on function private.bday_due(uuid) from public, anon, authenticated;

-- push_admin gains two calls for the push function (service role only): the birthday list, and marking birthdays sent.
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
  elsif p_do = 'bdays' then
    return private.bday_due(nullif(p_arg->>'user', '')::uuid);
  elsif p_do = 'sent' then
    update public.push_subs set last_sent = now() where endpoint in (select jsonb_array_elements_text(p_arg->'endpoints'));
  elsif p_do = 'bday_sent' then
    insert into private.bday_sent(user_id, household_id, person_id, yr)
    select (x->>'u')::uuid, (x->>'h')::uuid, x->>'p', (x->>'yr')::int from jsonb_array_elements(p_arg->'rows') x
    on conflict do nothing;
  elsif p_do = 'gone' then
    delete from public.push_subs where endpoint in (select jsonb_array_elements_text(p_arg->'endpoints'));
  end if;
  return null;
end; $$;
revoke all on function public.push_admin(text, jsonb) from public, anon, authenticated;
grant execute on function public.push_admin(text, jsonb) to service_role;
