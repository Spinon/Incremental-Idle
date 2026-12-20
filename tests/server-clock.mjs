import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'

const epoch = 1_800_000_000_000
const ok = data => ({ data, error: null })

// Resolve only the clock's Supabase import here, without loading Vite env or a real client.
export let supabase
async function setup(t) {
  const state = { time: 0, user: 'a', calls: 0, reply: () => ok(epoch) }
  supabase = {
    auth: {
      async getSession() {
        return ok({ session: state.user ? { user: { id: state.user } } : null })
      },
    },
    async rpc(name) {
      assert.equal(name, 'cloud_session_clock')
      state.calls++
      return state.reply()
    },
  }
  globalThis.window = new EventTarget()
  globalThis.document = new EventTarget()
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === '../lib/supabase') return { url: import.meta.url, shortCircuit: true }
      return next(specifier, context)
    },
  })
  t.after(() => {
    hooks.deregister()
    delete globalThis.window
    delete globalThis.document
  })
  const { serverNow } = await import(`../src/infrastructure/serverClock.ts?case=${encodeURIComponent(t.name)}`)
  t.mock.method(performance, 'now', () => state.time)
  t.mock.method(Date, 'now', () => { throw new Error('Unexpected wall clock read') })
  return { state, serverNow }
}

test('concurrent callers share one RPC; latency consumes TTL but does not advance time', async t => {
  const { state, serverNow } = await setup(t)
  state.reply = () => {
    state.time = 100
    return ok(epoch)
  }
  assert.deepEqual(await Promise.all([serverNow(), serverNow()]), [epoch, epoch])
  state.time = 4999.75
  assert.equal(await serverNow(), epoch + 4899)
  assert.equal(state.calls, 1)
  state.time = 5000
  state.reply = () => ({ data: null, error: new Error('Offline') })
  await assert.rejects(serverNow(), /Offline/)
  state.reply = () => ok(epoch + 5000)
  assert.equal(await serverNow(), epoch + 5000)
  assert.equal(state.calls, 3)
})

test('malformed or regressing timestamps never become a fallback', async t => {
  const { state, serverNow } = await setup(t)
  for (const value of [null, String(epoch), NaN, epoch + 0.5, epoch / 1000, epoch * 1000]) {
    state.reply = () => ok(value)
    await assert.rejects(serverNow(), /Invalid server clock/)
  }
  state.reply = () => ok(epoch)
  assert.equal(await serverNow(), epoch)
  state.time = 50
  assert.equal(await serverNow(), epoch + 50)
  state.time = 5000
  await assert.rejects(serverNow(), /Stale/)
})

test('a cached sample cannot serve a different account or a missing session', async t => {
  const { state, serverNow } = await setup(t)
  await serverNow()
  state.user = 'b'
  await serverNow()
  assert.equal(state.calls, 2)
  state.user = null
  await assert.rejects(serverNow(), /requires a session/)
  supabase = null
  await assert.rejects(serverNow(), /not configured/)
})

test('suspension invalidates cached and in-flight samples even when performance time stops', async t => {
  const { state, serverNow } = await setup(t)
  await serverNow()
  document.dispatchEvent(new Event('visibilitychange'))
  const pending = Promise.withResolvers()
  state.reply = () => pending.promise
  const old = serverNow()
  await Promise.resolve()
  assert.equal(state.calls, 2)
  window.dispatchEvent(new Event('pagehide'))
  state.reply = () => ok(epoch + 90_000)
  assert.equal(await serverNow(), epoch + 90_000)
  pending.resolve(ok(epoch))
  await assert.rejects(old, /Stale/)
  assert.equal(await serverNow(), epoch + 90_000)
  assert.equal(state.calls, 3)
})

test('a stalled RPC times out and releases the next attempt', async t => {
  const { state, serverNow } = await setup(t)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  state.reply = () => new Promise(() => {})
  const request = serverNow()
  await Promise.resolve()
  t.mock.timers.tick(5000)
  await assert.rejects(request, /timed out/)
  state.reply = () => ok(epoch)
  assert.equal(await serverNow(), epoch)
})
