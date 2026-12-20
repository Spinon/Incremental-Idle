import assert from 'node:assert/strict'
import test from 'node:test'
import {
  equippedWeaponTypes,
  getWeaponCombatProfile,
  getWeaponStatBonuses,
  normalizeEquippedWeapons,
  normalizeWeaponProgress,
  weaponXpForLevel,
} from '../src/formulas/weapons.ts'
import { forgeWeapon, grantWeaponXp } from '../src/modules/loot/weapons.ts'

function equipped(mainHand, offHand, progress) {
  return { weaponProgress: normalizeWeaponProgress(progress), equippedWeapons: { mainHand, offHand } }
}

// Compatibility until a balance decision: no deduplication by weapon type.
// Two-handed weapons fill both slots. Additive effects stack, maxima do not.
for (const [type, stats, effects] of [
  ['staff', { magicDamage: 4 }, { staffCooldownReduction: 0.063, staffSlotOneManaDiscount: 0.0835 }],
  ['axe', { atk: 6, attackSpeed: -0.08 }, { axeBleedChance: 0.156, axeBleedPower: 3 }],
  ['bow', { atk: 3, critChance: 0.053 }, { bowMarkChance: 0.115, bowMarkTurns: 2 }],
]) {
  test(`two-handed ${type}: both slots contribute bonuses, effects and XP`, () => {
    const state = equipped(type, 'shield')
    const loadout = normalizeEquippedWeapons(state.equippedWeapons)
    assert.deepEqual(equippedWeaponTypes(loadout), [type, type])
    assert.partialDeepStrictEqual(getWeaponStatBonuses(state.weaponProgress, loadout), stats)
    assert.partialDeepStrictEqual(getWeaponCombatProfile(state.weaponProgress, loadout), effects)
    const next = grantWeaponXp(state, 10)
    assert.deepEqual(next.equippedWeapons, loadout)
    assert.equal(next.weaponProgress[type].xp, 14) // round(7.5) + round(5.5), not round(13)
    assert.equal(next.weaponProgress.shield.xp, 0)
    assert.equal(next.leveledUp, false)
    assert.deepEqual(state, equipped(type, 'shield'))
  })
}

test('two independent one-handed weapons of the same type share progress but count twice', () => {
  for (const type of ['sword', 'dagger']) {
    const state = equipped(type, type)
    const stats = getWeaponStatBonuses(state.weaponProgress, state.equippedWeapons)
    const profile = getWeaponCombatProfile(state.weaponProgress, state.equippedWeapons)
    assert.equal(stats.atk, type === 'sword' ? 3 : 1)
    assert.equal(type === 'sword' ? profile.swordExtraHitChance : profile.daggerPoisonChance,
      type === 'sword' ? 0.166 : 0.115)
    assert.equal(grantWeaponXp(state, 100).weaponProgress[type].xp, 130)
    assert.equal(grantWeaponXp(state, 0.1).weaponProgress[type].xp, 2)
  }
})

test('different one-handed types get separate shares, without redistributing capped XP', () => {
  const next = grantWeaponXp(equipped('dagger', 'sword'), 100)
  assert.equal(next.weaponProgress.dagger.xp, 75)
  assert.equal(next.weaponProgress.sword.xp, 55)
  const capped = equipped('sword', 'shield', { sword: { level: 10 } })
  const result = grantWeaponXp(capped, 100)
  assert.deepEqual(result.weaponProgress.sword, capped.weaponProgress.sword)
  assert.equal(result.weaponProgress.shield.xp, 55)
  assert.equal(result.leveledUp, false)
})

test('invalid XP cannot create a minimum award or poison existing progress', () => {
  const state = equipped('staff', 'staff', { staff: { xp: 719 } })
  const before = structuredClone(state)
  for (const amount of [0, -1, NaN, Infinity, -Infinity, undefined, '10']) {
    assert.equal(grantWeaponXp(state, amount), null)
  }
  assert.deepEqual(state, before)
})

test('multiple levels carry XP forward, including the second hand after leveling', () => {
  const next = grantWeaponXp(equipped('staff', 'staff'), 4000)
  assert.equal(next.leveledUp, true)
  assert.deepEqual(next.weaponProgress.staff, {
    type: 'staff', level: 3, tier: 1, maxLevel: 10, xp: 5200 - 720 - 3195, xpToNext: 7640,
  })
})

test('hitting the cap with the first hand discards excess and blocks the second hand', () => {
  const state = equipped('axe', 'axe', { axe: { level: 9, xp: weaponXpForLevel(9, 1) - 1 } })
  const next = grantWeaponXp(state, 100)
  assert.equal(next.leveledUp, true)
  assert.equal(next.weaponProgress.axe.level, 10)
  assert.equal(next.weaponProgress.axe.xp, 0)
  assert.equal(next.weaponProgress.axe.xpToNext, weaponXpForLevel(10, 1))
  assert.deepEqual(grantWeaponXp(next, 100), { ...next, leveledUp: false })
})

function forgeState(weaponMaterials, tier = 2, level = 20) {
  return { weaponMaterials, weaponProgress: normalizeWeaponProgress({ sword: { tier, level } }) }
}

test('forging uses the cheapest eligible steel first and a repeated click cannot charge again', () => {
  const state = forgeState({ 1: 5, 2: 1, 4: 4, 12: 8 })
  state.weaponProgress.sword.xp = 15
  const before = structuredClone(state)
  const next = forgeWeapon(state, 'sword')
  assert.deepEqual(state, before)
  assert.deepEqual(next.weaponMaterials, { 1: 5, 2: 0, 4: 3, 12: 8 })
  assert.deepEqual(next.weaponProgress.sword, {
    type: 'sword', tier: 3, level: 20, maxLevel: 30, xp: 0, xpToNext: 1989118,
  })
  assert.deepEqual(next.weaponProgress.dagger, state.weaponProgress.dagger)
  const after = structuredClone(next)
  assert.equal(forgeWeapon(next, 'sword'), null)
  assert.deepEqual(next, after)
})

test('no partial debit for insufficient, ineligible or malformed steel, or below the cap', () => {
  for (const state of [
    forgeState({}), forgeState({ 1: 10, 2: 1, 13: 10 }), forgeState({ 2: 5 }, 2, 19),
    forgeState({ 2: 1, 3: 0.8 }), forgeState({ 2: NaN }), forgeState({ 2: Infinity }),
  ]) {
    const before = structuredClone(state)
    assert.equal(forgeWeapon(state, 'sword'), null)
    assert.deepEqual(state, before)
  }
})

test('exact payment unlocks the last tier, which stops at level 120 even with spare steel', () => {
  const next = forgeWeapon(forgeState({ 11: 11, 12: 12 }, 11, 110), 'sword')
  assert.deepEqual(next.weaponMaterials, { 11: 0, 12: 12 })
  assert.equal(next.weaponProgress.sword.tier, 12)
  assert.equal(next.weaponProgress.sword.maxLevel, 120)
  const capped = grantWeaponXp({ ...next, equippedWeapons: { mainHand: 'sword', offHand: 'sword' } }, 1e12)
  assert.equal(capped.weaponProgress.sword.level, 120)
  assert.equal(capped.weaponProgress.sword.xp, 0)
  assert.equal(forgeWeapon({ ...next, weaponProgress: capped.weaponProgress }, 'sword'), null)
})
