import assert from 'node:assert/strict'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

export async function testAchievements(page, url) {
  await page.addInitScript(() => {
    if (localStorage['incremental-idle-local-play']) return
    localStorage['incremental-idle-local-play'] = '1'
    localStorage['incremental-idle-battle'] = JSON.stringify({ version: 2, state: { speed: 0 } })
    localStorage['incremental-idle-settings'] = JSON.stringify({ version: 2, state: { lang: 'pt', theme: 'dark' } })
  })
  await page.goto(url)
  await page.locator('#battle-panel').waitFor()
  const panel = page.locator('.ac-panel')
  const view = id => panel.locator('[data-view="' + id + '"]').click()
  const tab = id => page.locator('[data-tab="' + id + '"]:visible').click()
  const item = id => panel.locator('[data-item="' + id + '"] button')
  const snapshot = async name => {
    await page.evaluate(() => document.fonts.ready)
    assert.ok(await panel.evaluate(el =>
      document.documentElement.scrollWidth <= innerWidth && el.scrollWidth <= el.clientWidth + 1 &&
      [...el.querySelectorAll('button,article')].every(b => b.scrollWidth <= b.clientWidth + 1)), name)
    if (process.env.ACH_SCREEN) await page.screenshot({ path: join(tmpdir(), 'ach-' + name + '.png') })
  }
  const grant = amount => page.evaluate(async amount => {
    const { useMapStore } = await import('/src/store/mapStore.ts')
    useMapStore.getState().recordProgress('victories', amount)
  }, amount)
  await grant(50)
  const notice = page.locator('.ii-notifications')
  await notice.getByText('Ver conquistas').click()
  await panel.waitFor()
  assert.equal(await panel.locator('.ac-secret').count(), 3)
  assert.equal(await panel.locator('[data-done=true]').count(), 2)
  assert.match(await panel.innerText(), /35 pontos/)
  await panel.getByLabel('Progresso', { exact: true }).selectOption('done')
  assert.equal(await panel.locator('article').count(), 2)
  await panel.getByLabel('Categoria').selectOption('magic')
  await panel.getByRole('status').waitFor()
  await view('stats')
  for (const name of ['Jornada', 'Existência', 'Histórico']) {
    await panel.getByText(name, { exact: true }).click()
    assert.equal(await panel.locator('dd').count(), 21)
    assert.equal(await panel.locator('[data-stat=victories] dd').innerText(), '50')
  }
  await view('titles')
  assert.doesNotMatch(await panel.innerText(), /Inabalável/)
  await panel.getByText('Usar título').click()
  await view('shop')
  assert.ok(await item('jade').isDisabled())
  await item('ember').click()
  await panel.getByRole('dialog').waitFor()
  await page.keyboard.press('Escape')
  await panel.getByRole('dialog').waitFor({ state: 'hidden' })
  assert.match(await panel.innerText(), /35 pontos/)
  await item('ember').click()
  await panel.getByText('Confirmar').click()
  assert.equal(await item('ember').innerText(), 'Equipar')
  assert.equal(await panel.locator('.ac-balance strong').innerText(), '5 pontos')
  assert.match(await panel.innerText(), /Total ganho: 35/)
  await item('ember').click()
  const dyed = async selector => {
    const sprite = page.locator(selector + ' [aria-label=Hero] > :first-child').first()
    await sprite.waitFor({ state: 'attached' })
    assert.match(await sprite.evaluate(el => getComputedStyle(el).filter), /dye-ember/)
  }
  await dyed('#mini-battle-player')
  await tab('map')
  const marker = page.locator('.ii-map-hero img').first()
  await marker.waitFor()
  assert.match(await marker.evaluate(el => getComputedStyle(el).filter), /dye-ember/)
  await tab('battle')
  await dyed('#battle-panel')
  await page.locator('.ii-level').click()
  await page.locator('#ii-hero-sheet:modal').getByText('Vanguarda').waitFor()
  assert.match(await page.locator('#ii-hero-sheet .ih-portrait').evaluate(el => getComputedStyle(el).filter), /dye-ember/)
  await page.keyboard.press('Escape')
  await page.evaluate(async () => (await import('/src/store/save.ts')).flushLocalSave())
  await page.reload()
  await page.locator('.ii-shell[data-skin=ember]').waitFor()
  await tab('achievements')
  await panel.waitFor()
  assert.equal(await panel.locator('.ac-balance strong').innerText(), '5 pontos')
  assert.equal(await notice.count(), 0)
  await view('titles')
  await panel.getByText('Remover título').click()
  await view('shop')
  await item('default').click()
  assert.ok(await item('default').isDisabled())
  for (const lang of ['pt', 'en']) {
    await page.evaluate(async lang => {
      const { useSettingsStore } = await import('/src/store/settingsStore.ts')
      useSettingsStore.setState({ lang })
    }, lang)
    for (const width of [1366, 390, 320]) {
      await page.setViewportSize({ width, height: width === 320 ? 640 : 850 })
      if (width < 720) await page.locator('[aria-controls="ii-mini-content"][aria-expanded=false]').waitFor()
      for (const id of ['list', 'stats', 'titles', 'shop']) {
        await view(id)
        await snapshot(lang + width + id)
      }
    }
  }
  const toggle = page.locator('[aria-controls="ii-mini-content"]')
  await toggle.click()
  await page.locator('#ii-mini-content').waitFor()
  await toggle.click()
  await grant(950)
  await notice.getByText('View achievements').click()
  await panel.getByText('A Thousand Victories').waitFor()
  assert.equal(await panel.locator('[data-done=true]').count(), 3)
  await page.evaluate(async () => (await import('/src/store/mapStore.ts'))
    .useMapStore.getState().recordProgress('defeats', 3))
  await panel.getByText('Second Wind').waitFor()
  assert.equal(await panel.locator('.ac-secret').count(), 2)
  await view('titles')
  await panel.getByText('Unshaken').waitFor()
  console.log('PASS: achievements PT/EN, filters, stats, secrets, title, purchase, reload, arena, mini and notifications')
}
