-- Trivia: when the answer comes, the question stays up above it. Safe to run twice.
-- A question that leaves no room for its answer is never drawn, so feed_take drops it when it arrives and spoken trivia passes over it.
create or replace function vestaboard.feed_draw(i vestaboard.feed_items, p_answer boolean default false) returns text
language plpgsql immutable set search_path to '' as $function$
declare h text := case when i.feed='trivia' then 'TRIVIA' else vestaboard.board_text(i.head) end;
  a text[]; r text[]; n int; must boolean := i.feed='news' or (i.feed='sayings' and coalesce(i.head,'') <> '');
begin
  a := vestaboard.wrap(vestaboard.board_text(i.body), 22, case when must then 5 else 6 end);
  if a is null then return null; end if;
  n := cardinality(a);
  if i.feed='trivia' then
    r := vestaboard.wrap(vestaboard.board_text(i.answer), 22, 6 - n);
    if r is null then return null; end if;
    -- an empty line between them whenever there is one to spare
    if p_answer then return array_to_string(a || case when n + cardinality(r) < 6 then array[''] else '{}'::text[] end || r, '|'); end if;
  end if;
  if h <> '' and n <= 4 then a := array[h,'']||a; n := n+2; elsif must then a := h||a; n := n+1; end if;
  if i.credit <> '' and n <= 4 then a := a||array['','- '||i.credit]; elsif i.credit <> '' and n = 5 then a := a||('- '||i.credit); end if;
  return array_to_string(a,'|');
end $function$;
revoke execute on function vestaboard.feed_draw(vestaboard.feed_items, boolean) from public, anon, authenticated;

-- the few already waiting that don't fit are passed over
update vestaboard.feed_items i set shown_at = now() where i.feed = 'trivia' and i.shown_at is null and vestaboard.feed_draw(i) is null;
