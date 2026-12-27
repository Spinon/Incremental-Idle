import type { Item, ItemRarity, EquipmentKey, EquipmentSlots } from '../../types/item.ts'

const ACC_KEYS: EquipmentKey[] = ['acc1', 'acc2', 'acc3']
const NON_ACC_KEYS: Exclude<Item['slot'], 'acc'>[] = ['head', 'shoulder', 'chest', 'gloves', 'legs', 'feet']

const RARITY_RANK: Record<ItemRarity, number> = { common: 1, uncommon: 2, rare: 3, epic: 4, set: 5, unique: 6 }

const SELL_MULT:   Record<ItemRarity, number> = { common: 1, uncommon: 3, rare: 8, epic: 20, set: 35, unique: 60 }

/**
 * Normalized weights per stat — each unit contributes proportionally.
 * Rarity dominates the score (×10000), then level (×50), then actual stat power.
 */
const STAT_SCORE_WEIGHT: Record<string, number> = {
  atk: 3, def: 2, hp: 0.15, atkSpeed: 55, magicDamage: 2.5,
  vision: 0.4, moveSpeed: 80, dropChance: 250, goldMult: 45, xpBonus: 45,
}

function statScore(item: Item): number {
  let s = 0
  for (const [k, v] of Object.entries(item.stats)) {
    s += (v as number) * (STAT_SCORE_WEIGHT[k] ?? 1)
  }
  // Set bonus: estimate with 3 set items equipped as baseline
  if (item.rarity === 'set' && item.setBonus) {
    s += item.setBonus.value * 3 * (STAT_SCORE_WEIGHT[item.setBonus.stat] ?? 1)
  }
  // Unique attr bonus: each primary attribute point ≈ 20 score units
  if (item.attrBonus) {
    for (const v of Object.values(item.attrBonus)) s += (v as number) * 20
  }
  return s
}

function itemScore(item: Item):  number {
  return RARITY_RANK[item.rarity] * 10000 + item.level * 50 + statScore(item)
}
/** Exported so UI components show the exact price the store will pay. */
export function sellPrice(item: Item): number { return Math.max(1, Math.floor(item.level * SELL_MULT[item.rarity])) }

export function getTargetEquipKey(item: Item, equipment: EquipmentSlots): EquipmentKey {
  if (item.slot !== 'acc') return item.slot
  return ACC_KEYS.find(key => !equipment[key]) ?? ACC_KEYS.reduce((worst, key) =>
    itemScore(equipment[key]!) < itemScore(equipment[worst]!) ? key : worst)
}

export function isUpgrade(item: Item, equipment: EquipmentSlots) {
  const current = equipment[getTargetEquipKey(item, equipment)]
  return !current || itemScore(item) > itemScore(current)
}

export interface AutoSellConfig {
  enabled: boolean
  overflow: boolean
  rarities: ItemRarity[]
  maxLevel: number // 0 = no level filter
}

export function matchesAutoSell(item: Item, config: AutoSellConfig) {
  return config.rarities.includes(item.rarity) && (config.maxLevel === 0 || item.level <= config.maxLevel)
}

export function overflowSaleIndex(
  inventory: Item[], equipment: EquipmentSlots, selectedForSale: string[], config: AutoSellConfig,
) {
  if (config.enabled !== true || config.overflow !== true) return -1
  return inventory.findIndex(item =>
    matchesAutoSell(item, config) && !selectedForSale.includes(item.id) && !isUpgrade(item, equipment))
}

// Moving existing items never discards overflow, even for an over-cap legacy save.
export function optimizeLoadout(inventory: Item[], equipment: EquipmentSlots) {
  const next = { ...equipment }
  let bag = [...inventory]
  function bestFor(slot: Item['slot'], keys: EquipmentKey[]) {
    const candidates = bag.filter(item => item.slot === slot)
    if (!candidates.length && slot !== 'acc') return
    for (const key of keys) {
      if (next[key]) candidates.push(next[key])
      delete next[key]
    }
    candidates.sort((a, b) => itemScore(b) - itemScore(a))
    bag = bag.filter(item => item.slot !== slot)
    keys.forEach((key, i) => { if (candidates[i]) next[key] = candidates[i] })
    bag.push(...candidates.slice(keys.length))
  }
  for (const key of NON_ACC_KEYS) bestFor(key, [key])
  bestFor('acc', ACC_KEYS)
  return { equipment: next, inventory: bag }
}
