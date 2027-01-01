import { revealWithPausedClock } from './paused-clock.mjs'
import assert from 'node:assert/strict'

async function ready(page) {
  await page.locator('#hero-panel').waitFor({ state: 'attached' })
  await loadWorld(page)
}

async function loadWorld(page) {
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
    if (mapState) seed('map', { scene: 'map', autoExplore: 'manual', ...mapState })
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

export async function testStartingMarket(page, url) {
  await setup(page, url, null)
  const markets = () => page.evaluate(() => Object.entries(window.world.map.getState().sightedCells)
    .filter(([, cell]) => cell.type === 'market').map(([key]) => key))
  const initial = await markets()
  assert.equal(initial.length, 1)
  await page.evaluate(() => {
    window.world.map.getState().clearSightedCells()
    window.world.flushLocalSave()
  })
  await page.reload()
  await ready(page)
  assert.deepEqual(await markets(), initial)
  const result = await page.evaluate(key => {
    const { map, battle, flushLocalSave } = window.world
    const [x, y] = key.split(',').map(Number)
    const steps = Math.abs(x) + Math.abs(y)
    const deck = Array.from({ length: steps }, (_, i) => ({
      id: 'road' + i, level: 1, biome: 'forest', connections: x ? ['W', 'E'] : ['N', 'S'], content: { type: 'empty' },
    }))
    map.setState({ deck, autoExplore: 'manual' })
    for (let i = 1; i <= steps; i++) {
      if (!map.getState().placeTile(deck[i - 1].id, i * Math.sign(x), i * Math.sign(y))) throw Error('Invalid route')
    }
    map.getState().setDestination(x, y)
    for (let i = 0; i < steps; i++) {
      battle.getState().reset()
      map.getState().moveOneStep()
    }
    flushLocalSave()
    const { scene, grid, sightedCells, interruptions } = map.getState()
    return [scene, grid[key].content.type, key in sightedCells, interruptions]
  }, initial[0])
  assert.deepEqual(result, ['market', 'market', false, []])
  // React Suspense schedules its reveal on a timer. A single tick before the
  // lazy chunk resolves can leave the fallback stuck under the paused clock.
  const market = page.locator('#market-panel')
  await revealWithPausedClock(page, market, 'MarketInterior')
  await page.reload()
  await ready(page)
  await revealWithPausedClock(page, market, 'MarketInterior')
  assert.deepEqual(await markets(), [])
  await page.evaluate(() => window.world.map.getState().resetMap(12))
  assert.equal((await markets()).length, 1)
  // Replay the same hand and draw with other exits marked as destinations.
  const picks = await page.evaluate(() => {
    const { map } = window.world
    const { grid, worldRng, deck } = map.getState()
    function pick(sightedCells) {
      map.setState({ grid, deck: [{ ...deck[0], connections: ['N', 'E', 'S', 'W'] }],
        worldRng, sightedCells, tilesPlaced: 0, autoExplore: 'full' })
      if (!map.getState().tryAutoPlace(12)) throw Error('Expected an automatic placement')
      return Object.keys(map.getState().grid).find(key => key !== '0,0')
    }
    const baseline = pick({})
    const alternatives = ['1,0', '-1,0', '0,1', '0,-1'].filter(key => key !== baseline)
    const marked = type => Object.fromEntries(alternatives.map(key => [key, { type }]))
    return [baseline, pick(marked('market')), pick(marked('whiteTower'))]
  })
  assert.deepEqual(picks, [picks[0], picks[0], picks[0]], 'automatic placement ignores markets and towers')
  console.log('PASS: starting market, trail placement, entry, reload without duplication and journey reset')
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
      reset.deck.map(t => t.level), Object.keys(reset.sightedCells).filter(key =>
        key.split(',').every(coord => Math.abs(Number(coord)) <= 5)).length] }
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
    map.setState({ tilesPlaced: 350, playerPos: { x: 0, y: 0 },
      grid: { '0,0': cell(0, 'empty'), '1,0': cell(1, 'whiteTower', false) } })
    return import('/src/store/questStore.ts').then(({ useQuestStore }) => {
      useQuestStore.setState({ quests: [quest] })
      map.getState().setDestination(1, 0)
      map.getState().moveOneStep()
      flushLocalSave()
    })
  })
  assert.deepEqual(await read(), { biome: 'forest', scene: 'whiteTower', playerPos: { x: 1, y: 0 }, floors: [],
    guardianDefeated: false, tilesPlaced: 350 })
  // React reveals the lazy room on a timer, and the clock is paused.
  await page.clock.runFor(400)
  // The tower is closed: neither the store nor the room can skip the guardian.
  await button('Enfrentar').waitFor()
  assert.equal(await button('Subir').count(), 0)
  assert.equal(await page.evaluate(() => window.world.map.getState().travelFloor(10)), false)

  await button('Enfrentar').click()
  assert.equal(await page.evaluate(() => window.world.battle.getState().nextTilesPlaced), 200)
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
    guardianDefeated: true, tilesPlaced: 350 })
  const forest = await page.evaluate(() => JSON.stringify(window.world.map.getState().grid))

  await button('Subir').click()
  const arrived = { biome: 'desert', scene: 'whiteTower', playerPos: { x: 0, y: -1 }, floors: ['forest'],
    guardianDefeated: true, tilesPlaced: 350 }
  assert.deepEqual(await read(), arrived)
  await page.evaluate(() => window.world.flushLocalSave())
  await page.reload()
  await ready(page)
  assert.deepEqual(await read(), arrived)

  await page.clock.runFor(400)
  // Leaving starts the desert at (0,0), the target of the forest quest.
  await button('Sair').click()
  assert.equal(await page.evaluate(() => window.world.battle.getState().nextTilesPlaced), 350)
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
    guardianDefeated: true, tilesPlaced: 350 })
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

