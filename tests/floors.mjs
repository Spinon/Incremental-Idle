import assert from 'node:assert/strict'
import test from 'node:test'
import { initialRandomState } from '../src/core/simulation.ts'
import { assertSaveEntry } from '../src/core/saveValidation.ts'
import { advanceQuests } from '../src/modules/party/quests.ts'
import { processTileEntry } from '../src/modules/world/encounters.ts'
import { changeFloor, floorAbove, newFloor } from '../src/modules/world/floors.ts'
import { revealWhiteTowers, WHITE_TOWER_TILES } from '../src/modules/world/whiteTower.ts'
import { enqueueInterruption } from '../src/modules/world/interruptions.ts'
import { revealFog } from '../src/modules/world/fog.ts'
import { canPlaceTile, chebyshevDistance } from '../src/modules/world/grid.ts'
import { FLOOR_KEYS } from '../src/types/map.ts'

const journey = (seed = 42) => ({
  ...newFloor({ worldRng: initialRandomState(seed) }, 20), floors: {}, interruptions: [], guardianDefeated: false, dungeonRun: null, scene: 'map',
})
const isTower = content => content.type === 'whiteTower'

test('a new forest reserves a reachable regular market 5–10 steps away without changing deck draws', () => {
  const positions = new Set()
  for (let seed = 0; seed < 512; seed++) {
    const state = journey(seed)
    const [key] = Object.keys(state.sightedCells)
    assert.deepEqual(state.sightedCells, { [key]: { type: 'market' } })
    const [x, y] = key.split(',').map(Number)
    const steps = Math.abs(x) + Math.abs(y)
    assert.ok(steps >= 5 && steps <= 10 && (x === 0 || y === 0))
    positions.add(key)
    const desert = newFloor({ worldRng: initialRandomState(seed) }, 20, 'desert')
    assert.deepEqual(desert.sightedCells, {})
    assert.deepEqual(state.worldRng, desert.worldRng)
    assert.deepEqual(state.deck.map(t => t.connections), desert.deck.map(t => t.connections))
    assert.equal(revealFog(state, 6500, 20).additions[key], undefined)
    const road = { ...state.grid['0,0'], connections: x ? ['E', 'W'] : ['N', 'S'] }
    for (let i = 1; i <= steps; i++) {
      const tx = Math.sign(x) * i, ty = Math.sign(y) * i
      assert.ok(canPlaceTile(state.grid, road, tx, ty))
      state.grid[tx + ',' + ty] = { ...road, x: tx, y: ty }
    }
  }
  assert.equal(positions.size, 24)
})

test('a milestone puts one tower five cells from the nearest road, even across a bend', () => {
  assert.equal(WHITE_TOWER_TILES, 200)
  const state = journey()
  for (let x = 1; x <= 190; x++) state.grid[x + ',0'] = { ...state.grid['0,0'], x }
  for (let y = 1; y <= 10; y++) state.grid['190,' + y] = { ...state.grid['0,0'], x: 190, y }
  const before = structuredClone(state)
  const another = structuredClone(state)
  another.playerPos = { x: 190, y: 10 }
  for (const [tilesPlaced, count] of [[199, 0], [200, 1], [201, 1], [399, 1], [400, 2]]) {
    for (const world of [state, another]) {
      world.tilesPlaced = tilesPlaced
      revealWhiteTowers(world)
      revealWhiteTowers(world)
      assert.equal(world.interruptions.length, count)
      assert.equal(Object.values(world.sightedCells).filter(isTower).length, count)
      for (const { id, focus } of world.interruptions) {
        assert.equal(id, 'whiteTower')
        assert.ok(isTower(world.sightedCells[focus.x + ',' + focus.y]))
        assert.equal(Math.min(...Object.values(world.grid).map(tile => chebyshevDistance(tile, focus))), 5)
      }
    }
    assert.deepEqual(state.interruptions, another.interruptions)
  }
  assert.deepEqual(state.worldRng, before.worldRng)
  assert.deepEqual(state.grid, before.grid)
  assert.ok(state.interruptions[0].focus.x > 180)
})

test('a tower starts beyond an open end and preserves known specials, bounties and placed towers', () => {
  const state = Object.assign(journey(), { tilesPlaced: 200 })
  state.grid['0,0'].connections = ['E']
  const direct = structuredClone(state)
  revealWhiteTowers(direct)
  assert.deepEqual(direct.interruptions[0].focus, { x: 5, y: 0 })
  state.sightedCells['5,0'] = { type: 'market' }
  state.bountyTiles['5,-1'] = { questId: 'reserved' }
  revealWhiteTowers(state)
  const [{ focus }] = state.interruptions
  const key = focus.x + ',' + focus.y
  assert.equal(chebyshevDistance(state.grid['0,0'], focus), 5)
  assert.ok(isTower(state.sightedCells[key]))
  assert.equal(state.sightedCells['5,0'].type, 'market')
  assert.equal(state.sightedCells['5,-1'], undefined)
  assert.equal(revealFog(state, 100, 20).additions[key], undefined)
  state.grid[key] = { ...state.grid['0,0'], ...focus, content: state.sightedCells[key] }
  delete state.sightedCells[key]
  state.interruptions = []
  revealWhiteTowers(state)
  assert.deepEqual(state.interruptions, [])
  assert.equal(Object.values(state.sightedCells).filter(isTower).length, 0)
})

test('closing the last road still triggers the landmark without changing the roads', () => {
  const state = Object.assign(journey(), { tilesPlaced: 200 })
  state.grid['0,0'].connections = []
  revealWhiteTowers(state)
  const [{ focus }] = state.interruptions
  assert.equal(chebyshevDistance(state.grid['0,0'], focus), 5)
  assert.deepEqual(state.grid['0,0'].connections, [])
})

test('ordinary fog, a dungeon and the last floor cannot spawn a tower', () => {
  const state = Object.assign(journey(), { tilesPlaced: 1000 })
  assert.equal(Object.values(revealFog(state, 6400, 20).additions).some(isTower), false)
  state.dungeonRun = {}
  revealWhiteTowers(state)
  assert.deepEqual(state.interruptions, [])
  assert.equal(floorAbove('desert'), undefined)
  const desert = { ...journey(), ...newFloor({ worldRng: initialRandomState(7) }, 20, 'desert'), tilesPlaced: 1000 }
  revealWhiteTowers(desert)
  assert.deepEqual(desert.interruptions, [])
})

test('interruptions preserve order, deduplicate pending events and validate saved coordinates', () => {
  const queue = []
  const first = { id: 'whiteTower', focus: { x: -1, y: 5 } }
  const next = { id: 'whiteTower', focus: { x: 4, y: 5 } }
  for (const item of [first, structuredClone(first), next]) enqueueInterruption(queue, item)
  assert.deepEqual(queue, [first, next])
  const check = interruptions => assertSaveEntry('incremental-idle-map', JSON.stringify({ state: { interruptions }, version: 2 }), 2)
  check(queue)
  check([{ ...first, paused: true }, next])
  assert.throws(() => check([{ ...first, paused: 'true' }]))
  check(undefined)
  for (const bad of [null, [null], [{ id: 'unknown' }], [{ ...first, focus: { x: 1.5, y: 0 } }], [{ ...first, focus: {} }]]) {
    assert.throws(() => check(bad))
  }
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
