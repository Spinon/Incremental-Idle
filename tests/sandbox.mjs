// Browser integration with a deliberately unprivileged in-memory API double.
// Run from the repository root with node tests/sandbox.mjs.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { readFile } from 'node:fs/promises'
import { testLegacyRestore } from './legacy-restore.mjs'
import { testLegacyImport } from './legacy-import.mjs'
import { testSandboxManagement } from './sandbox-management.mjs'
import { testProgressionWorker } from './progression-worker.mjs'
import { testMapClock, testSaveFrequency } from './save-frequency.mjs'
import { testHero } from './hero-browser.mjs'
import { testAchievements } from './achievements-browser.mjs'
import { testAutoGap, testBiome, testGuardianEscape, testGuardianTrial, testTowerInterruption, testAutoTowerInterruption, testOfflineInterruption, testWhiteTower, testWorldEscape, testWorldOrigin, testStartingMarket, testWorldPlacement, testTileScaling } from './world-browser.mjs'
import { testFightSpells } from './fight-spells.mjs'
import { testFightClock, testFightReplay, testTierRewards, testXpMigration, testBossWorker, testFightTraits, testFightRescue, testFightSkip } from './fight-browser.mjs'
import { testScaledDoses, testConsumableStacks, testFullLoot, testLootLegacy, testLootOffline, testMarket, testTilePurchase, testVictory } from './loot-browser.mjs'
import { testAchievementConflict, testAchievementUpgrade, testCycleConflict, testPartyConflict, testFightConflict, testProgressionConflict, testProgressionSave, testWorldConflict } from './progression-save.mjs'
import { testRecovery } from './recovery.mjs'
import { testCloudUploads } from './cloud-uploads.mjs'
import { testTabOwnership } from './tab-ownership.mjs'
import { testLongReplay, testPreviewOwner, testResourceBoundaries, testSessionReplay, testWorkerFailure } from './session-browser.mjs'
import { testSessionFailures } from './session-failures.mjs'
import { testPartyJourney, testPartyMovement, testPartyOffline, testPartyReplay } from './party-browser.mjs'
import { testSceneTowers, testSceneControls, testSceneChain, testSceneBlocked, testSceneBoss } from './scene-browser.mjs'
import { testDungeonRestore } from './dungeon-restore.mjs'
import { testInvalidRemote } from './invalid-remote.mjs'
import { testSaveRecovery, testOfflinePreview } from './save-recovery.mjs'

const server = await createServer({
  envFile: false, cacheDir: '.qa/sandbox/cache',
  server: { host: '127.0.0.1', port: 0, hmr: false },
  plugins: [{
    name: 'synthetic-sessions',
    enforce: 'pre',
    transform(source, id) {
      if (id.replaceAll('\\', '/').endsWith('/src/store/cloudSaveStore.ts')) {
        // Never import a store just to inspect readiness: that would bypass the tab gate.
        return source + `
          window.testReady = () => useCloudSaveStore.getState().remoteChecked
            && useCloudSaveStore.getState().status === 'signed-in'
        `
      }
    },
    async load(id) {
      if (id.replaceAll('\\', '/').endsWith('/src/lib/supabase.ts')) {
        return readFile(new URL('mock-cloud.mjs', import.meta.url), 'utf8')
      }
    },
  }],
})
let browser
try {
  await server.listen()
  browser = await chromium.launch()
  const tests = [testLegacyRestore, testSandbox, testSandboxManagement, testProgressionWorker, testRecovery, testCloudUploads, testTabOwnership,
    testSessionFailures, testDungeonRestore, testInvalidRemote, testSaveRecovery, testOfflinePreview, testLegacyImport,
    testSaveFrequency, testMapClock, testProgressionSave, testProgressionConflict, testHero,
    testVictory, testLootLegacy, testLootOffline, testMarket, testScaledDoses, testConsumableStacks, testTilePurchase, testFullLoot, testFightSpells,
    testFightClock, testFightSkip, testFightReplay, testTierRewards, testXpMigration, testBossWorker, testFightTraits, testFightRescue, testFightConflict,
    testWorldEscape, testWorldOrigin, testStartingMarket, testWorldPlacement, testTileScaling, testAutoGap, testBiome, testTowerInterruption, testAutoTowerInterruption, testOfflineInterruption, testWhiteTower, testGuardianEscape, testGuardianTrial, testWorldConflict, testCycleConflict,
    testAchievementConflict, testAchievementUpgrade, testAchievements,
    testSceneTowers, testSceneControls, testSceneChain, testSceneBlocked, testSceneBoss,
    testPartyMovement, testPartyJourney, testPartyReplay, testPartyOffline, testPartyConflict,
    testSessionReplay, testResourceBoundaries, testLongReplay, testWorkerFailure, testPreviewOwner]
  const selected = process.argv.slice(2)
  for (const name of selected) assert.ok(tests.some(test => test.name === name), 'Unknown test: ' + name)
  for (const test of tests) {
    if (!selected.length || selected.includes(test.name)) await runIsolated(test)
  }
} finally {
  await browser?.close()
  await server.close()
}

