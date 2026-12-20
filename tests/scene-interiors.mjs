import assert from 'node:assert/strict'
import test from 'node:test'
import { automaticTower, planInteriorExit } from '../src/modules/scene/interiors.ts'

const pos = x => ({ x, y: 0 })
function line() {
  const grid = {}
  for (let x = -2; x <= 4; x++) {
    const type = x === 0 || x === 3 ? 'blueTower' : 'empty'
    grid[x + ',0'] = { ...pos(x), content: { type }, explored: true, connections: ['W', 'E'] }
  }
  return { grid, scene: 'tower', playerPos: pos(0), destination: null, blueTowerAutoTarget: null,
    interiorEntryFrom: pos(-1), blueTowerEntryFrom: pos(-1) }
}

for (const scene of ['market', 'tileMarket', 'tower', 'redTower', 'redTowerVictory']) {
  test(scene + ': prefer a route, otherwise avoid the entry unless it is the only exit', () => {
    const map = { ...line(), scene }
    assert.deepEqual(planInteriorExit(map, false).next, pos(1))
    map.destination = pos(-2)
    assert.deepEqual(planInteriorExit(map, false), { next: pos(-1), teleport: false, destination: pos(-2) })
    map.destination = pos(-1)
    assert.equal(planInteriorExit(map, false).destination, null)
    map.destination = pos(4)
    assert.deepEqual(planInteriorExit(map, false), { next: pos(1), teleport: false, destination: pos(4) })
    delete map.grid['1,0']
    assert.deepEqual(planInteriorExit(map, false), { next: pos(-1), teleport: false, destination: null })
    delete map.grid['-1,0']
    assert.equal(planInteriorExit(map, false), null)
  })
}

test('automatic teleport requires an explored tower strictly closer with a route', () => {
  const map = line()
  assert.equal(automaticTower(map), null)
  map.blueTowerAutoTarget = pos(4)
  assert.deepEqual(planInteriorExit(map, true), { next: pos(3), destination: pos(4), teleport: true })
  map.destination = pos(1)
  assert.equal(automaticTower(map), null)
  map.grid['2,0'].content.type = 'blueTower'
  assert.equal(automaticTower(map), null)
  map.destination = pos(4)
  map.grid['3,0'].explored = false
  assert.deepEqual(automaticTower(map), pos(2))
  map.grid['4,0'].connections = []
  assert.equal(automaticTower(map), null)
  map.destination = pos(2)
  assert.deepEqual(planInteriorExit(map, true), { next: pos(2), destination: null, teleport: true })
})
