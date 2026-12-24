-- Rollback for 20261229_present_visibility.sql: today's rule (5- and 6-argument item_ok / item_seen) and its callers come back,
-- the new triggers and functions go. The new columns and birthdays stay (harmless, unused); drop them by hand if wanted.
create or replace function private.item_ok(hid uuid, cb uuid, priv boolean, hf uuid[], f jsonb) returns boolean language sql stable security definer set search_path to '' as $function$
  select private.can_see(hid, cb, priv, hf)
     and (cb = (select auth.uid())
          or (not coalesce((select auth.uid()) = any(private.people_block(hid, f)), false)
              and not private.my_entry(hid, f)));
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
grant execute on function private.item_ok(uuid, uuid, boolean, uuid[], jsonb), private.item_seen(uuid, text, uuid, boolean, uuid[], jsonb) to authenticated;
drop policy if exists items_select on public.items; drop policy if exists items_update on public.items; drop policy if exists items_delete on public.items;
create policy items_select on public.items for select to authenticated using ((select private.item_seen(household_id, id, created_by, is_private, hidden_from, data->'for')));
create policy items_update on public.items for update to authenticated using ((select private.item_ok(household_id, created_by, is_private, hidden_from, data->'for'))) with check ((select private.is_member(household_id)));
create policy items_delete on public.items for delete to authenticated using ((select private.item_ok(household_id, created_by, is_private, hidden_from, data->'for')));
create or replace function private.file_item(p_name text, edit boolean) returns boolean language sql stable security definer set search_path to '' as $function$
  select coalesce((storage.foldername(p_name))[1] ~ '^[0-9a-f-]{36}$', false)
     and exists (select 1 from public.items i
       where i.household_id = ((storage.foldername(p_name))[1])::uuid and i.id = split_part(storage.filename(p_name), '.', 1)
         and case when edit then private.item_ok(i.household_id, i.created_by, i.is_private, i.hidden_from, i.data->'for')
                  else private.item_seen(i.household_id, i.id, i.created_by, i.is_private, i.hidden_from, i.data->'for') end);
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
        and private.item_ok(i.household_id, i.created_by, i.is_private, i.hidden_from, i.data->'for'))
    else (storage.foldername(p_name))[2] = (select auth.uid())::text
  end;
$function$;
create or replace function private.file_gone(p_name text) returns boolean language sql stable security definer set search_path to '' as $function$
  select coalesce((storage.foldername(p_name))[1] ~ '^[0-9a-f-]{36}$', false)
     and not exists (select 1 from public.items i
       where i.household_id = ((storage.foldername(p_name))[1])::uuid and i.id = split_part(storage.filename(p_name), '.', 1))
     and exists (select 1 from private.items_gone g
       where g.household_id = ((storage.foldername(p_name))[1])::uuid and g.id = split_part(storage.filename(p_name), '.', 1)
         and g.gone_at > now() - interval '7 days'
         and private.item_ok(g.household_id, g.created_by, g.is_private, g.hidden_from, g.f));
$function$;
do $$
declare fn text; d text;
begin
  foreach fn in array array['private.activity_report()', 'private.usage_report()', 'public.mail_admin(text, jsonb)'] loop
    d := pg_get_functiondef(fn::regprocedure);
    d := replace(d, 'private.item_ok(i.household_id, i.created_by, i.is_private, i.hidden_from, i.data->''for'', i.vis, i.shown_to, i.adult)',
                    'private.item_ok(i.household_id, i.created_by, i.is_private, i.hidden_from, i.data->''for'')');
    execute d;
  end loop;
end $$;
drop trigger if exists items_vis_guard on public.items; drop trigger if exists wish_vis_to_copy on public.items; drop trigger if exists member_left on public.household_members;
drop function if exists public.present_seers(uuid, text, jsonb, boolean, uuid[], text, uuid[], boolean);
drop function if exists public.member_births(uuid); drop function if exists public.set_member_birthday(uuid, uuid, date);
drop function if exists private.item_seen(uuid, text, uuid, boolean, uuid[], jsonb, text, uuid[], boolean);
drop function if exists private.item_edit(uuid, uuid, boolean, uuid[], jsonb, text, uuid[], boolean);
drop function if exists private.item_ok(uuid, uuid, boolean, uuid[], jsonb, text, uuid[], boolean);
