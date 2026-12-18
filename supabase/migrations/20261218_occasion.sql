-- Groups under one occasion (Jake, Dec 18): each list can name its occasion (Christmas 2026, a birthday).
-- Lists you are on that share an occasion show their totals together under "All <occasion>", read only.
-- Who may set it: whoever runs the list (households_update policy, runs_list). Who may read it: members (households_select).
-- No existing list is changed: a list with no occasion shows under Christmas of the year it was made (worked out on the page).
-- Rollback: alter table public.households drop column if exists occasion;
alter table public.households add column if not exists occasion text
  check (occasion is null or (length(btrim(occasion)) between 1 and 60));
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='households' and column_name='occasion')
  then raise exception 'occasion column missing'; end if;
end $$;
