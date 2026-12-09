-- Review fixes for My wishes (Dec 9). Three rules, one change.
--
-- 1. Only you can link a person on a list to your own account, and only you can unlink yourself. Before, whoever
--    ran the list could link anyone to any account. Since a link decides what counts as a wish, relinking "Carol"
--    to Bob's account would have shown Bob's presents for Carol to everyone, Carol too. The app only ever links
--    you to yourself (setup, "Add me" and accepting an invite). In the person form, picking someone's account now
--    hides that person from them instead of linking; a link someone made for themselves stays as it is.
--    Accepting an invite no longer moves a person already linked to someone else on the list; you still join.
--    A person linked to someone who has left the list can be taken over.
-- 2. A Friends list can't be switched back to Family, through the app or otherwise: on a Family list Parents see
--    everyone's presents, so the switch would show every member's surprises.
-- 3. A wish is a present for the wisher alone. A present for yourself and someone else is an ordinary present,
--    seen by the usual rules, so a parent's present "for me and Finn" no longer shows to the other children.
--
-- Rollback: recreate private.people_link, private.link_person, private.households_guard and private.is_wish from
-- 20261209_my_wishes_photos.sql and the live definitions before this change.

-- 1. Linking -----------------------------------------------------------------------
-- A link someone else may replace: none, yours, or one to an account no longer on the list.
create or replace function private.link_free(hid uuid, m text, uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select m is null or m = uid::text
      or not exists (select 1 from public.household_members hm where hm.household_id = hid and hm.user_id::text = m);
$$;

create or replace function private.people_link() returns trigger
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); was text := case when tg_op = 'UPDATE' then old.data->>'member' end;
begin
  if uid is not null and new.data->>'member' is distinct from was
     and ((new.data->>'member' is not null and new.data->>'member' <> uid::text)
          or not private.link_free(new.household_id, was, uid)) then
    raise exception 'Only that person can link themselves to their account' using errcode = '42501';
  end if;
  return new;
end; $$;
drop trigger if exists people_link on public.people;
create trigger people_link before insert or update on public.people for each row execute function private.people_link();

create or replace function private.link_person(hid uuid, pid text, uid uuid) returns void
language sql security definer set search_path = '' as $$
  update public.people set data = jsonb_set(coalesce(data, '{}'), '{member}', to_jsonb(uid::text))
  where household_id = hid and id = pid and pid is not null and private.link_free(hid, data->>'member', uid);
$$;

-- 2. Friends stays Friends -----------------------------------------------------------
create or replace function private.households_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.created_by := old.created_by; new.id := old.id;
  if old.kind = 'friends' and new.kind is distinct from 'friends' then
    raise exception 'A Friends list can''t be switched to Family, because Parents would then see everyone''s presents' using errcode = '42501';
  end if;
  if (select auth.uid()) is not null and not private.is_owner(old.id) then
    if new.kind is distinct from old.kind then
      raise exception 'Only the list owner can change whether this is a family or friends list' using errcode = '42501';
    end if;
    if new.archived is distinct from old.archived then
      raise exception 'Only the list owner can archive this list or bring it back' using errcode = '42501';
    end if;
  end if;
  if old.archived and new.archived then
    raise exception 'This list is archived. Its owner can bring it back to make changes.' using errcode = '42501';
  end if;
  if jsonb_typeof(new.profile->'people') = 'array' and jsonb_array_length(new.profile->'people') > 0 then
    raise exception 'This copy of Checked Twice is out of date. Close the app and open it again.' using errcode = 'P0001';
  end if;
  new.profile := coalesce(new.profile, '{}') - 'people';
  return new;
end; $$;

-- 3. A wish is for the wisher alone ---------------------------------------------------
create or replace function private.is_wish(hid uuid, iid text, cb uuid, f jsonb) returns boolean
language sql stable security definer set search_path = '' as $$
  select jsonb_typeof(f) = 'array' and jsonb_array_length(f) = 1
     and exists (
       select 1 from public.people p
       where p.household_id = hid and p.id = f->>0
         and p.data->>'member' = coalesce(
               case when iid like 'w~%' then (select o.created_by from public.items o where o.household_id = hid and o.id = substr(iid, 3)) end,
               cb)::text);
$$;

-- 4. Checks, run inside this change. Any failure stops the whole change, so nothing is applied. Test rows are
--    made-up accounts and lists, removed at the end; no real list is changed.
do $$
declare
  fam uuid := gen_random_uuid(); fr uuid := gen_random_uuid();
  pa uuid := gen_random_uuid(); pb uuid := gen_random_uuid(); c1 uuid := gen_random_uuid(); c2 uuid := gen_random_uuid();
  fa uuid := gen_random_uuid(); fb uuid := gen_random_uuid(); fc uuid := gen_random_uuid(); gone uuid := gen_random_uuid();
  n int; m int; bad text := ''; u record; ok boolean;
