-- Parent and Child roles (Jake, Dec 9): "show who is a parent and who is a child. The parent view
-- shows everything ... the children would be necessarily hidden from everyone else by default."
--
-- One rule decides what anyone sees (private.can_see, used for people, presents and receipts):
--   * you always see what you added yourself;
--   * a Parent also sees what other members added, unless it's "only for me" or hidden from them;
--   * a Child sees nothing else. Their wish list and the presents they add for others are rows they
--     added, so those are all they see. Presents for them or anyone else stay out of sight with no
--     hiding needed.
-- Hiding from a member stays as it is (only whoever set a hide removes it; the owner steps in once
-- that member has left), and now only matters between parents, since a child sees nothing else anyway.

-- 1. The role. Everyone here today is the owner or a co-manager, so everyone starts as a Parent.
alter table public.household_members add column if not exists kind text not null default 'parent';
alter table public.household_members drop constraint if exists household_members_kind;
alter table public.household_members add constraint household_members_kind
  check (kind in ('parent', 'child') and (role <> 'owner' or kind = 'parent'));
alter table public.invites add column if not exists kind text not null default 'parent';
alter table public.invites drop constraint if exists invites_kind;
alter table public.invites add constraint invites_kind check (kind in ('parent', 'child') and (role <> 'owner' or kind = 'parent'));

create or replace function private.is_parent(hid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.household_members m
                where m.household_id = hid and m.user_id = (select auth.uid()) and m.kind = 'parent');
$$;

-- A row a child added: parents can see it but not change or delete it, so a child never sees a
-- parent's edit (like "bought") show up on their wish list. A parent who buys a wish keeps their own copy.
create or replace function private.child_row(hid uuid, cb uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.household_members m
                where m.household_id = hid and m.user_id = cb and m.kind = 'child');
$$;

