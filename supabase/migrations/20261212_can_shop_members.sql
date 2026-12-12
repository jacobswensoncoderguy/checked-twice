-- Jake (Dec 11, 1:05 PM): "I'm going out shopping" is for every member, not only the owner and listed shoppers.
-- Any signed-in account that belongs to a list may use it. Each search still counts against the per-person and whole-app daily caps (price_take).
create or replace function public.can_shop() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_app_admin()
    or exists (select 1 from public.household_members where user_id = (select auth.uid()))
    or exists (select 1 from private.shoppers where user_id = (select auth.uid()));
$$;
revoke all on function public.can_shop() from public, anon;
grant execute on function public.can_shop() to authenticated;
