import assert from 'node:assert/strict'

// Called by the synthetic Vite runner: node tests/sandbox.mjs testSaveFrequency
const seed = 20260617

async function ready(page) {
  // The guest gate precedes game imports. HeroPanel belongs to the battle tab.
  await page.getByRole('button', { name: 'Configurações', exact: true }).waitFor()
}

async function prepare(page, url, scenario) {
  await page.addInitScript(() => {
    // Capture the native clock before Playwright replaces it for deterministic ticks.
    window.measureNow = performance.now.bind(performance)
    if (localStorage['incremental-idle-local-play']) return
    localStorage['incremental-idle-local-play'] = '1'
    const entry = state => JSON.stringify({ state, version: 2 })
    localStorage['incremental-idle-map'] = entry({ scene: 'home', autoExplore: 'manual' })
    localStorage['incremental-idle-hero'] = entry({ skipCharges: 0 })
  })
  await page.clock.install({ time: new Date('2026-06-17T12:00:00Z') })
  await page.clock.pauseAt(new Date('2026-06-17T12:01:00Z'))
  await page.goto(url)
  await ready(page)
  await page.evaluate(async ({ scenario, seed }) => {
    const { useMapStore: map, gridKey, tileGenerationIntervalMs } = await import('/src/store/mapStore.ts')
    const { useBattleStore: battle } = await import('/src/store/battleStore.ts')
    const { useHeroStore: hero } = await import('/src/store/heroStore.ts')
    const { useSpellStore: spells } = await import('/src/store/spellStore.ts')
    const { useUIStore: ui } = await import('/src/store/uiStore.ts')
    const { initialRandomState } = await import('/src/core/simulation.ts')
    const { resumeProgress, saveCursor } = await import('/src/modules/progression/simulation.ts')
    const { getHeroDerived } = await import('/src/lib/heroDerived.ts')
    const { checkpoint } = resumeProgress(hero.getState(), spells.getState(), () => seed)
    spells.setState({ progression: saveCursor(checkpoint, seed) })
    map.setState({ worldRng: initialRandomState(seed), fogSeed: seed, deck: [] })
    // Empty roads also trigger encounters. Hold the same fight on both grids.
    if (scenario !== 'home') {
      map.setState({ scene: 'map' })
      battle.setState({ combatRng: initialRandomState(seed) })
      battle.getState().startBattle({ level: 1, monsterType: 'wolf', monsterRarity: 'rare' })
      const enemy = { ...battle.getState().enemy, hp: 10000, maxHp: 10000, dodgeChance: 0, atk: 1 }
      battle.setState({ enemy, comboSize: 1, hitsLeft: 1 })
    }
    if (scenario === 'map') {
      const grid = {}
      const origin = map.getState().grid['0,0']
      for (let x = 0; x < 32; x++) {
        for (let y = 0; y < 32; y++) {
          const id = gridKey(x, y)
          grid[id] = { ...origin, id, x, y }
        }
      }
      const tilesPlaced = Object.keys(grid).length - 1
      const interval = tileGenerationIntervalMs(getHeroDerived().moveSpeed, tilesPlaced)
      map.setState({ scene: 'map', grid, tilesPlaced, easyTilesRemaining: 0, deckAccum: interval - 5000 })
      ui.getState().setActiveTab('map')
    }
    battle.getState().setSpeed(0)
  }, { scenario, seed })
  // Allow lazy tab rendering while paused. Align the 5 s activity timer for every run.
  await page.clock.runFor(5000)
  if (scenario === 'map') await page.getByRole('button', { name: /Manual/ }).waitFor()
  await page.evaluate(async () => {
    const { useBattleStore } = await import('/src/store/battleStore.ts')
    useBattleStore.getState().setSpeed(1)
  })
}

