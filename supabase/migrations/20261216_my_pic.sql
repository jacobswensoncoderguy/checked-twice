-- Your own picture (Jake, Dec 16: sticker heads for everyone). Your own person row is hidden from you (people_select),
-- so list_names also returns your own picture, and set_my_pic sets or clears it on the person linked to your account.
drop function if exists public.list_names(uuid);
create function public.list_names(p_household uuid)
 returns table(id text, name text, me boolean, pic text)
 language sql stable security definer set search_path to ''
as $$
  select p.id, left(coalesce(p.data->>'name', ''), 60), coalesce(p.data->>'member' = (select auth.uid())::text, false),
    case when p.data->>'member' = (select auth.uid())::text then p.data->>'pic' end
  from public.people p
  where p.household_id = p_household and private.is_member(p_household)
    and not p.is_private
    and (not coalesce((select auth.uid()) = any(p.hidden_from), false)
         or p.data->>'member' = (select auth.uid())::text)
  order by 2;
$$;
revoke all on function public.list_names(uuid) from public, anon;
grant execute on function public.list_names(uuid) to authenticated;

create or replace function public.set_my_pic(p_household uuid, p_pic text)
 returns void language plpgsql security definer set search_path to ''
as $$
begin
  if not private.is_member(p_household) then raise exception 'Not on this list'; end if;
  if p_pic is not null and (p_pic !~ '^data:image/(jpeg|png);base64,[A-Za-z0-9+/=]+$'
      or length(split_part(p_pic, ',', 2)) not between 100 and 60000) then raise exception 'That picture could not be saved'; end if;
  update public.people set data = case when p_pic is null then data - 'pic' else jsonb_set(data, '{pic}', to_jsonb(p_pic)) end
   where household_id = p_household and data->>'member' = (select auth.uid())::text;
end $$;
revoke all on function public.set_my_pic(uuid, text) from public, anon;
grant execute on function public.set_my_pic(uuid, text) to authenticated;
