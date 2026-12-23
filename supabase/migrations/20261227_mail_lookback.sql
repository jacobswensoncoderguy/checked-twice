-- How far back email updates read (Jake, Dec 23: "go back at least two months", then "for everyone… give them the option
-- for how far back they want the app to review emails"). Each connected account keeps its own look-back, 1 to 90 days,
-- 60 by default. A new account starts that far back; changing it rechecks from the new start (order keys stop duplicates).
-- Jake picked the slider (Figma option 2): 2 weeks, 1 month, 2 months or 3 months, on Connect Gmail and on Email updates.
-- Also the one-time recheck Jake asked for on his own Gmail, back to Oct 23 (his card press, Dec 23 18:29 UTC).
-- Rollback: create or replace public.mail_admin as in 20261224_mail_more.sql; alter public.mail_finds drop column status_at;
-- alter private.mail_links drop column back_days and set since's default back to now() - interval '21 days';
-- create or replace public.mail_list as in 20261226_mail_photo_owed.sql; drop function public.mail_set_back(uuid, int);
-- alter private.mail_links drop column back_from; alter private.mail_oauth drop column days.

alter table private.mail_links add column if not exists back_days int not null default 60 check (back_days between 1 and 90);
alter table private.mail_links alter column since set default now() - interval '60 days';
-- where the chosen look-back starts, for "Orders since Oct 23". Accounts connected before today looked back 21 days.
alter table private.mail_links add column if not exists back_from timestamptz;
update private.mail_links set back_days = 21, back_from = created_at - interval '21 days' where back_from is null;
-- the look-back picked on the Connect Gmail page rides along with Google's sign-in
alter table private.mail_oauth add column if not exists days int;

-- The time of the email an order's status came from. Orders found before today start at their last update,
-- so emails read again in the recheck can't move them backwards.
alter table public.mail_finds add column if not exists status_at timestamptz;
update public.mail_finds set status_at = updated_at where status_at is null;

create or replace function public.mail_admin(p_do text, p_arg jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := nullif(p_arg->>'user', '')::uuid; r jsonb; s uuid; l private.mail_links;
begin
  if p_do = 'cron' then
    return (select to_jsonb(v) from private.app_settings where k = 'push_cron');
  elsif p_do = 'state_put' then
    delete from private.mail_oauth where created_at < now() - interval '1 hour';
    insert into private.mail_oauth(state, user_id, provider, back, days) values (p_arg->>'state', u, p_arg->>'provider', p_arg->>'back',
      (select greatest(1, least(d, 90)) from (select nullif(p_arg->>'days', '')::int d) x where d is not null));
  elsif p_do = 'state_take' then
    delete from private.mail_oauth where state = p_arg->>'state' and created_at > now() - interval '30 minutes'
      returning jsonb_build_object('user', user_id, 'provider', provider, 'back', back, 'days', days) into r;
    return r;
  elsif p_do = 'save' then
    select * into l from private.mail_links where user_id = u and provider = p_arg->>'provider' and address = lower(p_arg->>'address');
    if found then
      perform vault.update_secret(l.secret_id, p_arg->>'secret');
      -- connected again: a new look-back choice applies, never skipping mail since the last good check
      update private.mail_links set next_check = now(), last_error = null,
        back_days = coalesce(nullif(p_arg->>'days', '')::int, back_days),
        back_from = case when p_arg->>'days' <> '' then now() - make_interval(days => (p_arg->>'days')::int) else back_from end,
        since = case when p_arg->>'days' <> '' then least(since, now() - make_interval(days => (p_arg->>'days')::int)) else since end
        where id = l.id;
      return jsonb_build_object('id', l.id);
    end if;
    if (select count(*) from private.mail_links where user_id = u) >= 5 then return jsonb_build_object('error', 'too_many'); end if;
    s := vault.create_secret(p_arg->>'secret', 'mail ' || gen_random_uuid()::text);
    insert into private.mail_links(user_id, provider, address, secret_id, back_days, since, back_from)
      values (u, p_arg->>'provider', lower(p_arg->>'address'), s, coalesce(nullif(p_arg->>'days', '')::int, 60),
              now() - make_interval(days => coalesce(nullif(p_arg->>'days', '')::int, 60)), now() - make_interval(days => coalesce(nullif(p_arg->>'days', '')::int, 60)))
      returning jsonb_build_object('id', id) into r;
    return r;
  elsif p_do = 'due' then
    -- the links whose time has come (or one person's, for Check email now), with the secret to sign in
    return (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'user', m.user_id, 'provider', m.provider, 'address', m.address,
        'since', m.since, 'last', m.last_check, 'secret', d.decrypted_secret)), '[]'::jsonb)
      from (select * from private.mail_links
            where case when u is null then next_check <= now() else user_id = u end
            order by next_check limit greatest(1, least(coalesce((p_arg->>'limit')::int, 5), 10))) m
      join vault.decrypted_secrets d on d.id = m.secret_id);
  elsif p_do = 'checked' then
    update private.mail_links set last_check = now(), last_error = nullif(p_arg->>'error', ''),
      next_check = now() + make_interval(hours => greatest(1, least(coalesce((p_arg->>'hours')::int, 12), 48))),
      since = coalesce(nullif(p_arg->>'since', '')::timestamptz, since)
      where id = (p_arg->>'id')::uuid;
  elsif p_do = 'context' then
    -- The person's open lists, the people on them and the presents not bought yet that this person may see,
    -- so the model can guess who an order is for. Uses the lists' own visibility rules as that person.
    perform set_config('request.jwt.claims', jsonb_build_object('sub', u, 'role', 'authenticated')::text, true);
    return (select coalesce(jsonb_agg(jsonb_build_object('list', h.id, 'name', coalesce(h.name, 'Gift list'),
        'people', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.data->>'name')), '[]'::jsonb)
                   from public.people p where p.household_id = h.id and coalesce(p.data->>'name', '') <> ''),
        'presents', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'name', left(concat_ws(' ', i.data->>'brand', i.data->>'name'), 100),
                       'for', i.data->'for')), '[]'::jsonb)
                     from (select * from public.items i where i.household_id = h.id and i.id not like 'w~%'
                           and coalesce(i.data->>'gone', '') = '' and coalesce(i.data->>'name', '') <> ''
                           and private.item_ok(i.household_id, i.created_by, i.is_private, i.hidden_from, i.data)
                           order by i.updated_at desc limit 80) i)) order by m.joined_at), '[]'::jsonb)
      from public.household_members m join public.households h on h.id = m.household_id
      where m.user_id = u and not coalesce(h.archived, false));
  elsif p_do = 'find' then
    -- a new order, or news on one already found. While it waits for answers, a newer read replaces its presents
    -- (better names, pictures); once answered they stay. Delivered is recorded once, for the alert in the app.
    -- A long look-back reads old emails again, oldest first: status and delivery date change only for an email
    -- newer than the one they came from (status_at), so an old 'ordered' email never undoes 'delivered'.
    insert into public.mail_finds(user_id, link_id, order_key, store, order_no, status, eta, mail_at, items, delivered_at, status_at)
    values (u, nullif(p_arg->>'link', '')::uuid, p_arg->>'key', left(coalesce(p_arg->>'store', ''), 80), left(coalesce(p_arg->>'order_no', ''), 60),
            coalesce(p_arg->>'status', 'ordered'), left(coalesce(p_arg->>'eta', ''), 40), nullif(p_arg->>'at', '')::timestamptz, coalesce(p_arg->'items', '[]'::jsonb),
            case when p_arg->>'status' = 'delivered' then coalesce(nullif(p_arg->>'at', '')::timestamptz, now()) end, coalesce(nullif(p_arg->>'at', '')::timestamptz, now()))
    on conflict (user_id, order_key) do update set
      status = case when excluded.status_at >= coalesce(public.mail_finds.status_at, '-infinity') then excluded.status else public.mail_finds.status end,
      eta = case when excluded.status_at >= coalesce(public.mail_finds.status_at, '-infinity') then coalesce(nullif(excluded.eta, ''), public.mail_finds.eta) else public.mail_finds.eta end,
      status_at = greatest(public.mail_finds.status_at, excluded.status_at),
      items = case when public.mail_finds.state = 'new' and jsonb_array_length(excluded.items) > 0
        and not exists (select 1 from jsonb_array_elements(public.mail_finds.items) e where e ? 'item') then excluded.items else public.mail_finds.items end,
      delivered_at = coalesce(public.mail_finds.delivered_at, excluded.delivered_at),
      updated_at = now()
    returning jsonb_build_object('id', id, 'new', xmax = 0) into r;
    return r;
  elsif p_do = 'box' then
    -- where the bought item is in its email picture (kept so the picture is read once)
    update public.mail_finds set items = jsonb_set(items, array[p_arg->>'i'], (items->((p_arg->>'i')::int)) || jsonb_build_object('box', p_arg->'box'))
    where id = (p_arg->>'id')::uuid and user_id = u and (p_arg->>'i')::int between 0 and jsonb_array_length(items) - 1;
    return null;
  end if;
  return null;
