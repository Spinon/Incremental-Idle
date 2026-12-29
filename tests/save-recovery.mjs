import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const ready = page => page.getByRole('button', { name: 'Configurações', exact: true }).waitFor()
const recovery = page => page.getByTestId('save-recovery').waitFor()

export async function testSaveRecovery(page, url) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'language', { value: localStorage.locale || 'en-US' })
    // Inject after the previous document's pagehide flush, before the game reads its stores.
    if (sessionStorage.futureSpells) {
      localStorage['ii:save:alice:sandbox-1:incremental-idle-spells'] = sessionStorage.futureSpells
      sessionStorage.removeItem('futureSpells')
      localStorage.uploads = '0'
    }
    if (localStorage.seeded) return
    localStorage.seeded = '1'
    localStorage.actor = 'alice'
    localStorage.role = 'tester'
    sessionStorage['ii:selection:alice'] = 'sandbox-1'
    const prefix = 'ii:save:alice:sandbox-1:incremental-idle-'
    localStorage['ii:save:alice:default:incremental-idle-hero'] = 'private-main'
    localStorage[prefix + 'hero'] = JSON.stringify({ state: { gold: 8000 }, version: 2 })
    localStorage[prefix + 'spells'] = JSON.stringify({ state: { wordSand: 10 }, version: 1 })
    const stamp = localStorage[prefix + 'cloud-local-updated-at'] = new Date().toISOString()
    localStorage['mock:alice:sandbox-1'] = JSON.stringify({
      user_id: 'alice', slot_key: 'sandbox-1', sandbox_generation: null,
      local_updated_at: stamp, updated_at: stamp, local_save_id: null, metadata: {},
      save_data: { schemaVersion: 2, capturedAt: stamp, entries: {
        'incremental-idle-hero': JSON.stringify({ state: { gold: 83 }, version: 2 }),
        'incremental-idle-spells': localStorage[prefix + 'spells'],
      } },
    })
    localStorage[prefix + 'save-journal'] = JSON.stringify({ version: 1, undo: [
      ['incremental-idle-hero', JSON.stringify({ state: { gold: 83 }, version: 1 })],
      ['incremental-idle-spells', localStorage[prefix + 'spells']],
    ] })
  })
  const prefix = 'ii:save:alice:sandbox-1:incremental-idle-'
  const read = () => page.evaluate(prefix => {
    const get = key => JSON.parse(localStorage.getItem(prefix + key))
    return {
      gold: get('hero').state.gold, hero: get('hero').version, spells: get('spells').version,
      journal: get('save-journal'), backup: get('migration-backup'),
    }
  }, prefix)
  await page.goto(url)
  await ready(page)
  const migrated = await read()
  assert.equal(migrated.journal, null)
  assert.equal(migrated.gold, 83)
  assert.equal(migrated.hero, 2)
  assert.equal(migrated.spells, 2)
  assert.equal(JSON.parse(migrated.backup['incremental-idle-hero']).version, 1)
  assert.equal(JSON.parse(migrated.backup['incremental-idle-spells']).version, 1)
  await page.evaluate(() => {
    sessionStorage.futureSpells = JSON.stringify({ state: {}, version: 99 })
  })
  await page.reload()
  await recovery(page)
  await page.getByRole('heading', { name: 'Recover progress' }).waitFor()
  assert.equal(await page.evaluate(() => !!window.testReady), false)
  assert.equal(await page.getByTestId('restore-save-backup').count(), 0)
  assert.equal((await read()).spells, 99)
  await page.evaluate(prefix => {
    localStorage.locale = 'pt-BR'
    localStorage[prefix + 'spells'] = '{'
  }, prefix)
  await page.setViewportSize({ width: 360, height: 740 })
  await page.reload()
  await recovery(page)
  await page.getByRole('heading', { name: 'Recuperar progresso' }).waitFor()
  assert.equal(await page.evaluate(() => localStorage.uploads), '0')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /download|baixar/i }).click(),
  ])
  const raw = await readFile(await download.path(), 'utf8')
  assert.equal(raw.includes('private-main'), false)
  assert.equal(JSON.parse(raw)['incremental-idle-spells'], '{')
  await page.getByTestId('restore-save-backup').click()
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  await page.getByTestId('confirm-save-restore').click()
  await page.setViewportSize({ width: 1280, height: 800 })
  await ready(page)
  assert.equal((await read()).gold, 83)
  assert.equal((await read()).spells, 2)
  console.log('PASS: interrupted slot recovered before migration, future version protected, scoped export and backup restore')

  const previous = await page.evaluate(async prefix => {
    const { useHeroStore } = await import('/src/store/heroStore.ts')
    const { useSpellStore } = await import('/src/store/spellStore.ts')
    const { flushLocalSave, markLocalSaveChanged } = await import('/src/store/save.ts')
    flushLocalSave()
    const before = [localStorage[prefix + 'hero'], localStorage[prefix + 'spells'], localStorage[prefix + 'cloud-local-updated-at']]
    localStorage.uploads = '0'
    const set = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === prefix + 'spells') {
        Storage.prototype.setItem = set
        throw new DOMException('Simulated full storage', 'QuotaExceededError')
      }
      return set.call(this, key, value)
    }
    markLocalSaveChanged(new Date(10000))
    useHeroStore.getState().earnGold(123)
    useSpellStore.getState().addWordSand(123)
    return before
  }, prefix)
  await recovery(page)
  assert.deepEqual(await page.evaluate(prefix =>
    [localStorage[prefix + 'hero'], localStorage[prefix + 'spells'], localStorage[prefix + 'cloud-local-updated-at']], prefix), previous)
  assert.equal((await read()).journal, null)
  assert.equal(await page.evaluate(() => localStorage.uploads), '0')
  console.log('PASS: quota exhausted on second write restores both stores and stops uploads')
}

