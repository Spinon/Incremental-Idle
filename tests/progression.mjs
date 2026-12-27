import assert from 'node:assert/strict'
import test from 'node:test'
import { indexContent } from '../src/core/content.ts'
import { offlineDuration, shouldAdvance } from '../src/core/offlineTime.ts'
import { createSimulation } from '../src/core/simulation.ts'
import { advancePassive, progression, readProgress, resumeSnapshot, saveCursor } from '../src/modules/progression/simulation.ts'
import { ALL_WORDS, WORD_MAP } from '../src/data/words.ts'
import { getWordBitCost, getWordBitRequirement, rollWordBit } from '../src/modules/magic/words.ts'

const hour = 3600000
const seed = 20260617
const timed = (atMs, value) => ({ atMs, value })
const reward = { type: 'wordBit', source: 'reward' }
const buy = { type: 'wordBit', source: 'purchase' }
const rates = { type: 'rates', rates: { level: 2, inteligencia: 0, sabedoria: 0 } }
const fixture = (hero, spells, version = 2) => ({
  schemaVersion: 2, appVersion: '1.0.36', entries: {
    'incremental-idle-hero': JSON.stringify({ state: hero, version }),
    'incremental-idle-spells': JSON.stringify({ state: spells, version }),
  },
})
const start = (hero = {}, spells = {}, initialSeed = seed) =>
  progression.start(readProgress(fixture(hero, spells)), initialSeed)

test('legacy snapshots are projected without restoring, migrating or mutating them', () => {
  for (const version of [0, 1, 2]) {
    const save = fixture({ level: 12, gold: 1036 }, { earnedWordIds: ['ignis', 'sagitta'] }, version)
    const before = structuredClone(save)
    const state = readProgress(save)
    assert.equal(state.level, 12)
    assert.equal(state.skipCharges, 3)
    assert.equal(state.wordSand, 0)
    assert.equal(state.wordBitMisses, 0)
    assert.deepEqual(state.earnedWordIds, ['ignis', 'sagitta'])
    state.earnedWordIds.push('test')
    assert.deepEqual(save, before)
  }
  assert.throws(() => readProgress(fixture({}, {}, 3)), /future/)
  for (const hero of [{ level: 0 }, { attributes: { inteligencia: -1 } },
    { attributes: { sabedoria: 0.5 } }, { skipCharges: -1 }]) {
    assert.throws(() => readProgress(fixture(hero, {})), /Invalid/)
  }
  assert.throws(() => readProgress(fixture({}, { wordSand: '10' })), /Invalid/)
  const corrupt = fixture({}, {})
  corrupt.entries['incremental-idle-map'] = '{'
  assert.throws(() => readProgress(corrupt), /Invalid/)
})

test('offline boundary quantizes once and caps absence at 24 hours', () => {
  assert.equal(shouldAdvance(0, false), false)
  assert.equal(shouldAdvance(0, true), true)
  assert.equal(shouldAdvance(1, false), true)
  for (const ms of [-1000, 0, 199, NaN, Infinity]) assert.equal(offlineDuration(ms), 0)
  assert.equal(offlineDuration(399.5), 200)
  assert.equal(offlineDuration(24 * hour - 1), 24 * hour - 200)
  assert.equal(offlineDuration(72 * hour), 24 * hour)
})

function snapshotOf(checkpoint, overrides = {}) {
  const { level, inteligencia, sabedoria, skipCharges, wordSand, wordBitCredits, earnedWordIds, wordBits } = checkpoint.state
  return fixture({ level, attributes: { inteligencia, sabedoria }, skipCharges }, {
    wordSand, wordBitCredits, earnedWordIds, wordBits, wordBitMisses: checkpoint.state.wordBitMisses,
    progression: saveCursor(checkpoint, seed), ...overrides,
  })
}

test('persisted cursor resumes exactly at a partial step across a rate change and draw', () => {
  const initial = resumeSnapshot(fixture({ skipCharges: 0.1 }, {}, 0), () => seed)
  const before = [timed(200, rates), timed(201, reward)]
  const after = [timed(hour, buy), timed(2 * hour, reward)]
  const first = progression.run(initial.checkpoint, before, 987653)
  const snapshot = snapshotOf(first.checkpoint)
  const resumed = resumeSnapshot(snapshot, () => assert.fail('must not reseed'))
  assert.deepEqual(resumed, { seed, checkpoint: first.checkpoint })
  const rest = progression.run(resumed.checkpoint, after, 4 * hour)
  const full = progression.run(initial.checkpoint, [...before, ...after], 4 * hour)
  assert.deepEqual({ checkpoint: rest.checkpoint, events: [...first.events, ...rest.events] }, full)
})

