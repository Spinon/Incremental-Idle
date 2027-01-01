-- Synthetic data only. A stale v2 writer must lose even without its CAS.
begin;
insert into public.game_roles(user_id, role) values
  ('00000000-0000-0000-0000-000000000002', 'tester');
set local role authenticated;
do $$
declare
  actor uuid := '00000000-0000-0000-0000-000000000002';
  legacy public.cloud_saves%rowtype;
  snapshot jsonb;
  corrupted jsonb;
  stamp timestamptz;
begin
  perform set_config('request.jwt.claim.sub', actor::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub',actor)::text, true);
  select * into strict legacy from public.cloud_saves where user_id=actor and slot_key='default';
  update public.cloud_saves set save_data=save_data || '{"v2":true}'::jsonb
    where user_id=actor and slot_key='default';
  if not found then raise exception 'pre-upgrade v2 write blocked'; end if;
  snapshot := jsonb_build_object('schemaVersion',3,'entries',jsonb_build_object(
    'incremental-idle-inventory','{"version":3,"state":{"consumables":[{"id":"mana","qty":7}]}}'::text));
  update public.cloud_saves set save_data=snapshot,save_schema_version=3,local_save_id='new-device'
    where user_id=actor and slot_key='default' and local_save_id=legacy.local_save_id;
  if not found then raise exception 'upgrade missing'; end if;
  update public.cloud_saves set save_schema_version=2, save_data=legacy.save_data
    where user_id=actor and slot_key='default' and local_save_id=legacy.local_save_id;
  if found then raise exception 'stale CAS replaced v3'; end if;
  begin
    update public.cloud_saves set save_schema_version=2, save_data=legacy.save_data
      where user_id=actor and slot_key='default';
    raise exception 'downgrade allowed';
  exception when check_violation then null;
  end;
  foreach corrupted in array array[legacy.save_data, jsonb_set(snapshot,
    '{entries,incremental-idle-inventory}', to_jsonb('{"version":2,"state":{}}'::text))] loop
    begin
      update public.cloud_saves set save_data=corrupted where user_id=actor and slot_key='default';
      raise exception 'mislabeled data accepted';
    exception when check_violation then null;
    end;
  end loop;
  update public.cloud_saves set metadata='{"lease":true}' where user_id=actor and slot_key='default';
  if not found then raise exception 'metadata blocked'; end if;
  if not exists(select from public.cloud_saves where user_id=actor and slot_key='default'
    and save_data=snapshot and save_schema_version=3) then raise exception 'stack lost'; end if;
  select updated_at into strict stamp from public.cloud_saves where user_id=actor and slot_key='sandbox-1';
  if public.manage_sandbox('sandbox-1','recreate',stamp) <> 'ok' then raise exception 'clone blocked'; end if;
  if not exists(select from public.cloud_saves where user_id=actor and slot_key='sandbox-1'
    and save_data->'entries'=snapshot->'entries' and save_schema_version=3 and sandbox_generation is not null)
    then raise exception 'v3 clone lost inventory'; end if;
  snapshot := jsonb_set(snapshot,'{entries,incremental-idle-inventory}',
    to_jsonb('{"version":3,"state":{"consumables":[{"id":"mana","qty":6}]}}'::text));
  update public.cloud_saves set save_data=snapshot where user_id=actor and slot_key='default';
  if not found then raise exception 'v3 save blocked'; end if;
end
$$;
rollback;
