import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { validateAchievements } from '../scripts/content-achievements.mjs'
import { ACHIEVEMENTS } from '../src/data/achievements.ts'
import { HERO_SKINS } from '../src/data/skins.ts'
import { assertSaveEntry } from '../src/core/saveValidation.ts'
import { SAVE_KEYS, SAVE_SCHEMA_VERSION } from '../src/core/saveSchema.ts'
import {
  createCycle, cycleRevision, endExistence, endJourney, recordProgress, restoreCycle, validCycle,
} from '../src/modules/progression/cycle.ts'
import {
  achievementProgress, buySkin, equipSkin, equipTitle, spendAchievementPoints, unlockAchievements,
} from '../src/modules/progression/achievements.ts'

function validate(cycle) {
  assertSaveEntry(SAVE_KEYS.map, JSON.stringify({ version: SAVE_SCHEMA_VERSION, state: { cycle } }), SAVE_SCHEMA_VERSION)
}

test('tiers pay once even when crossed together and survive every cycle boundary', () => {
  const cycle = createCycle()
  recordProgress(cycle, 'victories', 1000)
  const earned = structuredClone(cycle.achievements)
  assert.deepEqual(earned.unlocked, ['first-victory', 'hold-the-line', 'thousand-victories'])
  assert.equal(earned.points, 85)
  assert.equal(earned.lifetimePoints, 85)
  for (const reason of ['defeat', 'stuck', 'manual']) {
    endJourney(cycle, reason)
    recordProgress(cycle, 'victories', 1000)
    assert.deepEqual(cycle.achievements, earned)
  }
  for (let i = 0; i < 10; i++) endExistence(cycle)
  assert.deepEqual(cycle.achievements, earned, 'no active Remort awards')
  const progress = achievementProgress(cycle, 'pt').find(a => a.id === 'hold-the-line')
  assert.equal(progress.unlocked, true)
  assert.equal(progress.goals[0].current, 50)
  assert.equal(progress.title, 'Vanguarda')
  assert.deepEqual(restoreCycle(cycle).achievements, earned)
  assert.deepEqual(createCycle().achievements.unlocked, [])
  validate(cycle)
})

test('goals respect their scope and can be reached in either order', () => {
  for (const [first, second] of [['victories', 'explorerVictories'], ['explorerVictories', 'victories']]) {
    const cycle = createCycle()
    recordProgress(cycle, first, 25)
    endJourney(cycle, 'manual')
    recordProgress(cycle, second, 25)
    assert.ok(!cycle.achievements.unlocked.includes('two-fronts'))
    recordProgress(cycle, first, 25)
    assert.ok(cycle.achievements.unlocked.includes('two-fronts'))
    recordProgress(cycle, 'spellsCreated', 6)
    endJourney(cycle, 'stuck')
    recordProgress(cycle, 'spellsCreated', 4)
    assert.ok(cycle.achievements.unlocked.includes('grimoire'))
    validate(cycle)
  }
  const cycle = createCycle()
  recordProgress(cycle, 'spellsCreated', 6)
  endExistence(cycle)
  recordProgress(cycle, 'spellsCreated', 4)
  assert.deepEqual(cycle.achievements.unlocked, ['first-spell'])
})

test('secrets reveal no goals, titles or awards before completion, including in English', () => {
  const cycle = createCycle()
  const i = ACHIEVEMENTS.findIndex(a => a.id === 'scarlet-crown')
  recordProgress(cycle, 'redTowersCleared', 2)
  for (const lang of ['pt', 'en']) assert.deepEqual(achievementProgress(cycle, lang)[i], { hidden: true })
  recordProgress(cycle, 'redTowersCleared')
  assert.equal(achievementProgress(cycle, 'pt')[i].name, 'Coroa escarlate')
  assert.equal(achievementProgress(cycle, 'en')[i].title, 'Scarlet Sovereign')
})

test('spending changes the save revision, not unlocks, titles or historical points', () => {
  const cycle = createCycle()
  recordProgress(cycle, 'redTowersCleared')
  const revision = cycleRevision(cycle)
  const rewards = cycle.achievements
  for (const cost of [0, -1, NaN, Infinity, 1.25, 31]) assert.equal(spendAchievementPoints(rewards, cost), false)
  assert.equal(cycleRevision(cycle), revision)
  assert.ok(spendAchievementPoints(rewards, 30))
  assert.ok(!spendAchievementPoints(rewards, 30))
  assert.notEqual(cycleRevision(cycle), revision)
  const resumed = restoreCycle(JSON.parse(JSON.stringify(cycle)))
  unlockAchievements(resumed)
  assert.deepEqual(resumed.achievements, { version: 1, points: 0, lifetimePoints: 30, unlocked: ['red-tower'] })
  assert.equal(achievementProgress(resumed, 'en').find(a => a.id === 'red-tower').title, 'Cursebreaker')
  recordProgress(resumed, 'questsCompleted')
  assert.equal(resumed.achievements.points, 10)
  assert.equal(resumed.achievements.lifetimePoints, 40)
  validate(resumed)
})