test('external balance changes survive reload and stale integration anchors cannot mint progress', () => {
  const { checkpoint } = progression.run(start({ skipCharges: 1 }), [], hour)
  const snapshot = snapshotOf(checkpoint, { wordSand: 10 })
  const key = 'incremental-idle-hero'
  snapshot.entries[key] = JSON.stringify({ version: 2, state: { level: 2, skipCharges: 0 } })
  const resumed = resumeSnapshot(snapshot, () => assert.fail())
  const next = progression.run(resumed.checkpoint, [], hour + 1800000)
  assert.equal(next.checkpoint.state.skipCharges, 1)
  assert.ok(Math.abs(next.checkpoint.state.wordSand - (10 + 1800 * 0.086)) < 1e-9)
  assert.deepEqual(next.checkpoint.rng, checkpoint.rng)
})

test('a legacy anchor with an already settled deadline cannot stall the clock', () => {
  const { checkpoint } = progression.run(start({ skipCharges: 2 }), [], hour)
  const cursor = saveCursor(checkpoint, seed)
  cursor.base = { ...cursor.base, skips: 2, sand: 0, atMs: 0 }
  const resumed = resumeSnapshot(snapshotOf(checkpoint, { progression: cursor }), () => assert.fail())
  assert.deepEqual(progression.run(resumed.checkpoint, [], hour + 200), progression.run(checkpoint, [], hour + 200))
})

test('invalid or future progression never falls back to a fresh seed', () => {
  const initial = start()
  const cursor = saveCursor(initial, seed)
  for (const patch of [
    { version: 'progression/2' }, { seed: -1 }, { seed: 2 ** 32 }, { seed: 0.5 },
    { nowMs: -1 }, { nowMs: Number.MAX_SAFE_INTEGER }, { rng: [0, 0, 0, 0] },
    { rng: [1, 2, 3] }, { rng: [1, 2, 3, 2147483648] }, { rng: [0.2, 1, 2, 3] },
    { base: { ...cursor.base, atMs: 1 } }, { base: { ...cursor.base, level: -1 } },
    { base: { ...cursor.base, sand: '30' } }, { state: {} },
  ]) {
    const snapshot = snapshotOf(initial, { progression: { ...cursor, ...patch } })
    assert.throws(() => resumeSnapshot(snapshot, () => assert.fail('invalid reseed')),
      e => e.reason === (patch.version ? 'future' : 'invalid'))
  }
})

test('one hour at the old rate and three at the new one; internal deadline wins ties', () => {
  const from = start({ skipCharges: 2 })
  const commands = [timed(hour, { type: 'skip' }), timed(hour, rates)]
  const { events, checkpoint: end } = progression.run(from, commands, 4 * hour)
  assert.deepEqual(events.map(e => [e.atMs, e.value.type]), [
    [hour, 'skipsFull'], [hour, 'skipped'], [hour, 'ratesChanged'], [hour * 1.5, 'skipsFull'],
  ])
  assert.ok(Math.abs(end.state.wordSand - (0.073 * 3600 + 0.086 * 10800)) < 1e-9)
  assert.equal(end.state.skipCharges, 3)
  assert.equal(from.state.wordSand, 0)
  assert.equal(from.state.skipCharges, 2)
})

test('no per-tick work while rates are stable; skip cap is reached only once', () => {
  let intervals = 0
  const sim = createSimulation({
    version: 'test', nextEvent: state => state.deadline,
    integrate: () => intervals++, onCommand: () => {},
    onDeadline: state => { state.deadline = null },
  })
  sim.run(sim.start({ deadline: hour }, 0), [], 24 * hour)
  assert.equal(intervals, 2)
  const from = start({ skipCharges: 2.25, level: 7 })
  const deadline = Math.ceil(0.75 * hour / 7)
  const almost = progression.run(from, [], deadline - 1)
  assert.equal(almost.events.length, 0)
  assert.ok(almost.checkpoint.state.skipCharges < 3)
  assert.deepEqual(progression.run(almost.checkpoint, [], 24 * hour).events,
    [timed(deadline, { type: 'skipsFull' })])
})

