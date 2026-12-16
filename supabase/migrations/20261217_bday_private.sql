-- Birthday lists (Jake, Dec 16): the birthday person never sees their own list, even if they are a member or were invited
-- (for example a parent). bday_for is the person the list is for; bday_user is their account when the list was started from
-- another list they are linked on; look picks the colors (girl or boy).
alter table public.households add column if not exists bday_for text, add column if not exists bday_user uuid, add column if not exists look text,
  add column if not exists bday_key text;
-- bday_key: md5 of the birthday person's email when the owner gives it (set_bday_email), so an account with that email is
-- kept out too. Only the hash is kept, so other members never see the email.
alter table public.households drop constraint if exists households_look_ok;
alter table public.households add constraint households_look_ok check (look is null or look in ('girl', 'boy'));

-- true when uid is the birthday person of this list: its bday_user, or linked to its birthday person. Never the one who made the list.
create or replace function private.bday_of(hid uuid, uid uuid)
 returns boolean language sql stable security definer set search_path to ''
as $$
  select uid is not null and exists(select 1 from public.households h
    where h.id = hid and (h.bday_for is not null or h.bday_user is not null) and h.created_by is distinct from uid
      and (h.bday_user = uid or exists(select 1 from public.people p where p.household_id = h.id and p.id = h.bday_for and p.data->>'member' = uid::text)
        or h.bday_key = (select md5(lower(u.email)) from auth.users u where u.id = uid)));
$$;
revoke all on function private.bday_of(uuid, uuid) from public, anon;

-- every rule on the list goes through these, so the birthday person sees and changes none of it: not the list, the people, the presents or the invites
create or replace function private.is_member(hid uuid)
 returns boolean language sql stable security definer set search_path to ''
as $$
  select exists(select 1 from public.household_members m where m.household_id = hid and m.user_id = (select auth.uid()))
     and not private.bday_of(hid, (select auth.uid()));
$$;
create or replace function private.is_owner(hid uuid)
 returns boolean language sql stable security definer set search_path to ''
as $$
  select exists(select 1 from public.household_members m where m.household_id = hid and m.user_id = (select auth.uid()) and m.role = 'owner')
     and not private.bday_of(hid, (select auth.uid()));
$$;
create or replace function private.is_parent(hid uuid)
 returns boolean language sql stable security definer set search_path to ''
as $$
  select exists(select 1 from public.household_members m join public.households h on h.id = m.household_id
                where m.household_id = hid and m.user_id = (select auth.uid()) and m.kind = 'parent' and h.kind = 'family')
     and not private.bday_of(hid, (select auth.uid()));
$$;

-- only the list owner sets or changes who a birthday list is for
create or replace function private.households_guard()
 returns trigger language plpgsql set search_path to ''
as $$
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
    if new.bday_for is distinct from old.bday_for or new.bday_user is distinct from old.bday_user or new.bday_key is distinct from old.bday_key then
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
end; $$;

-- birthday reminders and "buy later" nudges skip the birthday person's own birthday list (its people and presents stay hidden there too)
do $do$
declare d text := pg_get_functiondef('private.bday_due(uuid)'::regprocedure); a text := 'and not coalesce(hh.archived, false)';
begin
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 2 then raise exception 'bday_due is not the expected version'; end if;
  execute replace(d, a, a || ' and not private.bday_of(hh.id, s.user_id)');
end $do$;

-- the owner gives the birthday person's email (or clears it with null); only its hash is kept
create or replace function public.set_bday_email(p_household uuid, p_email text)
 returns void language plpgsql security definer set search_path to ''
as $$
begin
  if not private.is_owner(p_household) then raise exception 'Only the list owner can change who this birthday list is for' using errcode = '42501'; end if;
  if p_email is not null and trim(p_email) !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'That email doesn''t look right' using errcode = '22023'; end if;
  update public.households set bday_key = case when p_email is null then null else md5(lower(trim(p_email))) end
    where id = p_household and (bday_for is not null or bday_user is not null);
  if not found then raise exception 'This isn''t a birthday list' using errcode = '22023'; end if;
end; $$;
revoke all on function public.set_bday_email(uuid, text) from public, anon;
grant execute on function public.set_bday_email(uuid, text) to authenticated;

-- a birthday list has no open invite links: every invite is for one email (accept_invite holds it to that email),
-- and never the birthday person's
create or replace function private.bday_invite_guard()
 returns trigger language plpgsql security definer set search_path to ''
as $$
declare h public.households;
begin
  select * into h from public.households where id = new.household_id;
  if h.bday_for is null and h.bday_user is null then return new; end if;
  if new.email is null then
    raise exception 'On a birthday list, each invite is for one email. Add their email.' using errcode = '22023';
  end if;
  if md5(lower(trim(new.email))) = h.bday_key or lower(trim(new.email)) = (select lower(u.email) from auth.users u where u.id = h.bday_user) then
    raise exception 'That email is the birthday person''s, and this list stays hidden from them.' using errcode = '42501';
  end if;
  return new;
end; $$;
drop trigger if exists b_bday_invite on public.invites;
create trigger b_bday_invite before insert or update on public.invites for each row execute function private.bday_invite_guard();
