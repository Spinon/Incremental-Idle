import assert from 'node:assert/strict'
import test from 'node:test'
import { createMonsterXpGrant, rollEncounterReward, rollArcaneReward, towerReward } from '../src/modules/loot/encounters.ts'
import { doseAmount, scaledLine } from '../src/modules/loot/consumableScale.ts'
import { normalizeSupplies, supplyRevision, upgradeSupplySlots } from '../src/modules/loot/consumables.ts'
import { xpForLevel, gainHeroXp } from '../src/modules/hero/resources.ts'
import { deliverGoods, describeGoods } from '../src/modules/loot/delivery.ts'
import { isUpgrade, getTargetEquipKey, optimizeLoadout, sellPrice } from '../src/modules/loot/equipment.ts'
import { quotePurchase, tileMarketPrice } from '../src/modules/loot/market.ts'
import { addSupply, canStoreSupply, freeShortcut, restackSupplies, takeSupply } from '../src/modules/loot/consumables.ts'
import { generateConsumable, generateMarketOffer, pickItemRarity } from '../src/formulas/items.ts'
import { chestBracket, chestOpenSeconds, rollChestLoot, stackChest } from '../src/formulas/chests.ts'
import { pickWeaponMaterialDrop } from '../src/formulas/weapons.ts'
import { assertSaveEntry } from '../src/core/saveValidation.ts'

test('monster XP tapers from six levels below the hero and skips grants at ten or more', () => {
  const grant = createMonsterXpGrant(60, 1, xp => xp)
  assert.deepEqual([61, 60, 55, 54, 53, 52, 51, 50, 1].map(level => grant(100, level)),
    [100, 100, 100, 80, 60, 40, 20, 0, 0])
  assert.equal(createMonsterXpGrant(60, 2, () => assert.fail())(100, 50), 0)
})

test('a kill and its encounter bonus use the initial level and round only after the hero bonus', () => {
  let hero = { level: 60, xp: 671256, xpToNext: 671376, freePoints: 0 }
  const grant = createMonsterXpGrant(hero.level, 1.5, (xp, bonus) => {
    hero = gainHeroXp(hero, xp, bonus)
    return hero.actual
  })
  assert.equal(grant(100, 54), 120)
  assert.equal(hero.level, 61)
  assert.equal(grant(17, 54), 20)
  assert.equal(hero.xp, 20)
})

test('first encounters and blue towers preserve independent gold and XP rolls', () => {
  const draws = [0, 0.5]
  assert.deepEqual(rollEncounterReward('monster', 5, 20, () => draws.shift()), { gold: 48, xp: 33, monsterLevel: 5 })
  assert.deepEqual(rollEncounterReward('blueTower', 6, 0, () => 0.5), { gold: 85, xp: 48, monsterLevel: 6 })
  assert.deepEqual(towerReward(10, 100, 1.5), { gold: 1155, xp: 490, wordSand: 320, itemLevel: 18 })
})

test('encounter saves reject invalid claims or incomplete rewards without rejecting legacy saves', () => {
  const validate = state => assertSaveEntry('incremental-idle-battle', JSON.stringify({ state, version: 2 }), 2)
  validate({ phase: 'over', winner: 'player' })
  const encounterReward = rollEncounterReward('monster', 1, 2)
  validate({ encounterReward, rewardsClaimed: false })
  for (const patch of [{ gold: -1 }, { xp: undefined }, { gold: 1.5 }, { monsterLevel: 0 }]) {
    assert.throws(() => validate({ encounterReward: { ...encounterReward, ...patch } }))
  }
  assert.throws(() => validate({ rewardsClaimed: 'false' }))
})

test('arcane drops respect rarity thresholds and never draw for normal encounters', () => {
  assert.equal(rollArcaneReward('normal', 1, () => assert.fail()), null)
  for (const [rarity, threshold, amount] of [['rare', 0.08, 48], ['epic', 0.16, 1], ['unique', 0.32, 3]]) {
    assert.equal(rollArcaneReward(rarity, 10, () => threshold), null)
    assert.deepEqual(rollArcaneReward(rarity, 10, () => threshold - 0.001),
      { kind: rarity === 'rare' ? 'sand' : 'credits', amount })
  }
})

