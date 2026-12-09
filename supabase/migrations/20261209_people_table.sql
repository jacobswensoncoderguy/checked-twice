-- One place for people, one visibility rule, one check on making things more visible.
--
-- Rule: you see a person or a present if you added it, or if it is neither
-- "only for me" nor hidden from you. A present is also hidden from anyone who
-- can't see a person it is for.
-- Check: a hide can be taken off only by the member who set it; once that member
-- has left the list, the list owner can (Jake, Dec 9). "Only for me" can be
-- changed only by whoever added the row.
--
-- Rollback: the old households.profile people are copied to private.people_backup;
-- private_profiles and hidden_people are left in place (read-only).

-- 1. The people table ---------------------------------------------------------
create table public.people (
  household_id uuid not null references public.households(id) on delete cascade,
  id text not null,
  data jsonb not null default '{}',
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  is_private boolean not null default false,
  hides jsonb not null default '{}',          -- { hidden member uid: uid of who hid it }
  hidden_from uuid[] not null default '{}',   -- kept equal to the keys of hides
  updated_at timestamptz not null default now(),
  primary key (household_id, id)
);
alter table public.people enable row level security;
revoke all on public.people from anon;

alter table public.items add column hides jsonb not null default '{}';

-- 2. Who can see what ---------------------------------------------------------
create or replace function private.can_see(hid uuid, cb uuid, priv boolean, hf uuid[])
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_member(hid)
     and (cb = (select auth.uid()) or (not priv and not coalesce((select auth.uid()) = any(hf), false)));
$$;

-- members who can't see one of the people a present is for
create or replace function private.people_block(hid uuid, f jsonb)
returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct m.user_id), '{}')
  from public.people p join public.household_members m on m.household_id = p.household_id
  where p.household_id = hid
    and p.id in (select jsonb_array_elements_text(case when jsonb_typeof(f) = 'array' then f else '[]' end))
    and m.user_id is distinct from p.created_by
    and (p.is_private or p.hides ? m.user_id::text);
$$;

create or replace function private.item_ok(hid uuid, cb uuid, priv boolean, hf uuid[], f jsonb)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.can_see(hid, cb, priv, hf)
     and (cb = (select auth.uid()) or not coalesce((select auth.uid()) = any(private.people_block(hid, f)), false));
$$;

-- 3. The one check, shared by people and presents ------------------------------
create or replace function private.hide_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); boss boolean; own boolean; k text; h jsonb := '{}'; lost uuid[];
begin
  if tg_op = 'UPDATE' then
    new.household_id := old.household_id; new.id := old.id; new.created_by := old.created_by;
  else
    new.created_by := coalesce(uid, new.created_by);
  end if;
  -- boss: the migration itself or the server. The list owner gets no say over another member's hide while that member is on the list (Jake, Dec 9).
  boss := uid is null;
  own := private.is_owner(new.household_id);

  -- keep hides on current members other than the creator; a new hide is signed by whoever adds it
  for k in select jsonb_object_keys(case when jsonb_typeof(new.hides) = 'object' then new.hides else '{}' end) loop
    if k ~ '^[0-9a-f-]{36}$' and k::uuid is distinct from new.created_by
       and exists (select 1 from public.household_members m where m.household_id = new.household_id and m.user_id = k::uuid) then
      h := h || jsonb_build_object(k, case when tg_op = 'UPDATE' and old.hides ? k then old.hides->k else to_jsonb(coalesce(uid, new.created_by)) end);
    end if;
  end loop;
  new.hides := h;
  select coalesce(array_agg(x::uuid), '{}') into new.hidden_from from jsonb_object_keys(h) x;

  if tg_op = 'UPDATE' and not boss then
    if new.is_private is distinct from old.is_private and uid is distinct from old.created_by then
      raise exception 'Only the person who added this can change "only for me"' using errcode = '42501';
    end if;
    for k in select jsonb_object_keys(old.hides) loop
      -- only the member who set a hide can take it off; once that member has left the list, the list owner can
      if not h ? k and old.hides->>k is distinct from uid::text
         and exists (select 1 from public.household_members m where m.household_id = new.household_id and m.user_id = k::uuid)
         and (not own or exists (select 1 from public.household_members m where m.household_id = new.household_id and m.user_id::text = old.hides->>k)) then
        raise exception 'Only the member who hid this can unhide it. The list owner can once that member has left the list.' using errcode = '42501';
      end if;
    end loop;
    -- a present can't be shown to more people by changing who it's for
    if tg_table_name = 'items' and uid is distinct from old.created_by and new.data->'for' is distinct from old.data->'for' then
      select array_agg(u) into lost from unnest(private.people_block(old.household_id, old.data->'for')) u
        where u <> all(private.people_block(new.household_id, new.data->'for'))
          and u <> all(new.hidden_from) and u is distinct from new.created_by and not new.is_private;
      if lost is not null then
        raise exception 'Only the person who added this present can change who it''s for in a way that shows it to more people' using errcode = '42501';
      end if;
    end if;
  end if;

  if tg_table_name = 'items' and tg_op = 'INSERT'
     and (jsonb_typeof(new.data->'for') is distinct from 'array' or jsonb_array_length(new.data->'for') = 0)
     and not exists (select 1 from public.items where household_id = new.household_id and id = new.id) then
    raise exception 'Pick who this present is for' using errcode = '23514';
  end if;
  new.updated_at := now();
  return new;
