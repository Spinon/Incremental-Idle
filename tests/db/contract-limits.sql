-- Deliberate counterexamples: RLS is not content validation or a session lock.
begin;
insert into public.game_roles values ('00000000-0000-0000-0000-000000000002', 'tester');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', true);
set local role authenticated;
do $$
declare
  affected bigint;
  occupied public.cloud_saves%rowtype;
begin
  select * into strict occupied from public.cloud_saves
    where user_id = auth.uid() and slot_key = 'sandbox-1';
  begin
    insert into public.cloud_saves(user_id, slot_key, save_data, save_schema_version,
      game_version, local_save_id, local_updated_at, metadata)
    select user_id, 'sandbox-1', save_data || '{"localSaveId":"synthetic-clone"}',
      save_schema_version, game_version, 'synthetic-clone', local_updated_at,
      '{"source":"sandbox-clone"}'
    from public.cloud_saves where user_id = auth.uid() and slot_key = 'default';
    raise exception 'FAIL: occupied clone must reject INSERT';
  exception when unique_violation then null;
  end;
  if not exists (
    select 1 from public.cloud_saves s
    where s.user_id = auth.uid() and s.slot_key = 'sandbox-1'
      and s is not distinct from occupied
  ) then raise exception 'FAIL: rejected clone changed occupied destination'; end if;

  -- No source proof is required; a permitted client can write arbitrary JSON
  -- and erase the synthetic session lock without supplying an ownership filter.
  update public.cloud_saves set save_data = '[null, "synthetic-not-a-save"]',
    save_schema_version = -1, metadata = '{}'
    where user_id = auth.uid() and slot_key = 'sandbox-1';
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'FAIL: expected content/lock boundary counterexample'; end if;
  delete from public.cloud_saves where user_id = auth.uid() and slot_key = 'sandbox-2';
  update public.cloud_saves set slot_key = 'sandbox-2'
    where user_id = auth.uid() and slot_key = 'default';
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'FAIL: allowed-slot rename counterexample'; end if;
end
$$;
reset role;
rollback;
