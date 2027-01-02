import assert from 'node:assert/strict'
import test from 'node:test'
import { qaEnv, qaPlan, runPlan } from '../scripts/qa-plan.mjs'

test('QA runs the browser against a fresh Pages build and adds isolated checks only in full mode', async () => {
  const normal = qaPlan([])
  const full = qaPlan(['--full'])
  assert.deepEqual(normal.map(([id]) => id), [
    'unit', 'types', 'pages', 'ui', 'dialogs', 'inventory', 'mini', 'spells', 'formation', 'nova', 'sandbox',
  ])
  assert.deepEqual(full.slice(0, normal.length), normal)
  assert.deepEqual(full.slice(normal.length).map(([id]) => id), ['pglite', 'dungeon-24h', 'auto-24h', 'balance'])
  assert.throws(() => qaPlan(['deploy']))
  assert.throws(() => qaPlan(['--full', 'extra']))
  const calls = []
  const code = await runPlan(full, (id, argv) => {
    calls.push([id, ...argv])
    return { status: 0 }
  }, () => {})
  assert.equal(code, 0)
  assert.deepEqual(calls.slice(0, 3), full.slice(0, 3))
  assert.deepEqual(calls.sort(), full.slice().sort())
})

test('QA records failure and skips downstream steps even if a prior build exists', async () => {
  for (const status of [7, null]) {
    let last
    const code = await runPlan(qaPlan([]), id => {
      assert.ok(['unit', 'types', 'pages'].includes(id))
      return { status: id === 'pages' ? status : 0 }
    }, results => { last = structuredClone(results) })
    assert.equal(code, status ?? 1)
    assert.deepEqual(last.slice(0, 3).map(row => row.status), ['passed', 'passed', 'failed'])
    assert.ok(last.slice(3).every(row => row.status === 'skipped'))
  }
})

test('QA does not inherit Supabase configuration, database URLs or offline profile overrides', () => {
  const env = qaEnv({ PATH: 'test', VITE_SUPABASE_URL: 'unused', vite_other: 'unused', SUPABASE_ACCESS_TOKEN: 'unused',
    DATABASE_URL: 'unused', PGHOST: 'unused', II_QA_MOBILE: '1', II_QA_SEED: '123' })
  assert.deepEqual(env, { PATH: 'test', II_QA_BUILD: '1', II_QA_SEED: '431' })
})

test('QA joins all shards and keeps independent failures in the final report', async () => {
  const stages = qaPlan(['--full'])
  const gate = Promise.withResolvers()
  const active = new Set()
  let maximum = 0, last
  const code = await runPlan(stages, async id => {
    active.add(id)
    maximum = Math.max(maximum, active.size)
    if (['ui', 'nova', 'sandbox'].includes(id)) {
      if (active.size === 3) gate.resolve()
      await gate.promise
    }
    active.delete(id)
    if (id === 'nova') return { status: null, signal: 'SIGTERM' }
    if (id === 'sandbox') throw Error('spawn failed')
    return { status: id === 'dialogs' ? 7 : 0 }
  }, rows => { last = structuredClone(rows) })
  assert.equal(maximum, 3)
  assert.equal(code, 7)
  assert.equal(last.length, stages.length)
  assert.deepEqual(last.filter(row => row.status !== 'passed').map(row => [row.id, row.code]),
    [['dialogs', 7], ['nova', 1], ['sandbox', 1]])
  assert.equal(last.find(row => row.id === 'nova').signal, 'SIGTERM')
  assert.equal(last.find(row => row.id === 'sandbox').error, 'Error: spawn failed')
  assert.equal(last.at(-1).status, 'passed')
})
