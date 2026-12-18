-- Gift exchange lists (Jake, Dec 18: "Build it", in neutral words, not only Secret Santa).
-- A third list type, kind 'exchange'. It works like a Friends list (the owner runs it, everyone else is equal), except
-- for what people can read:
--   * a member reads their own items, and once they have drawn, the wishes of the person they drew. Nothing else:
--     not other people's wishes, not who drew whom, not who bought what.
--   * whoever runs the list reads their own items and everyone's wishes, never the copies buyers make when they mark a
--     wish bought (those copies would show who is buying for whom), and never the pairs.
--   * public.ex_state tells a member who they drew and whether someone got them something (no item, no buyer), and tells
--     whoever runs the list how many people have bought (a count only).
-- Family and Friends lists keep the exact rules they had: the new rule only runs when the list's kind is 'exchange'.
--
-- Rollback: recreate private.item_seen, private.runs_list, private.create_household and private.households_guard from
-- 20261209_my_wishes_photos.sql, 20261211_secret_santa.sql and the live definitions noted in the builder notes; drop
-- private.ex_match, private.ex_wish, private.ex_seen and public.ex_state; put the households_kind check back to
-- ('family','friends') after any exchange lists are archived or switched.

alter table public.households drop constraint if exists households_kind;
alter table public.households add constraint households_kind check (kind in ('family', 'friends', 'exchange'));

create or replace function private.create_household(p_name text default 'Our family', p_kind text default 'family')
returns uuid language plpgsql security definer set search_path to '' as $function$
declare uid uuid := auth.uid(); hid uuid; n int;
begin
  if uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if p_kind not in ('family', 'friends', 'exchange') then raise exception 'A list is family, friends or a gift exchange' using errcode = '22023'; end if;
  select count(*) into n from public.household_members m join public.households h on h.id = m.household_id
   where m.user_id = uid and not h.archived;
  if n >= 10 then raise exception 'You have 10 open lists. Archive one to start another.'; end if;
  insert into public.households(name, created_by, kind) values (coalesce(nullif(trim(p_name),''),'Our family'), uid, p_kind) returning id into hid;
  insert into public.household_members(household_id, user_id, role, display_name)
    values (hid, uid, 'owner', (select email from auth.users where id = uid));
  return hid;
end; $function$;

create or replace function private.households_guard() returns trigger language plpgsql set search_path to '' as $function$
begin
  new.created_by := old.created_by; new.id := old.id;
  if old.kind = 'friends' and new.kind is distinct from 'friends' then
    raise exception 'A Friends list can''t be switched to Family, because Parents would then see everyone''s presents' using errcode = '42501';
  end if;
  if (old.kind = 'exchange') is distinct from (new.kind = 'exchange') then
    raise exception 'A gift exchange list can''t be switched to another kind of list, or back' using errcode = '42501';
  end if;
  if (select auth.uid()) is not null and not private.is_owner(old.id) then
    if new.kind is distinct from old.kind then
      raise exception 'Only the list owner can change whether this is a family or friends list' using errcode = '42501';
    end if;
    if new.archived is distinct from old.archived then
      raise exception 'Only the list owner can archive this list or bring it back' using errcode = '42501';
    end if;
    if new.bday_for is distinct from old.bday_for or new.bday_user is distinct from old.bday_user then
      raise exception 'Only the list owner can change who this birthday list is for' using errcode = '42501';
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
end; $function$;

create or replace function private.runs_list(hid uuid) returns boolean language sql stable security definer set search_path to '' as $function$
  select private.is_parent(hid)
      or (private.is_owner(hid) and exists(select 1 from public.households h where h.id = hid and h.kind in ('friends', 'exchange')));
$function$;

-- the person the caller drew on this list, or null
create or replace function private.ex_match(hid uuid) returns text language sql stable security definer set search_path to '' as $function$
  select s.gets from private.ss s join public.people p on p.household_id = s.household_id and p.id = s.person
   where s.household_id = hid and p.data->>'member' = (select auth.uid())::text and s.gets is not null limit 1;
$function$;

-- a wish on an exchange list: one person's own entry, added by that person (or by the list's owner for someone with no
-- account yet), and not a buyer's copy
create or replace function private.ex_wish(hid uuid, iid text, cb uuid, f jsonb) returns boolean language sql stable security definer set search_path to '' as $function$
  select iid not like 'w~%' and jsonb_typeof(f) = 'array' and jsonb_array_length(f) = 1 and exists (
    select 1 from public.people p where p.household_id = hid and p.id = f->>0
      and (coalesce(p.data->>'member', '') = cb::text
           or (coalesce(p.data->>'member', '') = '' and exists (select 1 from public.household_members m where m.household_id = hid and m.user_id = cb and m.role = 'owner'))));
