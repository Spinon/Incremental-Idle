import assert from 'node:assert/strict'
import test from 'node:test'
import { createCloudSaveScheduler } from '../src/lib/cloudSaveScheduler.ts'

function setup(t, push = async () => true) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 0 })
  const state = { ready: true, marks: 0, pushes: [], timers: 0 }
  const scheduler = createCloudSaveScheduler({
    now: () => Date.now(),
    setTimer(callback, delay) {
      state.timers++
      return setTimeout(callback, delay)
    },
    clearTimer: (id) => clearTimeout(id),
    markLocalChanged() { state.marks++ },
    canPush: () => state.ready,
    push() {
      state.pushes.push(Date.now())
      return push()
    },
  })
  return { scheduler, state, tick: (ms) => t.mock.timers.tick(ms) }
}

test('continuous 200 ms ticks keep the first regular deadline', async (t) => {
  const { scheduler, state, tick } = setup(t)
  scheduler.request()
  for (let i = 1; i < 100; i++) {
    tick(200)
    scheduler.request('regular')
  }
  tick(199)
  assert.deepEqual(state.pushes, [])
  assert.equal(state.marks, 1)
  assert.equal(state.timers, 1)
  tick(1)
  assert.deepEqual(state.pushes, [20_000])
  await Promise.resolve()
  assert.equal(scheduler.hasPending(), false)
})

test('critical requests can advance but never postpone either deadline', async (t) => {
  const { scheduler, state, tick } = setup(t)
  scheduler.request()
  tick(500)
  scheduler.request('critical')
  tick(1_000)
  scheduler.request('critical')
  scheduler.request()
  tick(1_499)
  assert.deepEqual(state.pushes, [])
  tick(1)
  assert.deepEqual(state.pushes, [3_000])
  await Promise.resolve()

  scheduler.request()
  tick(19_000)
  scheduler.request('critical')
  tick(1_000)
  assert.deepEqual(state.pushes, [3_000, 23_000])
  assert.equal(state.marks, 2)
})

test('mutations during a slow push form one overdue batch without overlap', async (t) => {
  const first = Promise.withResolvers()
  const { scheduler, state, tick } = setup(t, () => first.promise)
  scheduler.request('critical')
  tick(2_500)
  scheduler.request()
  scheduler.request('critical')
  tick(30_000)
  assert.deepEqual(state.pushes, [2_500])
  assert.equal(state.marks, 2)
  first.resolve(true)
  await first.promise
  assert.deepEqual(state.pushes, [2_500, 32_500])
  await Promise.resolve()
  assert.equal(scheduler.hasPending(), false)
})

test('manual callers during a push wait for the same next result', async (t) => {
  const first = Promise.withResolvers()
  const second = Promise.withResolvers()
  const { scheduler, state, tick } = setup(t, async () => {
    state.ready = false // status: syncing
    const saved = await (state.pushes.length === 1 ? first.promise : second.promise)
    state.ready = true
    return saved
  })
  const current = scheduler.pushNow()
  assert.equal(state.marks, 0)
  const a = scheduler.pushNow()
  scheduler.request()
  const b = scheduler.pushNow()
  const results = []
  a.then((saved) => results.push(saved))
  b.then((saved) => results.push(saved))
  tick(100)
  await Promise.resolve()
  assert.deepEqual(results, [])
  assert.deepEqual(state.pushes, [0])
  assert.equal(state.marks, 1)
  first.resolve(true)
  assert.equal(await current, true)
  assert.deepEqual(state.pushes, [0, 100])
  await Promise.resolve()
  assert.deepEqual(results, [])
  second.resolve(true)
  assert.deepEqual(await Promise.all([a, b]), [true, true])
  assert.equal(scheduler.hasPending(), false)
})

test('first pull can finish remoteChecked while startup still pauses the initial upload', async (t) => {
  const { scheduler, state, tick } = setup(t)
  state.ready = false
  scheduler.setPaused(true)
  state.ready = true // pull published remoteChecked before requesting the first upload
  assert.equal(await scheduler.pushNow(), false)
  scheduler.resume()
  tick(5_000)
  assert.deepEqual(state.pushes, [])
  assert.equal(scheduler.hasPending(), true)
  scheduler.setPaused(false)
  await Promise.resolve()
  assert.deepEqual(state.pushes, [5_000])
  assert.equal(scheduler.hasPending(), false)
})

