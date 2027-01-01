import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { produce } from 'immer'
import { initialRandomState, resumeRandom } from '../src/core/simulation.ts'
import { SPELL_MAP } from '../src/data/spells.ts'
import { pickBossSpells, hasBossRoute, makeDungeonRun, restoreDungeon, restoreDungeonCells } from '../src/modules/scene/dungeon.ts'

const origin = { x: 5, y: -2 }
const rewards = {
  gold: 18, xp: 50, wordSand: 7, itemName: 'Teste', itemNameEn: 'Test',
  itemRarity: 'rare', itemReceived: false, materialTier: 2, materialCount: 1,
}

function tile(x, y, connections, type = 'empty') {
  return { id: x + ',' + y, x, y, connections: [...connections], content: { type }, biome: 'forest', level: 12, explored: false }
}

function externalMap() {
  return {
    grid: {
      '5,-2': tile(5, -2, 'WE', 'redTower'),
      '6,-2': tile(6, -2, 'WS'),
      '6,-1': tile(6, -1, 'N'),
    },
    playerPos: { ...origin }, destination: { x: 6, y: -1 }, scene: 'map', stuckPending: true,
    sightedCells: { '4,-2': { type: 'market' } },
    blueTowerBossPending: { '3,2': true }, blueTowerAutoTarget: { x: 1, y: 2 },
    blueTowerEntryFrom: { x: 2, y: 2 }, interiorEntryFrom: { x: 4, y: -2 },
    marketOffers: { '4,-2': { equipment: [], consumables: [], words: [], boughtIds: ['item'] } },
    tileMarketOffers: { '2,1': { tiles: [], boughtIds: ['path'] } },
    bountyTiles: {
      '8,1': {
        questId: 'outside', targetName: 'Alvo', targetNameEn: 'Target',
        monsterType: 'wolf', targetLevel: 10, targetRarity: 'normal', isNpc: false,
      },
    },
  }
}

function generate(snapshot = externalMap(), rng = resumeRandom(initialRandomState(42))) {
  return makeDungeonRun(snapshot, snapshot.playerPos, 12, 15, rng.random)
}

test('seed 42 locks the tier-one shuffle, layout and next RNG state', () => {
  const rng = resumeRandom(initialRandomState(42))
  const snapshot = externalMap()
  const { run, grid, sightedCells } = generate(snapshot, rng)
  const bossSpellIds = ['fulgur_glacies', 'ignis_unda', 'ignis_sagitta']
  assert.deepEqual(run, {
    active: true, origin, originKey: '5,-2', snapshot, bossKey: '8,1', bossLevel: 17,
    bossMonsterType: 'giant_spider', bossSpellIds,
  })
  assert.deepEqual(rng.snapshot(), [-1780282795, -2031911642, -1697645331, -1946910695])
  assert.deepEqual(grid['1,1'], { ...tile(1, 1, 'NSEW'), id: 'dungeon_entrance' })
  assert.equal(Object.keys(grid).length, 1 + 44 + 10)
  const obstacles = Object.keys(grid).filter(key => grid[key].id.startsWith('dungeon_obstacle_'))
  assert.deepEqual(obstacles, ['8,9', '3,0', '4,8', '8,7', '5,9', '1,7', '7,6', '6,3', '1,4', '3,2'])
  for (const t of Object.values(grid)) {
    if (t.id === 'dungeon_entrance') continue
    assert.equal(t.content.type, 'dungeonObstacle')
    assert.deepEqual(t.connections, [])
    assert.equal(t.explored, true)
  }
  const monster = { monsterLevel: 17, monsterType: 'giant_spider', monsterRarity: 'unique' }
  assert.deepEqual(sightedCells, {
    '8,1': {
      type: 'dungeonEvent', ...monster, dungeonOriginKey: '5,-2', dungeonBossSpellIds: bossSpellIds,
      specialEncounter: { ...monster, variant: 'boss', bossSpellIds, victoryScript: 'redTowerDungeonSuccess' },
    },
  })
  assert.equal(grid[run.bossKey], undefined)
  assert.deepEqual(snapshot, externalMap())
})

test('boss route needs reciprocal edges through every tile, or the player on the boss', () => {
  const grid = {
    '1,1': tile(1, 1, 'E'), '2,1': tile(2, 1, 'WS'), '2,2': tile(2, 2, 'N', 'dungeonEvent'),
  }
  const route = () => hasBossRoute(grid, { x: 1, y: 1 }, '2,2')
  assert.equal(route(), true)
  grid['2,2'].connections = []
  assert.equal(route(), false)
  assert.equal(hasBossRoute(grid, { x: 2, y: 2 }, '2,2'), true)
  grid['2,2'].connections = ['N']
  grid['2,1'].connections = ['S']
  assert.equal(route(), false)
  grid['2,1'] = tile(2, 1, 'WS', 'dungeonObstacle')
  assert.equal(route(), false)
  delete grid['2,2']
  assert.equal(route(), false)
})

