import assert from 'node:assert/strict'
import test from 'node:test'
import { applyHit, calcHits, finishSwing, liveFight, tickStatuses } from '../src/modules/fight/combat.ts'
import { advanceFight, newTimeline } from '../src/modules/fight/timeline.ts'
import { initialRandomState, resumeRandom } from '../src/core/simulation.ts'
import { assertSaveEntry } from '../src/core/saveValidation.ts'
import { buildMonster } from '../src/formulas/monsters.ts'
import { FOREST_MONSTERS } from '../src/data/monsters.ts'
import { SPELL_MAP } from '../src/data/spells.ts'

function fixture() {
  const unit = buildMonster(FOREST_MONSTERS[0], 1, 'normal', 0, () => 0.5)
  const base = { ...unit, hp: 500, maxHp: 500, atk: 12, atkSpeed: 1, dodgeChance: 0, magicDamage: 0 }
  return {
    player: { ...base, name: 'Hero' }, enemy: { ...base }, phase: 'idle', winner: null,
    attacker: 'player', turn: 0, hitsLeft: 1, comboSize: 1, hitLanded: false,
    log: [], enemyStatuses: [], heroStatuses: [], enemyBleedPower: 0, heroShield: 0,
  }
}

const hit = { weaponProfile: {}, random: () => 0.5 }
test('clock preserves the remaining fraction through speed, pause and replacement', () => {
  let clock = newTimeline()
  let state = { ...fixture(), speed: 1, encounterId: 41 }
  const step = (ms, speed = 1) => advanceFight(clock, ms * speed, () => state, current => {
    if (current.phase === 'idle') state = { ...current, phase: 'attacking' }
    else if (!current.hitLanded) state = { ...current, hitLanded: true }
    else state = { ...fixture(), encounterId: 42, speed: 1 }
  })
  step(600)
  assert.equal(clock.remaining, 1000)
  step(500, 2)
  assert.equal(clock.remaining, 800)
  step(200, 2)
  step(7000, 0)
  assert.equal(clock.remaining, 400)
  clock = JSON.parse(JSON.stringify(clock))
  step(200, 2)
  assert.equal(state.hitLanded, true)
  assert.equal(clock.remaining, 1200)
  step(1400)
  assert.equal(state.encounterId, 42)
  step(200)
  assert.equal(clock.remaining, 1400)
  state = { ...state, phase: 'over' }
  assert.equal(step(1799), null)
  assert.equal(step(800), 1)
})

test('a batch reports each contact and stops at settlement without consuming the next encounter', () => {
  const clock = newTimeline()
  let state = { ...fixture(), speed: 4, encounterId: 1 }
  const times = []
  const end = advanceFight(clock, 60000, () => state, (current, elapsed) => {
    times.push(elapsed)
    state = { ...current, phase: current.phase === 'idle' ? 'attacking' : 'over' }
  })
  assert.deepEqual(times, [1600, 2400])
  assert.equal(end, 4200)
})

test('a contact cannot repeat, even on a miss or between hits of a combo', () => {
  const st = fixture()
  st.comboSize = st.hitsLeft = calcHits(2, 1)
  st.enemy.dodgeChance = 1
  applyHit(st, hit)
  applyHit(st, hit)
  assert.equal(st.log.length, 1)
  assert.equal(st.log[0].missed, true)
  assert.equal(finishSwing(st), false)
  assert.equal(st.attacker, 'player')
  st.enemy.dodgeChance = 0
  applyHit(st, hit)
  assert.equal(finishSwing(st), true)
  assert.equal(finishSwing(st), false)
  assert.deepEqual([st.turn, st.attacker, st.log.length], [1, 'enemy', 2])
})

test('gravity is consumed once and freeze reduces the next combo', () => {
  const st = fixture()
  st.enemy.atkSpeed = 3
  st.enemyStatuses = [{ type: 'gravity', turnsLeft: 1 }, { type: 'freeze', turnsLeft: 2 }]
  applyHit(st, hit)
  assert.equal(finishSwing(st), false)
  assert.equal(st.attacker, 'player')
  applyHit(st, hit)
  assert.equal(finishSwing(st), true)
  tickStatuses(st)
  assert.deepEqual(st.enemyStatuses, [{ type: 'freeze', turnsLeft: 1 }])
  assert.equal(st.hitsLeft, 1)
})

test('first lethal effect stops poison, regeneration and subsequent actions', () => {
  for (const winner of ['player', 'enemy']) {
    const st = fixture()
    st.heroStatuses = [{ type: 'poison', power: 500 }, { type: 'regen', power: 100 }]
    if (winner === 'player') st.enemyStatuses = [{ type: 'burn', power: 500 }]
    tickStatuses(st)
    assert.equal(st.winner, winner)
    assert.equal(liveFight(st), false)
    assert.equal(st.player.hp, winner === 'player' ? 500 : 0)
    applyHit(st, hit)
    tickStatuses(st)
    assert.equal(st.log.length, 1)
  }
})

test('boss fury rotates through three spells and survives a checkpoint after impact', () => {
  const st = fixture()
  const ids = [...SPELL_MAP.values()].filter(s => s.effect.type === 'damage').slice(0, 3).map(s => s.id)
  Object.assign(st.enemy, { monsterVariant: 'boss', bossSpellIds: ids, magicDamage: 1, furyMax: 1 })
  const rng = resumeRandom(initialRandomState(123))
  const play = (state, stream) => {
    for (let i = 0; i < 4; i++) {
      applyHit(state, { ...hit, random: stream.random })
      finishSwing(state)
    }
    return [state, stream.snapshot()]
  }
  applyHit(st, { ...hit, random: rng.random })
  const resumed = play(structuredClone(st), resumeRandom(rng.snapshot()))
  assert.deepEqual(play(st, rng), resumed)
  assert.deepEqual(st.log.filter(l => l.spell).reverse().map(l => l.spell.name),
    [...ids, ids[0]].map(id => SPELL_MAP.get(id).name))
})

test('battle save accepts legacy fields and refuses malformed random state or contact flags', () => {
  const check = state => assertSaveEntry('incremental-idle-battle', JSON.stringify({ version: 2, state }), 2)
  check({ phase: 'idle', hitsLeft: 0 })
  check({ phase: 'attacking', hitLanded: true, combatRng: initialRandomState(902) })
  for (const combatRng of [null, [0, 0, 0, 0], [1], [1, 2, 3, 4.1]]) assert.throws(() => check({ combatRng }))
  assert.throws(() => check({ hitLanded: 1 }))
})