test('legacy restoration grants only proven goals and never infers a past journey', () => {
  const old = createCycle()
  delete old.achievements
  old.lifetime.victories = 1000
  validate(old)
  const restored = restoreCycle(old)
  assert.deepEqual(restored.achievements.unlocked, ['first-victory', 'thousand-victories'])
  assert.equal(old.achievements, undefined)
  assert.deepEqual(restoreCycle(restored), restored)
  assert.equal(cycleRevision(restored), cycleRevision({ ...restored, achievements: {
    ...restored.achievements, unlocked: [...restored.achievements.unlocked].reverse(),
  } }))
  assert.deepEqual(restoreCycle(), createCycle())
})

test('save rejects malformed, duplicate, unsupported and impossible rewards before loading', () => {
  const cycle = createCycle()
  recordProgress(cycle, 'victories')
  const earned = cycle.achievements
  for (const changes of [{ points: -1 }, { points: 11 }, { points: 2.5 }, { lifetimePoints: 99 },
    { unlocked: ['missing'] }, { unlocked: ['first-victory', 'first-victory'], lifetimePoints: 20 },
    { unlocked: ['first-road'] }, { unlocked: {} }, { points: undefined }, { extra: true }]) {
    const bad = { ...cycle, achievements: { ...earned, ...changes } }
    assert.ok(!validCycle(bad))
    assert.throws(() => validate(bad), { reason: 'invalid' })
  }
  assert.throws(() => validate({ ...cycle, achievements: null }), { reason: 'invalid' })
  assert.throws(() => validate({ ...cycle, achievements: { ...earned, version: 2 } }), { reason: 'future' })
})

test('the shop charges each catalog price once without equipping or erasing historical points', () => {
  assert.deepEqual(HERO_SKINS.map(s => [s.id, s.name.pt, s.name.en, s.cost]), [
    ['ember', 'Brasa', 'Ember', 30], ['jade', 'Jade', 'Jade', 60],
    ['frost', 'Geada', 'Frost', 90], ['amethyst', 'Ametista', 'Amethyst', 120],
  ])
  let cycle = createCycle()
  for (const entry of ACHIEVEMENTS) {
    for (const { event, target } of entry.goals) recordProgress(cycle, event, target)
  }
  const earned = structuredClone(cycle.achievements)
  let balance = earned.points
  for (const { id, cost } of HERO_SKINS) {
    const before = structuredClone(cycle)
    const purchased = buySkin(cycle, id)
    assert.deepEqual(cycle, before)
    balance -= cost
    assert.deepEqual(purchased.achievements, { ...earned, points: balance })
    assert.equal(purchased.cosmetics.skin, cycle.cosmetics.skin)
    assert.equal(buySkin(purchased, id), null)
    assert.notEqual(cycleRevision(purchased), cycleRevision(cycle))
    cycle = equipSkin(purchased, id)
    validate(cycle)
  }
  const revision = cycleRevision(cycle)
  const reordered = structuredClone(cycle)
  reordered.cosmetics.ownedSkins.reverse()
  assert.equal(cycleRevision(reordered), revision)
  assert.notEqual(cycleRevision(equipSkin(cycle, 'jade')), revision)
  assert.notEqual(cycleRevision(equipTitle(cycle, 'hold-the-line')), revision)
})

test('legacy cycles keep their revision and equipped titles survive resets even without skins', () => {
  const old = createCycle()
  delete old.cosmetics
  recordProgress(old, 'victories', 50)
  validate(old)
  const restored = restoreCycle(old)
  assert.deepEqual(restored.cosmetics, { ownedSkins: [], skin: null, title: null })
  assert.equal(cycleRevision(restored), cycleRevision(old))
  const titled = equipTitle(restored, 'hold-the-line')
  assert.notEqual(cycleRevision(titled), cycleRevision(old))
  assert.equal(cycleRevision(equipTitle(titled, null)), cycleRevision(old))
  for (const reason of ['manual', 'stuck', 'defeat']) endJourney(titled, reason)
  endExistence(titled)
  validate(titled)
  assert.deepEqual(restoreCycle(titled).cosmetics, { ownedSkins: [], skin: null, title: 'hold-the-line' })
  assert.equal(old.cosmetics, undefined)
})

