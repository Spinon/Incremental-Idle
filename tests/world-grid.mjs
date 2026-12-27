import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DIR_DELTA, DIR_OPPOSITE, DIRS, DUNGEON_BOUNDS, gridKey, samePoint, chebyshevDistance,
  connectedExits, findNearestUnexplored, findNextStep, findTeleportCandidates, isInteriorContentType,
  canPlaceTile, findValidPlacements, validPlacements,
} from '../src/modules/world/grid.ts'

const point = (x, y) => ({ x, y })
const origin = point(0, 0)
const piece = (id, exits) => ({
  id, connections: [...exits], biome: 'forest', level: 1, content: { type: 'empty' },
})
const cell = (x, y, exits, type = 'empty', explored = true, level = 1) => ({
  ...piece(gridKey(x, y), exits), x, y, content: { type }, explored, level,
})
const map = (...cells) => Object.fromEntries(cells.map(tile => [tile.id, tile]))

test('directions, negative coordinates, optional points and Chebyshev distance', () => {
  assert.deepEqual(DIRS, ['N', 'S', 'E', 'W'])
  assert.deepEqual(DIR_OPPOSITE, { N: 'S', S: 'N', E: 'W', W: 'E' })
  assert.deepEqual(DIR_DELTA, {
    N: { dx: 0, dy: -1 }, S: { dx: 0, dy: 1 }, E: { dx: 1, dy: 0 }, W: { dx: -1, dy: 0 },
  })
  assert.equal(gridKey(-13, 2), '-13,2')
  assert.equal(samePoint(null, null), false)
  assert.equal(samePoint(undefined, origin), false)
  assert.equal(samePoint(origin, point(0, 0)), true)
  assert.equal(samePoint(origin, point(0, 1)), false)
  assert.equal(chebyshevDistance(point(-5, 2), point(2, -4)), 7)
})

test('all 256 neighborhoods x 16 pieces: manual and automatic placement agree with each edge', () => {
  // Each side is empty, facing us, closed, or a wall with a spurious opening.
  const sides = [[0, -1, 'S'], [0, 1, 'N'], [1, 0, 'W'], [-1, 0, 'E']]
  const deck = Array.from({ length: 16 }, (_, mask) =>
    piece(String(mask), [...'NSEW'].filter((_, i) => mask & (1 << i))))
  for (let pattern = 0; pattern < 256; pattern++) {
    const neighbors = []
    let required = 0, forbidden = 0
    sides.forEach(([x, y, back], i) => {
      const state = (pattern >> (2 * i)) & 3
      if (!state) return
      if (state === 1) required |= 1 << i
      else forbidden |= 1 << i
      neighbors.push(cell(x, y, state === 2 ? '' : back, state === 3 ? 'dungeonObstacle' : 'empty'))
    })
    const grid = map(...neighbors)
    const expected = []
    deck.forEach((tile, mask) => {
      const legal = required !== 0 && (mask & required) === required && !(mask & forbidden)
      assert.equal(canPlaceTile(grid, tile, 0, 0), legal, `pattern=${pattern}, mask=${mask}`)
      if (legal) expected.push({ tileId: tile.id, x: 0, y: 0 })
    })
    assert.deepEqual(findValidPlacements(grid, deck), expected, `pattern=${pattern}`)
    assert.deepEqual(validPlacements(grid, deck).next().value, expected[0])
  }
})

