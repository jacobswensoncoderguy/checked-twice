-- Dec 16: switching a list to a birthday list saves the colors, the birthday person and their linked account in one step,
-- with its open invite links removed, so a failure part way can't leave the list half switched. Same checks as before; p_look null keeps the colors.
drop function if exists public.set_bday(uuid, text, text);
create or replace function public.set_bday(p_household uuid, p_for text, p_email text, p_look text default null)
 returns void language plpgsql security definer set search_path to ''
as $$
declare e text := nullif(lower(trim(p_email)), '');
begin
  if not private.is_owner(p_household) then raise exception 'Only the list owner can change who this birthday list is for' using errcode = '42501'; end if;
  if e is not null and e !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'That email doesn''t look right' using errcode = '22023'; end if;
  if e is not null then
    insert into private.bday_keys(household_id, key) values (p_household, md5(e)) on conflict (household_id) do update set key = excluded.key;
  end if;
  update public.households h set bday_for = coalesce(p_for, h.bday_for), look = coalesce(p_look, h.look),
    bday_user = coalesce(h.bday_user, (select nullif(p.data->>'member', '')::uuid from public.people p where p.household_id = h.id and p.id = coalesce(p_for, h.bday_for)))
  where h.id = p_household;
  if not exists(select 1 from public.households where id = p_household and (bday_for is not null or bday_user is not null)) then
    raise exception 'This isn''t a birthday list' using errcode = '22023';
  end if;
  -- a birthday list takes invites only for one email, so open invite links made before the switch go
  delete from public.invites where household_id = p_household and email is null and accepted_at is null;
end; $$;
revoke all on function public.set_bday(uuid, text, text, text) from public, anon;
grant execute on function public.set_bday(uuid, text, text, text) to authenticated;
