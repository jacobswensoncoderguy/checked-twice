-- Who may use "I'm going out shopping": the app owner, plus the accounts listed in private.shoppers.
-- Rows are added by hand in the dashboard (no account ids in this public repo).
create table if not exists private.shoppers (user_id uuid primary key references auth.users(id) on delete cascade);
revoke all on private.shoppers from public, anon, authenticated;
create or replace function public.can_shop() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_app_admin() or exists (select 1 from private.shoppers where user_id = (select auth.uid()));
$$;
revoke all on function public.can_shop() from public, anon;
grant execute on function public.can_shop() to authenticated;
