// ADM-04: no connection arguments, host mounts, published ports or existing volumes.
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'

const image = 'public.ecr.aws/supabase/postgres:17.6.1.104'
const file = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const authorization = file('../../supabase/migrations/20261220121003_sandbox_slot_authorization.sql')
const clock = file('../../supabase/migrations/20261220121501_cloud_session_clock.sql')
const operations = file('../../supabase/migrations/20261220143230_sandbox_operations.sql')
const inventory = file('../../supabase/migrations/20261231050000_inventory_stacks.sql')
const ids = [1, 2, 3].map(n => '00000000-0000-0000-0000-00000000000' + n)
const containers = new Set()

function docker(args, input) {
  const result = spawnSync('docker', args, { input, windowsHide: true, timeout: 60000 })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error('Docker ' + args[0] + ': ' + result.stderr.toString().slice(0, 600))
  return result.stdout
}

function exec(id, args, input) {
  assert.ok(containers.has(id))
  return docker(['exec', '-i', id, ...args], input)
}

function sql(id, query, user = 'supabase_admin') {
  return exec(id, ['psql', '-XqAtw', '-v', 'ON_ERROR_STOP=1', '-U', user, '-d', 'postgres'], query)
    .toString().trim()
}

async function start() {
  const password = randomUUID()
  const id = docker(['run', '--rm', '--detach', '--network=none', '--pull=never',
    '--label', 'ii.adm04=restore', '--env', 'POSTGRES_PASSWORD=' + password, '--env', 'PGPASSWORD=' + password, image])
    .toString().trim()
  assert.match(id, /^[a-f0-9]{64}$/)
  containers.add(id)
  const deadline = Date.now() + 60000
  while (Date.now() < deadline) {
    // The entrypoint's temporary bootstrap server only accepts Unix sockets.
    try {
      exec(id, ['pg_isready', '-h', '127.0.0.1', '-U', 'supabase_admin', '-d', 'postgres'])
      if (sql(id, "select to_regprocedure('auth.uid()') is not null") === 't') break
    } catch { /* server may still be starting */ }
    await delay(300)
  }
  if (Date.now() >= deadline) throw new Error('Supabase PostgreSQL did not finish starting')
  // Standalone Postgres lacks the helper installed by GoTrue in the full stack.
  if (sql(id, "select to_regprocedure('auth.jwt()') is null") === 't') {
    sql(id, `create function auth.jwt() returns jsonb language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claim', true), ''),
                      nullif(current_setting('request.jwt.claims', true), ''))::jsonb
    $$`)
  }
  return id
}

function stop(id) {
  assert.ok(containers.has(id))
  docker(['rm', '--force', id])
  containers.delete(id)
}

function backup(id) {
  // Only synthetic auth.users rows are needed for the two foreign keys.
  const dump = (...args) => exec(id, ['pg_dump', '-Fc', '-w', '-U', 'supabase_admin', '-d', 'postgres', ...args])
  const schemas = ['--schema=public']
  if (sql(id, "select to_regnamespace('ii_private') is not null") === 't') schemas.push('--schema=ii_private')
  return { users: dump('--data-only', '--table=auth.users'), game: dump(...schemas) }
}

function restore(id, copy) {
  assert.equal(sql(id, "select count(*) from auth.users"), '0')
  assert.equal(sql(id, "select to_regclass('public.cloud_saves') is null"), 't')
  const args = ['pg_restore', '--single-transaction', '--exit-on-error', '-w',
    '-U', 'supabase_admin', '-d', 'postgres']
  exec(id, args, copy.users)
  // The fresh Supabase image already owns public. Keep its ACL entries and
  // every application object; skip only the duplicate CREATE SCHEMA.
  const list = exec(id, ['pg_restore', '--list'], copy.game).toString().split('\n')
  const selected = list.filter(line => !/^\d+; \d+ \d+ SCHEMA - public /.test(line))
  assert.equal(list.length - selected.length, 1)
  // pg_restore replays grants relative to PostgreSQL defaults. The Supabase
  // image already grants extra rights on new objects, which otherwise survive
  // the restore. The archive reinstates the schema defaults after object ACLs.
  assert.ok(selected.some(line => line.includes(' DEFAULT ACL public ')))
  // Identity sequences are created as the restored table owner (postgres).
  // Only neutralize its defaults when this archive also restores those ACLs.
  const identity = selected.some(line => line.includes(' SEQUENCE public game_audit_id_seq '))
  if (identity) {
    assert.ok(selected.some(line => line.includes(' DEFAULT ACL public DEFAULT PRIVILEGES FOR SEQUENCES postgres')))
    sql(id, 'alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated, service_role;')
  }
  sql(id, `
    alter default privileges in schema public revoke all on tables from postgres, anon, authenticated, service_role;
    alter default privileges in schema public revoke all on functions from postgres, anon, authenticated, service_role;
    alter default privileges in schema public revoke all on sequences from postgres, anon, authenticated, service_role;
  `)
  exec(id, ['tee', '/tmp/restore.list'], selected.join('\n'))
  exec(id, [...args, '--use-list=/tmp/restore.list'], copy.game)
}

