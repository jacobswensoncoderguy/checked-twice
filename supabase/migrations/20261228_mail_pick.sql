-- Gmail updates with no AI until a pick (Jake, Dec 23: "Only go back 30 days for people at most. Surface the text options to
-- them and then only pull the price item and status of the items they select as presents; no cost unless they elect something
-- as a present, then the AI pulls it"). A check lists order emails as text (store, subject, Gmail's preview, a status read
-- from the words), one row per order. A row picked as a present is read by AI once; later emails only move its status.
-- Look-back is 30 days at most for everyone. Rows already read stay as they are.
-- Rollback: run supabase/rollback/20261228_mail_pick.sql (tested in tests/sql/run3.sh). It deletes the listed-only rows,
-- restores the state check, drops the added columns, puts the look-back limit back to 1-90 days with 60 to start, and puts
-- mail_admin, mail_list and mail_set_back back as in 20261227_mail_lookback.sql.

alter table public.mail_finds add column if not exists thread_id text;
alter table public.mail_finds add column if not exists mails jsonb not null default '[]'::jsonb;
alter table public.mail_finds add column if not exists subject text not null default '';
alter table public.mail_finds add column if not exists snippet text not null default '';
alter table public.mail_finds drop constraint if exists mail_finds_state_check;
alter table public.mail_finds add constraint mail_finds_state_check check (state in ('email', 'new', 'done', 'dismissed'));
create index if not exists mail_finds_user_order on public.mail_finds(user_id, order_no) where order_no <> '';
create index if not exists mail_finds_user_thread on public.mail_finds(user_id, thread_id) where thread_id is not null;

alter table private.mail_links drop constraint if exists mail_links_back_days_check;
update private.mail_links set back_days = 30, back_from = greatest(back_from, now() - interval '30 days') where back_days > 30;
alter table private.mail_links add constraint mail_links_back_days_check check (back_days between 1 and 30);
alter table private.mail_links alter column back_days set default 30;
alter table private.mail_links alter column since set default now() - interval '30 days';

