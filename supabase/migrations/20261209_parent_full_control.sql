-- Parents run their family (Jake, Dec 9): "Parents should have maximal control, even if children
-- never join the list ... need to have admin control everything for their families", and "if a
-- child has their parent and chooses to hide it from them, then the parent shouldn't be able to see".
--
-- 1. Parents can now edit and remove anything a child added (their wishes and the people entries
--    they made). Before this, a child's rows were read-only to parents. A parent still only reaches
--    rows they can see, so a child's hide from a parent holds: that parent can't see, change or
--    remove the person entry or its presents. Only whoever set a hide can remove it (unchanged).
-- 2. Marking a child's wish bought doesn't touch the child's row. The app saves the parent's own
--    copy, which the child can't see, so the child never learns it was bought.
-- 3. The name-only list never shows a parent an entry that's hidden from them, even their own.
drop policy if exists items_update on public.items;
create policy items_update on public.items for update
  using ((select private.item_ok(household_id, created_by, is_private, hidden_from, data->'for')))
  with check ((select private.is_member(household_id)));
drop policy if exists items_delete on public.items;
create policy items_delete on public.items for delete
  using ((select private.item_ok(household_id, created_by, is_private, hidden_from, data->'for')));
drop policy if exists people_update on public.people;
create policy people_update on public.people for update
  using ((select private.can_see(household_id, created_by, is_private, hidden_from)))
  with check ((select private.can_see(household_id, created_by, is_private, hidden_from)));
drop policy if exists people_delete on public.people;
create policy people_delete on public.people for delete
  using ((select private.can_see(household_id, created_by, is_private, hidden_from))
         and (select private.may_drop(household_id, created_by, is_private, hides)));

create or replace function public.list_names(p_household uuid)
returns table(id text, name text, me boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, left(coalesce(p.data->>'name', ''), 60), coalesce(p.data->>'member' = (select auth.uid())::text, false)
  from public.people p
  where p.household_id = p_household and private.is_member(p_household)
    and not p.is_private
    and (not coalesce((select auth.uid()) = any(p.hidden_from), false)
         or (p.data->>'member' = (select auth.uid())::text and not private.is_parent(p_household)))
  order by 2;
$$;

-- 4. A parent's copy of a child's wish (id "w~" + the wish's id) is hidden from everyone the wish
--    is hidden from, including hides the child adds later. Hides are only ever added here.
create or replace function private.wish_copy_hides() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.id like 'w~%' then
    new.hides := coalesce(new.hides, '{}') || coalesce((select o.hides from public.items o
      where o.household_id = new.household_id and o.id = substr(new.id, 3)), '{}');
  end if;
  return new;
end; $$;
drop trigger if exists a_wish_copy_hides on public.items;
create trigger a_wish_copy_hides before insert or update on public.items for each row execute function private.wish_copy_hides();

create or replace function private.wish_hides_to_copy() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.id not like 'w~%' and new.hides is distinct from old.hides then
    update public.items c set hides = c.hides || new.hides
     where c.household_id = new.household_id and c.id = 'w~' || new.id and not (c.hides @> new.hides);
  end if;
  return null;
end; $$;
drop trigger if exists wish_hides_to_copy on public.items;
create trigger wish_hides_to_copy after update on public.items for each row execute function private.wish_hides_to_copy();

-- Dec 9 review, family-list spoilers ------------------------------------------------
-- A parent who is also someone the list shops for (their person row is linked to them, as setup does for "you")
-- must not see that entry or the presents other people add for it, even when they made the entry themselves.
-- Presents they added themselves still show to them.
-- Dec 9 review, linked person: this holds for everyone linked to an entry, child or parent, and doesn't rest on
-- a hide, so no one can "unhide" a person from themselves. A child still sees their own name in list_names, to
-- add wishes, and the wishes they add.
create or replace function private.my_entry(hid uuid, f jsonb) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.people p
    where p.household_id = hid and p.data->>'member' = (select auth.uid())::text
      and p.id in (select jsonb_array_elements_text(case when jsonb_typeof(f) = 'array' then f else '[]' end)));
$$;
create or replace function private.item_ok(hid uuid, cb uuid, priv boolean, hf uuid[], f jsonb)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.can_see(hid, cb, priv, hf)
     and (cb = (select auth.uid())
          or (not coalesce((select auth.uid()) = any(private.people_block(hid, f)), false)
              and not private.my_entry(hid, f)));
$$;
drop policy if exists people_select on public.people;
create policy people_select on public.people for select using (
  (select private.can_see(household_id, created_by, is_private, hidden_from))
  and not coalesce(data->>'member' = (select auth.uid())::text, false));