-- 2. The single visibility rule.
create or replace function private.can_see(hid uuid, cb uuid, priv boolean, hf uuid[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_member(hid)
     and (cb = (select auth.uid())
          or (private.is_parent(hid) and not priv and not coalesce((select auth.uid()) = any(hf), false)));
$$;

drop policy if exists items_update on public.items;
create policy items_update on public.items for update
  using ((select private.item_ok(household_id, created_by, is_private, hidden_from, data->'for'))
         and (created_by = (select auth.uid()) or not (select private.child_row(household_id, created_by))))
  with check ((select private.is_member(household_id)));
drop policy if exists items_delete on public.items;
create policy items_delete on public.items for delete
  using ((select private.item_ok(household_id, created_by, is_private, hidden_from, data->'for'))
         and (created_by = (select auth.uid()) or not (select private.child_row(household_id, created_by))));
drop policy if exists people_update on public.people;
create policy people_update on public.people for update
  using ((select private.can_see(household_id, created_by, is_private, hidden_from))
         and (created_by = (select auth.uid()) or not (select private.child_row(household_id, created_by))))
  with check ((select private.can_see(household_id, created_by, is_private, hidden_from)));
drop policy if exists people_delete on public.people;
create policy people_delete on public.people for delete
  using ((select private.can_see(household_id, created_by, is_private, hidden_from))
         and (select private.may_drop(household_id, created_by, is_private, hides))
         and (created_by = (select auth.uid()) or not (select private.child_row(household_id, created_by))));

-- A child's rows are always visible to parents: "only for me" is off for them. They can still hide a
-- present from one parent (a present for Dad, hidden from Dad), using the same hide rule as everyone.
create or replace function private.child_not_private() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.child_row(new.household_id, new.created_by) then new.is_private := false; end if;
  return new;
end; $$;
drop trigger if exists zz_child_not_private on public.items;
create trigger zz_child_not_private before insert or update on public.items for each row execute function private.child_not_private();
drop trigger if exists zz_child_not_private on public.people;
create trigger zz_child_not_private before insert or update on public.people for each row execute function private.child_not_private();

-- 3. A child picks who a present is for from names only (no notes, sizes or presents). Their own name
--    shows too (me = true), even where it's hidden from them, so they can add to their own wish list.
create or replace function public.list_names(p_household uuid)
returns table(id text, name text, me boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, left(coalesce(p.data->>'name', ''), 60), coalesce(p.data->>'member' = (select auth.uid())::text, false)
  from public.people p
  where p.household_id = p_household and private.is_member(p_household)
    and not p.is_private
    and (not coalesce((select auth.uid()) = any(p.hidden_from), false) or p.data->>'member' = (select auth.uid())::text)
  order by 2;
$$;
revoke all on function public.list_names(uuid) from public, anon;
grant execute on function public.list_names(uuid) to authenticated;

-- 4. Only the list owner sets roles. The owner stays a Parent.
create or replace function public.set_member_kind(p_household uuid, p_user uuid, p_kind text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner(p_household) then raise exception 'Only the list owner can change roles' using errcode = '42501'; end if;
  if p_kind not in ('parent', 'child') then raise exception 'Role must be parent or child' using errcode = '22023'; end if;
  update public.household_members set kind = p_kind
    where household_id = p_household and user_id = p_user and role <> 'owner';
  if not found then raise exception 'That member can''t be changed' using errcode = '42501'; end if;
end; $$;
revoke all on function public.set_member_kind(uuid, uuid, text) from public, anon;
grant execute on function public.set_member_kind(uuid, uuid, text) to authenticated;

-- 5. Only parents invite, rename the list or change its settings; the inviter picks Parent or Child.
drop policy if exists invites_insert on public.invites;
create policy invites_insert on public.invites for insert with check (
  (select private.is_parent(household_id)) and created_by = (select auth.uid()) and role = 'manager'
  and accepted_by is null and accepted_at is null and expires_at <= now() + interval '15 days');
drop policy if exists invites_select on public.invites;
create policy invites_select on public.invites for select using ((select private.is_parent(household_id)));
drop policy if exists invites_delete on public.invites;
create policy invites_delete on public.invites for delete using ((select private.is_parent(household_id)));
drop policy if exists households_update on public.households;
create policy households_update on public.households for update
  using ((select private.is_parent(id))) with check ((select private.is_parent(id)));
-- The old hidden-people table (kept read-only as a backup) is parents-only too.
drop policy if exists hp_select on public.hidden_people;
create policy hp_select on public.hidden_people for select
  using ((select private.sees(household_id, hidden_from)) and (select private.is_parent(household_id)));

-- Accepting an invite brings its role. Someone already on the list keeps theirs; the owner changes it.
create or replace function private.accept_invite(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); inv public.invites; em text;
begin
  if uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  select email into em from auth.users where id = uid;
  select * into inv from public.invites where token = p_token for update;
  if not found or inv.accepted_at is not null or inv.expires_at < now() then
    raise exception 'invite not valid';
  end if;
  if inv.email is not null and lower(inv.email) <> lower(coalesce(em,'')) then
    raise exception 'invite is for a different email';
  end if;
  insert into public.household_members(household_id, user_id, role, display_name, kind)
    values (inv.household_id, uid, inv.role, em, case when inv.role = 'owner' then 'parent' else inv.kind end)
    on conflict (household_id, user_id) do update
      set role = case when excluded.role = 'owner' then 'owner' else public.household_members.role end,
          kind = case when excluded.role = 'owner' then 'parent' else public.household_members.kind end;
  perform private.link_person(inv.household_id, inv.person_id, uid);
  if inv.role = 'owner' then
    update public.households set created_by = uid where id = inv.household_id and created_by is null;
  end if;
  update public.invites set accepted_by = uid, accepted_at = now() where id = inv.id;
  return inv.household_id;
end; $$;

create or replace function private.claim_owner_invites() returns trigger
language plpgsql security definer set search_path = '' as $$
declare inv record;
begin
  if new.email is null then return new; end if;
  -- Only invites set up on the server (created_by is null) are claimed by email alone.
  for inv in select * from public.invites
    where created_by is null and email is not null and lower(email) = lower(new.email)
      and accepted_at is null and expires_at > now() for update
  loop
    insert into public.household_members(household_id, user_id, role, display_name, kind)
      values (inv.household_id, new.id, inv.role, new.email, case when inv.role = 'owner' then 'parent' else inv.kind end)
      on conflict (household_id, user_id) do update
        set role = case when excluded.role = 'owner' then 'owner' else public.household_members.role end,
            kind = case when excluded.role = 'owner' then 'parent' else public.household_members.kind end;
    perform private.link_person(inv.household_id, inv.person_id, new.id);
    if inv.role = 'owner' then
      update public.households set created_by = new.id where id = inv.household_id and created_by is null;
    end if;
    update public.invites set accepted_by = new.id, accepted_at = now() where id = inv.id;
  end loop;
  return new;
end; $$;

-- 6. Leftovers nothing calls any more.
drop function if exists private.items_guard();
drop function if exists private.items_need_person();

-- 7. Family or Friends (Jake, Dec 9: "upon setup, the initial questions can be if we are setting a list up
--    for a family, or group of friends"). A Friends list has no Parents: everyone, the organizer included,
--    sees only what they added. The organizer (the list owner) still manages people, invites and settings.
--    Existing lists are Family lists.
alter table public.households add column if not exists kind text not null default 'family';
alter table public.households drop constraint if exists households_kind;
alter table public.households add constraint households_kind check (kind in ('family', 'friends'));

-- Sees everything: a Parent on a Family list. Nobody on a Friends list.
create or replace function private.is_parent(hid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.household_members m join public.households h on h.id = m.household_id
                where m.household_id = hid and m.user_id = (select auth.uid()) and m.kind = 'parent' and h.kind = 'family');
$$;
-- Runs the list (invites, settings): a Parent on a Family list, the organizer on a Friends list.
create or replace function private.runs_list(hid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_parent(hid)
      or (private.is_owner(hid) and exists(select 1 from public.households h where h.id = hid and h.kind = 'friends'));
$$;
drop policy if exists invites_insert on public.invites;
create policy invites_insert on public.invites for insert with check (
  (select private.runs_list(household_id)) and created_by = (select auth.uid()) and role = 'manager'
  and accepted_by is null and accepted_at is null and expires_at <= now() + interval '15 days');
drop policy if exists invites_select on public.invites;
create policy invites_select on public.invites for select using ((select private.runs_list(household_id)));
drop policy if exists invites_delete on public.invites;
create policy invites_delete on public.invites for delete using ((select private.runs_list(household_id)));
drop policy if exists households_update on public.households;
create policy households_update on public.households for update
  using ((select private.runs_list(id))) with check ((select private.runs_list(id)));

-- Only the owner switches Family and Friends. Saves that still carry people (a page opened before the
-- people table) are refused so they can't vanish quietly.
create or replace function private.households_guard() returns trigger
language plpgsql set search_path to '' as $$
begin
  new.created_by := old.created_by; new.id := old.id;
  if new.kind is distinct from old.kind and not private.is_owner(old.id) and (select auth.uid()) is not null then
    raise exception 'Only the list owner can change whether this is a family or friends list' using errcode = '42501';
  end if;
  if jsonb_typeof(new.profile->'people') = 'array' and jsonb_array_length(new.profile->'people') > 0 then
    raise exception 'This copy of Checked Twice is out of date. Close the app and open it again.' using errcode = 'P0001';
  end if;
  new.profile := coalesce(new.profile, '{}') - 'people';
  return new;
end; $$;

-- A new list starts as Family or Friends.
create or replace function private.create_household(p_name text default 'Our family', p_kind text default 'family')
returns uuid language plpgsql security definer set search_path to '' as $$
declare uid uuid := auth.uid(); hid uuid; n int;
begin
  if uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if p_kind not in ('family', 'friends') then raise exception 'A list is family or friends' using errcode = '22023'; end if;
  select count(*) into n from public.household_members where user_id = uid;
  if n >= 10 then raise exception 'too many households'; end if;
  insert into public.households(name, created_by, kind) values (coalesce(nullif(trim(p_name),''),'Our family'), uid, p_kind) returning id into hid;
  insert into public.household_members(household_id, user_id, role, display_name)
    values (hid, uid, 'owner', (select email from auth.users where id = uid));
  return hid;
end; $$;
drop function if exists public.create_household(text);
create or replace function public.create_household(p_name text default 'Our family', p_kind text default 'family')
returns uuid language sql set search_path to '' as $$ select private.create_household(p_name, p_kind); $$;
revoke all on function public.create_household(text, text) from public, anon;
grant execute on function public.create_household(text, text) to authenticated;
drop function if exists private.create_household(text);

-- 8. An invite can name the person it's for, so accepting it links that person to the new account
--    (that's how the app knows whose wish list is whose). No hide is added: a Child or a friend sees
--    only what they add, so presents for them stay out of sight anyway.
alter table public.invites add column if not exists person_id text;
create or replace function private.link_person(hid uuid, pid text, uid uuid) returns void
language sql security definer set search_path = '' as $$
  update public.people set data = jsonb_set(coalesce(data, '{}'), '{member}', to_jsonb(uid::text))
   where household_id = hid and id = pid and pid is not null;
$$;
revoke all on function private.link_person(uuid, text, uuid) from public, anon, authenticated;

-- 9. Archive a list for later review (Jake, Dec 9: "And then archive lists for later review").
--    Only the owner archives or brings a list back, for everyone on it. An archived list keeps every
--    row and the same privacy rules, but nothing can be added, changed or removed, and no one can be
--    invited. Members can still leave. Archived lists don't count toward the 10-list limit.
alter table public.households add column if not exists archived boolean not null default false;

create or replace function private.not_archived() returns trigger
language plpgsql security definer set search_path = '' as $$
declare hid uuid := case when tg_op = 'DELETE' then old.household_id else new.household_id end;
begin
  if exists(select 1 from public.households h where h.id = hid and h.archived)
     or (tg_op = 'UPDATE' and exists(select 1 from public.households h where h.id = old.household_id and h.archived)) then
    raise exception 'This list is archived. Its owner can bring it back to make changes.' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end; $$;
drop trigger if exists a_not_archived on public.items;
create trigger a_not_archived before insert or update or delete on public.items for each row execute function private.not_archived();
drop trigger if exists a_not_archived on public.people;
create trigger a_not_archived before insert or update or delete on public.people for each row execute function private.not_archived();
drop trigger if exists a_not_archived on public.invites;
create trigger a_not_archived before insert or update on public.invites for each row execute function private.not_archived();

create or replace function private.households_guard() returns trigger
language plpgsql set search_path to '' as $$
begin
  new.created_by := old.created_by; new.id := old.id;
  if (select auth.uid()) is not null and not private.is_owner(old.id) then
    if new.kind is distinct from old.kind then
      raise exception 'Only the list owner can change whether this is a family or friends list' using errcode = '42501';
    end if;
    if new.archived is distinct from old.archived then
      raise exception 'Only the list owner can archive this list or bring it back' using errcode = '42501';
    end if;
  end if;
  if old.archived and new.archived then
    raise exception 'This list is archived. Its owner can bring it back to make changes.' using errcode = '42501';
  end if;
  if jsonb_typeof(new.profile->'people') = 'array' and jsonb_array_length(new.profile->'people') > 0 then
    raise exception 'This copy of Checked Twice is out of date. Close the app and open it again.' using errcode = 'P0001';
  end if;
  new.profile := coalesce(new.profile, '{}') - 'people';
  return new;
end; $$;

create or replace function private.create_household(p_name text default 'Our family', p_kind text default 'family')
returns uuid language plpgsql security definer set search_path to '' as $$
declare uid uuid := auth.uid(); hid uuid; n int;
begin
  if uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if p_kind not in ('family', 'friends') then raise exception 'A list is family or friends' using errcode = '22023'; end if;
  select count(*) into n from public.household_members m join public.households h on h.id = m.household_id
   where m.user_id = uid and not h.archived;
  if n >= 10 then raise exception 'You have 10 open lists. Archive one to start another.'; end if;
  insert into public.households(name, created_by, kind) values (coalesce(nullif(trim(p_name),''),'Our family'), uid, p_kind) returning id into hid;
  insert into public.household_members(household_id, user_id, role, display_name)
    values (hid, uid, 'owner', (select email from auth.users where id = uid));
  return hid;
end; $$;
