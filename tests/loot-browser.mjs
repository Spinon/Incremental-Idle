import assert from 'node:assert/strict'

const noAchievements = { version: 1, unlocked: [], points: 0, lifetimePoints: 0 }
const firstVictory = { version: 1, unlocked: ['first-victory'], points: 10, lifetimePoints: 10 }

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
      stats: map.getState().cycle.journey,
      achievements: map.getState().cycle.achievements,
      reward: battle.getState().encounterReward, claimed: battle.getState().rewardsClaimed,
      hp: battle.getState().enemy.maxHp, scene: map.getState().scene,
    }
  })
  const initial = await read()
  assert.ok(initial.pendingXp > 0 && initial.reward.gold > 0)
  assert.equal(initial.gold, 0)
  assert.deepEqual(initial.achievements, noAchievements)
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
  assert.equal(paid.stats.victories, 1)
  assert.deepEqual(paid.achievements, firstVictory)
  assert.equal(paid.stats.goldEarned, paid.gold)
  assert.equal(paid.stats.xpEarned, paid.xp)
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
  assert.equal(lost.stats.defeats, 1)
  assert.equal(lost.stats.victories, 1)
  assert.equal(lost.stats.xpEarned, lost.xp)
  assert.equal(lost.reward, null)
  console.log('PASS: victory and achievement points claimed once across reload, defeat pays exploration only')
}

export async function testLootOffline(page, url) {
  await setup(page, url)
  const expected = await page.evaluate(() => {
    const { battle, map } = window.loot
    const gold = battle.getState().encounterReward.gold
    map.setState({ grid: { '0,0': map.getState().grid['0,0'] }, pendingGold: 99,
      pendingMonsterXp: [{ xp: 99999, monsterLevel: 1 }] })
    battle.getState().applyMagicDamage(100000)
    return gold
  })
  const liveAchievements = () => page.evaluate(async () =>
    (await import('/src/store/mapStore.ts')).useMapStore.getState().cycle.achievements)
  const persisted = () => page.evaluate(() => ({
    gold: JSON.parse(localStorage['incremental-idle-hero']).state.gold,
    achievements: JSON.parse(localStorage['incremental-idle-map']).state.cycle.achievements,
  }))
  const unpaid = { gold: 0, achievements: noAchievements }
  const notices = () => page.evaluate(async () => (await import('/src/store/notifStore.ts'))
    .useNotifStore.getState().queue.filter(n => n.scrollTo === 'achievements').map(n => n.body))
  const accept = page.getByRole('button', { name: 'Usar progresso' })
  async function preview() {
    await page.evaluate(() => {
      localStorage['incremental-idle-last-active-at'] = String(Date.now() - 60000)
    })
    await page.reload()
    await accept.waitFor({ timeout: 8000 })
    assert.deepEqual(await liveAchievements(), firstVictory)
    assert.deepEqual(await persisted(), unpaid, 'preview must not persist gold or achievement points')
    assert.deepEqual(await notices(), [], 'do not notify before the preview is accepted')
  }
  await preview()
  await page.getByRole('button', { name: 'Descartar', exact: true }).click()
  await ready(page)
  assert.deepEqual(await liveAchievements(), noAchievements, 'discard must restore unclaimed victory')
  assert.deepEqual(await notices(), [])
  assert.deepEqual(await persisted(), unpaid)

  await preview()
  await accept.evaluate(button => { button.click(); button.click() })
  await ready(page)
  assert.deepEqual(await liveAchievements(), firstVictory)
  assert.deepEqual(await persisted(), { gold: expected, achievements: firstVictory })
  assert.deepEqual(await notices(), ['Primeira vitória · +10 pontos'])
  await page.reload()
  await ready(page)
  assert.deepEqual(await notices(), [])
  assert.deepEqual(await liveAchievements(), firstVictory)
  assert.deepEqual(await page.evaluate(() => {
    const { hero, map, battle } = window.loot
    return [hero.getState().gold, hero.getState().xp < 99999, battle.getState().speed,
      map.getState().pendingGold, map.getState().pendingMonsterXp]
  }), [expected, true, 0, 0, []])
  console.log('PASS: offline victory supersedes stale loot, discard restores points, repeated acceptance pays once, still paused')
}