begin
  begin
    insert into auth.users(id, instance_id, aud, role, email)
      select x, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ct-test-' || x || '@example.invalid'
      from unnest(array[pa, pb, c1, c2, fa, fb, fc, gone]) x;
    insert into public.households(id, name, created_by, kind) values (fam, 'Test family', pa, 'family'), (fr, 'Test friends', fa, 'friends');
    insert into public.household_members(household_id, user_id, role, kind) values
      (fam, pa, 'owner', 'parent'), (fam, pb, 'manager', 'parent'), (fam, c1, 'manager', 'child'), (fam, c2, 'manager', 'child'),
      (fr, fa, 'owner', 'parent'), (fr, fb, 'manager', 'parent'), (fr, fc, 'manager', 'parent');

    -- the owner makes everyone's entries, unlinked except their own, and can't link anyone else
    perform set_config('request.jwt.claims', json_build_object('sub', pa, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    begin
      insert into public.people(household_id, id, data) values (fam, 'zt-x', jsonb_build_object('name', 'X', 'member', gone)); get diagnostics n = row_count;
      if n <> 0 then bad := bad || ' owner linked someone else on insert;'; end if;
    exception when others then null; end;
    insert into public.people(household_id, id, data) values
      (fam, 'zt-pa', jsonb_build_object('name', 'Test A', 'member', pa)), (fam, 'zt-pb', '{"name":"Test B"}'),
      (fam, 'zt-c1', '{"name":"Test C1"}'), (fam, 'zt-c2', '{"name":"Test C2"}');
    execute 'reset role';
    -- children accept their invites (link_person runs as the one accepting)
    perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
    perform private.link_person(fam, 'zt-c1', c1);
    perform set_config('request.jwt.claims', json_build_object('sub', c2, 'role', 'authenticated')::text, true);
    perform private.link_person(fam, 'zt-c2', c2);
    -- an invite naming C1's entry, accepted by C2, leaves C1's link alone
    perform private.link_person(fam, 'zt-c1', c2);
    select count(*) into n from public.people where household_id = fam and id = 'zt-c1' and data->>'member' = c1::text;
    if n <> 1 then bad := bad || ' invite moved a linked person;'; end if;
    select count(*) into n from public.people where household_id = fam and id = 'zt-c2' and data->>'member' = c2::text;
    if n <> 1 then bad := bad || ' invite did not link;'; end if;

    -- the owner (a Parent) can't relink, link or unlink someone else
    perform set_config('request.jwt.claims', json_build_object('sub', pa, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    begin
      update public.people set data = data || jsonb_build_object('member', pa) where household_id = fam and id = 'zt-c1'; get diagnostics n = row_count;
      if n <> 0 then bad := bad || ' parent relinked a child to themselves;'; end if;
    exception when others then null; end;
    begin
      update public.people set data = data || jsonb_build_object('member', pb) where household_id = fam and id = 'zt-pb'; get diagnostics n = row_count;
      if n <> 0 then bad := bad || ' parent linked someone else;'; end if;
    exception when others then null; end;
    begin
      update public.people set data = data - 'member' where household_id = fam and id = 'zt-c1'; get diagnostics n = row_count;
      if n <> 0 then bad := bad || ' parent unlinked a child;'; end if;
    exception when others then null; end;
    -- editing a linked person's name still works
    update public.people set data = data || '{"name":"Test C1 renamed"}' where household_id = fam and id = 'zt-c1'; get diagnostics n = row_count;
    if n <> 1 then bad := bad || ' parent could not rename a linked person;'; end if;
    insert into public.items(household_id, id, data) values
      (fam, 'zt-wa', '{"name":"A wish","for":["zt-pa"]}'),
      (fam, 'zt-ja', '{"name":"A for A and C1","for":["zt-pa","zt-c1"]}'),
      (fam, 'zt-ga', '{"name":"A gift for C1","for":["zt-c1"]}');
    execute 'reset role';

    -- B adds themselves (Add me), linked to their own account
    perform set_config('request.jwt.claims', json_build_object('sub', pb, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    insert into public.people(household_id, id, data) values (fam, 'zt-pb2', jsonb_build_object('name', 'Test B', 'member', pb)); get diagnostics n = row_count;
    if n <> 1 then bad := bad || ' member could not add themselves;'; end if;
    execute 'reset role';

    -- C2 sees A's wish, not the joint present or the gift for C1
    perform set_config('request.jwt.claims', json_build_object('sub', c2, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    select count(*) into n from public.items where household_id = fam and id = 'zt-wa'; if n <> 1 then bad := bad || ' child lost A wish;'; end if;
    select count(*) into n from public.items where household_id = fam and id = 'zt-ja'; if n <> 0 then bad := bad || ' child sees joint present;'; end if;
    select count(*) into n from public.items where household_id = fam and id = 'zt-ga'; if n <> 0 then bad := bad || ' child sees gift for C1;'; end if;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    select count(*) into n from public.items where household_id = fam and id in ('zt-ja', 'zt-ga'); if n <> 0 then bad := bad || ' C1 sees a present for C1:' || n || ';'; end if;
    execute 'reset role';
    if private.is_wish(fam, 'zt-ja', pa, '["zt-pa","zt-c1"]') then bad := bad || ' joint present is a wish;'; end if;
    if not private.is_wish(fam, 'zt-wa', pa, '["zt-pa"]') then bad := bad || ' wish not a wish;'; end if;

    -- Friends: the owner can't relink a friend; a friend's wish shows, a present for a friend doesn't
    perform set_config('request.jwt.claims', json_build_object('sub', fa, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    insert into public.people(household_id, id, data) values (fr, 'zt-fa', jsonb_build_object('name', 'FA', 'member', fa)), (fr, 'zt-fb', '{"name":"FB"}'), (fr, 'zt-fc', '{"name":"FC"}');
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub', fb, 'role', 'authenticated')::text, true);
    perform private.link_person(fr, 'zt-fb', fb);
    perform set_config('request.jwt.claims', json_build_object('sub', fc, 'role', 'authenticated')::text, true);
    perform private.link_person(fr, 'zt-fc', fc);
    perform set_config('request.jwt.claims', json_build_object('sub', fa, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    begin
      update public.people set data = data || jsonb_build_object('member', fa) where household_id = fr and id = 'zt-fc'; get diagnostics n = row_count;
      if n <> 0 then bad := bad || ' friends owner relinked a friend;'; end if;
    exception when others then null; end;
    insert into public.items(household_id, id, data) values (fr, 'zt-fga', '{"name":"FA gift for FC","for":["zt-fc"]}'), (fr, 'zt-fwa', '{"name":"FA wish","for":["zt-fa"]}');
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub', fc, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    select count(*) into n from public.items where household_id = fr and id = 'zt-fga'; if n <> 0 then bad := bad || ' friend sees present for themselves;'; end if;
    select count(*) into n from public.items where household_id = fr and id = 'zt-fwa'; if n <> 1 then bad := bad || ' friend lost FA wish;'; end if;
    execute 'reset role';

    -- Friends can't go back to Family, even for the owner; Family can still become Friends
    perform set_config('request.jwt.claims', json_build_object('sub', fa, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    begin
      update public.households set kind = 'family' where id = fr; get diagnostics n = row_count;
      if n <> 0 then bad := bad || ' friends list switched to family;'; end if;
    exception when others then null; end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub', pa, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    update public.households set kind = 'friends' where id = fam; get diagnostics n = row_count;
    if n <> 1 then bad := bad || ' owner could not switch family to friends;'; end if;
    execute 'reset role';
    -- no switch through the server's own role either
    begin
      perform set_config('request.jwt.claims', '', true);
      update public.households set kind = 'family' where id = fr; get diagnostics n = row_count;
      if n <> 0 then bad := bad || ' friends list switched without a signed-in user;'; end if;
    exception when others then null; end;

    -- every real list: each member sees what the old rule showed, plus wishes, and nothing else
    for u in select hm.household_id, hm.user_id from public.household_members hm where hm.household_id not in (fam, fr) loop
      perform set_config('request.jwt.claims', json_build_object('sub', u.user_id, 'role', 'authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into n from public.items i where i.household_id = u.household_id
        and not private.item_ok(i.household_id, i.created_by, i.is_private, i.hidden_from, i.data->'for')
        and not private.is_wish(i.household_id, i.id, i.created_by, i.data->'for');
      select count(*) into m from public.items i where i.household_id = u.household_id
        and private.item_ok(i.household_id, i.created_by, i.is_private, i.hidden_from, i.data->'for');
      execute 'reset role';
      if n <> 0 then bad := bad || ' a real member sees a non-wish present:' || n || ';'; end if;
      perform set_config('request.jwt.claims', json_build_object('sub', u.user_id, 'role', 'authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into n from public.items i where i.household_id = u.household_id;
      execute 'reset role';
      if n < m then bad := bad || ' a real member lost presents:' || (m - n) || ';'; end if;
    end loop;

    raise exception 'CT_CHECK_DONE';
  exception when others then
    if sqlerrm <> 'CT_CHECK_DONE' then raise exception 'Check could not run: %', sqlerrm; end if;
  end;
  perform set_config('request.jwt.claims', '', true);
  if bad <> '' then raise exception 'Checks failed, nothing applied:%', bad; end if;
end $$;
