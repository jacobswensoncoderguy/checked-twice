-- Email pictures still owed (Jake, Dec 23: a present added from an order email had no picture, because the phone's
-- picture request failed once and the app didn't try again). mail_list also lists answered order items that have an
-- email picture the app hasn't confirmed yet; the app fills in the picture when that list opens, only on a present
-- with no photo, and then marks the item with mail_photo_done so it isn't asked for again.
-- Rollback: create or replace public.mail_list as in 20261224_mail_more.sql and drop function public.mail_photo_done(uuid, int).

create or replace function public.mail_list() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'accounts', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'provider', provider, 'address', address, 'last_check', last_check,
                   'next_check', next_check, 'error', last_error) order by created_at), '[]'::jsonb)
                 from private.mail_links where user_id = (select auth.uid())),
    'finds', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'store', store, 'order_no', order_no, 'status', status, 'eta', eta,
                'at', mail_at, 'items', items) order by coalesce(mail_at, created_at) desc), '[]'::jsonb)
              from public.mail_finds where user_id = (select auth.uid()) and state = 'new' and jsonb_array_length(items) > 0),
    'news', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'store', store, 'at', delivered_at, 'items', items) order by delivered_at), '[]'::jsonb)
             from public.mail_finds where user_id = (select auth.uid()) and state = 'done' and delivered_at is not null and not delivered_seen),
    'owed', (select coalesce(jsonb_agg(jsonb_build_object('f', f.id, 'i', x.n - 1, 'hid', x.v->>'hid', 'item', x.v->>'item')), '[]'::jsonb)
             from public.mail_finds f cross join lateral jsonb_array_elements(f.items) with ordinality x(v, n)
             where f.user_id = (select auth.uid()) and f.updated_at > now() - interval '30 days'
               and coalesce(x.v->>'img', '') <> '' and coalesce(x.v->>'box', '') <> 'none' and x.v->>'pic' is null
               and coalesce(x.v->>'item', '') not in ('', '-', 'pending', 'saved') and coalesce(x.v->>'hid', '') <> ''));
$$;
revoke all on function public.mail_list() from public, anon;
grant execute on function public.mail_list() to authenticated;

create or replace function public.mail_photo_done(p_id uuid, p_i int) returns void
language sql security definer set search_path = '' as $$
  update public.mail_finds set items = jsonb_set(items, array[p_i::text], (items->p_i) || '{"pic": true}'::jsonb)
  where id = p_id and user_id = (select auth.uid()) and p_i >= 0 and p_i < jsonb_array_length(items);
$$;
revoke all on function public.mail_photo_done(uuid, int) from public, anon;
grant execute on function public.mail_photo_done(uuid, int) to authenticated;
