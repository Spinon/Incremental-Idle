import assert from 'node:assert/strict'
import test from 'node:test'
import { initialRandomState, resumeRandom } from '../src/core/simulation.ts'
import { assertSaveEntry, SaveValidationError } from '../src/core/saveValidation.ts'
import { generateQuest } from '../src/formulas/quests.ts'
import { advanceQuests } from '../src/modules/party/quests.ts'
import { assignMember, canAssign, changeMode, restoreFormation, restoreRoster, starterSlots } from '../src/modules/party/roster.ts'

const pos = { x: 4, y: 5 }
const roster = () => ({ slots: starterSlots(), knownNpcs: [{ id: 'n' }, { id: 'p', kind: 'pet' }] })

test('slot moves validate before freeing the old slot; reselecting preserves a patrol', () => {
  const r = roster()
  assignMember(r, 'slot_2', 'n', pos)
  assert.deepEqual(r.knownNpcs[0].explorerPos, pos)
  const next = { x: 7, y: 9 }
  assignMember(r, 'slot_2', 'n', next)
  changeMode(r, 'slot_2', 'explore', next)
  assignMember(r, 'missing', 'n', next)
  assignMember(r, 'slot_2', 'missing', next)
  assignMember(r, 'slot_2', 'p', next)
  assert.deepEqual(r.knownNpcs[0].explorerPos, pos)
  assert.equal(r.slots[1].memberId, 'n')
  assignMember(r, 'slot_1', 'n', next)
  assert.deepEqual(r.slots.map(s => s.memberId), ['n', null, null])
  changeMode(r, 'slot_1', 'explore', next)
  assert.deepEqual(r.knownNpcs[0].explorerPos, next)
  r.slots[1].allowedKinds = ['pet']
  assignMember(r, 'slot_2', 'p', next)
  assert.equal(r.slots[1].memberId, 'p')
})

test('swaps check both kinds before writing, keep slot modes and anchor only new explorers', () => {
  const r = roster()
  const [first, second] = r.slots
  first.memberId = 'n'
  second.memberId = 'p'
  second.allowedKinds = ['npc', 'pet']
  for (const [slot, id] of [[first, 'p'], [second, 'n']]) {
    const before = structuredClone(r)
    assert.equal(canAssign(r, slot.id, id), false)
    assignMember(r, slot.id, id, pos)
    assert.deepEqual(r, before)
  }
  first.allowedKinds = ['npc', 'pet']
  assignMember(r, first.id, 'p', pos)
  assert.deepEqual(r.slots.map(s => [s.memberId, s.mode]), [['p', 'follow'], ['n', 'explore'], [null, 'explore']])
  assert.deepEqual(r.knownNpcs[0].explorerPos, pos)
  changeMode(r, first.id, 'explore', pos)
  assignMember(r, second.id, 'p', { x: 1, y: 1 })
  assert.deepEqual(r.knownNpcs.map(n => n.explorerPos), [pos, pos])
  r.knownNpcs.push({ id: 'new' })
  assignMember(r, second.id, 'new', pos)
  assert.deepEqual(r.slots.map(s => s.memberId), ['n', 'new', null])
  assert.equal(r.knownNpcs.length, 3)
})

test('undo revalidates the whole formation and cannot rewind exploration or recruitment', () => {
  const r = roster()
  const before = starterSlots()
  before[1].memberId = 'n'
  before[2].memberId = 'p'
  Object.assign(r.knownNpcs[0], { explorerPos: pos, explorerWins: 11, lastRewardText: '+10 XP' })
  r.knownNpcs.push({ id: 'recruit' })
  r.slots[0].memberId = 'n'
  r.slots[1].mode = 'follow'
  const latest = structuredClone(r)
  const grid = { '4,5': { ...pos, explored: true, content: { type: 'empty' }, connections: [] } }
  assert.equal(restoreFormation(r, before, grid, pos), false)
  assert.deepEqual(r, latest)
  before[2].memberId = 'n'
  assert.equal(restoreFormation(r, before, grid, pos), false)
  assert.deepEqual(r, latest)
  before[2].memberId = null
  assert.equal(restoreFormation(r, before, grid, pos), true)
  assert.deepEqual(r.slots, before)
  assert.deepEqual(r.knownNpcs, latest.knownNpcs)
})

