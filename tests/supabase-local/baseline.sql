-- Synthetic contract for the disposable ii-adm04 Supabase stack only.
-- Run before the sandbox migration. Use real local Auth users, never auth mocks.
begin;

do $$
begin
  if to_regclass('public.cloud_saves') is not null
     or to_regclass('public.game_roles') is not null then
    raise exception 'ADM-04 requires a fresh local stack without cloud_saves or game_roles';
  end if;
end
$$;

create table public.cloud_saves (
  user_id uuid not null references auth.users(id) on delete cascade,
  slot_key text not null default 'default' check (slot_key ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  save_data jsonb not null check (jsonb_typeof(save_data) = 'object'),
  save_schema_version integer not null default 1 check (save_schema_version > 0),
  game_version text,
  local_save_id text,
  local_updated_at timestamptz,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, slot_key)
);

-- Mirror the legacy policies, not the data, of the existing project.
alter table public.cloud_saves enable row level security;
grant all on public.cloud_saves to anon, authenticated, service_role;
create policy "Players can read their own cloud saves" on public.cloud_saves
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Players can insert their own cloud saves" on public.cloud_saves
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Players can update their own cloud saves" on public.cloud_saves
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Players can delete their own cloud saves" on public.cloud_saves
  for delete to authenticated using ((select auth.uid()) = user_id);

create function public.set_cloud_saves_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end
$$;

revoke execute on function public.set_cloud_saves_updated_at() from public, anon, authenticated;
create trigger set_cloud_saves_updated_at
  before update on public.cloud_saves
  for each row execute function public.set_cloud_saves_updated_at();

notify pgrst, 'reload schema';

commit;
