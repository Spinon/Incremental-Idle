begin;
set local lock_timeout = '3s';

-- Fail closed if the unversioned baseline is missing; do not recreate saves.
do $$
begin
  if to_regclass('public.cloud_saves') is null then
    raise exception 'Prerequisite missing: public.cloud_saves';
  end if;
end
$$;

create table public.game_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('tester', 'admin'))
);

alter table public.game_roles enable row level security;
alter table public.game_roles force row level security;
revoke all on public.game_roles from public, anon, authenticated;
grant select on public.game_roles to authenticated;
grant select, insert, update, delete on public.game_roles to service_role;

create policy game_roles_read_own on public.game_roles
  for select to authenticated using (user_id = (select auth.uid()));
create policy game_roles_read_boundary on public.game_roles
  as restrictive for select to public
  using (current_user = 'authenticated' and user_id = (select auth.uid()));
-- Defense in depth against a later accidental permissive policy / DML grant.
create policy game_roles_no_client_insert on public.game_roles
  as restrictive for insert to public with check (false);
create policy game_roles_no_client_update on public.game_roles
  as restrictive for update to public using (false) with check (false);
create policy game_roles_no_client_delete on public.game_roles
  as restrictive for delete to public using (false);

alter table public.cloud_saves enable row level security;
alter table public.cloud_saves force row level security;
revoke all on public.cloud_saves from public, anon, authenticated;
grant select, insert, update, delete on public.cloud_saves to authenticated;

-- Keep the four existing owner policies. Only supply a fallback for
-- installations that lack this set, including the isolated legacy fixture.
do $$
begin
  if (select count(distinct cmd) from pg_policies
      where schemaname = 'public' and tablename = 'cloud_saves'
        and permissive = 'PERMISSIVE' and roles = '{authenticated}'
        and cmd in ('SELECT', 'INSERT', 'UPDATE', 'DELETE')) < 4 then
    create policy cloud_saves_authenticated_own on public.cloud_saves
      for all to authenticated
      using (user_id = (select auth.uid()))
      with check (user_id = (select auth.uid()));
  end if;
end
$$;

-- PUBLIC scope also blocks anon despite any existing permissive policy/grant.
-- No SECURITY DEFINER helper and no user-editable JWT metadata are involved.
create policy cloud_saves_slot_boundary on public.cloud_saves
  as restrictive for all to public
  using (
    current_user = 'authenticated'
    and user_id = (select auth.uid())
    and (
      slot_key = 'default'
      or (
        slot_key in ('sandbox-1', 'sandbox-2', 'sandbox-3')
        and exists (
          select 1 from public.game_roles r
          where r.user_id = (select auth.uid()) and r.role in ('tester', 'admin')
        )
      )
    )
  )
  with check (
    current_user = 'authenticated'
    and user_id = (select auth.uid())
    and (
      slot_key = 'default'
      or (
        slot_key in ('sandbox-1', 'sandbox-2', 'sandbox-3')
        and exists (
          select 1 from public.game_roles r
          where r.user_id = (select auth.uid()) and r.role in ('tester', 'admin')
        )
      )
    )
  );

commit;
