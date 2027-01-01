import assert from 'node:assert/strict'
import test from 'node:test'
import { assertSaveEntry } from '../src/core/saveValidation.ts'
import { autoTileLimit, restoreAutoGap } from '../src/modules/world/exploration.ts'
import { quotePurchase, tileMarketPrice } from '../src/modules/loot/market.ts'

test('automation limits preserve legacy choices and reject ambiguous save settings', () => {
  assert.equal(restoreAutoGap(undefined), 0)
  assert.equal(restoreAutoGap(undefined, true), null)
  assert.equal(restoreAutoGap(undefined, false), 0)
  assert.equal(restoreAutoGap(0, true), 0)
  assert.equal(autoTileLimit(60, 2), 62)
  assert.equal(autoTileLimit(60, null), undefined)
  const check = (key, state) => assertSaveEntry('incremental-idle-' + key, JSON.stringify({ version: 2, state }), 2)
  for (const autoLevelGap of [0, 1, 2, 3, 4, null]) check('map', { autoLevelGap })
  for (const autoLevelGap of [-1, 1.1, 5, '1', true]) assert.throws(() => check('map', { autoLevelGap }))
  assert.throws(() => check('inventory', { autoSell: { overflow: 'false' } }))
})

test('tile quotes preserve early prices and use linear growth beyond level 20', () => {
  for (const [level, price] of [[1, 343], [20, 5150], [21, 5395], [60, 14950], [85, 21075]]) {
    const tile = { id: 'a', connections: ['E'], level, price: 34150 }
    assert.equal(tileMarketPrice(tile), price)
    assert.equal(quotePurchase({ tiles: [tile] }, 'a', price, 1).price, price)
    assert.equal(quotePurchase({ tiles: [tile] }, 'a', price - 1, 1), null)
  }
})
import { createJourney, addSpellTiles, advanceDeck, tileGenerationIntervalMs } from '../src/modules/world/deck.ts'
import { processTileEntry, reopenEncounter } from '../src/modules/world/encounters.ts'
import { availableRules, generateContent, revealFog } from '../src/modules/world/fog.ts'

function fixture(seed = 42) {
  return {
    ...createJourney(seed, 10), playerPos: { x: 0, y: 0 }, scene: 'map',
    pendingXp: 0, pendingNpcRecruit: null, bountyTiles: {}, blueTowerBossPending: {},
    grid: {}, sightedCells: {}, tilesPlaced: 200, deckAccum: 0, easyTilesRemaining: 5, dungeonRun: null,
  }
}

function reveal(state, level = 10) {
  const { additions, removed } = revealFog(state, 6500, level)
  for (const key of removed) delete state.sightedCells[key]
  Object.assign(state.sightedCells, additions)
  return removed
}

test('fog is repeatable across save/load and independent of deck draws and reveal order', () => {
  const left = fixture(), right = fixture()
  reveal(left)
  right.playerPos.x = 10
  reveal(right)
  right.playerPos.x = 0
  reveal(right)
  for (const [key, content] of Object.entries(left.sightedCells)) assert.deepEqual(right.sightedCells[key], content)
  assert.deepEqual(left.worldRng, fixture().worldRng)
  const restored = JSON.parse(JSON.stringify(left))
  restored.playerPos.x = left.playerPos.x = 35
  reveal(restored)
  reveal(left)
  assert.deepEqual(restored, left)
  assert.notDeepEqual(fixture(43).deck, fixture().deck)
})

test('pruning removes distant empty cells without rerolling specials or legacy overrides', () => {
  const state = fixture()
  state.tilesPlaced = 199
  reveal(state)
  const specials = Object.keys(state.sightedCells).filter(key => state.sightedCells[key].type !== 'empty')
  assert.ok(specials.length > 0)
  state.sightedCells[specials[0]] = { type: 'empty' }
  const first = structuredClone(state.sightedCells)
  let pruned = 0
  for (let i = 1; i <= 6; i++) {
    state.playerPos.x = i * 50
    pruned += reveal(state).length
  }
  assert.ok(pruned > 3000)
  for (const key of specials) assert.deepEqual(state.sightedCells[key], first[key])
  state.playerPos.x = 0
  state.tilesPlaced = 250
  reveal(state, 99)
  for (const [key, content] of Object.entries(first)) assert.deepEqual(state.sightedCells[key], content)
})

test('first reveal applies 5% chance and rescue eligibility at 200, never earlier', () => {
  assert.equal(availableRules(199).some(r => r.type === 'npcRescue'), false)
  assert.equal(availableRules(200).some(r => r.type === 'npcRescue'), true)
  assert.deepEqual(generateContent(10, 200, 'forest', () => 0.05), { type: 'empty' })
  const roll = n => {
    const draws = [0.049, 67 / 104]
    return generateContent(10, n, 'forest', () => draws.shift() ?? 0.4)
  }
  assert.notEqual(roll(199).type, 'npcRescue')
  assert.equal(roll(200).type, 'npcRescue')
  assert.deepEqual(roll(200), roll(200))
})

test('dungeon reveal respects the bounds and does not replace its scripted boss or walls', () => {
  const state = fixture()
  state.dungeonRun = { bossKey: '8,8' }
  state.sightedCells['8,8'] = { type: 'dungeonEvent' }
  state.grid['4,5'] = { content: { type: 'dungeonObstacle' } }
  reveal(state)
  assert.equal(Object.keys(state.sightedCells).length, 99)
  assert.deepEqual(Object.keys(state.sightedCells).filter(k => state.sightedCells[k].type !== 'empty'), ['8,8'])
  assert.equal(state.sightedCells['4,5'], undefined)
})

