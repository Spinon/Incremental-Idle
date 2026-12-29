import assert from 'node:assert/strict'

async function ready(page) {
  await page.locator('#hero-panel').waitFor({ state: 'attached' })
  await page.evaluate(async () => {
    const { useMapStore: map } = await import('/src/store/mapStore.ts')
    const { useBattleStore: battle } = await import('/src/store/battleStore.ts')
    const { useHeroStore: hero } = await import('/src/store/heroStore.ts')
    const { useSpellStore: spells } = await import('/src/store/spellStore.ts')
    const { grantVictoryRewards } = await import('/src/lib/victoryRewards.ts')
    const { getHeroDerived } = await import('/src/lib/heroDerived.ts')
    const { flushLocalSave } = await import('/src/store/save.ts')
    const settle = () => grantVictoryRewards(getHeroDerived())
    const cell = (x, type, explored = true) => ({
      id: 'test' + x, x, y: 0, level: 1, biome: 'forest', explored,
      connections: x === 0 ? ['E'] : ['W'], content: { type },
    })
    window.world = { map, battle, hero, spells, settle, flushLocalSave, cell }
  })
}

async function setup(page, url, mapState = {}) {
  await page.clock.install()
  await page.addInitScript(mapState => {
    if (localStorage['incremental-idle-local-play']) return
    localStorage['incremental-idle-local-play'] = '1'
    const seed = (key, state) => { localStorage['incremental-idle-' + key] = JSON.stringify({ version: 2, state }) }
    seed('battle', { speed: 0 })
    seed('map', { scene: 'map', autoExplore: 'manual', ...mapState })
  }, mapState)
  await page.goto(url)
  await ready(page)
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 1200))
}

export async function testWorldEscape(page, url) {
  await setup(page, url)
  const result = await page.evaluate(() => {
    const { battle, map, hero, spells, cell, settle, flushLocalSave } = window.world
    const source = cell(0, 'monster', false)
    map.setState({ grid: { '0,0': source, '1,0': cell(1, 'blueTower') } })
    map.getState().processMarketExitTile()
    const before = battle.getState()
    hero.setState({ mana: 100 })
    const { gold, xp } = hero.getState()
    spells.setState({ craftedSpellIds: ['tempus_fortis'] })
    spells.getState().castSpell('tempus_fortis')
    battle.getState().applyMagicDamage(100000)
    const paid = settle()
    flushLocalSave()
    return [!!before.encounterReward, paid, hero.getState().gold === gold, hero.getState().xp === xp,
      hero.getState().mana < 100, spells.getState().cooldowns.tempus_fortis > 0,
      battle.getState().encounterId !== before.encounterId]
  })
  assert.deepEqual(result, [true, false, true, true, true, true, true])
  const read = () => page.evaluate(() => {
    const { map, battle } = window.world
    const { scene, playerPos, grid, pendingXp } = map.getState()
    const { phase, winner, encounterOrigin, encounterReward } = battle.getState()
    return [scene, playerPos, grid['0,0'].explored, pendingXp, phase, winner, encounterOrigin, encounterReward]
  })
  const escaped = ['tower', { x: 1, y: 0 }, false, 0, 'empty', null, null, null]
  assert.deepEqual(await read(), escaped)
  await page.reload()
  await ready(page)
  assert.deepEqual(await read(), escaped)
  const retry = await page.evaluate(() => {
    const { map, battle, cell } = window.world
    map.setState({ scene: 'map', destination: { x: 0, y: 0 } })
    map.getState().moveOneStep()
    const retried = !!battle.getState().encounterReward
    const xp = map.getState().pendingXp
    const source = cell(0, 'npcRescue', false)
    source.content.rescueNpc = { id: 'rescue' }
    map.setState({ grid: { '0,0': source, '1,0': cell(1, 'blueTower') } })
    map.getState().processMarketExitTile()
    const pending = !!map.getState().pendingNpcRecruit
    map.getState().teleportBySpell(1, 'explored')
    return [retried, xp, pending, map.getState().pendingNpcRecruit, map.getState().grid['0,0'].explored,
      map.getState().scene, battle.getState().phase]
  })
  assert.deepEqual(retry, [true, 0, true, null, false, 'tower', 'empty'])
}

