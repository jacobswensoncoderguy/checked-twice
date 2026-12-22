-- Email updates (Jake, Dec 22): people connect Gmail once (only Gmail, Jake Dec 22); the mail-check function reads only
-- order and shipping emails, a small model pulls out the store, the presents and the prices, and each find waits in the app.
-- Nothing on a list changes until the person answers who each present is for and which list it goes on, and taps Confirm.
-- Google sign-in tokens are kept in Vault, encrypted; nobody can read them from the app, only the mail functions.

create table if not exists private.mail_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider = 'gmail'), -- Gmail only (Jake, Dec 22)
  address text not null,
  secret_id uuid not null,
  next_check timestamptz not null default now(),
  last_check timestamptz,
  last_error text,
  since timestamptz not null default now() - interval '21 days',
  created_at timestamptz not null default now(),
  unique (user_id, provider, address)
);
create index if not exists mail_links_due on private.mail_links (next_check);

create table if not exists private.mail_oauth (
  state text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
  back text not null,
  created_at timestamptz not null default now()
);

-- One row per order. A later email about the same order (shipped, delivered) updates its status and never asks again.
create table if not exists public.mail_finds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  link_id uuid,
  order_key text not null,
  store text not null default '',
  order_no text not null default '',
  status text not null default 'ordered',
  eta text not null default '',
  mail_at timestamptz,
  items jsonb not null default '[]'::jsonb,
  state text not null default 'new' check (state in ('new', 'done', 'dismissed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, order_key)
);
alter table public.mail_finds enable row level security;
revoke all on public.mail_finds from anon, authenticated; -- read and answered only through the functions below

alter table public.ai_calls drop constraint if exists ai_calls_kind_check;
alter table public.ai_calls add constraint ai_calls_kind_check check (kind in ('read', 'best', 'price', 'mail'));

-- What the app shows: your own connected addresses (never the secret) and the orders waiting for your answers.
create or replace function public.mail_list() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'accounts', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'provider', provider, 'address', address, 'last_check', last_check,
                   'next_check', next_check, 'error', last_error) order by created_at), '[]'::jsonb)
                 from private.mail_links where user_id = (select auth.uid())),
    'finds', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'store', store, 'order_no', order_no, 'status', status, 'eta', eta,
                'at', mail_at, 'items', items) order by coalesce(mail_at, created_at) desc), '[]'::jsonb)
              from public.mail_finds where user_id = (select auth.uid()) and state = 'new' and jsonb_array_length(items) > 0));
$$;
revoke all on function public.mail_list() from public, anon;
grant execute on function public.mail_list() to authenticated;

-- Disconnect: the address and its secret are deleted. Finds already waiting stay until answered or dismissed.
create or replace function public.mail_remove(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s uuid;
begin
  delete from private.mail_links where id = p_id and user_id = (select auth.uid()) returning secret_id into s;
  if s is not null then delete from vault.secrets where id = s; end if;
end; $$;
revoke all on function public.mail_remove(uuid) from public, anon;
grant execute on function public.mail_remove(uuid) to authenticated;

-- Confirm hands the answers to the list (where the person checks and adds them); Dismiss hides a find that isn't a present.
create or replace function public.mail_find_set(p_id uuid, p_state text) returns void
language sql security definer set search_path = '' as $$
  update public.mail_finds set state = p_state, updated_at = now()
  where id = p_id and user_id = (select auth.uid()) and p_state in ('new', 'done', 'dismissed');
$$;
revoke all on function public.mail_find_set(uuid, text) from public, anon;
grant execute on function public.mail_find_set(uuid, text) to authenticated;

-- Everything the mail functions need, for the service role only (same pattern as push_admin).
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
    -- a new order, or news on one already found (its answers are kept)
    insert into public.mail_finds(user_id, link_id, order_key, store, order_no, status, eta, mail_at, items)
    values (u, nullif(p_arg->>'link', '')::uuid, p_arg->>'key', left(coalesce(p_arg->>'store', ''), 80), left(coalesce(p_arg->>'order_no', ''), 60),
            coalesce(p_arg->>'status', 'ordered'), left(coalesce(p_arg->>'eta', ''), 40), nullif(p_arg->>'at', '')::timestamptz, coalesce(p_arg->'items', '[]'::jsonb))
    on conflict (user_id, order_key) do update set status = excluded.status, eta = coalesce(nullif(excluded.eta, ''), public.mail_finds.eta),
      items = case when public.mail_finds.state = 'new' and jsonb_array_length(public.mail_finds.items) = 0 then excluded.items else public.mail_finds.items end,
      updated_at = now()
    returning jsonb_build_object('id', id, 'new', xmax = 0) into r;
    return r;
  end if;
  return null;
end; $$;
revoke all on function public.mail_admin(text, jsonb) from public, anon, authenticated;
grant execute on function public.mail_admin(text, jsonb) to service_role;

-- Every 30 minutes, check the addresses whose time has come. The model sets each address's next time (1 to 48 hours):
-- sooner while an order is on its way, later when nothing is happening. The token lets only this job start a run.
select cron.unschedule('mail-check') where exists (select 1 from cron.job where jobname = 'mail-check');
select cron.schedule('mail-check', '*/30 * * * *', $job$
  select net.http_post(
    url := 'https://jqnjkipqkijndesrhnxe.supabase.co/functions/v1/mail-check',
    headers := jsonb_build_object('content-type', 'application/json', 'x-cron', (select v from private.app_settings where k = 'push_cron')),
    body := '{"action":"run"}'::jsonb)
$job$);