async function measure(page) {
  await page.evaluate(async () => {
    const { flushLocalSave, SAVE_KEYS, SAVE_SCHEMA_VERSION } = await import('/src/store/save.ts')
    const { SAVE_JOURNAL_KEY } = await import('/src/core/saveJournal.ts')
    const { DECK_CLOCK_KEY } = await import('/src/core/localMap.ts')
    flushLocalSave()
    const stores = new Map(Object.entries(SAVE_KEYS).map(([name, key]) => [key, name]))
    const metrics = { serialized: 0, written: 0, journals: 0, byStore: {}, mapBytes: 0,
      clocks: 0, clockBytes: 0, mapSerializations: 0,
      journalBytes: 0, peakJournalBytes: 0, stringifyMs: 0, setItemMs: 0 }
    const encoder = new TextEncoder()
    const now = window.measureNow
    const stringify = JSON.stringify
    const setItem = Storage.prototype.setItem
    JSON.stringify = function (obj, ...args) {
      if (!obj?.state || obj.version !== SAVE_SCHEMA_VERSION) return stringify.call(this, obj, ...args)
      metrics.serialized++
      if (obj.state.grid) metrics.mapSerializations++
      const start = now()
      const result = stringify.call(this, obj, ...args)
      metrics.stringifyMs += now() - start
      return result
    }
    Storage.prototype.setItem = function (key, value) {
      if (this !== localStorage || (key !== SAVE_JOURNAL_KEY && key !== DECK_CLOCK_KEY && !stores.has(key))) {
        return setItem.call(this, key, value)
      }
      const start = now()
      setItem.call(this, key, value)
      metrics.setItemMs += now() - start
      if (key === DECK_CLOCK_KEY) {
        metrics.clocks++
        metrics.clockBytes += encoder.encode(value).length
      }
      if (key === SAVE_JOURNAL_KEY) {
        const bytes = encoder.encode(value).length
        metrics.journals++
        metrics.journalBytes += bytes
        metrics.peakJournalBytes = Math.max(metrics.peakJournalBytes, bytes)
      }
      const name = stores.get(key)
      if (!name) return
      metrics.written++
      metrics.byStore[name] = (metrics.byStore[name] ?? 0) + 1
      if (key === SAVE_KEYS.map) metrics.mapBytes += encoder.encode(value).length
    }
    window.savedMs = () => JSON.parse(localStorage.getItem(SAVE_KEYS.spells)).state.progression.nowMs
    window.endMeasure = () => {
      JSON.stringify = stringify
      Storage.prototype.setItem = setItem
      return metrics
    }
  })
  // Sample after all timers due at each boundary, without forcing a final save.
  let maxPendingMs = 0
  for (let elapsed = 200; elapsed <= 10000; elapsed += 200) {
    await page.clock.runFor(200)
    const lag = elapsed - await page.evaluate(() => window.savedMs())
    assert.ok(lag >= 0 && lag <= 1000, `At ${elapsed} ms the save lags by ${lag} ms`)
    maxPendingMs = Math.max(maxPendingMs, lag)
  }
  assert.equal(await page.evaluate(() => window.savedMs()), 10000)
  return { ...await page.evaluate(() => window.endMeasure()), maxPendingMs }
}

// Read without capturing a save snapshot: that would drain the very batch under test.
async function progress(page) {
  return page.evaluate(async () => {
    const { useHeroStore } = await import('/src/store/heroStore.ts')
    const { useSpellStore } = await import('/src/store/spellStore.ts')
    const { useBattleStore } = await import('/src/store/battleStore.ts')
    const { useMapStore } = await import('/src/store/mapStore.ts')
    const { wordSand, progression } = useSpellStore.getState()
    const { timeline, phase, turn, hitLanded, enemy, player, combatRng, log } = useBattleStore.getState()
    const { scene, grid, deck, deckAccum, worldRng } = useMapStore.getState()
    return {
      wordSand, progression, skipCharges: useHeroStore.getState().skipCharges,
      timeline, phase, turn, hitLanded, enemyHp: enemy.hp, hp: player.hp, combatRng, log,
      scene, cells: Object.keys(grid).length, deck, deckAccum, worldRng,
    }
  })
}

