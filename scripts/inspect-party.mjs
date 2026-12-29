import { initialRandomState, resumeRandom } from '../src/core/simulation.ts'
import { generateNpc, npcLevel } from '../src/formulas/npcs.ts'
import { simulateExplorer } from '../src/modules/party/exploration.ts'
import { gridKey } from '../src/modules/world/grid.ts'

const [mode = 'explore', ...args] = process.argv.slice(2)
const [seed = 42, victories = 6, heroLevel = 12] = args.map(Number)
if (!['explore', 'patrol'].includes(mode) || args.length > 3 ||
    ![seed, victories, heroLevel].every(Number.isSafeInteger) ||
    seed < 0 || seed > 0xffffffff || victories < 1 || victories > 10000 || heroLevel < 1) {
  throw Error('Usage: node scripts/inspect-party.mjs [explore|patrol] [uint32 seed] [victories 1..10000] [hero level >= 1]')
}

const npc = generateNpc('explorer', heroLevel, 'guardian', 'human', 0)
const level = npcLevel(heroLevel, npc)
const rng = resumeRandom(initialRandomState(seed))
const grid = {}
for (let x = -2; x <= 5; x++) {
  const id = gridKey(x, 0)
  const content = mode === 'explore' && x === 5
    ? { type: 'monster', monsterType: 'wolf', monsterLevel: level }
    : { type: 'empty' }
  grid[id] = { id, x, y: 0, connections: ['E', 'W'], biome: 'forest', level, explored: true, content }
}
const context = { grid, playerPos: { x: 0, y: 0 }, heroLevel, tilesPlaced: 7 }
const steps = []
for (let victory = 1; victory <= victories; victory++) {
  const result = simulateExplorer(npc, context, rng.random)
  npc.explorerPos = result.position
  steps.push({ victory, ...result })
}
console.log(JSON.stringify({ mode, seed, heroLevel, npcLevel: level, steps }, null, 2))
