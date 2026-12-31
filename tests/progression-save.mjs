import assert from 'node:assert/strict'
import { createCycle } from '../src/modules/progression/cycle.ts'

const absenceMs = 60_000
// The first six unprotected draws of seed 3 would all be duplicates.
const legacySpells = { wordSand: 0, wordBitCredits: 0, wordBits: {},
  earnedWordIds: ['ignis', 'unda', 'aura', 'mortis', 'umbra', 'mutare'] }
const wordState = ({ wordSand, wordBitCredits, wordBits, earnedWordIds, wordBitMisses = 0 }) =>
  ({ wordSand, wordBitCredits, wordBits, earnedWordIds, wordBitMisses })

function assertCheckpoint(actual, expected, seed) {
  assert.equal(actual.version, 'progression/1')
  assert.equal(actual.seed, seed, 'the seed stays with the save')
  assert.equal(actual.nowMs, expected.nowMs, 'only accepted simulation time advances the clock')
  assert.deepEqual(actual.rng, expected.rng, 'the saved RNG matches uninterrupted CORE replay')
}

export async function testProgressionSave(page, url) {
  const wallTime = Date.UTC(2026, 5, 17)
  // Keep Date.now() fixed across reloads while runFor drives the online game loop.
  await page.clock.install({ time: wallTime })
  await page.clock.setFixedTime(wallTime)
  await page.addInitScript(({ legacySpells, absentSince }) => {
    const persist = state => JSON.stringify({ state, version: 2 })
    if (!localStorage['incremental-idle-local-play']) {
      localStorage['incremental-idle-local-play'] = '1'
      localStorage['incremental-idle-settings'] = persist({ lang: 'pt' })
      localStorage['incremental-idle-battle'] = persist({ speed: 0 })
      localStorage['incremental-idle-map'] = persist({ scene: 'home', autoExplore: 'manual', fogSeed: (3 ^ 0x9e3779b9) >>> 0 })
      localStorage['incremental-idle-spells'] = persist(legacySpells)
    }
    if (sessionStorage.getItem('progression-save-away') === '1') {
      sessionStorage.removeItem('progression-save-away')
      localStorage['incremental-idle-last-active-at'] = String(absentSince)
    }
  }, { legacySpells, absentSince: wallTime - absenceMs })

  const button = name => page.getByRole('button', { name, exact: true })
  const ready = () => button('Configurações').waitFor()
  const persisted = () => page.evaluate(() => ({
    spells: JSON.parse(localStorage['incremental-idle-spells']).state,
    speed: JSON.parse(localStorage['incremental-idle-battle']).state.speed,
  }))
  const readCommitted = async () => {
    const saved = await persisted()
    const live = await page.evaluate(async () => {
      const { useSpellStore } = await import('/src/store/spellStore.ts')
      const { useBattleStore } = await import('/src/store/battleStore.ts')
      const { progression, wordSand, wordBitCredits, wordBits, earnedWordIds, wordBitMisses } = useSpellStore.getState()
      return { progression, wordSand, wordBitCredits, wordBits, earnedWordIds, wordBitMisses, speed: useBattleStore.getState().speed }
    })
    assert.equal(live.speed, 0, 'guest remains paused')
    assert.equal(saved.speed, 0, 'pause is persisted')
    assert.deepEqual(live.progression, saved.spells.progression, 'checkpoint in store and save')
    assert.deepEqual(wordState(live), wordState(saved.spells), 'word balances in store and save')
    return { ...wordState(live), progression: live.progression }
  }
  const act = action => page.evaluate(async action => {
    const { useSpellStore } = await import('/src/store/spellStore.ts')
    const spells = useSpellStore.getState()
    if (action === 'purchase') return spells.generateWordBit()
    if (action === 'credit') return spells.grantWordBitCredits(1)
    if (action === 'reward') return spells.grantRandomWordBits(4)
    throw new Error('Unknown spell action: ' + action)
  }, action)
  const replay = (seed, rewards = 0, untilMs = 0) => page.evaluate(async ({ seed, rewards, untilMs, legacySpells }) => {
    const { progression, readProgress } = await import('/src/modules/progression/simulation.ts')
    const initial = readProgress({ schemaVersion: 2, entries: {
      'incremental-idle-spells': JSON.stringify({ state: { ...legacySpells, wordBitCredits: 1 }, version: 2 }),
    } })
    const sources = ['purchase', ...Array(rewards).fill('reward')]
    return progression.run(progression.start(initial, seed),
      sources.map(source => ({ atMs: 0, value: { type: 'wordBit', source } })), untilMs)
  }, { seed, rewards, untilMs, legacySpells })
  const assertStaysPaused = async expected => {
    await page.clock.runFor(1000)
    assert.deepEqual(await readCommitted(), expected, 'online ticks do not advance paused progression')
  }

  await page.goto(url)
  await ready()
  const legacy = { ...wordState(legacySpells), progression: undefined }
  await assertStaysPaused(legacy)
  assert.equal(await act('purchase'), null)
  assert.deepEqual(await readCommitted(), legacy, 'a denied purchase does not initialize progression')
  await act('credit')
  assert.deepEqual(await readCommitted(), { ...legacy, wordBitCredits: 1 }, 'granting a credit is not a draw')

  const id = await act('purchase')
  const first = await readCommitted()
  assert.ok(first.progression, 'the first successful draw creates a checkpoint')
  const { seed } = first.progression
  assert.ok(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff, 'seed is a uint32')
  const initialRoll = await replay(seed)
  assert.equal(id, initialRoll.events[0].value.id)
  assertCheckpoint(first.progression, initialRoll.checkpoint, seed)
  assert.deepEqual(wordState(first), wordState(initialRoll.checkpoint.state))
  assert.equal(await act('purchase'), null)
  assert.deepEqual(await readCommitted(), first, 'a denied purchase does not consume RNG')

  await page.reload()
  await ready()
  assert.deepEqual(await readCommitted(), first, 'the first checkpoint survives reload')
  await act('reward')
  const before = await readCommitted()
  const continued = (await replay(seed, 4)).checkpoint
  assert.equal(before.wordBitMisses, 5)
  assert.deepEqual(wordState(before), wordState(continued.state))
  assertCheckpoint(before.progression, continued, seed)

  const baseline = await persisted()
  const accept = button('Usar progresso')
  const openPreview = async () => {
    await page.evaluate(() => sessionStorage.setItem('progression-save-away', '1'))
    await page.reload()
    await accept.waitFor()
    assert.deepEqual(await persisted(), baseline, 'offline preview does not commit gains, time or RNG')
  }
  await openPreview()
  await button('Descartar').click()
  await ready()
  await assertStaysPaused(before)

  await openPreview()
  await accept.click()
  await ready()
  const accepted = await readCommitted()
  const expected = (await replay(seed, 4, absenceMs)).checkpoint
  assert.equal(accepted.wordBitMisses, 5)
  assert.ok(accepted.wordSand > before.wordSand, 'acceptance grants offline sand while paused')
  assert.ok(Math.abs(accepted.wordSand - expected.state.wordSand) < 1e-9, 'exactly one absence worth of sand')
  assertCheckpoint(accepted.progression, expected, seed)
  await assertStaysPaused(accepted)
  await page.reload()
  await ready()
  await assertStaysPaused(accepted)
  await act('credit')
  assert.equal((await readCommitted()).wordBitMisses, 5)
  const guaranteed = await act('purchase')
  const after = await readCommitted()
  assert.equal(after.wordBits[guaranteed], 1)
  assert.equal(after.wordBitMisses, 0)
  assert.equal(after.wordBitCredits, 0)
  assert.equal(after.wordSand, accepted.wordSand)
  assertCheckpoint(after.progression, (await replay(seed, 5, absenceMs)).checkpoint, seed)
  console.log('PASS: guest progression persists RNG and keeps pause after accepting or discarding offline progress')
}