for (const success of [true, false]) {
  test('restore external map from an Immer draft: ' + (success ? 'success' : 'failure'), () => {
    let generated, restored
    produce(externalMap(), draft => {
      generated = generate(draft)
    })
    const { run } = generated
    assert.deepEqual(run.snapshot, externalMap())
    produce({ run, rewards }, draft => {
      draft.run.snapshot.playerPos = { x: 1, y: 1 }
      draft.run.snapshot.marketOffers['4,-2'].boughtIds.push('new')
      restored = restoreDungeon(draft.run, success, draft.rewards)
    })
    const expected = externalMap()
    expected.grid['5,-2'].explored = true
    expected.marketOffers['4,-2'].boughtIds.push('new')
    assert.deepEqual(restored, {
      ...expected, scene: success ? 'redTowerVictory' : 'redTower', stuckPending: false,
      dungeonRun: null, redTowerVictoryRewards: success ? rewards : null,
    })
    restored.bountyTiles['8,1'].questId = 'changed'
    assert.deepEqual(run.snapshot, externalMap())
    assert.equal(restoreDungeon(run, success).redTowerVictoryRewards, null)
  })
}

test('discard missing, already reached or disconnected external destinations', () => {
  const { run } = generate()
  for (const destination of [null, origin, { x: 8, y: 1 }, { x: 6, y: -1 }]) {
    run.snapshot.destination = destination
    run.snapshot.grid['6,-1'].connections = ['S']
    for (const success of [true, false]) assert.equal(restoreDungeon(run, success).destination, null)
  }
})

test('synthetic CLI reaches all three boss locations and reports both outcomes reproducibly', () => {
  const script = fileURLToPath(new URL('../scripts/inspect-dungeon.mjs', import.meta.url))
  const inspect = seed => JSON.parse(execFileSync(process.execPath, [script, 'all', String(seed)], { encoding: 'utf8' }))
  for (const [seed, key] of [[0, '1,8'], [3, '8,8'], [42, '8,1']]) {
    const report = inspect(seed)
    assert.equal(report.bossKey, key)
    assert.equal(report.boss.before, false)
    assert.equal(report.boss.connected, true)
    assert.equal(report.boss.onBoss, true)
    assert.equal(report.boss.enemy.specialVictoryScript, 'redTowerDungeonSuccess')
    assert.equal(report.success.scene, 'redTowerVictory')
    assert.ok(report.success.redTowerVictoryRewards)
    assert.equal(report.failure.scene, 'redTower')
    assert.equal(report.failure.redTowerVictoryRewards, null)
    if (seed === 42) assert.deepEqual(inspect(seed), report)
  }
})

test('legacy dungeon restores the original boss over a stray bounty without changing the world', () => {
  const { run, grid, sightedCells } = generate()
  const snapshot = structuredClone(run.snapshot)
  const [x, y] = run.bossKey.split(',').map(Number)
  const content = { type: 'monster', bountyQuestId: 'outside' }
  grid[run.bossKey] = { ...tile(x, y, 'W'), content, explored: true }
  grid['1,1'].content = content
  restoreDungeonCells(run, grid, {})
  assert.deepEqual(grid[run.bossKey].content, sightedCells[run.bossKey])
  assert.equal(grid[run.bossKey].explored, false)
  assert.deepEqual(grid['1,1'].content, { type: 'empty' })
  assert.deepEqual(run.snapshot, snapshot)
  const fog = {}
  restoreDungeonCells(run, {}, fog)
  assert.deepEqual(fog, sightedCells)
})

test('new boss rotations draw only distinct damage spells at or below the journey tier', () => {
  for (const tier of [1, 2]) {
    const seen = new Set()
    for (let seed = 1; seed <= 128; seed++) {
      const draw = () => pickBossSpells(tier, resumeRandom(initialRandomState(seed)).random)
      const ids = draw()
      assert.deepEqual(draw(), ids)
      assert.equal(new Set(ids).size, 3)
      for (const id of ids) {
        const spell = SPELL_MAP.get(id)
        assert.equal(spell.effect.type, 'damage')
        seen.add(spell.rarity)
      }
    }
    assert.deepEqual([...seen].sort(), ['common', 'uncommon'].slice(0, tier))
  }
})