test('unique slots retain grid, connection and deck order without mutating inputs', () => {
  const grid = map(cell(0, 0, 'WNES'), cell(2, 0, 'W'))
  const deck = [piece('a', 'EW'), piece('b', 'NSEW'), piece('c', 'E')]
  const before = structuredClone({ grid, deck })
  assert.deepEqual(findValidPlacements(grid, deck), [
    { tileId: 'a', x: -1, y: 0 }, { tileId: 'b', x: -1, y: 0 }, { tileId: 'c', x: -1, y: 0 },
    { tileId: 'b', x: 0, y: -1 },
    { tileId: 'a', x: 1, y: 0 }, { tileId: 'b', x: 1, y: 0 },
    { tileId: 'b', x: 0, y: 1 },
  ])
  assert.deepEqual(findValidPlacements(grid, []), [])
  assert.deepEqual(findValidPlacements({}, deck), [])
  assert.equal(canPlaceTile(grid, deck[1], 0, 0), false)
  assert.equal(canPlaceTile(grid, deck[1], 1, 1), false)
  assert.equal(canPlaceTile(map(cell(0.5, 0, 'E')), deck[0], 1.5, 0), false)
  assert.deepEqual({ grid, deck }, before)
})

test('inclusive dungeon edges reject outbound exits even without a wall ring', () => {
  assert.deepEqual(DUNGEON_BOUNDS, { minX: 0, minY: 0, maxX: 9, maxY: 9 })
  for (const [x, y, inward, outward] of [[0, 0, 'E', 'W'], [9, 9, 'W', 'E'], [0, 0, 'S', 'N'], [9, 9, 'N', 'S']]) {
    const { dx, dy } = DIR_DELTA[inward]
    const grid = map(cell(x + dx, y + dy, outward))
    const stop = piece('stop', inward)
    const through = piece('through', inward + outward)
    assert.equal(canPlaceTile(grid, stop, x, y, DUNGEON_BOUNDS), true)
    assert.equal(canPlaceTile(grid, through, x, y, DUNGEON_BOUNDS), false)
    assert.equal(canPlaceTile(grid, through, x, y), true)
    assert.deepEqual(findValidPlacements(grid, [stop, through], DUNGEON_BOUNDS), [{ tileId: 'stop', x, y }])

    const edge = map(cell(x, y, outward))
    assert.equal(canPlaceTile(edge, stop, x - dx, y - dy, DUNGEON_BOUNDS), false)
    assert.deepEqual(findValidPlacements(edge, [stop], DUNGEON_BOUNDS), [])
  }
})

test('walls cannot be traversed or targeted even with reciprocal exits', () => {
  const wall = cell(1, 0, 'WE', 'dungeonObstacle')
  const grid = map(cell(0, 0, 'E'), wall, cell(2, 0, 'W', 'blueTower', false))
  assert.deepEqual(connectedExits(grid, origin), [])
  assert.deepEqual(connectedExits(grid, wall), [])
  assert.deepEqual(connectedExits(grid, point(-1, 0)), [])
  assert.equal(findNextStep(grid, origin, wall), null)
  assert.equal(findNearestUnexplored(grid, origin), null)
  assert.deepEqual(findTeleportCandidates(grid, origin, 3, 'explored'), [])
  assert.equal(findNextStep(grid, point(-1, 0), origin), null)
})

test('a rejected one-way approach does not mark the destination visited', () => {
  const grid = map(cell(0, 0, 'ES'), cell(1, 0, 'WS'), cell(0, 1, 'NE'), cell(1, 1, 'W', 'empty', false))
  assert.deepEqual(findNearestUnexplored(grid, origin), point(1, 1))
  assert.deepEqual(findNextStep(grid, origin, point(1, 1)), point(0, 1))
})

test('connection order breaks shortest-path ties, including cycles', () => {
  const grid = map(cell(0, 0, 'ES'), cell(1, 0, 'WS'), cell(0, 1, 'NE'), cell(1, 1, 'WN'))
  assert.deepEqual(connectedExits(grid, origin), [point(1, 0), point(0, 1)])
  assert.deepEqual(findNextStep(grid, origin, point(1, 1)), point(1, 0))
  assert.equal(findNearestUnexplored(grid, origin), null)
  assert.deepEqual(findTeleportCandidates(grid, origin, 10, 'explored'), [point(1, 0), point(0, 1), point(1, 1)])
  grid['1,0'].explored = grid['0,1'].explored = false
  assert.deepEqual(findNearestUnexplored(grid, origin), point(1, 0))
})

