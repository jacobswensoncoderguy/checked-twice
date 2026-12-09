-- My wishes, photos, and files that go with a present deleted forever (Jake, Dec 9).
--
-- Why: Alex's family couldn't see his wish list. A member's own entry is hidden from them, so he couldn't file a
-- wish under his own name, and a Child (or anyone on a Friends list) saw only what they added themselves.
-- Jake: "Whatever you fix for Alex has to be fixed for ALL", so this is a rule for every list, not a data change.
--
-- 1. A wish is a present a member adds for the entry linked to their own account. Everyone on the list sees it,
--    Children and Friends included, unless the wisher made it "only me" or hid it from someone. A bought mark on a
--    wish (its copy, id "w~" + the wish's id) is seen the same way, so nobody buys it twice. The wisher still
--    never sees the copy or anything else others add for them. Changing or removing someone else's wish is
--    unchanged: only Parents can, and the wish itself never shows it was bought.
-- 2. Only you, or whoever runs the list, can link an entry to your account, since a link now decides what others see.
-- 3. Photos: one photo per present in the private "photos" bucket at <list id>/<present id>.<ext>. Whoever sees the
--    present sees its photo; whoever can change the present can change its photo.
-- 4. A present deleted forever leaves a record for 7 days, so whoever could change it can still remove its photo
--    and shared receipt pictures afterwards. The app removes the present first and its files second, so a refused
--    delete no longer loses the pictures.
--
-- Rollback: drop policy items_select and recreate it with private.item_ok(household_id, created_by, is_private,
-- hidden_from, data->'for'); drop the people_link trigger, the storage policies named photos_* and files_gone_*,
-- the items_gone trigger and table. The photos bucket can stay empty.

-- 1. Wishes ----------------------------------------------------------------------
create or replace function private.is_wish(hid uuid, iid text, cb uuid, f jsonb) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.people p
    where p.household_id = hid
      and p.id in (select jsonb_array_elements_text(case when jsonb_typeof(f) = 'array' then f else '[]' end))
      and p.data->>'member' = coalesce(
            case when iid like 'w~%' then (select o.created_by from public.items o where o.household_id = hid and o.id = substr(iid, 3)) end,
            cb)::text);
$$;

-- Who sees a present: the rule before (private.item_ok), or it's a wish (or a wish's bought mark) that isn't
-- "only me", hidden from you, about someone hidden from you, or about you.
create or replace function private.item_seen(hid uuid, iid text, cb uuid, priv boolean, hf uuid[], f jsonb) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.item_ok(hid, cb, priv, hf, f)
      or (private.is_member(hid) and not priv
          and not coalesce((select auth.uid()) = any(hf), false)
          and not coalesce((select auth.uid()) = any(private.people_block(hid, f)), false)
          and not private.my_entry(hid, f)
          and private.is_wish(hid, iid, cb, f));
$$;

drop policy if exists items_select on public.items;
create policy items_select on public.items for select
  using ((select private.item_seen(household_id, id, created_by, is_private, hidden_from, data->'for')));

-- 2. Links to accounts --------------------------------------------------------------
create or replace function private.people_link() returns trigger
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is not null
     and new.data->>'member' is distinct from (case when tg_op = 'UPDATE' then old.data->>'member' end)
     and new.data->>'member' is not null
     and new.data->>'member' is distinct from uid::text
     and not private.runs_list(new.household_id) then
    raise exception 'Only that member, or whoever runs the list, can link this person to their account' using errcode = '42501';
  end if;
  return new;
end; $$;
drop trigger if exists people_link on public.people;
create trigger people_link before insert or update on public.people for each row execute function private.people_link();

-- 4. A short record of presents deleted forever (before 3, which uses it) ------------------
create table if not exists private.items_gone (
  household_id uuid not null, id text not null, created_by uuid, is_private boolean not null default false,
  hidden_from uuid[] not null default '{}', f jsonb, gone_at timestamptz not null default now(),
  primary key (household_id, id));
revoke all on private.items_gone from public, anon, authenticated;

