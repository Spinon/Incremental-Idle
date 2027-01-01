import { scaledLine } from '../modules/loot/consumableScale'
import { ATTR_LABEL_EN, ATTR_LABEL_PT, getItemDisplayName } from '../formulas/items'
import { consumableCooldownKey } from '../lib/consumables'
import type { AttributeKey, Consumable, ConsumableEffect, EquipmentKey, Item, ItemRarity, ItemStats } from '../types/item'
import type { WeaponMaterials } from '../types/weapon'
import { turns } from './spellLines'

type Pair = [pt: string, en: string]
const pick = (pair: Pair, en: boolean) => pair[en ? 1 : 0]

export const RARITIES: ItemRarity[] = ['common', 'uncommon', 'rare', 'epic', 'set', 'unique']
/** Rarity is never told by colour alone. */
export const RARITY_MARK: Record<ItemRarity, string> = { common: '●', uncommon: '▲', rare: '◆', epic: '✦', set: '⬢', unique: '★' }
const RARITY: Record<ItemRarity, Pair> = {
  common: ['Comum', 'Common'], uncommon: ['Incomum', 'Uncommon'], rare: ['Raro', 'Rare'],
  epic: ['Épico', 'Epic'], set: ['Conjunto', 'Set'], unique: ['Único', 'Unique'],
}
export const rarityName = (rarity: ItemRarity, en: boolean) => pick(RARITY[rarity], en)

const SLOTS: Record<EquipmentKey, Pair> = {
  head: ['Cabeça', 'Head'], shoulder: ['Ombro', 'Shoulder'], chest: ['Peitoral', 'Chest'],
  gloves: ['Luvas', 'Gloves'], legs: ['Pernas', 'Legs'], feet: ['Pés', 'Feet'],
  acc1: ['Acessório 1', 'Accessory 1'], acc2: ['Acessório 2', 'Accessory 2'], acc3: ['Acessório 3', 'Accessory 3'],
}
export const slotName = (key: EquipmentKey, en: boolean) => pick(SLOTS[key], en)
export const slotOf = (key: EquipmentKey) => key === 'acc1' || key === 'acc2' || key === 'acc3' ? 'acc' : key

type Stat = keyof ItemStats
const STATS: Record<Stat, Pair> = {
  atk: ['Ataque', 'Attack'], def: ['Defesa', 'Defense'], hp: ['Vida', 'Health'],
  atkSpeed: ['Velocidade de ataque', 'Attack speed'], magicDamage: ['Dano mágico', 'Magic damage'],
  vision: ['Visão', 'Vision'], moveSpeed: ['Movimento', 'Movement'], dropChance: ['Chance de itens', 'Item chance'],
  goldMult: ['Bônus de ouro', 'Gold bonus'], xpBonus: ['Bônus de XP', 'XP bonus'],
  critChance: ['Chance crítica', 'Critical chance'], accuracy: ['Precisão', 'Accuracy'],
  resIgnea: ['Resistência ígnea', 'Fire resistance'], resGlacial: ['Resistência glacial', 'Frost resistance'],
  resSombria: ['Resistência sombria', 'Shadow resistance'], resVital: ['Resistência vital', 'Vital resistance'],
}
const FLAT = new Set<Stat>(['atk', 'def', 'hp', 'magicDamage', 'vision'])
export const statName = (stat: Stat, en: boolean) => pick(STATS[stat], en)
const inSentence = (stat: Stat, en: boolean) => statName(stat, en).toLowerCase().replace('xp', 'XP')

export const number = (value: number, en: boolean) => Math.round(value).toLocaleString(en ? 'en' : 'pt-BR')
export const percent = (value: number, en: boolean) =>
  (value * 100).toLocaleString(en ? 'en' : 'pt-BR', { maximumFractionDigits: 1 }) + '%'
export const statValue = (stat: Stat, value: number, en: boolean) => FLAT.has(stat) ? number(value, en) : percent(value, en)
export const statPlus = (stat: Stat, value: number, en: boolean) => (value >= 0 ? '+' : '') + statValue(stat, value, en)
export const statChange = (stat: Stat, value: number, en: boolean) => statPlus(stat, value, en).replace('%', ' p.p.')

export function compareStats(current: Item | null, next: Item) {
  const keys = new Set([...Object.keys(current?.stats ?? {}), ...Object.keys(next.stats)] as Stat[])
  return [...keys].map(stat => {
    const before = current?.stats[stat] ?? 0, after = next.stats[stat] ?? 0
    return { stat, before, after, change: after - before }
  })
}

export const attributeName = (key: string, en: boolean) => (en ? ATTR_LABEL_EN : ATTR_LABEL_PT)[key as AttributeKey]