async function runIsolated(test) {
  const page = await browser.newPage({ serviceWorkers: 'block' })
  // Keep the mocked socket open. Vite's client reloads the page when it sees an
  // open connection drop, which destroys the test's execution context.
  await page.context().routeWebSocket('**/*', () => {})
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const url = server.resolvedUrls.local[0]
  await page.context().route('**/*', route => route.request().url().startsWith(url) ? route.continue() : route.abort())
  try {
    await test(page, url)
    assert.deepEqual(errors, [])
  } catch (error) {
    console.error(test.name, errors, page.isClosed() ? 'closed' : await page.locator('body').innerText().then(s => s.slice(0, 450)))
    throw error
  } finally {
    await page.close()
  }
}

async function testSandbox(page, url) {
  await page.addInitScript(() => {
    if (!localStorage.seeded) {
      localStorage.seeded = '1'
      localStorage.actor = 'alice'
      localStorage.role = 'admin'
      localStorage['incremental-idle-hero'] = JSON.stringify({ state: { level: 77 }, version: 2 })
    }
  })
  const button = name => page.getByRole('button', { name, exact: true })
  const settings = async () => {
    await page.waitForFunction(() => window.testReady?.())
    await button('Configurações').click()
  }
  const state = () => page.evaluate(async () => {
    const { useHeroStore } = await import('/src/store/heroStore.ts')
    const { saveContext } = await import('/src/infrastructure/saveSession.ts')
    const { gold, level } = useHeroStore.getState()
    return { gold, level, ...saveContext }
  })
  const navigate = async action => {
    await Promise.all([page.waitForEvent('load'), action()])
    await settings()
  }
  await page.goto(url)
  await settings()
  assert.deepEqual(await state(), { gold: 0, level: 1, role: 'admin', slot: 'default', userId: 'alice' })
  assert.equal(await page.evaluate(async () => {
    const { execute } = await import('/src/modules/sandbox/commands.ts')
    const { useHeroStore } = await import('/src/store/heroStore.ts')
    useHeroStore.getState().earnGold(42)
    return execute({ kind: 'tool', id: 'gold' })
  }), 'denied')
  const copy = button('Copiar save principal para sandbox vazio')
  await navigate(() => copy.click())
  assert.equal(await page.getByTestId('legacy-import').count(), 0)
  assert.equal((await state()).slot, 'sandbox-1')
  assert.equal((await state()).gold, 42)
  await button('+1.000 ouro').click()
  await page.getByText('Recurso adicionado.').waitFor()
  assert.equal((await state()).gold, 1042)
  await navigate(() => button('Voltar ao save principal').click())
  assert.equal((await state()).gold, 42)
  await copy.click()
  await page.getByText(/Slot ocupado/).waitFor()
  await navigate(() => button('Abrir sandbox').click())
  assert.equal((await state()).gold, 1042)
  console.log('PASS: main and clone isolated, main tools denied, existing slot protected')

  await page.evaluate(() => { localStorage.role = 'player' })
  await button('+1.000 ouro').click()
  await page.getByText(/Acesso indisponível/).waitFor()
  assert.equal((await state()).gold, 1042)
  await page.reload()
  await settings()
  assert.equal((await state()).slot, 'default')
  assert.equal(await copy.count(), 0)
  await page.evaluate(() => { localStorage.actor = 'bob' })
  await page.reload()
  await settings()
  assert.deepEqual(await state(), { gold: 0, level: 1, role: 'player', slot: 'default', userId: 'bob' })
  assert.equal(await page.evaluate(() => JSON.parse(localStorage['incremental-idle-hero']).state.level), 77)
  console.log('PASS: revocation, player fallback, second account, legacy guest data')
  await page.evaluate(() => {
    localStorage.removeItem('actor')
    localStorage.role = 'tester'
  })
  await page.reload()
  await page.locator('input[type=email]').fill('test@example.invalid')
  await page.locator('input[type=password]').fill('synthetic')
  await navigate(() => button('Entrar').click())
  assert.equal((await state()).role, 'tester')
  assert.equal((await state()).gold, 42)
  assert.equal(await page.evaluate(() =>
    JSON.parse(localStorage['mock:alice:default']).metadata.activeClientSessionId ===
    sessionStorage['incremental-idle-cloud-client-session-id:alice:default']
  ), true)
  console.log('PASS: fresh login uses the account lock, not the guest session')
  await page.evaluate(async () => {
    const save = await import('/src/store/save.ts')
    const { useCloudSaveStore } = await import('/src/store/cloudSaveStore.ts')
    const { useHeroStore } = await import('/src/store/heroStore.ts')
    const { requestCriticalCloudSave } = await import('/src/lib/cloudAutosave.ts')
    const before = Object.fromEntries(save.PERSISTED_STATE_KEYS.map(key => [key, save.saveStorage.getItem(key)]))
    save.saveStorage.setItem(save.OFFLINE_SYNC_SNAPSHOT_KEY, JSON.stringify(before))
    save.saveStorage.setItem(save.OFFLINE_SYNC_PENDING_KEY, '1')
    localStorage.uploads = '0'
    useHeroStore.getState().earnGold(5000)
    requestCriticalCloudSave()
    await useCloudSaveStore.getState().pushLocalSave(true)
  })
  assert.equal(await page.evaluate(() => localStorage.uploads), '0')
  await page.reload()
  await settings()
  assert.equal((await state()).gold, 42)
  console.log('PASS: unaccepted offline progress is neither sent nor restored on reload')
  await page.clock.install()
  await page.reload()
  await settings()
  await page.evaluate(async () => {
    const { useBattleStore } = await import('/src/store/battleStore.ts')
    const { useSpellStore } = await import('/src/store/spellStore.ts')
    // No victories or other critical saves. Only the regular timer may fire.
    useBattleStore.getState().setSpeed(0)
    window.setInterval(() => useSpellStore.getState().addWordSand(0.02), 200)
    localStorage.uploads = '0'
    localStorage.networkDown = '1'
  })
  await page.clock.runFor(15500)
  assert.equal(await page.evaluate(() => Number(localStorage.failedRequests) > 0), true)
  assert.equal(await page.evaluate(() => localStorage.signedOut), undefined)
  await page.evaluate(() => localStorage.removeItem('networkDown'))
  await page.clock.runFor(6000)
  assert.equal(await page.evaluate(() => Number(localStorage.uploads)), 1)
  console.log('PASS: heartbeat network failure keeps session, continuous generation saves within 21.5s')
}
