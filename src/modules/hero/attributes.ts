import type { Attributes } from '../../types/hero.ts'

export const INITIAL_ATTRS: Attributes = {
  forca: 0, agilidade: 0, destreza: 0, vitalidade: 0,
  inteligencia: 0, sabedoria: 0, carisma: 0,
}

export const ATTRIBUTE_KEYS = Object.keys(INITIAL_ATTRS) as (keyof Attributes)[]

export function addAttributes(base: Attributes, bonus: Partial<Attributes>): Attributes {
  const total = { ...base }
  for (const key of ATTRIBUTE_KEYS) total[key] += bonus[key] ?? 0
  return total
}

export function attributeRefundCost(paidRefunds: number, level: number): number {
  return Math.round(25 * level + 40 * (paidRefunds + 1) ** 1.5)
}

interface Allocation {
  attributes: Attributes
  freePoints: number
}

interface RefundState extends Allocation {
  attributeRefundCredits: number
  paidRefunds: number
  level: number
  gold: number
}

export function refundAttribute(state: RefundState, key: keyof Attributes) {
  if (!ATTRIBUTE_KEYS.includes(key) || state.attributes[key] < 1) return null
  const credit = state.attributeRefundCredits > 0
  const cost = credit ? 0 : attributeRefundCost(state.paidRefunds, state.level)
  if (state.gold < cost) return null
  return {
    attributes: { ...state.attributes, [key]: state.attributes[key] - 1 },
    freePoints: state.freePoints + 1,
    attributeRefundCredits: state.attributeRefundCredits - Number(credit),
    paidRefunds: state.paidRefunds + Number(!credit),
    gold: state.gold - cost,
  }
}

// Preserve order for equal deficits and weights in automatic distribution.
const weights: Attributes = {
  forca: 0.20, vitalidade: 0.18, agilidade: 0.16, destreza: 0.14,
  inteligencia: 0.14, sabedoria: 0.12, carisma: 0.06,
}

const presets = {
  combat: ['forca', 'vitalidade'],
  explorer: ['agilidade', 'destreza'],
  mage: ['inteligencia', 'sabedoria'],
} as const

export function allocatePoints({ attributes, freePoints }: Allocation,
  target: keyof Attributes | keyof typeof presets | 'optimize') {
  if (freePoints < 1) return null
  const next = { ...attributes }
  if (target === 'optimize') {
    const keys = Object.keys(weights) as (keyof Attributes)[]
    const total = keys.reduce((sum, key) => sum + attributes[key], freePoints)
    const deficits = keys.map(key => ({ key, count: Math.round(total * weights[key]) - attributes[key] }))
      .filter(item => item.count > 0)
      .sort((a, b) => b.count - a.count || weights[b.key] - weights[a.key])
    let remaining = freePoints
    for (const { key, count } of deficits) {
      const add = Math.min(count, remaining)
      next[key] += add
      remaining -= add
    }
    next.vitalidade += remaining
  } else if (target === 'combat' || target === 'explorer' || target === 'mage') {
    const [first, second] = presets[target]
    const split = target === 'combat' ? Math.round(freePoints * 0.45) : Math.floor(freePoints / 2)
    next[first] += split
    next[second] += freePoints - split
  } else {
    if (!ATTRIBUTE_KEYS.includes(target)) return null
    next[target]++
    return { attributes: next, freePoints: freePoints - 1 }
  }
  return { attributes: next, freePoints: 0 }
}