export async function testTowerInterruption(page, url) {
  await page.clock.install()
  await page.addInitScript(() => {
    localStorage['incremental-idle-local-play'] = '1'
    localStorage['incremental-idle-battle'] ??= JSON.stringify({ version: 2, state: { speed: 0 } })
  })
  const dialog = page.getByTestId('interruption')
  const target = page.locator('[data-event-target="205,0"]')
  const read = () => page.evaluate(() => {
    const { map, battle, spells } = window.world
    const { deckAccum, tilesPlaced, playerPos, interruptions } = map.getState()
    const { timeline, speed, phase } = battle.getState()
    return { deckAccum, tilesPlaced, playerPos, interruptions, timeline, speed, phase, sand: spells.getState().wordSand }
  })
  for (const [layout, lang, width, height] of [['classic', 'en', 1280, 800], ['nova', 'pt', 390, 844],
    ['classic', 'pt', 393, 852], ['nova', 'en', 1366, 768]]) {
    await page.setViewportSize({ width, height })
    await page.goto(url + '?ui=' + layout)
    await page.locator(layout === 'nova' ? '.nv-stage' : '#hero-panel').waitFor({ state: 'attached', timeout: 30000 })
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 1200))
    await page.evaluate(async lang => {
      const { useMapStore: map } = await import('/src/store/mapStore.ts')
      const { useBattleStore: battle } = await import('/src/store/battleStore.ts')
      const { useSpellStore: spells } = await import('/src/store/spellStore.ts')
      const { useSettingsStore } = await import('/src/store/settingsStore.ts')
      const { useUIStore } = await import('/src/store/uiStore.ts')
      useSettingsStore.getState().setLang(lang)
      useUIStore.getState().setActiveTab('party')
      window.world = { map, battle, spells }
    }, lang)
    await page.clock.runFor(500)
    const placed = await page.evaluate(async () => {
      const { map, battle } = window.world
      const road = x => ({ id: 'r' + x, biome: 'forest', level: 1, content: { type: 'empty' }, connections: x ? ['W', 'E'] : ['E'] })
      const grid = {}
      for (let x = 0; x < 200; x++) grid[x + ',0'] = { ...road(x), x, y: 0, explored: true }
      map.setState({ grid, tilesPlaced: 199, scene: 'map', autoExplore: 'manual', playerPos: { x: 0, y: 0 },
        deck: [road(200), road(201)], sightedCells: { '204,1': { type: 'blueTower' },
          '206,1': { type: 'redTower' }, '205,1': { type: 'market' } } })
      battle.getState().setSpeed(1)
      return [map.getState().placeTile('r200', 201, 0), map.getState().interruptions.length,
        map.getState().placeTile('r200', 200, 0)]
    })
    assert.deepEqual(placed, [false, 0, true])
    await dialog.waitFor()
    const advance = dialog.getByRole('button', { name: lang === 'pt' ? 'Continuar' : 'Continue', exact: true })
    assert.match(await advance.innerText(), /\(10s\)/)
    await revealWithPausedClock(page, target, 'map/MapSection', 600)
    assert.ok((await dialog.innerText()).includes(lang === 'pt' ? 'A Torre Branca' : 'The White Tower'))
    const paused = await read()
    assert.deepEqual(paused.interruptions, [{ id: 'whiteTower', focus: { x: 205, y: 0 } }])
    assert.equal(paused.tilesPlaced, 200)
    assert.equal(paused.speed, 1)
    await page.clock.runFor(6200)
    assert.deepEqual(await read(), paused)
    assert.match(await advance.innerText(), /\(4s\)/)
    for (const kind of ['whiteTower', 'redTower', 'blueTower']) {
      assert.ok(await page.locator('.ii-map-preview [data-kind=' + kind + ']').isVisible())
    }
    assert.equal(await page.locator('.ii-map-preview [data-kind=market]').count(), 0)
    const viewport = await page.locator('.ii-map-viewport').boundingBox()
    const tile = await target.boundingBox()
    const popup = await dialog.boundingBox()
    assert.ok(await page.locator('.ii-map-viewport .ii-map-cell').last().evaluate(el => {
      const cell = el.getBoundingClientRect()
      const map = el.closest('.ii-map-viewport').getBoundingClientRect()
      return cell.left >= map.left && cell.right <= map.right && cell.top >= map.top && cell.bottom <= map.bottom
    }), 'the road end must be visible alongside the tower')
    assert.ok(Math.abs(tile.x + tile.width / 2 - viewport.x - viewport.width / 2) <= 2)
    assert.ok(Math.abs(tile.y + tile.height / 2 - viewport.y - viewport.height / 2) <= 2)
    assert.ok(popup.x + popup.width <= tile.x || popup.x >= tile.x + tile.width ||
      popup.y + popup.height <= tile.y || popup.y >= tile.y + tile.height, JSON.stringify({ tile, popup }))
    const checkHeld = async () => {
      await page.clock.runFor(10500)
      const state = await read()
      assert.equal(state.interruptions[0]?.paused, true)
      assert.equal(state.deckAccum, paused.deckAccum)
      assert.equal(await dialog.getByRole('status').innerText(), lang === 'pt' ? 'Ação automática pausada' : 'Auto action paused')
      assert.doesNotMatch(await advance.innerText(), /\(\d+s\)/)
    }
    if (layout === 'classic' && lang === 'en') {
      await page.keyboard.press('Tab')
    } else if (layout === 'classic') {
      await dialog.locator('h2').dispatchEvent('pointerdown', { pointerType: 'touch' })
    } else if (lang === 'pt') {
      await page.mouse.click(5, 5)
    } else {
      await dialog.dispatchEvent('wheel', { deltaY: 100 })
    }
    await checkHeld()
    if (layout === 'classic' && lang === 'en') {
      await page.evaluate(async () => (await import('/src/store/save.ts')).flushLocalSave())
      await page.reload()
      await dialog.waitFor()
      await loadWorld(page)
      await revealWithPausedClock(page, target, 'map/MapSection')
      await checkHeld()
    }

    // The next event starts fresh. Test both the direct click and the full timeout.
    await page.evaluate(() => window.world.map.getState().interrupt({ id: 'whiteTower', focus: { x: 206, y: 0 } }))
    await advance.click()
    await page.locator('[data-event-target="206,0"]').waitFor()
    assert.match(await advance.innerText(), /\(10s\)/)
    if (layout === 'classic') {
      await advance.click()
    } else {
      await page.clock.runFor(9999)
      assert.match(await advance.innerText(), /\(1s\)/)
      assert.equal((await read()).interruptions.length, 1)
      await page.clock.runFor(1)
    }
    await dialog.waitFor({ state: 'detached' })
    await page.clock.runFor(600)
    const resumed = await read()
    assert.deepEqual(resumed.interruptions, [])
    assert.equal(resumed.speed, 1)
    assert.ok(resumed.deckAccum > paused.deckAccum)
    assert.ok(await page.locator('.ii-map-viewport [data-kind=whiteTower]').isVisible())
    const connected = await page.evaluate(() => {
      const { map, battle } = window.world
      battle.getState().setSpeed(0)
      const deck = Array.from({ length: 5 }, (_, i) => ({ ...map.getState().deck[0], id: 'trail' + i }))
      map.setState({ deck })
      return deck.every((tile, i) => map.getState().placeTile(tile.id, 201 + i, 0))
        && map.getState().grid['205,0'].content.type === 'whiteTower'
    })
    assert.ok(connected)
    await page.locator('.ii-map-cell[data-visibility=clear] [data-kind=whiteTower]').waitFor()
    await page.clock.resume()
  }
  console.log('PASS: tower milestone, fog, camera, pause on input, reload, manual skip and 10s per interruption')
}