end; $$;
revoke all on function public.mail_admin(text, jsonb) from public, anon, authenticated;
grant execute on function public.mail_admin(text, jsonb) to service_role;

create or replace function public.mail_list() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'accounts', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'provider', provider, 'address', address, 'last_check', last_check,
                   'next_check', next_check, 'error', last_error, 'back_days', back_days, 'back_from', back_from) order by created_at), '[]'::jsonb)
                 from private.mail_links where user_id = (select auth.uid())),
    'finds', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'store', store, 'order_no', order_no, 'status', status, 'eta', eta,
                'at', mail_at, 'items', items) order by coalesce(mail_at, created_at) desc), '[]'::jsonb)
              from public.mail_finds where user_id = (select auth.uid()) and state = 'new' and jsonb_array_length(items) > 0),
    'news', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'store', store, 'at', delivered_at, 'items', items) order by delivered_at), '[]'::jsonb)
             from public.mail_finds where user_id = (select auth.uid()) and state = 'done' and delivered_at is not null and not delivered_seen),
    'owed', (select coalesce(jsonb_agg(jsonb_build_object('f', f.id, 'i', x.n - 1, 'hid', x.v->>'hid', 'item', x.v->>'item')), '[]'::jsonb)
             from public.mail_finds f cross join lateral jsonb_array_elements(f.items) with ordinality x(v, n)
             where f.user_id = (select auth.uid()) and f.updated_at > now() - interval '30 days'
               and coalesce(x.v->>'img', '') <> '' and coalesce(x.v->>'box', '') <> 'none' and x.v->>'pic' is null
               and coalesce(x.v->>'item', '') not in ('', '-', 'pending', 'saved') and coalesce(x.v->>'hid', '') <> ''));
