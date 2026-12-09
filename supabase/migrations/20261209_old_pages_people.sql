-- Applied Dec 9, 2026 about 05:59 UTC, on Jake's yes. Checked live as Abbie (rolled back): old save refused, current save fine.
-- A page opened before the people table (Dec 9, 05:28 UTC deploy) still saves people inside households.profile.
-- households_guard already strips them, so those edits vanished without a word. Now a save that carries any
-- people is refused with a plain message, so the old page shows an error and the person reopens the app.
-- An empty people list (an old page with nobody loaded) is still stripped quietly, so tax and name still save.
-- The old private_profiles and hidden_people copies already take reads only (no insert, update or delete grant).
create or replace function private.households_guard()
 returns trigger language plpgsql set search_path to '' as $$
begin
 new.created_by := old.created_by; new.id := old.id;
 if jsonb_typeof(new.profile->'people')='array' and jsonb_array_length(new.profile->'people')>0 then
  raise exception 'This copy of Checked Twice is out of date. Close the app and open it again.' using errcode='P0001';
 end if;
 new.profile := coalesce(new.profile, '{}') - 'people'; return new;
end; $$;
