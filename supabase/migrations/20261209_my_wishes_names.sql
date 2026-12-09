-- My wishes for parents (Dec 9). A parent's own entry was left out of list_names, so a parent could
-- never pick themselves to add a wish (Alex's case). Now everyone gets their own linked entry back by
-- name only. Everything else list_names returns is unchanged, and presents for them stay hidden.
create or replace function public.list_names(p_household uuid)
returns table(id text, name text, me boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, left(coalesce(p.data->>'name', ''), 60), coalesce(p.data->>'member' = (select auth.uid())::text, false)
  from public.people p
  where p.household_id = p_household and private.is_member(p_household)
    and not p.is_private
    and (not coalesce((select auth.uid()) = any(p.hidden_from), false)
         or p.data->>'member' = (select auth.uid())::text)
  order by 2;
$$;
grant execute on function public.list_names(uuid) to authenticated;

-- Checks: on every real list, each member gets back what they had, plus at most their own entry.
do $$
declare u record; n int; bad text := '';
begin
  for u in select hm.household_id, hm.user_id from public.household_members hm loop
    perform set_config('request.jwt.claims', json_build_object('sub', u.user_id, 'role', 'authenticated')::text, true);
    select count(*) into n from public.list_names(u.household_id) l
      where not l.me and l.id not in (
        select p.id from public.people p where p.household_id = u.household_id and not p.is_private
          and not coalesce(u.user_id = any(p.hidden_from), false));
    if n <> 0 then bad := bad || ' extra names for a member:' || n || ';'; end if;
    select count(*) into n from public.list_names(u.household_id) l where l.me
      and not exists (select 1 from public.people p where p.household_id = u.household_id and p.id = l.id
        and p.data->>'member' = u.user_id::text and not p.is_private);
    if n <> 0 then bad := bad || ' wrong own entry:' || n || ';'; end if;
  end loop;
  perform set_config('request.jwt.claims', '', true);
  if bad <> '' then raise exception 'My wishes names check failed:%', bad; end if;
end $$;
