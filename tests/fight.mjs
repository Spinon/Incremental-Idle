import assert from 'node:assert/strict'
import test from 'node:test'
import {
  applyHit, BANDAGE_HEAL, BANDAGE_TURNS, calcHits, finishSwing, liveFight, openingSide,
  SCAVENGER_DAMAGE, tickStatuses, VENOM_MAX_STINGS,
} from '../src/modules/fight/combat.ts'
import { advanceFight, newTimeline } from '../src/modules/fight/timeline.ts'
import { initialRandomState, resumeRandom } from '../src/core/simulation.ts'
import { assertSaveEntry } from '../src/core/saveValidation.ts'
import { buildMonster, MONSTER_RARITY_BONUS } from '../src/formulas/monsters.ts'
import { MONSTERS } from '../src/data/monsters.ts'
import { SPELL_MAP } from '../src/data/spells.ts'

function fixture() {
  const unit = buildMonster(MONSTERS[0], 1, 'normal', 0, () => 0.5)
  const base = { ...unit, hp: 500, maxHp: 500, atk: 12, atkSpeed: 1, dodgeChance: 0, magicDamage: 0 }
  return {
    player: { ...base, name: 'Hero' }, enemy: { ...base }, phase: 'idle', winner: null,
    attacker: 'player', turn: 0, hitsLeft: 1, comboSize: 1, hitLanded: false,
    log: [], enemyStatuses: [], heroStatuses: [], enemyBleedPower: 0, heroShield: 0,
  }
}

const hit = { weaponProfile: {}, random: () => 0.5 }
test('a direct swing reports one visual result even with no HP loss or several logs', () => {
  const miss = fixture()
  miss.heroStatuses = [{ type: 'blind', turnsLeft: 1 }]
  assert.equal(applyHit(miss, { ...hit, random: () => 0 }), 'miss')
  assert.equal(miss.hitLanded, true)
  const dodge = fixture()
  dodge.enemy.dodgeChance = 1
  assert.equal(applyHit(dodge, hit), 'miss')
  const shield = { ...fixture(), attacker: 'enemy', heroShield: 500 }
  assert.equal(applyHit(shield, hit), 'contact')
  assert.equal(shield.log[0].dmg, 0)
  const extra = fixture()
  assert.equal(applyHit(extra, { ...hit, weaponProfile: { swordExtraHitChance: 1 } }), 'contact')
  assert.equal(extra.log.length, 2)
  assert.equal(applyHit(extra, hit), undefined)
  assert.equal(extra.log.length, 2)
})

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

function foe(id) {
  const st = fixture()
  const { trait, element, monsterType } = buildMonster(MONSTERS.find(m => m.id === id), 1, 'normal', 0, () => 0.5)
  Object.assign(st.enemy, { trait, element, monsterType, statusChance: 0, critChance: 0 })
  st.attacker = 'enemy'
  st.turn = 1
  return st
}
const taken = (st, options = hit) => {
  const before = st.player.hp
  Object.assign(st, { hitLanded: false, hitsLeft: 1 })
  applyHit(st, options)
  return before - st.player.hp
}

test('only the sand serpent opens the fight, and only that turn is a sure critical', () => {
  for (const { id } of MONSTERS) assert.equal(openingSide(foe(id).enemy), id === 'sand_serpent' ? 'enemy' : 'player', id)
  const opening = foe('sand_serpent')
  opening.turn = 0
  opening.hitsLeft = opening.comboSize = 2
  const later = foe('sand_serpent')
  const plain = taken(later)
  assert.ok(taken(opening) > plain && taken(opening) > plain)
  assert.ok(opening.log.every(l => l.isCrit) && !later.log[0].isCrit)
  // Losing the ability to crit also stops the ambush.
  const blinded = foe('sand_serpent')
  blinded.turn = 0
  blinded.enemyStatuses = [{ type: 'blind', element: 'lux', turnsLeft: 2, power: 1 }]
  taken(blinded)
  assert.ok(!blinded.log[0].isCrit)
})

test('scorpion stings add up to a cap while a plain poison keeps the strongest', () => {
  const sting = st => {
    Object.assign(st.enemy, { element: 'toxicum', statusChance: 1 })
    st.player.hp = st.player.maxHp
    Object.assign(st, { hitLanded: false, hitsLeft: 1 })
    applyHit(st, { ...hit, random: () => 0.4 })
    return st.heroStatuses.find(s => s.type === 'poison').power
  }
  const scorpion = foe('scorpion'), plain = foe('scorpion')
  delete plain.enemy.trait
  const first = sting(scorpion)
  assert.equal(sting(plain), first)
  assert.equal(sting(plain), first)
  const powers = Array.from({ length: VENOM_MAX_STINGS + 1 }, () => sting(scorpion))
  assert.equal(powers[0], first * 2)
  assert.equal(powers.at(-1), first * VENOM_MAX_STINGS)
  // Poison that already grew past the cap is not reduced by a new sting.
  scorpion.heroStatuses[0].power = 9999
  assert.equal(sting(scorpion), 9999)
})

test('mummy bandages heal early turns, never above the maximum, and fire stops them', () => {
  const heal = (turn, hp, enemyStatuses = []) => {
    const st = foe('mummy')
    Object.assign(st, { turn, enemyStatuses })
    st.enemy.hp = hp
    tickStatuses(st)
    return st.enemy.hp - hp
  }
  assert.equal(heal(1, 100), 500 * BANDAGE_HEAL)
  assert.equal(heal(BANDAGE_TURNS, 100), 500 * BANDAGE_HEAL)
  assert.equal(heal(BANDAGE_TURNS + 1, 100), 0)
  assert.equal(heal(1, 495), 5)
  assert.equal(heal(1, 500), 0)
  assert.ok(heal(1, 100, [{ type: 'burn', element: 'ignis', turnsLeft: 2, power: 3 }]) < 0)
})