end; $$;

-- removing a person keeps their presents hidden from the same members, then moves them to Assign
create or replace function private.people_drop()
returns trigger language plpgsql security definer set search_path = '' as $$
declare b uuid[];
begin
  select coalesce(array_agg(m.user_id), '{}') into b from public.household_members m
    where m.household_id = old.household_id and m.user_id is distinct from old.created_by
      and (old.is_private or old.hides ? m.user_id::text);
  if cardinality(b) > 0 then
    update public.items i set hides = i.hides || (select jsonb_object_agg(u::text, to_jsonb(coalesce((select auth.uid()), old.created_by))) from unnest(b) u)
      where i.household_id = old.household_id and jsonb_typeof(i.data->'for') = 'array' and i.data->'for' ? old.id;
  end if;
  -- their presents move to "Assign"
  update public.items i set data = jsonb_set(i.data, '{for}', (i.data->'for') - old.id)
    where i.household_id = old.household_id and jsonb_typeof(i.data->'for') = 'array' and i.data->'for' ? old.id;
  return old;
end; $$;

-- you may remove a person only if every hide on it is yours, or, for the list owner, set by a member who has left the list
create or replace function private.may_drop(hid uuid, cb uuid, priv boolean, hs jsonb)
returns boolean language sql stable security definer set search_path = '' as $$
  select (not priv or cb = (select auth.uid()))
     and not exists (select 1 from jsonb_each_text(hs) e
                     where e.value is distinct from (select auth.uid())::text
                       and exists (select 1 from public.household_members m where m.household_id = hid and m.user_id::text = e.key)
                       and (not private.is_owner(hid)
                            or exists (select 1 from public.household_members m where m.household_id = hid and m.user_id::text = e.value)));
$$;

drop trigger items_guard on public.items;
drop trigger items_hide on public.items;
drop trigger items_need_person on public.items;
drop trigger hidden_people_sync on public.hidden_people;
create trigger people_guard before insert or update on public.people for each row execute function private.hide_guard();
create trigger people_drop before delete on public.people for each row execute function private.people_drop();
create trigger items_guard before insert or update on public.items for each row execute function private.hide_guard();

-- 4. Policies --------------------------------------------------------------
create policy people_select on public.people for select using ((select private.can_see(household_id, created_by, is_private, hidden_from)));
create policy people_insert on public.people for insert with check ((select private.is_member(household_id)) and created_by = (select auth.uid()));
create policy people_update on public.people for update
  using ((select private.can_see(household_id, created_by, is_private, hidden_from)))
  with check ((select private.can_see(household_id, created_by, is_private, hidden_from)));
create policy people_delete on public.people for delete
  using ((select private.can_see(household_id, created_by, is_private, hidden_from))
     and (select private.may_drop(household_id, created_by, is_private, hides)));