test('capped equipment rarity table and forge material brackets', () => {
  const probes = [0, 0.01, 0.03, 0.15, 0.45, 0.9999]
  assert.deepEqual(probes.map(r => pickItemRarity(1000, () => r)), ['unique', 'set', 'epic', 'rare', 'uncommon', 'common'])
  assert.deepEqual([9, 10, 14, 15].map(level => pickWeaponMaterialDrop(level, () => 0.999).tier), [1, 2, 2, 3])
})

test('chest tables preserve fallback, extra rolls, timed opening and material tiers', () => {
  const chest = { level: 10, rarity: 'common' }
  assert.equal(chestOpenSeconds(chest), 36)
  assert.equal(chestOpenSeconds(chest, 100), 6)
  assert.equal(rollChestLoot(chest, () => 0.999).gold, 70)
  const all = rollChestLoot(chest, () => 0)
  assert.deepEqual([all.items.length, all.consumables.length, all.materials.length], [1, 1, 1])
  assert.ok(all.wordSand > 0 && all.gold > 0)
  for (const [rarity, count] of Object.entries({ common: 0, uncommon: 0, rare: 1, epic: 2, set: 2, unique: 3 })) {
    const loot = rollChestLoot({ ...chest, rarity }, () => 0.999)
    assert.equal(loot.materials.length, count)
    assert.ok(loot.materials.every(m => m.tier === 2))
  }
})

test('stack boundaries and legacy chests without quantity conserve chest count at capacity', () => {
  const stacks = []
  for (let i = 0; i < 11; i++) stackChest(stacks, { level: i * 10 + 1, rarity: 'rare' })
  assert.deepEqual([chestBracket(10), chestBracket(11)], [0, 1])
  assert.equal(stacks.length, 10)
  assert.equal(stacks.reduce((sum, c) => sum + c.qty, 0), 11)
})

test('delivery reports only accepted quantities, with losses separated in PT and EN', () => {
  const receipt = deliverGoods({ items: [1, 2, 3], consumables: [1, 2] },
    { addItem: i => i < 3, addConsumable: () => false })
  assert.deepEqual(describeGoods(receipt, false), ['2 itens', 'Perda (inventário cheio): 1 item', 'Perda (bolsa cheia): 2 consumíveis'])
  assert.deepEqual(describeGoods(receipt, true), ['2 items', 'Lost (inventory full): 1 item', 'Lost (bag full): 2 consumables'])
})

test('equipment comparison, replacement and optimization agree without dropping displaced gear', () => {
  const acc = level => ({ id: String(level), slot: 'acc', level, rarity: 'rare', stats: {} })
  const gear = { acc1: acc(9), acc2: acc(1), acc3: acc(6) }
  const bag = [acc(7), acc(4)]
  assert.equal(getTargetEquipKey(bag[0], gear), 'acc2')
  assert.ok(isUpgrade(bag[0], gear))
  assert.equal(sellPrice(bag[0]), 56)
  const result = optimizeLoadout(bag, gear)
  assert.deepEqual(Object.values(result.equipment).map(i => i.level), [9, 7, 6])
  assert.deepEqual(result.inventory.map(i => i.level), [4, 1])
  assert.equal(gear.acc2.level, 1)
})

