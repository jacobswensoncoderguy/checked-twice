-- Receipt photos open only for the person who saved them (coordinator, Dec 24: a receipt saved to one present opened for
-- anyone who could see that present, and the photo can show other presents on the same receipt: ones hidden from them,
-- meant for them, or 18+). The app never knows everything a photo shows, so the rule is the uploader alone.
-- Covers receipts already saved (storage keeps who saved each file in owner_id). Removing a receipt still follows the
-- present (deleting a present takes its receipts), so only reading and replacing change.
-- Rollback: supabase/rollback/20261230_receipt_owner.sql
drop policy if exists receipts_select on storage.objects;
create policy receipts_select on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and private.receipt_ok(name) and owner_id = (select auth.uid())::text);
drop policy if exists receipts_update on storage.objects;
create policy receipts_update on storage.objects for update to authenticated
  using (bucket_id = 'receipts' and private.receipt_ok(name) and owner_id = (select auth.uid())::text)
  with check (bucket_id = 'receipts' and private.receipt_ok(name) and owner_id = (select auth.uid())::text);
-- a deleted present's receipt can be read back for 7 days (to put it back): also only by the person who saved it
drop policy if exists files_gone_select on storage.objects;
create policy files_gone_select on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[2] = 'shared' and (select private.file_gone(objects.name))
         and owner_id = (select auth.uid())::text);