export async function testWorldOrigin(page, url) {
  await setup(page, url)
  const { blocked, escaped } = await page.evaluate(() => {
    const { map, battle, hero, spells, cell, settle } = window.world
    const target = { ...cell(1, 'treasure', false), level: 2 }
    map.setState({ grid: { '0,0': cell(0, 'treasure', false), '1,0': target } })
    map.getState().processMarketExitTile()
    battle.getState().applyMagicDamage(1)
    const origin = battle.getState()
    const originXp = map.getState().pendingXp
    hero.setState({ mana: 100 })
    spells.setState({ craftedSpellIds: ['arcanum_unda', 'tempus_lux'] })

    spells.getState().castSpell('arcanum_unda') // No explored destination yet.
    const afterAttempt = battle.getState()
    const blocked = {
      playerPos: map.getState().playerPos,
      phase: afterAttempt.phase,
      origin: afterAttempt.encounterOrigin,
      sameFight: afterAttempt.encounterId === origin.encounterId && afterAttempt.enemy.hp === origin.enemy.hp,
      sourceStillExplored: map.getState().grid['0,0'].explored,
      discoveryXpRetained: originXp > 0 && map.getState().pendingXp === originXp,
    }

    map.setState({ grid: { ...map.getState().grid, '1,0': { ...target, explored: true } } })
    battle.setState({ encounterOrigin: null }) // Legacy save: flee using the pre-teleport position.
    const { gold, xp, mana } = hero.getState()
    spells.getState().castSpell('tempus_lux')
    battle.getState().applyMagicDamage(100000)
    const paid = settle()
    const { scene, playerPos, grid, pendingXp, pendingChests } = map.getState()
    const { phase, winner, encounterId, encounterOrigin, encounterReward } = battle.getState()
    const escaped = {
      scene, playerPos, phase, winner, encounterOrigin, encounterReward, pendingXp, paid,
      fightEnded: encounterId !== origin.encounterId,
      source: grid['0,0'].content.type,
      sourceExplored: grid['0,0'].explored,
      retry: grid['0,0'].retryEncounter,
      chestCount: pendingChests.length,
      rewardsUnchanged: hero.getState().gold === gold && hero.getState().xp === xp,
      manaSpent: hero.getState().mana < mana,
      onCooldown: spells.getState().cooldowns.tempus_lux > 0,
    }
    return { blocked, escaped }
  })
  assert.deepEqual(blocked, {
    playerPos: { x: 0, y: 0 }, phase: 'idle', origin: { x: 0, y: 0 },
    sameFight: true, sourceStillExplored: true, discoveryXpRetained: true,
  }, 'a spell without a destination must leave the source encounter active')
  assert.deepEqual(escaped, {
    scene: 'map', playerPos: { x: 1, y: 0 }, phase: 'empty', winner: null,
    encounterOrigin: null, encounterReward: null, pendingXp: 0, paid: false, fightEnded: true,
    source: 'treasure', sourceExplored: false, retry: true, chestCount: 0,
    rewardsUnchanged: true, manaSpent: true, onCooldown: true,
  }, 'a successful teleport must flee before the destination encounter starts')

  const victories = () => page.evaluate(() => {
    const { journey, existence, lifetime } = window.world.map.getState().cycle
    return [journey.victories, existence.victories, lifetime.victories]
  })
  const expectedVictories = (await victories()).map(count => count + 1)
  const victory = await page.evaluate(() => {
    const { map, battle, settle, flushLocalSave } = window.world
    map.getState().processMarketExitTile() // Same tile entry used by the next game-loop tick.
    const { phase, encounterOrigin, enemy } = battle.getState()
    battle.getState().applyMagicDamage(100000)
    const paid = [settle(), settle()]
    flushLocalSave()
    return { phase, encounterOrigin, enemyLevel: enemy.level, paid }
  })
  assert.deepEqual(victory, {
    phase: 'idle', encounterOrigin: { x: 1, y: 0 }, enemyLevel: 2, paid: [true, false],
  }, 'the destination starts and settles its own encounter')
  assert.deepEqual(await victories(), expectedVictories, 'duplicate settlement counts only one hero victory')

  const readChests = () => page.evaluate(() => {
    const { map } = window.world
    const { grid, playerPos, pendingChests } = map.getState()
    return [playerPos, grid['0,0'].content.type, grid['0,0'].explored, grid['0,0'].retryEncounter,
      grid['1,0'].content.type, pendingChests.map(chest => chest.level)]
  })
  const destinationPaid = [{ x: 1, y: 0 }, 'treasure', false, true, 'empty', [2]]
  assert.deepEqual(await readChests(), destinationPaid, 'only the destination chest is paid')
  await page.reload()
  await ready(page)
  assert.deepEqual(await readChests(), destinationPaid, 'only the destination chest stays paid after reload')
  const retry = await page.evaluate(() => {
    const { map, battle, settle } = window.world
    const duplicate = settle()
    battle.getState().reset()
    map.getState().setDestination(0, 0)
    map.getState().moveOneStep()
    const { phase, encounterOrigin, enemy } = battle.getState()
    return [duplicate, phase, encounterOrigin, enemy.monsterVariant, map.getState().pendingXp]
  })
  assert.deepEqual(retry, [false, 'idle', { x: 0, y: 0 }, 'golden', 0],
    'the origin can be retried after reload without awarding discovery XP again')
  assert.deepEqual(await page.evaluate(() => {
    const { journey } = window.world.map.getState().cycle
    return [journey.tilesExplored, journey.escapes, journey.victories]
  }), [1, 1, 1], 'returning to the origin is not a second discovery')
  assert.deepEqual(await victories(), expectedVictories, 'reload and retry must not count the victory again')
}