$function$;

create or replace function private.ex_seen(hid uuid, iid text, cb uuid, priv boolean, hf uuid[], f jsonb) returns boolean language sql stable security definer set search_path to '' as $function$
  select private.is_member(hid) and (cb = (select auth.uid())
    or (not priv and not coalesce((select auth.uid()) = any(hf), false) and private.ex_wish(hid, iid, cb, f)
        and (private.runs_list(hid) or f->>0 = private.ex_match(hid))));
$function$;

create or replace function private.item_seen(hid uuid, iid text, cb uuid, priv boolean, hf uuid[], f jsonb) returns boolean language sql stable security definer set search_path to '' as $function$
  select case when exists (select 1 from public.households h where h.id = hid and h.kind = 'exchange')
    then private.ex_seen(hid, iid, cb, priv, hf, f)
    else private.item_ok(hid, cb, priv, hf, f)
      or (private.is_member(hid) and not priv
          and not coalesce((select auth.uid()) = any(hf), false)
          and not coalesce((select auth.uid()) = any(private.people_block(hid, f)), false)
          and not private.my_entry(hid, f)
          and private.is_wish(hid, iid, cb, f)) end;
$function$;

-- what the page shows on an exchange list: who you drew, whether someone got you something, and (for whoever runs the
-- list) how many people have bought. Never a pair, an item or a buyer.
create or replace function public.ex_state(p_household uuid) returns jsonb language sql stable security definer set search_path to '' as $function$
  with me as (select p.id from public.people p where p.household_id = p_household and p.data->>'member' = (select auth.uid())::text limit 1),
  b as (select s.gets from private.ss s where s.household_id = p_household and s.gets is not null and exists (
    select 1 from public.items i where i.household_id = p_household and jsonb_typeof(i.data->'for') = 'array' and i.data->'for' ? s.gets
      and coalesce(nullif(i.data->'got', 'null'::jsonb), '{}'::jsonb) <> '{}'::jsonb
      and i.created_by::text is distinct from (select p.data->>'member' from public.people p where p.household_id = p_household and p.id = s.gets)))
  select case when private.is_member(p_household) and exists (select 1 from public.households h where h.id = p_household and h.kind = 'exchange') then jsonb_build_object(
    'match', private.ex_match(p_household),
    'got', exists (select 1 from b where b.gets = (select id from me)),
    'bought', case when private.runs_list(p_household) then (select count(*) from b) end,
    'total', case when private.runs_list(p_household) then (select count(*) from private.ss s where s.household_id = p_household) end) end;
$function$;
revoke all on function public.ex_state(uuid) from public, anon;
grant execute on function public.ex_state(uuid) to authenticated;
grant execute on function public.ex_state(uuid) to service_role;

-- Self-check with made-up accounts (rolled back): an owner and 2 members on an exchange list, plus one person with no
-- account. Each member tries to read other people's wishes, the pairs and who bought; the owner tries to read the pairs
-- and the buyers' copies. A Friends list is checked to still show everyone's wishes.
do $$
declare ex uuid := gen_random_uuid(); fr uuid := gen_random_uuid(); po uuid := gen_random_uuid(); pa uuid := gen_random_uuid(); pb uuid := gen_random_uuid();
  bad text := ''; g text; ga text; gb text; n int; j jsonb; mine text; who text;