export async function testProgressionConflict(page, url) {
  await checkStreamConflict(page, url, 'spells')
}

export async function testFightConflict(page, url) {
  await checkStreamConflict(page, url, 'battle')
}

export async function testPartyConflict(page, url) {
  await checkStreamConflict(page, url, 'party')
}

export async function testWorldConflict(page, url) {
  await checkStreamConflict(page, url, 'map')
}

export async function testCycleConflict(page, url) {
  await checkStreamConflict(page, url, 'cycle')
}

export async function testAchievementConflict(page, url) {
  await checkStreamConflict(page, url, 'achievements')
}

export async function testAchievementUpgrade(page, url) {
  const old = createCycle()
  delete old.achievements
  old.lifetime.victories = 100
  old.existence.victories = 100
  old.journey.victories = 4
  await page.addInitScript(cycle => {
    if (localStorage['incremental-idle-local-play']) return
    localStorage['incremental-idle-local-play'] = '1'
    const save = state => JSON.stringify({ version: 2, state })
    localStorage['incremental-idle-battle'] = save({ speed: 0 })
    localStorage['incremental-idle-map'] = save({ cycle, tilesPlaced: 200, scene: 'home' })
  }, old)
  const read = async () => {
    await page.locator('#hero-panel').waitFor({ state: 'attached' })
    return page.evaluate(async () => {
      const { useMapStore: map } = await import('/src/store/mapStore.ts')
      return map.getState().cycle.achievements
    })
  }
  await page.goto(url)
  // A legacy journey at 200 tiles opens the White Tower notice on the map.
  const notice = page.getByTestId('interruption')
  await notice.getByRole('button', { name: /Continuar/ }).click()
  await notice.waitFor({ state: 'detached' })
  await page.locator('nav [data-tab="battle"]:visible').click()
  const earned = await read()
  assert.deepEqual(earned, { version: 1, unlocked: ['first-victory'], points: 10, lifetimePoints: 10 })
  await page.evaluate(async () => {
    const { useMapStore: map } = await import('/src/store/mapStore.ts')
    const { flushLocalSave } = await import('/src/store/save.ts')
    map.getState().recordProgress('victories')
    flushLocalSave()
  })
  await page.reload()
  assert.deepEqual(await read(), earned)
  assert.equal(await notice.count(), 0)
  console.log('PASS: legacy cycle grants only proven achievements once, without deriving past journeys')
}

