import assert from 'node:assert/strict'
import test from 'node:test'
import { initialRandomState, resumeRandom } from '../src/core/simulation.ts'
import { generateNpc } from '../src/formulas/npcs.ts'
import { simulateExplorer } from '../src/modules/party/exploration.ts'
import { stableMonsterForTile } from '../src/modules/world/encounters.ts'
import { gridKey } from '../src/modules/world/grid.ts'

const point = (x, y = 0) => ({ x, y })
const npc = generateNpc('explorer', 12, 'guardian', 'human', 0) // Level 8, power 202.2
const monster = (monsterType = 'wolf', monsterLevel = 1) => ({ type: 'monster', monsterType, monsterLevel })
const cell = (x, y, exits, content = { type: 'empty' }) => ({
  x, y, id: gridKey(x, y), connections: [...exits], biome: 'forest', level: 1, explored: true, content,
})
function world(...cells) {
  const grid = Object.fromEntries(cells.map(tile => [tile.id, tile]))
  return { grid, heroLevel: 12, playerPos: point(0), tilesPlaced: 0 }
}
function corridor(length, target = monster()) {
  return world(...Array.from({ length: length + 1 }, (_, x) =>
    cell(x, 0, 'EW', x === length ? target : undefined)))
}

function run(context, rolls = [], explorerPos = point(0)) {
  let calls = 0
  const result = simulateExplorer({ ...npc, explorerPos }, context, () => {
    assert.ok(calls < rolls.length, 'unexpected random draw')
    return rolls[calls++]
  })
  assert.equal(calls, rolls.length)
  return result
}

test('walk up to three explored steps per victory, without a fourth or a backward patrol roll', () => {
  const context = corridor(7)
  context.grid['1,0'].level = 9
  context.grid['1,0'].content = monster()
  context.grid['2,0'].content = { type: 'treasure' }
  assert.deepEqual(run(context), { position: point(3), fight: null })
  assert.deepEqual(run(context, [], point(3)), { position: point(6), fight: null })
  assert.deepEqual(run(context, [0, 0.12], point(6)), {
    position: point(7),
    fight: { won: true, enemyName: 'Lobo', enemyNameEn: 'Wolf', enemyLevel: 1, xp: 14, gold: 23, weaponXp: 6, itemLevel: null },
  })
  assert.equal(run(corridor(3), [0, 0]).fight.itemLevel, 1)
})

test('stop on the first eligible monster, including one already under the explorer', () => {
  const context = corridor(3, monster('wolf', 3))
  context.grid['1,0'].content = monster()
  for (const start of [point(0), point(1)]) {
    assert.deepEqual(run(context, [0.92], start), {
      position: point(1),
      fight: { won: false, enemyName: 'Lobo', enemyNameEn: 'Wolf', enemyLevel: 1, xp: 0, gold: 0, weaponXp: 0, itemLevel: null },
    })
  }
})

test('no battles on the player or on special, bounty, rescue, boss and non-monster tiles', () => {
  assert.deepEqual(run(corridor(0)), { position: point(0), fight: null })
  const excluded = [
    ...['npcRescue', 'treasure', 'quest', 'market', 'tileMarket', 'blueTower', 'redTower', 'dungeonEvent'].map(type => ({ type })),
    ...['normal', 'golden', 'predator', 'boss'].map(variant => ({ ...monster(), specialEncounter: { variant } })),
    { ...monster(), bountyQuestId: 'hunt' }, { ...monster(), bountyIsNpc: true },
    { ...monster(), dungeonBossSpellIds: [] }, { ...monster(), dungeonOriginKey: '1,2' }, monster('demon'),
  ]
  for (const content of excluded) {
    const context = corridor(1, content)
    assert.deepEqual(run(context, [], point(1)), { position: point(1), fight: null })
  }
})

