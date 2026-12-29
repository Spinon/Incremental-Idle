-- Run after fixture.sql + migration in a disposable local database only.
begin;
create schema test_auth;
grant usage on schema test_auth to authenticated, anon;
create function test_auth.ok(condition boolean, label text) returns void
language plpgsql security invoker as $$
begin
  if condition is distinct from true then raise exception 'FAIL: %', label; end if;
end
$$;
create function test_auth.affected(statement text, expected bigint) returns void
language plpgsql security invoker as $$
declare actual bigint;
begin
  execute statement;
  get diagnostics actual = row_count;
  perform test_auth.ok(actual = expected, format('%s: expected %s rows, got %s', statement, expected, actual));
end
$$;
create function test_auth.denied(statement text) returns void
language plpgsql security invoker as $$
begin
  begin
    execute statement;
  exception when insufficient_privilege then return;
  end;
  raise exception 'FAIL: expected SQLSTATE 42501: %', statement;
end
$$;

insert into public.game_roles values
  ('00000000-0000-0000-0000-000000000002', 'tester'),
  ('00000000-0000-0000-0000-000000000003', 'admin');
do $$
begin
  begin
    insert into public.game_roles values ('00000000-0000-0000-0000-000000000001', 'player');
    raise exception 'FAIL: player must be represented by absence';
  exception when check_violation then null;
  end;
  begin
    insert into public.game_roles values ('00000000-0000-0000-0000-000000000001', null);
    raise exception 'FAIL: null role accepted';
  exception when not_null_violation then null;
  end;
  begin
    insert into public.game_roles values ('00000000-0000-0000-0000-000000000002', 'admin');
    raise exception 'FAIL: duplicate user role accepted';
  exception when unique_violation then null;
  end;
  begin
    insert into public.game_roles values ('00000000-0000-0000-0000-000000000099', 'tester');
    raise exception 'FAIL: nonexistent auth user accepted';
  exception when foreign_key_violation then null;
  end;