export async function testAutoGap(page, url) {
  await setup(page, url, { autoExplore: 'full', riskMode: true })
  const result = await page.evaluate(() => {
    const { map, cell, flushLocalSave } = window.world
    const current = map.getState
    const old = current().autoLevelGap
    const origin = cell(0, 'empty')
    map.setState({ grid: { '0,0': origin }, deck: [{ ...cell(1, 'empty'), level: 12 }] })
    current().setAutoLevelGap(1)
    const blocked = [current().tryAutoPlace(10), current().canAutoPlace(), current().deck.length]
    current().setAutoLevelGap(2)
    const placed = current().tryAutoPlace(10)
    current().setAutoLevelGap(0)
    current().moveOneStep(10)
    const stopped = current().playerPos.x
    const middle = { ...cell(1, 'empty'), connections: ['W', 'E'] }
    map.setState({ grid: { '0,0': origin, '1,0': middle, '2,0': { ...cell(2, 'empty', false), level: 12 } } })
    current().setAutoLevelGap(2)
    current().moveOneStep(10)
    const target = current().destination?.x
    current().setAutoLevelGap(1)
    const cleared = current().destination === null
    current().setDestination(2, 0)
    current().setAutoLevelGap(0)
    current().moveOneStep(10)
    const manual = current().playerPos.x
    current().setAutoLevelGap(3)
    current().resetMap(10)
    flushLocalSave()
    return { old, blocked, placed, stopped, target, cleared, manual }
  })
  assert.deepEqual(result, { old: null, blocked: [false, true, 1], placed: true, stopped: 0,
    target: 2, cleared: true, manual: 2 })
  await page.reload()
  await ready(page)
  assert.equal(await page.evaluate(() => window.world.map.getState().autoLevelGap), 3)
}

