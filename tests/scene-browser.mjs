import { revealWithPausedClock } from './paused-clock.mjs'
import assert from 'node:assert/strict'

export async function setup(page, url) {
  await page.clock.install()
  await page.addInitScript(() => {
    if (localStorage['incremental-idle-local-play']) return
    localStorage['incremental-idle-local-play'] = '1'
    const save = (name, state) => {
      localStorage['incremental-idle-' + name] = JSON.stringify({ version: 2, state })
    }
    save('battle', { speed: 0 })
    save('map', { scene: 'map', autoExplore: 'manual' })
  })
  await page.goto(url)
  await page.locator('#hero-panel').waitFor({ state: 'attached' })
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 1200))
  await page.evaluate(async () => {
    const { useMapStore: map } = await import('/src/store/mapStore.ts')
    const { useBattleStore: battle } = await import('/src/store/battleStore.ts')
    const { useQuestStore: quests } = await import('/src/store/questStore.ts')
    const { useUIStore: ui } = await import('/src/store/uiStore.ts')
    const { useSettingsStore: settings } = await import('/src/store/settingsStore.ts')
    const { getHeroDerived } = await import('/src/lib/heroDerived.ts')
    const { grantVictoryRewards } = await import('/src/lib/victoryRewards.ts')
    const { flushLocalSave } = await import('/src/store/save.ts')
    const tile = (x, type, connections = 'WE', y = 0, explored = true) => ({
      id: x + ',' + y, x, y, level: 1, content: { type }, biome: 'forest', connections: [...connections], explored,
    })
    const grid = (...tiles) => Object.fromEntries(tiles.map(t => [t.id, t]))
    const enter = () => {
      map.setState({
        scene: 'redTower', playerPos: { x: 0, y: 0 }, destination: { x: 2, y: 0 },
        grid: grid(tile(0, 'redTower', 'E', 0, false), tile(1, 'empty'), tile(2, 'empty', 'W')),
      })
      if (!map.getState().enterRedTowerDungeon(1)) throw Error('Could not enter')
    }
    const win = () => {
      battle.getState().applyMagicDamage(100000)
      return grantVictoryRewards({ ...getHeroDerived(), dropChance: 0 })
    }
    window.scenes = { map, battle, ui, quests, tile, grid, enter, win, settings, flushLocalSave }
  })
}

async function state(page) {
  return page.evaluate(() => {
    const { map, battle } = window.scenes
    const { playerPos, scene, destination } = map.getState()
    return [scene, playerPos.x, destination?.x ?? null, battle.getState().phase]
  })
}

export async function testSceneTowers(page, url) {
  await setup(page, url)
  await page.evaluate(() => {
    const { map, battle, grid, tile } = window.scenes
    battle.getState().reset()
    map.setState({ scene: 'tower', destination: { x: 4, y: 0 },
      grid: grid(tile(0, 'blueTower', 'E'), tile(1, 'empty'), tile(2, 'empty'),
        tile(3, 'blueTower'), tile(4, 'monster', 'W', 0, false)) })
  })
  await page.getByText(/Teleporte automático em/).waitFor()
  await page.clock.runFor(6050)
  assert.deepEqual(await state(page), ['tower', 3, 4, 'empty'])
  await page.getByText(/Saída automática em/).waitFor()
  await page.clock.runFor(5600)
  assert.deepEqual(await state(page), ['tower', 3, 4, 'empty'])
  await page.clock.runFor(500)
  assert.deepEqual(await state(page), ['map', 4, null, 'idle'])
  const reward = await page.evaluate(() => {
    const { map, battle } = window.scenes
    const id = battle.getState().encounterId
    map.getState().autoExitInterior(1)
    return [id === battle.getState().encounterId, !!battle.getState().encounterReward]
  })
  assert.deepEqual(reward, [true, true])
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => {
    const { map, settings, battle, ui } = window.scenes
    settings.setState({ lang: 'en' })
    battle.getState().reset()
    map.setState({ scene: 'tower', playerPos: { x: 0, y: 0 }, destination: { x: 4, y: 0 } })
    ui.getState().setActiveTab('map')
    ui.getState().setShowMiniPlayer(true)
  })
  // Advance the frozen clock past React's Suspense fallback for the map and dock.
  await page.clock.runFor(500)
  await page.locator('#mini-battle-player').getByText(/Teleporting in/).waitFor()
  await page.evaluate(() => window.scenes.ui.getState().pauseSceneAuto())
  await page.clock.runFor(6500)
  assert.deepEqual(await state(page), ['tower', 0, 4, 'empty'])
  await page.evaluate(() => window.scenes.map.getState().exitBlueTower())
  assert.deepEqual(await state(page), ['map', 1, 4, 'idle'])
}