test('vulture damage follows missing health and the djinn gains Fury faster on a burning hero', () => {
  const at = hp => {
    const st = foe('vulture')
    Object.assign(st.enemy, { atk: 100 })
    Object.assign(st.player, { hp, def: 0, maxHp: 1000 })
    return taken(st)
  }
  const [full, half, low] = [1000, 500, 250].map(at)
  assert.ok(full < half && half < low)
  assert.ok(Math.abs(half / full - (1 + SCAVENGER_DAMAGE / 2)) < 0.05)
  const fury = heroStatuses => {
    const st = foe('fire_djinn')
    Object.assign(st.enemy, { magicDamage: 5, fury: 0, furyMax: 6 })
    st.heroStatuses = heroStatuses
    taken(st)
    return st.enemy.fury
  }
  assert.equal(fury([]), 1)
  assert.equal(fury([{ type: 'burn', element: 'ignis', turnsLeft: 2, power: 1 }]), 2)
})

test('battle save accepts legacy fields and refuses malformed random state or contact flags', () => {
  const check = state => assertSaveEntry('incremental-idle-battle', JSON.stringify({ version: 2, state }), 2)
  check({ phase: 'idle', hitsLeft: 0 })
  check({ phase: 'attacking', hitLanded: true, combatRng: initialRandomState(902) })
  for (const combatRng of [null, [0, 0, 0, 0], [1], [1, 2, 3, 4.1]]) assert.throws(() => check({ combatRng }))
  assert.throws(() => check({ hitLanded: 1 }))
})

test('a failed boss spell spends Fury and one draw, retains the hit and cannot reroll', () => {
  const play = (roll, power = 19.6) => {
    const st = fixture()
    st.attacker = 'enemy'
    Object.assign(st.enemy, { monsterVariant: 'boss', furyMax: 4, fury: 3,
      bossSpellIds: ['ignis_sagitta', 'glacies_sagitta'], magicDamage: power,
      critChance: 0, statusChance: 0, element: 'umbra' })
    Object.assign(st.player, { resSombria: .22, weakTo: [] })
    let draws = 0
    const action = { ...hit, random: () => ++draws <= 2 ? .5 : roll }
    assert.equal(applyHit(st, action), 'contact')
    const done = structuredClone(st)
    assert.equal(applyHit(st, action), undefined)
    assert.deepEqual(st, done)
    assert.equal(draws, power ? 3 : 2)
    return st
  }
  const baseline = play(.14999, 0)
  const failed = play(.14999)
  assert.ok(baseline.player.hp < 500)
  assert.equal(failed.player.hp, baseline.player.hp)
  assert.equal(failed.log[0].spell.effectType, 'fizzle')
  assert.equal(failed.log[0].dmg, 0)
  assert.deepEqual(failed.log.slice(1), baseline.log)
  assert.deepEqual(failed.heroStatuses, [])
  const cast = play(.15)
  const { base, scaling } = SPELL_MAP.get('ignis_sagitta').effect
  assert.equal(cast.log[0].dmg, Math.round(Math.round(base + scaling * 19.6) * .78))
  for (const state of [failed, cast]) {
    assert.equal(state.enemy.fury, 0)
    assert.equal(state.enemy.bossSpellIndex, 1)
  }
})

test('boss power comes from actual INT with no attack floor or attribute redistribution', () => {
  for (const template of MONSTERS) {
    const create = (entry, boss) => buildMonster(entry, 14, 'rare', 200, resumeRandom(initialRandomState(13)).random, boss)
    const ordinary = create(template, false)
    const boss = create(template, true)
    const intelligence = ordinary.resSombria / .008
    assert.ok(Math.abs(boss.magicDamage - (3 + intelligence * 1.6)) < 1e-8)
    assert.deepEqual({ ...boss, magicDamage: ordinary.magicDamage }, ordinary)
  }
})

test('Guardian grows from the rare template before allocation and keeps the standard caps', () => {
  const t = MONSTERS.find(m => m.id === 'white_guardian')
  const rare = MONSTER_RARITY_BONUS.rare
  assert.deepEqual(t.biomes, [])
  assert.deepEqual([t.basePoints, rare, t.pointsPerLevel], [2, 12, 3.6])
  for (const level of [4, 11, 17, 24, 26, 32, 35, 36, 43, 100]) {
    const budget = t.basePoints + rare + t.pointsPerLevel * level
    assert.equal(Math.round(budget * 2), Math.round((14 + 3.6 * level) * 2))
    for (const seed of [1, 7, 73, 256, 431]) {
      const build = template => buildMonster(template, level, 'rare', 200, resumeRandom(initialRandomState(seed)).random, true)
      // Same budget and stream on an ordinary dungeon boss with identical preferences.
      const boss = build(t)
      const other = build({ ...t, id: 'wolf', basePoints: budget - rare, pointsPerLevel: 0 })
      assert.deepEqual({ ...other, monsterType: t.id }, boss)
      assert.ok(boss.damageReduction <= .35)
      for (const k of ['resIgnea', 'resGlacial', 'resSombria', 'resVital']) assert.ok(boss[k] <= .5)
    }
  }
  const example = buildMonster(t, 36, 'rare', 200, resumeRandom(initialRandomState(256)).random, true)
  assert.deepEqual([example.maxHp, example.atk, example.atkSpeed, Number(example.magicDamage.toFixed(1)),
    example.def, example.damageReduction, example.resIgnea], [809, 177, 5.78, 76.6, 39, .35, .5])
})