end
$$;
select test_auth.ok(
  not has_table_privilege('authenticated', 'public.game_roles', 'INSERT')
  and not has_table_privilege('authenticated', 'public.game_roles', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.game_roles', 'DELETE')
  and not has_table_privilege('authenticated', 'public.game_roles', 'TRUNCATE')
  and not has_table_privilege('anon', 'public.game_roles', 'SELECT'), 'role ACLs');
select test_auth.ok(
  not has_table_privilege('authenticated', 'public.cloud_saves', 'TRUNCATE')
  and not has_table_privilege('authenticated', 'public.cloud_saves', 'MAINTAIN')
  and not has_table_privilege('anon', 'public.cloud_saves', 'SELECT'), 'save ACLs');
select test_auth.ok(exists (
  select 1 from pg_policies where schemaname = 'public' and tablename = 'cloud_saves'
  and policyname = 'legacy_allow_everything' and permissive = 'PERMISSIVE'
), 'legacy permissive policy preserved');
select test_auth.ok(exists (
  select 1 from pg_policies where schemaname = 'public' and tablename = 'cloud_saves'
  and policyname = 'cloud_saves_slot_boundary' and permissive = 'RESTRICTIVE'
  and cmd = 'ALL' and qual is not null and with_check is not null
), 'restrictive USING and WITH CHECK');

do $$
declare
  actor uuid;
  other uuid;
  i integer;
  slot text;
  allowed boolean;
begin
  for i in 1..3 loop
    actor := ('00000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid;
    other := ('00000000-0000-0000-0000-' || lpad((i % 3 + 1)::text, 12, '0'))::uuid;
    perform set_config('request.jwt.claim.sub', actor::text, true);
    -- Forged user/app metadata must not grant player sandbox access.
    perform set_config('request.jwt.claims', json_build_object(
      'sub', actor, 'role', 'authenticated',
      'user_metadata', json_build_object('role', 'admin', 'tester', true),
      'app_metadata', json_build_object('role', 'admin')
    )::text, true);
    set local role authenticated;
    perform test_auth.ok(current_user = 'authenticated', 'not executing as superuser');
    perform test_auth.ok((select count(*) from public.game_roles) = case when i = 1 then 0 else 1 end, 'only own profile');
    perform test_auth.ok(not exists (select 1 from public.game_roles where user_id <> actor), 'no third-party roles');
    perform test_auth.ok((select count(*) from public.cloud_saves) = case when i = 1 then 1 else 4 end, 'visible slots');
    perform test_auth.ok(not exists (select 1 from public.cloud_saves where user_id <> actor), 'no third-party saves');
    perform test_auth.affected(format('update public.cloud_saves set save_data = ''{}'' where user_id = %L', other), 0);
    perform test_auth.affected(format('delete from public.cloud_saves where user_id = %L', other), 0);
    perform test_auth.denied(format('insert into public.cloud_saves(user_id,slot_key) values (%L,''default'')', other));
    perform test_auth.denied(format('insert into public.cloud_saves(user_id,slot_key) values (%L,''sandbox-1'') on conflict(user_id,slot_key) do update set save_data = ''{}''', other));
    perform test_auth.denied(format('update public.cloud_saves set user_id = %L where user_id = %L and slot_key = ''default''', other, actor));
    perform test_auth.denied(format('update public.cloud_saves set slot_key = ''sandbox-99'' where user_id = %L and slot_key = ''default''', actor));
    perform test_auth.denied(format('update public.cloud_saves set slot_key = null where user_id = %L and slot_key = ''default''', actor));
    if i = 1 then
      perform test_auth.denied(format('update public.cloud_saves set slot_key = ''sandbox-1'' where user_id = %L and slot_key = ''default''', actor));
    end if;

    foreach slot in array array['default','sandbox-1','sandbox-2','sandbox-3','sandbox-4','legacy','','Sandbox-1','sandbox-01','sandbox-1 '] loop
      allowed := slot = 'default' or (i > 1 and slot in ('sandbox-1','sandbox-2','sandbox-3'));
      if allowed then
        perform test_auth.affected(format('update public.cloud_saves set save_data = ''{"updated":true}'' where user_id = %L and slot_key = %L', actor, slot), 1);
        perform test_auth.affected(format('insert into public.cloud_saves(user_id,slot_key) values (%L,%L) on conflict(user_id,slot_key) do update set save_data = ''{"upsert":true}''', actor, slot), 1);
        perform test_auth.affected(format('delete from public.cloud_saves where user_id = %L and slot_key = %L', actor, slot), 1);
        perform test_auth.affected(format('insert into public.cloud_saves(user_id,slot_key) values (%L,%L)', actor, slot), 1);
      else
        perform test_auth.affected(format('select * from public.cloud_saves where user_id = %L and slot_key = %L', actor, slot), 0);
        perform test_auth.affected(format('update public.cloud_saves set save_data = ''{}'' where user_id = %L and slot_key = %L', actor, slot), 0);
        perform test_auth.affected(format('delete from public.cloud_saves where user_id = %L and slot_key = %L', actor, slot), 0);
        perform test_auth.denied(format('insert into public.cloud_saves(user_id,slot_key) values (%L,%L)', actor, slot));
        perform test_auth.denied(format('insert into public.cloud_saves(user_id,slot_key) values (%L,%L) on conflict(user_id,slot_key) do update set save_data = ''{}''', actor, slot));
      end if;
    end loop;
    perform test_auth.affected(format('delete from public.cloud_saves where user_id = %L and slot_key = ''default''', actor), 1);
    perform test_auth.affected(format('insert into public.cloud_saves(user_id) values (%L)', actor), 1);
    perform test_auth.denied(format('insert into public.game_roles values (%L,''admin'')', actor));
    perform test_auth.denied('update public.game_roles set role = ''admin''');
    perform test_auth.denied('delete from public.game_roles');
    perform test_auth.denied('truncate public.game_roles');
    perform test_auth.denied('truncate public.cloud_saves');
    reset role;
  end loop;
end
$$;

-- Future accidental broad policies and DML grants still cannot elevate users.
grant select, insert, update, delete on public.game_roles to authenticated, anon;
grant select, insert, update, delete on public.cloud_saves to anon;
create policy test_accidental_role_access on public.game_roles
  for all to public using (true) with check (true);
set local role authenticated;
select test_auth.ok((select count(*) from public.game_roles) = 1, 'role read restriction survives permissive policy');
select test_auth.denied('insert into public.game_roles values (''00000000-0000-0000-0000-000000000001'',''admin'')');
select test_auth.affected('update public.game_roles set role = ''tester''', 0);
select test_auth.affected('delete from public.game_roles', 0);
reset role;

-- Even an anon role with a forged subject and accidental grants sees nothing.
set local role anon;
select test_auth.affected('select * from public.cloud_saves', 0);
select test_auth.affected('select * from public.game_roles', 0);
select test_auth.affected('update public.cloud_saves set save_data = ''{}''', 0);
select test_auth.affected('delete from public.cloud_saves', 0);
select test_auth.denied('insert into public.cloud_saves(user_id) values (''00000000-0000-0000-0000-000000000003'')');
select test_auth.denied('insert into public.game_roles values (''00000000-0000-0000-0000-000000000001'',''admin'')');
reset role;
select set_config('request.jwt.claim.sub', '', true);
set local role authenticated;
select test_auth.affected('select * from public.cloud_saves', 0);
select test_auth.affected('select * from public.game_roles', 0);
select test_auth.denied('insert into public.cloud_saves(user_id) values (''00000000-0000-0000-0000-000000000001'')');
reset role;

-- Only the trusted backend / database administrator can change profiles.
set local role service_role;
delete from public.game_roles where user_id = '00000000-0000-0000-0000-000000000002';
update public.game_roles set role = 'tester' where user_id = '00000000-0000-0000-0000-000000000003';
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', true);
set local role authenticated;
select test_auth.affected('select * from public.game_roles', 0);
select test_auth.affected('select * from public.cloud_saves', 1);
select test_auth.affected('update public.cloud_saves set save_data = ''{}'' where slot_key = ''sandbox-1''', 0);
select test_auth.affected('delete from public.cloud_saves where slot_key = ''sandbox-1''', 0);
select test_auth.denied('insert into public.cloud_saves(user_id,slot_key) values (''00000000-0000-0000-0000-000000000002'',''sandbox-1'') on conflict(user_id,slot_key) do update set save_data = ''{}''');
select test_auth.affected('update public.cloud_saves set save_data = ''{}'' where slot_key = ''default''', 1);
reset role;
select test_auth.ok((select count(*) from public.cloud_saves where slot_key = 'sandbox-1') = 3, 'revocation preserves sandbox saves');
select test_auth.ok((select count(*) from public.cloud_saves where slot_key in ('legacy','sandbox-4') and save_data->>'preserve' = 'original') = 6, 'inaccessible legacy rows preserved');

set local role service_role;
delete from public.game_roles where user_id = '00000000-0000-0000-0000-000000000003';
insert into public.game_roles values ('00000000-0000-0000-0000-000000000002', 'tester');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', true);
set local role authenticated;
select test_auth.affected('select * from public.game_roles', 0);
select test_auth.affected('select * from public.cloud_saves', 1);
select test_auth.denied('insert into public.cloud_saves(user_id,slot_key) values (''00000000-0000-0000-0000-000000000003'',''sandbox-2'') on conflict(user_id,slot_key) do update set save_data = ''{}''');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', true);
set local role authenticated;
select test_auth.affected('select * from public.cloud_saves', 4);
reset role;
-- Availability does not depend on the old permissive policy.
drop policy legacy_allow_everything on public.cloud_saves;
set local role authenticated;
select test_auth.affected('select * from public.cloud_saves', 4);
select test_auth.affected('update public.cloud_saves set save_data = ''{}'' where slot_key = ''sandbox-2''', 1);
reset role;
rollback;
