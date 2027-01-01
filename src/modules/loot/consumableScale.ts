import type { ConsumableUnit } from '../../types/item.ts'
import type { DerivedStats } from '../../types/hero.ts'

// Persist the rolled coefficient. Changing a future drop table must never
// change an already purchased dose or an offer saved in a market.
export const supplyFactors = {
  physicalDamage: { common: 1.5, uncommon: 2.25, rare: 3.25, epic: 4.5 },
  shield: { common: 0.15, uncommon: 0.22, rare: 0.32, epic: 0.45 },
  xp: { common: 0.001, uncommon: 0.002, rare: 0.004, epic: 0.008 },
}

export function validScale(c: Record<string, unknown>) {
  if (c.basis === undefined) return true
  const ceiling = c.basis === 'atk' && c.effect === 'physicalDamage' ? 5
    : c.basis === 'maxHp' && c.effect === 'shield' ? 1
    : c.basis === 'xpToNext' && c.effect === 'xp' ? 0.01 : 0
  return typeof c.magnitude === 'number' && c.magnitude > 0 && c.magnitude <= ceiling
}

type Power = Pick<DerivedStats, 'atk' | 'maxHp'>

export function doseAmount(c: ConsumableUnit, stats: Power, xpToNext: number) {
  if (!c.basis) return c.magnitude
  // Cost of the whole level, never XP remaining. A starter floor of
  // 1/2/4/8 XP keeps the rarities distinct in the first few levels.
  const base = c.basis === 'xpToNext' ? Math.max(1000, xpToNext) : stats[c.basis]
  return Math.max(1, Math.round(base * c.magnitude))
}

export function scaledLine(c: ConsumableUnit, en: boolean, stats: Power, xpToNext: number) {
  if (!c.basis) return
  const locale = en ? 'en-US' : 'pt-BR'
  const n = doseAmount(c, stats, xpToNext).toLocaleString(locale)
  const pct = (c.magnitude * 100).toLocaleString(locale) + '%'
  if (c.basis === 'atk') return en ? `${n} physical damage · ${pct} of attack` : `${n} de dano físico · ${pct} do ataque`
  if (c.basis === 'maxHp') return en ? `${n} shield · ${pct} of max HP` : `Escudo de ${n} · ${pct} da vida máxima`
  const min = Math.round(c.magnitude * 1000)
  return en ? `+${n} XP · ${pct} of level cost (min. ${min})` : `+${n} XP · ${pct} do custo do nível (mín. ${min})`
}
