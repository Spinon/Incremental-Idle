import assert from 'node:assert/strict'
import { setup } from './scene-browser.mjs'

export async function testSessionReplay(page, url) {
  await setup(page, url)
  for (const profile of ['route', 'auto', 'supplies', 'inherited', 'defeat', 'full', 'gap', 'boss', 'skip', 'whiteTower']) {
    await replay(page, profile, 20260617, 90000, ['supplies', 'inherited'].includes(profile) ? 8400 : 0)
  }
}

export async function testLongReplay(page, url) {
  await setup(page, url)
  for (const seed of [17, 431, 20260617]) {
    for (const profile of ['full', 'caster', 'dungeon']) {
      await replay(page, profile, seed, 600000, 123400)
    }
  }
}

export async function testResourceBoundaries(page, url) {
  await setup(page, url)
  for (const profile of ['mana', 'stamina']) {
    await replay(page, profile, 17, 3600, 1000)
  }
  for (const profile of ['dungeon-blocked', 'dungeon-manual']) {
    await replay(page, profile, 17, 1600, 600)
  }
}

async function replay(page, profile, runSeed, duration, split = 0) {
  const result = await page.evaluate(async ({ profile, runSeed, totalMs, split }) => {
    const { map, battle, grid, tile, enter } = window.scenes
    const { useHeroStore: hero } = await import('/src/store/heroStore.ts')
    const { useInventoryStore: bag } = await import('/src/store/inventoryStore.ts')
    const { useSpellStore: spells } = await import('/src/store/spellStore.ts')
    const { usePartyStore: party } = await import('/src/store/partyStore.ts')
    const { createSession, ensureCurrentTileEncounter } = await import('/src/lib/session.ts')
    const { initialRandomState } = await import('/src/core/simulation.ts')
    const { captureSession, loadSession } = await import('/src/lib/sessionSnapshot.ts')
    const { default: WorkerClass } = await import('/src/lib/session.worker.ts?worker')
    if (!window.baseSession) spells.getState().advanceProgression(0)
    window.baseSession ??= structuredClone(captureSession())
    loadSession(structuredClone(window.baseSession))
    const seed = n => initialRandomState(runSeed + n)
    battle.getState().reset()
    hero.setState({ xpToNext: 20, mana: 5, stamina: 40, skipCharges: 2,
      attributes: { ...hero.getState().attributes, forca: profile === 'defeat' ? 0 : 100, vitalidade: 30 } })
    const cells = ['empty', 'monster', 'quest', 'market', 'tileMarket', 'blueTower', 'treasure', 'redTower', 'monster'].map(
      (type, i) => tile(i, type, i === 0 ? 'E' : i === 8 ? 'W' : 'WE', 0, i === 0))
    map.setState({ scene: 'map', grid: grid(...cells), worldRng: seed(1), fogSeed: split ? runSeed : 4242, deck: [], sightedCells: {},
      playerPos: { x: 0, y: 0 }, destination: { x: 8, y: 0 }, autoExplore: profile === 'full' ? 'full' : 'move' })
    spells.setState({ progression: undefined })
    if (profile === 'gap') {
      hero.setState({ xpToNext: 1000000 })
      map.setState({ autoExplore: 'full', autoLevelGap: 1, destination: null,
        grid: grid(tile(0, 'empty', 'E')),
        deck: [{ ...tile(1, 'empty', 'WE'), level: hero.getState().level + 1 }] })
    }
    spells.getState().advanceProgression(0)
    battle.setState({ speed: profile === 'auto' ? 3 : 1, combatRng: seed(2) })
    party.setState({ partyRng: seed(3) })
    if (profile === 'stamina' || profile === 'mana') {
      hero.setState({ stamina: 26, mana: 11.3, attributes: { ...hero.getState().attributes,
        forca: 0, vitalidade: 0, sabedoria: 2 } })
      battle.setState({ speed: profile === 'stamina' ? 3 : 1 })
      spells.setState({ craftedSpellIds: ['ignis_sagitta'], spellSlots: ['ignis_sagitta'],
        autoSlots: [{ enabled: true, hpThreshold: 1 }] })
    }
    party.getState().assignToSlot('slot_2', party.getState().knownNpcs[0].id)
    if (profile === 'caster') {
      hero.setState({ mana: 40, attributes: { ...hero.getState().attributes, forca: 1, inteligencia: 8 } })
      spells.setState({ craftedSpellIds: ['ignis_sagitta'], spellSlots: ['ignis_sagitta'],
        autoSlots: [{ enabled: true, hpThreshold: 1 }] })
      battle.setState({ speed: 4 })
    }
    if (profile === 'inherited') {
      const { upgradeSupplySlots } = await import('/src/modules/loot/consumables.ts')
      const { generateConsumable } = await import('/src/formulas/items.ts')
      const draws = [0.99, 0.65]
      const c = { ...generateConsumable(1, () => draws.shift(), 'old'), magnitude: 21, basis: undefined }
      bag.setState(upgradeSupplySlots({
        consumables: Array.from({ length: 15 }, (_, i) => ({ ...c, id: 'old' + i })),
        quickslots: ['old0', null, null, null],
        consumableAutoSlots: [{ enabled: true, threshold: 1 }],
      }))
    }
    if (profile === 'supplies') {
      const { generateConsumable } = await import('/src/formulas/items.ts')
      for (const [slot, effect] of [4, 6, 3].entries()) {
        const id = 'supply' + slot
        const draws = [0, (effect + 0.5) / 10]
        const c = generateConsumable(1, () => draws.shift(), id)
        for (let i = 0; i < 4; i++) bag.getState().addConsumable({ ...c, id: i ? id + '-' + i : id })
        bag.getState().assignQuickslot(slot, id)
        bag.getState().setConsumableAutoSlot(slot, { enabled: true, threshold: 1 })
      }
    }
    if (profile === 'auto') {
      const drink = { id: 'drink', name: 'Mana', nameEn: 'Mana', effect: 'mana', rarity: 'common', magnitude: 0.25, icon: 'M' }
      hero.setState({ mana: 0 })
      bag.getState().addConsumable(drink)
      bag.getState().addConsumable({ ...drink, id: 'refill' })
      if (bag.getState().consumables.find(c => c.id === drink.id)?.qty !== 2) throw Error('missing stack')
      bag.getState().assignQuickslot(0, drink.id)
      bag.getState().setConsumableAutoSlot(0, { enabled: true, threshold: 0.8 })
      spells.setState({ craftedSpellIds: ['ignis_sagitta'], spellSlots: ['ignis_sagitta'],
        autoSlots: [{ enabled: true, hpThreshold: 1 }] })
    }
    bag.setState({ openingChest: { id: 'abc', level: 2, rarity: 'common', qty: 1 }, chestProgressMs: 5000 })
    let capacity
    if (profile === 'dungeon-blocked' || profile === 'dungeon-manual') {
      const { getHeroDerived } = await import('/src/lib/heroDerived.ts')
      const { getMaxDeck } = await import('/src/formulas/derived.ts')
      const { tileGenerationIntervalMs } = await import('/src/modules/world/deck.ts')
      enter()
      const manual = profile === 'dungeon-manual'
      map.getState().setAutoExplore(manual ? 'manual' : 'full')
      // Seal the four exits with legal dead ends, regardless of the next draw.
      for (const [x, y, dir] of [[1, 0, 'S'], [1, 2, 'N'], [0, 1, 'E'], [2, 1, 'W']]) {
        const end = tile(x, 'empty', dir, y, false)
        map.getState().addDeckTile(end)
        if (!map.getState().placeTile(end.id, x, y)) throw Error('Cannot seal exit ' + end.id)
      }
      const { vision, moveSpeed } = getHeroDerived()
      capacity = getMaxDeck(vision)
      const level = hero.getState().level
      map.getState().generateSpellTiles(capacity - (manual ? 2 : 1), level)
      const interval = tileGenerationIntervalMs(moveSpeed, map.getState().tilesPlaced)
      // Due at 1100 ms, between world ticks and after the Worker restart.
      map.getState().tickMap(interval - 1100, moveSpeed, capacity, vision, level)
      if (map.getState().canAutoPlace()) throw Error('Dungeon still has an open exit')
    } else if (profile === 'dungeon') {
      enter()
      map.setState({ autoExplore: 'full' })
    } else if (profile === 'boss') {
      enter()
      const { dungeonRun, sightedCells } = map.getState()
      const boss = { ...tile(2, 'dungeonEvent', 'W', 1, false), content: sightedCells[dungeonRun.bossKey] }
      map.setState({ grid: grid(tile(1, 'empty', 'E', 1), boss),
        dungeonRun: { ...dungeonRun, bossKey: '2,1' }, destination: { x: 2, y: 1 } })
    } else if (profile === 'whiteTower') {
      const { newFloor } = await import('/src/modules/world/floors.ts')
      map.setState({ scene: 'whiteTower', autoExplore: 'full', destination: null, tilesPlaced: 200,
        grid: grid(tile(0, 'whiteTower', 'E'), tile(1, 'empty', 'WE')),
        floors: { desert: newFloor({ worldRng: seed(4) }, 1, 'desert') } })
      if (!map.getState().challengeGuardian(1)) throw Error('guardian refused')
      // Its blows wait for the player and never happen in the Worker. Compare the rest of the fight.
      battle.setState({ trialsDone: 2 })
    } else if (profile === 'defeat') {
      battle.getState().startBattle({ level: 100, monsterType: 'wolf', monsterRarity: 'rare' })
    } else {
      ensureCurrentTileEncounter()
    }
    if (profile === 'caster' || profile === 'mana' || profile === 'stamina') {
      const enemy = { ...battle.getState().enemy, hp: 20000, maxHp: 20000, atk: 1, dodgeChance: 0 }
      battle.setState({ enemy, enemyBase: { ...enemy }, hitsLeft: 1, comboSize: 1 })
    }
    if (profile === 'skip' && !battle.getState().skipBattle(battle.getState().encounterId)) throw Error('skip rejected')
    // Pause the real pump with Playwright; both engines see the same cloned snapshot.
    party.getState().ensureStarterNpcs(hero.getState().level)
    const start = captureSession()
    const initialCycle = structuredClone(start.map.cycle)
    async function simulate(session, duration) {
      const worker = new WorkerClass()
      try {
        return await new Promise((resolve, reject) => {
          worker.onerror = e => reject(Error(e.message))
          worker.onmessage = ({ data }) => {
            if (data.type === 'ready') resolve(data)
            if (data.type === 'error') reject(Error(data.message))
          }
          worker.postMessage({ session, totalMs: duration, trace: true })
        })
      } finally {
        worker.terminate()
      }
    }
    const response = simulate(start, totalMs)
    const events = []
    let defeated, restarted, splitAchievements
    let casts = 0
    const live = createSession(false, e => events.push(e))
    for (let t = 0; t < totalMs; t += 200) {
      const mana = hero.getState().mana
      live.advance()
      if (hero.getState().mana < mana) casts++
      // Resume the route immediately after the first award, before later encounters.
      if (profile === 'route' && !split && map.getState().cycle.lifetime.victories === 1) split = t + 200
      if (profile === 'defeat' && !restarted) {
        const { scene, defeatPending, cycle } = map.getState()
        if (!defeated && scene === 'home' && defeatPending) {
          // Resume the Worker while the defeat is recorded but the journey is still open.
          split = t + 200
          defeated = structuredClone(cycle)
        } else if (defeated && scene === 'map' && !defeatPending) {
          restarted = structuredClone(cycle)
        }
      }
      if (t + 200 === split) splitAchievements = structuredClone(map.getState().cycle.achievements)
    }
    const snapshot = captureSession()
    const offline = await response
    const replay = { events, snapshot, offline, casts, initialCycle, sourceCycle: start.map.cycle }
    if (!split) return replay
    const first = await simulate(start, split)
    const second = await simulate(first.session, totalMs - split)
    const resumed = { session: second.session,
      events: first.events.concat(second.events.map(e => ({ ...e, at: e.at + split }))) }
    return { ...replay, resumed, capacity, defeated, restarted, splitAchievements, splitCycle: first.session.map.cycle }
  }, { profile, runSeed, totalMs: duration, split })
  const { events, snapshot, offline, resumed, casts } = result
  const { initialCycle, sourceCycle, defeated, restarted } = result
  const { cycle } = snapshot.map
  const label = profile + ' seed ' + runSeed
  assert.deepEqual(sourceCycle, initialCycle, label + ' changed the source cycle')
  assert.deepEqual(offline.session.map.cycle, cycle, label + ' offline cycle')
  if (resumed) {
    assert.deepEqual(result.splitCycle.achievements, result.splitAchievements, label + ' achievements at split')
    assert.deepEqual(resumed.session.map.cycle, cycle, label + ' resumed cycle')
  }
  const { unlocked, points, lifetimePoints } = cycle.achievements
  assert.equal(new Set(unlocked).size, unlocked.length, label + ' duplicate achievement')
  assert.equal(unlocked.includes('first-victory'), cycle.lifetime.victories > 0, label + ' first victory')
  assert.equal(points, lifetimePoints, label + ' no points spent during replay')

  // A victory can already have opened the next encounter when settle is emitted.
  const settlements = events.filter(e => e.event === 'settle')
  const losses = settlements.filter(e => e.winner === 'enemy').length
  for (const scope of ['existence', 'lifetime']) {
    assert.equal(cycle[scope].victories - initialCycle[scope].victories, settlements.length - losses,
      label + ' hero victories: ' + scope)
    assert.equal(cycle[scope].defeats - initialCycle[scope].defeats, losses, label + ' defeats: ' + scope)
  }
  const diffs = []
  function compare(a, b, key) {
    if (a === b || diffs.length >= 5) return
    if (typeof a === 'number' && typeof b === 'number' && /\.(mana|stamina|wordSand|skipCharges|sand|skips|deckAccum)$/.test(key)
      && Math.abs(a - b) < 1e-6) return
    if (a && b && typeof a === 'object' && typeof b === 'object') {
      for (const name of new Set([...Object.keys(a), ...Object.keys(b)])) {
        if (/^(last(Gold|Xp)Gain(At)?|createdAt|discoveredAt|rescuedAt)$/.test(name)) continue
        if (name === 'id' && key.includes('deathHistory')) continue
        compare(a[name], b[name], key + '.' + name)
      }
    } else diffs.push([key, String(a), String(b)])
  }
  compare(events, offline.events, 'events')
  compare(snapshot, offline.session, 'state')
  if (resumed) {
    compare(events, resumed.events, 'resumed.events')
    compare(snapshot, resumed.session, 'resumed.state')
  }
  assert.deepEqual(diffs, [], profile + ' seed ' + runSeed + ': ' + JSON.stringify(diffs))
  if (result.capacity !== undefined) {
    const manual = profile === 'dungeon-manual'
    assert.ok(snapshot.map.dungeonRun)
    assert.equal(snapshot.map.deck.length, result.capacity - (manual ? 1 : 0))
    assert.equal(snapshot.map.scene, manual ? 'map' : 'redTowerBlocked')
    assert.deepEqual(events.filter(e => e.event === 'arrival').map(e => [e.at, e.scene]),
      manual ? [] : [[1200, 'redTowerBlocked']])
    for (const worker of [offline, resumed]) {
      assert.deepEqual(worker.events, events)
      assert.deepEqual(worker.session.map, snapshot.map)
    }
  } else if (profile === 'mana') assert.equal(casts, 1)
  else if (profile === 'stamina') {
    assert.equal(snapshot.battle.speed, 1)
    assert.ok(Math.abs(snapshot.hero.stamina - 10.4) < 1e-6, String(snapshot.hero.stamina))
  } else if (profile === 'caster') assert.ok(casts > 1)
  else assert.ok(offline.battles > 0)
  if (split && profile === 'full') assert.ok(snapshot.map.tilesPlaced > 0 && snapshot.hero.level > 1)
  if (profile === 'dungeon') assert.ok(snapshot.map.dungeonRun || snapshot.map.scene.startsWith('redTower'))
  if (split && (profile === 'dungeon' || profile === 'full')) {
    assert.ok(offline.steps < duration / 200 / 2, profile + ' no longer groups idle world ticks')
  }
  if (profile === 'route') {
    assert.equal(result.splitCycle.lifetime.victories, 1)
    assert.ok(result.splitCycle.achievements.unlocked.includes('first-victory'))
    assert.ok(result.splitCycle.achievements.points >= 10)
    assert.ok(['tower', 'market', 'tileMarket', 'redTower'].every(scene => events.some(e => e.scene === scene)))
    assert.ok(cycle.journey.victories > 0)
    assert.ok(cycle.journey.tilesExplored > 0)
  }
  if (profile === 'inherited') {
    assert.equal(snapshot.inventory.consumables.find(c => c.id === 'old0').qty, 14)
    assert.equal(snapshot.inventory.quickslots[0], 'old0')
    assert.equal(snapshot.inventory.consumableAutoSlots[0].enabled, false)
  }
  if (profile === 'supplies') {
    const qty = slot => snapshot.inventory.consumables.find(c => c.id === 'supply' + slot)?.qty ?? 0
    assert.ok(qty(0) < 4 && qty(1) < 4, 'shield and bomb used')
    assert.equal(qty(2), 4, 'tomes stay manual')
  }
  if (profile === 'auto') {
    assert.equal(snapshot.inventory.consumables.some(c => c.id === 'drink' || c.id === 'refill'), false)
    assert.equal(snapshot.inventory.quickslots[0], null)
  }
  if (profile === 'whiteTower') {
    // Unattended play opens the passage and goes on, but never changes floor.
    const { biome, guardianDefeated, floors } = snapshot.map
    assert.deepEqual([biome, guardianDefeated, Object.keys(floors)], ['forest', true, ['desert']])
    assert.ok(events.some(e => e.scene === 'whiteTower') && events.at(-1).scene !== 'whiteTower')
  }
  if (profile === 'boss') assert.equal(snapshot.map.scene, 'redTowerVictory')
  if (profile === 'gap') {
    assert.equal(snapshot.map.autoLevelGap, 1)
    assert.equal(snapshot.map.grid['1,0']?.level, 2)
  }
  if (profile === 'defeat') {
    assert.ok(defeated && restarted, 'expected defeat at home followed by a new journey')
    assert.deepEqual(result.splitCycle, defeated, 'Worker must record defeat before restarting')
    for (const scope of ['journey', 'existence', 'lifetime']) {
      const before = initialCycle[scope]
      assert.equal(defeated[scope].defeats, before.defeats + 1)
      assert.equal(defeated[scope].journeysEnded, before.journeysEnded)
      assert.equal(defeated[scope].victories, before.victories)
    }
    for (const key of ['victories', 'defeats', 'tilesPlaced', 'tilesExplored', 'journeysEnded', 'manualResets', 'stuckResets']) {
      assert.equal(restarted.journey[key], 0, 'new journey: ' + key)
      for (const scope of ['existence', 'lifetime']) {
        assert.equal(restarted[scope][key], defeated[scope][key] + (key === 'journeysEnded' ? 1 : 0),
          'defeat restart: ' + scope + '.' + key)
      }
    }
  }
  console.log('PASS: session', profile, runSeed, events.length, 'events,', offline.battles, 'settlements,', casts, 'mana spends')
}

