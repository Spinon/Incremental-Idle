import assert from 'node:assert/strict'

async function setup(page, url, scene = 'map') {
  await page.clock.install()
  await page.addInitScript(scene => {
    if (localStorage['incremental-idle-local-play']) return
    localStorage['incremental-idle-local-play'] = '1'
    const save = (name, state) => {
      localStorage['incremental-idle-' + name] = JSON.stringify({ version: 2, state })
    }
    const tile = { id: 'entry', level: 1, x: 0, y: 0, biome: 'forest', explored: false,
      connections: ['E'], content: { type: scene === 'map' ? 'monster' : scene } }
    save('map', { scene, autoExplore: 'manual', grid: {
      '0,0': tile, '1,0': { ...tile, id: 'next', x: 1, connections: ['W'], content: { type: 'monster' } },
    } })
    save('battle', { speed: 0 })
    save('hero', { gold: ['market', 'tileMarket'].includes(scene) ? 100000 : 0, xpToNext: 1000000 })
  }, scene)
  await page.goto(url)
  await ready(page)
}

async function ready(page) {
  await page.locator('#hero-panel').waitFor({ state: 'attached' })
  await page.evaluate(async () => {
    const { useMapStore: map } = await import('/src/store/mapStore.ts')
    const { useBattleStore: battle } = await import('/src/store/battleStore.ts')
    const { useHeroStore: hero } = await import('/src/store/heroStore.ts')
    const { useInventoryStore: inv } = await import('/src/store/inventoryStore.ts')
    const { useNotifStore: notif } = await import('/src/store/notifStore.ts')
    const { getHeroDerived } = await import('/src/lib/heroDerived.ts')
    const { grantVictoryRewards } = await import('/src/lib/victoryRewards.ts')
    const claim = () => grantVictoryRewards({ ...getHeroDerived(), dropChance: 0 })
    window.loot = { map, battle, hero, inv, notif, claim, getHeroDerived }
  })
}

export async function testVictory(page, url) {
  await setup(page, url)
  const read = () => page.evaluate(() => {
    const { hero, map, battle } = window.loot
    return {
      gold: hero.getState().gold, xp: hero.getState().xp, pendingXp: map.getState().pendingXp,
      reward: battle.getState().encounterReward, claimed: battle.getState().rewardsClaimed,
      hp: battle.getState().enemy.maxHp, scene: map.getState().scene,
    }
  })
  const initial = await read()
  assert.ok(initial.pendingXp > 0 && initial.reward.gold > 0)
  assert.equal(initial.gold, 0)
  assert.equal(await page.evaluate(() => window.loot.claim()), false)
  await page.reload()
  await ready(page)
  assert.deepEqual(await read(), initial)
  assert.deepEqual(await page.evaluate(() => {
    const { claim, battle } = window.loot
    battle.getState().applyMagicDamage(100000)
    return [claim(), claim()]
  }), [true, false])
  const paid = await read()
  assert.equal(paid.gold, initial.reward.gold)
  assert.equal(paid.xp, initial.hp + initial.pendingXp + initial.reward.xp)
  assert.equal(paid.claimed, true)
  assert.equal(paid.reward, null)
  await page.reload()
  await ready(page)
  assert.equal(await page.evaluate(() => window.loot.claim()), false)
  assert.deepEqual(await read(), paid)
  await page.evaluate(() => {
    const { battle, map } = window.loot
    map.setState({ destination: { x: 1, y: 0 } })
    map.getState().moveOneStep(1)
    battle.setState({ phase: 'over', winner: 'enemy', speed: 0 })
  })
  const losing = await read()
  assert.ok(losing.reward.gold > 0 && losing.pendingXp > 0 && !losing.claimed)
  assert.equal(await page.evaluate(() => window.loot.claim()), false)
  await page.evaluate(() => window.loot.battle.getState().setSpeed(1))
  await page.clock.runFor(2600)
  const lost = await read()
  assert.equal(lost.scene, 'home')
  assert.equal(lost.gold, paid.gold)
  assert.equal(lost.xp, paid.xp + losing.pendingXp)
  assert.equal(lost.reward, null)
  console.log('PASS: victory claimed once across reload, defeat pays exploration only')
}

