import assert from 'node:assert/strict'
import test from 'node:test'
import { qaEnv, qaPlan, runPlan } from '../scripts/qa-plan.mjs'

test('QA runs the browser against a fresh Pages build and adds isolated checks only in full mode', () => {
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
  const code = runPlan(full, (id, argv) => {
    calls.push([id, ...argv])
    return { status: 0 }
  }, () => {})
  assert.equal(code, 0)
  assert.deepEqual(calls, full)
})

test('QA records failure and skips downstream steps even if a prior build exists', () => {
  for (const status of [7, null]) {
    let last
    const code = runPlan(qaPlan([]), id => {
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
