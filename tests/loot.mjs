import assert from 'node:assert/strict'
import test from 'node:test'
import { createMonsterXpGrant, rollEncounterReward, rollArcaneReward, towerReward } from '../src/modules/loot/encounters.ts'
import { gainHeroXp } from '../src/modules/hero/resources.ts'
import { deliverGoods, describeGoods } from '../src/modules/loot/delivery.ts'
import { isUpgrade, getTargetEquipKey, optimizeLoadout, sellPrice } from '../src/modules/loot/equipment.ts'
import { quotePurchase, tileMarketPrice } from '../src/modules/loot/market.ts'
import { generateMarketOffer, pickItemRarity } from '../src/formulas/items.ts'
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
