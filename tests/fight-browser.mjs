import assert from 'node:assert/strict'

async function setup(page, url) {
  await page.clock.install()
  await page.addInitScript(() => {
    if (localStorage['incremental-idle-local-play']) return
    localStorage['incremental-idle-local-play'] = '1'
    const seed = (key, state) => { localStorage['incremental-idle-' + key] = JSON.stringify({ version: 2, state }) }
    seed('battle', { speed: 0 })
    seed('hero', { xpToNext: 1000000, skipCharges: 2.5 })
    seed('map', { autoExplore: 'manual', scene: 'map' })
  })
  await page.goto(url)
  await ready(page)
  const now = await page.evaluate(() => Date.now())
  await page.clock.pauseAt(new Date(now + 1200))
}

async function ready(page) {
  await page.locator('#hero-panel').waitFor({ state: 'attached' })
  await page.evaluate(async () => {
    const { useBattleStore: battle } = await import('/src/store/battleStore.ts')
    const { useMapStore: map } = await import('/src/store/mapStore.ts')
    const { useHeroStore: hero } = await import('/src/store/heroStore.ts')
    const { useSpellStore: spells } = await import('/src/store/spellStore.ts')
    const { useInventoryStore: bag } = await import('/src/store/inventoryStore.ts')
    const { usePartyStore: party } = await import('/src/store/partyStore.ts')
    const { useUIStore: ui } = await import('/src/store/uiStore.ts')
    const { initialRandomState } = await import('/src/core/simulation.ts')
    const { getHeroDerived } = await import('/src/lib/heroDerived.ts')
    const { grantVictoryRewards } = await import('/src/lib/victoryRewards.ts')
    const { flushLocalSave } = await import('/src/store/save.ts')
    const start = (variant, hp = 10000) => {
      battle.setState({ combatRng: initialRandomState(20260617) })
      battle.getState().startBattle({ level: 1, monsterType: 'wolf', monsterRarity: 'rare',
        monsterVariant: variant, bossSpellIds: ['glacies_sagitta', 'umbra_manus', 'ignis_sagitta'],
        encounterReward: { monsterLevel: 1, xp: 17, gold: 42 } })
      const { enemy } = battle.getState()
      battle.setState({ comboSize: 1, hitsLeft: 1, enemy: { ...enemy, hp, maxHp: hp, dodgeChance: 0, atk: 1 } })
    }
    window.fight = { battle, hero, map, spells, party, bag, ui, start, flushLocalSave, getHeroDerived, grantVictoryRewards }
  })
}

export async function testFightClock(page, url) {
  await setup(page, url)
  await page.evaluate(() => {
    const { battle, start, ui } = window.fight
    start()
    ui.getState().setActiveTab('map')
    ui.getState().setShowMiniPlayer(true)
    battle.getState().setSpeed(1)
  })
  const read = () => page.evaluate(() => {
    const { phase, hitLanded, turn, log, enemy, combatRng } = window.fight.battle.getState()
    return { phase, hitLanded, turn, log, hp: enemy.hp, combatRng }
  })
  await page.clock.runFor(2000)
  assert.equal(await page.locator('#battle-panel').count(), 0)
  assert.equal(await page.locator('#mini-battle-player').count(), 1)
  assert.equal((await read()).phase, 'attacking')
  assert.equal((await read()).log.length, 0)
  await page.evaluate(() => window.fight.battle.getState().setSpeed(2))
  await page.clock.runFor(200)
  const landed = await read()
  assert.ok(landed.hitLanded && landed.hp < 10000)
  await page.evaluate(() => window.fight.battle.getState().setSpeed(4))
  await page.clock.runFor(230)
  await page.evaluate(() => window.fight.battle.getState().setSpeed(0))
  await page.clock.runFor(3000)
  assert.deepEqual(await read(), landed)
  await page.evaluate(() => window.fight.flushLocalSave())
  await page.reload()
  await ready(page)
  assert.deepEqual(await read(), landed)
  await page.evaluate(() => window.fight.battle.getState().setSpeed(1))
  await page.clock.runFor(1250)
  const recovered = await read()
  assert.equal(recovered.turn, 1)
  assert.deepEqual(recovered.log, landed.log)
  assert.deepEqual(recovered.combatRng, landed.combatRng)
  await page.evaluate(() => {
    const { battle, flushLocalSave } = window.fight
    battle.getState().setSpeed(0)
    for (let i = 1; i <= 27; i++) battle.getState().logSpell({
      casterName: 'Test', icon: '*', name: 'Test', effectType: 'damage', value: i,
    })
    flushLocalSave()
  })
  await page.reload()
  await ready(page)
  assert.deepEqual((await read()).log.map(entry => entry.dmg), Array.from({ length: 20 }, (_, i) => 27 - i))
  console.log('PASS: live impact on map tab, speed changes, pause, post-hit reload and newest 20 logs')
}

