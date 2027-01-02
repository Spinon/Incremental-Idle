import { validLevel } from '../../core/progressionCursor.ts'
import { staminaDrainAt } from '../../formulas/derived.ts'
import type { DerivedStats } from '../../types/hero.ts'

interface XpState {
  level: number
  xp: number
  xpToNext: number
  freePoints: number
}

interface Resources {
  stamina: number
  mana: number
}

type Caps = Pick<DerivedStats, 'maxStamina' | 'maxMana'>
type ResourceStats = Caps & Pick<DerivedStats, 'staminaRegen' | 'staminaEfficiency' | 'manaRegen'>

const POINTS_PER_LEVEL = 3
const XP_GROWTH = 12

function nonNegative(value: number) {
  return Number.isFinite(value) && value > 0 ? value : 0
}

function lateMultiplier(level: number) {
  if (level <= 50) return 1
  if (level <= 60) return 1.05 ** (level - 50)
  return Math.min(Number.MAX_VALUE, 1.05 ** 10 * 1.03 ** (level - 60))
}

export function xpForLevel(level: number): number {
  const lvl = validLevel(level) ? level : 1
  const base = lvl * 80 + lvl ** 2.4 * 22
  // Add a smooth cubic term to the price only. Keep the existing late-game
  // progression on the base alone, without compounding the new term.
  const growth = XP_GROWTH * Math.max(0, lvl - 20) ** 3
  return Math.min(Number.MAX_VALUE, Math.floor(base * lateMultiplier(lvl) + growth))
}

export function inspectLevel(level: number) {
  const lvl = validLevel(level) ? level : 1
  return {
    level: lvl,
    xpToNext: xpForLevel(lvl),
    pointsPerLevel: POINTS_PER_LEVEL,
    lateMultiplier: lateMultiplier(lvl),
  }
}

export function gainHeroXp(state: XpState, amount: number, xpBonus: number) {
  let level = validLevel(state.level) ? state.level : 1
  let xp = nonNegative(state.xp)
  let freePoints = nonNegative(state.freePoints)
  // Honor the saved cost until the first level-up, even if the curve has changed.
  let xpToNext = nonNegative(state.xpToNext) || xpForLevel(level)
  const gain = Math.round(nonNegative(amount) * nonNegative(xpBonus))
  const actual = Number.isFinite(xp + gain) ? gain : 0
  xp += actual

  // Each iteration advances a safe integer and the cost grows to MAX_VALUE.
  while (xp >= xpToNext && level < Number.MAX_SAFE_INTEGER) {
    xp -= xpToNext
    level += 1
    freePoints += POINTS_PER_LEVEL
    xpToNext = xpForLevel(level)
  }
  return { level, xp, xpToNext, freePoints, actual }
}

export function clampResources(state: Resources, derived: Caps): Resources {
  return {
    stamina: nonNegative(Math.min(derived.maxStamina, state.stamina)),
    mana: nonNegative(Math.min(derived.maxMana, state.mana)),
  }
}

export function staminaRate(speed: number, derived: Pick<ResourceStats, 'staminaRegen' | 'staminaEfficiency'>) {
  const drain = staminaDrainAt(speed) / (nonNegative(derived.staminaEfficiency) || 1)
  return nonNegative(derived.staminaRegen) - drain
}

// Repeated ticks and grouped offline ticks can land on opposite sides of
// an integer cost (or zero stamina) by a floating-point residue.
function settleResource(value: number) {
  const nearest = Math.round(value)
  return Math.abs(value - nearest) < 1e-9 ? nearest : value
}

export function advanceResources(state: Resources, deltaMs: number, speed: number, derived: ResourceStats): Resources {
  if (!Number.isFinite(deltaMs) || deltaMs <= 0 || !Number.isFinite(speed) || speed < 0) {
    return clampResources(state, derived)
  }

  // Live pause skips the tick upstream. Offline speed zero still restores stamina.
  const seconds = deltaMs / 1000
  const stamina = nonNegative(state.stamina) + staminaRate(speed, derived) * seconds
  const mana = nonNegative(state.mana) + nonNegative(derived.manaRegen) * speed * seconds
  return clampResources({ stamina: settleResource(stamina), mana: settleResource(mana) }, derived)
}
