import { initialRandomState, resumeRandom } from '../../core/simulation.ts'
import { pickMonsterForBiome } from '../../data/monsters.ts'
import { pickMonsterRarity } from '../../formulas/monsters.ts'
import { generateNpc } from '../../formulas/npcs.ts'
import type { Biome, PlacedTile, TileContent } from '../../types/map'
import type { MonsterRarity } from '../../types/monster'
import { heroRelativeLevel } from './deck.ts'
import { floorAbove } from './floors.ts'
import { DUNGEON_BOUNDS, gridKey, type Point } from './grid.ts'

// Fog preview cache limits: prune when the cache passes the max, keeping a
// generous square around the player (larger than any reveal range).
const SIGHTED_CELLS_MAX = 4000
const SIGHTED_CELLS_KEEP_RADIUS = 30

// Vision radius in tiles, derived from the vision stat. Logarithmic curve so
// progression is felt across the whole game instead of exploding linearly
// (endgame vision ~4000 used to produce a radius of 100+):
//   vision 100→3  200→5  400→7  800→9  1600→12  3200→14  6400+→15
export const VISION_RADIUS_MAX = 15
export function getVisionRadius(vision: number): number {
  const radius = 2 + 3.2 * Math.log(Math.max(1, vision / 80))
  return Math.max(2, Math.min(VISION_RADIUS_MAX, Math.round(radius)))
}

function pickPredatorRarity(tilesPlaced: number, random: () => number): MonsterRarity {
  const unlocked: MonsterRarity[] = ['uncommon']
  if (tilesPlaced >= 40) unlocked.push('rare')
  if (tilesPlaced >= 70) unlocked.push('epic')
  if (tilesPlaced >= 100) unlocked.push('unique')
  const weights = unlocked.map(r => r === 'uncommon' ? 74 : r === 'rare' ? 20 : r === 'epic' ? 5 : 1)
  const total = weights.reduce((sum, value) => sum + value, 0)
  let roll = random() * total
  for (let i = 0; i < unlocked.length; i++) {
    roll -= weights[i]
    if (roll <= 0) return unlocked[i]
  }
  return unlocked[0]
}

export const PREDATOR_RESCUE_MIN_TILES = 200
/** A White Tower appears for every 200 tiles placed on a floor that has another above. */
export const WHITE_TOWER_TILES = 200
const SPECIAL_CHANCE = 0.05
interface Context {
  level: number
  tilesPlaced: number
  biome: Biome
  random: () => number
  npcId?: string
}

interface SpecialGridSpaceRule {
  type: Exclude<TileContent['type'], 'empty' | 'dungeonObstacle' | 'dungeonEvent'>
  weight: number
  minTilesPlaced?: number
  create?(context: Context): TileContent
}

export const SPECIAL_GRID_SPACE_RULES: readonly SpecialGridSpaceRule[] = [
  {
    type: 'monster', weight: 25,
    create: ({ level, tilesPlaced, biome, random }) => ({
      type: 'monster', monsterLevel: level,
      monsterType: pickMonsterForBiome(biome, random).id,
      monsterRarity: pickMonsterRarity(tilesPlaced, random),
    }),
  },
  { type: 'quest', weight: 15 },
  { type: 'market', weight: 10 },
  { type: 'tileMarket', weight: 7 },
  { type: 'blueTower', weight: 5 },
  { type: 'redTower', weight: 4 },
  {
    type: 'npcRescue', weight: 3, minTilesPlaced: PREDATOR_RESCUE_MIN_TILES,
    create: ({ level, tilesPlaced, biome, random, npcId }) => ({
      type: 'npcRescue', monsterLevel: level + 3 + Math.floor(random() * 3),
      monsterType: pickMonsterForBiome(biome, random).id,
      monsterRarity: pickPredatorRarity(tilesPlaced, random),
      rescueNpc: generateNpc(npcId ?? 'npc_rescue_' + random().toString(36).slice(2), level + 3, undefined, undefined, 0),
    }),
  },
  { type: 'treasure', weight: 35 },
]

