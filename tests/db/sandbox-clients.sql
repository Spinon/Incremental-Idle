-- Synthetic accounts and slots from fixture.sql only.
begin;
insert into public.game_roles(user_id, role) values
  ('00000000-0000-0000-0000-000000000002', 'tester'),
  ('00000000-0000-0000-0000-000000000003', 'admin');

set local role authenticated;
do $$
declare
  actor uuid;
begin
  if public.cloud_session_clock() is distinct from floor(extract(epoch from statement_timestamp()) * 1000)::bigint then
    raise exception 'Wrong session clock';
  end if;
  foreach actor in array array['00000000-0000-0000-0000-000000000002'::uuid,
                               '00000000-0000-0000-0000-000000000003'::uuid] loop
    perform set_config('request.jwt.claim.sub', actor::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', actor, 'client_id', 'editor')::text, true);
    if public.authorize_sandbox_tool('sandbox-1', 'sand', null) is distinct from false
      or public.manage_sandbox('sandbox-1', 'discard', null) is distinct from 'denied' then
      raise exception 'OAuth session was allowed';
    end if;
    perform set_config('request.jwt.claims', jsonb_build_object('sub', actor)::text, true);
    if public.authorize_sandbox_tool('sandbox-1', 'gold', null) is distinct from true then
      raise exception 'Direct game session was denied';
    end if;
  end loop;
end
$$;
reset role;
do $$
begin
  if (select count(*) from public.game_audit where action='tool_gold') <> 2
    or exists (select 1 from public.game_audit where action='tool_sand') then
    raise exception 'Unexpected audit events';
  end if;
end
$$;
rollback;
