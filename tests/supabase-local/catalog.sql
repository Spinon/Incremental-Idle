-- ADM-04: compare logical definitions and grants, never rows or physical IDs.
with clients as (
  select oid, rolname, rolsuper or rolbypassrls as bypass_rls
  from pg_roles where rolname in ('anon', 'authenticated', 'service_role')
), relations as (
  select oid, relname, relowner, relacl, relrowsecurity, relforcerowsecurity
  from pg_class
  where relnamespace = 'public'::regnamespace and relkind = 'r'
    and relname in ('cloud_saves', 'game_roles', 'game_audit')
), objects(kind, id, col, label, acl, details) as (
  -- NULL means built-in defaults; an explicit empty ACL grants nothing.
  select 'table', r.oid, 0::smallint, r.relname,
    coalesce(r.relacl, acldefault('r', r.relowner)),
    jsonb_build_object(
      'owner', pg_get_userbyid(r.relowner),
      'rls', r.relrowsecurity, 'force_rls', r.relforcerowsecurity,
      'constraints', (select jsonb_object_agg(c.conname, pg_get_constraintdef(c.oid))
                      from pg_constraint c where c.conrelid = r.oid),
      'triggers', (select jsonb_object_agg(t.tgname, jsonb_build_object(
                     'definition', pg_get_triggerdef(t.oid), 'enabled', t.tgenabled))
                   from pg_trigger t where t.tgrelid = r.oid and not t.tgisinternal),
      'policies', (select jsonb_object_agg(p.policyname, jsonb_build_object(
                     'command', p.cmd, 'mode', p.permissive,
                     'roles', array(select role_name from unnest(p.roles) as u(role_name)
                                    order by role_name collate "C"),
                     'using', p.qual, 'check', p.with_check))
                   from pg_policies p where p.schemaname = 'public' and p.tablename = r.relname)
    )
  from relations r
  union all
  select 'column', r.oid, a.attnum, a.attname, a.attacl,
    jsonb_build_object(
      'name', a.attname, 'type', format_type(a.atttypid, a.atttypmod),
      'not_null', a.attnotnull, 'default', pg_get_expr(d.adbin, d.adrelid),
      'identity', a.attidentity, 'generated', a.attgenerated
    )
  from relations r join pg_attribute a on a.attrelid = r.oid
  left join pg_attrdef d on d.adrelid = r.oid and d.adnum = a.attnum
  where a.attnum > 0 and not a.attisdropped
  union all
  select 'function', f.oid, 0::smallint, f.proname,
    coalesce(f.proacl, acldefault('f', f.proowner)),
    jsonb_build_object('owner', pg_get_userbyid(f.proowner), 'definition', pg_get_functiondef(f.oid))
  from pg_proc f
  where f.pronamespace in ('public'::regnamespace, to_regnamespace('ii_private')) and f.prokind = 'f'
    and f.proname in ('set_cloud_saves_updated_at', 'cloud_session_clock', 'manage_sandbox',
      'set_game_role', 'authorize_sandbox_tool', 'authorize_tool', 'slot_identity', 'audit_change')
), snapshots as (
  select kind, id, col, label, details || jsonb_build_object(
    'acl', array(
      select jsonb_build_object(
        'grantor', pg_get_userbyid(g.grantor),
        'grantee', case when g.grantee = 0 then 'PUBLIC' else pg_get_userbyid(g.grantee) end,
        'privilege', g.privilege_type, 'grantable', g.is_grantable)
      from aclexplode(o.acl) g
      order by (case when g.grantee = 0 then 'PUBLIC' else pg_get_userbyid(g.grantee) end) collate "C",
               pg_get_userbyid(g.grantor) collate "C", g.privilege_type collate "C", g.is_grantable
    ),
    'effective', (select jsonb_object_agg(c.rolname, array(
      select privilege || suffix
      from unnest(case o.kind
        when 'function' then array['EXECUTE']
        when 'column' then array['SELECT','INSERT','UPDATE','REFERENCES']
        else array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN']
      end) as rights(privilege)
      cross join (values (''), (' WITH GRANT OPTION')) as options(suffix)
      where case o.kind
        when 'function' then has_function_privilege(c.oid, o.id, privilege || suffix)
        when 'column' then has_column_privilege(c.oid, o.id, o.col, privilege || suffix)
        else has_table_privilege(c.oid, o.id, privilege || suffix)
      end order by (privilege || suffix) collate "C"
    )) from clients c)
  ) as snapshot
  from objects o
)
select jsonb_build_object(
  'clients', (select jsonb_object_agg(rolname, jsonb_build_object(
                'schema_usage', has_schema_privilege(oid, 'public', 'USAGE'), 'bypass_rls', bypass_rls,
                'private_usage', has_schema_privilege(oid, to_regnamespace('ii_private'), 'USAGE'),
                'audit_sequence', has_sequence_privilege(oid, to_regclass('public.game_audit_id_seq'), 'USAGE,SELECT,UPDATE')))
              from clients),
  'tables', (select jsonb_object_agg(t.label, t.snapshot || jsonb_build_object(
               'columns', array(select a.snapshot from snapshots a
                                where a.kind = 'column' and a.id = t.id order by a.col)))
             from snapshots t where t.kind = 'table'),
  'functions', (select jsonb_object_agg(label, snapshot) from snapshots where kind = 'function')
)::text;