export async function testPreviewOwner(page, url) {
  await page.addInitScript(() => {
    localStorage['incremental-idle-local-play'] = '1'
    localStorage['incremental-idle-settings'] = JSON.stringify({ version: 2, state: { lang: 'en' } })
    localStorage['incremental-idle-last-active-at'] = String(Date.now() - 60000)
  })
  await page.goto(url)
  const accept = page.getByRole('button', { name: 'Use progress' })
  await accept.waitFor()
  await page.evaluate(async () => {
    const { useCloudSaveStore } = await import('/src/store/cloudSaveStore.ts')
    useCloudSaveStore.setState({ user: { id: 'another-account' } })
  })
  await accept.click()
  await page.getByText('Your session changed.', { exact: false }).waitFor()
  assert.equal(await page.getByRole('button', { name: 'Discard' }).count(), 0)
  assert.equal(await page.evaluate(() => localStorage['incremental-idle-spells']), undefined)
  console.log('PASS: a changed account cannot commit or discard another preview')
}

export async function testWorkerFailure(page, url) {
  await page.addInitScript(() => {
    if (localStorage.seeded) return
    localStorage.seeded = '1'
    localStorage['incremental-idle-local-play'] = '1'
    localStorage['incremental-idle-map'] = JSON.stringify({
      version: 2, state: { scene: 'home', stuckPending: true, autoExplore: 'manual' },
    })
    localStorage['incremental-idle-settings'] = JSON.stringify({ version: 2, state: { lang: 'en' } })
    localStorage['incremental-idle-last-active-at'] = String(Date.now() - 60000)
    window.Worker = class { constructor() { throw Error('Synthetic startup failure') } }
  })
  await page.goto(url)
  const button = name => page.getByRole('button', { name, exact: true })
  await button('Retry').waitFor()
  const readCycle = () => page.evaluate(async () =>
    (await import('/src/store/mapStore.ts')).useMapStore.getState().cycle)
  const savedCycle = () => page.evaluate(() => JSON.parse(localStorage['incremental-idle-map']).state.cycle)
  const origin = await readCycle()
  const saved = await savedCycle()
  assert.equal(await page.evaluate(() => localStorage['incremental-idle-spells']), undefined)
  await button('Retry').click()
  await button('Use progress').waitFor()
  const preview = await readCycle()
  for (const scope of ['existence', 'lifetime']) {
    assert.equal(preview[scope].stuckResets, origin[scope].stuckResets + 1)
    assert.equal(preview[scope].manualResets, origin[scope].manualResets)
  }
  assert.deepEqual(await savedCycle(), saved, 'preview must not write the source cycle')
  assert.equal(await page.evaluate(() => localStorage['incremental-idle-spells']), undefined)
  await button('Discard').click()
  await page.locator('#hero-panel').waitFor({ state: 'attached' })
  assert.deepEqual(await readCycle(), origin, 'discard must restore the original cycle')
  await page.evaluate(() => {
    localStorage['incremental-idle-battle'] = JSON.stringify({ version: 2, state: { speed: 0 } })
    localStorage['incremental-idle-last-active-at'] = String(Date.now() - 60000)
  })
  await page.reload()
  await button('Use progress').waitFor()
  const expected = await page.evaluate(async () =>
    (await import('/src/store/spellStore.ts')).useSpellStore.getState().wordSand)
  const acceptedCycle = await readCycle()
  assert.ok(expected > 0)
  await button('Use progress').evaluate(button => { button.click(); button.click() })
  await page.locator('#hero-panel').waitFor({ state: 'attached' })
  assert.equal(await page.evaluate(() => JSON.parse(localStorage['incremental-idle-spells']).state.wordSand), expected)
  assert.deepEqual(await savedCycle(), acceptedCycle, 'repeated acceptance commits the preview cycle once')
  console.log('PASS: EN worker failure, retry, discard and single commit on repeated acceptance')
}
