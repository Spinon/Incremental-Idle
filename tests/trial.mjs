import assert from 'node:assert/strict'
import test from 'node:test'
import { MONSTER_MAP } from '../src/data/monsters.ts'
import { buildMonster } from '../src/formulas/monsters.ts'
import { assertSaveEntry } from '../src/core/saveValidation.ts'
import { TRIALS, breakTarget, startTrial, tickTrial } from '../src/modules/fight/trial.ts'

const rules = TRIALS.white_guardian
function fight(health, type = 'white_guardian') {
  const enemy = buildMonster(MONSTER_MAP.get(type), 10)
  Object.assign(enemy, { maxHp: 1000, hp: health * 1000 })
  const player = { ...buildMonster(MONSTER_MAP.get('goblin'), 10), name: 'Hero', maxHp: 200, hp: 200 }
  return { player, enemy, phase: 'idle', attacker: 'player', winner: null, log: [], turn: 3, hitsLeft: 1, comboSize: 1,
    enemyStatuses: [], heroStatuses: [], enemyBleedPower: 0, heroShield: 0, hitLanded: false, trial: null, trialsDone: 0 }
}
/** Runs the clock to the end and returns the health lost. */
function finish(st) {
  let ticks = 0
  while (!tickTrial(st, 50)) assert.ok(++ticks < 1000)
  return 200 - st.player.hp
}
function open(st, hits = 0) {
  startTrial(st)
  st.trial.running = true
  for (let i = 0; i < hits; i++) breakTarget(st, i)
  return st
}

test('only a guardian calls a trial, once per health threshold', () => {
  for (const [health, type] of [[0.61, 'white_guardian'], [0.1, 'demon']]) {
    const st = fight(health, type)
    startTrial(st)
    assert.equal(st.trial, null)
  }
  const st = open(fight(0.6), 3)
  finish(st)
  startTrial(st)
  assert.deepEqual([st.trial, st.trialsDone], [null, 1])
  st.enemy.hp = 300
  finish(open(st, 3))
  assert.equal(st.trialsDone, 2)
  st.enemy.hp = 1
  startTrial(st)
  assert.equal(st.trial, null)
  // One heavy hit through both thresholds is a single trial.
  const burst = open(fight(0.2), 3)
  finish(burst)
  startTrial(burst)
  assert.deepEqual([burst.trial, burst.trialsDone], [null, 2])
})

test('each target left takes its share of health, and only a weak hero dies', () => {
  for (let hits = 0; hits <= rules.targets; hits++) {
    assert.equal(finish(open(fight(0.5), hits)), Math.round(200 * rules.damage * (rules.targets - hits)))
  }
  const weak = fight(0.5)
  weak.player.hp = 100
  finish(open(weak))
  assert.deepEqual([weak.player.hp, weak.winner, weak.phase], [0, 'enemy', 'over'])
})

test('a stopped trial keeps its time and ignores input', () => {
  const st = fight(0.5)
  startTrial(st)
  assert.equal(tickTrial(st, 10000), false)
  breakTarget(st, 0)
  assert.deepEqual(st.trial, { broken: [false, false, false], remaining: rules.ms, running: false, ended: false })
  st.trial.running = true
  breakTarget(st, 0)
  breakTarget(st, 0)
  breakTarget(st, 9)
  assert.deepEqual(st.trial.broken, [true, false, false])
  // Too late: the result is already on screen.
  tickTrial(st, rules.ms)
  breakTarget(st, 1)
  assert.deepEqual([st.trial.ended, st.trial.broken], [true, [true, false, false]])
})

test('saves accept a pending trial and refuse a broken one', () => {
  const save = trial => JSON.stringify({ version: 2, state: { trial, trialsDone: 0 } })
  const valid = { broken: [true, false, false], remaining: 2000, running: true, ended: false }
  for (const trial of [null, valid]) assertSaveEntry('incremental-idle-battle', save(trial), 2)
  for (const trial of [{}, { ...valid, broken: [] }, { ...valid, broken: [1] }, { ...valid, remaining: null }]) {
    assert.throws(() => assertSaveEntry('incremental-idle-battle', save(trial), 2))
  }
})
