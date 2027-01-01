// Optional real HTTP transport on the disposable PG cluster only.
import assert from 'node:assert/strict'
import { randomUUID, randomInt, createHmac } from 'node:crypto'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
import { createClient } from '@supabase/supabase-js'

export async function exerciseRest(db, port, password, stack) {
  // The minimal PGlite fixture reads a legacy GUC. Real PostgREST sends JSON.
  await db.query(`create or replace function auth.uid() returns uuid language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),
      auth.jwt()->>'sub')::uuid $$;
    create role test_api login noinherit password '${password}';
    grant anon,authenticated to test_api;`)
  const api = randomInt(24000, 32000)
  const secret = randomUUID() + randomUUID()
  const child = spawn(process.env.POSTGREST_BIN, [], { env: {
    PGRST_DB_URI: 'postgres://test_api:' + password + '@127.0.0.1:' + port + '/postgres',
    PGRST_SERVER_HOST: '127.0.0.1', PGRST_SERVER_PORT: String(api), PGRST_DB_ANON_ROLE: 'anon',
    PGRST_JWT_SECRET: secret, PGRST_DB_SCHEMAS: 'public', PGRST_DB_POOL: '4',
  }, stdio: ['ignore', 'ignore', 'pipe'] })
  const exit = once(child,'exit')
  let log = ''
  child.stderr.on('data', chunk => { log += chunk })
  const origin = 'http://127.0.0.1:' + api
  try {
    for (let i=0; i<120; i++) {
      if (child.exitCode !== null) throw Error('PostgREST exited')
      if (await fetch(origin + '/').then(r => r.ok, () => false)) break
      await sleep(50)
    }
    const actor = '00000000-0000-0000-0000-000000000003'
    const client = claims => {
      const encode = obj => Buffer.from(JSON.stringify(obj)).toString('base64url')
      const header = encode({ alg: 'HS256', typ: 'JWT' }) + '.' + encode({ role: 'authenticated',
        sub: actor, exp: Math.floor(Date.now()/1000) + 120, ...claims })
      const jwt = header + '.' + createHmac('sha256',secret).update(header).digest('base64url')
      return createClient(origin,'local-test-only',{ accessToken: async () => jwt, global: {
        fetch: (url,opts) => {
          const dest = new URL(url)
          assert.equal(dest.origin,origin)
          dest.pathname = dest.pathname.replace(/^\/rest\/v1\//,'/')
          return fetch(dest,opts)
        },
      } })
    }
    const row = (c, data) => {
      const table = c.from('cloud_saves')
      const q = data ? table.update(data) : table.select()
      return q.eq('user_id',actor).eq('slot_key','default')
    }
    const a=client({}), b=client({})
    const before = await row(a).single().throwOnError()
    assert.equal(before.data.save_schema_version,2)
    const data = n => ({save_schema_version:3, save_data:stack(n), local_save_id:'new-'+n})
    const applied = await row(a,data(7)).eq('local_save_id',before.data.local_save_id).select().single().throwOnError()
    assert.deepEqual(applied.data.save_data,stack(7))
    const old = await row(b,{save_schema_version:2,save_data:before.data.save_data}).select()
    assert.equal(old.error?.code,'23514')
    const race = await Promise.all([row(a,data(6)).eq('local_save_id','new-7').select().throwOnError(),
      row(b,data(5)).eq('local_save_id','new-7').select().throwOnError()])
    assert.deepEqual(race.map(r => r.data.length).sort(),[0,1])
    const saved = await row(b).single().throwOnError()
    assert.deepEqual(saved.data.save_data,race.flatMap(r=>r.data)[0].save_data)
    assert.deepEqual((await row(client({sub:'00000000-0000-0000-0000-000000000001'})).throwOnError()).data,[])
    console.log('PASS Supabase JS + native PostgREST on loopback: v2 read, upgrade to v3, 23514, concurrent CAS [0,1], RLS isolation')
  } catch (e) {
    console.error(log.replaceAll(password,'[redacted]').slice(-450))
    throw e
  } finally {
    if (child.exitCode === null) child.kill()
    await exit
  }
}
