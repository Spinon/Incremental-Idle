import type { Biome } from '../../types/map.ts'
import { runTier } from './tier.ts'

// The milestone counts real placements. Only new encounters use the capped count.
export const WHITE_TOWER_TILES = 200
const STEP = 10
const BONUS = 0.05

export interface TileProgress {
  tilesPlaced: number
  biome: Biome
  guardianDefeated: boolean
}

function limitFor(progress: TileProgress) {
  return runTier(progress.biome) === 1 && !progress.guardianDefeated ? WHITE_TOWER_TILES : Infinity
}

export function encounterTiles(progress: TileProgress) {
  return Math.min(progress.tilesPlaced, limitFor(progress))
}

// Input to the pure reward and monster formulas is the count frozen at encounter start.
export function tileMultiplier(count: number) {
  return 1 + Math.floor(count / STEP) * BONUS
}

export function maxEnragedBonus(count: number) {
  return Math.max(2, Math.ceil(count / 100 + 1))
}

export function tileScaling(progress: TileProgress) {
  const effective = encounterTiles(progress)
  const limit = limitFor(progress)
  const capped = effective === limit
  const next = (Math.floor(effective / STEP) + 1) * STEP
  return {
    effective, limit, capped, next,
    multiplier: tileMultiplier(effective),
    nextMultiplier: tileMultiplier(next),
    unlockedMultiplier: tileMultiplier(progress.tilesPlaced),
    maxEnraged: maxEnragedBonus(effective),
  }
}
