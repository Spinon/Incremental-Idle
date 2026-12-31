import { createJourney } from '../src/modules/world/deck.ts'
import { availableRules, revealFog } from '../src/modules/world/fog.ts'
import { findValidPlacements } from '../src/modules/world/grid.ts'
import { BIOMES } from '../src/types/map.ts'
import { processTileEntry } from '../src/modules/world/encounters.ts'

const [seed = 42, tilesPlaced = 200, level = 10] = process.argv.slice(2, 5).map(Number)
const biome = process.argv[5] ?? 'forest'
if (process.argv.length > 6 || !BIOMES.includes(biome) || ![seed, tilesPlaced, level].every(Number.isSafeInteger) || seed < 0 || seed > 0xffffffff || tilesPlaced < 0 || level < 1) {
  throw Error('Usage: node scripts/inspect-world.mjs [uint32 seed] [tiles placed >= 0] [level >= 1] [' + BIOMES.join('|') + ']')
}

const playerPos = { x: 0, y: 0 }
const start = { ...playerPos, id: 'start', connections: [...'NSEW'], content: { type: 'empty' }, explored: true, biome, level }
const state = {
  ...createJourney(seed, level, biome), tilesPlaced, grid: { '0,0': start }, playerPos,
  dungeonRun: null, scene: 'map', pendingXp: 0, pendingNpcRecruit: null, bountyTiles: {}, blueTowerBossPending: {},
}
const { additions } = revealFog(state, 400, level)
const spaces = Object.entries({ ...state.sightedCells, ...additions }).filter(([, content]) => content.type !== 'empty')
console.log({ biome, seed, tilesPlaced, level, eligible: availableRules(tilesPlaced).map(rule => rule.type),
  deck: state.deck.map(tile => tile.connections.join('')), legalPlacements: findValidPlacements(state.grid, state.deck).length })
console.table(spaces.map(([key, content]) => {
  const [x, y] = key.split(',').map(Number)
  const tile = { ...start, x, y, content, explored: false }
  const sample = structuredClone(state)
  const { enemy } = processTileEntry(sample, tile)
  return { key, space: content.type, scene: sample.scene, enemy: enemy?.type, level: enemy?.level, rarity: enemy?.rarity }
}))
