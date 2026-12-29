import assert from 'node:assert/strict'
import test from 'node:test'
import { eligibleForGlobalProgress, resolveContext, storageFor } from '../src/core/saveContext.ts'
import { createSaveJournal, SAVE_JOURNAL_KEY as journal } from '../src/core/saveJournal.ts'
import { createMapWriter, DECK_CLOCK_KEY, readLocalEntry } from '../src/core/localMap.ts'
import { SAVE_KEYS } from '../src/core/saveSchema.ts'
import { createCycle, recordProgress } from '../src/modules/progression/cycle.ts'
import { assertSaveEntry, SaveValidationError } from '../src/core/saveValidation.ts'

const allowed = ['hero', 'map', 'loot', 'same', 'absent']
const original = { hero: 'old', map: '', same: 'keep', foreign: 'untouched' }
const changes = { hero: 'new', map: null, loot: '', same: 'keep', absent: null }
const updated = { hero: 'new', loot: '', same: 'keep', foreign: 'untouched' }
const undo = [['hero', 'old'], ['map', ''], ['loot', null]]
const encode = entries => JSON.stringify({ version: 1, undo: entries })

// A snapshot before each atomic operation also models a crash with no catch/finally.
function memory(seed = original, before = () => {}) {
  const data = new Map(Object.entries(seed))
  const calls = []
  function record(op, key, value) {
    const call = { op, key, value, state: Object.fromEntries(data) }
    calls.push(call)
    before(call, calls.length)
  }
  return {
    calls,
    writes: () => calls.filter(call => call.op !== 'get'),
    snapshot: () => Object.fromEntries(data),
    getItem(key) {
      record('get', key)
      return data.get(key) ?? null
    },
    setItem(key, value) {
      record('set', key, value)
      data.set(key, value)
    },
    removeItem(key) {
      record('remove', key)
      data.delete(key)
    },
  }
}

const open = storage => createSaveJournal(storage, allowed)

const mapKey = SAVE_KEYS.map
const mapKeys = [mapKey, DECK_CLOCK_KEY, SAVE_KEYS.hero]
const mapState = { grid: {}, deck: [], tilesPlaced: 42, deckAccum: 1.5, scene: 'map' }
const encodedMap = state => JSON.stringify({ state, version: 2 })
function updateMap(writer, state) {
  const updates = {}
  writer.write({ state, version: 2 }, updates)
  return updates
}

test('map clock alone changes between draws; every other branch replaces the map', () => {
  const writer = createMapWriter()
  const storage = memory({})
  const save = createSaveJournal(storage, mapKeys)
  save.commit(updateMap(writer, mapState))
  const base = storage.getItem(mapKey)
  assert.throws(() => assertSaveEntry(mapKey, base, 2), SaveValidationError)
  const tick = { ...mapState, deckAccum: 200.25 }
  const delta = updateMap(writer, tick)
  assert.deepEqual(Object.keys(delta), [DECK_CLOCK_KEY])
  save.commit(delta)
  assert.equal(storage.getItem(mapKey), base)
  assert.equal(readLocalEntry(storage, mapKey), encodedMap(tick))
  assertSaveEntry(mapKey, readLocalEntry(storage, mapKey), 2)

  for (const change of [{ deck: [{ id: 'new' }] }, { grid: { '0,0': { explored: true } } },
    { scene: 'home' }, { worldRng: [1, 2, 3, 4] }, { tilesPlaced: 43 }]) {
    const next = { ...tick, ...change }
    const changes = updateMap(writer, next)
    assert.ok(changes[mapKey] && changes[DECK_CLOCK_KEY])
    save.commit(changes)
    assert.equal(readLocalEntry(storage, mapKey), encodedMap(next))
    save.commit(updateMap(writer, tick))
  }
  writer.clear()
  assert.ok(updateMap(writer, tick)[mapKey])
})

test('cycle updates share the clock without overwriting the grid or losing totals on later ticks', () => {
  const writer = createMapWriter()
  const storage = memory({})
  const journal = createSaveJournal(storage, mapKeys)
  const initial = { ...mapState, cycle: createCycle() }
  journal.commit(updateMap(writer, initial))
  const cycle = createCycle()
  recordProgress(cycle, 'victories')
  for (const deckAccum of [5, 10]) {
    const next = { ...initial, cycle, deckAccum }
    const delta = updateMap(writer, next)
    assert.deepEqual(Object.keys(delta), [DECK_CLOCK_KEY])
    journal.commit(delta)
    assert.equal(readLocalEntry(storage, mapKey), encodedMap(next))
  }
  const replaced = { ...initial, cycle, grid: { '0,0': { explored: true } } }
  journal.commit(updateMap(writer, replaced))
  assert.equal(readLocalEntry(storage, mapKey), encodedMap(replaced))
  const clock = JSON.parse(storage.getItem(DECK_CLOCK_KEY))
  assert.equal(clock.cycle, undefined)
  storage.setItem(DECK_CLOCK_KEY, JSON.stringify({ ...clock, cycle: {} }))
  assert.throws(() => readLocalEntry(storage, mapKey), SaveValidationError)
})

