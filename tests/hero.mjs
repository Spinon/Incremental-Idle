import assert from 'node:assert/strict'
import test from 'node:test'
import { allocatePoints, attributeRefundCost, INITIAL_ATTRS, refundAttribute } from '../src/modules/hero/attributes.ts'
import { battleStats, followerBonus, inspectHero, marketPrice, resolveHero, spellCosts } from '../src/modules/hero/stats.ts'
import { normalizeWeaponProgress } from '../src/formulas/weapons.ts'
import { getDerivedStats } from '../src/formulas/derived.ts'
import { assertSaveSnapshot } from '../src/core/saveValidation.ts'

const hero = {
  attributes: { ...INITIAL_ATTRS, forca: 3 }, level: 10, freePoints: 0,
  paidRefunds: 0, attributeRefundCredits: 0, gold: 2000,
}

test('GAME-02: consecutive and interleaved refunds have identical prices and outcomes', () => {
  const run = interleaved => {
    let state = structuredClone(hero)
    const prices = []
    const spend = () => { state = { ...state, ...allocatePoints(state, 'destreza') } }
    for (let i = 0; i < 3; i++) {
      const refund = refundAttribute(state, 'forca')
      prices.push(state.gold - refund.gold)
      state = { ...state, ...refund }
      if (interleaved) spend()
    }
    if (!interleaved) for (let i = 0; i < 3; i++) spend()
    return { state, prices }
  }
  const batch = run(false)
  assert.deepEqual(batch.prices, [290, 363, 458])
  assert.equal(batch.state.gold, 889)
  assert.equal(batch.state.paidRefunds, 3)
  assert.deepEqual(run(true), batch)
})

test('credits precede gold, failures do not charge or raise future costs', () => {
  const before = { ...hero, attributeRefundCredits: 1, paidRefunds: 1, gold: 362 }
  const next = { ...before, ...refundAttribute(before, 'forca') }
  assert.equal(next.gold, 362)
  assert.equal(next.paidRefunds, 1)
  assert.equal(next.attributeRefundCredits, 0)
  assert.equal(refundAttribute(next, 'forca'), null)
  assert.equal(refundAttribute(before, 'destreza'), null)
  assert.equal(attributeRefundCost(next.paidRefunds, next.level), 363)
  assert.equal(before.attributes.forca, 3)
})

test('automatic allocations conserve all points and never undo prior investments', () => {
  for (const plan of ['optimize', 'mage', 'combat', 'explorer']) {
    for (const freePoints of [1, 2, 7, 97]) {
      const next = allocatePoints({ ...hero, freePoints }, plan)
      assert.equal(next.freePoints, 0)
      assert.equal(Object.values(next.attributes).reduce((a, b) => a + b), freePoints + 3)
      assert.ok(next.attributes.forca >= 3)
    }
  }
  assert.equal(allocatePoints(hero, 'forca'), null)
})

test('old saves omit the paid counter; negative, noninteger and nonnumeric values are rejected', () => {
  const key = 'incremental-idle-hero'
  const check = paidRefunds => assertSaveSnapshot({ schemaVersion: 2, entries: {
    [key]: JSON.stringify({ version: 2, state: { paidRefunds } }),
  } }, [key], 2)
  for (const count of [undefined, 0, 3]) check(count)
  for (const count of [-1, 0.5, '1', null, 2 ** 53]) assert.throws(() => check(count), /Invalid/)
})

test('only followers contribute and their attributes scale with hero level', () => {
  const members = [{ id: 'a', class: 'arcanist', race: 'human', levelOffset: -1 }]
  const slots = [{ mode: 'follow', memberId: 'a' }]
  const bonus = followerBonus(10, slots, members)
  assert.ok(followerBonus(20, slots, members).inteligencia > bonus.inteligencia)
  assert.deepEqual(followerBonus(10, [{ ...slots[0], mode: 'explore' }], members), INITIAL_ATTRS)
})

test('equipment, party, weapons and buffs resolve in order for inspection and simulation', () => {
  const sources = {
    attributes: INITIAL_ATTRS, level: 1,
    party: { ...INITIAL_ATTRS, forca: 0.5, carisma: 5 },
    equipment: { chest: { rarity: 'unique', stats: { atk: 2 }, attrBonus: { sabedoria: 4 } } },
    weaponProgress: normalizeWeaponProgress(), equippedWeapons: { mainHand: 'staff', offHand: 'staff' },
    activeBuffs: [{ statAdds: { magicDamage: 3, critChance: 0.9, maxMana: 5 } }],
  }
  const copy = structuredClone(sources)
  const stats = inspectHero(sources)
  assert.equal(stats.baseDerived.atk, 5)
  assert.equal(stats.withParty.atk, 5.75)
  assert.equal(stats.equipped.atk, 7.75)
  assert.equal(stats.equipped.maxMana, 230)
  assert.equal(stats.totalAttributes.sabedoria, 4)
  // Existing two-handed equipment counts both occupied slots (review in LOOT).
  assert.equal(stats.armed.magicDamage, 7)
  assert.equal(stats.derived.magicDamage, 10)
  assert.equal(stats.derived.maxMana, 235)
  assert.equal(battleStats(stats.derived).critChance, 0.75)
  assert.equal(marketPrice(100, stats.derived.goldEfficiency), 91)
  assert.deepEqual(stats.derived, resolveHero(sources).derived)
  assert.deepEqual(sources, copy)
})

test('tier is rounded before staff discount; only first slot gets cheaper mana', () => {
  const spell = { id: 'a', rarity: 'rare', manaCost: 13, cooldown: 10 }
  const staff = { staffSlotOneManaDiscount: 0.2, staffCooldownReduction: 0.15 }
  const stats = getDerivedStats(INITIAL_ATTRS)
  assert.deepEqual(spellCosts(spell, staff, 'a', stats), { mana: 14, cooldown: 9 })
  assert.deepEqual(spellCosts(spell, staff, null, stats), { mana: 18, cooldown: 9 })
})

test('INT divides the tier-adjusted cost with staff discount, minimum one, no cooldown change', () => {
  const spell = { id: 'a', rarity: 'rare', manaCost: 13, cooldown: 10 }
  const staff = { staffSlotOneManaDiscount: 0.2, staffCooldownReduction: 0.15 }
  const stats = getDerivedStats({ ...INITIAL_ATTRS, inteligencia: 10 })
  assert.equal(stats.manaEfficiency, 1.4)
  assert.deepEqual(spellCosts(spell, staff, 'a', stats), { mana: 10, cooldown: 9 })
  assert.deepEqual(spellCosts(spell, staff, null, stats), { mana: 13, cooldown: 9 })
  assert.equal(spellCosts(spell, staff, 'a', { manaEfficiency: 100 }).mana, 1)
})