$$;

revoke all on function public.mail_list() from public, anon;
grant execute on function public.mail_list() to authenticated;

-- A new look-back rechecks from its start; it never moves past the last good check, so nothing since the last
-- time the app looked is skipped (Jake: "every time the app opens it should look back as far back as the last time they opened the app").
create or replace function public.mail_set_back(p_id uuid, p_days int) returns jsonb
language sql security definer set search_path = '' as $$
  update private.mail_links set back_days = greatest(1, least(coalesce(p_days, 60), 90)),
    back_from = now() - make_interval(days => greatest(1, least(coalesce(p_days, 60), 90))),
    since = least(since, now() - make_interval(days => greatest(1, least(coalesce(p_days, 60), 90)))), next_check = now()
  where id = p_id and user_id = (select auth.uid())
  returning jsonb_build_object('days', back_days, 'from', back_from);
$$;
revoke all on function public.mail_set_back(uuid, int) from public, anon;
grant execute on function public.mail_set_back(uuid, int) to authenticated;

-- one time: Jake's Gmail rechecks from Oct 23
update private.mail_links set since = timestamptz '2026-10-23 00:00:00-07', back_days = 60, back_from = timestamptz '2026-10-23 00:00:00-07', next_check = now()
  where id = '2ed42215-73be-4d69-a8bc-64d575d535e2';
