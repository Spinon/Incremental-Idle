import assert from 'node:assert/strict'
import { setup } from './scene-browser.mjs'

export async function testPartyMovement(page, url) {
  await setup(page, url)
  const result = await page.evaluate(async () => {
    const { map, battle, quests, tile, grid, win } = window.scenes
    const { useHeroStore: hero } = await import('/src/store/heroStore.ts')
    const quest = (id, objective) => ({
      id, objective, status: 'active', difficulty: 'easy', title: id, titleEn: id, rewards: { xp: 1, gold: 7 },
    })
    const check = (method, scene, from, to, action) => {
      battle.getState().reset()
      map.setState({ scene, grid: grid(tile(0, from, 'E'), tile(1, to, 'W')), playerPos: { x: 0, y: 0 },
        destination: { x: 1, y: 0 }, interiorEntryFrom: null, blueTowerEntryFrom: null })
      quests.setState({ quests: ['delivery', 'escort'].map(type =>
        quest(method + type, { type, targetX: 1, targetY: 0, reached: false })) })
      const before = hero.getState().gold
      action(map.getState())
      if (quests.getState().quests.some(q => q.status !== 'completed')) throw Error(method + ' missed arrival')
      quests.getState().applyEvent({ type: 'arrival', x: 1, y: 0 })
      return [method, map.getState().playerPos.x, hero.getState().gold - before, ...quests.getState().quests.map(q => q.status)]
    }
    const moves = [
      check('step', 'map', 'empty', 'empty', m => m.moveOneStep()),
      check('market', 'market', 'market', 'empty', m => m.exitMarket()),
      check('tileMarket', 'tileMarket', 'tileMarket', 'empty', m => m.exitMarket()),
      check('blue', 'tower', 'blueTower', 'empty', m => m.exitBlueTower()),
      check('red', 'redTower', 'redTower', 'empty', m => m.returnFromRedTower()),
      check('spell', 'map', 'empty', 'empty', m => m.teleportBySpell(2, 'explored')),
      check('tower', 'tower', 'blueTower', 'blueTower', m => m.teleportToBlueTower(1, 0)),
    ]
    battle.getState().reset()
    const target = { type: 'bounty', targetX: 1, targetY: 0, targetName: 'X', targetNameEn: 'X',
      monsterType: 'bandit', targetLevel: 1, targetRarity: 'normal', isNpc: true, defeated: false }
    quests.setState({ quests: [quest('hunt', target)] })
    map.setState({ grid: grid(tile(0, 'empty', 'E'), tile(1, 'monster', 'W', 0, false)),
      scene: 'map', playerPos: { x: 0, y: 0 }, destination: { x: 1, y: 0 } })
    map.getState().moveOneStep()
    const id = battle.getState().activeEnemyQuestId
    win()
    return { moves, hunt: [id, quests.getState().quests[0].status,
      !!map.getState().grid['1,0'].content.bountyQuestId, !!map.getState().bountyTiles['1,0']] }
  })
  for (const [method, ...values] of result.moves) assert.deepEqual(values, [1, 14, 'completed', 'completed'], method)
  assert.deepEqual(result.hunt, ['hunt', 'completed', false, false])
  console.log('PASS: PARTY arrivals across interiors, walking, spell and tower; bounty released on victory')
}

export async function testPartyJourney(page, url) {
  await setup(page, url)
  const result = await page.evaluate(async () => {
    const { map, battle, quests, enter, tile, grid } = window.scenes
    const { usePartyStore: party } = await import('/src/store/partyStore.ts')
    const member = () => party.getState().knownNpcs[0]
    const pos = () => ({ ...member().explorerPos })
    const results = []
    map.setState({ playerPos: { x: 7, y: 3 } })
    party.getState().assignToSlot('slot_2', member().id)
    results.push(pos())
    const active = [{ id: 'delivery', status: 'active', objective: { type: 'delivery', targetX: 2, targetY: 1, reached: false } },
      { id: 'collection', status: 'active', objective: { type: 'collection', monsterType: null, required: 2, collected: 0 } },
      { id: 'old', status: 'completed', objective: { type: 'escort', reached: true } }]
    quests.setState({ quests: active })
    for (const success of [false, true]) {
      battle.getState().reset()
      enter()
      results.push(pos())
      map.setState({ grid: grid(tile(1, 'empty', 'E', 1), tile(2, 'empty', 'W', 1)), destination: { x: 2, y: 1 } })
      map.getState().moveOneStep()
      battle.getState().reset()
      if (!success) map.setState({ scene: 'redTowerBlocked' })
      map.getState().completeRedTowerDungeon(success)
      results.push(pos(), ...quests.getState().quests.map(q => q.status))
    }
    party.getState().resetExplorerPositions({ x: 8, y: 6 })
    map.getState().resetMap(5)
    results.push(pos(), ...quests.getState().quests.map(q => q.status))
    return results
  })
  const restored = [{ x: 1, y: 1 }, { x: 0, y: 0 }, 'active', 'active', 'completed']
  assert.deepEqual(result, [{ x: 7, y: 3 }, ...restored, ...restored, { x: 0, y: 0 }, 'failed', 'failed', 'completed'])
  console.log('PASS: PARTY dungeon entry and both returns, journey reset fails all active quests only')
}

