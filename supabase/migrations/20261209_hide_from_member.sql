-- Hide a person, and the presents for them, from one member of the household (Dec 9, Jake).
-- A person hidden this way lives in hidden_people instead of households.profile, so the member it's hidden from
-- never receives it. Presents for that person get the same hidden_from list, set on the server from data->'for'.

-- 1. Invites remember the phone number they were texted to (email was already kept).
alter table public.invites add column if not exists phone text
  check (phone is null or phone ~ '^\+?[0-9]{7,15}$');

-- 2. People hidden from specific members.
create table if not exists public.hidden_people (
  household_id uuid not null references public.households(id) on delete cascade,
  id text not null check (length(id) between 1 and 80),
  data jsonb not null default '{}'::jsonb check (pg_column_size(data) < 20000),
  hidden_from uuid[] not null check (cardinality(hidden_from) between 1 and 20),
  created_by uuid not null default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (household_id, id));
alter table public.hidden_people enable row level security;
revoke all on public.hidden_people from anon;
grant select, insert, update, delete on public.hidden_people to authenticated;

-- Can the signed-in person see a row with this hidden_from list?
create or replace function private.sees(hid uuid, hf uuid[]) returns boolean
  language sql stable security definer set search_path = '' as $$
  select private.is_member(hid) and not coalesce((select auth.uid()) = any(hf), false);
$$;

drop policy if exists hp_select on public.hidden_people;
drop policy if exists hp_insert on public.hidden_people;
drop policy if exists hp_update on public.hidden_people;
drop policy if exists hp_delete on public.hidden_people;
create policy hp_select on public.hidden_people for select to authenticated using ((select private.sees(household_id, hidden_from)));
create policy hp_insert on public.hidden_people for insert to authenticated
  with check ((select private.sees(household_id, hidden_from)) and created_by = (select auth.uid()));
create policy hp_update on public.hidden_people for update to authenticated
  using ((select private.sees(household_id, hidden_from))) with check ((select private.sees(household_id, hidden_from)));
create policy hp_delete on public.hidden_people for delete to authenticated using ((select private.sees(household_id, hidden_from)));

-- Keep household_id, id and created_by fixed; only household members can be listed in hidden_from.
create or replace function private.hidden_people_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.household_id := old.household_id; new.id := old.id; new.created_by := old.created_by;
  end if;
  select coalesce(array_agg(distinct u), '{}') into new.hidden_from
    from unnest(new.hidden_from) u
    where exists (select 1 from public.household_members m where m.household_id = new.household_id and m.user_id = u);
  if cardinality(new.hidden_from) = 0 then raise exception 'hidden_from must name a member of this list'; end if;
  new.updated_at := now();
  return new;
end; $$;
drop trigger if exists hidden_people_guard on public.hidden_people;
create trigger hidden_people_guard before insert or update on public.hidden_people
  for each row execute function private.hidden_people_guard();

-- 3. Presents carry the hidden_from of everyone they're for.
alter table public.items add column if not exists hidden_from uuid[] not null default '{}';

create or replace function private.items_hide() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  select coalesce(array_agg(distinct u), '{}') into new.hidden_from
    from public.hidden_people hp, unnest(hp.hidden_from) u
    where hp.household_id = new.household_id
      and hp.id in (select jsonb_array_elements_text(case when jsonb_typeof(new.data->'for') = 'array' then new.data->'for' else '[]'::jsonb end));
  return new;
end; $$;
drop trigger if exists items_hide on public.items;
create trigger items_hide before insert or update on public.items
  for each row execute function private.items_hide();

-- When a hidden person is added, changed or removed, recompute the presents for them.
create or replace function private.hidden_people_sync() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare hid uuid := coalesce(new.household_id, old.household_id); pid text := coalesce(new.id, old.id);
begin
  update public.items set hidden_from = hidden_from
    where household_id = hid and jsonb_typeof(data->'for') = 'array' and data->'for' ? pid;
  return null;
end; $$;
drop trigger if exists hidden_people_sync on public.hidden_people;
create trigger hidden_people_sync after insert or update or delete on public.hidden_people
  for each row execute function private.hidden_people_sync();

-- Items: the member a present is hidden from can't read, change or delete it.
drop policy if exists items_select on public.items;
drop policy if exists items_insert on public.items;
drop policy if exists items_update on public.items;
drop policy if exists items_delete on public.items;
create policy items_select on public.items for select using (
  (select private.sees(household_id, hidden_from)) and ((not is_private) or created_by = (select auth.uid())));
create policy items_insert on public.items for insert with check (
  (select private.sees(household_id, hidden_from)) and created_by = (select auth.uid()));
create policy items_update on public.items for update using (
  (select private.sees(household_id, hidden_from)) and ((not is_private) or created_by = (select auth.uid())))
  with check ((select private.sees(household_id, hidden_from)) and ((not is_private) or created_by = (select auth.uid())));
create policy items_delete on public.items for delete using (
  (select private.sees(household_id, hidden_from)) and ((not is_private) or created_by = (select auth.uid())));

-- 4. Receipts: a shared receipt for a hidden present is hidden from the same members.
create or replace function private.receipt_ok(p_name text) returns boolean
  language sql stable security definer set search_path = '' as $$
  select case
    when (storage.foldername(p_name))[1] is null or (storage.foldername(p_name))[2] is null then false
    when (storage.foldername(p_name))[1] !~ '^[0-9a-f-]{36}$' then false
    when not private.is_member(((storage.foldername(p_name))[1])::uuid) then false
    when (storage.foldername(p_name))[2] = 'shared' then not exists (
      select 1 from public.items i
      where i.household_id = ((storage.foldername(p_name))[1])::uuid
        and i.id = split_part(storage.filename(p_name), '.', 1)
        and (select auth.uid()) = any(i.hidden_from))
    else (storage.foldername(p_name))[2] = (select auth.uid())::text
  end;
$$;

-- 5. Live updates for hidden people.
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'hidden_people') then
    alter publication supabase_realtime add table public.hidden_people;
  end if;
end $$;
