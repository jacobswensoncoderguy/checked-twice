-- Store-page reads (Add from a link, price-drop watch) keep their own daily count, apart from Find best price and shopping,
-- so they can never use up the shared 300-a-day price limit (reviewer, Dec 13). Same function, one change: the daily total
-- only adds up rows of the same kind as the caller (who starting "link:" or not).
create or replace function private.price_take(p_who text, p_cap integer, p_global integer)
 returns integer language plpgsql security definer set search_path to ''
as $function$
declare d date := (now() at time zone 'America/Boise')::date; tot int; n int;
begin
  perform pg_advisory_xact_lock(hashtext('price_take'));
  select coalesce(sum(count), 0) into tot from public.price_usage
    where day = d and (who like 'link:%') = (p_who like 'link:%');
  if tot >= p_global then return -2; end if;
  insert into public.price_usage(who, day, count) values (p_who, d, 1)
    on conflict (who, day) do update set count = public.price_usage.count + 1
    where public.price_usage.count < p_cap
    returning count into n;
  return coalesce(n, -1);
end; $function$;