export async function testOfflinePreview(page, url) {
  await page.addInitScript(() => {
    if (localStorage.seeded) return
    localStorage.seeded = '1'
    localStorage['incremental-idle-local-play'] = '1'
    localStorage['incremental-idle-spells'] = JSON.stringify({ state: { wordSand: 100 }, version: 2 })
    localStorage['incremental-idle-battle'] = JSON.stringify({ state: { speed: 0 }, version: 2 })
    localStorage['incremental-idle-last-active-at'] = String(Date.now() - 60000)
  })
  const accept = page.getByRole('button', { name: 'Usar progresso' })
  const sand = () => page.evaluate(() => JSON.parse(localStorage['incremental-idle-spells']).state.wordSand)
  await page.goto(url)
  await accept.waitFor()
  const [other] = await Promise.all([
    page.waitForEvent('popup'),
    page.evaluate(() => { window.open(location.href, '_blank') }),
  ])
  try {
    await other.getByTestId('save-tab-retry').waitFor({ timeout: 8000 })
    assert.equal(await other.evaluate(() => !!window.testReady), false)
  } finally {
    await other.close()
  }
  assert.equal(await sand(), 100)
  await page.reload()
  await accept.waitFor()
  assert.equal(await sand(), 100)
  // Delivery can race the reload triggered by discard. Exercise both decisions
  // in the same document, before the new game's stores can be hydrated.
  assert.deepEqual(await page.evaluate(async () => {
    const { finishOfflinePreview } = await import('/src/store/save.ts')
    return [finishOfflinePreview(false), finishOfflinePreview(true), finishOfflinePreview(false)]
  }), [true, false, false])
  assert.equal(await sand(), 100)
  await page.evaluate(() => { localStorage['incremental-idle-last-active-at'] = String(Date.now() - 60000) })
  await page.reload()
  await accept.waitFor()
  await page.getByRole('button', { name: 'Descartar' }).click()
  await ready(page)
  assert.equal(await sand(), 100)
  await page.evaluate(() => { localStorage['incremental-idle-last-active-at'] = String(Date.now() - 60000) })
  await page.reload()
  await accept.waitFor()
  assert.equal(await sand(), 100)
  const expected = await page.evaluate(async () =>
    (await import('/src/store/spellStore.ts')).useSpellStore.getState().wordSand)
  assert.ok(expected > 100)
  await accept.click()
  await ready(page)
  assert.equal(await page.evaluate(async () =>
    (await import('/src/store/save.ts')).finishOfflinePreview(true)), false)
  assert.equal(await sand(), expected)
  await page.reload()
  await ready(page)
  assert.equal(await sand(), expected)
  await page.evaluate(() => {
    localStorage['incremental-idle-offline-sync-pending'] = '1'
    localStorage['incremental-idle-offline-sync-snapshot'] = '{}'
  })
  await page.reload()
  await recovery(page)
  assert.equal(await sand(), expected)
  assert.equal(await page.evaluate(() => localStorage['incremental-idle-offline-sync-pending']), '1')
  console.log('PASS: preview interruption, discard, single acceptance and incomplete legacy transaction')
}
