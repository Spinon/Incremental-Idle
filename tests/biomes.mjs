import assert from 'node:assert/strict'
import test from 'node:test'
import { initialRandomState, resumeRandom } from '../src/core/simulation.ts'
import { assertSaveEntry } from '../src/core/saveValidation.ts'
import { BIOME_INFO } from '../src/data/biomes.ts'
import { MONSTERS, monstersForBiome } from '../src/data/monsters.ts'
import { generateQuest } from '../src/formulas/quests.ts'
import { makeDungeonRun } from '../src/modules/scene/dungeon.ts'
import { addSpellTiles, advanceDeck, createJourney } from '../src/modules/world/deck.ts'
import { stableMonsterForTile } from '../src/modules/world/encounters.ts'
import { revealFog } from '../src/modules/world/fog.ts'
import { BIOMES } from '../src/types/map.ts'

const ids = biome => new Set(monstersForBiome(biome).map(m => m.id))
const start = biome => ({ id: 't0', x: 0, y: 0, connections: [...'NSEW'], biome, level: 10, content: { type: 'empty' }, explored: true })
const journey = (biome, seed = 42) => ({
  ...createJourney(seed, 10, biome), grid: { '0,0': start(biome) }, sightedCells: {}, playerPos: { x: 0, y: 0 },
  tilesPlaced: 200, deckAccum: 0, easyTilesRemaining: 5, dungeonRun: null,
})

test('each biome has its own monsters, names and matching escort lists', () => {
  assert.deepEqual([...ids('forest')], ['goblin', 'wolf', 'slime', 'bandit', 'giant_spider'])
  assert.deepEqual([...ids('desert')], ['scorpion', 'sand_serpent', 'mummy', 'vulture', 'fire_djinn'])
  assert.equal(new Set(MONSTERS.map(m => m.id)).size, MONSTERS.length)
  for (const biome of BIOMES) {
    const { arena, places } = BIOME_INFO[biome]
    assert.ok(arena.pt && arena.en)
    assert.equal(places.pt.length, places.en.length)
  }
})

test('the biome changes the tiles and monsters, never the world draws', () => {
  const forest = journey('forest'), desert = journey('desert')
  for (const state of [forest, desert]) {
    advanceDeck(state, 200000, 1, 10, 20)
    addSpellTiles(state, 2, 12)
    addSpellTiles(state, 1, 12, true)
  }
  assert.ok(desert.deck.length > 5 && desert.deck.every(t => t.biome === 'desert'))
  assert.deepEqual(desert.deck.map(t => ({ ...t, biome: 'forest' })), forest.deck)
  assert.deepEqual(desert.worldRng, forest.worldRng)
})

test('desert fog, roads, dungeon and hunts only draw desert monsters', () => {
  const pool = ids('desert')
  const seen = new Set()
  for (let seed = 1; seed <= 40; seed++) {
    const state = journey('desert', seed)
    const { additions } = revealFog(state, 6500, 10)
    for (const { type, monsterType } of Object.values(additions)) {
      if (type === 'monster' || type === 'npcRescue') seen.add(monsterType)
    }
    for (let x = 0; x < 20; x++) assert.ok(pool.has(stableMonsterForTile({ ...start('desert'), x }).id))
    const { random } = resumeRandom(initialRandomState(seed))
    const { run, grid } = makeDungeonRun(state, { x: 0, y: 0 }, 10, 12, random)
    assert.ok(pool.has(run.bossMonsterType))
    assert.ok(Object.values(grid).every(t => t.biome === 'desert'))
    const quest = generateQuest(10, state.grid, state.playerPos, random)
    if (quest?.type === 'bounty_monster') assert.ok(pool.has(quest.objective.monsterType))
    if (quest?.type === 'escort') assert.ok(BIOME_INFO.desert.places.pt.some(name => quest.title.endsWith(name)))
  }
  assert.deepEqual(seen, pool)
})

test('saves accept maps without a biome and reject unknown ones', () => {
  const check = state => assertSaveEntry('incremental-idle-map', JSON.stringify({ version: 2, state }), 2)
  check({})
  for (const biome of BIOMES) check({ biome })
  for (const biome of ['swamp', null, 1]) assert.throws(() => check({ biome }))
})
