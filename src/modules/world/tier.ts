import { BIOMES, type Biome } from '../../types/map.ts'

// The current journey visits the configured floors in order. Keep this lookup
// separate from the progression formulas so a future run can supply its own order.
export function runTier(biome: Biome) {
  return BIOMES.indexOf(biome) + 1
}

const SOFTCAP_LEVELS = [20, 40]

export function regularXpFactor(tier: number, level: number) {
  const start = SOFTCAP_LEVELS[tier - 1] ?? 20 * tier
  return 1.5 ** (tier - 1) * Math.max(0.25, 0.9 ** Math.max(0, level - start + 1))
}

// Combine before gainHeroXp rounds the award. Only regular sources opt in.
export function regularXpBonus(biome: Biome, level: number, bonus: number) {
  return bonus * regularXpFactor(runTier(biome), level)
}
