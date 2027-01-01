import assert from 'node:assert/strict'
import test from 'node:test'
import { assertSaveEntry, assertSaveSnapshot, SaveValidationError } from '../src/core/saveValidation.ts'

// Keep wire fixtures independent of Zustand, storage initialization and the current serializer.
const key = store => 'incremental-idle-' + store
const allowed = ['hero', 'inventory', 'map', 'battle', 'spells', 'quests', 'party', 'settings', 'notifs'].map(key)
const entry = (state, version = 2) => JSON.stringify({ state, version })
const hero = key('hero')
const spells = key('spells')
const minimal = () => ({ schemaVersion: 1, entries: { [hero]: entry({ gold: 42 }, 0) } })

function rejectsSave(validate, reason = 'invalid') {
  assert.throws(validate, error => {
    assert.ok(error instanceof Error)
    assert.ok(error instanceof SaveValidationError)
    assert.equal(error.reason, reason)
    return true
  })
}

test('partial saves accept missing Zustand version and versions 0 through 2', () => {
  assertSaveEntry(hero, '{"state":{"level":77}}', 2)
  for (const version of [0, 1, 2]) assertSaveEntry(hero, entry({ gold: 0 }, version), 2)
  assertSaveSnapshot(minimal(), allowed, 2)
})

test('map accepts the original boolean autoExplore and pre-array pendingMonsterXp', () => {
  const xp = { xp: 15, monsterLevel: 3 }
  assertSaveEntry(key('map'), entry({ autoExplore: false, pendingMonsterXp: null }, 0), 2)
  assertSaveEntry(key('map'), entry({ autoExplore: 'move', pendingMonsterXp: xp }, 1), 2)
  assertSaveEntry(key('map'), entry({ destination: null, pendingMonsterXp: [xp] }), 2)
})

test('legacy battle data and a dungeon grid without the world origin are valid', () => {
  const playerPos = { x: 3, y: 5 }
  const grid = { '3,5': { ...playerPos, connections: ['N'], content: { type: 'empty' } } }
  assertSaveEntry(key('map'), entry({
    grid, playerPos, scene: 'map',
    dungeonRun: { active: true, origin: { x: -1, y: 0 }, snapshot: { grid: {}, destination: null } },
  }), 2)
  assertSaveEntry(key('battle'), entry({
    _savedEnemyHpRatio: 0.5, _savedPlayerHp: 30, _savedHeroStatuses: [], _savedEnemyStatuses: [],
  }, 0), 2)
})

test('an unchanged capture can lack a timestamp and a fresh slot can lack entries', () => {
  assertSaveSnapshot({ schemaVersion: 2, capturedAt: '', entries: {} }, allowed, 2)
})

test('1.0.36 partial snapshot with auxiliary fields is accepted unchanged', () => {
  // Same synthetic remote payload as legacy-restore.mjs, with a fixed clock.
  const snapshot = {
    schemaVersion: 2,
    appVersion: '1.0.36',
    localSaveId: 'remote-device',
    capturedAt: '2020-01-01T00:00:00.000Z',
    lastActiveAt: 1577836800000,
    entries: {
      [hero]: entry({ level: 12, gold: 1036, xp: 36 }),
      [spells]: entry({ earnedWordIds: ['ignis', 'sagitta'] }),
      [key('battle')]: entry({ speed: 0 }),
    },
  }
  const before = structuredClone(snapshot)
  assertSaveSnapshot(snapshot, allowed, 2)
  assert.deepEqual(snapshot, before)
})

test('nullable slots, empty collections and disabled notifications are valid', () => {
  assertSaveSnapshot({
    schemaVersion: 2,
    entries: {
      [key('inventory')]: entry({ inventory: [], chests: [], quickslots: [null] }),
      [spells]: entry({ spellSlots: [null], activeDebuff: null }),
      [key('quests')]: entry({ quests: [] }),
      [key('party')]: entry({ knownNpcs: [], slots: [] }),
      [key('settings')]: entry({ lang: 'pt', theme: 'dark' }),
      [key('notifs')]: entry({ enabled: false }),
    },
  }, allowed, 2)
})

for (const raw of ['{', 'null', '[]', '42', '{}', entry(null), entry([]), entry('bad'), entry(false)]) {
  test('rejects malformed Zustand envelope: ' + raw, () => {
    rejectsSave(() => assertSaveEntry(hero, raw, 2))
  })
}

for (const version of [null, '2', -1, 1.5]) {
  test('invalid version is not a future save: ' + JSON.stringify(version), () => {
    rejectsSave(() => assertSaveEntry(hero, entry({ gold: 42 }, version), 2))
    rejectsSave(() => assertSaveSnapshot({ ...minimal(), schemaVersion: version }, allowed, 2))
  })
}

test('the supplied maximum applies independently to snapshot and embedded versions', () => {
  const current = entry({ gold: 42 })
  rejectsSave(() => assertSaveEntry(hero, current, 1), 'future')
  rejectsSave(() => assertSaveSnapshot({ ...minimal(), schemaVersion: 3 }, allowed, 2), 'future')
  rejectsSave(() => assertSaveSnapshot({ schemaVersion: 1, entries: { [hero]: current } }, allowed, 1), 'future')
})