test('same clock, input and seed survive JSON replay and arbitrary batch boundaries', () => {
  const initial = start({ skipCharges: 0.1, attributes: { inteligencia: 3, sabedoria: 7 } })
  const commands = [timed(0, buy), timed(3, reward), timed(11, reward), timed(11, rates),
    timed(hour, buy), timed(hour, { type: 'skip' }), timed(hour * 2, reward), timed(hour * 4, buy)]
  const before = structuredClone({ initial, commands })
  const whole = progression.run(initial, commands, hour * 4)
  assert.deepEqual({ initial, commands }, before)
  assert.deepEqual(progression.run(initial, commands, hour * 4), whole)
  let checkpoint = initial
  const events = []
  let index = 0
  for (const t of [0, 2, 3, 8, 10, 11, 500, 123456, hour, hour + 3, hour * 3, hour * 4]) {
    const batch = []
    while (index < commands.length && commands[index].atMs <= t) batch.push(commands[index++])
    const part = progression.run(JSON.parse(JSON.stringify(checkpoint)), batch, t)
    checkpoint = part.checkpoint
    events.push(...part.events)
  }
  assert.deepEqual({ events, checkpoint }, whole)
  assert.deepEqual(events.filter(e => e.value.type === 'wordBit').map(e => e.value.id),
    ['arcanum', 'reformare', 'reformare', 'manus', 'tempus'])
})

test('denial consumes no draw, credits precede sand, and purchases scale with unlocks', () => {
  const initial = start({ skipCharges: 0 })
  const denied = progression.run(initial, [timed(0, buy), timed(0, { type: 'skip' })], 0)
  assert.deepEqual(denied.checkpoint, initial)
  assert.deepEqual(denied.events.map(e => e.value.type), ['insufficientSand', 'noSkip'])
  const from = start({}, { wordSand: 300, wordBitCredits: 1, wordBits: { ignis: 1 } }, 3)
  const result = progression.run(from, [timed(0, buy), timed(0, buy)], 0)
  assert.deepEqual(result.events[0].value,
    { type: 'wordBit', id: 'ignis', bits: 2, unlocked: true, cost: 0, credit: true })
  assert.equal(result.events[1].value.cost, 235)
  assert.equal(result.checkpoint.state.wordSand, 65)
  assert.equal(result.checkpoint.state.wordBitCredits, 0)
  const state = result.checkpoint.state
  assert.equal(rollWordBit(state, () => 0, 'reward').unlocked, false)
  assert.deepEqual(state.earnedWordIds, ['ignis'])
  assert.equal(state.wordBits.ignis, 2)
})

test('only completed words count as misses; the sixth draw samples incomplete words once', () => {
  const state = start({}, { earnedWordIds: ['ignis'], wordBits: { glacies: getWordBitRequirement('glacies') },
    wordBitCredits: 1, wordSand: 2 * getWordBitCost(2) }).state
  let draws = 0
  const roll = (source, index) => rollWordBit(state, () => { draws++; return index / ALL_WORDS.length }, source)
  for (const [i, source] of ['reward', 'purchase', 'purchase', 'reward', 'reward'].entries()) {
    const result = roll(source, i % 2)
    assert.equal(result.id, ALL_WORDS[i % 2].id)
    assert.equal(result.unlocked, false)
    assert.equal(state.wordBitMisses, i + 1)
  }
  assert.equal(state.wordBitCredits, 0)
  assert.deepEqual(state.earnedWordIds, ['ignis'])
  assert.deepEqual(state.wordBits, { glacies: getWordBitRequirement('glacies') })
  assert.equal(state.wordSand, getWordBitCost(2))
  const bit = roll('purchase', 0)
  assert.equal(bit.id, ALL_WORDS[2].id)
  assert.equal(bit.bits, 1)
  assert.equal(bit.unlocked, false)
  assert.equal(draws, 6)
  assert.equal(state.wordSand, 0)
  assert.equal(state.wordBitMisses, 0)
  assert.equal(roll('reward', 0).id, 'ignis')
  assert.equal(state.wordBitMisses, 1)
  roll('reward', 3)
  assert.equal(state.wordBitMisses, 0)
})

