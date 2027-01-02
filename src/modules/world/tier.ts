import { BIOMES, type Biome } from '../../types/map.ts'

// The current journey visits the configured floors in order. Keep this lookup
// separate from the progression formulas so a future run can supply its own order.
export function runTier(biome: Biome) {
  return BIOMES.indexOf(biome) + 1
}

// Regular rewards only. The current journey has two positions (+0%, +50%).
// Extend by a fixed number of percentage points per step, independently of level.
export function regularXpFactor(tier: number) {
  return 1 + (tier - 1) * 0.5
}

export function regularXpBonus(biome: Biome, bonus: number) {
  return bonus * regularXpFactor(runTier(biome))
}