async function checkStreamConflict(page, url, store) {
  await page.addInitScript(() => { localStorage.actor = 'alice' })
  await page.goto(url)
  const button = name => page.getByRole('button', { name, exact: true })
  await page.waitForFunction(() => window.testReady?.() && !!localStorage['mock:alice:default'])
  await button('Configurações').waitFor()
  const local = () => page.evaluate(async store => {
    if (store === 'cycle' || store === 'achievements') {
      const { saveStorage } = await import('/src/store/save.ts')
      return JSON.parse(saveStorage.getItem('incremental-idle-map')).state.cycle
    }
    const { state } = JSON.parse(localStorage['ii:save:alice:default:incremental-idle-' + store])
    if (store === 'party') return state.partyRng
    return store === 'map' ? state.worldRng : store === 'battle' ? state.combatRng : state.progression
  }, store)
  const [before, other] = await page.evaluate(async store => {
    const { useBattleStore } = await import('/src/store/battleStore.ts')
    const { useSpellStore } = await import('/src/store/spellStore.ts')
    const { useCloudSaveStore } = await import('/src/store/cloudSaveStore.ts')
    const { useMapStore } = await import('/src/store/mapStore.ts')
    useBattleStore.getState().setSpeed(0)
    useSpellStore.getState().grantRandomWordBits(1)
    const cycle = store === 'cycle' || store === 'achievements'
    if (cycle) useMapStore.getState().recordProgress('victories')
    if (store === 'party') {
      const { usePartyStore } = await import('/src/store/partyStore.ts')
      usePartyStore.getState().assignToSlot('slot_2', usePartyStore.getState().knownNpcs[0].id)
    }
    if (!await useCloudSaveStore.getState().pushLocalSave(true)) throw Error('upload failed')
    const row = JSON.parse(localStorage['mock:alice:default'])
    const key = 'incremental-idle-' + (cycle ? 'map' : store)
    const saved = JSON.parse(row.save_data.entries[key])
    // Identical public summaries, save ID and timestamps. Only one stream differs.
    if (cycle) {
      if (store === 'achievements') {
        const { spendAchievementPoints } = await import('/src/modules/progression/achievements.ts')
        if (!spendAchievementPoints(saved.state.cycle.achievements, 5)) throw Error('not enough points')
      } else {
        const { recordProgress } = await import('/src/modules/progression/cycle.ts')
        recordProgress(saved.state.cycle, 'victories')
      }
      row.save_data.entries[key] = JSON.stringify(saved)
      localStorage['mock:alice:default'] = JSON.stringify(row)
      return [useMapStore.getState().cycle, saved.state.cycle]
    }
    const rng = store === 'party' ? saved.state.partyRng : store === 'map' ? saved.state.worldRng
      : store === 'battle' ? saved.state.combatRng : saved.state.progression.rng
    rng[0] ^= 1
    row.save_data.entries[key] = JSON.stringify(saved)
    localStorage['mock:alice:default'] = JSON.stringify(row)
    if (store === 'party') {
      const { usePartyStore } = await import('/src/store/partyStore.ts')
      return [usePartyStore.getState().partyRng, saved.state.partyRng]
    }
    if (store === 'map') return [useMapStore.getState().worldRng, saved.state.worldRng]
    return store === 'battle' ? [useBattleStore.getState().combatRng, saved.state.combatRng]
      : [useSpellStore.getState().progression, saved.state.progression]
  }, store)
  assert.notDeepEqual(before, other)
  await page.reload()
  await button('Manter local').waitFor()
  assert.deepEqual(await local(), before)
  await Promise.all([page.waitForEvent('load'), button('Restaurar nuvem').click()])
  await button('Configurações').waitFor()
  assert.deepEqual(await local(), other)
  console.log('PASS: divergent ' + store + ' streams at the same timestamp require explicit conflict resolution')
}