begin
  begin
    insert into auth.users(id, instance_id, aud, role, email)
      select x, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ct-test-' || x || '@example.invalid' from unnest(array[po, pa, pb]) x;
    insert into public.households(id, name, created_by, kind) values (ex, 'Test exchange', po, 'exchange'), (fr, 'Test friends', po, 'friends');
    insert into public.household_members(household_id, user_id, role, kind) values (ex, po, 'owner', 'parent'), (ex, pa, 'manager', 'parent'), (ex, pb, 'manager', 'parent'),
      (fr, po, 'owner', 'parent'), (fr, pa, 'manager', 'parent');
    insert into public.people(household_id, id, data, created_by) values
      (ex, 'xo', jsonb_build_object('name', 'O', 'member', po), po), (ex, 'xa', jsonb_build_object('name', 'A', 'member', pa), po),
      (ex, 'xb', jsonb_build_object('name', 'B', 'member', pb), po), (ex, 'xn', '{"name":"N"}', po),
      (fr, 'fo', jsonb_build_object('name', 'O', 'member', po), po), (fr, 'fa', jsonb_build_object('name', 'A', 'member', pa), po);
    insert into public.items(household_id, id, data, created_by) values
      (ex, 'wo', '{"name":"O wish","for":["xo"]}', po), (ex, 'wa', '{"name":"A wish","for":["xa"]}', pa),
      (ex, 'wb', '{"name":"B wish","for":["xb"]}', pb), (ex, 'wn', '{"name":"N wish","for":["xn"]}', po),
      (fr, 'fwo', '{"name":"O wish","for":["fo"]}', po);
    perform set_config('request.jwt.claims', json_build_object('sub', po, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    perform public.ss_start(ex, array['xo', 'xa', 'xb', 'xn']);
    -- before the draw: members see only their own wish; the owner sees every wish
    select count(*) into n from public.items where household_id = ex; if n <> 4 then bad := bad || ' owner sees ' || n || ' wishes, not 4;'; end if;
    perform set_config('request.jwt.claims', json_build_object('sub', pa, 'role', 'authenticated')::text, true);
    select string_agg(id, ',' order by id) into who from public.items where household_id = ex; if who is distinct from 'wa' then bad := bad || ' A before the draw sees ' || coalesce(who, 'nothing') || ';'; end if;
    select count(*) into n from public.items where household_id = fr; if n <> 1 then bad := bad || ' friends list wish hidden from a member;'; end if;
    ga := public.ss_draw(ex, 'xa', '1111');
    select string_agg(id, ',' order by id) into who from public.items where household_id = ex;
    if who is distinct from (select string_agg(x, ',' order by x) from unnest(array['wa', 'w' || substr(ga, 2)]) x) then bad := bad || ' A after drawing ' || ga || ' sees ' || coalesce(who, 'nothing') || ';'; end if;
    begin perform 1 from private.ss limit 1; bad := bad || ' A reads the pairs;'; exception when others then null; end;
    j := public.ss_state(ex); if j ? 'pairs' or j ? 'gets' or j ? 'match' then bad := bad || ' ss_state shows pairs;'; end if;
    j := public.ex_state(ex); if j->>'match' is distinct from ga or j ? 'bought' and j->'bought' <> 'null'::jsonb then bad := bad || ' A ex_state ' || j::text || ';'; end if;
    -- A buys the wish of the person they drew (a buyer's copy, like the app makes)
    insert into public.items(household_id, id, data, created_by) values (ex, 'w~w' || substr(ga, 2), jsonb_build_object('name', 'copy', 'for', jsonb_build_array(ga), 'got', jsonb_build_object(ga, '{"price":10}'::jsonb)), pa);
    perform set_config('request.jwt.claims', json_build_object('sub', pb, 'role', 'authenticated')::text, true);
    gb := public.ss_draw(ex, 'xb', '2222');
    select string_agg(id, ',' order by id) into who from public.items where household_id = ex;
    if who is distinct from (select string_agg(x, ',' order by x) from unnest(array['wb', 'w' || substr(gb, 2)]) x) then bad := bad || ' B after drawing ' || gb || ' sees ' || coalesce(who, 'nothing') || ';'; end if;
    if exists (select 1 from public.items where household_id = ex and id like 'w~%') then bad := bad || ' B sees a buyer copy;'; end if;
    j := public.ex_state(ex); if (j->>'got')::boolean is distinct from (ga = 'xb') then bad := bad || ' B got notice wrong ' || j::text || ';'; end if;
    if j->'total' <> 'null'::jsonb then bad := bad || ' B sees the bought count;'; end if;
    begin update public.items set data = data || '{"name":"x"}' where household_id = ex and id = 'wa'; get diagnostics n = row_count; if n > 0 then bad := bad || ' B edited A wish;'; end if; exception when others then null; end;
    perform set_config('request.jwt.claims', json_build_object('sub', po, 'role', 'authenticated')::text, true);
    select count(*) into n from public.items where household_id = ex; if n <> 4 then bad := bad || ' owner after buys sees ' || n || ' items, not 4;'; end if;
    j := public.ex_state(ex); if (j->>'bought')::int <> 1 or (j->>'total')::int <> 4 then bad := bad || ' owner count ' || j::text || ';'; end if;
    j := public.ex_state(fr); if j is not null then bad := bad || ' ex_state on a friends list;'; end if;
    begin update public.households set kind = 'friends' where id = ex; bad := bad || ' exchange switched kind;'; exception when others then null; end;
    begin update public.households set kind = 'exchange' where id = fr; bad := bad || ' friends switched to exchange;'; exception when others then null; end;
    raise exception 'CT_CHECK_DONE';
  exception when others then
    if sqlerrm <> 'CT_CHECK_DONE' then raise exception 'gift exchange check broke: % %', sqlerrm, bad; end if;
  end;
  if bad <> '' then raise exception 'gift exchange check failed:%', bad; end if;
end $$;
