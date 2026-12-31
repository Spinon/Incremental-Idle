import { initialRandomState, resumeRandom } from '../../core/simulation.ts'
import type { Biome, MapTile, TileContent } from '../../types/map'
import { DIRS, DIR_DELTA, gridKey } from './grid.ts'

export interface WorldRandom { worldRng: number[] }

export function withWorldRandom<T>(state: WorldRandom, draw: (random: () => number) => T): T {
  const rng = resumeRandom(state.worldRng)
  const result = draw(rng.random)
  state.worldRng = [...rng.snapshot()]
  return result
}

// The starting tile opens in all four directions. Pick a straight route without
// consuming a world draw or changing the player's first hand.
export function startingMarketKey(fogSeed: number) {
  const { dx, dy } = DIR_DELTA[DIRS[fogSeed % DIRS.length]]
  const distance = 5 + Math.floor(fogSeed / DIRS.length) % 6
  return gridKey(dx * distance, dy * distance)
}

export function createJourney(seed: number, level = 1, biome: Biome = 'forest') {
  const rng = resumeRandom(initialRandomState(seed))
  const fogSeed = Math.floor(rng.random() * 0x100000000)
  const deck = Array.from({ length: 3 }, () => generateTile(level, rng.random, biome))
  const sightedCells: Record<string, TileContent> = {}
  if (biome === 'forest') sightedCells[startingMarketKey(fogSeed)] = { type: 'market' }
  return { biome, deck, fogSeed, sightedCells, worldRng: [...rng.snapshot()] }
}

export function shuffle<T>(arr: T[], random: () => number): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/**
 * Picks a tile level with a triangular distribution peaking at heroLevel-1,
 * spanning heroLevel-4 to heroLevel+2. Only ~16% of generated tiles
 * exceed the hero's level.
 */
export function heroRelativeLevel(heroLevel: number, random: () => number): number {
  const offset = Math.round((random() + random() - 1) * 3.5) - 1
  return Math.max(1, heroLevel + offset)
}

export function generateTile(level: number, random = Math.random, biome: Biome = 'forest'): MapTile {
  // 1 exit: ~4%  |  2 exits: 46%  |  3 exits: 36%  |  4 exits: 14%
  const r = random()
  const count = r < 0.04 ? 1 : r < 0.50 ? 2 : r < 0.86 ? 3 : 4
  const connections = shuffle(DIRS, random).slice(0, count)

  return {
    id: 't_' + random().toString(36).slice(2) + '_' + random().toString(36).slice(2),
    connections,
    biome,
    level,
    // The deck contains paths only. Special content belongs to the grid.
    content: { type: 'empty' },
  }
}

// ms to generate one tile at moveSpeed 1.0 (after early-game factor normalises)
export const TILE_GEN_BASE_MS = 18000

export function tileGenerationIntervalMs(moveSpeed: number, tilesPlaced: number): number {
  // Deck generation scales with sqrt(moveSpeed): linear scaling made tile
  // generation outpace everything once move speed stacked up.
  const speed = Math.max(0.5, Math.sqrt(Math.max(0.25, moveSpeed)))
  const earlyFactor = Math.min(1, 0.4 + tilesPlaced * 0.03)
  return TILE_GEN_BASE_MS / (speed * earlyFactor)
}

interface DeckState extends WorldRandom {
  biome: Biome
  deck: MapTile[]
  deckAccum: number
  tilesPlaced: number
  easyTilesRemaining: number
}

export function advanceDeck(state: DeckState, deltaMs: number, moveSpeed: number, maxDeck: number, heroLevel: number) {
  if (state.deck.length >= maxDeck || deltaMs <= 0) return
  state.deckAccum += deltaMs
  const interval = tileGenerationIntervalMs(moveSpeed, state.tilesPlaced)
  if (state.deckAccum < interval) return
  withWorldRandom(state, random => {
    while (state.deckAccum >= interval && state.deck.length < maxDeck) {
      state.deckAccum -= interval
      const easy = state.easyTilesRemaining > 0
      const level = easy ? Math.max(1, heroLevel - 5) : heroRelativeLevel(heroLevel, random)
      if (easy) state.easyTilesRemaining--
      state.deck.push(generateTile(level, random, state.biome))
    }
  })
}

export function addSpellTiles(state: DeckState, count: number, level: number, refresh = false) {
  if (!Number.isSafeInteger(count) || count <= 0) return
  if (refresh) {
    const highest = [...state.deck].sort((a, b) => b.level - a.level).slice(0, count)
    const remove = new Set(highest.map(t => t.id))
    state.deck = state.deck.filter(t => !remove.has(t.id))
  }
  withWorldRandom(state, random => {
    for (let i = 0; i < count; i++) state.deck.push(generateTile(level, random, state.biome))
  })
}