function snapshot(id) {
  const migrated = sql(id, "select to_regclass('public.game_roles') is not null") === 't'
  const audited = sql(id, "select to_regclass('public.game_audit') is not null") === 't'
  // Preserve microseconds and large numeric values as PostgreSQL text.
  const rows = (table, order) => sql(id, 'select to_jsonb(t)::text from ' + table + ' t order by ' + order)
  return {
    users: rows('auth.users', 'id'),
    saves: rows('public.cloud_saves', 'user_id, slot_key'),
    profiles: migrated ? rows('public.game_roles', 'user_id') : null,
    audit: audited ? rows('public.game_audit', 'id') : null,
    sequence: audited ? sql(id, 'select last_value, is_called from public.game_audit_id_seq') : null,
    defaults: sql(id, `
      select pg_get_userbyid(d.defaclrole), d.defaclobjtype, pg_get_userbyid(g.grantor),
        case when g.grantee = 0 then 'PUBLIC' else pg_get_userbyid(g.grantee) end,
        g.privilege_type, g.is_grantable
      from pg_default_acl d cross join lateral aclexplode(d.defaclacl) g
      where d.defaclnamespace = 'public'::regnamespace order by 1,2,3,4,5,6
    `),
    catalog: sql(id, file('./catalog.sql')),
  }
}

function compare(id, expected, label) {
  const actual = snapshot(id)
  for (const key of Object.keys(expected)) {
    if (key === 'catalog' && actual[key] !== expected[key]) {
      const a = JSON.parse(actual.catalog)
      const b = JSON.parse(expected.catalog)
      for (const section of Object.keys(b)) assert.deepEqual(a[section], b[section], label)
    }
    if (actual[key] !== expected[key]) throw new Error(label + ': mismatch in ' + key)
  }
  console.log('PASS: ' + label)
}

function checkBaseline(snapshot) {
  const { tables, functions, clients } = JSON.parse(snapshot.catalog)
  const saves = tables.cloud_saves
  assert.ok(saves.rls && !saves.force_rls && !tables.game_roles)
  assert.ok(clients.service_role.bypass_rls && !clients.authenticated.bypass_rls && !clients.anon.bypass_rls)
  assert.deepEqual(saves.columns.map(c => c.name + ':' + c.type), [
    'user_id:uuid', 'slot_key:text', 'save_data:jsonb', 'save_schema_version:integer',
    'game_version:text', 'local_save_id:text', 'local_updated_at:timestamp with time zone',
    'metadata:jsonb', 'created_at:timestamp with time zone', 'updated_at:timestamp with time zone',
  ])
  assert.equal(saves.constraints.cloud_saves_pkey, 'PRIMARY KEY (user_id, slot_key)')
  assert.deepEqual(Object.values(saves.policies).map(p => p.command).sort(), ['DELETE', 'INSERT', 'SELECT', 'UPDATE'])
  assert.ok(saves.triggers.set_cloud_saves_updated_at && functions.set_cloud_saves_updated_at)
  assert.equal(functions.cloud_session_clock, undefined)
  assert.equal(snapshot.users.split('\n').length, 3)
  assert.equal(snapshot.saves.split('\n').length, 18)
  assert.equal(snapshot.profiles, null)
}

function seed(id) {
  sql(id, file('./baseline.sql'), 'postgres')
  sql(id, `
    insert into auth.users(id) values ${ids.map(id => "('" + id + "')").join(',')};
    insert into public.cloud_saves(user_id, slot_key, save_data, save_schema_version,
        game_version, local_save_id, local_updated_at, metadata)
    select id, slot, jsonb_build_object('slot', slot, 'owner', id,
        'counter', 9007199254740993::bigint, 'unknown', jsonb_build_array(null,false,0),
        'entries', jsonb_build_object('incremental-idle-hero', '{"state":{"gold":42},"version":1}'::text)),
      case when slot = 'legacy' then 1 else 2 end, 'synthetic',
      case when slot <> 'legacy' then id::text || ':' || slot end,
      '2020-01-01 00:00:00.123456+00', '{"source":"test","activeClientSessionId":"old"}'
    from auth.users cross join unnest(array['default','sandbox-1','sandbox-2','sandbox-3','sandbox-4','legacy']) slot;
  `)
}

