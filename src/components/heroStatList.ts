import { Flame, FlaskConical, Map, Moon, ShieldPlus, Snowflake, Sparkles, Sprout, Swords } from 'lucide-react'
import { getBaseSpeed } from '../formulas/derived'
import type { DerivedStats } from '../types/hero'

/** Every number of the hero, in the groups that both interfaces show. */
export const STAT_GROUPS = {
  combat: [Swords, 'Combate', 'Combat', [
    ['atk', 'Ataque', 'Attack'],
    ['def', 'Defesa', 'Defense'],
    ['maxHp', 'Vida máxima', 'Max HP'],
    ['attackSpeed', 'Velocidade de ataque', 'Attack speed'],
    ['dodgeChance', 'Esquiva', 'Dodge'],
    ['accuracy', 'Precisão', 'Accuracy'],
    ['critChance', 'Chance crítica', 'Critical chance'],
    ['critDamage', 'Dano crítico', 'Critical damage'],
    ['damageReduction', 'Redução de dano', 'Damage reduction'],
  ]],
  magic: [Sparkles, 'Magia', 'Magic', [
    ['magicDamage', 'Dano mágico', 'Magic damage'],
    ['healBonus', 'Eficácia de cura', 'Healing bonus'],
    ['maxMana', 'Mana máxima', 'Max mana'],
    ['manaRegen', 'Regeneração de mana', 'Mana regeneration'],
    ['manaEfficiency', 'Eficiência de mana', 'Mana efficiency'],
  ]],
  explore: [Map, 'Exploração', 'Exploration', [
    ['maxStamina', 'Stamina máxima', 'Max stamina'],
    ['staminaRegen', 'Regeneração de stamina', 'Stamina regeneration'],
    ['staminaEfficiency', 'Eficiência de stamina', 'Stamina efficiency'],
    ['moveSpeed', 'Movimento', 'Movement speed'],
    ['maxSpeed', 'Vel. máx. sustentável', 'Max sustainable speed'],
    ['vision', 'Visão', 'Vision'],
  ]],
  economy: [FlaskConical, 'Economia', 'Economy', [
    ['dropChance', 'Chance de itens', 'Drop rate'],
    ['goldEfficiency', 'Desconto em compras', 'Purchase discount'],
    ['goldMultiplier', 'Bônus de ouro', 'Gold bonus'],
    ['xpBonus', 'Bônus de XP', 'XP bonus'],
  ]],
  resist: [ShieldPlus, 'Resistências', 'Resistances', [
    ['resIgnea', 'Ígnea', 'Fire', Flame],
    ['resGlacial', 'Glacial', 'Cold', Snowflake],
    ['resSombria', 'Sombria', 'Dark', Moon],
    ['resVital', 'Vital', 'Bio', Sprout],
  ]],
} as const

export type StatGroup = keyof typeof STAT_GROUPS
type Stat = keyof DerivedStats | 'maxSpeed'

export function formatStat(key: Stat, source: DerivedStats, number: (value: number) => string) {
  const percent = (value: number) => number(value * 100) + '%'
  if (key === 'maxSpeed') return getBaseSpeed(source) + '×'
  const value = source[key]
  switch (key) {
    case 'attackSpeed':
    case 'critDamage':
    case 'healBonus':
    case 'staminaEfficiency':
    case 'manaEfficiency':
    case 'moveSpeed':
    case 'goldMultiplier':
    case 'xpBonus':
      return (value >= 1 ? '+' : '') + percent(value - 1)
    case 'goldEfficiency':
      return percent(1 - 1 / value)
    case 'dodgeChance':
    case 'accuracy':
    case 'critChance':
    case 'damageReduction':
    case 'dropChance':
    case 'resIgnea':
    case 'resGlacial':
    case 'resSombria':
    case 'resVital':
      return percent(value)
    default:
      return number(value)
  }
}
