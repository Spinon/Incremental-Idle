// Equipment slot types — 6 body slots + 3 accessory slots
export type EquipSlot = 'head' | 'shoulder' | 'chest' | 'gloves' | 'legs' | 'feet' | 'acc'

export type ItemRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'set' | 'unique'

/** Primary attribute keys (mirrors Attributes in hero.ts) */
export type AttributeKey =
  | 'forca' | 'vitalidade' | 'agilidade' | 'destreza'
  | 'inteligencia' | 'sabedoria' | 'carisma'

export interface ItemStats {
  atk?: number
  def?: number
  hp?: number
  atkSpeed?: number
  magicDamage?: number
  vision?: number
  moveSpeed?: number
  dropChance?: number
  goldMult?: number
  xpBonus?: number
  critChance?: number
  accuracy?: number
  resIgnea?: number
  resGlacial?: number
  resSombria?: number
  resVital?: number
}

/** Set items: bonus to one sub-stat per equipped set item */
export interface SetBonus {
  stat:  keyof ItemStats
  value: number   // added for every set-rarity item currently equipped
}

export interface Item {
  id:    string
  name:  string
  nameEn?: string
  slot:  EquipSlot
  rarity: ItemRarity
  level: number
  stats: ItemStats
  /** Market sell price (set when generated for market offers; absent for drops). */
  price?: number
  /** Set items only: bonus applied once per equipped set item (including this one). */
  setBonus?: SetBonus
  /** Unique items only: flat bonuses applied directly to primary attributes. */
  attrBonus?: Partial<Record<AttributeKey, number>>
}

export interface TreasureChest {
  id: string
  level: number
  rarity: ItemRarity
  qty: number
}

// The 9 named equipment slots (acc items occupy acc1/acc2/acc3)
export interface EquipmentSlots {
  head?: Item
  shoulder?: Item
  chest?: Item
  gloves?: Item
  legs?: Item
  feet?: Item
  acc1?: Item
  acc2?: Item
  acc3?: Item
}

export type EquipmentKey = keyof EquipmentSlots

// ─── Consumables ─────────────────────────────────────────────────────────────

export type ConsumableEffect =
  | 'stamina'
  | 'mana'
  | 'skip'
  | 'xp'
  | 'resetAttrs'
  | 'normalizeTile'
  | 'shield'
  | 'statBuff'
  | 'physicalDamage'
  | 'enemyDebuff'
;

export interface ConsumableUnit {
  id:        string
  name:      string       // PT
  nameEn:    string       // EN
  icon:      string
  effect:    ConsumableEffect
  /** Missing on legacy fixed-value bombs, shields and tomes. */
  basis?: 'atk' | 'maxHp' | 'xpToNext'
  /** Coefficient when basis is set. Other effects keep their original units. */
  magnitude: number
  stat?: keyof ItemStats
  durationTurns?: number
  durationUnit?: 'turn' | 'battle'
  cooldownTurns?: number
  rarity:    ItemRarity
  price:     number
}

export interface Consumable extends ConsumableUnit {
  /** Absent on single drops and old saves. Includes every batch in reserve. */
  qty?: number
  /** Only needed when legacy doses have different potency or price. */
  reserve?: (ConsumableUnit & { qty: number })[]
}

export interface AutoConsumableConfig {
  /** Pre-stack automatic shortcuts expire after their original dose. */
  singleDose?: boolean
  enabled: boolean
  /** Resource/HP/enemy HP threshold as a 0-1 ratio, depending on the item effect. */
  threshold: number
}

export interface WordOffer {
  wordId: string
  price:  number
}

export interface WordSandOffer {
  id: string
  amount: number
  price: number
}

export interface WordBitOffer {
  id: string
  amount: number
  price: number
}

/** Fresh offer generated each time the player enters a market. */
export interface MarketOffer {
  consumables: Consumable[]   // 2 entries
  equipment:   Item[]         // 2 entries
  words:       WordOffer[]    // legacy: markets no longer sell full words
  wordSand?:   WordSandOffer[]
  wordBits?:   WordBitOffer[]
  /** IDs already bought from this persisted market tile. */
  boughtIds?:   string[]
}

// ─── Equipment bonuses ────────────────────────────────────────────────────────

// Flat bonuses summed from all equipped items — added on top of derived stats
export interface EquipBonuses {
  atk: number
  def: number
  hp: number
  atkSpeed: number
  magicDamage: number
  vision: number
  moveSpeed: number
  dropChance: number
  goldMult: number
  xpBonus: number
  critChance?: number
  accuracy?:   number
  resIgnea?:   number
  resGlacial?: number
  resSombria?: number
  resVital?:   number
  /** From unique items: flat bonuses to primary attributes, applied before deriving stats */
  attrBonus: Partial<Record<AttributeKey, number>>
}