create or replace function private.items_gone_add() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.items_gone (household_id, id, created_by, is_private, hidden_from, f)
    values (old.household_id, old.id, old.created_by, old.is_private, old.hidden_from, old.data->'for')
    on conflict (household_id, id) do update set created_by = excluded.created_by, is_private = excluded.is_private,
      hidden_from = excluded.hidden_from, f = excluded.f, gone_at = now();
  delete from private.items_gone where gone_at < now() - interval '7 days';
  return old;
end; $$;
drop trigger if exists items_gone on public.items;
create trigger items_gone after delete on public.items for each row execute function private.items_gone_add();

-- 3. Photos ------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 524288, array['image/jpeg', 'image/webp', 'image/png'])
on conflict (id) do nothing;

-- The present a file belongs to: <list id>/<present id>.<ext> (photos) or <list id>/shared/<present id>.<...> (receipts).
create or replace function private.file_item(p_name text, edit boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((storage.foldername(p_name))[1] ~ '^[0-9a-f-]{36}$', false)
     and exists (select 1 from public.items i
       where i.household_id = ((storage.foldername(p_name))[1])::uuid and i.id = split_part(storage.filename(p_name), '.', 1)
         and case when edit then private.item_ok(i.household_id, i.created_by, i.is_private, i.hidden_from, i.data->'for')
                  else private.item_seen(i.household_id, i.id, i.created_by, i.is_private, i.hidden_from, i.data->'for') end);
$$;

-- A file whose present was deleted forever in the last 7 days, for whoever could have changed that present.
create or replace function private.file_gone(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((storage.foldername(p_name))[1] ~ '^[0-9a-f-]{36}$', false)
     and not exists (select 1 from public.items i
       where i.household_id = ((storage.foldername(p_name))[1])::uuid and i.id = split_part(storage.filename(p_name), '.', 1))
     and exists (select 1 from private.items_gone g
       where g.household_id = ((storage.foldername(p_name))[1])::uuid and g.id = split_part(storage.filename(p_name), '.', 1)
         and g.gone_at > now() - interval '7 days'
         and private.item_ok(g.household_id, g.created_by, g.is_private, g.hidden_from, g.f));
$$;

drop policy if exists photos_select on storage.objects;
drop policy if exists photos_insert on storage.objects;
drop policy if exists photos_update on storage.objects;
drop policy if exists photos_delete on storage.objects;
create policy photos_select on storage.objects for select to authenticated
  using (bucket_id = 'photos' and array_length(storage.foldername(name), 1) = 1
         and ((select private.file_item(name, false)) or (select private.file_gone(name))));
create policy photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and array_length(storage.foldername(name), 1) = 1 and (select private.file_item(name, true)));
create policy photos_update on storage.objects for update to authenticated
  using (bucket_id = 'photos' and array_length(storage.foldername(name), 1) = 1 and (select private.file_item(name, true)))
  with check (bucket_id = 'photos' and array_length(storage.foldername(name), 1) = 1 and (select private.file_item(name, true)));
create policy photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and array_length(storage.foldername(name), 1) = 1
         and ((select private.file_item(name, true)) or (select private.file_gone(name))));

-- 4b. Shared receipt pictures of a present deleted forever can be removed afterwards.
drop policy if exists files_gone_select on storage.objects;
drop policy if exists files_gone_delete on storage.objects;
create policy files_gone_select on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[2] = 'shared' and (select private.file_gone(name)));
create policy files_gone_delete on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[2] = 'shared' and (select private.file_gone(name)));

-- 5. Checks, run inside this change. Any failure stops the whole change, so nothing is applied. Test rows are
--    made-up accounts and lists, removed at the end; no real list is changed.
do $$
declare
  jh uuid := '4fe0303b-d084-4fb0-bd97-213a0f2f8445';
  fam uuid := gen_random_uuid(); fr uuid := gen_random_uuid();
  pa uuid := gen_random_uuid(); pb uuid := gen_random_uuid(); c1 uuid := gen_random_uuid(); c2 uuid := gen_random_uuid();
  fa uuid := gen_random_uuid(); fb uuid := gen_random_uuid(); out uuid := gen_random_uuid();
  n int; m int; bad text := ''; u record;
