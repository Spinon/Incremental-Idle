import { generateConsumable, generateItem, pickItemRarity } from './items.ts'
import { pickWeaponMaterialDrop } from './weapons.ts'
import type { Consumable, Item, ItemRarity, TreasureChest } from '../types/item'
import type { WeaponMaterialDrop } from '../types/weapon'

const RARITY_VALUE: Record<ItemRarity, number> = {
  common: 1,
  uncommon: 1.35,
  rare: 1.8,
  epic: 2.5,
  set: 3.2,
  unique: 4.2,
}

let chestSeq = 0

/** Max distinct chest stacks in the chest window; stacks themselves are unbounded. */
export const MAX_CHEST_STACKS = 10

/** Stacking bracket: chests of the same rarity within the same 10-level band stack. */
export function chestBracket(level: number): number {
  return Math.floor((Math.max(1, level) - 1) / 10)
}

/**
 * Stacks a chest into the window honoring the MAX_CHEST_STACKS cap.
 * Same rarity + same 10-level bracket → stack (level keeps the highest).
 * At the cap with no matching stack, merges into the closest stack
 * (same rarity preferred, then nearest level).
 */
export function stackChest(chests: TreasureChest[], chest: TreasureChest): void {
  const qty = Math.max(1, chest.qty ?? 1)
  let target = chests.find(c => c.rarity === chest.rarity && chestBracket(c.level) === chestBracket(chest.level))

  if (!target && chests.length >= MAX_CHEST_STACKS) {
    const sameRarity = chests.filter(c => c.rarity === chest.rarity)
    const pool = sameRarity.length > 0 ? sameRarity : chests
    target = pool.reduce((best, c) =>
      Math.abs(c.level - chest.level) < Math.abs(best.level - chest.level) ? c : best,
    )
  }

  if (target) {
    target.qty += qty
    // Only lift the stack level within the same rarity (cross-rarity merges
    // at the cap keep the stack's identity).
    if (target.rarity === chest.rarity) target.level = Math.max(target.level, chest.level)
    return
  }
  chests.push({ ...chest, qty })
}

export interface ChestLoot {
  gold: number
  wordSand: number
  items: Item[]
  consumables: Consumable[]
  materials: WeaponMaterialDrop[]
}

export function createTreasureChest(level: number, rarity: ItemRarity = pickItemRarity(level), id?: string): TreasureChest {
  return {
    id: id ?? `chest_${Date.now()}_${chestSeq++}`,
    level: Math.max(1, Math.round(level)),
    rarity,
    qty: 1,
  }
}

export function chestOpenSeconds(chest: TreasureChest, goldMult = 1, dropChance = 0): number {
  const raritySpeedPenalty = RARITY_VALUE[chest.rarity]
  const base = 18 + chest.level * 1.8
  const speed = Math.max(0.4, goldMult) * (1 + Math.max(0, dropChance) * 6)
  return Math.max(6, Math.round((base * raritySpeedPenalty) / speed))
}

export function rollChestLoot(chest: TreasureChest, random = Math.random, id?: string): ChestLoot {
  const value = RARITY_VALUE[chest.rarity]
  const loot: ChestLoot = { gold: 0, wordSand: 0, items: [], consumables: [], materials: [] }

  if (random() < 0.85) {
    loot.gold = Math.round((12 + chest.level * 7) * value * (0.75 + random() * 0.75))
  }

  if (random() < 0.28) {
    loot.items.push(generateItem(chest.level, false, random, id && 'item_' + id + '_' + loot.items.length))
  }

  if (random() < 0.42) {
    loot.consumables.push(generateConsumable(chest.level, random, id && 'con_' + id + '_' + loot.consumables.length))
  }

  if (random() < 0.18) {
    loot.materials.push(pickWeaponMaterialDrop(chest.level, random))
  }

  if (random() < 0.65) {
    loot.wordSand = Math.round((12 + chest.level * 3.4) * value * (0.8 + random() * 0.7))
  }

  const extraRolls = chest.rarity === 'unique' ? 3 : chest.rarity === 'set' ? 2 : chest.rarity === 'epic' ? 2 : chest.rarity === 'rare' ? 1 : 0
  for (let i = 0; i < extraRolls; i++) {
    const r = random()
    if (r < 0.36) loot.gold += Math.round((8 + chest.level * 4) * value)
    else if (r < 0.54) loot.items.push(generateItem(chest.level, false, random, id && 'item_' + id + '_' + loot.items.length))
    else if (r < 0.72) loot.consumables.push(generateConsumable(chest.level, random, id && 'con_' + id + '_' + loot.consumables.length))
    else if (r < 0.88) loot.wordSand += Math.round((8 + chest.level * 2.2) * value)
    else {
      loot.materials.push(pickWeaponMaterialDrop(chest.level, random))
    }
  }

  if (loot.gold <= 0 && loot.wordSand <= 0 && loot.items.length === 0 && loot.consumables.length === 0 && loot.materials.length === 0) {
    loot.gold = Math.round((10 + chest.level * 6) * value)
  }

  return loot
}
