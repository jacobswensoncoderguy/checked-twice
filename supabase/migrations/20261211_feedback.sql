-- Feedback bubble (Jake, Dec 11): anyone signed in can send a problem or an idea from the page. People can only add
-- rows, never read or change them; Claude reads them with the database owner's access and sets status.
create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  household uuid references public.households(id) on delete set null,
  name text check (length(name) <= 80),
  kind text not null check (kind in ('problem', 'idea')),
  body text not null check (length(body) between 1 and 2000),
  page text check (length(page) <= 200),
  version text check (length(version) <= 40),
  shot text check (length(shot) <= 260000),
  status text not null default 'new' check (status in ('new', 'approved', 'declined', 'done'))
);
alter table public.feedback enable row level security;
revoke all on public.feedback from public, anon, authenticated;
grant insert (household, name, kind, body, page, version, shot) on public.feedback to authenticated;
drop policy if exists feedback_add on public.feedback;
create policy feedback_add on public.feedback for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'new' and (household is null or private.is_member(household)));
