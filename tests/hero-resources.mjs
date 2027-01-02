import assert from 'node:assert/strict'
import test from 'node:test'
import { shouldAdvance } from '../src/core/offlineTime.ts'
import {
  advanceResources, clampResources, gainHeroXp, inspectLevel, xpForLevel,
} from '../src/modules/hero/resources.ts'

const hero = Object.freeze({ level: 1, xp: 10, xpToNext: 102, freePoints: 7 })
const resources = Object.freeze({ stamina: 40, mana: 20 })
const stats = Object.freeze({
  maxStamina: 100, maxMana: 150, staminaRegen: 4, staminaEfficiency: 2, manaRegen: 0.5,
})

test('the native cost stays unchanged through level 20 and preserves the late curve on the base', () => {
  assert.deepEqual([1, 2, 10, 20, 21, 30, 40, 50, 51, 60, 61, 85, 100].map(xpForLevel),
    [102, 276, 6326, 30767, 34482, 91581, 253145, 590996, 651363, 1439376, 1546362, 6523866, 13562232])
  assert.deepEqual(inspectLevel(50), { level: 50, xpToNext: 590996, pointsPerLevel: 3, lateMultiplier: 1 })
  assert.deepEqual(inspectLevel(51), { level: 51, xpToNext: 651363, pointsPerLevel: 3, lateMultiplier: 1.05 })
  assert.equal(inspectLevel(61).lateMultiplier, 1.05 ** 10 * 1.03)
})

test('XP rounds once after the bonus, including a gain exactly reaching the threshold', () => {
  assert.deepEqual(gainHeroXp(hero, 61, 1.5), { level: 2, xp: 0, xpToNext: 276, freePoints: 10, actual: 92 })
  assert.deepEqual(gainHeroXp(hero, 10, 0), { ...hero, actual: 0 })
  assert.deepEqual(gainHeroXp(hero, 3, 1.1), { ...hero, xp: 13, actual: 3 })
})

test('one reward can cross multiple levels and keeps the remainder and all points', () => {
  assert.deepEqual(gainHeroXp(hero, 500, 2), { level: 4, xp: 85, xpToNext: 932, freePoints: 16, actual: 1000 })
})

test('only the first threshold comes from the saved state', () => {
  const saved = { ...hero, level: 50, xpToNext: 20 }
  assert.deepEqual(gainHeroXp(saved, 651374, 1), {
    level: 52, xp: 1, xpToNext: 716375, freePoints: 13, actual: 651374,
  })
})

test('a legacy level 85 save below the new cost keeps its original threshold until level 86', () => {
  const saved = { level: 85, xp: 5221370, xpToNext: 5221372, freePoints: 4 }
  const pending = gainHeroXp(saved, 1, 1)
  assert.deepEqual(pending, { ...saved, xp: 5221371, actual: 1 })
  assert.deepEqual(gainHeroXp(pending, 8, 1), {
    level: 86, xp: 7, xpToNext: 6869433, freePoints: 7, actual: 8,
  })
})

test('invalid thresholds are repaired and invalid or overflowing rewards grant no XP', () => {
  for (const bad of [0, -1, NaN, Infinity, -Infinity]) {
    assert.deepEqual(gainHeroXp({ ...hero, xpToNext: bad }, 1, 1), { ...hero, xp: 11, actual: 1 })
    assert.deepEqual(gainHeroXp(hero, bad, 1), { ...hero, actual: 0 })
    assert.deepEqual(gainHeroXp(hero, 1, bad), { ...hero, actual: 0 })
  }
  assert.deepEqual(gainHeroXp(hero, Number.MAX_VALUE, 2), { ...hero, actual: 0 })
  assert.deepEqual(gainHeroXp({ ...hero, level: NaN, xp: Infinity, freePoints: -1 }, 5, 1),
    { level: 1, xp: 5, xpToNext: 102, freePoints: 0, actual: 5 })
})