function checkAccess(id) {
  for (const [index, uid] of ids.entries()) {
    const role = ['player', 'tester', 'admin'][index]
    const result = sql(id, `
      begin;
      set local role authenticated;
      set local "request.jwt.claim.sub" = '${uid}';
      select coalesce((select role from public.game_roles), 'player');
      select string_agg(slot_key, ',' order by slot_key), bool_and(user_id = auth.uid())
        from public.cloud_saves;
      with changed as (update public.cloud_saves set metadata = '{}' returning user_id)
        select count(*), bool_and(user_id = auth.uid()) from changed;
      select public.cloud_session_clock() > 0;
      rollback;
    `)
    assert.equal(result, role + '\n' + (index ? 'default,sandbox-1,sandbox-2,sandbox-3|t\n4|t' : 'default|t\n1|t') + '\nt')
  }
  assert.equal(sql(id, `
    select has_table_privilege('anon','public.cloud_saves','select'),
      has_table_privilege('authenticated','public.game_roles','insert,update,delete'),
      has_function_privilege('anon','public.cloud_session_clock()','execute');
  `), 'f|f|f')
}

try {
  const endpoint = docker(['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}']).toString().trim()
  assert.match(endpoint, /^(npipe:\/\/\/\/\.\/pipe\/|unix:\/\/\/)/)
  assert.ok(!process.env.DOCKER_HOST || process.env.DOCKER_HOST === endpoint)
  const source = await start()
  console.log('Supabase PostgreSQL ' + sql(source, 'show server_version'))
  seed(source)
  const before = snapshot(source)
  checkBaseline(before)
  const initial = backup(source)
  const old = await start()
  restore(old, initial)
  compare(old, before, 'pre-migration restore on independent server')
  stop(old)

  assert.match(authorization, /commit;\s*$/i)
  assert.equal(authorization.match(/^commit;\s*$/gim)?.length, 1)
  const rollback = authorization.replace(/commit;\s*$/i, `
    update public.cloud_saves set save_data = '{}' where slot_key = 'legacy';
    select count(*) from public.cloud_saves where save_data = '{}';
    rollback;
  `)
  assert.equal(sql(source, rollback, 'postgres'), '3')
  compare(source, before, 'rollback of DDL, permissions and three overwritten saves')
  sql(source, authorization, 'postgres')
  sql(source, clock, 'postgres')
  const migrated = snapshot(source)
  assert.ok(migrated.saves === before.saves && migrated.catalog !== before.catalog)
  assert.equal(migrated.profiles, '')
  assert.match(operations, /commit;\s*$/i)
  sql(source, operations.replace(/commit;\s*$/i, 'rollback;'), 'postgres')
  compare(source, migrated, 'ADM-05 rollback before commit')
  sql(source, operations, 'postgres')
  sql(source, inventory, 'postgres')
  assert.equal(sql(source, "select (to_jsonb(t)-'sandbox_generation')::text from public.cloud_saves t order by user_id, slot_key"), before.saves)
  assert.equal(sql(source, 'select count(sandbox_generation) from public.cloud_saves'), '0')

  sql(source, `
    insert into public.game_roles values ('${ids[1]}','tester'), ('${ids[2]}','admin');
    update public.cloud_saves set save_data = save_data || '{"afterBackup":true}'
      where slot_key = 'default';
  `)
  assert.equal(sql(source, `
    begin;
    set local role authenticated;
    set local "request.jwt.claim.sub" = '${ids[1]}';
    select public.authorize_sandbox_tool('sandbox-1','gold',null);
    select public.manage_sandbox('sandbox-2','recreate',updated_at)
      from public.cloud_saves where slot_key = 'sandbox-2';
    commit;
  `), 't\nok')
  const current = snapshot(source)
  assert.equal(current.audit.split('\n').length, 5)
  assert.equal(sql(source, 'select count(sandbox_generation) from public.cloud_saves'), '1')
  assert.equal(sql(source, `
    select count(*) filter (where slot_key = 'default'), count(*),
      count(*) filter (where user_id = '${ids[1]}' and slot_key = 'sandbox-2')
    from public.cloud_saves where save_data ? 'afterBackup'
  `), '3|4|1')
  assert.equal(current.profiles.split('\n').length, 2)
  checkAccess(source)
  const latest = backup(source)
  // Rehearse a rollback after commit without replacing the newer database.
  const reverted = await start()
  restore(reverted, initial)
  compare(reverted, before, 'old backup after commit excludes 3 later updates and 2 new profiles')
  stop(reverted)
  const restored = await start()
  restore(restored, latest)
  compare(restored, current, 'post-migration restore: 18 saves, 2 profiles, audit, ACLs, policies and functions')
  checkAccess(restored)
  compare(restored, current, 'restored player/tester/admin access and rollback of test writes')
  compare(source, current, 'source unchanged by restore')
} finally {
  const errors = []
  for (const id of containers) {
    try { stop(id) } catch (error) { errors.push(error) }
  }
  if (errors.length) throw new AggregateError(errors, 'ADM-04 container cleanup failed')
}
