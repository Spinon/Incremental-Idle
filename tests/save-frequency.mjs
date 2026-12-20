import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { benchmark } from './save-benchmark.mjs'

export async function testMapClock(page, url) {
  await page.addInitScript(() => {
    if (localStorage.seeded) return
    localStorage.seeded = '1'
    localStorage['incremental-idle-local-play'] = '1'
    localStorage['incremental-idle-battle'] = JSON.stringify({ state: { speed: 0 }, version: 2 })
    localStorage['incremental-idle-map'] = JSON.stringify({ state: { deckAccum: 99, scene: 'home' }, version: 2 })
  })
  const ready = () => page.getByRole('button', { name: 'Configurações', exact: true }).waitFor()
  await page.goto(url)
  await ready()
  const check = await page.evaluate(async () => {
    const { useMapStore: map } = await import('/src/store/mapStore.ts')
    const { SAVE_KEYS, flushLocalSave, captureLocalSaveSnapshot, beginOfflinePreview,
      finishOfflinePreview, applyLocalSaveSnapshot } = await import('/src/store/save.ts')
    const { DECK_CLOCK_KEY } = await import('/src/core/localMap.ts')
    const key = SAVE_KEYS.map
    const read = () => JSON.parse(captureLocalSaveSnapshot().entries[key])
    const legacy = map.getState().deckAccum
    map.setState({ deckAccum: 200 })
    flushLocalSave()
    const original = localStorage[key]
    map.setState({ deckAccum: 400.5 })
    const captured = captureLocalSaveSnapshot()
    const unchanged = original === localStorage[key]
    const portable = JSON.parse(captured.entries[key])
    beginOfflinePreview()
    map.setState({ deckAccum: 600 })
    const pending = JSON.parse(localStorage[DECK_CLOCK_KEY]).deckAccum
    const accepted = finishOfflinePreview(true)
    const after = read().state.deckAccum
    map.setState({ deckAccum: 800 })
    flushLocalSave()
    map.setState({ deckAccum: 1000 })
    flushLocalSave()
    applyLocalSaveSnapshot(captured)
    const backup = JSON.parse(localStorage['incremental-idle-migration-backup'])
    return { legacy, unchanged, portable: portable.state.deckAccum, pending, accepted, after,
      internal: Object.hasOwn(portable, 'localMapId') || Object.hasOwn(captured.entries, DECK_CLOCK_KEY),
      backup: JSON.parse(backup[key]).state.deckAccum, restored: read().state.deckAccum,
      stale: localStorage.getItem(DECK_CLOCK_KEY) }
  })
  assert.deepEqual(check, { legacy: 99, unchanged: true, portable: 400.5, internal: false,
    pending: 400.5, accepted: true, after: 600, backup: 1000, restored: 400.5, stale: null })
  await page.reload()
  await ready()
  const discard = await page.evaluate(async () => {
    const { useMapStore: map } = await import('/src/store/mapStore.ts')
    const { flushLocalSave, beginOfflinePreview, finishOfflinePreview } = await import('/src/store/save.ts')
    const { DECK_CLOCK_KEY } = await import('/src/core/localMap.ts')
    const restored = map.getState().deckAccum
    map.setState({ deckAccum: 1200 })
    flushLocalSave()
    beginOfflinePreview()
    map.setState({ deckAccum: 7777 })
    finishOfflinePreview(false)
    return [restored, JSON.parse(localStorage[DECK_CLOCK_KEY]).deckAccum]
  })
  assert.deepEqual(discard, [400.5, 1200])
  await page.evaluate(() => localStorage.removeItem('incremental-idle-deck-clock'))
  await page.reload()
  await page.getByTestId('save-recovery').waitFor()
  await page.getByTestId('restore-save-backup').click()
  await page.getByTestId('confirm-save-restore').click()
  await ready()
  assert.equal(await page.evaluate(async () =>
    (await import('/src/store/mapStore.ts')).useMapStore.getState().deckAccum), 1000)
  console.log('PASS: map clock, portable snapshot, preview accept/discard, missing clock and backup restore')
}

export async function testSaveFrequency(page, url) {
  await benchmark(page, url, 'home')
  await page.clock.runFor(200)
  await page.evaluate(async () => {
    const { useHeroStore } = await import('/src/store/heroStore.ts')
    useHeroStore.getState().earnGold(42)
  })
  assert.equal(await page.evaluate(() => window.savedMs()), 10200)
  const gold = await page.evaluate(() => JSON.parse(localStorage['incremental-idle-hero']).state.gold)
  assert.equal(gold, 42)
  await page.evaluate(async () => {
    const { useHeroStore } = await import('/src/store/heroStore.ts')
    const { useBattleStore } = await import('/src/store/battleStore.ts')
    const { useNotifStore } = await import('/src/store/notifStore.ts')
    useHeroStore.getState().gainXp(1)
    useBattleStore.getState().setSkipAnim(true)
    useNotifStore.getState().setPaused(true)
  })
  const { hero, battle, notifs } = await page.evaluate(() => ({
    hero: JSON.parse(localStorage['incremental-idle-hero']).state,
    battle: JSON.parse(localStorage['incremental-idle-battle']).state,
    notifs: JSON.parse(localStorage['incremental-idle-notifs']).state,
  }))
  assert.deepEqual(notifs, { enabled: true })
  assert.equal(battle.encounterId, undefined)
  assert.notEqual(battle.skipAnim, true)
  assert.equal(hero.xp, 1)
  for (const key of ['lastGoldGain', 'lastGoldGainAt', 'goldGainVersion', 'lastXpGain', 'lastXpGainAt', 'xpGainVersion']) {
    assert.equal(hero[key], undefined, key)
  }
  await page.clock.runFor(400)
  assert.equal(await page.evaluate(() => window.savedMs()), 10200)
  const last = await page.evaluate(async () => {
    const { useSpellStore } = await import('/src/store/spellStore.ts')
    return useSpellStore.getState().wordSand
  })
  await page.reload()
  const restored = await page.evaluate(() => JSON.parse(localStorage['incremental-idle-spells']).state)
  assert.equal(restored.progression.nowMs, 10600)
  assert.equal(restored.wordSand, last)

  // Each renderer crash needs its own disposable guest storage and tab lock.
  for (const scenario of ['combat', 'map']) {
    const browser = await chromium.launch()
    try {
      const context = await browser.newContext({ serviceWorkers: 'block' })
      await context.routeWebSocket('**/*', socket => socket.close())
      context.setDefaultTimeout(8000)
      const errors = []
      context.on('weberror', error => errors.push(error.error().message))
      await context.route('**/*', route => route.request().url().startsWith(url) ? route.continue() : route.abort())
      await benchmark(await context.newPage(), url, scenario, browser)
      assert.deepEqual(errors, [])
    } finally {
      await browser.close()
    }
  }
}