begin
  begin
    insert into auth.users(id, instance_id, aud, role, email) values
      (pa, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ct-test-pa@example.invalid'),
      (pb, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ct-test-pb@example.invalid'),
      (c1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ct-test-c1@example.invalid'),
      (c2, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ct-test-c2@example.invalid'),
      (fa, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ct-test-fa@example.invalid'),
      (fb, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ct-test-fb@example.invalid'),
      (out, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ct-test-out@example.invalid');
    insert into public.households(id, name, created_by, kind) values (fam, 'Test family', pa, 'family'), (fr, 'Test friends', fa, 'friends');
    insert into public.household_members(household_id, user_id, role, kind) values
      (fam, pa, 'owner', 'parent'), (fam, pb, 'manager', 'parent'), (fam, c1, 'manager', 'child'), (fam, c2, 'manager', 'child'),
      (fr, fa, 'owner', 'parent'), (fr, fb, 'manager', 'parent');

    -- the owner makes everyone's entries, linking the children (as an invite would)
    perform set_config('request.jwt.claims', json_build_object('sub', pa, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    insert into public.people(household_id, id, data) values
      (fam, 'zt-pa', jsonb_build_object('name', 'Test A', 'member', pa)), (fam, 'zt-pb', '{"name":"Test B"}'),
      (fam, 'zt-c1', jsonb_build_object('name', 'Test C1', 'member', c1)), (fam, 'zt-c2', jsonb_build_object('name', 'Test C2', 'member', c2));
    insert into public.items(household_id, id, data) values
      (fam, 'zt-wa', '{"name":"A wish","for":["zt-pa"]}'),
      (fam, 'zt-wa-only', '{"name":"A only me","for":["zt-pa"]}'),
      (fam, 'zt-ga', '{"name":"A gift for C1","for":["zt-c1"]}');
    update public.items set is_private = true where household_id = fam and id = 'zt-wa-only';
    execute 'reset role';

    -- B links their own new entry (My wishes for someone not linked yet), adds a wish and a surprise for A
    perform set_config('request.jwt.claims', json_build_object('sub', pb, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    insert into public.people(household_id, id, data) values (fam, 'zt-pb2', jsonb_build_object('name', 'Test B me', 'member', pb));
    insert into public.items(household_id, id, data) values (fam, 'zt-wb', '{"name":"B wish","for":["zt-pb2"]}'),
      (fam, 'zt-sa', '{"name":"B surprise for A","for":["zt-pa"]}');
    -- B buys A's wish on a copy
    insert into public.items(household_id, id, data) values (fam, 'w~zt-wa', '{"name":"A wish","for":["zt-pa"],"wish":"zt-wa","d":"got"}');
    execute 'reset role';

    -- C1 (child) adds a wish, can't link someone else, can't change A's wish or B's copy
    perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    insert into public.items(household_id, id, data) values (fam, 'zt-w1', '{"name":"C1 wish","for":["zt-c1"]}');
    begin
      insert into public.people(household_id, id, data) values (fam, 'zt-bad2', jsonb_build_object('name', 'Y', 'member', c2));
      bad := bad || ' child linked another member;';
    exception when others then null;
    end;
    select count(*) into n from public.items where household_id = fam and id = 'zt-wa'; if n <> 1 then bad := bad || ' child sees A wish:' || n || ';'; end if;
    select count(*) into n from public.items where household_id = fam and id = 'w~zt-wa'; if n <> 1 then bad := bad || ' child sees bought mark:' || n || ';'; end if;
    select count(*) into n from public.items where household_id = fam and id = 'zt-wb'; if n <> 1 then bad := bad || ' child sees B wish:' || n || ';'; end if;
    select count(*) into n from public.items where household_id = fam and id = 'zt-wa-only'; if n <> 0 then bad := bad || ' child sees only-me wish;'; end if;
    select count(*) into n from public.items where household_id = fam and id = 'zt-sa'; if n <> 0 then bad := bad || ' child sees B surprise;'; end if;
    select count(*) into n from public.items where household_id = fam and id = 'zt-ga'; if n <> 0 then bad := bad || ' child sees gift for self;'; end if;
    update public.items set data = data || '{"d":"got"}' where household_id = fam and id = 'zt-wa'; get diagnostics n = row_count;
    if n <> 0 then bad := bad || ' child changed A wish;'; end if;
    update public.items set data = data || '{"d":"will"}' where household_id = fam and id = 'w~zt-wa'; get diagnostics n = row_count;
    if n <> 0 then bad := bad || ' child changed B bought mark;'; end if;
    delete from public.items where household_id = fam and id = 'zt-wa'; get diagnostics n = row_count;
    if n <> 0 then bad := bad || ' child deleted A wish;'; end if;
    -- photos: C1 sees A's wish photo, can't change it; changes their own
    if not private.file_item(fam::text || '/zt-wa.jpg', false) then bad := bad || ' child cannot see A wish photo;'; end if;
    if private.file_item(fam::text || '/zt-wa.jpg', true) then bad := bad || ' child can change A wish photo;'; end if;
    if not private.file_item(fam::text || '/zt-w1.jpg', true) then bad := bad || ' child cannot change own photo;'; end if;
    if private.file_item(fam::text || '/zt-ga.jpg', false) then bad := bad || ' child sees photo of gift for self;'; end if;
    execute 'reset role';

    -- C2 (sibling) sees C1's wish but not the gift for C1
    perform set_config('request.jwt.claims', json_build_object('sub', c2, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    select count(*) into n from public.items where household_id = fam and id = 'zt-w1'; if n <> 1 then bad := bad || ' sibling sees C1 wish:' || n || ';'; end if;
    select count(*) into n from public.items where household_id = fam and id = 'zt-ga'; if n <> 0 then bad := bad || ' sibling sees gift for C1;'; end if;
    execute 'reset role';

    -- A (the wisher) never sees the bought mark or B's surprise; A hides the wish from C1, and C1 loses it
    perform set_config('request.jwt.claims', json_build_object('sub', pa, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    select count(*) into n from public.items where household_id = fam and id in ('w~zt-wa', 'zt-sa'); if n <> 0 then bad := bad || ' wisher sees bought mark or surprise:' || n || ';'; end if;
    select count(*) into n from public.items where household_id = fam and id = 'zt-wa'; if n <> 1 then bad := bad || ' wisher lost own wish;'; end if;
    update public.items set hides = jsonb_build_object(c1::text, pa::text) where household_id = fam and id = 'zt-wa';
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    select count(*) into n from public.items where household_id = fam and id in ('zt-wa', 'w~zt-wa'); if n <> 0 then bad := bad || ' hidden wish still seen by C1:' || n || ';'; end if;
    execute 'reset role';

    -- an outsider sees nothing and can't touch files
    perform set_config('request.jwt.claims', json_build_object('sub', out, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    select count(*) into n from public.items where household_id in (fam, fr); if n <> 0 then bad := bad || ' outsider sees presents;'; end if;
    if private.file_item(fam::text || '/zt-wb.jpg', false) then bad := bad || ' outsider sees a photo;'; end if;
    execute 'reset role';

    -- deleted forever: B deletes their wish; B can still remove its files, C1 and the outsider can't
    perform set_config('request.jwt.claims', json_build_object('sub', pb, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    delete from public.items where household_id = fam and id = 'zt-wb'; get diagnostics n = row_count;
    if n <> 1 then bad := bad || ' B could not delete own wish;'; end if;
    if not private.file_gone(fam::text || '/zt-wb.jpg') then bad := bad || ' B cannot remove photo after delete;'; end if;
    if not private.file_gone(fam::text || '/shared/zt-wb.0.jpg') then bad := bad || ' B cannot remove receipt after delete;'; end if;
    if private.file_gone(fam::text || '/zt-w1.jpg') then bad := bad || ' file_gone true for a present that exists;'; end if;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    if private.file_gone(fam::text || '/zt-wb.jpg') then bad := bad || ' child can remove B photo after delete;'; end if;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub', out, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    if private.file_gone(fam::text || '/zt-wb.jpg') then bad := bad || ' outsider can remove photo after delete;'; end if;
    execute 'reset role';

    -- Friends list: FA's wish shows to FB; FA's present for FB doesn't; FB's surprise for FA hides from FA
    perform set_config('request.jwt.claims', json_build_object('sub', fa, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    insert into public.people(household_id, id, data) values (fr, 'zt-fa', jsonb_build_object('name', 'FA', 'member', fa)), (fr, 'zt-fb', jsonb_build_object('name', 'FB', 'member', fb));
    insert into public.items(household_id, id, data) values (fr, 'zt-fwa', '{"name":"FA wish","for":["zt-fa"]}'), (fr, 'zt-fga', '{"name":"FA gift for FB","for":["zt-fb"]}');
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub', fb, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    select count(*) into n from public.items where household_id = fr and id = 'zt-fwa'; if n <> 1 then bad := bad || ' friend sees FA wish:' || n || ';'; end if;
    select count(*) into n from public.items where household_id = fr and id = 'zt-fga'; if n <> 0 then bad := bad || ' friend sees gift for self;'; end if;
    select count(*) into n from public.list_names(fr) where me; if n <> 1 then bad := bad || ' friend list_names me:' || n || ';'; end if;
    insert into public.items(household_id, id, data) values (fr, 'zt-fsb', '{"name":"FB surprise","for":["zt-fa"]}');
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub', fa, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    select count(*) into n from public.items where household_id = fr and id = 'zt-fsb'; if n <> 0 then bad := bad || ' FA sees surprise;'; end if;
    execute 'reset role';

    -- every real list: each member sees exactly what they saw before, plus wishes and their bought marks
    for u in select hm.household_id, hm.user_id from public.household_members hm where hm.household_id not in (fam, fr) loop
      perform set_config('request.jwt.claims', json_build_object('sub', u.user_id, 'role', 'authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into n from public.items i where i.household_id = u.household_id
        and not private.item_ok(i.household_id, i.created_by, i.is_private, i.hidden_from, i.data->'for')
        and not private.is_wish(i.household_id, i.id, i.created_by, i.data->'for');
      select count(*) into m from public.items i where i.household_id = u.household_id
        and private.item_ok(i.household_id, i.created_by, i.is_private, i.hidden_from, i.data->'for');
      execute 'reset role';
      if n <> 0 then bad := bad || ' a real member gained a non-wish present:' || n || ';'; end if;
      perform set_config('request.jwt.claims', json_build_object('sub', u.user_id, 'role', 'authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into n from public.items i where i.household_id = u.household_id;
      execute 'reset role';
      if n < m then bad := bad || ' a real member lost presents:' || (m - n) || ';'; end if;
    end loop;
    -- Jake's list has no wishes yet, so nothing changes there
    for u in select hm.user_id from public.household_members hm where hm.household_id = jh loop
      perform set_config('request.jwt.claims', json_build_object('sub', u.user_id, 'role', 'authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into n from public.items i where i.household_id = jh;
      select count(*) into m from public.items i where i.household_id = jh
        and private.item_ok(i.household_id, i.created_by, i.is_private, i.hidden_from, i.data->'for');
      execute 'reset role';
      if n <> m then bad := bad || ' Jake list count changed for a member:' || m || '->' || n || ';'; end if;
    end loop;

    raise exception 'CT_CHECK_DONE';
  exception when others then
    if sqlerrm <> 'CT_CHECK_DONE' then raise exception 'Check could not run: %', sqlerrm; end if;
  end;
  perform set_config('request.jwt.claims', '', true);
  if bad <> '' then raise exception 'Checks failed, nothing applied:%', bad; end if;
end $$;