test('markets use saved IDs, discounts and player progress, not caller prices', () => {
  const offer = generateMarketOffer(10, 150, '1,2', () => 0.9)
  assert.deepEqual(offer.words, [])
  assert.equal(offer.wordSand[0].amount, 460)
  assert.equal(offer.wordBits[0].amount, 3)
  for (const p of [...offer.equipment, ...offer.consumables, ...offer.wordSand, ...offer.wordBits]) {
    const cost = Math.round(p.price / 2)
    assert.equal(quotePurchase(offer, p.id, cost - 1, 2), null)
    assert.equal(quotePurchase(offer, p.id, cost, 2).price, cost)
    assert.equal(quotePurchase({ ...offer, boughtIds: [p.id] }, p.id, p.price, 1), null)
  }
  const tile = { id: 'tile', price: 1, level: 1, connections: ['N', 'S'] }
  assert.equal(tileMarketPrice(tile), 755)
  assert.equal(quotePurchase({ tiles: [tile] }, 'tile', 755, 1).price, 755)
})

test('source level changes drop odds only, across every effect and rarity', () => {
  let baseline
  for (const level of [1, 12, 65, 300]) {
    const seen = new Map()
    for (let roll = 0; roll < 1000; roll++) {
      for (let i = 0; i < 10; i++) {
        const rolls = [roll / 1000, (i + 0.5) / 10, 0.25]
        const c = generateConsumable(level, () => rolls.shift(), 'id')
        assert(!('level' in c))
        seen.set(c.rarity + c.effect, c)
      }
    }
    assert.equal(seen.size, 40)
    if (level === 1) baseline = seen
    else assert.deepEqual(seen, baseline)
  }
})

test('old and new supplies merge FIFO without losing potency, rarity, stats, price or shortcuts', () => {
  const old = { ...generateConsumable(1, () => 0.99, 'old'), effect: 'statBuff', stat: 'atk', magnitude: 7, level: 40 }
  const batch = { ...old, id: 'new', magnitude: 3, price: 50, durationTurns: 4, cooldownTurns: 6 }
  const { stacks, aliases } = restackSupplies([old, batch, { ...batch, id: 'other' }, { ...old, id: 'last' },
    { ...old, stat: 'def', id: 'def' }, { ...old, rarity: 'rare', id: 'rare' }])
  assert.deepEqual(stacks.map(c => c.qty), [4, 1, 1])
  assert.equal(aliases.get('other'), 'old')
  assert(!JSON.stringify(stacks).includes('"level"'))
  const saved = JSON.parse(JSON.stringify(stacks))
  assert.deepEqual(restackSupplies(saved).stacks, saved)
  assert(canStoreSupply(stacks, old, 3))
  assert(!canStoreSupply(stacks, { ...old, effect: 'mana' }, 3))
  let stack = stacks[0]
  for (const expected of [old, batch, batch, old]) {
    const { dose, next } = takeSupply(stack)
    const { level, ...rest } = expected
    assert.deepEqual(dose, { ...rest, id: 'old' })
    stack = next
  }
  assert.equal(stack, null)
  assert.equal(freeShortcut(['old', null, null], [{}, { enabled: true }, {}]), 2)
  const many = []
  for (let i = 0; i < 1000; i++) addSupply(many, batch)
  assert.equal(many[0].qty, 1000)
  assert.equal(many[0].reserve, undefined)
})

test('save accepts legacy units and rejects false totals and foreign batches', () => {
  const check = (...consumables) => assertSaveEntry('incremental-idle-inventory', JSON.stringify({ state: { consumables }, version: 2 }), 2)
  const c = generateConsumable(1, () => 0.5)
  check({ ...c, level: 100 }, { ...c, qty: 2, reserve: [{ ...c, qty: 1 }] })
  for (const qty of [-1, 0, 0.1, null, '1', Number.MAX_SAFE_INTEGER + 1]) assert.throws(() => check({ ...c, qty }))
  for (const batch of [{ ...c, qty: 2 }, { ...c, qty: 1, effect: 'mana' }, { ...c, qty: 1, reserve: [] }]) {
    assert.throws(() => check({ ...c, qty: 2, reserve: [batch] }))
  }
})