test('deck resumes across partial intervals, respects capacity and gives five easy draws', () => {
  const full = fixture(), split = fixture()
  const interval = tileGenerationIntervalMs(1, 200)
  advanceDeck(full, interval * 7, 1, 10, 20)
  advanceDeck(split, interval / 2, 1, 10, 20)
  const saved = JSON.parse(JSON.stringify(split))
  advanceDeck(saved, interval * 6.5, 1, 10, 20)
  assert.deepEqual(full, saved)
  assert.deepEqual(full.deck.slice(3, 8).map(t => t.level), [15, 15, 15, 15, 15])
  assert.equal(new Set(full.deck.map(t => t.id)).size, 10)
  advanceDeck(full, 999999, 1, 10, 20)
  assert.deepEqual(full, saved)
  addSpellTiles(full, 2, 25)
  addSpellTiles(full, 2, 12, true)
  assert.equal(full.deck.length, 12)
  assert.ok(full.deck.every(t => t.level < 25 && t.content.type === 'empty'))
})

test('retreat reopens a first encounter without paying exploration twice', () => {
  const state = fixture()
  const tile = { x: 1, y: 1, level: 8, biome: 'forest', content: { type: 'monster' }, explored: false }
  const first = processTileEntry(state, tile).enemy
  assert.ok(first.encounterReward && state.pendingXp > 0)
  reopenEncounter(tile, first.enraged, false)
  state.pendingXp = 0
  const retry = processTileEntry(state, tile).enemy
  assert.ok(retry.encounterReward)
  assert.equal(state.pendingXp, 0)
  assert.equal(processTileEntry(state, tile).enemy.encounterReward, undefined)
})

test('save validation accepts legacy maps and rejects malformed world streams or encounter origins', () => {
  const validate = (store, state) => assertSaveEntry('incremental-idle-' + store, JSON.stringify({ version: 2, state }), 2)
  validate('map', { grid: {} })
  validate('map', fixture())
  for (const fogSeed of [-1, 1.5, 4294967296]) assert.throws(() => validate('map', { fogSeed }))
  for (const worldRng of [null, [1], [0, 0, 0, 0]]) assert.throws(() => validate('map', { worldRng }))
  validate('battle', { encounterOrigin: null })
  assert.throws(() => validate('battle', { encounterOrigin: { x: 3 } }))
})

import { tileScaling } from '../src/modules/world/tileScaling.ts'
import { estimateMonster, buildMonster } from '../src/formulas/monsters.ts'
import { MONSTERS } from '../src/data/monsters.ts'
import { rollEncounterReward } from '../src/modules/loot/encounters.ts'

test('White Tower gates both encounter scales without changing placed tiles or other floors', () => {
  for (const [tilesPlaced, guardianDefeated, biome, count, mult, max] of [
    [199, false, 'forest', 199, 1.95, 3], [200, false, 'forest', 200, 2, 3],
    [201, false, 'forest', 200, 2, 3], [201, true, 'forest', 201, 2, 4],
    [350, false, 'forest', 200, 2, 3], [350, true, 'forest', 350, 2.75, 5],
    [400, false, 'forest', 200, 2, 3], [400, true, 'forest', 400, 3, 5],
    [350, false, 'desert', 350, 2.75, 5],
  ]) {
    const state = Object.freeze({ tilesPlaced, guardianDefeated, biome })
    const scale = tileScaling(state)
    assert.deepEqual([scale.effective, +scale.multiplier.toFixed(2), scale.maxEnraged], [count, mult, max])
    assert.equal(scale.capped, biome === 'forest' && !guardianDefeated && tilesPlaced >= 200)
    const roll = () => 0.5
    const reward = rollEncounterReward('monster', 10, scale.effective, roll)
    assert.deepEqual([reward.gold, reward.xp], [Math.round(95 * mult), Math.round(50 * mult)])
  }
})

test('old journeys keep all tiles and roll the same capped fights as 200, including special encounters', () => {
  const enter = (type, tilesPlaced, guardianDefeated) => {
    const st = { ...fixture(), tilesPlaced, guardianDefeated }
    const { enemy } = processTileEntry(st, { x: 0, y: 0, level: 10, biome: 'forest', content: { type } })
    assert.equal(st.tilesPlaced, tilesPlaced)
    return { enemy, rng: st.worldRng }
  }
  for (const kind of ['empty', 'monster', 'blueTower', 'npcRescue', 'dungeonEvent', 'treasure']) {
    const capped = enter(kind, 350)
    assert.deepEqual(capped, enter(kind, 200, false))
    const unlocked = enter(kind, 350, true)
    assert.equal(unlocked.enemy.tilesPlaced, 350)
    assert.deepEqual(capped.rng, unlocked.rng)
    if (kind === 'blueTower') assert.ok(unlocked.enemy.encounterReward.gold > capped.enemy.encounterReward.gold)
  }
  for (const make of [buildMonster, estimateMonster]) {
    const hp = count => make(MONSTERS[0], 20, 'normal', count, () => 0.5).maxHp
    assert.ok(hp(350) > hp(200))
  }
})

test('regular XP depends on floor position and hero level independently of tile milestones', async () => {
  const { regularXpFactor, regularXpBonus, runTier } = await import('../src/modules/world/tier.ts')
  assert.equal(runTier('forest'), 1)
  assert.equal(runTier('desert'), 2)
  for (const [level, expected] of [[1, 1], [19, 1], [20, .9], [21, .81], [25, .531441],
    [30, .313811], [32, .254187], [33, .25], [99, .25]]) {
    assert.ok(Math.abs(regularXpFactor(1, level) - expected) < 1e-6)
    assert.ok(Math.abs(regularXpFactor(2, level + 20) - 1.5 * expected) < 2e-6)
  }
  assert.equal(regularXpBonus('desert', 39, 1.2), 1.2 * 1.5)
})