export async function testPartyReplay(page, url) {
  await setup(page, url)
  await page.evaluate(async () => {
    const { map, battle, tile, grid, flushLocalSave } = window.scenes
    const { usePartyStore: party } = await import('/src/store/partyStore.ts')
    const { initialRandomState } = await import('/src/core/simulation.ts')
    battle.getState().reset()
    const target = tile(1, 'monster', 'W')
    target.content.monsterType = 'wolf'
    map.setState({ grid: grid(tile(0, 'empty', 'E'), target), playerPos: { x: 0, y: 0 }, destination: null })
    party.getState().assignToSlot('slot_2', party.getState().knownNpcs[0].id)
    party.setState({ partyRng: initialRandomState(42) })
    flushLocalSave()
  })
  const simulate = () => page.evaluate(async () => {
    const { usePartyStore: party } = await import('/src/store/partyStore.ts')
    const { useHeroStore: hero } = await import('/src/store/heroStore.ts')
    const { useMapStore: map } = await import('/src/store/mapStore.ts')
    const { useBattleStore: battle } = await import('/src/store/battleStore.ts')
    const before = [map.getState().worldRng, battle.getState().combatRng]
    const gold = hero.getState().gold
    for (let i = 0; i < 45; i++) party.getState().simulateExplorersAfterPlayerVictory()
    const { partyRng, fightLog, knownNpcs } = party.getState()
    const { explorerPos, explorerWins, explorerLosses } = knownNpcs[0]
    return { partyRng, logs: fightLog.map(({ createdAt, ...log }) => log), explorerPos, explorerWins, explorerLosses,
      stats: map.getState().cycle.journey,
      gold: hero.getState().gold - gold, isolated: before[0] === map.getState().worldRng && before[1] === battle.getState().combatRng }
  })
  const saved = await page.evaluate(() => ({ ...localStorage }))
  const first = await simulate()
  assert.equal(first.isolated, true)
  assert.equal(first.logs.length, 40)
  assert.equal(first.explorerWins + first.explorerLosses, 45)
  assert.equal(first.stats.explorerVictories, first.explorerWins)
  assert.equal(first.stats.explorerDefeats, first.explorerLosses)
  assert.equal(first.stats.victories, 0)
  assert.ok(first.explorerWins > 0 && first.explorerLosses > 0)
  assert.equal(first.gold, first.explorerWins * 23)
  assert.equal(new Set(first.logs.map(l => l.id)).size, 40)
  await page.addInitScript(snapshot => {
    localStorage.clear()
    for (const [key, value] of Object.entries(snapshot)) localStorage.setItem(key, value)
  }, saved)
  await page.reload()
  await page.locator('#hero-panel').waitFor({ state: 'attached' })
  assert.deepEqual(await simulate(), first)
  console.log('PASS: PARTY 45 explorer rolls replayed after reload; rewards, log cap and RNG isolation')
}

export async function testPartyOffline(page, url) {
  await setup(page, url)
  await page.evaluate(async () => {
    const { map, battle, tile, grid, flushLocalSave } = window.scenes
    const { usePartyStore: party } = await import('/src/store/partyStore.ts')
    battle.getState().reset()
    const target = tile(1, 'monster', 'W')
    target.content.monsterType = 'wolf'
    map.setState({ grid: grid(tile(0, 'empty', 'E'), target), playerPos: { x: 0, y: 0 }, destination: null })
    party.getState().assignToSlot('slot_2', party.getState().knownNpcs[0].id)
    map.getState().processMarketExitTile()
    battle.getState().applyMagicDamage(100000)
    flushLocalSave()
    const saved = JSON.parse(localStorage['incremental-idle-party'])
    delete saved.state.partyRng
    delete saved.state.knownNpcs[0].explorerPos
    delete saved.state.knownNpcs[0].explorerWins
    delete saved.state.knownNpcs[0].explorerLosses
    sessionStorage.oldGroup = JSON.stringify(saved)
  })
  await page.addInitScript(() => {
    if (!sessionStorage.oldGroup) return
    localStorage['incremental-idle-party'] = sessionStorage.oldGroup
    delete sessionStorage.oldGroup
    localStorage['incremental-idle-last-active-at'] = String(Date.now() - 60000)
  })
  await page.reload()
  const accept = page.getByRole('button', { name: 'Usar progresso' })
  await accept.waitFor()
  const persisted = () => page.evaluate(() => JSON.parse(localStorage['incremental-idle-party']).state)
  const before = await persisted()
  assert.equal(before.partyRng, undefined)
  assert.equal(before.fightLog.length, 0)
  const preview = await page.evaluate(async () => {
    const { usePartyStore } = await import('/src/store/partyStore.ts')
    const { partyRng, fightLog } = usePartyStore.getState()
    return { partyRng, fightLog }
  })
  assert.ok(preview.fightLog.length > 0 && preview.fightLog.length < 40)
  await accept.evaluate(button => button.click())
  await page.locator('#hero-panel').waitFor({ state: 'attached' })
  const after = await persisted()
  assert.equal(after.partyRng.length, 4)
  assert.deepEqual(after.partyRng, preview.partyRng)
  assert.deepEqual(after.fightLog, preview.fightLog)
  assert.equal(after.knownNpcs[0].explorerWins + after.knownNpcs[0].explorerLosses, preview.fightLog.length)
  assert.deepEqual(after.knownNpcs[0].explorerPos, { x: 1, y: 0 })
  await page.reload()
  await page.locator('#hero-panel').waitFor({ state: 'attached' })
  assert.deepEqual(await persisted(), after)
  console.log('PASS: legacy PARTY normalized inside the preview; offline log and cursor committed once')
}