test('clock cannot attach to a legacy map, another slot, generation or replacement', () => {
  const storage = memory({})
  const scope = (user, generation) => storageFor(storage, resolveContext(user, 'tester', 'sandbox-1'), generation)
  const first = scope('alice', 'one')
  const other = scope('alice', 'two')
  const initial = updateMap(createMapWriter(), mapState)
  createSaveJournal(first, mapKeys).commit(initial)
  assert.equal(readLocalEntry(other, mapKey), null)
  assert.equal(readLocalEntry(scope('bob', 'one'), mapKey), null)
  const next = updateMap(createMapWriter(), { ...mapState, deckAccum: 10 })
  other.setItem(mapKey, next[mapKey])
  for (const clock of [null, initial[DECK_CLOCK_KEY], '{}', '{', 'null',
    JSON.stringify({ id: JSON.parse(next[mapKey]).localMapId, deckAccum: 'bad' })]) {
    if (clock !== null) other.setItem(DECK_CLOCK_KEY, clock)
    assert.throws(() => readLocalEntry(other, mapKey))
    assert.equal(readLocalEntry(first, mapKey), encodedMap(mapState))
  }
  const legacy = JSON.stringify({ state: { deckAccum: 999 }, version: 1 })
  other.setItem(mapKey, legacy)
  assert.equal(readLocalEntry(other, mapKey), legacy)
})

test('rollback restores the paired map and deck clock at every write boundary', () => {
  const writer = createMapWriter()
  const previous = updateMap(writer, mapState)
  const next = updateMap(writer, { ...mapState, deck: [{ id: 'new' }], deckAccum: 0 })
  const storage = memory(previous)
  createSaveJournal(storage, mapKeys).commit(next)
  for (const { state } of storage.writes()) {
    const interrupted = memory(state)
    createSaveJournal(interrupted, mapKeys).recover()
    assert.deepEqual(interrupted.snapshot(), previous)
    assert.equal(readLocalEntry(interrupted, mapKey), encodedMap(mapState))
  }
  const quota = memory(previous, ({ op, key }) => {
    if (op === 'set' && key === DECK_CLOCK_KEY) throw new Error('quota')
  })
  assert.throws(() => createSaveJournal(quota, mapKeys).commit(next), /quota/)
  assert.deepEqual(quota.snapshot(), previous)
})

function checkRecovery(state) {
  const storage = memory(state)
  open(storage).recover()
  assert.deepEqual(storage.snapshot(), original)
  const count = storage.writes().length
  open(storage).recover()
  assert.equal(storage.writes().length, count)
}

test('only changed keys are journaled before any mutation; cleanup commits the batch', () => {
  assert.match(journal, /^incremental-idle-/)
  const storage = memory()
  const save = open(storage)
  save.commit(changes)
  const writes = storage.writes()
  assert.equal(writes[0].key, journal)
  const backup = JSON.parse(writes[0].value)
  assert.equal(backup.version, 1)
  assert.deepEqual(new Map(backup.undo), new Map(undo))
  assert.equal(backup.undo.length, undo.length)
  assert.deepEqual(writes.slice(1, -1).map(call => call.key).sort(), ['hero', 'loot', 'map'])
  assert.equal(writes.at(-1).key, journal)
  assert.equal(writes.at(-1).op, 'remove')
  assert.deepEqual(storage.snapshot(), updated)
  save.recover()
  save.commit(changes)
  save.commit({})
  assert.equal(storage.writes().length, writes.length)
  assert.deepEqual(storage.snapshot(), updated)
})

test('every commit operation can fail or be interrupted without leaving a mixed save', () => {
  const trace = memory()
  open(trace).commit(changes)
  for (const [index, { op, key, state }] of trace.calls.entries()) {
    checkRecovery(state)
    const failure = new Error(op + ' ' + key)
    const storage = memory(original, (_, step) => {
      if (step === index + 1) throw failure
    })
    assert.throws(() => open(storage).commit(changes), error => error === failure)
    assert.deepEqual(storage.snapshot(), original, failure.message)
  }
})

test('a second failure anywhere in rollback preserves the journal and blocks commits', () => {
  const trace = memory()
  open(trace).commit(changes)
  const last = trace.calls.length
  const pending = trace.calls.at(-1).state
  const failCommit = new Error('commit cleanup')
  const rollback = memory(original, (_, step) => {
    if (step === last) throw failCommit
  })
  assert.throws(() => open(rollback).commit(changes), error => error === failCommit)
  assert.ok(rollback.calls.length > last)
  for (let failAt = last + 1; failAt <= rollback.calls.length; failAt++) {
    const storage = memory(original, (_, step) => {
      if (step === last) throw failCommit
      if (step === failAt) throw new Error('rollback interrupted')
    })
    const save = open(storage)
    assert.throws(() => save.commit(changes))
    assert.equal(storage.snapshot()[journal], pending[journal])
    const count = storage.writes().length
    assert.throws(() => save.commit({ hero: 'later' }))
    assert.throws(() => open(storage).commit({ hero: 'later' }))
    assert.equal(storage.writes().length, count)
    checkRecovery(storage.snapshot())
  }
})