async function prepareTowerMilestone(page) {
  await page.evaluate(() => {
    const { map, battle, spells, cell, hero } = window.world
    hero.setState({ attributes: { ...hero.getState().attributes, forca: 100, vitalidade: 100 } })
    const deck = ['a', 'b'].map(id => ({
      id, biome: 'forest', level: 1, content: { type: 'empty' }, connections: ['W', 'E'],
    }))
    const grid = { '0,0': cell(0, 'empty') }
    map.setState({ grid, tilesPlaced: 199, autoExplore: 'full', deck, sightedCells: {} })
    spells.getState().advanceProgression(0)
    battle.getState().setSpeed(1)
    battle.getState().startBattle({ level: 1, monsterType: 'wolf' })
    battle.getState().applyMagicDamage(100000)
  })
}

export async function testAutoTowerInterruption(page, url) {
  await setup(page, url)
  const legacy = await page.evaluate(() => {
    const { map, cell } = window.world
    const { merge } = map.persist.getOptions()
    const previous = { grid: { '10,0': { ...cell(0, 'empty'), x: 10 } }, tilesPlaced: 201, sightedCells: {} }
    const restored = merge(previous, map.getState())
    const known = merge({ ...previous, sightedCells: restored.sightedCells }, map.getState())
    return [restored.interruptions, known.interruptions, previous.sightedCells]
  })
  assert.deepEqual(legacy, [[{ id: 'whiteTower', focus: { x: 15, y: 0 } }], [], {}])
  await prepareTowerMilestone(page)
  const result = await page.evaluate(async () => {
    const { map } = window.world
    const { createSession } = await import('/src/lib/session.ts')
    const { captureSession } = await import('/src/lib/sessionSnapshot.ts')
    const { default: WorkerClass } = await import('/src/lib/session.worker.ts?worker')
    const session = structuredClone(captureSession())
    const live = createSession(false)
    for (let i = 0; i < 20; i++) live.advance()
    const { tilesPlaced, interruptions } = map.getState()
    const worker = new WorkerClass()
    const offline = await new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => {
        if (data.type === 'error') reject(new Error(data.message))
        if (data.type === 'ready') resolve(data.session.map)
      }
      worker.onerror = reject
      worker.postMessage({ session, totalMs: 4000 })
    }).finally(() => worker.terminate())
    map.getState().handleDefeat()
    return [tilesPlaced, interruptions, offline.tilesPlaced, offline.interruptions, map.getState().interruptions]
  })
  const event = [{ id: 'whiteTower', focus: { x: 6, y: 0 } }]
  assert.deepEqual(result, [200, event, 201, event, []])
  console.log('PASS: automatic tower milestone pauses live play, survives offline progress and clears on defeat')
}

