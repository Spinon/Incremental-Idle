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

async function setup(page, url) {
  await page.clock.install()
  await page.addInitScript(() => {
    if (localStorage['incremental-idle-local-play']) return
    localStorage['incremental-idle-local-play'] = '1'
    const seed = (key, state) => { localStorage['incremental-idle-' + key] = JSON.stringify({ version: 2, state }) }
    seed('battle', { speed: 0 })
    seed('map', { scene: 'map', autoExplore: 'manual' })
  })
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
}

export async function testWorldPlacement(page, url) {
  await setup(page, url)
  const result = await page.evaluate(() => {
    const { map, cell } = window.world
    const tile = cell(1, 'market')
    map.setState({ deck: [tile], sightedCells: { '1,0': { type: 'redTower' } } })
    const before = map.getState().worldRng
    const invalid = map.getState().placeTile(tile.id, 0, 1)
    const valid = map.getState().placeTile(tile.id, 1, 0)
    const { worldRng, grid, deck, sightedCells } = map.getState()
    map.getState().resetMap(12)
    map.getState().tickMap(60000, 1, 5, 100, 12)
    const reset = map.getState()
    map.getState().tickMap(60000, 1, 5, 100, 12)
    const full = map.getState()
    map.getState().tickMap(60000, 1, 5, 100, 12)
    const unchanged = full === map.getState()
    map.getState().tickMap(0, 1, 5, 6500, 12)
    const expanded = Object.keys(map.getState().sightedCells).length
    const placed = map.getState().tryAutoPlace(12)
    return [unchanged, full.deck.length, expanded, placed, invalid, valid, grid['1,0'].content.type, deck.length, '1,0' in sightedCells,
      worldRng === before, reset.deck.map(t => t.level), Object.keys(reset.sightedCells).length]
  })
  assert.deepEqual(result, [true, 5, 1224, true, false, true, 'redTower', 0, false, true, [7, 7, 7, 7], 120])
}
