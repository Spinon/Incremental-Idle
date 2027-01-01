// node tests/stack-conservation.mjs ../legacy1068
// Diff real drops from both generators against a queue of individual doses.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { generateConsumable } from '../src/formulas/items.ts'
import { normalizeSupplies, takeSupply, supplyRevision } from '../src/modules/loot/consumables.ts'
import { assertSaveEntry } from '../src/core/saveValidation.ts'

assert(process.argv[2], 'Pass the path to a clean local 1.0.68 checkout')
const cwd = resolve(process.argv[2])
assert.equal(execFileSync('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8' }).trim(),
  'c71cbe7a9513919a97c7e02013d608dda4699781')
execFileSync('git', ['diff', '--exit-code', 'HEAD', '--', 'src'], { cwd })
const { generateConsumable: legacy } = await import(pathToFileURL(resolve(cwd, 'src/formulas/items.ts')))
let seed = 431
const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
const key = c => [c.effect, c.rarity, c.stat].join('/')
const comparable = ({ id, level, ...dose }) => JSON.parse(JSON.stringify(dose))
let total = 0
let fixed = 0
let scaled = 0
const groups = new Set()
for (let run = 0; run < 100; run++) {
  const source = Array.from({ length: 100 }, (_, i) => (i % 2 ? generateConsumable : legacy)(
    1 + Math.floor(random() * 100), random, 'dose' + i))
  const queues = Map.groupBy(source, key)
  const selected = source.slice(0, 4)
  let state = normalizeSupplies(source, selected.map(c => c.id))
  const revision = supplyRevision(state)
  for (let reload = 0; reload < 3; reload++) {
    const raw = JSON.stringify({ version: 3, state })
    assertSaveEntry('incremental-idle-inventory', raw, 3)
    const saved = JSON.parse(raw).state
    state = normalizeSupplies(saved.consumables, saved.quickslots)
    assert.equal(supplyRevision(state), revision)
    assert.equal(JSON.stringify(state), JSON.stringify(saved))
  }
  assert.equal(state.quickslots.filter(Boolean).length, new Set(selected.map(key)).size)
  assert.equal(state.consumables.length, queues.size)
  for (let stack of state.consumables) {
    groups.add(key(stack))
    const expected = queues.get(key(stack))
    const root = expected[0].id
    assert.equal(stack.qty, expected.length)
    for (const original of expected) {
      const { dose, next } = takeSupply(stack)
      assert.equal(dose.id, root)
      assert.ok(!('level' in dose))
      assert.deepEqual(comparable(dose), comparable(original))
      if (dose.basis) scaled++
      if ('level' in original) fixed++
      stack = next
      total++
    }
    assert.equal(stack, null)
  }
}
assert.equal(total, 10000)
assert.equal(fixed, 5000)
assert.ok(scaled > 1000)
console.log('PASS FIFO per effect, rarity and stat, 100 bags × 3 reloads', { total, legacy: fixed, scaled, groups: groups.size })
