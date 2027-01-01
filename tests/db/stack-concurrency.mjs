// Optional Linux x64 test: 2 native PostgreSQL connections, authenticated loopback
// only, disposable data directory. No connection string or remote service.
import assert from 'node:assert/strict'
import { randomUUID, randomInt } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'

assert(process.env.PG_TEST_PREFIX, 'Set PG_TEST_PREFIX to the isolated npm prefix')
const prefix = resolve(process.env.PG_TEST_PREFIX)
const { Client } = createRequire(join(prefix, 'package.json'))('pg')
const bin = join(prefix, 'node_modules/@embedded-postgres/linux-x64/native/bin')
const port = randomInt(33000, 60000)
const password = randomUUID()
const host = await mkdtemp(join(tmpdir(), 'ii-pg-'))
const dir = join(host, 'data')
const run = (name, ...args) => execFileSync(join(bin, name), ['-D', dir, ...args],
  { env: { LANG: 'C', PATH: process.env.PATH }, timeout: 30000 })
const clients = []
async function connect() {
  const c = new Client({ host: '127.0.0.1', port, password, database: 'postgres', user: 'tester', ssl: false,
    statement_timeout: 10000, connectionTimeoutMillis: 5000 })
  await c.connect()
  clients.push(c)
  return c
}
const read = file => readFile(new URL(file, import.meta.url), 'utf8')
const actor = '00000000-0000-0000-0000-000000000002'
const where = `user_id='${actor}' and slot_key='default'`
const key = 'incremental-idle-inventory'
const stack = qty => ({ schemaVersion: 3, entries: { [key]: JSON.stringify({
  version: 3, state: { consumables: [{ id: 't', effect: 'xp', rarity: 'rare', basis: 'xpToNext', magnitude: 0.004, qty }] },
}) } })
const save = `update public.cloud_saves set save_schema_version=$1, save_data=$2, updated_at=clock_timestamp() where ${where}`
let started = false
try {
  const pw = join(host, 'pw')
  await writeFile(pw, password + '\n', { mode: 0o600 })
  run('initdb', '-U', 'tester', '--no-locale', '-E', 'UTF8', '--auth=scram-sha-256', '--pwfile', pw)
  run('pg_ctl', '-l', join(host, 'postgres.log'), '-o', `-c listen_addresses=127.0.0.1 -c dynamic_shared_memory_type=mmap -c jit=off -c unix_socket_directories='' -p ${port}`, '-w', 'start')
  started = true
  const a = await connect()
  console.log((await a.query('select version()')).rows[0].version)
  for (const file of ['fixture.sql', 'legacy-saves.sql']) await a.query(await read(file))
  for (const file of ['20261220121003_sandbox_slot_authorization', '20261220121501_cloud_session_clock',
    '20261220143230_sandbox_operations', '20261231050000_inventory_stacks']) {
    await a.query(await read('../../supabase/migrations/' + file + '.sql'))
  }
  await a.query(await read('inventory-stacks.sql'))
  if (process.env.POSTGREST_BIN) {
    const { exerciseRest } = await import('./stack-rest.mjs')
    await exerciseRest(a, port, password, stack)
  }
  const b = await connect()
  for (const c of clients) {
    await c.query('set role authenticated')
    await c.query("select set_config('request.jwt.claim.sub',$1,false)", [actor])
  }
  async function compete(next, competing, expected, cas) {
    await a.query('begin')
    assert.equal((await a.query(save, [3, stack(next)])).rowCount, 1)
    const pending = b.query(save + (cas ? ' and updated_at=$3' : ''), competing)
      .then(result => result.rowCount, e => e.code)
    let blocked = false
    for (let n = 0; n < 100; n++) {
      const result = await a.query('select pg_backend_pid() = any(pg_blocking_pids($1)) as blocked', [b.processID])
      if (result.rows[0].blocked) { blocked = true; break }
      await pause(15)
    }
    await a.query('commit')
    assert.ok(blocked, 'second writer was not observed waiting on first')
    assert.equal(await pending, expected)
    const { rows: [row] } = await b.query(`select save_data, updated_at::text as stamp from public.cloud_saves where ${where}`)
    assert.deepEqual(row.save_data, stack(next))
    return row.stamp
  }
  const stamp = await compete(7, [2, { schemaVersion: 2, entries: {} }], '23514', false)
  console.log('PASS v2 blocked behind v3, rejected by trigger after commit, 7 preserved')
  await compete(6, [3, stack(9), stamp], 0, true)
  console.log('PASS stale v3 blocked behind v3, conditional update matched zero rows, 6 preserved')
} catch (e) {
  console.error(await readFile(join(host, 'postgres.log'), 'utf8').catch(() => 'no log'))
  throw e
} finally {
  await Promise.all(clients.map(c => c.end()))
  if (started) run('pg_ctl', '-m', 'immediate', '-w', 'stop')
  await rm(host, { recursive: true, force: true })
}