export async function testSceneControls(page, url) {
  await page.setViewportSize({ width: 320, height: 640 })
  await setup(page, url)
  await page.evaluate(() => {
    const { map, battle, tile, grid } = window.scenes
    battle.getState().reset()
    map.setState({ scene: 'tower', destination: null,
      grid: grid(tile(0, 'blueTower', 'E'), tile(1, 'empty'), tile(2, 'blueTower', 'W')) })
  })
  await page.clock.resume()
  await page.getByRole('button', { name: 'Escolher torre' }).click()
  await page.locator('.ii-map[data-selecting=true]').waitFor()
  await page.getByRole('button', { name: 'Abrir torre azul' }).click()
  await page.locator('.ii-actions button').first().click()
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 800))
  await page.clock.runFor(100)
  assert.deepEqual(await page.evaluate(() => {
    const { blueTowerTeleportSelecting, blueTowerTeleportOrigin } = window.scenes.ui.getState()
    return [blueTowerTeleportSelecting, blueTowerTeleportOrigin]
  }), [false, null])

  await page.evaluate(async () => {
    const { map, battle, tile, grid } = window.scenes
    const { useNotifStore } = await import('/src/store/notifStore.ts')
    battle.getState().reset()
    map.setState({ scene: 'market', playerPos: { x: 0, y: 0 },
      grid: grid(tile(0, 'market', 'E'), tile(1, 'empty', 'W')) })
    useNotifStore.getState().push({ title: 'Aviso', titleEn: 'Notice', body: 'Teste', bodyEn: 'Test', actions: [] })
  })
  await revealWithPausedClock(page, page.locator('.ii-stock'), 'MarketInterior')
  await page.locator('.ii-stock').dispatchEvent('wheel', { deltaY: 120 })
  await page.clock.runFor(6400)
  assert.equal((await state(page))[0], 'market')
  assert.equal(await page.locator('.ii-notifications').count(), 0)
  await page.evaluate(() => window.scenes.map.getState().exitMarket())
  const notice = page.locator('.ii-notifications')
  await notice.getByText('Teste').waitFor()
  await notice.getByText('Teste').dispatchEvent('pointerover', { pointerType: 'touch' })
  await page.clock.runFor(5600)
  assert.equal(await notice.count(), 0)
  console.log('PASS: tower picker cleared, wheel paused market, queued toast resumed and expired')
}

export async function testSceneChain(page, url) {
  await setup(page, url)
  await page.evaluate(() => {
    const { map, battle, tile, grid } = window.scenes
    battle.getState().reset()
    map.setState({ scene: 'market', destination: { x: 5, y: 0 },
      grid: grid(tile(0, 'market', 'E'), tile(1, 'tileMarket'), tile(2, 'blueTower', 'WE', 0, false),
        tile(3, 'redTower'), tile(4, 'empty'), tile(5, 'empty', 'W')) })
    map.getState().exitMarket()
  })
  assert.deepEqual(await state(page), ['tileMarket', 1, 5, 'empty'])
  await page.evaluate(() => window.scenes.map.getState().exitMarket())
  assert.deepEqual(await state(page), ['map', 2, 5, 'idle'])
  await page.evaluate(() => {
    const { battle } = window.scenes
    battle.getState().applyMagicDamage(100000)
    battle.getState().setSpeed(1)
  })
  await page.clock.runFor(2450)
  assert.deepEqual(await state(page), ['tower', 2, 5, 'over'])
  await page.evaluate(() => window.scenes.map.getState().autoExitInterior(1))
  assert.deepEqual(await state(page), ['redTower', 3, 5, 'empty'])
  await page.evaluate(() => window.scenes.map.getState().returnFromRedTower())
  assert.deepEqual(await state(page), ['map', 4, 5, 'idle'])
}

export async function testSceneBlocked(page, url) {
  await setup(page, url)
  const before = await page.evaluate(() => {
    const { map, enter, battle, tile, grid } = window.scenes
    enter()
    map.setState({ grid: grid(tile(1, 'empty', '', 1)), deck: [], autoExplore: 'full' })
    const incomplete = map.getState().beginRedTowerDungeonFailure(4)
    map.setState({ deck: Array.from({ length: 16 }, (_, i) => tile(i, 'empty', 'E')) })
    battle.getState().setSpeed(1)
    return incomplete
  })
  assert.equal(before, false)
  await page.clock.runFor(450)
  assert.deepEqual(await state(page), ['redTowerBlocked', 1, null, 'empty'])
  await page.getByText('Nenhuma peça pode ser posicionada').waitFor()
  await page.evaluate(() => {
    const { map, ui } = window.scenes
    ui.getState().setActiveTab('party')
    map.getState().goHome()
    map.getState().moveOneStep()
    map.getState().returnFromRedTower()
  })
  await page.clock.runFor(1900)
  assert.deepEqual(await state(page), ['redTowerBlocked', 1, null, 'empty'])
  await page.clock.runFor(850)
  assert.deepEqual(await state(page), ['redTower', 0, 2, 'empty'])
  assert.deepEqual(await page.evaluate(() => {
    const { journey } = window.scenes.map.getState().cycle
    return [journey.redTowersBlocked, journey.redTowersCleared, journey.tilesExplored, journey.dungeonTilesExplored]
  }), [1, 0, 2, 1])
  assert.equal(await page.evaluate(() => window.scenes.map.getState().enterRedTowerDungeon(1)), false)
  await page.evaluate(() => window.scenes.map.getState().returnFromRedTower())
  assert.deepEqual(await state(page), ['map', 1, 2, 'idle'])
}