export async function testLootOffline(page, url) {
  await setup(page, url)
  const expected = await page.evaluate(() => {
    const { battle, map } = window.loot
    const gold = battle.getState().encounterReward.gold
    map.setState({ grid: { '0,0': map.getState().grid['0,0'] }, pendingGold: 99,
      pendingMonsterXp: [{ xp: 99999, monsterLevel: 1 }] })
    battle.getState().applyMagicDamage(100000)
    localStorage['incremental-idle-last-active-at'] = String(Date.now() - 60000)
    return gold
  })
  const persisted = () => page.evaluate(() => JSON.parse(localStorage['incremental-idle-hero']).state.gold)
  await page.reload()
  const accept = page.getByRole('button', { name: 'Usar progresso' })
  await accept.waitFor({ timeout: 8000 })
  assert.equal(await persisted(), 0)
  await accept.click()
  await ready(page)
  assert.equal(await persisted(), expected)
  await page.reload()
  await ready(page)
  assert.deepEqual(await page.evaluate(() => {
    const { hero, map, battle } = window.loot
    return [hero.getState().gold, hero.getState().xp < 99999, battle.getState().speed,
      map.getState().pendingGold, map.getState().pendingMonsterXp]
  }), [expected, true, 0, 0, []])
  console.log('PASS: offline victory supersedes stale pending loot and commits once, still paused')
}

export async function testLootLegacy(page, url) {
  await setup(page, url)
  await page.evaluate(() => {
    const { battle, map } = window.loot
    map.setState({ pendingGold: 42, pendingMonsterXp: { xp: 17, monsterLevel: 1 } })
    battle.setState({ encounterReward: null })
  })
  await page.reload()
  await ready(page)
  const result = await page.evaluate(() => {
    const { battle, map, hero, claim } = window.loot
    const base = battle.getState().enemy.maxHp + map.getState().pendingXp
    battle.getState().applyMagicDamage(100000)
    return [claim(), claim(), hero.getState().gold, hero.getState().xp - base,
      map.getState().pendingGold, map.getState().pendingMonsterXp]
  })
  assert.deepEqual(result, [true, false, 42, 17, 0, []])
  console.log('PASS: legacy pending reward object survives reload and pays once')
}

export async function testMarket(page, url) {
  await setup(page, url, 'market')
  await page.locator('#market-panel').waitFor()
  const result = await page.evaluate(async () => {
    const { buyMarketProduct: buy } = await import('/src/lib/marketPurchase.ts')
    const { map, inv, hero } = window.loot
    const item = map.getState().marketOffers['0,0'].equipment[0]
    inv.setState({ maxSlots: 0 })
    const denied = buy('0,0', item.id)
    const untouched = [hero.getState().gold, hero.getState().goldGainVersion, inv.getState().inventory.length]
    inv.setState({ maxSlots: 12 })
    const attempts = [buy('0,0', item.id), buy('0,0', item.id), buy('1,0', item.id)]
    return { denied, untouched, attempts, price: item.price, id: item.id }
  })
  assert.equal(result.denied, 'full')
  assert.deepEqual(result.untouched, [100000, 0, 0])
  assert.deepEqual(result.attempts, ['purchased', 'unavailable', 'unavailable'])
  await page.reload()
  await ready(page)
  await page.locator('#market-panel').getByText('Comprado', { exact: true }).waitFor()
  const state = await page.evaluate(async () => {
    const { hero, map, inv, battle } = window.loot
    const { buyMarketProduct: buy } = await import('/src/lib/marketPurchase.ts')
    const { useSpellStore: spells } = await import('/src/store/spellStore.ts')
    const { wordSand: [sand], wordBits: [credits] } = map.getState().marketOffers['0,0']
    const before = spells.getState()
    const attempts = [sand, credits].map(product => [buy('0,0', product.id), buy('0,0', product.id)])
    const gained = [spells.getState().wordSand - before.wordSand, spells.getState().wordBitCredits - before.wordBitCredits]
    map.getState().exitMarket()
    return { gold: hero.getState().gold, items: inv.getState().inventory.map(i => i.id),
      attempts, gained, amounts: [sand.amount, credits.amount], extra: sand.price + credits.price,
      position: map.getState().playerPos, reward: battle.getState().encounterReward }
  })
  assert.deepEqual(state.attempts, [['purchased', 'unavailable'], ['purchased', 'unavailable']])
  assert.deepEqual(state.gained, state.amounts)
  assert.deepEqual(state.items, [result.id])
  assert.deepEqual(state.position, { x: 1, y: 0 })
  assert.equal(state.gold, 100000 - result.price - state.extra)
  assert.ok(state.reward.gold > 0)
  console.log('PASS: market rejects full inventory, duplicate purchase and stale tile; exit preserves encounter')
}