export function availableRules(tilesPlaced: number) {
  return SPECIAL_GRID_SPACE_RULES.filter(rule => tilesPlaced >= (rule.minTilesPlaced ?? 0))
}

function rollSpecial(context: Context): TileContent {
  const rules = availableRules(context.tilesPlaced)
  let roll = context.random() * rules.reduce((sum, rule) => sum + rule.weight, 0)
  for (const rule of rules) {
    roll -= rule.weight
    if (roll < 0) return rule.create?.(context) ?? { type: rule.type }
  }
  return { type: 'empty' }
}

export function generateContent(level: number, tilesPlaced = 0, biome: Biome = 'forest', random = Math.random): TileContent {
  if (random() >= SPECIAL_CHANCE) return { type: 'empty' }
  return rollSpecial({ level, tilesPlaced, biome, random })
}

interface FogState {
  grid: Record<string, PlacedTile>
  sightedCells: Record<string, TileContent>
  fogSeed: number
  playerPos: Point
  tilesPlaced: number
  dungeonRun: object | null
}

// The empty/special decision depends only on the cell. Level and eligibility
// are evaluated once, on first sight, and special contents are never evicted.
export function cellSeed(seed: number, x: number, y: number) {
  let n = Math.imul(seed ^ x, 0x9e3779b1) ^ y
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d)
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b)
  return (n ^ (n >>> 16)) >>> 0
}

function revealCell(state: FogState, x: number, y: number, heroLevel: number, biome: Biome): TileContent {
  const seed = cellSeed(state.fogSeed, x, y)
  if (state.dungeonRun || seed >= SPECIAL_CHANCE * 0x100000000) return { type: 'empty' }
  const { random } = resumeRandom(initialRandomState(seed))
  return rollSpecial({
    level: heroRelativeLevel(heroLevel, random), tilesPlaced: state.tilesPlaced, biome, random,
    npcId: 'npc_rescue_' + state.fogSeed + '_' + x + '_' + y,
  })
}

// Scan the plain snapshot, outside the immer draft.
export function revealFog(state: FogState, vision: number, heroLevel: number) {
  const { x: px, y: py } = state.playerPos
  const range = getVisionRadius(vision) + 2
  const biome = state.grid[gridKey(px, py)]?.biome ?? 'forest'
  const additions: Record<string, TileContent> = {}
  const bounds = DUNGEON_BOUNDS
  for (let dy = -range; dy <= range; dy++) {
    for (let dx = -range; dx <= range; dx++) {
      const x = px + dx, y = py + dy
      if (state.dungeonRun && (x < bounds.minX || x > bounds.maxX || y < bounds.minY || y > bounds.maxY)) continue
      const key = gridKey(x, y)
      if (state.grid[key] || state.sightedCells[key]) continue
      additions[key] = revealCell(state, x, y, heroLevel, biome)
    }
  }
  // No draw of its own: the next special cell to come into view becomes the tower.
  const towers = !state.dungeonRun && floorAbove(biome) ? Math.floor(state.tilesPlaced / WHITE_TOWER_TILES) : 0
  const special = towers > 0 && Object.keys(additions).find(key => additions[key].type !== 'empty')
  if (special) {
    let known = 0
    for (const { content } of Object.values(state.grid)) if (content.type === 'whiteTower') known++
    for (const { type } of Object.values(state.sightedCells)) if (type === 'whiteTower') known++
    if (known < towers) additions[special] = { type: 'whiteTower' }
  }
  const removed: string[] = []
  if (!state.dungeonRun && Object.keys(additions).length && Object.keys(state.sightedCells).length > SIGHTED_CELLS_MAX) {
    for (const [key, content] of Object.entries(state.sightedCells)) {
      if (content.type !== 'empty') continue
      const [x, y] = key.split(',').map(Number)
      if (Math.max(Math.abs(x - px), Math.abs(y - py)) <= SIGHTED_CELLS_KEEP_RADIUS) continue
      // Legacy saves may have empty cells where the new seed would place a special.
      if (cellSeed(state.fogSeed, x, y) >= SPECIAL_CHANCE * 0x100000000) removed.push(key)
    }
  }
  return { additions, removed }
}
