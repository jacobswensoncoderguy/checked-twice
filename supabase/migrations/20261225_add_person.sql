-- Add a person from "Answer an order" (Jake, Dec 23, Figma add-person option 1): who can see a new person's list, whether
-- they see their own, and who can see yours.
--
-- 1. "Can see their own list" (data.own, off unless set). Off is how it works today: the person linked to your account,
--    and the presents others add for it, never show to you. On, the person and those presents show to them by the usual
--    list rules. Only whoever added the person may change it, and never the person themselves, so nobody can uncover
--    their own surprises.
-- 2. Your own entry: you can't read or change the row linked to you, because it carries other people's surprises for you.
--    my_entry_hides reads, and set_my_entry_hides sets, only which members it is hidden from, through the usual hide
--    rules (hide_guard still keeps a hide another member set).
--
-- Rollback: create or replace private.my_entry and the people_select policy as in 20261209_parent_full_control.sql (without
-- the own test), drop trigger people_own on public.people, and drop functions private.people_own,
-- public.my_entry_hides and public.set_my_entry_hides.

create or replace function private.my_entry(hid uuid, f jsonb) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.people p
    where p.household_id = hid and p.data->>'member' = (select auth.uid())::text
      and coalesce(p.data->>'own', '') <> 'true'
      and p.id in (select jsonb_array_elements_text(case when jsonb_typeof(f) = 'array' then f else '[]' end)));
$$;

drop policy if exists people_select on public.people;
create policy people_select on public.people for select using (
  (select private.can_see(household_id, created_by, is_private, hidden_from))
  and not coalesce(data->>'member' = (select auth.uid())::text and coalesce(data->>'own', '') <> 'true', false));

create or replace function private.people_own() returns trigger
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is not null
     and (coalesce(new.data->>'own', '') = 'true') is distinct from (tg_op = 'UPDATE' and coalesce(old.data->>'own', '') = 'true')
     and ((tg_op = 'UPDATE' and uid is distinct from old.created_by) or new.data->>'member' = uid::text) then
    raise exception 'Only the person who added them can change whether they see their own list' using errcode = '42501';
  end if;
  return new;
end; $$;
drop trigger if exists people_own on public.people;
create trigger people_own before insert or update on public.people for each row execute function private.people_own();

create or replace function public.my_entry_hides(p_household uuid) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select p.hidden_from from public.people p
  where p.household_id = p_household and private.is_member(p_household) and p.data->>'member' = (select auth.uid())::text
  limit 1;
$$;

create or replace function public.set_my_entry_hides(p_household uuid, p_hide uuid[]) returns text
language plpgsql security definer set search_path = '' as $$
declare pid text; h jsonb; nh jsonb := '{}'; k uuid;
begin
  if not private.is_member(p_household) then return null; end if;
  select id, hides into pid, h from public.people where household_id = p_household and data->>'member' = (select auth.uid())::text limit 1;
  if pid is null then return null; end if;
  foreach k in array coalesce(p_hide, '{}') loop
    nh := nh || jsonb_build_object(k::text, coalesce(h->k::text, to_jsonb((select auth.uid())::text)));
  end loop;
  update public.people set hides = nh where household_id = p_household and id = pid;
  return pid;
end; $$;

revoke all on function public.my_entry_hides(uuid) from public, anon;
revoke all on function public.set_my_entry_hides(uuid, uuid[]) from public, anon;
grant execute on function public.my_entry_hides(uuid) to authenticated;
grant execute on function public.set_my_entry_hides(uuid, uuid[]) to authenticated;