export async function testFightSkip(page, url) {
  await setup(page, url)
  const refused = await page.evaluate(() => {
    const { start, battle, hero, map } = window.fight
    start()
    const old = battle.getState()
    old.advanceSwing(old)
    const queued = battle.getState()
    start()
    const next = battle.getState()
    queued.advanceSwing(queued)
    const stale = old.skipBattle(old.encounterId)
    map.setState({ scene: 'market' })
    const interior = next.skipBattle(next.encounterId)
    map.setState({ scene: 'map' })
    const before = hero.getState().skipCharges
    hero.setState({ skipCharges: 0.9 })
    const noCharge = next.skipBattle(next.encounterId)
    const after = hero.getState().skipCharges
    hero.setState({ skipCharges: before })
    return [stale, interior, before, noCharge, after, battle.getState().log.length]
  })
  assert.deepEqual(refused, [false, false, 2.5, false, 0.9, 0])
  await page.evaluate(() => window.fight.start(null, 1))
  await page.getByRole('button', { name: /^Pular/ }).first().evaluate(button => { button.click(); button.click() })
  assert.deepEqual(await page.evaluate(() => {
    const { battle, hero } = window.fight
    const current = battle.getState()
    return [current.winner, current.skipBattle(current.encounterId), hero.getState().skipCharges]
  }), ['player', false, 1.5])
  const guarded = await page.evaluate(() => {
    const { battle, hero, start, flushLocalSave } = window.fight
    start()
    const { enemy } = battle.getState()
    battle.setState({ enemy: { ...enemy, dodgeChance: 5 }, hitsLeft: 2001, comboSize: 2001 })
    const first = battle.getState()
    const accepted = first.skipBattle(first.encounterId)
    const current = battle.getState()
    const again = current.skipBattle(current.encounterId)
    flushLocalSave()
    return [accepted, again, current.hitsLeft, current.skipAnim, hero.getState().skipCharges, current.log.length]
  })
  assert.deepEqual(guarded, [true, false, 1, false, 0.5, 2000])
  await page.reload()
  await ready(page)
  assert.equal(await page.evaluate(() => {
    const { battle, hero } = window.fight
    hero.setState({ skipCharges: 2 })
    battle.getState().setSpeed(1)
    return battle.getState().skipBattle(battle.getState().encounterId)
  }), false)
  await page.clock.runFor(2400)
  assert.equal(await page.evaluate(() => window.fight.battle.getState().turn), 1)
  console.log('PASS: no charge for a stale, blocked or repeated skip; double click spends one')
}

