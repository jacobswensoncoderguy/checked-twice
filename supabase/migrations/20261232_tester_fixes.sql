-- Testers, Dec 24.
-- 1. A gift exchange can't be made a birthday list: its people disappeared and there was no way back.
-- (A kid removing someone else's person is already refused: people_delete needs can_see, which kids pass only for people they added.)

create or replace function private.households_guard()
 returns trigger language plpgsql set search_path to '' as $function$
begin
  new.created_by := old.created_by; new.id := old.id;
  if old.kind = 'friends' and new.kind is distinct from 'friends' then
    raise exception 'A Friends list can''t be switched to Family, because Parents would then see everyone''s presents' using errcode = '42501';
  end if;
  if (old.kind = 'exchange') is distinct from (new.kind = 'exchange') then
    raise exception 'A gift exchange list can''t be switched to another kind of list, or back' using errcode = '42501';
  end if;
  if new.kind = 'exchange' and (new.bday_for is not null and new.bday_for is distinct from old.bday_for
                                or new.bday_user is not null and new.bday_user is distinct from old.bday_user) then
    raise exception 'A gift exchange can''t be made a birthday list' using errcode = '42501';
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