test('a pending guarantee survives denial, save restore and passive offline time without reseeding', () => {
  const from = start({}, { earnedWordIds: ALL_WORDS.slice(1).map(w => w.id), wordBitCredits: 1 })
  const first = [reward, buy, reward, reward, reward].map(value => timed(0, value))
  const { checkpoint } = progression.run(from, first, 0)
  assert.equal(checkpoint.state.wordBitMisses, 5)
  assert.deepEqual(progression.run(checkpoint, [timed(0, buy)], 0).checkpoint, checkpoint)
  assert.equal(start().state.wordBitMisses, 0)
  const restored = resumeSnapshot(snapshotOf(checkpoint), () => assert.fail('reseed')).checkpoint
  const offline = advancePassive(restored, 24 * hour)
  assert.equal(offline.state.wordBitMisses, 5)
  assert.deepEqual(offline.rng, checkpoint.rng)
  const last = timed(24 * hour, buy)
  const resumed = progression.run(offline, [last], last.atMs)
  assert.equal(resumed.events[0].value.id, 'ignis')
  assert.equal(resumed.checkpoint.state.wordBitMisses, 0)
  assert.deepEqual(resumed.checkpoint, progression.run(from, [...first, last], last.atMs).checkpoint)
})

test('catalog completion in a batch stops rewards, credit and sand draws without advancing RNG', () => {
  const from = start({}, { earnedWordIds: [...ALL_WORDS.slice(1).map(w => w.id), 'legacy-id'],
    wordBits: { ignis: 1 }, wordBitMisses: 5, wordBitCredits: 1, wordSand: 10000 })
  const one = progression.run(from, [timed(0, reward)], 0)
  assert.equal(one.events[0].value.unlocked, true)
  assert.equal(one.checkpoint.state.wordBitMisses, 0)
  const batch = progression.run(from, [reward, reward, buy].map(value => timed(0, value)), 0)
  assert.deepEqual(batch.events.slice(1).map(e => e.value.type), ['wordCatalogComplete', 'wordCatalogComplete'])
  assert.deepEqual(batch.checkpoint, one.checkpoint)
  const full = start({}, { wordBits: Object.fromEntries(ALL_WORDS.map(w => [w.id, getWordBitRequirement(w.id)])),
    wordSand: 10000 })
  assert.deepEqual(progression.run(full, [timed(0, buy)], 0).checkpoint, full)
})

test('save validation accepts only integer miss counts from zero through five when present', () => {
  for (const wordBitMisses of [0, 1, 5]) assert.equal(start({}, { wordBitMisses }).state.wordBitMisses, wordBitMisses)
  for (const wordBitMisses of [-1, 6, 1.5, '5', null]) assert.throws(() => start({}, { wordBitMisses }), /Invalid/)
})

test('content registry preserves roll order and rejects ambiguous ids', () => {
  assert.deepEqual([...WORD_MAP.values()], ALL_WORDS)
  for (const id of ['', ' a', '__proto__', 'constructor', 'prototype', 'a']) {
    assert.throws(() => indexContent([{ id: 'a' }, { id }]), /content id/)
  }
})

test('fail closed on incompatible, invalid or non-advancing replay data', () => {
  const original = start()
  for (const time of [NaN, Infinity, -1, 0.5, 2 ** 53]) {
    assert.throws(() => progression.run(original, [], time), /time/)
  }
  for (const s of [NaN, -1, 0.5, 2 ** 32]) assert.throws(() => start({}, {}, s), /seed/)
  assert.throws(() => progression.run({ ...original, rng: [0, 0, 0, 0] }, [], 0), /random/)
  assert.throws(() => progression.run({ ...original, version: 'future' }, [], 0), /version/)
  assert.throws(() => progression.run(original, [timed(2, buy), timed(1, buy)], 2), /interval/)
  assert.throws(() => progression.run(original, [timed(2, buy)], 1), /interval/)
  assert.throws(() => progression.run(original, [timed(0, { type: 'bad' })], 0), /Unknown/)
  const loop = createSimulation({ version: 'bad', nextEvent: () => 0 })
  assert.throws(() => loop.run(loop.start({}, 1), [], 1), /advance/)
})