export async function testFightReplay(page, url) {
  await setup(page, url)
  const results = await page.evaluate(() => {
    const { battle, hero, start, bag, spells, map, getHeroDerived, grantVictoryRewards } = window.fight
    const stores = [hero, bag, spells, map]
    const base = stores.map(store => store.getState())
    const play = (variant, mode) => {
      stores.forEach((store, i) => store.setState(base[i], true))
      hero.setState({ attributes: { ...hero.getState().attributes, vitalidade: 100, forca: 8 }, mana: 150 })
      const spell = 'glacies_sagitta'
      spells.setState({ spellSlots: [spell], craftedSpellIds: [spell], cooldowns: {},
        autoSlots: [{ enabled: true, hpThreshold: 0.7 }] })
      start(variant, 170)
      if (variant === 'golden') {
        const tile = map.getState().grid['0,0']
        map.setState({ grid: { '0,0': { ...tile, content: { type: 'treasure' } } } })
      }
      const step = () => battle.getState().advanceSwing(battle.getState())
      if (mode === 'animated') {
        for (let i = 0; i < 500 && !battle.getState().winner; i++) step()
      } else if (mode === 'skip') {
        step()
        step()
        const current = battle.getState()
        if (!current.hitLanded || !current.skipBattle(current.encounterId)) throw Error('mid-contact skip rejected')
      } else battle.getState().simulateBattle()
      const end = battle.getState()
      if (end.winner !== 'player') throw Error('unexpected outcome: ' + end.winner)
      grantVictoryRewards({ ...getHeroDerived(), dropChance: 1 })
      return {
        log: end.log, turn: end.turn, hp: end.player.hp, enemy: end.enemy, winner: end.winner,
        heroStatuses: end.heroStatuses, enemyStatuses: end.enemyStatuses, cooldowns: spells.getState().cooldowns,
        mana: hero.getState().mana, gold: hero.getState().gold, xp: hero.getState().xp,
        sand: spells.getState().wordSand, credits: spells.getState().wordBitCredits,
        weapons: bag.getState().weaponProgress, items: bag.getState().inventory,
        chests: map.getState().pendingChests,
        rng: battle.getState().combatRng, charges: hero.getState().skipCharges,
      }
    }
    return [null, 'predator', 'boss', 'golden'].map(variant => ['animated', 'skip', 'offline'].map(mode => play(variant, mode)))
  })
  for (const [animated, skipped, offline] of results) {
    assert.ok(animated.log.some(l => l.spell) && animated.mana < 150 && animated.items.length === 1)
    assert.equal(animated.gold, 42)
    assert.equal(animated.chests.length, animated.enemy.monsterVariant === 'golden' ? 1 : 0)
    assert.equal(skipped.charges, animated.charges - 1)
    assert.deepEqual({ ...skipped, charges: animated.charges }, animated)
    assert.deepEqual(offline, animated)
  }
  console.log('PASS: animated steps, mid-hit skip and offline resolver agree on normal, rescue, boss and treasure fights')
}

export async function testFightRescue(page, url) {
  await setup(page, url)
  await page.evaluate(async () => {
    const { generateNpc } = await import('/src/formulas/npcs.ts')
    const { initialRandomState } = await import('/src/core/simulation.ts')
    const { battle, hero, map, flushLocalSave } = window.fight
    battle.setState({ combatRng: initialRandomState(20260617) })
    hero.setState({ attributes: { ...hero.getState().attributes, forca: 1000, vitalidade: 100 } })
    const tile = { id: 'rescue', level: 1, x: 0, y: 0, biome: 'forest', explored: false,
      connections: ['E'], content: { type: 'npcRescue', rescueNpc: generateNpc('rescue', 4), monsterType: 'wolf' } }
    map.setState({ grid: { '0,0': tile }, playerPos: { x: 0, y: 0 }, tilesPlaced: 201 })
    map.getState().processMarketExitTile()
    if (battle.getState().enemy.monsterVariant !== 'predator') throw Error('not a rescue')
    flushLocalSave()
    localStorage['incremental-idle-last-active-at'] = String(Date.now() - 60000)
  })
  await page.reload()
  const accept = page.getByRole('button', { name: 'Usar progresso' })
  await accept.waitFor()
  await accept.evaluate(button => button.click())
  await ready(page)
  const read = () => page.evaluate(() => {
    const { hero, map, party, battle } = window.fight
    const { phase, timeline, hitLanded, combatRng, speed, enemy } = battle.getState()
    return { offers: party.getState().recruitOffers.map(o => o.npc.id), tile: map.getState().grid['0,0'].content.type,
      phase, timeline, hitLanded, combatRng, speed, variant: enemy.monsterVariant, charges: hero.getState().skipCharges }
  })
  const accepted = await read()
  assert.deepEqual(accepted.offers, ['rescue'])
  assert.equal(accepted.tile, 'empty')
  assert.notEqual(accepted.variant, 'predator')
  assert.ok(['idle', 'attacking', 'over'].includes(accepted.phase))
  assert.equal(accepted.speed, 0)
  assert.ok(accepted.charges >= 2.5)
  await page.reload()
  await ready(page)
  assert.deepEqual(await read(), accepted)
  console.log('PASS: offline rescue recruits once, leaves a playable road and resumes paused')
}

