-- Puts back the receipt rules from before 20261230 (a shared receipt opens for anyone who can see its present).
drop policy if exists receipts_select on storage.objects;
create policy receipts_select on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and private.receipt_ok(name));
drop policy if exists receipts_update on storage.objects;
create policy receipts_update on storage.objects for update to authenticated
  using (bucket_id = 'receipts' and private.receipt_ok(name)) with check (bucket_id = 'receipts' and private.receipt_ok(name));
drop policy if exists files_gone_select on storage.objects;
create policy files_gone_select on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[2] = 'shared' and (select private.file_gone(objects.name)));
