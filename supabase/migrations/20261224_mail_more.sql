-- Email updates, round 2 (Jake, Dec 22): real product names and pictures replace a waiting order's first read; a confirmed
-- present is linked to its order so a later delivery email can say "<present> was delivered"; one fresh read of recent mail.

alter table public.mail_finds add column if not exists delivered_at timestamptz;
alter table public.mail_finds add column if not exists delivered_seen boolean not null default false;

create or replace function public.mail_admin(p_do text, p_arg jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := nullif(p_arg->>'user', '')::uuid; r jsonb; s uuid; l private.mail_links;
begin
  if p_do = 'cron' then
    return (select to_jsonb(v) from private.app_settings where k = 'push_cron');
  elsif p_do = 'state_put' then
    delete from private.mail_oauth where created_at < now() - interval '1 hour';
    insert into private.mail_oauth(state, user_id, provider, back) values (p_arg->>'state', u, p_arg->>'provider', p_arg->>'back');
  elsif p_do = 'state_take' then
    delete from private.mail_oauth where state = p_arg->>'state' and created_at > now() - interval '30 minutes'
      returning jsonb_build_object('user', user_id, 'provider', provider, 'back', back) into r;
    return r;
  elsif p_do = 'save' then
    select * into l from private.mail_links where user_id = u and provider = p_arg->>'provider' and address = lower(p_arg->>'address');
    if found then
      perform vault.update_secret(l.secret_id, p_arg->>'secret');
      update private.mail_links set next_check = now(), last_error = null where id = l.id;
      return jsonb_build_object('id', l.id);
    end if;
    if (select count(*) from private.mail_links where user_id = u) >= 5 then return jsonb_build_object('error', 'too_many'); end if;
    s := vault.create_secret(p_arg->>'secret', 'mail ' || gen_random_uuid()::text);
    insert into private.mail_links(user_id, provider, address, secret_id) values (u, p_arg->>'provider', lower(p_arg->>'address'), s)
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
    insert into public.mail_finds(user_id, link_id, order_key, store, order_no, status, eta, mail_at, items, delivered_at)
    values (u, nullif(p_arg->>'link', '')::uuid, p_arg->>'key', left(coalesce(p_arg->>'store', ''), 80), left(coalesce(p_arg->>'order_no', ''), 60),
            coalesce(p_arg->>'status', 'ordered'), left(coalesce(p_arg->>'eta', ''), 40), nullif(p_arg->>'at', '')::timestamptz, coalesce(p_arg->'items', '[]'::jsonb),
            case when p_arg->>'status' = 'delivered' then coalesce(nullif(p_arg->>'at', '')::timestamptz, now()) end)
    on conflict (user_id, order_key) do update set status = excluded.status, eta = coalesce(nullif(excluded.eta, ''), public.mail_finds.eta),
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

-- What the app shows: connected addresses, orders waiting for answers, and deliveries not yet shown.
create or replace function public.mail_list() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'accounts', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'provider', provider, 'address', address, 'last_check', last_check,
                   'next_check', next_check, 'error', last_error) order by created_at), '[]'::jsonb)
                 from private.mail_links where user_id = (select auth.uid())),
    'finds', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'store', store, 'order_no', order_no, 'status', status, 'eta', eta,
                'at', mail_at, 'items', items) order by coalesce(mail_at, created_at) desc), '[]'::jsonb)
              from public.mail_finds where user_id = (select auth.uid()) and state = 'new' and jsonb_array_length(items) > 0),
    'news', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'store', store, 'at', delivered_at, 'items', items) order by delivered_at), '[]'::jsonb)
             from public.mail_finds where user_id = (select auth.uid()) and state = 'done' and delivered_at is not null and not delivered_seen));
$$;
revoke all on function public.mail_list() from public, anon;
grant execute on function public.mail_list() to authenticated;

-- After Check before adding saves: which present on which list each confirmed item became.
create or replace function public.mail_find_link(p_id uuid, p_i int, p_hid uuid, p_item text) returns void
language sql security definer set search_path = '' as $$
  update public.mail_finds set items = jsonb_set(items, array[p_i::text], (items->p_i) || jsonb_build_object('hid', p_hid, 'item', left(p_item, 60))), updated_at = now()
  where id = p_id and user_id = (select auth.uid()) and p_i >= 0 and p_i < jsonb_array_length(items) and private.is_member(p_hid);
$$;
revoke all on function public.mail_find_link(uuid, int, uuid, text) from public, anon;
grant execute on function public.mail_find_link(uuid, int, uuid, text) to authenticated;

-- The delivery alert was shown.
create or replace function public.mail_news_seen(p_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.mail_finds set delivered_seen = true where id = p_id and user_id = (select auth.uid());
$$;
revoke all on function public.mail_news_seen(uuid) from public, anon;
grant execute on function public.mail_news_seen(uuid) to authenticated;

-- The offer to connect Gmail counts app opens per account, on every device (Jake: after 10 logins, then every 10 up to 30).
create table if not exists private.mail_prefs (user_id uuid primary key references auth.users(id) on delete cascade, opens int not null default 0, never boolean not null default false);
create or replace function public.mail_open() returns jsonb
language sql security definer set search_path = '' as $$
  insert into private.mail_prefs(user_id, opens) values ((select auth.uid()), 1)
  on conflict (user_id) do update set opens = private.mail_prefs.opens + 1
  returning jsonb_build_object('n', opens, 'never', never);
$$;
create or replace function public.mail_never() returns void
language sql security definer set search_path = '' as $$
  insert into private.mail_prefs(user_id, never) values ((select auth.uid()), true)
  on conflict (user_id) do update set never = true;
$$;
revoke all on function public.mail_open() from public, anon;
grant execute on function public.mail_open() to authenticated;
revoke all on function public.mail_never() from public, anon;
grant execute on function public.mail_never() to authenticated;

-- One fresh read of the last 3 weeks, so orders already waiting get real names and pictures.
update private.mail_links set since = now() - interval '21 days', next_check = now();
