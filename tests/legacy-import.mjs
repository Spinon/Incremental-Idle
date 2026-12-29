import assert from 'node:assert/strict'

export async function testLegacyImport(page, url) {
  const guest = JSON.stringify({ state: { level: 77, gold: 900 }, version: 1 })
  await page.addInitScript(guest => {
    if (sessionStorage.seeded) return
    sessionStorage.seeded = '1'
    localStorage.actor = 'alice'
    localStorage['incremental-idle-hero'] = guest
    localStorage['incremental-idle-map'] = JSON.stringify({ state: { deckAccum: 100 }, version: 2, localMapId: 'guest' })
    localStorage['incremental-idle-deck-clock'] = JSON.stringify({ id: 'guest', deckAccum: 800 })
    localStorage['incremental-idle-battle'] = JSON.stringify({ state: { speed: 0 }, version: 2 })
    localStorage['incremental-idle-last-active-at'] = '10000'
    localStorage['incremental-idle-cloud-local-id'] = 'guest-device'
    localStorage['incremental-idle-settings'] = JSON.stringify({ state: { lang: 'en' }, version: 2 })
    const prefix = 'ii:save:alice:default:incremental-idle-'
    localStorage[prefix + 'hero'] = JSON.stringify({ state: { level: 8, gold: 42 }, version: 2 })
    localStorage[prefix + 'battle'] = localStorage['incremental-idle-battle']
  }, guest)
  const control = name => page.getByTestId('legacy-' + name)
  const settings = async () => {
    await page.waitForFunction(() => window.testReady?.() && !!localStorage['mock:alice:default'])
    await page.getByRole('button', { name: /^(Configurações|Settings)$/ }).click()
  }
  const check = async (gold, backup, uploads) => {
    const result = await page.evaluate(() => {
      const prefix = 'ii:save:alice:default:incremental-idle-'
      const data = JSON.parse(localStorage['mock:alice:default']).save_data
      const getGold = snapshot => snapshot && JSON.parse(snapshot.entries['incremental-idle-hero']).state.gold
      return {
        guest: localStorage['incremental-idle-hero'],
        local: JSON.parse(localStorage[prefix + 'hero']).state.gold,
        remote: getGold(data),
        backup: getGold(JSON.parse(localStorage.getItem(prefix + 'import-backup'))),
        pending: localStorage.getItem(prefix + 'import-pending'),
        ownId: data.localSaveId !== 'guest-device',
        uploads: Number(localStorage.uploads),
      }
    })
    assert.deepEqual(result, { guest, local: gold, remote: gold, backup, pending: null, ownId: true, uploads })
  }
  await page.goto(url)
  await settings()
  await control('import').click()
  await control('dialog').getByText('77', { exact: true }).waitFor()
  await control('dialog').getByText('42', { exact: true }).waitFor()
  assert.equal(await control('confirm').isDisabled(), true)
  assert.equal(await page.evaluate(async () =>
    (await import('/src/store/cloudSaveStore.ts')).confirmImport(false)), 'busy')
  await control('owner').check()
  await page.keyboard.press('Escape')
  await control('dialog').waitFor({ state: 'detached' })
  await check(42, null, 1)
  await control('import').click()
  assert.equal(await control('owner').isChecked(), false)
  await control('owner').check()
  await page.evaluate(() => { localStorage['incremental-idle-hero'] = '{' })
  await control('confirm').click()
  await control('dialog').waitFor({ state: 'detached' })
  await control('import').click()
  assert.equal(await control('dialog').count(), 0)
  await page.evaluate(guest => { localStorage['incremental-idle-hero'] = guest }, guest)
  await check(42, null, 1)
  await control('import').click()
  await control('owner').check()
  await page.evaluate(() => { window.loseSaveResponse = true })
  await Promise.all([page.waitForEvent('load'), control('confirm').click()])
  await settings()
  await check(900, 42, 2)
  assert.deepEqual(await page.evaluate(() => {
    const entries = JSON.parse(localStorage['mock:alice:default']).save_data.entries
    return [JSON.parse(entries['incremental-idle-map']), Object.hasOwn(entries, 'incremental-idle-deck-clock')]
  }), [{ state: { deckAccum: 800 }, version: 2 }, false])
  await page.setViewportSize({ width: 360, height: 700 })
  await control('restore').click()
  await control('dialog').getByRole('heading', { name: 'Restore backup' }).waitFor()
  assert.ok(await control('dialog').evaluate(el => el.scrollWidth <= el.clientWidth))
  await control('cancel').click()
  await check(900, 42, 2)
  await control('restore').click()
  await Promise.all([page.waitForEvent('load'), control('confirm').click()])
  await settings()
  await check(42, 900, 3)
  await control('import').click()
  await control('owner').check()
  await page.evaluate(() => {
    const set = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key.endsWith(':incremental-idle-import-pending')) {
        Storage.prototype.setItem = set
        throw new DOMException('Synthetic quota', 'QuotaExceededError')
      }
      return set.call(this, key, value)
    }
  })
  await control('confirm').click()
  await page.getByTestId('save-recovery').waitFor()
  await check(42, 900, 3)
  await page.reload()
  await settings()
  await control('import').click()
  await control('owner').check()
  await page.evaluate(() => {
    const key = 'mock:alice:default'
    const row = JSON.parse(localStorage[key])
    row.local_save_id = row.save_data.localSaveId = 'second-device'
    row.save_data.entries['incremental-idle-hero'] = JSON.stringify({ version: 2, state: { gold: 777 } })
    localStorage[key] = JSON.stringify(row)
  })
  await control('confirm').click()
  await page.getByRole('heading', { name: /Escolha qual progresso manter|Choose which progress to keep/ }).waitFor()
  assert.deepEqual(await page.evaluate(() => {
    const remote = JSON.parse(localStorage['mock:alice:default'])
    return [Number(localStorage.uploads), JSON.parse(remote.save_data.entries['incremental-idle-hero']).state.gold,
      JSON.parse(localStorage['ii:save:alice:default:incremental-idle-hero']).state.gold]
  }), [3, 777, 42])
  console.log('PASS: opt-in guest import, cancellation, changed source, lost response, scoped backup and restore')
  console.log('PASS: failed backup and competing account revision prevent replacement')
}
