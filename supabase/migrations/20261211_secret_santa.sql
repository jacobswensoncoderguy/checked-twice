-- Secret Santa draw (Jake, Dec 9 and Dec 11): whoever runs the list picks who's in the draw, then each person draws
-- a name on their own phone. Who got whom stays on the server: nobody, the organizer included, can read the pairs.
-- Each person can only ask for their own name. A person linked to an account can be drawn for only by that account;
-- a person with no account yet can be drawn for by anyone on the list (pass the phone).
create table if not exists private.ss (
  household_id uuid not null references public.households(id) on delete cascade,
  person text not null,
  gets text,
  drawn_at timestamptz,
  primary key (household_id, person)
);
revoke all on private.ss from public, anon, authenticated;

-- the caller may draw for this person: they're on the list, and the person is theirs or has no account yet
create or replace function private.ss_may(hid uuid, pid text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_member(hid) and exists(select 1 from public.people p where p.household_id = hid and p.id = pid
    and coalesce(p.data->>'member', '') in ('', (select auth.uid())::text));
$$;

-- start (or restart) a draw with these people; any earlier draw on this list is cleared
create or replace function public.ss_start(p_household uuid, p_people text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.runs_list(p_household) then raise exception 'Only whoever runs this list can start a draw'; end if;
  if (select count(distinct x) from unnest(p_people) x) < 3 then raise exception 'A draw needs at least 3 people'; end if;
  if exists(select 1 from unnest(p_people) x where not exists(select 1 from public.people p where p.household_id = p_household and p.id = x and not p.is_private))
    then raise exception 'Someone in that draw is not on this list'; end if;
  delete from private.ss where household_id = p_household;
  insert into private.ss(household_id, person) select distinct p_household, x from unnest(p_people) x;
end $$;

create or replace function public.ss_stop(p_household uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.runs_list(p_household) then raise exception 'Only whoever runs this list can end the draw'; end if;
  delete from private.ss where household_id = p_household;
end $$;

-- who's in the draw and who has drawn, with names; never who got whom
create or replace function public.ss_state(p_household uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when private.is_member(p_household) and exists(select 1 from private.ss where household_id = p_household) then jsonb_build_object(
    'ids', (select jsonb_agg(s.person order by s.person) from private.ss s where s.household_id = p_household),
    'drawn', (select coalesce(jsonb_agg(s.person order by s.person), '[]') from private.ss s where s.household_id = p_household and s.gets is not null),
    'names', (select jsonb_object_agg(s.person, coalesce(p.data->>'name', '')) from private.ss s left join public.people p on p.household_id = s.household_id and p.id = s.person where s.household_id = p_household))
  end;
$$;

-- draw a name for this person, or give back the name they already drew. Nobody draws themselves, and the
-- second-to-last drawer takes the last person when needed, so the last person never has only their own name left.
create or replace function public.ss_draw(p_household uuid, p_person text) returns text
language plpgsql security definer set search_path = '' as $$
declare und text[]; lft text[]; pool text[]; oth text[]; pick text;
begin
  if not private.ss_may(p_household, p_person) then raise exception 'You can only draw for yourself'; end if;
  perform 1 from private.ss where household_id = p_household for update;
  select gets into pick from private.ss where household_id = p_household and person = p_person;
  if not found then raise exception 'That person is not in this draw'; end if;
  if pick is not null then return pick; end if;
  select coalesce(array_agg(person), '{}') into und from private.ss where household_id = p_household and gets is null;
  select coalesce(array_agg(s.person), '{}') into lft from private.ss s where s.household_id = p_household
    and not exists(select 1 from private.ss t where t.household_id = p_household and t.gets = s.person);
  pool := array_remove(lft, p_person); oth := array_remove(und, p_person);
  if cardinality(oth) = 1 and oth[1] = any(pool) then pool := oth; end if;
  if cardinality(pool) = 0 then raise exception 'No names left to draw'; end if;
  pick := pool[1 + floor(random() * cardinality(pool))::int];
  update private.ss set gets = pick, drawn_at = now() where household_id = p_household and person = p_person;
  return pick;
end $$;

revoke all on function public.ss_start(uuid, text[]), public.ss_stop(uuid), public.ss_state(uuid), public.ss_draw(uuid, text) from public, anon;
grant execute on function public.ss_start(uuid, text[]), public.ss_stop(uuid), public.ss_state(uuid), public.ss_draw(uuid, text) to authenticated;

-- Checks, run inside this change. Any failure stops the whole change, so nothing is applied. Test rows are
-- made-up accounts and lists, removed at the end; no real list is changed.
do $$
declare
  fam uuid := gen_random_uuid(); pa uuid := gen_random_uuid(); pb uuid := gen_random_uuid(); c1 uuid := gen_random_uuid(); xo uuid := gen_random_uuid();
  bad text := ''; i int; g text; got text[]; st jsonb;
begin
  begin
    insert into auth.users(id, instance_id, aud, role, email)
      select x, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ct-test-' || x || '@example.invalid'
      from unnest(array[pa, pb, c1, xo]) x;
    insert into public.households(id, name, created_by, kind) values (fam, 'Test family', pa, 'family');
    insert into public.household_members(household_id, user_id, role, kind) values
      (fam, pa, 'owner', 'parent'), (fam, pb, 'manager', 'parent'), (fam, c1, 'manager', 'child');
    insert into public.people(household_id, id, data) values
      (fam, 'za', '{"name":"A"}'), (fam, 'zb', '{"name":"B"}'), (fam, 'zc', '{"name":"C"}'), (fam, 'zd', '{"name":"D"}'),
      (fam, 'ze', jsonb_build_object('name', 'E', 'member', pb));

    -- 60 full draws: everyone gets someone else, and nobody is drawn twice
    perform set_config('request.jwt.claims', json_build_object('sub', pa, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    for i in 1..60 loop
      perform public.ss_start(fam, array['za', 'zb', 'zc', 'zd']); got := '{}';
      foreach g in array array['za', 'zb', 'zc', 'zd'] loop
        got := got || public.ss_draw(fam, g);
        if got[cardinality(got)] = g then bad := bad || ' drew themselves;'; end if;
      end loop;
      if (select count(distinct x) from unnest(got) x) <> 4 then bad := bad || ' someone drawn twice;'; end if;
      if public.ss_draw(fam, 'zb') <> got[2] then bad := bad || ' second look changed the name;'; end if;
    end loop;
    st := public.ss_state(fam);
    if st::text like '%"gets"%' or jsonb_array_length(st->'drawn') <> 4 then bad := bad || ' state wrong or shows pairs;'; end if;
    -- a person with an account is theirs alone
    perform public.ss_start(fam, array['za', 'zb', 'ze']);
    begin perform public.ss_draw(fam, 'ze'); bad := bad || ' drew for someone else''s account;'; exception when others then null; end;
    begin perform public.ss_start(fam, array['za', 'zb']); bad := bad || ' started with 2;'; exception when others then null; end;
    execute 'reset role';

    perform set_config('request.jwt.claims', json_build_object('sub', pb, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    if public.ss_draw(fam, 'ze') not in ('za', 'zb') then bad := bad || ' own draw failed;'; end if;
    execute 'reset role';

    perform set_config('request.jwt.claims', json_build_object('sub', c1, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    begin perform public.ss_start(fam, array['za', 'zb', 'zc']); bad := bad || ' child started a draw;'; exception when others then null; end;
    begin perform public.ss_stop(fam); bad := bad || ' child ended a draw;'; exception when others then null; end;
    execute 'reset role';

    perform set_config('request.jwt.claims', json_build_object('sub', xo, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    if public.ss_state(fam) is not null then bad := bad || ' outsider saw the draw;'; end if;
    begin perform public.ss_draw(fam, 'za'); bad := bad || ' outsider drew;'; exception when others then null; end;
    begin perform 1 from private.ss; bad := bad || ' table readable;'; exception when others then null; end;
    execute 'reset role';

    raise exception 'CT_CHECK_DONE';
  exception when others then
    if sqlerrm <> 'CT_CHECK_DONE' then raise exception 'Check could not run: %', sqlerrm; end if;
  end;
  perform set_config('request.jwt.claims', '', true);
  if bad <> '' then raise exception 'Checks failed, nothing applied:%', bad; end if;
end $$;
