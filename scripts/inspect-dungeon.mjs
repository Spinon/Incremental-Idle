import { initialRandomState, resumeRandom } from '../src/core/simulation.ts'
import { hasBossRoute, makeDungeonRun, restoreDungeon } from '../src/modules/scene/dungeon.ts'
import { processTileEntry } from '../src/modules/world/encounters.ts'
import { gridKey } from '../src/modules/world/grid.ts'

const [mode = 'all', ...args] = process.argv.slice(2)
const [seed = 42, tileLevel = 12, heroLevel = 15] = args.map(Number)
if (!['all', 'boss', 'success', 'failure'].includes(mode) || args.length > 3 ||
    ![seed, tileLevel, heroLevel].every(Number.isSafeInteger) ||
    seed < 0 || seed > 0xffffffff || tileLevel < 1 || heroLevel < 1) {
  throw Error('Usage: node scripts/inspect-dungeon.mjs [all|boss|success|failure] [uint32 seed] [tower level >= 1] [hero level >= 1]')
}

const origin = { x: 5, y: -2 }
const destination = { x: 6, y: -2 }
const tile = { biome: 'forest', level: tileLevel, explored: false }
const snapshot = {
  grid: {
    '5,-2': { ...tile, ...origin, id: 'tower', connections: ['E'], content: { type: 'redTower' } },
    '6,-2': { ...tile, ...destination, id: 'goal', connections: ['W'], content: { type: 'empty' } },
  },
  playerPos: origin, destination, scene: 'map', stuckPending: false,
  sightedCells: {}, blueTowerBossPending: {}, blueTowerAutoTarget: null, blueTowerEntryFrom: null,
  interiorEntryFrom: null, marketOffers: {}, tileMarketOffers: {}, bountyTiles: {},
}
const rng = resumeRandom(initialRandomState(seed))
const { run, grid, sightedCells } = makeDungeonRun(snapshot, origin, tileLevel, heroLevel, rng.random)
const result = { mode, seed, tileLevel, heroLevel, bossKey: run.bossKey }

if (mode === 'boss' || mode === 'all') {
  const entrance = { x: 1, y: 1 }
  const [x, y] = run.bossKey.split(',').map(Number)
  const before = hasBossRoute(grid, entrance, run.bossKey)
  // Fill only the reserved corridor, east first and then south.
  function place(px, py, connections) {
    const key = gridKey(px, py)
    if (grid[key]) throw Error('Blocked reserved corridor at ' + key)
    grid[key] = {
      ...tile, x: px, y: py, id: 'path_' + key, connections: [...connections],
      content: sightedCells[key] ?? { type: 'empty' },
    }
  }
  for (let i = entrance.x + 1; i <= x; i++) place(i, entrance.y, i < x ? 'WE' : y > entrance.y ? 'WS' : 'W')
  for (let j = entrance.y + 1; j <= y; j++) place(x, j, j < y ? 'NS' : 'N')

  const state = {
    worldRng: rng.snapshot(), dungeonRun: run, scene: 'map', tilesPlaced: 0,
    bountyTiles: {}, blueTowerBossPending: {}, pendingNpcRecruit: null, pendingXp: 0,
  }
  result.boss = {
    generatedLevel: run.bossLevel, before, connected: hasBossRoute(grid, entrance, run.bossKey),
    onBoss: hasBossRoute(grid, { x, y }, run.bossKey),
    enemy: processTileEntry(state, grid[run.bossKey]).enemy,
  }
}

const sampleRewards = {
  gold: 10, xp: 20, wordSand: 3, itemName: 'Teste', itemNameEn: 'Sample',
  itemRarity: 'common', itemReceived: true, materialTier: 1, materialCount: 2,
}
for (const outcome of ['success', 'failure']) {
  if (mode !== 'all' && mode !== outcome) continue
  const restored = restoreDungeon(run, outcome === 'success', sampleRewards)
  result[outcome] = {
    scene: restored.scene, playerPos: restored.playerPos, destination: restored.destination,
    explored: restored.grid[run.originKey].explored, dungeonRun: restored.dungeonRun,
    redTowerVictoryRewards: restored.redTowerVictoryRewards,
  }
}
console.log(JSON.stringify(result, null, 2))
