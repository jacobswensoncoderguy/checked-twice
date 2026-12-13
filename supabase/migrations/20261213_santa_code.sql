-- Secret Santa codes (reviewer, Dec 11): phones get passed around, so everyone picks a 4-digit code when they draw and a
-- pick is shown again only with it, the phone's owner included. The code is stored hashed. A wrong code returns nothing
-- (not an error, so the count of wrong tries is kept); after 5 wrong tries that pick stays locked until the draw restarts.
alter table private.ss add column if not exists code text;
alter table private.ss add column if not exists tries int not null default 0;
drop function if exists public.ss_draw(uuid, text);
create or replace function public.ss_draw(p_household uuid, p_person text, p_code text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare und text[]; lft text[]; pool text[]; oth text[]; pick text; hash text; n int;
begin
  if not private.ss_may(p_household, p_person) then raise exception 'You can only draw for yourself'; end if;
  if coalesce(p_code, '') !~ '^[0-9]{4}$' then raise exception 'Type a 4-digit code'; end if;
  perform 1 from private.ss where household_id = p_household for update;
  select gets, code, tries into pick, hash, n from private.ss where household_id = p_household and person = p_person;
  if not found then raise exception 'That person is not in this draw'; end if;
  if pick is not null then
    if n >= 5 then raise exception 'Too many wrong codes. Ask whoever runs the list to start the draw again'; end if;
    -- a pick drawn before codes: the first code typed becomes its code
    if hash is null then
      update private.ss set code = extensions.crypt(p_code, extensions.gen_salt('bf')), tries = 0 where household_id = p_household and person = p_person;
      return pick;
    end if;
    if extensions.crypt(p_code, hash) = hash then return pick; end if;
    update private.ss set tries = tries + 1 where household_id = p_household and person = p_person;
    return null;
  end if;
  select coalesce(array_agg(person), '{}') into und from private.ss where household_id = p_household and gets is null;
  select coalesce(array_agg(s.person), '{}') into lft from private.ss s where s.household_id = p_household
    and not exists(select 1 from private.ss t where t.household_id = p_household and t.gets = s.person);
  pool := array_remove(lft, p_person); oth := array_remove(und, p_person);
  if cardinality(oth) = 1 and oth[1] = any(pool) then pool := oth; end if;
  if cardinality(pool) = 0 then raise exception 'No names left to draw'; end if;
  pick := pool[1 + floor(random() * cardinality(pool))::int];
  update private.ss set gets = pick, drawn_at = now(),
    code = extensions.crypt(p_code, extensions.gen_salt('bf')), tries = 0
    where household_id = p_household and person = p_person;
  return pick;
end $$;
revoke all on function public.ss_draw(uuid, text, text) from public, anon;
grant execute on function public.ss_draw(uuid, text, text) to authenticated;

-- Checks, run inside this change. Any failure stops the whole change, so nothing is applied. Test rows are made-up
-- accounts and a made-up list, removed at the end; no real list is changed.
do $$
declare fam uuid := gen_random_uuid(); pa uuid := gen_random_uuid(); pb uuid := gen_random_uuid(); bad text := ''; g text; i int;
begin
  begin
    insert into auth.users(id, instance_id, aud, role, email)
      select x, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ct-test-' || x || '@example.invalid'
      from unnest(array[pa, pb]) x;
    insert into public.households(id, name, created_by, kind) values (fam, 'Test family', pa, 'family');
    insert into public.household_members(household_id, user_id, role, kind) values (fam, pa, 'owner', 'parent'), (fam, pb, 'manager', 'parent');
    insert into public.people(household_id, id, data) values (fam, 'za', jsonb_build_object('name', 'A', 'member', pa)),
      (fam, 'zb', '{"name":"B"}'), (fam, 'zc', '{"name":"C"}');
    perform set_config('request.jwt.claims', json_build_object('sub', pa, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    perform public.ss_start(fam, array['za', 'zb', 'zc']);
    begin perform public.ss_draw(fam, 'zb'); bad := bad || ' drew with no code;'; exception when others then null; end;
    begin perform public.ss_draw(fam, 'zb', '12a4'); bad := bad || ' took a bad code;'; exception when others then null; end;
    g := public.ss_draw(fam, 'zb', '1234');
    if g not in ('za', 'zc') then bad := bad || ' draw failed;'; end if;
    begin perform public.ss_draw(fam, 'zb'); bad := bad || ' looked again with no code;'; exception when others then null; end;
    if public.ss_draw(fam, 'zb', '9999') is not null then bad := bad || ' looked again with a wrong code;'; end if;
    if public.ss_draw(fam, 'zb', '1234') is distinct from g then bad := bad || ' right code failed;'; end if;
    begin perform public.ss_draw(fam, 'za'); bad := bad || ' own draw with no code;'; exception when others then null; end;
    g := public.ss_draw(fam, 'za', '5555');
    if g is null or public.ss_draw(fam, 'za', '5555') is distinct from g then bad := bad || ' own draw failed;'; end if;
    if public.ss_draw(fam, 'za', '1234') is not null then bad := bad || ' own pick shown with a wrong code;'; end if;
    for i in 1..4 loop perform public.ss_draw(fam, 'zb', '0000'); end loop;
    begin perform public.ss_draw(fam, 'zb', '1234'); bad := bad || ' no lock after 5 wrong codes;'; exception when others then null; end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub', pb, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    begin perform public.ss_draw(fam, 'zb'); bad := bad || ' other member looked with no code;'; exception when others then null; end;
    begin perform public.ss_draw(fam, 'za', '1234'); bad := bad || ' drew for someone else''s account;'; exception when others then null; end;
    execute 'reset role';
    update private.ss set gets = 'za', code = null, tries = 0 where household_id = fam and person = 'zc';
    execute 'set local role authenticated';
    if public.ss_draw(fam, 'zc', '4321') is distinct from 'za' then bad := bad || ' old pick without a code did not show;'; end if;
    if public.ss_draw(fam, 'zc', '1111') is not null then bad := bad || ' old pick took a second code;'; end if;
    if public.ss_draw(fam, 'zc', '4321') is distinct from 'za' then bad := bad || ' old pick lost its new code;'; end if;
    begin perform code from private.ss; bad := bad || ' table readable;'; exception when others then null; end;
    execute 'reset role';
    raise exception 'CT_CHECK_DONE';
  exception when others then
    if sqlerrm <> 'CT_CHECK_DONE' then raise exception 'Check could not run: %', sqlerrm; end if;
  end;
  perform set_config('request.jwt.claims', '', true);
  if bad <> '' then raise exception 'Checks failed, nothing applied:%', bad; end if;
end $$;