export async function testOfflineInterruption(page, url) {
  await setup(page, url)
  const dialog = page.getByTestId('interruption')
  const accept = page.getByRole('button', { name: 'Usar progresso' })
  const target = page.locator('[data-event-target]')
  const queue = () => page.evaluate(() => window.world.map.getState().interruptions)
  const hide = hidden => page.evaluate(hidden => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: hidden })
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: hidden ? 'hidden' : 'visible' })
    document.dispatchEvent(new Event('visibilitychange'))
  }, hidden)
  async function returnToPreview() {
    await hide(true)
    await dialog.waitFor({ state: 'detached' })
    await page.clock.fastForward(31000)
    await hide(false)
    await accept.waitFor({ timeout: 30000 })
    await page.clock.runFor(12000)
    assert.equal(await dialog.count(), 0)
    assert.equal(await target.count(), 0)
    assert.deepEqual(await queue(), [{ id: 'whiteTower', focus: { x: 6, y: 0 } }])
  }

  await prepareTowerMilestone(page)
  await returnToPreview()
  await page.getByRole('button', { name: 'Descartar' }).click()
  await ready(page)
  assert.deepEqual(await queue(), [])
  assert.equal(await page.evaluate(() => window.world.map.getState().tilesPlaced), 199)

  await prepareTowerMilestone(page)
  await returnToPreview()
  await accept.click()
  await dialog.waitFor()
  await revealWithPausedClock(page, target, 'map/MapSection')
  assert.match(await dialog.innerText(), /\(10s\)/)
  await page.clock.runFor(6000)
  assert.match(await dialog.innerText(), /\(4s\)/)

  // An open dialog must survive a second absence, including the preview decision.
  await page.evaluate(() => window.world.battle.getState().setSpeed(0))
  await returnToPreview()
  await accept.click()
  await dialog.waitFor()
  await page.clock.runFor(9999)
  assert.match(await dialog.innerText(), /\(1s\)/)
  await page.clock.runFor(1)
  await dialog.waitFor({ state: 'detached' })
  assert.deepEqual(await queue(), [])
  console.log('PASS: events and camera wait for offline approval, discard rolls back, hidden time never dismisses')
}