test('save rejects unknown, duplicate, unpaid or unequippable cosmetics', () => {
  const cycle = createCycle()
  recordProgress(cycle, 'victories')
  recordProgress(cycle, 'redTowersCleared')
  const paid = buySkin(cycle, 'ember')
  validate(paid)
  for (const changes of [{ ownedSkins: 'ember' }, { ownedSkins: ['missing'] }, { ownedSkins: ['ember', 'ember'] },
    { ownedSkins: ['jade'] }, { skin: 'jade' }, { skin: undefined }, { title: 'first-victory' },
    { title: 'scarlet-crown' }, { title: 'missing' }, { extra: true }]) {
    const bad = { ...paid, cosmetics: { ...paid.cosmetics, ...changes } }
    assert.ok(!validCycle(bad))
    assert.throws(() => validate(bad), { reason: 'invalid' })
  }
  assert.throws(() => validate({ ...cycle, cosmetics: paid.cosmetics }), { reason: 'invalid' })
  assert.throws(() => validate({ ...cycle, cosmetics: null }), { reason: 'invalid' })
})

test('map actions publish one atomic purchase and isolate cosmetics across offline sessions', async t => {
  // Resolve extensionless game imports for the same in-memory stores used by the worker.
  const src = new URL('../src/', import.meta.url).href
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL?.startsWith(src) && specifier.startsWith('.') && !specifier.split('/').at(-1).includes('.')) {
        return next(specifier + '.ts', context)
      }
      return next(specifier, context)
    },
  })
  t.after(() => hooks.deregister())
  const { useMapStore: map } = await import('../src/store/mapStore.ts')
  const { captureSession, loadSession } = await import('../src/lib/sessionSnapshot.ts')
  const legacy = structuredClone(captureSession())
  delete legacy.map.cycle.cosmetics
  const { recordProgress, buySkin, equipSkin, equipTitle, resetMap } = map.getState()
  recordProgress('redTowersCleared')
  const updates = []
  const unsubscribe = map.subscribe(state => updates.push(structuredClone(state.cycle)))
  assert.equal(buySkin('missing'), false)
  assert.equal(buySkin('jade'), false)
  assert.equal(equipSkin('ember'), false)
  assert.equal(equipTitle('scarlet-crown'), false)
  assert.equal(buySkin('ember'), true)
  assert.equal(buySkin('ember'), false)
  unsubscribe()
  assert.equal(updates.length, 1)
  assert.deepEqual(updates[0].cosmetics, { ownedSkins: ['ember'], skin: null, title: null })
  assert.equal(updates[0].achievements.points, 0)
  assert.equal(equipSkin('ember'), true)
  assert.equal(equipTitle('red-tower'), true)
  assert.equal(equipSkin('ember'), false)
  assert.equal(equipTitle('red-tower'), false)
  resetMap()
  const preview = structuredClone(captureSession())
  const equipped = { ownedSkins: ['ember'], skin: 'ember', title: 'red-tower' }
  assert.deepEqual(preview.map.cycle.cosmetics, equipped)
  loadSession(legacy)
  assert.deepEqual(map.getState().cycle, createCycle())
  assert.equal(equipSkin('ember'), false)
  assert.equal(equipTitle('red-tower'), false)
  loadSession(preview)
  const { cycle } = map.getState()
  assert.deepEqual(cycle.cosmetics, equipped)
  assert.notEqual(cycle.cosmetics.ownedSkins, preview.map.cycle.cosmetics.ownedSkins)
  assert.equal(cycle.achievements.points, 0)
  assert.equal(cycle.achievements.lifetimePoints, 30)
  assert.equal(equipSkin(null), true)
  assert.equal(equipTitle(null), true)
  assert.deepEqual(map.getState().cycle.cosmetics, updates[0].cosmetics)
  assert.deepEqual(preview.map.cycle.cosmetics, equipped)
})

test('every catalog entry is achievable and validated in both locales', () => {
  assert.deepEqual(validateAchievements({ achievements: ACHIEVEMENTS }), [])
  const cycle = createCycle()
  for (const entry of ACHIEVEMENTS) {
    for (const { event, target } of entry.goals) recordProgress(cycle, event, target)
    assert.ok(cycle.achievements.unlocked.includes(entry.id), entry.id)
  }
  assert.equal(cycle.achievements.points, ACHIEVEMENTS.reduce((total, entry) => total + entry.points, 0))
  assert.equal(cycle.achievements.unlocked.length, ACHIEVEMENTS.length)
  validate(cycle)
  const first = ACHIEVEMENTS[0]
  const goal = first.goals[0]
  for (const bad of [{ points: 0 }, { secret: 'yes' }, { scope: 'unknown' }, { category: 'unknown' },
    { name: { pt: 'Nome' } }, { title: { en: 'Title' } }, { goals: [] },
    { goals: [goal, goal] }, { goals: [{ ...goal, target: 0 }] }, { goals: [{ ...goal, event: 'missing' }] }]) {
    assert.ok(validateAchievements({ achievements: [{ ...first, ...bad }] }).length)
  }
  assert.ok(validateAchievements({ achievements: [first, first] }).length)
})
