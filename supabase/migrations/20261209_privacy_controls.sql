-- Dec 9 (Jake): every present needs a person, enforced on the server; "Who can see this" on each present;
-- nobody can see or undo a hide that someone else set.

-- 1. A new present must name at least one person. Rows that already exist can still be saved
--    (removing a person moves their presents to Assign).
create or replace function private.items_need_person() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if (jsonb_typeof(new.data->'for') is distinct from 'array' or jsonb_array_length(new.data->'for') = 0)
     and not exists (select 1 from public.items where household_id = new.household_id and id = new.id) then
    raise exception 'Pick who this present is for' using errcode = '23514';
  end if;
  return new;
end; $$;
drop trigger if exists items_need_person on public.items;
create trigger items_need_person before insert on public.items
  for each row execute function private.items_need_person();

-- 2. Hide one present from chosen members ("Everyone except ..."), on top of hides that come from its person.
alter table public.items add column if not exists hide_extra uuid[] not null default '{}'
  check (cardinality(hide_extra) <= 20);

create or replace function private.items_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.created_by := old.created_by;
    new.household_id := old.household_id;
    new.id := old.id;
    -- only the person who added a present can change who sees it
    if old.created_by is distinct from (select auth.uid()) and (select auth.uid()) is not null then
      new.is_private := old.is_private;
      new.hide_extra := old.hide_extra;
    end if;
  end if;
  new.updated_at := now();
  return new;
end; $$;

create or replace function private.items_hide() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  select coalesce(array_agg(distinct u), '{}') into new.hidden_from from (
    select u from public.hidden_people hp, unnest(hp.hidden_from) u
      where hp.household_id = new.household_id
        and hp.id in (select jsonb_array_elements_text(case when jsonb_typeof(new.data->'for') = 'array' then new.data->'for' else '[]'::jsonb end))
    union
    select u from unnest(new.hide_extra) u
      where u is distinct from new.created_by
        and exists (select 1 from public.household_members m where m.household_id = new.household_id and m.user_id = u)
  ) s;
  return new;
end; $$;

-- 3. Only the member who hid a person can change who it is hidden from, or remove it.
create or replace function private.hidden_people_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.household_id := old.household_id; new.id := old.id; new.created_by := old.created_by;
    if new.hidden_from is distinct from old.hidden_from and (select auth.uid()) is not null
       and (select auth.uid()) is distinct from old.created_by then
      raise exception 'Only the person who hid this can change who it is hidden from' using errcode = '42501';
    end if;
  end if;
  select coalesce(array_agg(distinct u), '{}') into new.hidden_from
    from unnest(new.hidden_from) u
    where exists (select 1 from public.household_members m where m.household_id = new.household_id and m.user_id = u);
  if cardinality(new.hidden_from) = 0 then raise exception 'hidden_from must name a member of this list'; end if;
  new.updated_at := now();
  return new;
end; $$;

drop policy if exists hp_delete on public.hidden_people;
create policy hp_delete on public.hidden_people for delete to authenticated
  using ((select private.sees(household_id, hidden_from)) and created_by = (select auth.uid()));