export async function testTileScaling(page, url) {
  await setup(page, url)
  const rows = await page.evaluate(async () => {
    const { map, battle, cell } = window.world
    const { ensureCurrentTileEncounter } = await import('/src/lib/session.ts')
    const { captureSession, loadSession } = await import('/src/lib/sessionSnapshot.ts')
    const { default: Worker } = await import('/src/lib/session.worker.ts?worker')
    const { initialRandomState } = await import('/src/core/simulation.ts')
    const base = structuredClone(captureSession())
    base.map.worldRng = initialRandomState(431)
    base.battle.combatRng = initialRandomState(72)
    const rows = []
    for (const [tilesPlaced, guardianDefeated] of [[199, false], [200, false], [201, false], [350, false], [350, true]]) {
      loadSession(structuredClone(base))
      const old = { tilesPlaced, grid: { '0,0': cell(0, 'monster', false) }, interruptions: [] }
      map.setState(map.persist.getOptions().merge(guardianDefeated ? { ...old, guardianDefeated } : old, map.getState()))
      battle.getState().reset()
      const session = structuredClone(captureSession())
      ensureCurrentTileEncounter()
      const worker = new Worker()
      const offline = await new Promise((resolve, reject) => {
        worker.onmessage = ({ data }) => {
          if (data.type === 'error') reject(new Error(data.message))
          if (data.type === 'ready') resolve(data.session)
        }
        worker.onerror = reject
        worker.postMessage({ session, totalMs: 200 })
      }).finally(() => worker.terminate())
      const read = ({ map, battle }) => [map.tilesPlaced, battle.nextTilesPlaced, battle.enemy.maxHp,
        battle.enemy.level, battle.encounterReward, map.worldRng, battle.combatRng]
      rows.push([read(captureSession()), read(offline)])
    }
    return rows
  })
  for (const [live, offline] of rows) assert.deepEqual(offline, live)
  assert.deepEqual(rows.map(([live]) => live.slice(0, 2)), [[199,199], [200,200], [201,200], [350,200], [350,350]])
  assert.deepEqual(rows[1][0].slice(1), rows[3][0].slice(1))
  assert.ok(rows[3][0][4].gold < rows[4][0][4].gold)
  console.log('PASS: active and offline encounters, old saves, tiles, enemy, reward and RNG', rows.map(([a]) => a.slice(0,5)))
}