/** What set and unique pieces give on top of their numbers. */
export function itemExtras(item: Item, en: boolean) {
  const set = item.setBonus
  return [
    ...set ? [en ? `${statPlus(set.stat, set.value, en)} ${inSentence(set.stat, en)} per set piece`
      : `${statPlus(set.stat, set.value, en)} de ${inSentence(set.stat, en)} por peça de conjunto`] : [],
    ...Object.entries(item.attrBonus ?? {}).map(([key, value]) => `${attributeName(key, en)} +${value}`),
  ]
}

export const level = (value: number, en: boolean) => `${en ? 'lv.' : 'nv.'} ${value}`

export function itemHint(item: Item, compared: Item | null, where: string, en: boolean) {
  return [
    getItemDisplayName(item, en),
    `${rarityName(item.rarity, en)}, ${level(item.level, en)}, ${where.toLowerCase()}`,
    ...compareStats(compared, item).map(({ stat, after, change }) =>
      `${statName(stat, en)} ${statValue(stat, after, en)}${compared && change ? ` (${statChange(stat, change, en)})` : ''}`),
    ...itemExtras(item, en),
  ].join('\n')
}

export const steelList = (steel: { tier: number | string; count: number }[], en: boolean) =>
  steel.map(({ tier, count }) => en ? `${count} T${tier}` : `${count} de T${tier}`).join(', ')
export const steelStock = (materials: WeaponMaterials) =>
  Object.entries(materials).filter(([, count]) => count > 0).map(([tier, count]) => ({ tier, count }))

/* ---------- Consumables ---------- */
const EFFECTS: Record<ConsumableEffect, Pair> = {
  stamina: ['Stamina', 'Stamina'], mana: ['Mana', 'Mana'], skip: ['Pular', 'Skip'], xp: ['XP', 'XP'],
  shield: ['Escudo', 'Shield'], statBuff: ['Tônico', 'Tonic'], physicalDamage: ['Dano', 'Damage'],
  enemyDebuff: ['Fraqueza', 'Weakness'], normalizeTile: ['Peça', 'Tile'], resetAttrs: ['Atributos', 'Attributes'],
}
export const CONSUMABLE_EFFECTS = Object.keys(EFFECTS) as ConsumableEffect[]
export const effectName = (effect: ConsumableEffect, en: boolean) => pick(EFFECTS[effect], en)
export const FIGHT_ONLY = new Set<ConsumableEffect>(['shield', 'physicalDamage', 'enemyDebuff'])

export const consumableName = (c: Consumable, en: boolean) => en ? c.nameEn : c.name.replace('Tonico', 'Tônico')

export function consumableLine(c: Consumable, en: boolean, stats: Parameters<typeof scaledLine>[2], xpToNext: number) {
  const scaled = scaledLine(c, en, stats, xpToNext)
  if (scaled) return scaled
  const say = (pt: string, english: string) => en ? english : pt
  const amount = Math.round(c.magnitude), n = number(amount, en), share = percent(c.magnitude, en)
  switch (c.effect) {
    case 'stamina': return say(`Restaura ${share} da stamina`, `Restores ${share} of stamina`)
    case 'mana': return say(`Restaura ${share} da mana`, `Restores ${share} of mana`)
    case 'skip': return say(`+${n} carga${amount > 1 ? 's' : ''} de Pular`, `+${n} Skip charge${amount > 1 ? 's' : ''}`)
    case 'xp': return say(`+${n} de XP`, `+${n} XP`)
    case 'resetAttrs': return say(`Recupera ${n} ponto${amount > 1 ? 's' : ''} de atributo de graça`,
      `Takes back ${n} attribute point${amount > 1 ? 's' : ''} for free`)
    case 'normalizeTile': return say('Leva uma peça do mapa ou do deck para o seu nível', 'Brings a map or deck tile to your level')
    case 'shield': return say(`Absorve ${n} de dano nesta luta`, `Absorbs ${n} damage in this fight`)
    case 'physicalDamage': return say(`${n} de dano físico no inimigo`, `${n} physical damage to the enemy`)
    case 'enemyDebuff': return say(`Enfraquece o inimigo por ${turns(c.durationTurns ?? 2, en)}`,
      `Weakens the enemy for ${turns(c.durationTurns ?? 2, en)}`)
    case 'statBuff': {
      const time = c.durationTurns ?? 1
      const lasts = (c.durationUnit ?? (c.stat === 'xpBonus' ? 'turn' : 'battle')) === 'turn' ? turns(time, en)
        : say(`${time} combate${time === 1 ? '' : 's'}`, `${time} fight${time === 1 ? '' : 's'}`)
      const gain = c.stat ? statPlus(c.stat, c.magnitude, en) : `+${n}`
      const what = c.stat ? inSentence(c.stat, en) : say('atributo', 'attribute')
      return say(`${gain} de ${what} por ${lasts}`, `${gain} ${what} for ${lasts}`)
    }
  }
}

/** Turns before an effect can be used again. */
export const consumableWait = (c: Consumable, cooldowns: Record<string, number>) =>
  c.effect !== 'normalizeTile' && c.cooldownTurns ? cooldowns[consumableCooldownKey(c.effect)] ?? 0 : 0
