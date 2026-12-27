import assert from 'node:assert/strict'
import test from 'node:test'
import { createCycle, cycleRevision, endExistence, endJourney, recordProgress, validCycle } from '../src/modules/progression/cycle.ts'
import { assertSaveEntry, SaveValidationError } from '../src/core/saveValidation.ts'
import { SAVE_KEYS, SAVE_SCHEMA_VERSION } from '../src/core/saveSchema.ts'

function validate(state) {
  assertSaveEntry(SAVE_KEYS.map, JSON.stringify({ state, version: SAVE_SCHEMA_VERSION }), SAVE_SCHEMA_VERSION)
}

test('death is recorded before reset; a new journey preserves the existence and slot', () => {
  const cycle = createCycle()
  recordProgress(cycle, 'victories', 4)
  recordProgress(cycle, 'defeats')
  const saved = JSON.parse(JSON.stringify(cycle))
  endJourney(saved, 'defeat')
  assert.deepEqual(saved.journey, createCycle().journey)
  assert.equal(saved.existence.victories, 4)
  assert.equal(saved.existence.defeats, 1)
  assert.equal(saved.existence.journeysEnded, 1)
  assert.equal(saved.remorts, 0)
  recordProgress(saved, 'tilesPlaced')
  endJourney(saved, 'stuck')
  endJourney(saved, 'manual')
  assert.equal(saved.existence.tilesPlaced, 1)
  assert.equal(saved.existence.journeysEnded, 3)
  assert.equal(saved.existence.manualResets, 1)
  assert.equal(saved.existence.stuckResets, 1)
  assert.deepEqual(saved.existence, saved.lifetime)
  assert.equal(cycle.journey.victories, 4)
  validate({ cycle: saved })
})

test('only an existence boundary clears existence counters; slot history is independent', () => {
  const cycle = createCycle()
  recordProgress(cycle, 'tilesExplored', 5)
  recordProgress(cycle, 'dungeonTilesExplored', 2)
  endJourney(cycle, 'manual')
  recordProgress(cycle, 'tilesExplored', 3)
  endExistence(cycle)
  assert.deepEqual(cycle.existence, createCycle().existence)
  assert.deepEqual(cycle.journey, createCycle().journey)
  assert.equal(cycle.lifetime.tilesExplored, 8)
  assert.equal(cycle.lifetime.dungeonTilesExplored, 2)
  assert.equal(cycle.lifetime.journeysEnded, 2)
  assert.equal(cycle.remorts, 1)
  recordProgress(cycle, 'tilesExplored')
  assert.equal(cycle.existence.tilesExplored, 1)
  assert.equal(cycle.lifetime.tilesExplored, 9)
  assert.equal(createCycle().lifetime.tilesExplored, 0)
  validate({ cycle })
})

test('invalid awards cannot corrupt counters and cumulative totals saturate safely', () => {
  const cycle = createCycle()
  for (const amount of [-1, NaN, 1.1, Infinity, 0]) recordProgress(cycle, 'xpEarned', amount)
  assert.deepEqual(cycle, createCycle())
  recordProgress(cycle, 'xpEarned', Number.MAX_SAFE_INTEGER)
  recordProgress(cycle, 'xpEarned', 3)
  assert.equal(cycle.journey.xpEarned, Number.MAX_SAFE_INTEGER)
  assert.ok(validCycle(cycle))
})

test('cycle revisions ignore JSON key order and distinguish history from an untouched save', () => {
  const cycle = createCycle()
  assert.equal(cycleRevision(undefined), cycleRevision(cycle))
  endJourney(cycle, 'manual')
  const revision = cycleRevision(cycle)
  assert.ok(revision)
  cycle.lifetime = Object.fromEntries(Object.entries(cycle.lifetime).reverse())
  assert.equal(cycleRevision(cycle), revision)
  recordProgress(cycle, 'victories')
  assert.notEqual(cycleRevision(cycle), revision)
})

test('legacy maps remain valid, incomplete or inconsistent cycles are rejected', () => {
  validate({ tilesPlaced: 999, grid: { '0,0': { explored: true } } })
  validate({ cycle: createCycle() })
  const bad = [null, [], {}, { ...createCycle(), remorts: -1 }]
  for (const value of [1.25, -1, Number.MAX_SAFE_INTEGER + 1, 1, '1', undefined]) {
    const cycle = createCycle()
    cycle.journey.victories = value
    bad.push(cycle)
  }
  const boss = createCycle()
  boss.lifetime.bossesDefeated = 1
  bad.push(boss)
  for (const cycle of bad) assert.throws(() => validate({ cycle }), SaveValidationError)
  assert.throws(() => validate({ cycle: { ...createCycle(), version: 2 } }), { reason: 'future' })
})