test('readiness is checked at execution; no polling while blocked', async (t) => {
  const { scheduler, state, tick } = setup(t)
  scheduler.request('critical')
  state.ready = false
  tick(2_500)
  assert.equal(scheduler.hasPending(), true)
  assert.equal(await scheduler.pushNow(), false)
  state.ready = true
  tick(60_000)
  assert.equal(state.timers, 1)
  assert.deepEqual(state.pushes, [])
  scheduler.resume()
  assert.deepEqual(state.pushes, [62_500])
  assert.equal(state.marks, 1)
})

test('resume cannot unpause; unpausing preserves the original deadline', (t) => {
  const { scheduler, state, tick } = setup(t)
  scheduler.request()
  tick(1_000)
  scheduler.setPaused(true)
  scheduler.request('critical')
  scheduler.resume()
  tick(2_499)
  scheduler.setPaused(false)
  assert.deepEqual(state.pushes, [])
  tick(1)
  assert.deepEqual(state.pushes, [3_500])
  assert.equal(state.marks, 1)
})

test('pause releases queued callers but retains their immediate batch', async (t) => {
  const first = Promise.withResolvers()
  const { scheduler, state, tick } = setup(t, () => first.promise)
  const current = scheduler.pushNow()
  const queued = scheduler.pushNow()
  scheduler.setPaused(true)
  assert.equal(await queued, false)
  assert.equal(await scheduler.pushNow(), false)
  first.resolve(true)
  await current
  scheduler.resume()
  tick(60_000)
  assert.deepEqual(state.pushes, [0])
  assert.equal(scheduler.hasPending(), true)
  scheduler.setPaused(false)
  assert.deepEqual(state.pushes, [0, 60_000])
  assert.equal(state.marks, 0)
})

for (const failure of ['false', 'reject']) {
  test(failure + ' retains both batches and waits for explicit recovery', async (t) => {
    const first = Promise.withResolvers()
    const { scheduler, state, tick } = setup(t, () =>
      state.pushes.length === 1 ? first.promise : Promise.resolve(true))
    scheduler.request()
    const current = scheduler.pushNow()
    scheduler.request('critical')
    const queued = scheduler.pushNow()
    if (failure === 'false') first.resolve(false)
    else first.reject(new Error('offline'))
    assert.deepEqual(await Promise.all([current, queued]), [false, false])
    scheduler.request()
    tick(60_000)
    assert.deepEqual(state.pushes, [0])
    assert.equal(state.marks, 2)
    assert.equal(scheduler.hasPending(), true)

    state.ready = false
    scheduler.resume()
    assert.deepEqual(state.pushes, [0])
    state.ready = true
    scheduler.resume()
    await Promise.resolve()
    assert.deepEqual(state.pushes, [0, 60_000])
    assert.equal(scheduler.hasPending(), false)
  })
}

test('a synchronous throw retains the failed batch even without new changes', async (t) => {
  const { scheduler, state, tick } = setup(t, () => {
    if (state.pushes.length === 1) throw new Error('offline')
    return Promise.resolve(true)
  })
  scheduler.request()
  assert.equal(await scheduler.pushNow(), false)
  assert.equal(scheduler.hasPending(), true)
  scheduler.request('critical')
  assert.equal(state.marks, 1)
  tick(60_000)
  assert.equal(scheduler.hasPending(), true)
  assert.deepEqual(state.pushes, [0])
  assert.equal(await scheduler.pushNow(), true)
  assert.equal(scheduler.hasPending(), false)
})

test('cancel drops a scheduled batch even after readiness changes', (t) => {
  const { scheduler, state, tick } = setup(t)
  scheduler.request()
  scheduler.cancel()
  scheduler.resume()
  tick(60_000)
  assert.deepEqual(state.pushes, [])
  assert.equal(scheduler.hasPending(), false)
})

test('cancel isolates a late failure while the next push still waits', async (t) => {
  const first = Promise.withResolvers()
  const { scheduler, state, tick } = setup(t, () =>
    state.pushes.length === 1 ? first.promise : Promise.resolve(true))
  const old = scheduler.pushNow()
  const discarded = scheduler.pushNow()
  scheduler.cancel()
  assert.equal(await discarded, false)
  scheduler.request('critical')
  tick(3_000)
  assert.deepEqual(state.pushes, [0])
  first.resolve(false)
  assert.equal(await old, false)
  await Promise.resolve()
  assert.deepEqual(state.pushes, [0, 3_000])
  assert.equal(scheduler.hasPending(), false)
})