test('invalid positions return to the player component; walls, fog and one-way exits block travel', () => {
  for (const barrier of [{ explored: false }, { content: { type: 'dungeonObstacle' } }, { connections: ['E'] }]) {
    const context = corridor(2)
    Object.assign(context.grid['1,0'], barrier)
    for (const start of [point(0), point(1), point(2), point(99), null]) {
      assert.deepEqual(run(context, [], start), { position: point(0), fight: null })
    }
  }
  const shifted = corridor(3)
  shifted.playerPos = point(2)
  shifted.grid['0,0'].explored = false
  assert.deepEqual(run(shifted, [0, 0], point(99)).position, point(3))
  assert.deepEqual(run(world()), { position: point(0), fight: null })
})

test('ties and patrol use N/S/E/W regardless of tile exit order; patrol excludes the player', () => {
  const context = world(cell(0, 0, 'WESN'), cell(-1, 0, 'E'), cell(0, -1, 'S'), cell(0, 1, 'N'), cell(1, 0, 'W'))
  const ordered = [point(0, -1), point(0, 1), point(1), point(-1)]
  ordered.forEach((expected, index) => {
    assert.deepEqual(run(context, [index / 4]), { position: expected, fight: null })
  })
  assert.deepEqual(run(context, [], point(1)), { position: point(1), fight: null })
  for (const tile of Object.values(context.grid)) tile.content = monster()
  for (const expected of ordered) {
    assert.deepEqual(run(context, [0, 0]).position, expected)
    context.grid[gridKey(expected.x, expected.y)].content = { type: 'empty' }
  }
})

test('choose reward above 55%, otherwise safety; ties prefer chance then shortest route', () => {
  const choose = (north, east) => simulateExplorer(npc, world(
    cell(0, 0, 'EN'), cell(0, -1, 'NS'), cell(0, -2, 'S', north), cell(1, 0, 'W', east),
  ), () => 0.5).position
  const far = point(0, -2)
  assert.deepEqual(choose(monster('goblin', 7), monster()), far) // 55.26% vs 92%
  assert.deepEqual(choose(monster('wolf', 8), monster()), point(1)) // 54.27% vs 92%
  assert.deepEqual(choose(monster('bandit', 7), monster('slime', 8)), far)
  assert.deepEqual(choose(monster('wolf', 6), monster('slime', 6)), far)
  assert.deepEqual(choose(monster(), monster()), point(1))
})

test('actual battle consumes monster jitter, win roll, then drop only on success', () => {
  const context = corridor(1, { ...monster('wolf', 4), monsterRarity: 'rare' })
  context.tilesPlaced = 30
  const jitter = Array(6).fill(0.5)
  assert.deepEqual(run(context, [...jitter, 0.7759, 0.119]).fight, {
    won: true, enemyName: '[Raro] Lobo', enemyNameEn: '[Rare] Wolf', enemyLevel: 4,
    xp: 26, gold: 47, weaponXp: 23, itemLevel: 4,
  })
  assert.equal(run(context, [...jitter, 0.776]).fight.won, false)
  assert.equal(run(context, [0, 0, 0, 0, 0, 0, 0, 0]).fight.weaponXp, 22)
})

test('untyped encounters use the stable world template without extra rolls', () => {
  const context = corridor(1, { type: 'monster' })
  const expected = stableMonsterForTile(context.grid['1,0'])
  const { fight } = run(context, [0, 0])
  assert.equal(fight.enemyName, expected.namePt)
  assert.equal(fight.enemyNameEn, expected.nameEn)
})

test('seeded replay preserves inputs and uses neither global randomness nor clock', t => {
  const context = corridor(5, monster('wolf', 7))
  const before = structuredClone({ npc, context })
  t.mock.method(Math, 'random', () => assert.fail('global RNG'))
  t.mock.method(Date, 'now', () => assert.fail('wall clock'))
  function replay() {
    const rng = resumeRandom(initialRandomState(42))
    let explorerPos = npc.explorerPos
    const results = Array.from({ length: 30 }, () => {
      const input = { ...npc, explorerPos }
      const result = simulateExplorer(input, context, rng.random)
      assert.notEqual(input.explorerPos, result.position)
      assert.equal(input.explorerPos, explorerPos)
      explorerPos = result.position
      return result
    })
    return { results, rng: rng.snapshot() }
  }
  assert.deepEqual(replay(), replay())
  assert.deepEqual({ npc, context }, before)
})
