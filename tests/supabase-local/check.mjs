// ADM-04/05: disposable Supabase only. No dotenv, browser storage, email or OTP.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const origin = 'http://127.0.0.1:55421'
const anonKey = process.env.II_LOCAL_ANON_KEY
const serviceKey = process.env.II_LOCAL_SERVICE_KEY
const sandboxes = ['sandbox-1', 'sandbox-2', 'sandbox-3']
const slots = ['default', ...sandboxes]
const fields = 'user_id,slot_key,save_data,metadata'
const conflict = { onConflict: 'user_id,slot_key' }
const created = []
let stage = 'II_LOCAL_ANON_KEY / II_LOCAL_SERVICE_KEY'

async function localFetch(input, options) {
  const url = new URL(input instanceof Request ? input.url : input)
  if (url.origin !== origin) throw new Error('Non-local request blocked')
  try {
    return await fetch(input, { ...options, redirect: 'error' })
  } catch {
    // Auth can log fetch failures. Never forward request details to its logger.
    throw new Error('Local Supabase request failed')
  }
}

function client(key) {
  return createClient(origin, key, {
    global: { fetch: localFetch },
    auth: {
      storageKey: randomUUID(),
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  })
}

function ok({ data, error }) {
  assert.ifError(error)
  return data
}

function denied({ error }) {
  assert.equal(error?.code, '42501')
}

async function checkSessionClock(db) {
  stage = 'SAVE-03: cloud_session_clock denies anon'
  denied(await client(anonKey).rpc('cloud_session_clock'))

  stage = 'SAVE-03: authenticated clock returns epoch milliseconds'
  const ms = ok(await db.rpc('cloud_session_clock'))
  assert.ok(Number.isSafeInteger(ms))
  assert.ok(ms >= Date.UTC(2000, 0, 1) && ms < Date.UTC(2100, 0, 1))
  console.log('PASS SAVE-03: clock denies anon and returns epoch milliseconds to authenticated')
}

async function account(service, label) {
  stage = `Auth: create ${label}`
  const email = `adm04-${randomUUID()}@example.invalid`
  const password = `Ii4!${randomUUID()}`
  const { user } = ok(await service.auth.admin.createUser({ email, password, email_confirm: true }))
  assert.equal(user.email, email)
  assert.ok(user.id)
  created.push({ label, id: user.id })

  return async () => {
    stage = `Auth: sign in ${label}`
    const db = client(anonKey)
    const login = ok(await db.auth.signInWithPassword({ email, password }))
    assert.equal(login.session.user.id, user.id)
    return { db, id: user.id, sessionId: randomUUID() }
  }
}

function save(user_id, slot_key, metadata = {}) {
  const capturedAt = new Date().toISOString()
  const localSaveId = randomUUID()
  return {
    user_id, slot_key, metadata,
    save_data: {
      schemaVersion: 2, appVersion: '1.0.61', localSaveId, capturedAt,
      entries: { synthetic: JSON.stringify({ marker: localSaveId }) },
    },
    save_schema_version: 2, game_version: '1.0.61',
    local_save_id: localSaveId, local_updated_at: capturedAt,
  }
}

async function read(db, id) {
  return ok(await db.from('cloud_saves').select(fields).eq('user_id', id).order('slot_key'))
}

async function hidden(db, id, keys) {
  const target = query => query.eq('user_id', id).in('slot_key', keys).select(fields)
  assert.deepEqual(ok(await target(db.from('cloud_saves').update({ metadata: { forbidden: true } }))), [])
  assert.deepEqual(ok(await target(db.from('cloud_saves').delete())), [])
  for (const key of keys) {
    const row = save(id, key)
    denied(await db.from('cloud_saves').insert(row))
    denied(await db.from('cloud_saves').upsert(row, conflict))
  }
}

async function isolated(actor, other) {
  const before = await read(other.db, other.id)
  assert.ok(before.length)
  assert.deepEqual(await read(actor.db, other.id), [])
  assert.deepEqual(ok(await actor.db.from('game_roles').select('role').eq('user_id', other.id)), [])
  await hidden(actor.db, other.id, slots)
  assert.deepEqual(await read(other.db, other.id), before)
}

async function roleOf({ db, id }) {
  const rows = ok(await db.from('game_roles').select('role').eq('user_id', id))
  assert.ok(rows.length <= 1)
  return rows.length ? rows[0].role : 'player'
}

async function grant(service, id, role) {
  ok(await service.from('game_roles').upsert({ user_id: id, role }, { onConflict: 'user_id' }))
}

async function matrix(service, a, b) {
  const { db, id } = a
  for (const role of ['player', 'tester', 'admin']) {
    stage = `${role}: role and self-promotion`
    if (role !== 'player') await grant(service, id, role)
    assert.equal(await roleOf(a), role)
    denied(await db.from('game_roles').insert({ user_id: id, role: 'admin' }))
    denied(await db.from('game_roles').update({ role: 'admin' }).eq('user_id', id))
    denied(await db.from('game_roles').delete().eq('user_id', id))
    assert.equal(await roleOf(a), role)

    stage = `${role}: slots`
    const allowed = role === 'player' ? ['default'] : slots
    denied(await db.from('cloud_saves').insert(save(id, 'sandbox-4')))
    if (role === 'player') await hidden(db, id, sandboxes)
    const rows = allowed.map(key => save(id, key, { role, key }))
    const expected = rows.map(({ user_id, slot_key, save_data, metadata }) =>
      ({ user_id, slot_key, save_data, metadata }))
    ok(await db.from('cloud_saves').upsert(rows, conflict))
    assert.deepEqual(await read(db, id), expected)
    stage = `${role}: update, delete and reinsert`
    const changed = ok(await db.from('cloud_saves').update({ metadata: { changed: true } })
      .eq('user_id', id).in('slot_key', allowed).select('slot_key'))
    assert.deepEqual(changed.map(row => row.slot_key).sort(), allowed)
    const removed = ok(await db.from('cloud_saves').delete()
      .eq('user_id', id).in('slot_key', allowed).select('slot_key'))
    assert.deepEqual(removed.map(row => row.slot_key).sort(), allowed)
    assert.deepEqual(await read(db, id), [])
    ok(await db.from('cloud_saves').insert(rows))
    assert.deepEqual(await read(db, id), expected)
    stage = `${role}: A/B isolation`
    await isolated(a, b)
    await isolated(b, a)
    console.log(`PASS ${stage}, roles and slots`)
  }

  stage = 'revocation without reauthentication'
  const before = await read(db, id)
  ok(await service.from('game_roles').delete().eq('user_id', id))
  assert.equal(await roleOf(a), 'player')
  assert.deepEqual(await read(db, id), [before[0]])
  await hidden(db, id, sandboxes)
  const updated = ok(await db.from('cloud_saves').update({ metadata: { revoked: true } })
    .eq('user_id', id).eq('slot_key', 'default').select(fields).single())
  assert.deepEqual(updated, { ...before[0], metadata: { revoked: true } })
  assert.deepEqual(await read(service, id), [updated, ...before.slice(1)])
  console.log(`PASS ${stage}`)
}

async function checkManageSandbox(service, a, second, b, audit) {
  const slot = 'sandbox-1'
  const target = () => slotRow(service, a, slot)
  const generations = new Set()

  function checkGeneration(row) {
    assert.equal(row.user_id, a.id)
    assert.equal(row.slot_key, slot)
    assert.ok(row.updated_at)
    assert.ok(row.sandbox_generation)
    assert.ok(!generations.has(row.sandbox_generation))
    generations.add(row.sandbox_generation)
  }

  async function setLease(age) {
    const now = ok(await a.db.rpc('cloud_session_clock'))
    return ok(await a.db.from('cloud_saves').update({ metadata: lock(a.sessionId, now - age) })
      .eq('user_id', a.id).eq('slot_key', slot).select('*').single())
  }

  // Both sessions use the same snapshot; either may win, but only once.
  async function race(action, revision, ...losers) {
    const calls = await Promise.allSettled([a, second].map(actor => manage(actor, slot, action, revision)))
    assert.ok(calls.every(call => call.status === 'fulfilled'))
    const results = calls.map(call => call.value)
    assert.equal(results.filter(result => result === 'ok').length, 1)
    assert.ok(losers.includes(results.find(result => result !== 'ok')))
    return target()
  }

  stage = 'manage_sandbox: invalid requests and occupied slot'
  const main = await slotRow(service, a, 'default')
  const otherMain = await slotRow(service, b, 'default')
  const otherSandbox = await slotRow(service, b, slot)
  const initial = await target()
  checkGeneration(initial)
  assert.notDeepEqual(main.save_data.entries, otherMain.save_data.entries)
  for (const action of ['create', 'clone', 'discard', 'recreate']) {
    assert.equal(await manage(a, 'default', action, main.updated_at), 'denied')
  }
  assert.equal(await manage(a, null, 'create'), 'denied')
  assert.equal(await manage(a, slot, null), 'denied')
  assert.equal(await manage(a, 'sandbox-4', 'create'), 'denied')
  assert.equal(await manage(a, slot, 'invalid'), 'denied')
  for (const action of ['create', 'clone']) {
    assert.equal(await manage(a, slot, action), 'occupied')
  }
  assert.deepEqual(await target(), initial)

  stage = 'manage_sandbox: missing revision'
  for (const action of ['discard', 'recreate']) {
    assert.equal(await manage(a, slot, action, null), 'changed')
  }
  assert.deepEqual(await target(), initial)

  stage = 'manage_sandbox: active lease'
  const active = await setLease(0)
  assert.equal(active.sandbox_generation, initial.sandbox_generation)
  for (const action of ['discard', 'recreate']) {
    assert.equal(await manage(second, slot, action, active.updated_at), 'busy')
  }
  assert.deepEqual(await target(), active)

  stage = 'manage_sandbox: expired lease and empty slot'
  const expired = await setLease(2 * leaseMs)
  assert.equal(expired.sandbox_generation, initial.sandbox_generation)
  for (const action of ['discard', 'recreate']) {
    assert.equal(await manage(second, slot, action, active.updated_at), 'changed')
  }
  assert.deepEqual(await target(), expired)
  assert.equal(await manage(second, slot, 'discard', expired.updated_at), 'ok')
  assert.equal(await target(), null)
  for (const action of ['discard', 'recreate']) {
    assert.equal(await manage(a, slot, action, expired.updated_at), 'empty')
  }
  assert.equal(await target(), null)

  stage = 'manage_sandbox: concurrent create and stale revision'
  const fresh = await race('create', null, 'occupied')
  checkGeneration(fresh)
  assert.deepEqual(fresh.save_data.entries, {})
  assert.notEqual(fresh.updated_at, expired.updated_at)
  for (const action of ['discard', 'recreate']) {
    assert.equal(await manage(a, slot, action, expired.updated_at), 'changed')
  }
  assert.deepEqual(await target(), fresh)
  assert.equal(await authorize(a, slot, 'gold', initial.sandbox_generation), false)

  stage = 'manage_sandbox: concurrent recreate from own main'
  // A waiting SELECT FOR UPDATE can lose the deleted row; a later one sees the replacement.
  const recreated = await race('recreate', fresh.updated_at, 'changed', 'empty')
  checkGeneration(recreated)
  assert.notEqual(recreated.updated_at, fresh.updated_at)
  checkClone(recreated, main)
  assert.equal(await authorize(second, slot, 'sand', fresh.sandbox_generation), false)

  stage = 'manage_sandbox: concurrent discard'
  assert.equal(await race('discard', recreated.updated_at, 'empty'), null)

  stage = 'manage_sandbox: concurrent clone from own main'
  const cloned = await race('clone', null, 'occupied')
  checkGeneration(cloned)
  checkClone(cloned, main)
  assert.equal(await authorize(a, slot, 'bits', recreated.sandbox_generation), false)

  stage = 'manage_sandbox: main saves and other account unchanged'
  assert.deepEqual(await slotRow(service, a, 'default'), main)
  assert.deepEqual(await slotRow(service, b, 'default'), otherMain)
  assert.deepEqual(await slotRow(service, b, slot), otherSandbox)
  const discarded = sandboxEvent(a, slot, 'sandbox_discarded')
  const inserted = sandboxEvent(a, slot, 'sandbox_created')
  await audit('manage_sandbox: only winning operations', [
    discarded, inserted, discarded, inserted, discarded, inserted,
  ])
  console.log('PASS ADM-05 manage_sandbox: revisions, leases, races, generations and isolation')
}

// Mirror cloudSaveStore.ts: the lease is a cooperative PostgREST filter, not RLS.
const unlocked = { source: 'web', synthetic: true }
const leaseMs = 120_000

function lock(sessionId, now, startedAt = now) {
  return {
    ...unlocked,
    activeClientSessionId: sessionId,
    activeClientStartedAt: new Date(startedAt).toISOString(),
    activeClientHeartbeatAt: new Date(now).toISOString(),
    activeClientAppVersion: '1.0.61',
  }
}

function updateDefault({ db, id }, patch) {
  return db.from('cloud_saves').update(patch).eq('user_id', id).eq('slot_key', 'default')
}

function claim(actor, now, patch = { metadata: lock(actor.sessionId, now) }) {
  const staleBefore = new Date(now - leaseMs).toISOString()
  return updateDefault(actor, patch).or([
    'metadata->>activeClientSessionId.is.null',
    `metadata->>activeClientSessionId.eq."${actor.sessionId}"`,
    'metadata->>activeClientHeartbeatAt.is.null',
    `metadata->>activeClientHeartbeatAt.lte."${staleBefore}"`,
  ].join(',')).select(fields)
}

async function release(actor) {
  return ok(await updateDefault(actor, { metadata: unlocked })
    .eq('metadata->>activeClientSessionId', actor.sessionId).select(fields))
}

async function races(a, second) {
  const actors = [a, second]
  const start = Date.now()
  stage = 'first save: one INSERT and one 23505'
  const rows = actors.map(actor => save(a.id, 'default', lock(actor.sessionId, start)))
  for (const actor of actors) assert.deepEqual(await read(actor.db, actor.id), [])
  const inserts = await Promise.all(actors.map(({ db }, i) =>
    db.from('cloud_saves').insert(rows[i]).select(fields).single()))
  const first = inserts.findIndex(result => !result.error)
  assert.notEqual(first, -1)
  assert.equal(inserts[1 - first].error?.code, '23505')
  const saved = ok(inserts[first])
  assert.deepEqual(saved.save_data, rows[first].save_data)
  assert.deepEqual(saved.metadata, rows[first].metadata)
  assert.deepEqual(await read(actors[1 - first].db, a.id), [saved])
  const free = { ...saved, metadata: unlocked }
  assert.deepEqual(await release(actors[first]), [free])
  console.log(`PASS ${stage}`)

  stage = 'concurrent lock acquisition'
  const results = (await Promise.all(actors.map(actor => claim(actor, start)))).map(ok)
  assert.deepEqual(results.map(rows => rows.length).sort(), [0, 1])
  const index = results.findIndex(rows => rows.length === 1)
  const owner = actors[index]
  const next = actors[1 - index]
  assert.deepEqual(results[index], [{ ...free, metadata: lock(owner.sessionId, start) }])

  // Advance the filter clock only. No sleep or dependency on HTTP latency.
  stage = 'renewal, expiry and delayed release'
  const heartbeat = start + 15_000
  const renewed = lock(owner.sessionId, heartbeat, start)
  assert.deepEqual(ok(await claim(owner, heartbeat, { metadata: renewed })), [{ ...free, metadata: renewed }])
  const boundary = heartbeat + leaseMs
  assert.deepEqual(ok(await claim(next, boundary - 1)), [])
  stage = 'expired lock takeover'
  const takeover = { ...free, metadata: lock(next.sessionId, boundary) }
  assert.deepEqual(ok(await claim(next, boundary)), [takeover])
  stage = 'stale write and conditional release'
  assert.deepEqual(ok(await claim(owner, boundary + 2, {
    metadata: lock(owner.sessionId, boundary + 2), save_data: rows[1 - first].save_data,
  })), [])
  assert.deepEqual(await release(owner), [])
  assert.deepEqual(await read(next.db, next.id), [takeover])
  assert.deepEqual(await release(next), [free])
  assert.deepEqual(await read(owner.db, owner.id), [free])
  console.log(`PASS lock race, renewal, expiry, ${stage}`)
}

function checkClone(row, main) {
  assert.deepEqual(row.save_data.entries, main.save_data.entries)
  assert.equal(row.save_data.schemaVersion, main.save_data.schemaVersion)
  assert.ok(row.local_save_id)
  assert.notEqual(row.local_save_id, main.local_save_id)
  assert.equal(row.save_data.localSaveId, row.local_save_id)
  assert.equal(row.metadata.activeClientSessionId, undefined)
}

function setRole(db, actor, role) {
  return db.rpc('set_game_role', { p_user_id: actor.id, p_role: role })
}

async function manage({ db }, slot, action, revision = null) {
  return ok(await db.rpc('manage_sandbox', {
    p_slot: slot, p_action: action, p_revision: revision,
  }))
}

async function authorize({ db }, slot, tool, generation) {
  return ok(await db.rpc('authorize_sandbox_tool', {
    p_slot: slot, p_tool: tool, p_generation: generation,
  }))
}

async function slotRow(service, actor, slot) {
  return ok(await service.from('cloud_saves').select('*')
    .eq('user_id', actor.id).eq('slot_key', slot).maybeSingle())
}

function roleChange(actor, old_role, new_role) {
  return {
    actor_id: null, subject_id: actor.id, action: 'role_changed', slot_key: null,
    old_role, new_role,
  }
}

function sandboxEvent(actor, slot_key, action) {
  return {
    actor_id: actor.id, subject_id: actor.id, action, slot_key, old_role: null, new_role: null,
  }
}

async function auditTrail(service, a, b) {
  const readEvents = async () => ok(await service.from('game_audit')
    .select('id,actor_id,subject_id,action,slot_key,old_role,new_role,created_at')
    .in('subject_id', [a.id, b.id]).order('id'))
  // Keep the CRUD matrix's history. Even denied calls must leave it intact.
  let previous = await readEvents()
  return async (operation, expected) => {
    stage = `game_audit: ${operation}`
    const rows = await readEvents()
    assert.deepEqual(rows.slice(0, previous.length), previous)
    const events = rows.slice(previous.length).map(({ id, created_at, ...event }) => {
      assert.ok(Number.isSafeInteger(id))
      assert.ok(Number.isFinite(Date.parse(created_at)))
      return event
    })
    assert.deepEqual(events, expected)
    previous = rows
  }
}

async function checkRoleAccess(service, a, b, audit) {
  const anon = client(anonKey)
  const slot = sandboxes[0]
  const target = await slotRow(service, a, slot)
  for (const [role, db] of [['anon', anon], ['service_role', service]]) {
    stage = `manage_sandbox: deny ${role}`
    denied(await db.rpc('manage_sandbox', { p_slot: slot, p_action: 'create' }))
    stage = `authorize_sandbox_tool: deny ${role}`
    denied(await db.rpc('authorize_sandbox_tool', {
      p_slot: slot, p_tool: 'gold', p_generation: target.sandbox_generation,
    }))
  }

  for (const [role, db] of [['anon', anon], ['player', a.db], ['tester', b.db]]) {
    stage = `set_game_role: deny ${role}`
    denied(await setRole(db, a, 'admin'))
    stage = `game_audit: deny ${role}`
    denied(await db.from('game_audit').select('id').eq('subject_id', a.id))
  }
  stage = 'set_game_role: service only, real changes only'
  assert.equal(await roleOf(a), 'player')
  assert.equal(await roleOf(b), 'tester')
  for (const role of ['invalid', null]) {
    assert.equal((await setRole(service, a, role)).error?.code, '22023')
  }
  ok(await setRole(service, a, 'player'))
  ok(await setRole(service, a, 'tester'))
  ok(await setRole(service, a, 'tester'))
  await grant(service, a.id, 'tester') // Same-value UPDATE must also be silent at the trigger.
  ok(await setRole(service, b, 'admin'))
  assert.equal(await roleOf(a), 'tester')
  assert.equal(await roleOf(b), 'admin')
  stage = 'set_game_role: admin cannot promote others or change own role'
  denied(await setRole(b.db, a, 'admin'))
  denied(await setRole(b.db, b, 'player'))
  stage = 'game_audit: deny admin reads and forged events'
  denied(await b.db.from('game_audit').select('id').eq('subject_id', b.id))
  denied(await b.db.from('game_audit').insert(sandboxEvent(b, slot, 'tool_gold')))
  denied(await service.from('game_audit').insert(sandboxEvent(b, slot, 'tool_gold')))
  denied(await service.from('game_audit').update({ action: 'tool_bits' }).is('id', null))
  await audit('set_game_role', [
    roleChange(a, 'player', 'tester'), roleChange(b, 'tester', 'admin'),
  ])
  console.log('PASS ADM-05 set_game_role: grants, no-op, client ACLs and game_audit')
}

async function checkSaveIdentity(service, a, b, audit) {
  const source = 'sandbox-2'
  const vacant = 'sandbox-3'
  stage = 'sandbox_generation: free both destinations before testing identity changes'
  const original = await slotRow(service, a, source)
  const removed = ok(await a.db.from('cloud_saves').delete()
    .eq('user_id', a.id).eq('slot_key', vacant).select('*').single())
  const other = await slotRow(service, b, source)
  stage = 'manage_sandbox: admin cannot target another account when own slot is empty'
  assert.equal(await manage(b, source, 'discard', other.updated_at), 'ok')
  assert.equal(await slotRow(service, b, source), null)
  for (const action of ['discard', 'recreate']) {
    assert.equal(await manage(b, source, action, original.updated_at), 'empty')
  }
  stage = 'authorize_sandbox_tool: empty slot with deleted or foreign generation'
  assert.equal(await authorize(b, source, 'gold', original.sandbox_generation), false)
  assert.equal(await authorize(b, source, 'gold', other.sandbox_generation), false)
  assert.equal(await authorize(b, source, 'gold', null), false)

  // Neither the unique key nor owner RLS should mask an absent identity guard.
  for (const [name, patch] of [
    ['slot', { slot_key: vacant }], ['owner', { user_id: b.id }],
    ['generation', { sandbox_generation: randomUUID() }], ['legacy', { sandbox_generation: null }],
  ]) {
    stage = `sandbox_generation: immutable ${name}`
    for (const db of [a.db, service]) {
      denied(await db.from('cloud_saves').update(patch).eq('user_id', a.id).eq('slot_key', source))
    }
  }
  assert.deepEqual(await slotRow(service, a, source), original)
  stage = 'sandbox_generation: immutable main identity'
  denied(await updateDefault(a, { slot_key: vacant }))
  denied(await updateDefault(a, { sandbox_generation: randomUUID() }))

  stage = 'sandbox_generation: reject reuse on insert and authorize only the new generation'
  const old = removed.sandbox_generation
  assert.ok(old)
  const inserted = ok(await a.db.from('cloud_saves').insert({
    ...save(a.id, vacant), sandbox_generation: old,
  }).select('*').single())
  assert.ok(inserted.sandbox_generation)
  assert.notEqual(inserted.sandbox_generation, old)
  assert.equal(await authorize(a, vacant, 'gold', old), false)
  stage = 'manage_sandbox: admin clones own main, not another account'
  assert.equal(ok(await b.db.rpc('manage_sandbox', { p_slot: source, p_action: 'clone' })), 'ok')
  const cloned = await slotRow(service, b, source)
  checkClone(cloned, await slotRow(service, b, 'default'))
  assert.notEqual(cloned.sandbox_generation, other.sandbox_generation)
  await audit('direct CRUD and admin lifecycle', [
    sandboxEvent(a, vacant, 'sandbox_discarded'), sandboxEvent(b, source, 'sandbox_discarded'),
    sandboxEvent(a, vacant, 'sandbox_created'), sandboxEvent(b, source, 'sandbox_created'),
  ])
  console.log('PASS ADM-05 sandbox_generation: immutable owner, slot and generation, direct CRUD audit')
}

async function checkTools(service, a, b, audit) {
  const expected = []
  const tools = ['gold', 'sand', 'bits']
  for (const [actor, other, role] of [[a, b, 'tester'], [b, a, 'admin']]) {
    for (const [index, slot] of sandboxes.entries()) {
      const tool = tools[index]
      stage = `authorize_sandbox_tool: ${role} ${slot} ${tool}`
      const { sandbox_generation: generation } = await slotRow(service, actor, slot)
      assert.ok(generation)
      assert.equal(await authorize(other, slot, tool, generation), false)
      assert.equal(await authorize(actor, slot, tool, null), false)
      assert.equal(await authorize(actor, slot, tool, randomUUID()), false)
      assert.equal(await authorize(actor, slot, tool, generation), true)
      expected.push(sandboxEvent(actor, slot, `tool_${tool}`))
    }
    stage = `authorize_sandbox_tool: deny invalid inputs and main for ${role}`
    const slot = sandboxes[0]
    const { sandbox_generation: generation } = await slotRow(service, actor, slot)
    for (const invalid of [null, 'invalid', 'tool_gold']) {
      assert.equal(await authorize(actor, slot, invalid, generation), false)
    }
    for (const invalid of [null, 'sandbox-4', 'default']) {
      assert.equal(await authorize(actor, invalid, 'gold', null), false)
    }
    assert.equal(await authorize(actor, 'default', 'gold', generation), false)
    assert.equal(await authorize(actor, sandboxes[1], 'gold', generation), false)
  }
  await audit('authorize_sandbox_tool: successful calls only', expected)
  console.log('PASS ADM-05 authorize_sandbox_tool: role, owner, slot, generation and tool audit')
}

async function checkRevocation(service, a, second, b, audit) {
  stage = 'set_game_role: revoke tester and admin without reauthentication'
  ok(await setRole(service, a, 'player'))
  ok(await setRole(service, b, 'player'))
  const slot = sandboxes[0]
  for (const actor of [a, second, b]) {
    assert.equal(await roleOf(actor), 'player')
    const target = await slotRow(service, actor, slot)
    stage = 'manage_sandbox: revoked session with exact revision'
    for (const action of ['create', 'clone', 'discard', 'recreate']) {
      assert.equal(await manage(actor, slot, action, target.updated_at), 'denied')
    }
    stage = 'authorize_sandbox_tool: revoked session with current generation'
    for (const tool of ['gold', 'sand', 'bits']) {
      assert.equal(await authorize(actor, slot, tool, target.sandbox_generation), false)
    }
    assert.deepEqual((await read(actor.db, actor.id)).map(row => row.slot_key), ['default'])
  }
  await audit('revocation and denied calls', [
    roleChange(a, 'tester', 'player'), roleChange(b, 'admin', 'player'),
  ])
  console.log('PASS ADM-05 set_game_role: revocation across sessions, no privileged actions')
}

async function sandboxMatrix(service, a, second, b) {
  stage = 'game_audit: service reads synthetic subjects'
  const audit = await auditTrail(service, a, b)
  const snapshot = async () => ok(await service.from('cloud_saves').select('*')
    .in('user_id', [a.id, b.id]).order('user_id').order('slot_key'))
  const mains = rows => rows.filter(row => row.slot_key === 'default')
  const before = await snapshot()
  assert.deepEqual(mains(before).map(row => row.sandbox_generation), [null, null])
  await checkRoleAccess(service, a, b, audit)
  await checkManageSandbox(service, a, second, b, audit)
  await checkSaveIdentity(service, a, b, audit)
  const managed = await snapshot()
  stage = 'manage_sandbox: preserve both mains and unrelated slots'
  const untouched = rows => rows.filter(row => row.user_id === a.id
    ? !['sandbox-1', 'sandbox-3'].includes(row.slot_key) : row.slot_key !== 'sandbox-2')
  assert.deepEqual(untouched(managed), untouched(before))
  await checkTools(service, a, b, audit)
  await checkRevocation(service, a, second, b, audit)
  stage = 'authorize_sandbox_tool and revocation: no save mutations'
  assert.deepEqual(await snapshot(), managed)
  console.log('PASS ADM-05 game_audit: exact events and preserved saves')
}

async function cleanup(service) {
  for (const { label, id } of created) {
    for (const [name, remove] of [
      ['cloud_saves', () => service.from('cloud_saves').delete().eq('user_id', id)],
      ['game_roles', () => service.from('game_roles').delete().eq('user_id', id)],
      ['Auth', () => service.auth.admin.deleteUser(id)],
    ]) {
      try {
        ok(await remove())
      } catch {
        console.error(`FAIL cleanup ${label}: ${name}`)
        process.exitCode = 1
      }
    }
  }
}

let suite = 'ADM-04'
try {
  assert.ok(anonKey?.trim() && serviceKey?.trim() && anonKey !== serviceKey)
  const service = client(serviceKey)
  try {
    const loginA = await account(service, 'A')
    const loginB = await account(service, 'B')
    const a = await loginA()
    const second = await loginA()
    const b = await loginB()
    assert.notEqual(a.id, b.id)
    await checkSessionClock(a.db)
    stage = 'B: seed independent tester saves'
    await grant(service, b.id, 'tester')
    assert.equal(await roleOf(b), 'tester')
    ok(await b.db.from('cloud_saves').insert(slots.map(key => save(b.id, key, { account: 'B', key }))))
    assert.deepEqual((await read(b.db, b.id)).map(row => row.slot_key), slots)
    await races(a, second)
    await matrix(service, a, b)
    suite = 'ADM-05'
    await sandboxMatrix(service, a, second, b)
  } finally {
    await cleanup(service)
  }
  if (!process.exitCode) console.log('PASS ADM-04/05 Supabase local + cleanup')
} catch {
  // Never dump SDK errors, auth responses, assertion payloads or credentials.
  console.error(`FAIL ${suite}: ${stage}`)
  process.exitCode = 1
}
