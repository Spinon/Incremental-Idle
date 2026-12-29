begin;
set local lock_timeout = '3s';

-- Keep unversioned legacy sandboxes intact. Every subsequent creation gets
-- a new server id, independent of the client id and the session heartbeat.
alter table public.cloud_saves add column sandbox_generation uuid;

create schema ii_private;
revoke all on schema ii_private from public, anon, authenticated, service_role;
grant usage on schema ii_private to authenticated;

create table public.game_audit (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default clock_timestamp(),
  actor_id uuid,
  subject_id uuid not null,
  action text not null check (action in ('role_changed','sandbox_created','sandbox_discarded',
    'tool_gold','tool_sand','tool_bits')),
  slot_key text check (slot_key in ('sandbox-1','sandbox-2','sandbox-3')),
  old_role text,
  new_role text
);
alter table public.game_audit enable row level security;
alter table public.game_audit force row level security;
revoke all on public.game_audit from public, anon, authenticated, service_role;
revoke all on sequence public.game_audit_id_seq from public, anon, authenticated, service_role;
grant select on public.game_audit to service_role;
create index game_audit_subject_recent on public.game_audit(subject_id, id desc);

create function ii_private.slot_identity() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.sandbox_generation := case when new.slot_key in ('sandbox-1','sandbox-2','sandbox-3')
      then gen_random_uuid() end;
  elsif (new.user_id, new.slot_key, new.sandbox_generation) is distinct from
        (old.user_id, old.slot_key, old.sandbox_generation) then
    raise exception 'Save identity is immutable' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger guard_slot_identity before insert or update on public.cloud_saves
  for each row execute function ii_private.slot_identity();

-- Record committed changes, including direct operator writes. No snapshots,
-- email addresses, client metadata or session identifiers in the ledger.
create function ii_private.audit_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'game_roles' then
    if tg_op = 'UPDATE' and old.user_id <> new.user_id then
      raise exception 'Role owner is immutable' using errcode = '42501';
    end if;
    if old.role is distinct from new.role then
      insert into public.game_audit(actor_id,subject_id,action,old_role,new_role)
        values(auth.uid(),coalesce(new.user_id,old.user_id),'role_changed',
               coalesce(old.role,'player'),coalesce(new.role,'player'));
    end if;
  elsif coalesce(new.slot_key,old.slot_key) in ('sandbox-1','sandbox-2','sandbox-3') then
    insert into public.game_audit(actor_id,subject_id,action,slot_key)
      values(auth.uid(),coalesce(new.user_id,old.user_id),
             case when tg_op = 'INSERT' then 'sandbox_created' else 'sandbox_discarded' end,
             coalesce(new.slot_key,old.slot_key));
  end if;
  return null;
end
$$;
create trigger audit_game_roles after insert or update or delete on public.game_roles
  for each row execute function ii_private.audit_change();
create trigger audit_sandbox_lifecycle after insert or delete on public.cloud_saves
  for each row execute function ii_private.audit_change();
revoke all on function ii_private.audit_change(), ii_private.slot_identity()
  from public, anon, authenticated, service_role;

create function public.set_game_role(p_user_id uuid, p_role text) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if p_role = 'player' then
    delete from public.game_roles where user_id = p_user_id;
  elsif p_role in ('tester','admin') then
    insert into public.game_roles(user_id,role) values(p_user_id,p_role)
      on conflict (user_id) do update set role = excluded.role
      where public.game_roles.role <> excluded.role;
  else
    raise exception 'Invalid role' using errcode = '22023';
  end if;
end
$$;
revoke all on function public.set_game_role(uuid,text) from public, anon, authenticated;
grant execute on function public.set_game_role(uuid,text) to service_role;

-- The caller cannot choose a subject or an arbitrary audit message.
create function ii_private.authorize_tool(p_slot text, p_tool text, p_generation uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
begin
  -- This definer bypasses RLS. An OAuth client (including Editor 2D) must
  -- never use the player's privileges or write a game audit event.
  if auth.jwt() ->> 'client_id' is not null then return false; end if;
  if actor is null or p_slot is null or p_slot not in ('sandbox-1','sandbox-2','sandbox-3')
      or p_tool is null or p_tool not in ('gold','sand','bits') then return false; end if;
  perform 1 from public.game_roles where user_id = actor and role in ('tester','admin') for share;
  if not found then return false; end if;
  perform 1 from public.cloud_saves where user_id = actor and slot_key = p_slot
    and sandbox_generation is not distinct from p_generation for key share;
  if not found then return false; end if;
  insert into public.game_audit(actor_id,subject_id,action,slot_key)
    values(actor,actor,'tool_' || p_tool,p_slot);
  return true;
end
$$;
create function public.authorize_sandbox_tool(p_slot text, p_tool text, p_generation uuid) returns boolean
language sql security invoker set search_path = '' as $$
  select ii_private.authorize_tool(p_slot,p_tool,p_generation)
$$;

-- Serialize replacements by target. Deletion and insertion share the same
-- transaction; a failed copy (including a racing insert) restores the old row.
create function public.manage_sandbox(p_slot text, p_action text, p_revision timestamptz default null)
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
    if not found or main.save_schema_version <> 2 or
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
    values(actor,p_slot,body,2,main.game_version,new_id,stamp,jsonb_build_object('source',p_action));
  return 'ok';
exception when unique_violation then return 'occupied';
end
$$;
revoke all on function ii_private.authorize_tool(text,text,uuid),
  public.authorize_sandbox_tool(text,text,uuid), public.manage_sandbox(text,text,timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function ii_private.authorize_tool(text,text,uuid),
  public.authorize_sandbox_tool(text,text,uuid), public.manage_sandbox(text,text,timestamptz)
  to authenticated;
notify pgrst, 'reload schema';
commit;
