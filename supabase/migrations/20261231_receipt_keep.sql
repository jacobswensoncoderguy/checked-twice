-- Receipts saved by someone else, so the app can keep them with their saver (coordinator, Dec 24, after 20261230):
-- given receipt file names on a list the caller belongs to, returns the ones that exist and were saved by someone else.
-- Says only that such a file exists, never its picture. Moving a present to another list uses it so another member's
-- receipt photo isn't left behind and lost. Rollback: supabase/rollback/20261231_receipt_keep.sql
create or replace function public.receipts_of_others(p_names text[]) returns text[]
language sql stable security definer set search_path to '' as $$
  select coalesce(array_agg(o.name order by o.name), '{}') from storage.objects o
   where o.bucket_id = 'receipts' and o.name = any(coalesce(p_names[1:50], '{}')) and private.receipt_ok(o.name)
     and o.owner_id is distinct from (select auth.uid())::text;
$$;
revoke all on function public.receipts_of_others(text[]) from public, anon;
grant execute on function public.receipts_of_others(text[]) to authenticated;