test('extreme finite XP terminates with finite costs and cannot increment an unsafe level', () => {
  const result = gainHeroXp(hero, Number.MAX_VALUE, 1)
  assert.ok(Object.values(result).every(Number.isFinite))
  assert.ok(result.xp >= 0 && result.xp < result.xpToNext)
  const limit = { ...hero, level: Number.MAX_SAFE_INTEGER, xpToNext: 1 }
  assert.deepEqual(gainHeroXp(limit, 1, 1), { ...limit, xp: 11, actual: 1 })
  assert.equal(xpForLevel(limit.level), Number.MAX_VALUE)
})

test('live pause skips ticks; offline pause regenerates stamina but not mana', () => {
  assert.equal(shouldAdvance(0, false), false)
  assert.equal(shouldAdvance(0, true), true)
  assert.deepEqual(advanceResources(resources, 1500, 0, stats), { stamina: 46, mana: 20 })
  assert.deepEqual(advanceResources(resources, 86400000, 0, stats), { stamina: 100, mana: 20 })
})

test('resource thresholds agree for grouped and repeated ticks without rounding real deficits', () => {
  const initial = { stamina: 26, mana: 11.3 }
  let live = initial
  for (let i = 0; i < 17; i++) live = advanceResources(live, 200, 1, stats)
  assert.equal(live.mana, 13)
  assert.equal(advanceResources(initial, 3400, 1, stats).mana, live.mana)
  assert.ok(advanceResources({ ...initial, mana: 11.29999 }, 3400, 1, stats).mana < 13)
  const fast = { ...stats, staminaEfficiency: 1 }
  live = initial
  for (let i = 0; i < 5; i++) live = advanceResources(live, 200, 3, fast)
  assert.equal(live.stamina, 0)
  assert.equal(advanceResources(initial, 1000, 3, fast).stamina, live.stamina)
})

test('stamina uses real seconds and efficient drain; mana scales with speed', () => {
  assert.deepEqual(advanceResources(resources, 500, 1, stats), { stamina: 42, mana: 20.25 })
  assert.deepEqual(advanceResources(resources, 500, 2, stats), { stamina: 39.5, mana: 20.5 })
  assert.deepEqual(advanceResources(resources, 125, 7, stats), { stamina: 7.6875, mana: 20.4375 })
})

test('caps apply after a tick and also independently when maxima change', () => {
  assert.deepEqual(advanceResources(resources, 3600000, 1, stats), { stamina: 100, mana: 150 })
  assert.deepEqual(advanceResources(resources, 3600000, 7, stats), { stamina: 0, mana: 150 })
  const highRates = { ...stats, staminaRegen: Number.MAX_VALUE, manaRegen: Number.MAX_VALUE }
  assert.deepEqual(advanceResources(resources, 2000, 2, highRates), { stamina: 100, mana: 150 })
  assert.deepEqual(clampResources(resources, { maxStamina: 12, maxMana: 15 }), { stamina: 12, mana: 15 })
  assert.deepEqual(clampResources({ stamina: -10, mana: -1 }, stats), { stamina: 0, mana: 0 })
})

test('bad time and speed do not advance resources and invalid stats cannot poison the result', () => {
  for (const bad of [-1, NaN, Infinity]) {
    assert.deepEqual(advanceResources(resources, bad, 1, stats), resources)
    assert.deepEqual(advanceResources(resources, 1000, bad, stats), resources)
  }
  assert.deepEqual(advanceResources(resources, 0, 7, stats), resources)
  assert.deepEqual(advanceResources(resources, 1000, 2, { ...stats, staminaEfficiency: 0, manaRegen: NaN }),
    { stamina: 34, mana: 20 })
})

test('stored XP buys the rest of the old level once, then new costs apply even across multiple levels', () => {
  const saved = { level: 60, xp: 671375, xpToNext: 671376, freePoints: 7 }
  assert.deepEqual(gainHeroXp(saved, 0, 1), { ...saved, actual: 0 })
  const next = gainHeroXp(saved, 1, 1)
  assert.deepEqual(next, { level: 61, xp: 0, xpToNext: 1546362, freePoints: 10, actual: 1 })
  const big = gainHeroXp(saved, 1546370, 1)
  assert.deepEqual(big, { level: 62, xp: 7, xpToNext: xpForLevel(62), freePoints: 13, actual: 1546370 })
  for (let i = 1; i <= 300; i++) assert.ok(xpForLevel(i+1) > xpForLevel(i))
})