export async function testSceneBoss(page, url) {
  await setup(page, url)
  const result = await page.evaluate(() => {
    const { map, battle, quests, tile, grid, enter, win } = window.scenes
    const target = { type: 'bounty', targetX: 3, targetY: 1, targetName: 'Outside', targetNameEn: 'Outside',
      monsterType: 'wolf', targetLevel: 99, targetRarity: 'rare', isNpc: false, defeated: false }
    quests.setState({ quests: [
      { id: 'hunt', status: 'active', objective: target },
      { id: 'delivery', status: 'active', objective: { type: 'delivery', targetX: 2, targetY: 1, reached: false } },
      { id: 'area', status: 'active', objective: { type: 'extermination', centerX: 2, centerY: 1, radius: 5, killed: 0, required: 3 } },
    ] })
    map.getState().registerBountyTile('hunt', target)
    enter()
    const { dungeonRun, sightedCells } = map.getState()
    const boss = { ...tile(3, 'dungeonEvent', 'W', 1, false), content: sightedCells[dungeonRun.bossKey] }
    map.setState({ grid: grid(tile(1, 'empty', 'E', 1), tile(2, 'empty', 'WE', 1, false), boss),
      dungeonRun: { ...dungeonRun, bossKey: '3,1' }, sightedCells: {}, destination: { x: 3, y: 1 },
      deck: Array.from({ length: 16 }, (_, i) => tile(i, 'empty', 'E')), autoExplore: 'full' })
    map.getState().tickMap(200, 1, 4, 100, 1)
    const condition = [map.getState().canAutoPlace(), map.getState().beginRedTowerDungeonFailure(4),
      Object.keys(map.getState().bountyTiles).length, map.getState().grid['3,1'].content.type]
    win()
    map.getState().moveOneStep()
    win()
    map.getState().moveOneStep()
    const fight = battle.getState()
    battle.getState().applyMagicDamage(100000)
    battle.getState().setSpeed(1)
    return [condition, fight.enemy.monsterVariant, fight.activeEnemyQuestId]
  })
  assert.deepEqual(result, [[false, false, 0, 'dungeonEvent'], 'boss', null])
  await page.clock.runFor(2400)
  assert.deepEqual(await state(page), ['redTowerVictory', 0, 2, 'over'])
  const summary = await page.evaluate(() => {
    const { map, quests, flushLocalSave, battle } = window.scenes
    const before = map.getState()
    before.moveOneStep()
    before.setDestination(1, 0)
    before.goHome()
    before.exitBlueTower()
    before.exitMarket()
    battle.getState().setSpeed(0)
    flushLocalSave()
    return [!!before.redTowerVictoryRewards, before.grid['0,0'].explored, before.bountyTiles['3,1'].questId,
      quests.getState().quests.map(q => q.status), quests.getState().quests[2].objective.killed]
  })
  assert.deepEqual(summary, [true, true, 'hunt', ['active', 'active', 'active'], 0])
  const cycle = await page.evaluate(() => window.scenes.map.getState().cycle)
  const { journey } = cycle
  assert.deepEqual([journey.redTowersCleared, journey.redTowersBlocked, journey.bossesDefeated,
    journey.victories, journey.tilesExplored, journey.dungeonTilesExplored], [1, 0, 1, 3, 4, 3])
  assert.deepEqual(await state(page), ['redTowerVictory', 0, 2, 'over'])
  await page.evaluate(() => { localStorage['incremental-idle-last-active-at'] = String(Date.now() - 60000) })
  await page.reload()
  const accept = page.getByRole('button', { name: 'Usar progresso' })
  await accept.waitFor()
  await accept.dispatchEvent('click')
  await page.getByText('Torre Vermelha conquistada', { exact: true }).first().waitFor()
  const restored = await page.evaluate(async () => {
    const { useMapStore: map } = await import('/src/store/mapStore.ts')
    const { scene, playerPos, redTowerVictoryRewards } = map.getState()
    map.getState().returnFromRedTower()
    return [scene, playerPos.x, !!redTowerVictoryRewards, map.getState().scene, map.getState().playerPos.x]
  })
  assert.deepEqual(restored, ['redTowerVictory', 0, true, 'map', 1])
  assert.deepEqual(await page.evaluate(async () =>
    (await import('/src/store/mapStore.ts')).useMapStore.getState().cycle), cycle)
}