export async function testFightTraits(page, url) {
  await setup(page, url)
  const results = await page.evaluate(async () => {
    const { battle, hero, bag, spells, map, flushLocalSave } = window.fight
    const { monstersForBiome } = await import('/src/data/monsters.ts')
    const { initialRandomState } = await import('/src/core/simulation.ts')
    hero.setState({ attributes: { ...hero.getState().attributes, vitalidade: 100, forca: 8 } })
    const stores = [hero, bag, spells, map]
    const base = stores.map(store => store.getState())
    const play = (monsterType, mode) => {
      stores.forEach((store, i) => store.setState(base[i], true))
      battle.setState({ combatRng: initialRandomState(20260617) })
      battle.getState().startBattle({ level: 12, monsterType, monsterRarity: 'rare' })
      const { attacker } = battle.getState()
      const step = () => battle.getState().advanceSwing(battle.getState())
      if (mode === 'offline') battle.getState().simulateBattle()
      else for (let i = 0; i < 2000 && !battle.getState().winner; i++) {
        step()
        // The rules of the species must survive a save in the middle of the fight.
        if (mode === 'resumed' && i === 4) {
          flushLocalSave()
          const saved = JSON.parse(localStorage['incremental-idle-battle']).state
          battle.setState(battle.persist.getOptions().merge(saved, battle.getState()), true)
        }
      }
      const { log, turn, player, enemy, winner, heroStatuses, combatRng } = battle.getState()
      return { attacker, log: log.slice(0, 15), turn, hp: player.hp, enemy: { ...enemy }, winner, heroStatuses, combatRng }
    }
    return monstersForBiome('desert').map(m => ['animated', 'resumed', 'offline'].map(mode => play(m.id, mode)))
  })
  assert.equal(results.length, 5)
  for (const [animated, resumed, offline] of results) {
    assert.ok(animated.winner && animated.enemy.trait)
    assert.equal(animated.attacker, animated.enemy.trait === 'ambush' ? 'enemy' : 'player')
    assert.deepEqual(offline, animated)
    assert.deepEqual(resumed, animated)
  }
  console.log('PASS: desert traits play the same live, resumed from a save and offline')
}

export async function testTierRewards(page, url) {
  await setup(page, url)
  const results = await page.evaluate(() => {
    const { hero, battle, map, grantVictoryRewards, getHeroDerived } = window.fight
    return ['forest', 'desert'].flatMap(biome => ['normal', 'boss', 'blue'].map(kind => {
      hero.setState({ level: 21, xp: 0, xpToNext: 100000 })
      map.setState({ biome, tilesPlaced: 12, pendingXp: 12,
        blueTowerBossPending: kind === 'blue' ? { '0,0': true } : {} })
      battle.getState().startBattle({ level: 21, monsterType: 'wolf', monsterRarity: 'rare',
        monsterVariant: kind === 'boss' ? 'boss' : null, encounterReward: { monsterLevel: 21, xp: 20, gold: 1 } })
      const enemy = { ...battle.getState().enemy, maxHp: 100, hp: 0 }
      battle.setState({ phase: 'over', winner: 'player', enemy })
      const grant = () => grantVictoryRewards({ ...getHeroDerived(), xpBonus: 1.25 })
      return [grant(), grant(), hero.getState().xp]
    }))
  })
  // Round each award once, including the hero bonus. Only the visit scales on boss tiles.
  for (const scale of [1, 1.5]) {
    for (const combat of [scale, 1, 1]) {
      assert.deepEqual(results.shift(), [true, false, Math.round(125 * combat)
        + Math.round(25 * combat) + Math.round(15 * scale)])
    }
  }
  console.log('PASS: hero bonus, tier XP, separate visits, exempt boss rewards and one settlement')
}

