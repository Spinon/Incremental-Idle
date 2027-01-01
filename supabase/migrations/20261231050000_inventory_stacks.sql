-- Apply to the test schema after sandbox_operations. No data rewrite.
-- Existing clients can still save v2 until this particular slot is upgraded.
begin;
create or replace function ii_private.guard_inventory_version()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  inv jsonb;
begin
  -- Row locks serialize the check with the write. Keep lease-only updates
  -- available without parsing or rewriting a potentially old game payload.
  if tg_op = 'UPDATE' then
    if new.save_schema_version is not distinct from old.save_schema_version
       and new.save_data is not distinct from old.save_data then return new; end if;
    if old.save_schema_version >= 3 and
       (new.save_schema_version is null or new.save_schema_version < old.save_schema_version) then
      raise exception 'Save schema downgrade blocked' using errcode = '23514';
    end if;
  end if;
  if new.save_schema_version = 3 or new.save_data->'schemaVersion' = '3'::jsonb then
    if new.save_schema_version is distinct from 3 or
       new.save_data->'schemaVersion' is distinct from '3'::jsonb or
       jsonb_typeof(new.save_data->'entries') is distinct from 'object' then
      raise exception 'Inconsistent save schema' using errcode = '23514';
    end if;
    inv := new.save_data #> '{entries,incremental-idle-inventory}';
    if inv is not null and (jsonb_typeof(inv) is distinct from 'string' or
       (inv #>> '{}')::jsonb->'version' is distinct from '3'::jsonb or
       jsonb_typeof((inv #>> '{}')::jsonb->'state') is distinct from 'object') then
      raise exception 'Inventory v3 required' using errcode = '23514';
    end if;
  end if;
  return new;
end
$$;
revoke all on function ii_private.guard_inventory_version() from public, anon, authenticated, service_role;
create or replace trigger guard_inventory_version
  before insert or update of save_schema_version, save_data on public.cloud_saves
  for each row execute function ii_private.guard_inventory_version();

-- Keep the existing role, generation, ownership, revision and session checks.
-- Clones preserve the source version. A newly created empty sandbox starts at v2.
create or replace function public.manage_sandbox(p_slot text, p_action text, p_revision timestamptz default null)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  actor uuid := auth.uid();
  target public.cloud_saves%rowtype;
  main public.cloud_saves%rowtype;
  new_id text := gen_random_uuid()::text;
  stamp timestamptz := date_trunc('milliseconds', clock_timestamp());
  body jsonb;
begin
  if auth.jwt() ->> 'client_id' is not null then return 'denied'; end if;
  if actor is null or p_slot is null or p_slot not in ('sandbox-1','sandbox-2','sandbox-3')
    or p_action is null or p_action not in ('create','clone','discard','recreate')
    or not exists (select 1 from public.game_roles where user_id = actor and role in ('tester','admin'))
    then return 'denied'; end if;
  select * into target from public.cloud_saves where user_id = actor and slot_key = p_slot for update;
  if p_action in ('discard','recreate') then
    if not found then return 'empty'; end if;
    if target.updated_at is distinct from p_revision then return 'changed'; end if;
    if target.metadata->>'activeClientSessionId' is not null and
       (target.metadata->>'activeClientHeartbeatAt')::timestamptz > clock_timestamp() - interval '2 minutes'
       then return 'busy'; end if;
  elsif found then return 'occupied';
  end if;
  if p_action in ('clone','recreate') then
    select * into main from public.cloud_saves where user_id = actor and slot_key = 'default';
    if not found or main.save_schema_version not in (2,3) or
       (main.save_schema_version = 3 and main.save_data->'schemaVersion' is distinct from '3'::jsonb) or
       jsonb_typeof(main.save_data->'entries') is distinct from 'object' then return 'denied'; end if;
  end if;
  if p_action in ('discard','recreate') then
    delete from public.cloud_saves where user_id = actor and slot_key = p_slot and updated_at = p_revision;
    if not found then return 'changed'; end if;
    if p_action = 'discard' then return 'ok'; end if;
  end if;
  body := coalesce(main.save_data, '{"schemaVersion":2,"entries":{}}'::jsonb)
    || jsonb_build_object('localSaveId',new_id,'capturedAt',stamp,
                          'lastActiveAt',floor(extract(epoch from stamp)*1000)::bigint);
  insert into public.cloud_saves(user_id,slot_key,save_data,save_schema_version,game_version,
                                 local_save_id,local_updated_at,metadata)
    values(actor,p_slot,body,coalesce(main.save_schema_version,2),main.game_version,new_id,stamp,jsonb_build_object('source',p_action));
  return 'ok';
exception when unique_violation then return 'occupied';
end
$$;
notify pgrst, 'reload schema';
commit;