export async function testWorldPlacement(page, url) {
  await setup(page, url)
  const result = await page.evaluate(() => {
    const { map, cell } = window.world
    const tile = cell(1, 'market')
    map.setState({ deck: [tile], sightedCells: { '1,0': { type: 'redTower' } } })
    const before = map.getState().worldRng
    const initial = structuredClone(map.getState().cycle)
    const invalid = map.getState().placeTile(tile.id, 0, 1)
    const valid = map.getState().placeTile(tile.id, 1, 0)
    const { worldRng, grid, deck, sightedCells } = map.getState()
    const beforeReset = structuredClone(map.getState().cycle)
    map.getState().resetMap(12)
    const restarted = structuredClone(map.getState().cycle)
    map.getState().tickMap(60000, 1, 5, 100, 12)
    const reset = map.getState()
    map.getState().tickMap(60000, 1, 5, 100, 12)
    const full = map.getState()
    map.getState().tickMap(60000, 1, 5, 100, 12)
    const unchanged = full === map.getState()
    map.getState().tickMap(0, 1, 5, 6500, 12)
    const expanded = Object.keys(map.getState().sightedCells).length
    const placed = map.getState().tryAutoPlace(12)
    return { initial, beforeReset, restarted, placement: [unchanged, full.deck.length, expanded, placed, invalid, valid,
      grid['1,0'].content.type, deck.length, '1,0' in sightedCells, worldRng === before,
      reset.deck.map(t => t.level), Object.keys(reset.sightedCells).length] }
  })
  const { initial, beforeReset, restarted, placement } = result
  assert.deepEqual(placement, [true, 5, 1224, true, false, true, 'redTower', 0, false, true, [7, 7, 7, 7], 120])
  assert.equal(beforeReset.journey.tilesPlaced, initial.journey.tilesPlaced + 1, 'only valid placement counts')
  assert.deepEqual(restarted.journey, initial.journey, 'manual reset clears the journey')
  assert.deepEqual(await page.evaluate(async () => {
    const { useSpellStore: spells } = await import('/src/store/spellStore.ts')
    const { useMapStore: map } = await import('/src/store/mapStore.ts')
    const craft = () => spells.getState().createSpellFromWords('ignis', 'sagitta')
    spells.setState({ earnedWordIds: ['ignis', 'sagitta'], wordSand: 0, craftedSpellIds: [] })
    const denied = craft()
    spells.getState().addWordSand(1000000)
    return [denied, craft(), craft(), map.getState().cycle.journey.spellsCreated]
  }), [false, true, true, 1], 'denied and repeated crafts never count twice')
  for (const scope of ['existence', 'lifetime']) {
    assert.equal(beforeReset[scope].tilesPlaced, initial[scope].tilesPlaced + 1)
    assert.equal(restarted[scope].tilesPlaced, beforeReset[scope].tilesPlaced)
    assert.equal(restarted[scope].journeysEnded, initial[scope].journeysEnded + 1)
    assert.equal(restarted[scope].manualResets, initial[scope].manualResets + 1)
    assert.equal(restarted[scope].stuckResets, initial[scope].stuckResets)
    assert.equal(restarted[scope].defeats, initial[scope].defeats)
  }
}

export async function testBiome(page, url) {
  await setup(page, url)
  const read = () => page.evaluate(() => {
    const { biome, grid, deck } = window.world.map.getState()
    return [biome, grid['0,0'].biome, ...new Set(deck.map(tile => tile.biome))]
  })
  // The interface asks for the open biome on the root element.
  const theme = biome => page.waitForFunction(biome => document.documentElement.dataset.uiBiome === biome, biome)
  assert.deepEqual(await read(), ['forest', 'forest', 'forest'])
  await theme('forest')
  const offer = await page.evaluate(async () => {
    const { map, flushLocalSave } = window.world
    map.getState().resetMap(10, 'desert')
    map.setState({ scene: 'tileMarket' })
    const { tileStock } = await import('/src/lib/visitMarket.ts')
    const biomes = tileStock().tiles.map(tile => tile.biome)
    map.setState({ scene: 'map' })
    flushLocalSave()
    return biomes
  })
  assert.deepEqual(offer, Array(4).fill('desert'))
  await page.reload()
  await ready(page)
  assert.deepEqual(await read(), ['desert', 'desert', 'desert'])
  assert.equal(await page.locator('.arena-bg--desert .ii-arena-title').count(), 1)
  await theme('desert')
  // A theme only overrides tokens, and a later rule for the biome wins in both modes.
  const accent = await page.evaluate(() => {
    const style = document.createElement('style')
    style.textContent = ':root[data-ui-biome=desert], :root.dark[data-ui-biome=desert] { --ii-gold: #123456 }'
    document.head.append(style)
    const read = () => getComputedStyle(document.querySelector('.ii-shell')).getPropertyValue('--ii-gold').trim()
    const themed = read()
    document.documentElement.classList.toggle('dark')
    const other = read()
    document.documentElement.classList.toggle('dark')
    style.remove()
    return [themed, other, read() !== themed]
  })
  assert.deepEqual(accent, ['#123456', '#123456', true])
  // An older map has no biome. It must not inherit the one that was open.
  const legacy = await page.evaluate(() => {
    const { map } = window.world
    const { biome, ...old } = JSON.parse(JSON.stringify(map.getState()))
    return map.persist.getOptions().merge(old, map.getState()).biome
  })
  assert.equal(legacy, 'forest')
  // Defeat always goes back to the forest.
  await page.evaluate(() => {
    const { map } = window.world
    map.getState().handleDefeat()
    map.getState().resetMap(10)
  })
  assert.deepEqual(await read(), ['forest', 'forest', 'forest'])
  await theme('forest')
  console.log('PASS: biome journey, tile market, reload, older saves, defeat and interface theme')
}