export async function testLootLegacy(page, url) {
  await setup(page, url)
  await page.evaluate(() => {
    const { battle, map, inv } = window.loot
    inv.setState({ autoSell: { enabled: true, rarities: ['rare'], maxLevel: 3 } })
    map.setState({ pendingGold: 42, pendingMonsterXp: { xp: 17, monsterLevel: 1 } })
    battle.setState({ encounterReward: null })
  })
  await page.reload()
  await ready(page)
  assert.deepEqual(await page.evaluate(() => window.loot.inv.getState().autoSell),
    { enabled: true, overflow: false, rarities: ['rare'], maxLevel: 3 })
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
    const stored = { id: 'stored', name: 'Stored', slot: 'head', level: 2, rarity: 'common', stats: {} }
    inv.setState({ maxSlots: 1, inventory: [stored], equipment: { head: { ...stored, id: 'worn', level: 3 } } })
    inv.getState().setAutoSell({ enabled: true, overflow: true })
    const denied = buy('0,0', item.id)
    const untouched = [hero.getState().gold, hero.getState().goldGainVersion, inv.getState().inventory.map(i => i.id)]
    inv.setState({ maxSlots: 12, equipment: {} })
    const sale = inv.getState().performAutoSell()
    inv.getState().setAutoSell({ enabled: false, overflow: false })
    const attempts = [buy('0,0', item.id), buy('0,0', item.id), buy('1,0', item.id)]
    return { denied, untouched, sale, attempts, price: item.price, id: item.id }
  })
  assert.equal(result.denied, 'full')
  assert.deepEqual(result.untouched, [100000, 0, ['stored']])
  assert.equal(result.sale, 2)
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

export async function testConsumableStacks(page, url) {
  await setup(page, url, 'market')
  const offers = page.locator('#market-panel .ii-offer')
  await offers.first().waitFor()
  await page.evaluate(async () => {
    const { inv, map } = window.loot
    const { MAX_CONSUMABLES } = await import('/src/store/inventoryStore.ts')
    const item = { id: 'bottle', name: 'Mana', nameEn: 'Mana', icon: 'M', effect: 'mana',
      magnitude: 0.1, rarity: 'common', price: 12, level: 20 }
    // Stress a full inventory independently of how many types exist today.
    inv.setState({ consumables: [item, ...Array.from({ length: MAX_CONSUMABLES - 1 }, (_, i) =>
      ({ ...item, effect: 'statBuff', stat: 'test' + i, id: 'filler' + i }))] })
    inv.getState().assignQuickslot(0, item.id)
    map.getState().saveMarketOffer('0,0', { ...map.getState().marketOffers['0,0'],
      consumables: [{ ...item, id: 'same', magnitude: 0.2 }, { ...item, id: 'new', rarity: 'rare' }] })
  })
  await offers.nth(1).locator('button').click()
  await offers.nth(1).getByRole('alert').waitFor()
  assert.equal(await page.evaluate(() => window.loot.hero.getState().gold), 100000)
  await offers.first().locator('button').click()
  await offers.first().locator('.ii-bought').waitFor()
  const receipt = await page.evaluate(async () => {
    const { inv, hero } = window.loot
    const { buyMarketProduct } = await import('/src/lib/marketPurchase.ts')
    const again = buyMarketProduct('0,0', 'same')
    return [again, hero.getState().gold, inv.getState().consumables[0].qty]
  })
  assert.deepEqual(receipt, ['unavailable', 99988, 2])
  await page.reload()
  await ready(page)
  const result = await page.evaluate(async () => {
    const { inv, hero, getHeroDerived } = window.loot
    const { tryAutoUseConsumable: auto, useConsumableById: use } = await import('/src/lib/consumables.ts')
    const max = getHeroDerived().maxMana
    const snapshot = () => [inv.getState().quickslots[0], inv.getState().consumables[0].qty,
      Math.round(hero.getState().mana / max * 100)]
    hero.setState({ mana: max })
    const blocked = use('bottle')
    hero.setState({ mana: 0 })
    inv.getState().setConsumableAutoSlot(0, { enabled: true, threshold: 0.35 })
    return [blocked, snapshot(), auto(), snapshot(), auto(), snapshot(), auto()]
  })
  assert.deepEqual(result, ['blocked', ['bottle', 2, 0], 'used', ['bottle', 1, 10], 'used', [null, 1, 30], 'blocked'])
  console.log('PASS: stack at capacity, shop charges once, reload, full resource guard and two automatic doses')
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
  const stats = await page.evaluate(() => window.loot.map.getState().cycle.lifetime)
  assert.equal(stats.questsCompleted, 1)
  assert.equal(stats.chestsOpened, 1)
  assert.equal(stats.dungeonTilesPlaced, stats.tilesPlaced)
  assert.ok(stats.tilesPlaced > 0)
  assert.equal(stats.bossesDefeated, 1)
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
  await testOverflow(page)
}

