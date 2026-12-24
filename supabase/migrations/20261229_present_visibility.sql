-- Who can see each present, and 18+ presents (Jake, Dec 23: "hide an individual present from everyone on the list or
-- multiple people, but make it visible to others ... ultimate visibility options"; "an age-appropriate 18+ view option",
-- and, agreed: anyone without a birthday saved can't see 18+ presents).
--
-- Today's rule stays the starting point for every present: you see what you added; on a family list parents also see
-- what others added unless it's "only me" or hidden from them; a child sees only their own rows; a person linked to a
-- sign-in never sees the presents for themselves. On top of that each present now has:
--   vis      'list' = today's rule (every present starts here, so nothing changes for existing presents)
--            'all'  = every member of the list (children and, on friends lists, plain members included)
--            'some' = only the members in shown_to
--   shown_to members picked by name. With 'list' or 'all' they are extra people who may see it (for example one child).
--   adult    18+: only members whose birthday on this list says they are 18 or older can see it.
--   adult_by who turned 18+ on (set by the server): they or the adder may turn it off again; nobody else can.
-- "Only me" (is_private), "hidden from" (hides) and the surprise rule still win over all of these.
-- Only the person who added a present can widen who sees it. Anyone who can change it can narrow it.
-- A member picked by name who is a child may see the present but not change or delete it.
-- Birthdays for 18+ live on the membership (private.member_born), set only by the list owner or a parent, never read
-- back to anyone: the rule only answers yes or no. A child changing a birthday on a person entry unlocks nothing.
-- Also fixed: the order-email reader's list of presents and people ignored the surprise rule and hidden people.
-- Rollback: supabase/rollback/20261229_present_visibility.sql

-- 1. The new fields ---------------------------------------------------------------------------------------------
alter table public.items
  add column if not exists vis text not null default 'list',
  add column if not exists shown_to uuid[] not null default '{}',
  add column if not exists adult boolean not null default false,
  add column if not exists adult_by uuid;
alter table public.items drop constraint if exists items_vis_check;
alter table public.items add constraint items_vis_check check (vis in ('list', 'all', 'some'));
alter table private.items_gone
  add column if not exists vis text not null default 'list',
  add column if not exists shown_to uuid[] not null default '{}',
  add column if not exists adult boolean not null default false;

create table if not exists private.member_born (
  household_id uuid not null, user_id uuid not null, born date not null,
  set_by uuid, set_at timestamptz not null default now(), primary key (household_id, user_id));
alter table private.member_born enable row level security;
revoke all on private.member_born from public, anon, authenticated;

-- 2. The rule ---------------------------------------------------------------------------------------------------
create or replace function private.is_adult(hid uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from private.member_born b where b.household_id = hid and b.user_id = (select auth.uid())
                   and b.born <= (current_date - interval '18 years')::date);
$$;
-- may the signed-in member see a present with these settings, given what today's rule says (base)?
create or replace function private.vis_ok(hid uuid, vis text, st uuid[], ad boolean, base boolean) returns boolean
language sql stable security definer set search_path to '' as $$
  select (not coalesce(ad, false) or private.is_adult(hid))
     and (vis = 'all' or coalesce((select auth.uid()) = any(st), false) or (coalesce(vis, 'list') = 'list' and base));
$$;
create or replace function private.item_ok(hid uuid, cb uuid, priv boolean, hf uuid[], f jsonb, vis text, st uuid[], ad boolean) returns boolean
language sql stable security definer set search_path to '' as $$
  select private.is_member(hid)
     and (cb = (select auth.uid())
          or (not priv and not coalesce((select auth.uid()) = any(hf), false)
              and private.vis_ok(hid, vis, st, ad, private.is_parent(hid))
              and not coalesce((select auth.uid()) = any(private.people_block(hid, f)), false)
              and not private.my_entry(hid, f)));
$$;
-- change or delete: as above, but a child only changes their own rows
create or replace function private.item_edit(hid uuid, cb uuid, priv boolean, hf uuid[], f jsonb, vis text, st uuid[], ad boolean) returns boolean
language sql stable security definer set search_path to '' as $$
  select private.item_ok(hid, cb, priv, hf, f, vis, st, ad)
     and (cb = (select auth.uid()) or not private.child_row(hid, (select auth.uid())));
$$;
create or replace function private.item_seen(hid uuid, iid text, cb uuid, priv boolean, hf uuid[], f jsonb, vis text, st uuid[], ad boolean) returns boolean
language sql stable security definer set search_path to '' as $$
  select case when exists (select 1 from public.households h where h.id = hid and h.kind = 'exchange')
    then private.ex_seen(hid, iid, cb, priv, hf, f)
         and (cb = (select auth.uid()) or private.vis_ok(hid, case when vis = 'some' then 'some' else 'all' end, st, ad, true))
    else private.item_ok(hid, cb, priv, hf, f, vis, st, ad)
      or (private.is_member(hid) and not priv
          and not coalesce((select auth.uid()) = any(hf), false)
          and not coalesce((select auth.uid()) = any(private.people_block(hid, f)), false)
          and not private.my_entry(hid, f)
          and private.is_wish(hid, iid, cb, f)
          and private.vis_ok(hid, case when vis = 'some' then 'some' else 'all' end, st, ad, true)) end;
$$;

-- 3. Policies, photos and receipts use the new rule ---------------------------------------------------------------
drop policy if exists items_select on public.items;
drop policy if exists items_update on public.items;
drop policy if exists items_delete on public.items;
create policy items_select on public.items for select to authenticated
  using ((select private.item_seen(household_id, id, created_by, is_private, hidden_from, data->'for', vis, shown_to, adult)));
create policy items_update on public.items for update to authenticated
  using ((select private.item_edit(household_id, created_by, is_private, hidden_from, data->'for', vis, shown_to, adult)))
  with check ((select private.is_member(household_id)));
create policy items_delete on public.items for delete to authenticated
  using ((select private.item_edit(household_id, created_by, is_private, hidden_from, data->'for', vis, shown_to, adult)));

create or replace function private.file_item(p_name text, edit boolean) returns boolean language sql stable security definer set search_path to '' as $function$
  select coalesce((storage.foldername(p_name))[1] ~ '^[0-9a-f-]{36}$', false)
     and exists (select 1 from public.items i
       where i.household_id = ((storage.foldername(p_name))[1])::uuid and i.id = split_part(storage.filename(p_name), '.', 1)
         and case when edit then private.item_edit(i.household_id, i.created_by, i.is_private, i.hidden_from, i.data->'for', i.vis, i.shown_to, i.adult)
                  else private.item_seen(i.household_id, i.id, i.created_by, i.is_private, i.hidden_from, i.data->'for', i.vis, i.shown_to, i.adult) end);
$function$;
create or replace function private.receipt_ok(p_name text) returns boolean language sql stable security definer set search_path to '' as $function$
  select case
    when (storage.foldername(p_name))[1] is null or (storage.foldername(p_name))[2] is null then false
    when (storage.foldername(p_name))[1] !~ '^[0-9a-f-]{36}$' then false
    when not private.is_member(((storage.foldername(p_name))[1])::uuid) then false
    when (storage.foldername(p_name))[2] = 'shared' then exists (
      select 1 from public.items i
      where i.household_id = ((storage.foldername(p_name))[1])::uuid
        and i.id = split_part(storage.filename(p_name), '.', 1)
        and private.item_ok(i.household_id, i.created_by, i.is_private, i.hidden_from, i.data->'for', i.vis, i.shown_to, i.adult))
    else (storage.foldername(p_name))[2] = (select auth.uid())::text
  end;
$function$;
create or replace function private.items_gone_add() returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  insert into private.items_gone (household_id, id, created_by, is_private, hidden_from, f, vis, shown_to, adult)
    values (old.household_id, old.id, old.created_by, old.is_private, old.hidden_from, old.data->'for', old.vis, old.shown_to, old.adult)
    on conflict (household_id, id) do update set created_by = excluded.created_by, is_private = excluded.is_private,
      hidden_from = excluded.hidden_from, f = excluded.f, vis = excluded.vis, shown_to = excluded.shown_to, adult = excluded.adult, gone_at = now();
  delete from private.items_gone where gone_at < now() - interval '7 days';
  return old;
end; $function$;
create or replace function private.file_gone(p_name text) returns boolean language sql stable security definer set search_path to '' as $function$
  select coalesce((storage.foldername(p_name))[1] ~ '^[0-9a-f-]{36}$', false)
     and not exists (select 1 from public.items i
       where i.household_id = ((storage.foldername(p_name))[1])::uuid and i.id = split_part(storage.filename(p_name), '.', 1))
     and exists (select 1 from private.items_gone g
       where g.household_id = ((storage.foldername(p_name))[1])::uuid and g.id = split_part(storage.filename(p_name), '.', 1)
         and g.gone_at > now() - interval '7 days'
         and private.item_edit(g.household_id, g.created_by, g.is_private, g.hidden_from, g.f, g.vis, g.shown_to, g.adult));
$function$;

-- 4. The other readers: usage and activity (counts for the app's owner) and the order-email reader --------------------
do $$
declare fn text; d text; n text;
begin
  foreach fn in array array['private.activity_report()', 'private.usage_report()', 'public.mail_admin(text, jsonb)'] loop
    d := pg_get_functiondef(fn::regprocedure);
    n := replace(replace(d,
      'private.item_ok(i.household_id, i.created_by, i.is_private, i.hidden_from, i.data->''for'')',
      'private.item_ok(i.household_id, i.created_by, i.is_private, i.hidden_from, i.data->''for'', i.vis, i.shown_to, i.adult)'),
      -- the order-email reader passed the whole present where the people it is for belong, so the surprise rule never applied
      'private.item_ok(i.household_id, i.created_by, i.is_private, i.hidden_from, i.data)',
      'private.item_ok(i.household_id, i.created_by, i.is_private, i.hidden_from, i.data->''for'', i.vis, i.shown_to, i.adult)');
    -- and it listed every person on the list, hidden ones included
    n := replace(n,
      'from public.people p where p.household_id = h.id and coalesce(p.data->>''name'', '''') <> '''')',
      'from public.people p where p.household_id = h.id and coalesce(p.data->>''name'', '''') <> ''''
                     and private.can_see(p.household_id, p.created_by, p.is_private, p.hidden_from)
                     and coalesce(p.data->>''member'', '''') is distinct from u::text)');
    if n = d or (fn like '%mail_admin%' and position('can_see(p.household_id' in n) = 0) then
      raise exception 'present visibility: % did not change as expected', fn;
    end if;
    execute n;
  end loop;
end $$;

-- old forms, so nothing can still use the rule without the new fields
drop function if exists private.item_seen(uuid, text, uuid, boolean, uuid[], jsonb);
drop function if exists private.item_ok(uuid, uuid, boolean, uuid[], jsonb);

-- 5. Saving: keep picks to members, and only the person who added it widens it -----------------------------------
create or replace function private.vis_guard() returns trigger language plpgsql security definer set search_path to '' as $$
declare uid uuid := (select auth.uid()); w text; o record; cp uuid;
begin
  new.shown_to := coalesce((select array_agg(distinct x) from unnest(coalesce(new.shown_to, '{}')) x
                             where x is distinct from new.created_by
                               and exists (select 1 from public.household_members m where m.household_id = new.household_id and m.user_id = x)), '{}');
  -- a child's presents stay visible to the parents: a child can hide from one parent (hides) but not pick "only these people"
  if new.vis = 'some' and private.child_row(new.household_id, new.created_by) then new.vis := 'list'; end if;
  -- a parent's copy of a wish is never seen by more people than the wish
  if new.id like 'w~%' then
    select vis, shown_to, adult, adult_by, created_by into o from public.items where household_id = new.household_id and id = substr(new.id, 3);
    if found then
      if o.adult then new.adult := true; cp := coalesce(o.adult_by, o.created_by); end if;
      if o.vis = 'some' then new.vis := 'some'; new.shown_to := (select coalesce(array_agg(distinct x), '{}') from unnest(new.shown_to || o.shown_to) x); end if;
    end if;
  end if;
  new.adult_by := case when not new.adult then null when tg_op = 'UPDATE' and old.adult then coalesce(cp, old.adult_by) else coalesce(cp, uid, new.created_by) end;
  if tg_op = 'UPDATE' and uid is not null and uid is distinct from old.created_by then
    w := case
      when old.adult and not new.adult and uid is distinct from old.adult_by then 'take off 18+'
      when (case new.vis when 'all' then 2 when 'list' then 1 else 0 end) > (case old.vis when 'all' then 2 when 'list' then 1 else 0 end) then 'show it to more people'
      when exists (select 1 from unnest(new.shown_to) x where x <> all(old.shown_to)) then 'show it to more people' end;
    if w is not null then
      raise exception 'Only the person who added this present can %', w using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists items_vis_guard on public.items;
create trigger items_vis_guard before insert or update on public.items for each row execute function private.vis_guard();

-- a wish narrowed later narrows the parents' copies too
create or replace function private.wish_vis_to_copy() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.id not like 'w~%' and (new.vis, new.shown_to, new.adult) is distinct from (old.vis, old.shown_to, old.adult) then
    update public.items c set adult = c.adult or new.adult,
      vis = case when new.vis = 'some' then 'some' else c.vis end,
      shown_to = case when new.vis = 'some' then (select coalesce(array_agg(distinct x), '{}') from unnest(c.shown_to || new.shown_to) x) else c.shown_to end
     where c.household_id = new.household_id and c.id = 'w~' || new.id;
  end if;
  return null;
end $$;
drop trigger if exists wish_vis_to_copy on public.items;
create trigger wish_vis_to_copy after update on public.items for each row execute function private.wish_vis_to_copy();

-- 6. Leaving a list takes you off every pick there, and drops your birthday for that list ---------------------------
create or replace function private.member_left() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  update public.items set shown_to = array_remove(shown_to, old.user_id)
   where household_id = old.household_id and old.user_id = any(shown_to);
  delete from private.member_born where household_id = old.household_id and user_id = old.user_id;
  return old;
end $$;
drop trigger if exists member_left on public.household_members;
create trigger member_left after delete on public.household_members for each row execute function private.member_left();

-- 7. For the screen -----------------------------------------------------------------------------------------------
-- Exactly who would see a present with these settings, worked out with the real rule as each member.
-- p_item: the present being changed (its adder, who it's for and its hides are read from it unless given), or null for a new one.
-- Returns one row per member: sees; age_block when 18+ is the only reason they don't; no_birthday when that's because no birthday is saved.
-- The two reasons go only to the list owner, a parent, or the (grown-up) person who added the present; anyone else gets null.
create or replace function public.present_seers(p_household uuid, p_item text default null, p_for jsonb default null,
  p_private boolean default null, p_hidden uuid[] default null, p_vis text default null, p_shown uuid[] default null, p_adult boolean default null)
returns table (user_id uuid, sees boolean, age_block boolean, no_birthday boolean)
language plpgsql security definer set search_path to '' as $$
declare me uuid := (select auth.uid()); claims text := current_setting('request.jwt.claims', true); sub text := current_setting('request.jwt.claim.sub', true);
  cb uuid := me; f jsonb; pv boolean; hf uuid[]; v text; st uuid[]; ad boolean; m record; s boolean; s2 boolean; iid text := ''; why boolean;
begin
  if me is null or not private.is_member(p_household) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_item is not null then
    select i.id, i.created_by, i.data->'for', i.is_private, i.hidden_from, i.vis, i.shown_to, i.adult into iid, cb, f, pv, hf, v, st, ad
      from public.items i where i.household_id = p_household and i.id = p_item;
    if not found or not private.item_seen(p_household, iid, cb, pv, hf, f, v, st, ad) then
      raise exception 'not allowed' using errcode = '42501';
    end if;
  end if;
  f := coalesce(p_for, f, '[]'); pv := coalesce(p_private, pv, false); hf := coalesce(p_hidden, hf, '{}');
  v := coalesce(p_vis, v, 'list'); st := coalesce(p_shown, st, '{}'); ad := coalesce(p_adult, ad, false);
  if v not in ('list', 'all', 'some') then raise exception 'unknown setting %', v; end if;
  if private.child_row(p_household, cb) and v = 'some' then v := 'list'; end if;
  why := private.may_set_born(p_household) or (cb = me and not private.child_row(p_household, me));
  for m in select hm.user_id from public.household_members hm where hm.household_id = p_household order by hm.joined_at loop
    perform set_config('request.jwt.claims', jsonb_build_object('sub', m.user_id, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', m.user_id::text, true);
    s := private.item_seen(p_household, iid, cb, pv, hf, f, v, st, ad);
    s2 := ad and not s and private.item_seen(p_household, iid, cb, pv, hf, f, v, st, false);
    user_id := m.user_id; sees := s;
    age_block := case when why then coalesce(s2, false) end;
    no_birthday := case when why then coalesce(s2, false) and not exists (select 1 from private.member_born b where b.household_id = p_household and b.user_id = m.user_id) end;
    return next;
  end loop;
  perform set_config('request.jwt.claims', coalesce(claims, ''), true);
  perform set_config('request.jwt.claim.sub', coalesce(sub, ''), true);
end $$;

-- Birthdays for 18+. The list owner and parents can set them (anyone's, their own included) and see who has one and
-- who is 18+, and a full birthday from a person entry linked to that member to confirm. The date itself is never returned.
create or replace function private.may_set_born(hid uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select private.is_owner(hid) or private.is_parent(hid);
$$;
create or replace function public.member_births(p_household uuid)
returns table (user_id uuid, has_birthday boolean, adult boolean, suggest date)
language sql stable security definer set search_path to '' as $$
  select hm.user_id, b.born is not null, coalesce(b.born <= (current_date - interval '18 years')::date, false),
    (select (p.data->>'bd')::date from public.people p
      where p.household_id = hm.household_id and p.data->>'member' = hm.user_id::text and p.data->>'bd' ~ '^\d{4}-\d{2}-\d{2}$'
        and private.can_see(p.household_id, p.created_by, p.is_private, p.hidden_from)
        and hm.user_id is distinct from (select auth.uid()) limit 1)
  from public.household_members hm left join private.member_born b on b.household_id = hm.household_id and b.user_id = hm.user_id
  where hm.household_id = p_household and private.may_set_born(p_household)
  order by hm.joined_at;
$$;
create or replace function public.set_member_birthday(p_household uuid, p_user uuid, p_born date) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if not private.may_set_born(p_household) then
    raise exception 'Only the list owner or a parent can add birthdays for 18+ presents' using errcode = '42501';
  end if;
  if not exists (select 1 from public.household_members m where m.household_id = p_household and m.user_id = p_user) then
    raise exception 'not on this list' using errcode = '42501';
  end if;
  if p_born is null then
    delete from private.member_born where household_id = p_household and user_id = p_user; return;
  end if;
  if p_born > current_date or p_born < date '1900-01-01' then raise exception 'That birthday doesn''t look right' using errcode = '22007'; end if;
  insert into private.member_born (household_id, user_id, born, set_by) values (p_household, p_user, p_born, (select auth.uid()))
    on conflict (household_id, user_id) do update set born = excluded.born, set_by = excluded.set_by, set_at = now();
end $$;

revoke all on function public.present_seers(uuid, text, jsonb, boolean, uuid[], text, uuid[], boolean) from public, anon;
revoke all on function public.member_births(uuid) from public, anon;
revoke all on function public.set_member_birthday(uuid, uuid, date) from public, anon;
grant execute on function public.present_seers(uuid, text, jsonb, boolean, uuid[], text, uuid[], boolean) to authenticated;
grant execute on function public.member_births(uuid) to authenticated;
grant execute on function public.set_member_birthday(uuid, uuid, date) to authenticated;
grant execute on function private.is_adult(uuid), private.vis_ok(uuid, text, uuid[], boolean, boolean),
  private.item_ok(uuid, uuid, boolean, uuid[], jsonb, text, uuid[], boolean), private.item_edit(uuid, uuid, boolean, uuid[], jsonb, text, uuid[], boolean),
  private.item_seen(uuid, text, uuid, boolean, uuid[], jsonb, text, uuid[], boolean), private.may_set_born(uuid) to authenticated;

-- 8. Words that may mean a present is for adults (Jake, Dec 23: "Put in word flag alerts to suggest certain presents as possible
--    age-appropriate items and to hide them with the buyer's consent"; "Have a hidden repository of dozens of adult words").
-- The words live only in this table, which no app user can read; they are loaded separately, never kept in the public repo.
-- The app sends a present's text and gets back only the word in that text that matched, or nothing. A match only asks the
-- person who added it; nothing changes until they say yes. Children, and members whose birthday says under 18, are never asked.
create table if not exists private.adult_words (
  phrase text primary key, cat text not null default '', exceptions text[] not null default '{}');
alter table private.adult_words enable row level security;
revoke all on private.adult_words from public, anon, authenticated;

create or replace function private.adult_match(p_text text) returns text language plpgsql stable security definer set search_path to '' as $$
declare t text; w record; m text;
begin
  -- lower case, punctuation as spaces, so "Wine-colored" reads as "wine colored"
  t := ' ' || regexp_replace(lower(coalesce(p_text, '')), '[^a-z0-9&'']+', ' ', 'g') || ' ';
  t := replace(t, '''', '');
  if length(t) < 3 then return null; end if;
  for w in select a.phrase, a.exceptions from private.adult_words a order by length(a.phrase) desc loop
    -- a word is skipped when one of its exceptions is in the text too (root beer, water gun, Vicks vaporizer ...)
    if t ~ ('\m' || w.phrase || '(s|es)?\M')
       and not exists (select 1 from unnest(w.exceptions) ex where t ~ ('\m' || ex || '(s|es)?\M')) then
      m := substring(coalesce(p_text, '') from ('(?i)\m' || replace(w.phrase, ' ', '[^a-z0-9]+') || '(?:s|es)?\M'));
      return coalesce(m, initcap(w.phrase));
    end if;
  end loop;
  return null;
end $$;

-- one present's text, or several at once (a list already made): the matched words, or nothing for someone who isn't asked
create or replace function public.adult_check(p_household uuid, p_texts text[]) returns text[]
language plpgsql stable security definer set search_path to '' as $$
declare uid uuid := (select auth.uid()); r text[] := '{}'; x text;
begin
  if uid is null or not private.is_member(p_household) or private.child_row(p_household, uid)
     or exists (select 1 from private.member_born b where b.household_id = p_household and b.user_id = uid
                  and b.born > (current_date - interval '18 years')::date) then
    return array_fill(null::text, array[coalesce(array_length(p_texts, 1), 0)]);
  end if;
  foreach x in array coalesce(p_texts[1:200], '{}') loop r := r || private.adult_match(left(x, 600)); end loop;
  return r;
end $$;
revoke all on function public.adult_check(uuid, text[]) from public, anon;
grant execute on function public.adult_check(uuid, text[]) to authenticated;
revoke all on function private.adult_match(text) from public, anon, authenticated;