test('level cap blocks unexplored tiles only; manual paths may cross them', () => {
  const grid = map(
    cell(0, 0, 'EW'), cell(1, 0, 'WE', 'empty', false, 11), cell(2, 0, 'W', 'empty', false),
    cell(-1, 0, 'EW', 'empty', true, 99), cell(-2, 0, 'E', 'empty', false, 10),
  )
  assert.deepEqual(findNearestUnexplored(grid, origin), point(1, 0))
  assert.deepEqual(findNearestUnexplored(grid, origin, 10), point(-2, 0))
  assert.equal(findNearestUnexplored(grid, origin, 9), null)
  assert.equal(findNextStep(grid, origin, point(2, 0), 10), null)
  assert.deepEqual(findNextStep(grid, origin, point(-2, 0), 10), point(-1, 0))
  assert.deepEqual(findNextStep(grid, origin, point(2, 0)), point(1, 0))
})

test('teleports use explored path length, traverse interiors and exclude origin', () => {
  const interiors = ['market', 'tileMarket', 'quest', 'redTower']
  for (const type of interiors) assert.equal(isInteriorContentType(type), true)
  for (const type of ['empty', 'monster', 'treasure', 'blueTower', 'npcRescue', 'dungeonEvent', 'dungeonObstacle']) {
    assert.equal(isInteriorContentType(type), false)
  }
  const grid = map(
    cell(0, 0, 'ES', 'blueTower'), cell(1, 0, 'WE', 'market'), cell(2, 0, 'WS', 'blueTower'),
    cell(2, 1, 'NW', 'redTower'), cell(1, 1, 'E'), cell(0, 1, 'NS', 'empty', false), cell(0, 2, 'N', 'blueTower'),
  )
  assert.deepEqual(findTeleportCandidates(grid, origin, 1.9, 'blueTower'), [])
  assert.deepEqual(findTeleportCandidates(grid, origin, 2, 'blueTower'), [point(2, 0)])
  assert.deepEqual(findTeleportCandidates(grid, origin, 3, 'explored'), [point(2, 0)])
  assert.deepEqual(findTeleportCandidates(grid, origin, 4, 'explored'), [point(2, 0), point(1, 1)])
  assert.deepEqual(findTeleportCandidates(grid, point(0, 1), 10, 'blueTower'), [])
  assert.deepEqual(findTeleportCandidates(grid, point(1, 0), 0, 'blueTower'), [point(0, 0), point(2, 0)])
})

test('all 256 directed 2x2 maps: first steps match independent all-pairs distances', () => {
  const points = [origin, point(1, 0), point(1, 1), point(0, 1)]
  const edges = [[0, 1, 'E', 'W'], [1, 2, 'S', 'N'], [2, 3, 'W', 'E'], [3, 0, 'N', 'S']]
  for (let mask = 0; mask < 256; mask++) {
    const exits = ['', '', '', '']
    const dist = points.map((_, i) => points.map((_, j) => i === j ? 0 : Infinity))
    edges.forEach(([a, b, out, back], i) => {
      const pair = (mask >> (2 * i)) & 3
      if (pair & 1) exits[a] += out
      if (pair & 2) exits[b] += back
      if (pair === 3) dist[a][b] = dist[b][a] = 1
    })
    for (let k = 0; k < 4; k++) {
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) dist[i][j] = Math.min(dist[i][j], dist[i][k] + dist[k][j])
      }
    }
    const grid = map(...points.map(({ x, y }, i) => cell(x, y, exits[i])))
    for (const [i, from] of points.entries()) {
      for (const [j, to] of points.entries()) {
        const step = findNextStep(grid, from, to)
        const context = `map=${mask}, from=${i}, to=${j}`
        if (i === j || dist[i][j] === Infinity) {
          assert.equal(step, null, context)
        } else {
          const next = points.findIndex(p => samePoint(p, step))
          assert.equal(dist[i][next], 1, context)
          assert.equal(dist[next][j], dist[i][j] - 1, context)
        }
      }
    }
  }
})
