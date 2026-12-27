import assert from 'node:assert/strict'
import test from 'node:test'
import { initialRandomState } from '../src/core/simulation.ts'
import { assertSaveEntry } from '../src/core/saveValidation.ts'
import { advanceQuests } from '../src/modules/party/quests.ts'
import { processTileEntry } from '../src/modules/world/encounters.ts'
import { changeFloor, floorAbove, newFloor } from '../src/modules/world/floors.ts'
import { revealFog, WHITE_TOWER_TILES } from '../src/modules/world/fog.ts'
import { canPlaceTile } from '../src/modules/world/grid.ts'
import { FLOOR_KEYS } from '../src/types/map.ts'

const journey = (seed = 42) => ({
  ...newFloor({ worldRng: initialRandomState(seed) }, 20), floors: {}, guardianDefeated: false, dungeonRun: null, scene: 'map',
})
const isTower = content => content.type === 'whiteTower'

/** Walks east revealing fog, as the map does, and returns the towers found. */
function explore(state, steps = 60) {
  for (let x = 0; x < steps; x++) {
    state.playerPos = { x, y: 0 }
    state.grid[x + ',0'] ??= { ...state.grid['0,0'], x, content: { type: 'empty' } }
    const { additions, removed } = revealFog(state, 100, 20)
    Object.assign(state.sightedCells, additions)
    for (const key of removed) delete state.sightedCells[key]
  }
  return Object.values(state.sightedCells).filter(isTower).length
}

test('the White Tower waits for 200 tiles, then one appears for every 200', () => {
  assert.equal(WHITE_TOWER_TILES, 200)
  for (let seed = 1; seed <= 25; seed++) {
    for (const [tilesPlaced, expected] of [[199, 0], [200, 1], [399, 1], [400, 2]]) {
      const state = Object.assign(journey(seed), { tilesPlaced })
      assert.equal(explore(state), expected, `seed ${seed}, ${tilesPlaced} tiles`)
      assert.equal(explore(state), expected)
    }
  }
})

test('the tower replaces one special cell and leaves every other cell as it was', () => {
  const plain = Object.assign(journey(), { tilesPlaced: 200 })
  // A tower that is already placed on the map also counts.
  plain.grid['-9,-9'] = { ...plain.grid['0,0'], x: -9, y: -9, content: { type: 'whiteTower' } }
  const state = Object.assign(journey(), { tilesPlaced: 200 })
  assert.equal(explore(plain), 0)
  explore(state)
  const changed = Object.keys(state.sightedCells).filter(key =>
    JSON.stringify(state.sightedCells[key]) !== JSON.stringify(plain.sightedCells[key]))
  assert.equal(changed.length, 1)
  assert.notEqual(plain.sightedCells[changed[0]].type, 'empty')
})

test('there is no White Tower inside a dungeon or on the last floor', () => {
  assert.equal(floorAbove('desert'), undefined)
  const dungeon = Object.assign(journey(), { tilesPlaced: 1000, dungeonRun: {} })
  assert.equal(explore(dungeon, 8), 0)
  const desert = { ...journey(), ...newFloor({ worldRng: initialRandomState(7) }, 20, 'desert'), tilesPlaced: 1000 }
  assert.equal(explore(desert), 0)
})

test('walking into the tower opens the room without a fight', () => {
  const state = journey()
  const tile = { ...state.grid['0,0'], explored: false, content: { type: 'whiteTower' } }
  const rng = [...state.worldRng]
  assert.deepEqual(processTileEntry(state, tile), { enemy: null, questTileLevel: null })
  assert.deepEqual([state.scene, tile.explored, state.worldRng], ['whiteTower', true, rng])
})

test('floors keep their own map and only the guardian opens the way up', () => {
  const state = Object.assign(journey(), { tilesPlaced: 230, playerPos: { x: 4, y: 2 } })
  state.marketOffers = { '1,1': { sample: true } }
  assert.equal(changeFloor(state, 20), false)
  assert.equal(state.biome, 'forest')

  state.guardianDefeated = true
  const forest = structuredClone(Object.fromEntries(FLOOR_KEYS.map(key => [key, state[key]])))
  assert.equal(changeFloor(state, 20), true)
  assert.deepEqual([state.biome, state.tilesPlaced, state.easyTilesRemaining], ['desert', 230, 5])
  assert.deepEqual(state.marketOffers, {})
  assert.ok(Object.values(state.grid).concat(state.deck).every(tile => tile.biome === 'desert'))
  // It arrives on the way back, next to the open starting tile.
  assert.deepEqual(state.grid['0,-1'].content, { type: 'whiteTower' })
  assert.deepEqual(state.playerPos, { x: 0, y: -1 })
  const road = { id: 'x', connections: ['W'], biome: 'desert', level: 1, content: { type: 'empty' } }
  assert.ok(canPlaceTile(state.grid, road, 1, 0) && canPlaceTile(state.grid, road, 1, -1))
  // The draw of the new seed is part of the forest's own sequence.
  const { worldRng, ...kept } = state.floors.forest
  const { worldRng: before, ...expected } = forest
  assert.deepEqual(kept, expected)
  assert.notDeepEqual(worldRng, before)

  state.tilesPlaced = 260
  const desert = structuredClone(Object.fromEntries(FLOOR_KEYS.map(key => [key, state[key]])))
  assert.equal(changeFloor(state, 25), true)
  assert.deepEqual([state.biome, state.tilesPlaced, state.playerPos], ['forest', 230, { x: 4, y: 2 }])
  assert.deepEqual(Object.keys(state.floors), ['desert'])
  assert.equal(changeFloor(state, 25), true)
  assert.deepEqual(Object.fromEntries(FLOOR_KEYS.map(key => [key, state[key]])), desert)
})

test('map objectives only advance on their own floor', () => {
  const quests = () => ['forest', 'desert', undefined].map((biome, i) => ({
    id: 'q' + i, status: 'active', biome, objective: { type: 'delivery', targetX: 3, targetY: 4, reached: false },
  }))
  const arrival = { type: 'arrival', x: 3, y: 4 }
  assert.deepEqual(advanceQuests(quests(), arrival, 'forest'), ['q0', 'q2'])
  assert.deepEqual(advanceQuests(quests(), arrival, 'desert'), ['q1'])
  const hunt = [{ id: 'c', status: 'active', biome: 'forest',
    objective: { type: 'collection', monsterType: null, required: 1, collected: 0 } }]
  assert.deepEqual(advanceQuests(hunt, { type: 'kill', x: 0, y: 0, monsterType: 'mummy', bountyId: null, inDungeon: false }, 'desert'), ['c'])
})

test('saves accept complete floors and refuse broken ones', () => {
  const check = state => assertSaveEntry('incremental-idle-map', JSON.stringify({ version: 2, state }), 2)
  const desert = newFloor({ worldRng: initialRandomState(3) }, 20, 'desert')
  check({ guardianDefeated: true, floors: { desert } })
  check({ floors: {} })
  const { deck, ...incomplete } = desert
  assert.ok(deck.length)
  for (const floors of [null, [], { desert: null }, { desert: incomplete }, { forest: desert }, { swamp: { ...desert, biome: 'swamp' } },
    { desert: { ...desert, worldRng: [1] } }]) assert.throws(() => check({ floors }), JSON.stringify(floors)?.slice(0, 80))
  assert.throws(() => check({ guardianDefeated: 1 }))
})