export async function testTilePurchase(page, url) {
  await setup(page, url, 'tileMarket')
  await page.locator('#tile-market-panel').waitFor()
  const result = await page.evaluate(async () => {
    const { buyMarketProduct: buy } = await import('/src/lib/marketPurchase.ts')
    const { tileMarketPrice } = await import('/src/modules/loot/market.ts')
    const { map } = window.loot
    const tile = map.getState().tileMarketOffers['0,0'].tiles[0]
    return { id: tile.id, price: tileMarketPrice(tile), bought: buy('0,0', tile.id) }
  })
  assert.equal(result.bought, 'purchased')
  await page.reload()
  await ready(page)
  const state = await page.evaluate(async id => {
    const { buyMarketProduct: buy } = await import('/src/lib/marketPurchase.ts')
    const { hero, map } = window.loot
    return [buy('0,0', id), hero.getState().gold, map.getState().deck.filter(t => t.id === id).length]
  }, result.id)
  assert.deepEqual(state, ['unavailable', 100000 - result.price, 1])
  console.log('PASS: tile market purchase charges once and preserves one deck tile across reload')
}

export async function testFullLoot(page, url) {
  await setup(page, url, 'redTower')
  const result = await page.evaluate(async () => {
    const { map, battle, hero, inv, notif, claim, getHeroDerived } = window.loot
    const { useQuestStore: quests } = await import('/src/store/questStore.ts')
    const { tickChestOpening } = await import('/src/lib/chestOpening.ts')
    const { generateItem } = await import('/src/formulas/items.ts')
    hero.setState({ attributes: { ...hero.getState().attributes, carisma: 10 } })
    inv.setState({ maxSlots: 0, autoOpenNextChest: false })
    const reward = { xp: 10, gold: 100, items: [generateItem(2)] }
    quests.getState().addQuest({ id: 'q', status: 'active', difficulty: 'easy', title: 'Q', titleEn: 'Q',
      rewards: reward, objective: { type: 'delivery' } })
    quests.getState().completeQuest('q')
    quests.getState().completeQuest('q')
    const quest = { gold: hero.getState().gold, xp: hero.getState().xp, ...notif.getState().queue.at(-1) }
    inv.getState().addChest({ id: 'chest', rarity: 'common', level: 1, qty: 1 })
    inv.getState().startNextChest()
    const { initialRandomState } = await import('/src/core/simulation.ts')
    const beforeChest = battle.getState().combatRng
    inv.setState({ chestRng: initialRandomState(1) })
    tickChestOpening(60000, getHeroDerived())
    if (beforeChest !== battle.getState().combatRng) throw Error('Chest consumed combat RNG')
    const chest = notif.getState().queue.at(-1)
    if (!map.getState().enterRedTowerDungeon(1)) throw Error('dungeon missing')
    const [x, y] = map.getState().dungeonRun.bossKey.split(',').map(Number)
    // The dungeon reserves a path along the entrance row, then the boss column.
    const place = (x, y, connections) => {
      const id = 'path-' + x + '-' + y
      map.getState().addDeckTile({ id, level: 1, biome: 'forest', connections })
      if (!map.getState().placeTile(id, x, y)) throw Error('placement failed: ' + id)
    }
    for (let i = 2; i <= x; i++) place(i, 1, ['W', i === x && y > 1 ? 'S' : 'E'])
    for (let i = 2; i <= y; i++) place(x, i, ['N', 'S'])
    map.setState({ destination: { x, y } })
    for (let i = 0; i < x + y - 2; i++) map.getState().moveOneStep(1)
    if (battle.getState().enemy.monsterVariant !== 'boss') throw Error('missing dungeon boss')
    const before = hero.getState().xp
    battle.getState().applyMagicDamage(100000)
    const claims = [claim(), claim()]
    return { quest, chest, claims, xp: hero.getState().xp - before, summary: map.getState().redTowerVictoryRewards,
      items: inv.getState().inventory.length, notice: notif.getState().queue.at(-1).bodyEn }
  })
  assert.equal(result.quest.gold, 100)
  assert.equal(result.quest.xp, 13)
  assert.match(result.quest.body, /13 XP.*Perda \(inventário cheio\): 1 item/)
  assert.match(result.chest.bodyEn, /Lost \(inventory full\): 1 item/)
  assert.deepEqual(result.claims, [true, false])
  assert.equal(result.items, 0)
  assert.equal(result.summary.itemReceived, false)
  assert.equal(result.summary.xp, result.xp)
  assert.match(result.notice, /Equipment lost/)
  await page.getByText('Perdido: inventário cheio', { exact: true }).waitFor()
  await page.reload()
  await ready(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(async () => (await import('/src/store/settingsStore.ts')).useSettingsStore.setState({ lang: 'en' }))
  await page.getByText('Lost: inventory full', { exact: true }).waitFor()
  console.log('PASS: chest, quest and Red Tower receipts report actual XP and rejected items in PT/EN')
}