for (const [store, state] of [
  ['hero', { level: '77' }], ['hero', { gold: null }], ['hero', { attributes: [] }],
  ['hero', { attributes: { forca: '10' } }],
  ['inventory', { inventory: {} }], ['inventory', { chests: false }],
  ['inventory', { equipment: { head: { stats: [] } } }],
  ['map', { grid: [] }], ['map', { playerPos: '0,0' }],
  ['map', { playerPos: { x: 0, y: null } }], ['map', { grid: { '0,0': false } }],
  ['map', { dungeonRun: { snapshot: { grid: [] } } }],
  ['battle', { speed: '0' }], ['battle', { log: {} }],
  ['battle', { player: { hp: false } }], ['spells', { spellSlots: [2] }],
  ['spells', { earnedWordIds: 'ignis' }], ['quests', { quests: {} }],
  ['party', { slots: 3 }], ['settings', { lang: [] }], ['notifs', { enabled: 'false' }],
]) {
  test('rejects invalid field type: ' + store + '.' + Object.keys(state)[0], () => {
    rejectsSave(() => assertSaveEntry(key(store), entry(state), 2))
  })
}

for (const [store, action] of [
  ['hero', 'earnGold'], ['inventory', 'addItem'], ['map', 'moveOneStep'],
  ['battle', 'reset'], ['spells', 'castSpell'], ['quests', 'clearAll'],
  ['party', 'assignToSlot'], ['settings', 'setLang'], ['notifs', 'push'],
]) {
  test('cannot overwrite ' + store + '.' + action, () => {
    rejectsSave(() => assertSaveEntry(key(store), entry({ [action]: null }), 2))
  })
}

for (const property of ['__proto__', 'constructor', 'prototype']) {
  test('rejects own ' + property + ' keys at root and inside merged objects', () => {
    // A computed key keeps __proto__ in the JSON instead of setting the fixture prototype.
    const unsafe = { [property]: { injected: true } }
    rejectsSave(() => assertSaveEntry(hero, entry({ gold: 42, ...unsafe }), 2))
    rejectsSave(() => assertSaveEntry(hero, entry({ attributes: unsafe }), 2))
    rejectsSave(() => assertSaveEntry(key('battle'), entry({ log: [{ metadata: unsafe }] }), 2))
    rejectsSave(() => assertSaveSnapshot({ ...minimal(), ...unsafe }, allowed, 2))
  })
}

test('non-finite JSON numbers and excessive nesting use typed failures', () => {
  rejectsSave(() => assertSaveEntry(hero, '{"state":{"xp":1e999}}', 2))
  const nested = '['.repeat(10000) + '0' + ']'.repeat(10000)
  rejectsSave(() => assertSaveEntry(key('battle'), '{"state":{"log":[{"data":' + nested + '}]}}', 2))
})

test('non-store keys are invalid even when included in the caller allowlist', () => {
  for (const other of ['ii-mid-fight', key('cloud-local-id'), 'toString', '__proto__']) {
    rejectsSave(() => assertSaveEntry(other, entry({}), 2))
    rejectsSave(() => assertSaveSnapshot({ schemaVersion: 2, entries: { [other]: entry({}) } }, [other], 2))
  }
})

test('a snapshot cannot hide entries behind inheritance, accessors or non-enumerable keys', () => {
  const hidden = Object.defineProperty({}, hero, { value: '{' })
  const accessor = Object.defineProperty({}, hero, { enumerable: true, get: () => assert.fail() })
  for (const entries of [Object.create(minimal().entries), hidden, accessor]) {
    rejectsSave(() => assertSaveSnapshot({ schemaVersion: 2, entries }, allowed, 2))
  }
})

test('snapshot requires a schema version and an entries object', () => {
  for (const value of [null, [], { entries: minimal().entries }, { schemaVersion: 2 },
    { schemaVersion: 2, entries: null }, { schemaVersion: 2, entries: [] }]) {
    rejectsSave(() => assertSaveSnapshot(value, allowed, 2))
  }
})

test('the supplied allowlist excludes even a known store when omitted', () => {
  rejectsSave(() => assertSaveSnapshot(minimal(), [spells], 2))
})

for (const [field, value] of [
  ['appVersion', 2], ['localSaveId', {}], ['capturedAt', 1577836800000],
  ['capturedAt', 'not-a-date'], ['localSaveId', ' '], ['lastActiveAt', -1],
  ['lastActiveAt', '1577836800000'], ['lastActiveAt', Infinity],
]) {
  test('rejects malformed optional metadata: ' + field + ' = ' + String(value), () => {
    rejectsSave(() => assertSaveSnapshot({ ...minimal(), [field]: value }, allowed, 2))
  })
}

for (const [label, raw, reason] of [
  ['unserialized object', { state: { speed: 0 } }],
  ['null', null],
  ['broken JSON', '{'],
  ['invalid state', entry({ speed: [] })],
  ['action overwrite', entry({ reset: false })],
  ['future version', entry({ speed: 0 }, 3), 'future'],
]) {
  test('a later entry invalidates the whole snapshot without mutation: ' + label, () => {
    const snapshot = minimal()
    snapshot.entries[key('battle')] = raw
    const before = structuredClone(snapshot)
    rejectsSave(() => assertSaveSnapshot(snapshot, allowed, 2), reason)
    assert.deepEqual(snapshot, before)
  })
}

test('v3 upgrades inventory only and refuses inconsistent or future snapshots', () => {
  const save = (schemaVersion, inventory, heroVersion = 2) => ({
    schemaVersion, entries: { [key('inventory')]: entry({ consumables: [] }, inventory), [hero]: entry({}, heroVersion) },
  })
  for (const version of [0, 1, 2, 3]) assertSaveSnapshot(save(version, version), allowed, 3)
  for (const bad of [save(2, 3), save(3, 2), save(3, 4), save(4, 3), save(3, 3, 3)]) {
    assert.throws(() => assertSaveSnapshot(bad, allowed, 3), SaveValidationError)
  }
  assert.throws(() => assertSaveSnapshot(save(3, 3), allowed, 2), SaveValidationError)
})