create or replace function public.mail_admin(p_do text, p_arg jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := nullif(p_arg->>'user', '')::uuid; r jsonb; s uuid; l private.mail_links; f public.mail_finds;
begin
  if p_do = 'cron' then
    return (select to_jsonb(v) from private.app_settings where k = 'push_cron');
  elsif p_do = 'state_put' then
    delete from private.mail_oauth where created_at < now() - interval '1 hour';
    insert into private.mail_oauth(state, user_id, provider, back, days) values (p_arg->>'state', u, p_arg->>'provider', p_arg->>'back',
      (select greatest(1, least(d, 30)) from (select nullif(p_arg->>'days', '')::int d) x where d is not null));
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
      values (u, p_arg->>'provider', lower(p_arg->>'address'), s, least(coalesce(nullif(p_arg->>'days', '')::int, 30), 30),
              now() - make_interval(days => least(coalesce(nullif(p_arg->>'days', '')::int, 30), 30)), now() - make_interval(days => least(coalesce(nullif(p_arg->>'days', '')::int, 30), 30)))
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
  elsif p_do = 'email' then
    -- An order email, listed with no AI read (Jake, Dec 23: "no cost unless they elect something as a present"). Emails of one
    -- order (same order number or Gmail thread) share a row. On an order already picked and read, a newer email only moves its
    -- status forward (and records delivery once), so picked presents keep updating without AI.
    select * into f from public.mail_finds m where m.user_id = u and (m.order_key = p_arg->>'key'
        or (coalesce(p_arg->>'order_no', '') <> '' and m.order_no = p_arg->>'order_no')
        or (coalesce(p_arg->>'thread', '') <> '' and m.thread_id = p_arg->>'thread'))
      order by (m.state <> 'email') desc, m.updated_at desc limit 1;
    if found then
      update public.mail_finds m set
        status = case when nullif(p_arg->>'at', '')::timestamptz >= coalesce(m.status_at, '-infinity') then coalesce(p_arg->>'status', m.status) else m.status end,
        status_at = greatest(m.status_at, nullif(p_arg->>'at', '')::timestamptz),
        delivered_at = coalesce(m.delivered_at, case when p_arg->>'status' = 'delivered' and m.state <> 'email' then coalesce(nullif(p_arg->>'at', '')::timestamptz, now()) end),
        thread_id = coalesce(m.thread_id, nullif(p_arg->>'thread', '')),
        mails = case when m.mails ? (p_arg->>'gid') then m.mails else m.mails || jsonb_build_array(p_arg->>'gid') end,
        subject = case when m.state = 'email' and nullif(p_arg->>'at', '')::timestamptz >= coalesce(m.mail_at, '-infinity') then left(coalesce(p_arg->>'subject', ''), 200) else m.subject end,
        snippet = case when m.state = 'email' and nullif(p_arg->>'at', '')::timestamptz >= coalesce(m.mail_at, '-infinity') then left(coalesce(p_arg->>'snippet', ''), 300) else m.snippet end,
        mail_at = case when m.state = 'email' then greatest(m.mail_at, nullif(p_arg->>'at', '')::timestamptz) else m.mail_at end,
        updated_at = now()
      where m.id = f.id;
      return jsonb_build_object('id', f.id, 'new', false, 'state', f.state);
    end if;
    insert into public.mail_finds(user_id, link_id, order_key, store, order_no, status, eta, mail_at, items, state, status_at, thread_id, mails, subject, snippet)
    values (u, nullif(p_arg->>'link', '')::uuid, p_arg->>'key', left(coalesce(p_arg->>'store', ''), 80), left(coalesce(p_arg->>'order_no', ''), 60),
            coalesce(p_arg->>'status', 'ordered'), '', nullif(p_arg->>'at', '')::timestamptz, '[]'::jsonb, 'email', nullif(p_arg->>'at', '')::timestamptz,
            nullif(p_arg->>'thread', ''), jsonb_build_array(p_arg->>'gid'), left(coalesce(p_arg->>'subject', ''), 200), left(coalesce(p_arg->>'snippet', ''), 300))
    on conflict (user_id, order_key) do nothing
    returning jsonb_build_object('id', id, 'new', true, 'state', 'email') into r;
    return r;
  elsif p_do = 'pickable' then
    -- the emails of order rows this person picked as presents, still unread, with the address's sign-in to read them
    return (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'store', m.store, 'order_no', m.order_no, 'mails', m.mails, 'link', k.id,
        'user', k.user_id, 'provider', k.provider, 'address', k.address, 'since', k.since, 'last', k.last_check, 'secret', d.decrypted_secret)), '[]'::jsonb)
      from public.mail_finds m join private.mail_links k on k.id = m.link_id and k.user_id = u join vault.decrypted_secrets d on d.id = k.secret_id
      where m.user_id = u and m.state = 'email' and m.id in (select (jsonb_array_elements_text(p_arg->'ids'))::uuid) );
  elsif p_do = 'read' then
    -- an order row picked as a present, after its AI read: it now waits for answers like any order
    update public.mail_finds set state = 'new', items = coalesce(p_arg->'items', '[]'::jsonb), store = left(coalesce(nullif(p_arg->>'store', ''), store), 80),
      order_no = left(coalesce(nullif(p_arg->>'order_no', ''), order_no), 60), status = coalesce(nullif(p_arg->>'status', ''), status), eta = left(coalesce(p_arg->>'eta', ''), 40),
      delivered_at = case when coalesce(nullif(p_arg->>'status', ''), status) = 'delivered' then coalesce(delivered_at, mail_at, now()) else delivered_at end, updated_at = now()
    where id = (p_arg->>'id')::uuid and user_id = u and state = 'email';
    return null;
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
    'emails', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'store', store, 'subject', subject, 'snippet', snippet, 'status', status, 'at', mail_at, 'count', jsonb_array_length(mails)) order by mail_at desc), '[]'::jsonb)
               from public.mail_finds where user_id = (select auth.uid()) and state = 'email' and coalesce(mail_at, created_at) > now() - interval '30 days'),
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

create or replace function public.mail_set_back(p_id uuid, p_days int) returns jsonb
language sql security definer set search_path = '' as $$
  update private.mail_links set back_days = greatest(1, least(coalesce(p_days, 30), 30)),
    back_from = now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 30))),
    since = least(since, now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 30)))), next_check = now()
  where id = p_id and user_id = (select auth.uid())
  returning jsonb_build_object('days', back_days, 'from', back_from);
$$;
revoke all on function public.mail_set_back(uuid, int) from public, anon;
grant execute on function public.mail_set_back(uuid, int) to authenticated;