export async function testBossWorker(page, url) {
  await setup(page, url)
  const result = await page.evaluate(async () => {
    const { start, battle, flushLocalSave } = window.fight
    const { initialRandomState } = await import('/src/core/simulation.ts')
    const { createSession } = await import('/src/lib/session.ts')
    const { captureSession } = await import('/src/lib/sessionSnapshot.ts')
    start('boss')
    battle.setState({ attacker: 'enemy', combatRng: initialRandomState(73), speed: 1,
      enemy: { ...battle.getState().enemy, critChance: 0, statusChance: 0, atkSpeed: 1,
        furyMax: 4, fury: 3, magicDamage: 9.4 } })
    const session = structuredClone(captureSession())
    const totalMs = 4000
    const worker = new Worker('/src/lib/session.worker.ts?worker_file&type=module', { type: 'module' })
    const simulation = createSession(false)
    for (let ms = 0; ms < totalMs;) ms += simulation.advance()
    const online = captureSession().battle
    try {
      const offline = await new Promise((resolve, reject) => {
        worker.onerror = e => reject(Error(e.message))
        worker.onmessage = ({ data }) => {
          if (data.type === 'ready') resolve(data.session.battle)
          if (data.type === 'error') reject(Error(data.message))
        }
        worker.postMessage({ session, totalMs })
      })
      battle.setState({ speed: 0 })
      await flushLocalSave()
      return { online, offline }
    } finally { worker.terminate() }
  })
  const inspect = ({ player, enemy, combatRng, turn, attacker, hitLanded, phase, log }) =>
    ({ hp: player.hp, enemy, combatRng, turn, attacker, hitLanded, phase, log })
  assert.equal(result.online.log.filter(entry => entry.spell?.effectType === 'fizzle').length, 1)
  assert.equal(result.online.enemy.bossSpellIndex, 1)
  assert.deepEqual(inspect(result.offline), inspect(result.online))
  await page.reload()
  await ready(page)
  const resumed = await page.evaluate(async () => (await import('/src/lib/sessionSnapshot.ts')).captureSession().battle)
  assert.deepEqual(JSON.parse(JSON.stringify(inspect(resumed))), JSON.parse(JSON.stringify(inspect(result.online))))
  console.log('PASS: first boss cast fizzles once on seed 73, combat state matches Worker and reload')
}

export async function testXpMigration(page, url) {
  await page.addInitScript(() => {
    if (localStorage['incremental-idle-local-play']) return
    localStorage['incremental-idle-local-play'] = '1'
    const seed = (key, state) => { localStorage['incremental-idle-' + key] = JSON.stringify({ version: 2, state }) }
    seed('hero', { level: 60, xp: 671375, xpToNext: 671376, freePoints: 3 })
    seed('battle', { speed: 0 })
    seed('map', { autoExplore: 'manual', scene: 'map' })
  })
  await page.goto(url)
  const read = async amount => {
    await ready(page)
    return page.evaluate(async gain => {
      const { hero, flushLocalSave } = window.fight
      if (gain) hero.getState().gainXp(gain, 1)
      await flushLocalSave()
      const { level, xp, xpToNext, freePoints } = hero.getState()
      return [level, xp, xpToNext, freePoints]
    }, amount)
  }
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(await read(0), [60, 671375, 671376, 3])
    await page.reload()
  }
  assert.deepEqual(await read(6), [61, 5, 1546362, 6])
  await page.reload()
  assert.deepEqual(await read(0), [61, 5, 1546362, 6])
  // Merge a partial legacy save using the same persistence adapter as reload.
  const repaired = await page.evaluate(() => {
    const { hero } = window.fight
    const merge = hero.persist.getOptions().merge
    return [undefined, 0, 102].map(xpToNext => {
      const saved = { level: 60, xp: 700000, xpToNext }
      const state = merge(saved, hero.getInitialState())
      return [state.level, state.xp, state.xpToNext]
    })
  })
  for (const state of repaired) assert.deepEqual(state, [60, 700000, 1439376])
  console.log('PASS: legacy XP threshold, exact overflow, reload, missing or stale cost repaired without level-up')
}
