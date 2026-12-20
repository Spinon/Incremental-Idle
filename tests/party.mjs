import assert from 'node:assert/strict'
import test from 'node:test'
import { initialRandomState, resumeRandom } from '../src/core/simulation.ts'
import { assertSaveEntry, SaveValidationError } from '../src/core/saveValidation.ts'
import { generateQuest } from '../src/formulas/quests.ts'
import { advanceQuests } from '../src/modules/party/quests.ts'
import { assignMember, changeMode, restoreRoster, starterSlots } from '../src/modules/party/roster.ts'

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