test('recovery can itself be interrupted at every operation and retried', () => {
  const pending = { ...updated, [journal]: encode(undo) }
  const trace = memory(pending)
  open(trace).recover()
  assert.deepEqual(trace.snapshot(), original)
  for (const [index, { state }] of trace.calls.entries()) {
    checkRecovery(state)
    const storage = memory(pending, (_, step) => {
      if (step === index + 1) throw new Error('recovery interrupted')
    })
    assert.throws(() => open(storage).recover())
    assert.equal(storage.snapshot()[journal], pending[journal])
    checkRecovery(storage.snapshot())
  }
})

test('quota failure while writing the journal never touches save data', () => {
  const quota = new DOMException('full', 'QuotaExceededError')
  const storage = memory(original, ({ key, op }) => {
    if (op === 'set' && key === journal) throw quota
  })
  assert.throws(() => open(storage).commit(changes), error => error === quota)
  assert.deepEqual(storage.writes().map(call => call.key), [journal])
  assert.deepEqual(storage.snapshot(), original)
})

test('rollback and recovery free new values before restoring a larger old value', () => {
  const old = { hero: 'x'.repeat(100) }
  const batch = { hero: 'a', loot: 'y'.repeat(90), map: 'z'.repeat(30) }
  const quota = new DOMException('full', 'QuotaExceededError')
  const size = data => Object.entries(data).reduce((n, [k, v]) => n + k.length + v.length, 0)
  // Exactly enough space for the old save plus its journal. Loot uses the space freed by hero.
  let limit
  function enforceQuota({ op, key, value, state }) {
    if (op !== 'set') return
    const used = size({ ...state, [key]: value })
    if (key === journal) limit = used
    if (used > limit) throw quota
  }
  const storage = memory(old, enforceQuota)
  assert.throws(() => open(storage).commit(batch), error => error === quota)
  assert.deepEqual(storage.snapshot(), old)
  const interrupted = storage.writes().find(call => call.key === 'map').state
  assert.equal(interrupted.loot, batch.loot)
  const reopened = memory(interrupted, enforceQuota)
  open(reopened).recover()
  assert.deepEqual(reopened.snapshot(), old)
})

test('invalid journals are preserved and fully rejected before replaying any entry', () => {
  const first = ['hero', 'replace']
  const invalid = [
    '', '{', 'null', '[]', '{}', encode([]), encode({ hero: 'old' }),
    JSON.stringify({ version: 2, undo }),
    JSON.stringify({ version: 1, undo, extra: true }),
    ...[null, ['map'], ['map', null, 0], ['map', 1], [0, 'old'], ['hero', null],
      ['foreign', null], ['__proto__', 'bad'], [journal, null]].map(last => encode([first, last])),
  ]
  for (const raw of invalid) {
    const seed = { ...original, [journal]: raw }
    const storage = memory(seed)
    const save = createSaveJournal(storage, [...allowed, journal])
    assert.throws(() => save.recover(), raw)
    assert.throws(() => save.commit(changes), raw)
    assert.deepEqual(storage.writes(), [])
    assert.deepEqual(storage.snapshot(), seed)
  }
})

test('commit validates the entire batch and reserves the journal key', () => {
  const storage = memory()
  const save = createSaveJournal(storage, [...allowed, journal])
  for (const bad of [{ foreign: null }, { [journal]: 'invalid' }, { loot: false }, { map: undefined }]) {
    assert.throws(() => save.commit({ hero: 'replace', ...bad }))
  }
  assert.deepEqual(storage.writes(), [])
  assert.deepEqual(storage.snapshot(), original)
})

test('only the signed-in main slot is eligible for global progress', () => {
  assert.equal(eligibleForGlobalProgress(resolveContext(null, null, null)), false)
  for (const role of ['player', 'tester', 'admin']) {
    assert.equal(eligibleForGlobalProgress(resolveContext('alice', role, 'default')), true)
    if (role === 'player') continue
    for (const slot of ['sandbox-1', 'sandbox-2', 'sandbox-3']) {
      assert.equal(eligibleForGlobalProgress(resolveContext('alice', role, slot)), false)
    }
  }
})

test('pending recovery is scoped to one account and slot, including the journal itself', () => {
  const physical = memory({ hero: 'legacy' })
  const scope = (user, slot) => storageFor(physical, resolveContext(user, 'tester', slot))
  const main = scope('alice', 'default')
  const sandbox = scope('alice', 'sandbox-1')
  const other = scope('bob', 'sandbox-1')
  sandbox.setItem('hero', 'partial')
  sandbox.setItem(journal, encode([['hero', 'restored']]))
  open(main).recover()
  open(main).commit({ hero: 'main' })
  open(other).commit({ hero: 'other' })
  assert.equal(sandbox.getItem('hero'), 'partial')
  open(sandbox).recover()
  assert.equal(sandbox.getItem(journal), null)
  assert.equal(sandbox.getItem('hero'), 'restored')
  assert.equal(main.getItem('hero'), 'main')
  assert.equal(other.getItem('hero'), 'other')
  assert.equal(physical.getItem('hero'), 'legacy')
  assert.equal(physical.getItem(journal), null)
})
