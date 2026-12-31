-- Alexa: which skills may talk to the board, and the one approval that points them here. The ids are put in on the live database only. Safe to run twice.
create table if not exists vestaboard.alexa(one boolean primary key default true check (one), client_id text not null default '', skills text[] not null default '{}',
  secret text not null default encode(extensions.gen_random_bytes(32), 'hex'), open_until timestamptz, log jsonb not null default '[]');
alter table vestaboard.alexa enable row level security;
revoke all on vestaboard.alexa from public, anon, authenticated, service_role;
insert into vestaboard.alexa default values on conflict do nothing;