export async function testWhiteTower(page, url) {
  await setup(page, url)
  const button = name => page.locator('.ii-white').getByRole('button', { name, exact: true })
  const read = () => page.evaluate(() => {
    const { biome, scene, playerPos, floors, guardianDefeated, tilesPlaced } = window.world.map.getState()
    return { biome, scene, playerPos, floors: Object.keys(floors), guardianDefeated, tilesPlaced }
  })
  await page.evaluate(() => {
    const { map, hero, cell, flushLocalSave } = window.world
    const quest = { id: 'far', status: 'active', biome: 'forest', type: 'delivery', difficulty: 'easy', tileLevel: 1,
      title: 'Entrega', titleEn: 'Delivery', description: '', descriptionEn: '', rewards: { xp: 1, gold: 1 },
      objective: { type: 'delivery', targetX: 0, targetY: 0, reached: false } }
    hero.setState({ level: 10, attributes: { ...hero.getState().attributes, forca: 200, vitalidade: 200 } })
    map.setState({ tilesPlaced: 200, playerPos: { x: 0, y: 0 },
      grid: { '0,0': cell(0, 'empty'), '1,0': cell(1, 'whiteTower', false) } })
    return import('/src/store/questStore.ts').then(({ useQuestStore }) => {
      useQuestStore.setState({ quests: [quest] })
      map.getState().setDestination(1, 0)
      map.getState().moveOneStep()
      flushLocalSave()
    })
  })
  assert.deepEqual(await read(), { biome: 'forest', scene: 'whiteTower', playerPos: { x: 1, y: 0 }, floors: [],
    guardianDefeated: false, tilesPlaced: 200 })
  // React reveals the lazy room on a timer, and the clock is paused.
  await page.clock.runFor(400)
  // The tower is closed: neither the store nor the room can skip the guardian.
  await button('Enfrentar').waitFor()
  assert.equal(await button('Subir').count(), 0)
  assert.equal(await page.evaluate(() => window.world.map.getState().travelFloor(10)), false)

  await button('Enfrentar').click()
  const fight = await page.evaluate(() => {
    const { battle, map, settle } = window.world
    const { enemy } = battle.getState()
    battle.getState().simulateBattle()
    // The fight stops at each guardian blow. testGuardianTrial covers the screen.
    while (battle.getState().trial) {
      battle.getState().runTrial(true)
      for (let i = 0; i < 3; i++) battle.getState().breakTarget(i)
      battle.getState().tickTrial(900)
      battle.getState().simulateBattle()
    }
    settle()
    map.getState().activatePendingBlueTower()
    return [enemy.monsterType, enemy.level, enemy.monsterVariant, battle.getState().winner]
  })
  assert.deepEqual(fight, ['white_guardian', 13, 'boss', 'player'])
  assert.deepEqual(await read(), { biome: 'forest', scene: 'whiteTower', playerPos: { x: 1, y: 0 }, floors: [],
    guardianDefeated: true, tilesPlaced: 200 })
  const forest = await page.evaluate(() => JSON.stringify(window.world.map.getState().grid))

  await button('Subir').click()
  const arrived = { biome: 'desert', scene: 'whiteTower', playerPos: { x: 0, y: -1 }, floors: ['forest'],
    guardianDefeated: true, tilesPlaced: 200 }
  assert.deepEqual(await read(), arrived)
  await page.evaluate(() => window.world.flushLocalSave())
  await page.reload()
  await ready(page)
  assert.deepEqual(await read(), arrived)

  await page.clock.runFor(400)
  // Leaving starts the desert at (0,0), the target of the forest quest.
  await button('Sair').click()
  const desert = await page.evaluate(async () => {
    const { map, battle } = window.world
    const { useQuestStore } = await import('/src/store/questStore.ts')
    const { monstersForBiome } = await import('/src/data/monsters.ts')
    const ids = monstersForBiome('desert').map(m => m.id)
    return [map.getState().scene, map.getState().playerPos, ids.includes(battle.getState().enemy.monsterType),
      useQuestStore.getState().quests[0].status]
  })
  assert.deepEqual(desert, ['map', { x: 0, y: 0 }, true, 'active'])

  // Back down, the forest is exactly as it was and the passage stays open.
  await page.evaluate(() => {
    const { map, battle } = window.world
    battle.getState().reset()
    map.getState().setDestination(0, -1)
    map.getState().moveOneStep()
  })
  await button('Descer').click()
  assert.deepEqual(await read(), { biome: 'forest', scene: 'whiteTower', playerPos: { x: 1, y: 0 }, floors: ['desert'],
    guardianDefeated: true, tilesPlaced: 200 })
  assert.equal(await page.evaluate(() => JSON.stringify(window.world.map.getState().grid)), forest)
  await button('Subir').click()
  assert.equal((await read()).biome, 'desert')

  // Dying on any floor closes the passage and erases every map, reload included.
  await page.evaluate(() => {
    const { map, flushLocalSave } = window.world
    map.getState().handleDefeat()
    map.getState().resetMap(10)
    flushLocalSave()
  })
  await page.reload()
  await ready(page)
  assert.deepEqual(await read(), { biome: 'forest', scene: 'map', playerPos: { x: 0, y: 0 }, floors: [],
    guardianDefeated: false, tilesPlaced: 0 })
  console.log('PASS: White Tower, guardian, both floors, reload, quest floor and defeat')
}