async function crashRenderer(page, browser) {
  assert.deepEqual(browser.contexts(), [page.context()])
  assert.deepEqual(page.context().pages(), [page])
  if (process.platform === 'linux') {
    // Page.crash can hang on hosted Linux. Only target renderers (including a
    // possible spare) reported by this test's disposable, single-page browser.
    const cdp = await browser.newBrowserCDPSession()
    const { processInfo } = await cdp.send('SystemInfo.getProcessInfo')
    const renderers = processInfo.filter(info => info.type === 'renderer')
    assert.ok(renderers.length && renderers.every(({ id }) =>
      Number.isSafeInteger(id) && id > 1 && id !== process.pid))
    const crashed = page.waitForEvent('crash', { timeout: 30000 })
    for (const { id } of renderers) process.kill(id, 'SIGKILL')
    await crashed
    return
  }
  const cdp = await page.context().newCDPSession(page)
  const crashed = page.waitForEvent('crash', { timeout: 30000 })
  void cdp.send('Page.crash').catch(() => {}) // Response may be lost with the renderer.
  await crashed
}

async function interrupt(page, url, confirmed, browser) {
  await page.clock.runFor(1000)
  const pending = await progress(page)
  const savedMs = await page.evaluate(() => window.savedMs())
  assert.equal(savedMs, confirmed.progression.nowMs)
  assert.equal(pending.progression.nowMs - savedMs, 1000)
  assert.ok(pending.wordSand > confirmed.wordSand && pending.skipCharges > confirmed.skipCharges)

  // reload/close may run pagehide and save. Crash only this isolated renderer.
  await crashRenderer(page, browser)
  await page.close()
  const reopened = await page.context().newPage()
  await reopened.goto(url)
  await ready(reopened)
  const restored = await progress(reopened)
  assert.deepEqual(restored, confirmed)
  await reopened.clock.runFor(1000)
  assert.deepEqual(await progress(reopened), pending)
  console.log('Renderer crash: lost ms', pending.progression.nowMs - restored.progression.nowMs,
    'sand', (pending.wordSand - restored.wordSand).toFixed(3), 'replay matched')
}

export async function benchmark(page, url, scenario, browser) {
  await prepare(page, url, scenario)
  const metrics = await measure(page)
  const confirmed = await progress(page)
  console.log('10s online guest:', scenario, metrics)
  assert.equal(confirmed.progression.nowMs, 10000)
  assert.ok(Math.abs(confirmed.wordSand - 0.73) < 1e-9)
  assert.ok(confirmed.skipCharges > 0)
  const stores = ['hero', 'spells']
  if (scenario !== 'home') stores.push('battle')
  assert.ok(metrics.journals > 0 && metrics.journals <= 12)
  assert.ok(metrics.journalBytes > metrics.mapBytes)
  assert.ok(metrics.serialized <= 12 * stores.length + 2)
  // The first syncFromHero can serialize an unchanged battle, deduplicated by the journal.
  assert.ok(metrics.serialized >= metrics.written && metrics.serialized <= metrics.written + 1)
  for (const name of stores) assert.equal(metrics.byStore[name], metrics.journals)
  assert.equal(metrics.clocks, metrics.journals)
  assert.ok(metrics.clockBytes < 128 * metrics.clocks)
  assert.equal(metrics.mapSerializations, metrics.byStore.map ?? 0)
  // First fog reveal and one draw can change the whole map, not passive cooldown ticks.
  assert.ok(metrics.mapSerializations <= (scenario === 'map' ? 2 : 1))
  if (scenario === 'home') return
  assert.equal(confirmed.scene, 'map')
  assert.ok(confirmed.turn > 0 && confirmed.enemyHp < 10000 && confirmed.log.length > 0)
  assert.ok(['idle', 'attacking'].includes(confirmed.phase))
  if (scenario === 'map') {
    assert.equal(confirmed.cells, 1024)
    assert.equal(confirmed.deck.length, 1)
    assert.ok(metrics.mapBytes > 100000 && metrics.mapBytes < 300000)
    assert.ok(metrics.journalBytes < 450000)
    assert.ok(metrics.peakJournalBytes > 100000)
  }
  await interrupt(page, url, confirmed, browser)
}
