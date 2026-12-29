-- Synthetic baseline ONLY for a new disposable database. Never a migration.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth, public to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
create function auth.jwt() returns jsonb language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true), '')::jsonb
$$;
grant execute on function auth.jwt() to authenticated;
insert into auth.users values
  ('00000000-0000-0000-0000-000000000001'),
  ('00000000-0000-0000-0000-000000000002'),
  ('00000000-0000-0000-0000-000000000003');
create table public.cloud_saves (
  user_id uuid not null references auth.users(id),
  slot_key text not null default 'default',
  save_data jsonb not null default '{}',
  primary key (user_id, slot_key)
);
insert into public.cloud_saves (user_id, slot_key, save_data)
select id, slot, '{"synthetic":true,"preserve":"original"}'::jsonb
from auth.users cross join unnest(array[
  'default', 'sandbox-1', 'sandbox-2', 'sandbox-3', 'sandbox-4', 'legacy'
]) as slot;
-- Deliberately unsafe legacy setup: the migration must contain it.
grant all on public.cloud_saves to public, anon, authenticated;
alter table public.cloud_saves enable row level security;
create policy legacy_allow_everything on public.cloud_saves
  for all to public using (true) with check (true);