async function testOverflow(page) {
  const result = await page.evaluate(async () => {
    const { inv, hero, notif, getHeroDerived } = window.loot
    const { tickChestOpening } = await import('/src/lib/chestOpening.ts')
    const { rollChestLoot } = await import('/src/formulas/chests.ts')
    const { initialRandomState, resumeRandom } = await import('/src/core/simulation.ts')
    const item = (id, level, slot = 'head', rarity = 'common') => ({ id, name: id, slot, level, rarity, stats: {} })
    const protectedItems = [
      item('selected', 1), item('upgrade', 2, 'feet'), item('empty', 1, 'acc'),
      item('rare', 1, 'head', 'rare'), item('above', 4),
    ]
    const inventory = [...protectedItems, item('first', 3), item('second', 2)]
    const equipment = { head: item('helmet', 5), feet: item('boots', 1, 'feet') }
    const { addItem, setAutoSell, autoSell } = inv.getState()
    const before = hero.getState()
    const snapshot = () => ({
      ids: inv.getState().inventory.map(i => i.id), selected: inv.getState().selectedForSale,
      gold: hero.getState().gold - before.gold, credits: hero.getState().goldGainVersion - before.goldGainVersion,
    })
    inv.setState({ inventory, equipment, maxSlots: inventory.length, sellMode: true, selectedForSale: ['selected'] })
    setAutoSell({ enabled: true, maxLevel: 3 })
    const drop = item('drop', 1)
    const denied = [addItem(drop)]
    setAutoSell({ enabled: false, overflow: true })
    denied.push(addItem(drop))
    setAutoSell({ enabled: true })
    inv.setState({ maxSlots: inventory.length - 1 })
    denied.push(addItem(drop))
    inv.setState({ maxSlots: inventory.length + 1 })
    const free = addItem(drop)
    const untouched = snapshot()

    inv.setState({ inventory: protectedItems, maxSlots: protectedItems.length })
    const noMatch = addItem(drop)
    const protectedBag = snapshot()
    const chest = { id: 'overflow', rarity: 'common', level: 1, qty: 1 }
    const seed = initialRandomState(1)
    const loot = rollChestLoot(chest, resumeRandom(seed).random, 'chest_' + seed.join('_'))
    inv.setState({ inventory, maxSlots: inventory.length, chestRng: seed })
    inv.getState().addChest(chest)
    inv.getState().startNextChest()
    tickChestOpening(60000, getHeroDerived())
    tickChestOpening(60000, getHeroDerived())
    return { defaultOverflow: autoSell.overflow, denied, free, untouched, noMatch, protectedBag,
      loot, after: snapshot(), notice: notif.getState().queue.at(-1).bodyEn }
  })
  const kept = ['selected', 'upgrade', 'empty', 'rare', 'above']
  const unchanged = { selected: ['selected'], gold: 0, credits: 0 }
  assert.equal(result.defaultOverflow, false)
  assert.deepEqual(result.denied, [false, false, false])
  assert.equal(result.free, true)
  assert.deepEqual(result.untouched, { ...unchanged, ids: [...kept, 'first', 'second', 'drop'] })
  assert.equal(result.noMatch, false)
  assert.deepEqual(result.protectedBag, { ...unchanged, ids: kept })
  assert.equal(result.loot.items.length, 1)
  assert.deepEqual(result.after, {
    ids: [...kept, 'second', result.loot.items[0].id], selected: ['selected'],
    gold: result.loot.gold + 3, credits: Number(result.loot.gold > 0) + 1,
  })
  assert.match(result.notice, /1 item/)
  assert.doesNotMatch(result.notice, /Lost/)
  console.log('PASS: full bag requires both opt-ins and sells exactly one eligible stored item for chest loot')
}

export async function testScaledDoses(page, url) {
  await setup(page, url)
  const actual = await page.evaluate(async () => {
    const { inv, hero, battle, getHeroDerived } = window.loot
    const { useConsumableById: use } = await import('/src/lib/consumables.ts')
    const { generateConsumable } = await import('/src/formulas/items.ts')
    const make = (effect, id) => {
      const seq = [0.999, (effect + 0.5) / 10]
      return generateConsumable(1, () => seq.shift(), id)
    }
    inv.setState({ consumables: [] })
    const tome = make(3, 'new')
    for (const item of [{ ...tome, id: 'legacy', level: 60, magnitude: 100, basis: undefined }, tome,
      make(4, 'shield'), make(6, 'bomb'), make(6, 'spare')]) inv.getState().addConsumable(item)
    inv.getState().assignQuickslot(0, 'legacy')
    hero.setState({ xp: 0, xpToNext: 50000, attributes: { ...hero.getState().attributes, carisma: 100, forca: 39 } })
    const old = Math.round(100 * getHeroDerived().xpBonus)
    const xp = [use('legacy'), hero.getState().xp - old, inv.getState().quickslots[0],
      use('legacy'), hero.getState().xp - old, use('legacy'), inv.getState().quickslots[0]]
    battle.setState({ phase: 'empty' })
    const blocked = use('bomb')
    battle.setState({ phase: 'idle', enemy: { ...battle.getState().enemy, hp: 10000 }, heroShield: 0, log: [] })
    const { atk, maxHp } = getHeroDerived()
    const fight = [blocked, use('shield'), use('bomb'), use('bomb'), battle.getState().log.length,
      battle.getState().heroShield - Math.round(maxHp * 0.15),
      10000 - battle.getState().enemy.hp - Math.round(atk * 1.5), inv.getState().consumables[0].qty]
    return { xp, fight }
  })
  assert.deepEqual(actual.xp, ['used', 0, 'legacy', 'used', 50, 'blocked', null])
  assert.deepEqual(actual.fight, ['blocked', 'used', 'used', 'blocked', 2, 0, 0, 1])
  console.log('PASS: legacy XP bonus, scaled tome, persistent belt, post-drop stats, single damage and shared cooldown')
}