export async function testGuardianEscape(page, url) {
  await setup(page, url)
  const result = await page.evaluate(() => {
    const { map, battle, cell } = window.world
    map.setState({ tilesPlaced: 200, scene: 'whiteTower', playerPos: { x: 1, y: 0 },
      grid: { '0,0': cell(0, 'empty'), '1,0': cell(1, 'whiteTower') } })
    map.getState().challengeGuardian(10)
    const pending = Object.keys(map.getState().blueTowerBossPending)
    const escaped = map.getState().teleportBySpell(5, 'explored')
    const { guardianDefeated, blueTowerBossPending, playerPos } = map.getState()
    map.getState().activatePendingBlueTower()
    return [pending, escaped, guardianDefeated, Object.keys(blueTowerBossPending), playerPos.x,
      battle.getState().phase, map.getState().guardianDefeated]
  })
  assert.deepEqual(result, [['1,0'], true, false, [], 0, 'empty', false])
  console.log('PASS: escaping the guardian leaves the passage closed')
}

export async function testGuardianTrial(page, url) {
  await setup(page, url)
  const dialog = page.getByTestId('guardian-trial')
  const button = name => dialog.getByRole('button', { name, exact: true })
  const read = () => page.evaluate(() => {
    const { battle, map } = window.world
    const { trial, trialsDone, player, enemy, turn, phase, log } = battle.getState()
    return { trial, trialsDone, hp: player.hp, enemyHp: enemy.hp, turn, phase, log: log[0]?.spell?.nameEn, deck: map.getState().deckAccum }
  })
  // A long fight at triple speed, with the guardian at a chosen share of its health.
  const wound = share => page.evaluate(share => {
    const { battle } = window.world
    const { enemy, player } = battle.getState()
    battle.setState({ enemy: { ...enemy, atk: 0, magicDamage: 0, statusChance: 0, maxHp: 1e6, hp: 1e6 * share },
      player: { ...player, hp: player.maxHp } })
  }, share)
  await page.evaluate(() => {
    const { map, battle, hero, cell } = window.world
    hero.setState({ level: 10, stamina: 1e6 })
    map.setState({ tilesPlaced: 200, scene: 'whiteTower', playerPos: { x: 1, y: 0 },
      grid: { '0,0': cell(0, 'empty'), '1,0': cell(1, 'whiteTower') } })
    map.getState().challengeGuardian(10)
    battle.getState().setSpeed(3)
  })
  await wound(0.61)
  await page.clock.runFor(200)
  assert.equal((await read()).trial, null)

  await wound(0.5)
  await page.clock.runFor(4000)
  await button('Defender').waitFor()
  const open = await read()
  assert.deepEqual(open.trial, { broken: [false, false, false], remaining: 5000, running: false, ended: false })
  // Nothing moves until the player answers.
  await page.clock.runFor(10000)
  assert.deepEqual(await read(), open)
  assert.equal(await dialog.getByRole('button', { name: /^Alvo/ }).count(), 0)

  await button('Defender').click()
  await page.clock.runFor(1000)
  await button('Alvo 2').click()
  assert.deepEqual((await read()).trial, { broken: [false, true, false], remaining: 4000, running: true, ended: false })
  // Losing the window and reloading both keep the time left and the broken target.
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await button('Continuar').waitFor()
  await page.clock.runFor(10000)
  assert.equal((await read()).trial.remaining, 4000)
  await page.evaluate(() => window.world.flushLocalSave())
  await page.reload()
  await ready(page)
  await page.clock.runFor(400)
  await button('Continuar').waitFor()
  assert.deepEqual((await read()).trial, { broken: [false, true, false], remaining: 4000, running: false, ended: false })

  // Keyboard only: the focus goes to the next target by itself.
  await button('Continuar').press('Enter')
  for (const name of ['Alvo 1', 'Alvo 3']) {
    await page.waitForFunction(name => document.activeElement?.getAttribute('aria-label') === name, name)
    await page.keyboard.press('Enter')
  }
  await dialog.getByText('Golpe interrompido!').waitFor()
  const { hp } = await read()
  await page.clock.runFor(1000)
  await dialog.waitFor({ state: 'detached' })
  const saved = await read()
  assert.deepEqual([saved.trial, saved.trialsDone, saved.hp, saved.log], [null, 1, hp, 'Blow interrupted'])

  // The second one, ignored: three targets left at 20% each. Speed does not shorten it.
  await wound(0.25)
  await page.clock.runFor(4000)
  await button('Defender').click()
  await page.clock.runFor(4900)
  assert.equal((await read()).trial.ended, false)
  await page.clock.runFor(150)
  await dialog.getByText('O golpe acertou!').waitFor()
  // The guardian finishes the blow before the fight goes on, and the targets are gone.
  await dialog.locator('img[src*="white_guardian-strike"]').waitFor()
  assert.equal(await dialog.getByRole('button').count(), 0)
  const maxHp = await page.evaluate(() => window.world.battle.getState().player.maxHp)
  await page.clock.runFor(1000)
  assert.equal((await read()).trial.ended, true)
  await page.clock.runFor(800)
  const struck = await read()
  assert.deepEqual([struck.trial, struck.trialsDone, struck.log], [null, 2, 'Guardian Blow'])
  assert.equal(struck.hp, maxHp - Math.round(maxHp * 0.6))
  await page.clock.runFor(4000)
  assert.ok((await read()).turn > struck.turn)

  // A skip stops at the blow and finishes afterwards. The Worker leaves the blow for later.
  const skip = await page.evaluate(async () => {
    const { battle, hero } = window.world
    const { createSession } = await import('/src/lib/session.ts')
    const { enemy, player, encounterId } = battle.getState()
    hero.setState({ skipCharges: 2 })
    const state = { trialsDone: 0, enemy: { ...enemy, maxHp: 100, hp: 25, dodgeChance: 0 }, player: { ...player, hp: player.maxHp } }
    battle.setState(state)
    battle.getState().skipBattle(encounterId)
    const stopped = !!battle.getState().trial && battle.getState().phase === 'idle'
    const session = createSession(true)
    session.advance()
    const offline = [battle.getState().trial, battle.getState().trialsDone]
    battle.setState({ ...state, skipAnim: true })
    battle.getState().startTrial()
    battle.getState().runTrial(true)
    for (let i = 0; i < 3; i++) battle.getState().breakTarget(i)
    battle.getState().tickTrial(900)
    return [stopped, offline, battle.getState().winner]
  })
  assert.deepEqual(skip, [true, [null, 0], 'player'])
  console.log('PASS: guardian trial by mouse and keyboard, pause, reload, missed blow, skip and offline')
}