drop policy items_select on public.items;
drop policy items_insert on public.items;
drop policy items_update on public.items;
drop policy items_delete on public.items;
create policy items_select on public.items for select using ((select private.item_ok(household_id, created_by, is_private, hidden_from, data->'for')));
create policy items_insert on public.items for insert with check ((select private.is_member(household_id)) and created_by = (select auth.uid()));
create policy items_update on public.items for update
  using ((select private.item_ok(household_id, created_by, is_private, hidden_from, data->'for')))
  with check ((select private.is_member(household_id)));
create policy items_delete on public.items for delete
  using ((select private.item_ok(household_id, created_by, is_private, hidden_from, data->'for')));

-- 5. Receipts: a shared receipt belongs to a present you can see; anything else is only yours
create or replace function private.receipt_ok(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when (storage.foldername(p_name))[1] is null or (storage.foldername(p_name))[2] is null then false
    when (storage.foldername(p_name))[1] !~ '^[0-9a-f-]{36}$' then false
    when not private.is_member(((storage.foldername(p_name))[1])::uuid) then false
    when (storage.foldername(p_name))[2] = 'shared' then exists (
      select 1 from public.items i
      where i.household_id = ((storage.foldername(p_name))[1])::uuid
        and i.id = split_part(storage.filename(p_name), '.', 1)
        and private.item_ok(i.household_id, i.created_by, i.is_private, i.hidden_from, i.data->'for'))
    else (storage.foldername(p_name))[2] = (select auth.uid())::text
  end;
$$;

-- 6. Account names come from the sign-in email; members can't edit their own row (or role)
drop policy members_update on public.household_members;
create or replace function private.member_name()
returns trigger language plpgsql security definer set search_path = '' as $$
begin new.display_name := (select email from auth.users where id = new.user_id); return new; end; $$;
create trigger members_name before insert or update on public.household_members for each row execute function private.member_name();

-- 7. Move the data ------------------------------------------------------------
create table private.people_backup as select id, profile, now() as saved_at from public.households;

alter table public.people disable trigger people_guard;
insert into public.people (household_id, id, data, created_by, is_private)
  select h.id, e.value->>'id', (e.value - 'id' - 'by') || jsonb_build_object('ord', e.ordinality - 1), h.created_by, false
  from public.households h, jsonb_array_elements(coalesce(h.profile->'people', '[]')) with ordinality e
  where coalesce(e.value->>'id', '') <> ''
on conflict do nothing;
insert into public.people (household_id, id, data, created_by, is_private)
  select pp.household_id, e.value->>'id', (e.value - 'id' - 'by') || jsonb_build_object('ord', 1000 + e.ordinality), pp.user_id, true
  from public.private_profiles pp, jsonb_array_elements(coalesce(pp.profile->'people', '[]')) with ordinality e
  where coalesce(e.value->>'id', '') <> ''
on conflict do nothing;
insert into public.people (household_id, id, data, created_by, hides, hidden_from)
  select hp.household_id, hp.id, hp.data, hp.created_by,
         (select coalesce(jsonb_object_agg(u::text, to_jsonb(hp.created_by)), '{}') from unnest(hp.hidden_from) u), hp.hidden_from
  from public.hidden_people hp
on conflict do nothing;
alter table public.people enable trigger people_guard;

alter table public.items disable trigger items_guard;
update public.items set hides = (select coalesce(jsonb_object_agg(u::text, to_jsonb(created_by)), '{}') from unnest(hide_extra) u),
                        hidden_from = coalesce(hide_extra, '{}');
alter table public.items enable trigger items_guard;
alter table public.items drop column hide_extra;

-- people now live only in the people table
create or replace function private.households_guard()
returns trigger language plpgsql set search_path = '' as $$
begin new.created_by := old.created_by; new.id := old.id; new.profile := coalesce(new.profile, '{}') - 'people'; return new; end; $$;
update public.households set profile = profile - 'people' where profile ? 'people';

-- the old stores stay for rollback but can't be written
revoke insert, update, delete on public.private_profiles, public.hidden_people from authenticated, anon;

alter publication supabase_realtime add table public.people;
alter publication supabase_realtime drop table public.private_profiles, public.hidden_people;