test('undo after a map change relocates missing, blocked, hidden or unreachable patrols without clearing rewards', () => {
  const formation = starterSlots()
  formation[1].memberId = 'n'
  const home = { x: 0, y: 0 }
  const tile = { explored: true, content: { type: 'empty' }, connections: [] }
  const loading = roster()
  assert.equal(restoreFormation(loading, formation, {}, pos), false)
  assert.deepEqual(loading, roster())
  for (const old of [undefined, { ...tile, content: { type: 'dungeonObstacle' } }, { ...tile, explored: false }, tile]) {
    const r = roster()
    const npc = r.knownNpcs[0]
    Object.assign(npc, { explorerPos: pos, explorerWins: 4, lastRewardText: '+7 XP' })
    const grid = { '0,0': tile, '4,5': old }
    assert.equal(restoreFormation(r, formation, grid, home), true)
    assert.deepEqual(npc, { id: 'n', explorerPos: home, explorerWins: 4, lastRewardText: '+7 XP' })
  }
})

test('legacy members retain valid progress, duplicate and missing assignments are removed', () => {
  const r = roster()
  r.slots.forEach((s, i) => { s.memberId = i === 2 ? 'unknown' : 'n' })
  Object.assign(r.knownNpcs[0], { explorerPos: { x: 0, y: 0 }, explorerWins: 5 })
  restoreRoster(r, pos, p => p.x === 0)
  assert.deepEqual(r.slots.map(s => s.memberId), ['n', null, null])
  assert.equal(r.knownNpcs[0].explorerWins, 5)
  assert.equal(r.knownNpcs[0].explorerLosses, 0)
  assert.deepEqual(r.knownNpcs[0].explorerPos, { x: 0, y: 0 })
  assert.deepEqual(r.knownNpcs[1].explorerPos, pos)
})

const active = (id, objective) => ({ id, status: 'active', objective })
const kill = { ...pos, type: 'kill', monsterType: 'wolf', bountyId: null, inDungeon: false }
const hunt = id => active(id, { type: 'bounty', targetX: 4, targetY: 5, monsterType: 'wolf', defeated: false })

test('bounties require matching ID, location and species; one legacy kill cannot claim two', () => {
  const quests = [hunt('a'), hunt('b')]
  for (const change of [{ bountyId: 'c' }, { monsterType: 'bandit' }, { y: 3 }, { inDungeon: true }]) {
    assert.deepEqual(advanceQuests(quests, { ...kill, ...change }), [])
  }
  assert.deepEqual(advanceQuests(quests, { ...kill, bountyId: 'b' }), ['b'])
  assert.deepEqual(advanceQuests([hunt('a'), hunt('b')], kill), ['a'])
})

test('only collections progress in the dungeon; area includes diagonal boundary; failed quests stay failed', () => {
  const quests = [active('area', { type: 'extermination', radius: 1, centerX: 3, centerY: 4, required: 1, killed: 0 }),
    active('all', { type: 'collection', monsterType: null, collected: 0, required: 2 }),
    active('specific', { type: 'collection', monsterType: 'wolf', collected: 0, required: 1 }),
    { ...hunt('old'), status: 'failed' }]
  assert.deepEqual(advanceQuests(quests, { ...kill, monsterType: 'bandit', inDungeon: true }), [])
  assert.deepEqual(advanceQuests(quests, kill), ['area', 'all', 'specific'])
})

test('quest generation, including loot, replays for all six types and skips reserved hunts', () => {
  const grid = { '5,5': { x: 5, y: 5, level: 1, explored: false, content: { type: 'monster', monsterType: 'wolf' } },
    '6,5': { x: 6, y: 5, level: 1, explored: true, content: { type: 'empty' } } }
  const reserved = new Set(['5,5', '15,5'])
  const draw = seed => generateQuest(25, grid, pos, resumeRandom(initialRandomState(seed)).random, reserved)
  const types = new Set()
  for (let seed = 0; seed < 160; seed++) {
    const q = draw(seed)
    assert.deepEqual(q, draw(seed))
    types.add(q.type)
    if (q.objective.type === 'bounty') assert.ok(!reserved.has(q.objective.targetX + ',' + q.objective.targetY))
  }
  assert.equal(types.size, 6)
})

test('legacy party saves need no cursor; invalid streams and slot kinds are rejected', () => {
  const check = state => assertSaveEntry('incremental-idle-party', JSON.stringify({ version: 2, state }), 2)
  check(roster())
  check({ partyRng: initialRandomState(123) })
  assert.throws(() => check({ partyRng: [0, 0, 0, 0] }), SaveValidationError)
  assert.throws(() => check({ slots: [{ allowedKinds: 'npc' }] }), SaveValidationError)
})