test('four hero-scaled rarities use the current full level cost and effective stats', () => {
  const stats = { atk: 100, maxHp: 1000 }
  const rows = new Map()
  for (let roll = 0; roll < 1000; roll++) {
    for (const effect of [3, 4, 6]) {
      const draws = [roll / 1000, (effect + 0.5) / 10]
      const c = generateConsumable(60, () => draws.shift(), 'new')
      rows.set(c.effect + c.rarity, c)
    }
  }
  const values = (effect, cost) => ['common', 'uncommon', 'rare', 'epic'].map(r =>
    doseAmount(rows.get(effect + r), stats, cost))
  assert.deepEqual(values('physicalDamage'), [150, 225, 325, 450])
  assert.deepEqual(values('shield'), [150, 220, 320, 450])
  assert.deepEqual(values('xp', xpForLevel(1)), [1, 2, 4, 8])
  assert.deepEqual(values('xp', 671376), [671, 1343, 2686, 5371])
  assert.deepEqual(values('xp', xpForLevel(60)), [1439, 2879, 5758, 11515])
  for (let level = 1; level <= 300; level++) {
    const cost = xpForLevel(level)
    const amounts = values('xp', cost)
    assert.equal(new Set(amounts).size, 4)
    assert.ok(amounts[3] / cost <= (level === 1 ? 0.08 : level < 5 ? 0.03 : 0.009))
  }
  assert.match(scaledLine(rows.get('xpcommon'), false, stats, 10000), /\+10 XP · 0,1%/)
  assert.match(scaledLine(rows.get('physicalDamageepic'), true, stats, 10000), /450 physical damage/)
  for (const item of rows.values()) {
    const old = { ...item, basis: undefined, id: 'old', level: 10 }
    const state = { consumables: [old, item, item], quickslots: ['new'] }
    const normalized = normalizeSupplies(state.consumables, state.quickslots)
    assert.equal(supplyRevision(state), supplyRevision(normalized))
    assert.notEqual(supplyRevision(state), supplyRevision({ ...state, consumables: [old, old, old] }))
    let [stack] = normalized.consumables
    assert.equal(stack.qty, 3)
    assert.equal(stack.reserve[0].qty, 2)
    for (const basis of [undefined, item.basis, item.basis]) {
      const { dose, next } = takeSupply(stack)
      assert.equal(dose.basis, basis)
      assert.equal(dose.magnitude, item.magnitude)
      stack = next
    }
    assert.equal(stack, null)
  }
})

test('malformed scaled doses are refused even in a reserve', () => {
  const valid = { id: 'x', effect: 'xp', rarity: 'rare', magnitude: 0.004, basis: 'xpToNext', qty: 1 }
  const check = c => assertSaveEntry('incremental-idle-inventory',
    JSON.stringify({ version: 3, state: { consumables: [c] } }), 3)
  check(valid)
  for (const delta of [{ basis: 'atk' }, { basis: 'foo' }, { magnitude: 80 }, { magnitude: -1 }]) {
    const bad = { ...valid, ...delta }
    assert.throws(() => check(bad))
    assert.throws(() => check({ ...valid, qty: 2, reserve: [bad] }))
  }
})

test('old automation is bounded, never spends a different head and preserves the threshold', () => {
  const c = { id: 'a', effect: 'mana', magnitude: 0.35, rarity: 'rare' }
  const consumables = [c, { ...c, id: 'b', magnitude: 0.1 }]
  const rule = { enabled: true, threshold: 0.25 }
  const old = { consumables, consumableAutoSlots: [rule, rule], quickslots: ['a', 'b'] }
  const normalized = upgradeSupplySlots(old)
  assert.deepEqual(normalized.consumableAutoSlots, [{ ...rule, singleDose: true }, { ...rule, enabled: false }])
  assert.deepEqual(upgradeSupplySlots(normalized), normalized)
  const other = upgradeSupplySlots({ ...old, quickslots: ['b'] })
  assert.ok(other.consumableAutoSlots.every(r => !r.enabled))
  assert.equal(other.consumables[0].qty, 2)
  assert.equal(rule.enabled, true)
})
