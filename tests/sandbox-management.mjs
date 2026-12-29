import assert from 'node:assert/strict'

export async function testSandboxManagement(page, url) {
  await page.addInitScript(() => {
    localStorage.actor = 'alice'
    localStorage.role = 'tester'
  })
  const button = name => page.getByRole('button', { name, exact: true })
  const ui = id => page.getByTestId('sandbox-' + id)
  const settings = async () => {
    await page.waitForFunction(() => window.testReady?.())
    await button('Configurações').click()
  }
  const change = async action => {
    await Promise.all([page.waitForEvent('load'), action()])
    await settings()
  }
  const row = () => page.evaluate(() => JSON.parse(localStorage.getItem('mock:alice:sandbox-1')))
  const patch = value => page.evaluate(value => {
    const key = 'mock:alice:sandbox-1'
    localStorage[key] = JSON.stringify({ ...JSON.parse(localStorage[key]), ...value })
  }, value)
  const language = lang => page.evaluate(async lang => {
    const { useSettingsStore } = await import('/src/store/settingsStore.ts')
    useSettingsStore.getState().setLang(lang)
  }, lang)
  await page.goto(url)
  await settings()
  await ui('discard').click()
  await page.getByText(/O sandbox está vazio/).waitFor()
  // The game can advance after the main upload while the slot RPC is in flight.
  await page.evaluate(async () => {
    const { supabase } = await import('/src/lib/supabase.ts')
    const { useHeroStore } = await import('/src/store/heroStore.ts')
    const rpc = supabase.rpc.bind(supabase)
    supabase.rpc = async (name, params) => {
      if (name === 'manage_sandbox') {
        await new Promise(resolve => setTimeout(resolve, 20))
        useHeroStore.getState().earnGold(500)
      }
      return rpc(name, params)
    }
  })
  await change(() => button('Abrir sandbox').click())
  await page.evaluate(() => { window.denyAudit = true })
  await button('+1.000 ouro').click()
  await page.getByText(/Acesso indisponível/).waitFor()
  assert.equal(await page.evaluate(async () =>
    (await import('/src/store/heroStore.ts')).useHeroStore.getState().gold), 0)
  await change(() => button('Voltar ao save principal').click())
  assert.equal(await page.evaluate(async () =>
    (await import('/src/store/heroStore.ts')).useHeroStore.getState().gold), 500)
  const original = await row()
  await page.setViewportSize({ width: 360, height: 640 })
  await language('en')
  await ui('discard').click()
  const dialog = page.getByRole('dialog', { name: 'Discard sandbox' })
  await dialog.waitFor()
  await ui('confirmation').fill('sandbox-2')
  assert.ok(await ui('confirm').isDisabled())
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth))
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached' })
  await ui('recreate').click()
  await ui('cancel').click()
  assert.deepEqual(await row(), original)
  await ui('discard').click()
  await ui('confirmation').fill('sandbox-1')
  await patch({ updated_at: '2020-01-01T00:00:00Z' })
  await ui('confirm').click()
  await page.getByText(/The sandbox changed/).waitFor()
  assert.equal((await row()).sandbox_generation, original.sandbox_generation)
  await patch({ metadata: { activeClientSessionId: 'other', activeClientHeartbeatAt: new Date().toISOString() } })
  await ui('recreate').click()
  await page.getByText(/Slot in use/).waitFor()
  await patch({ metadata: {} })
  await language('pt')
  await page.evaluate(() => {
    localStorage['ii:save:alice:sandbox-2:test'] = 'other-slot'
    localStorage['ii:save:bob:sandbox-1:test'] = 'other-user'
  })
  await ui('discard').click()
  await ui('confirmation').fill('sandbox-1')
  await ui('confirm').click()
  await page.getByText('Sandbox descartado.').waitFor()
  assert.equal(await row(), null)
  assert.ok(await page.evaluate(() => localStorage['ii:save:alice:sandbox-2:test'] === 'other-slot'
    && localStorage['ii:save:bob:sandbox-1:test'] === 'other-user'
    && !Object.keys(localStorage).some(k => k.startsWith('ii:save:alice:sandbox-1:'))))
  console.log('PASS: tool denied, mobile EN dialog, cancel, changed revision, lease and scoped PT discard')

  await page.setViewportSize({ width: 1280, height: 800 })
  await change(() => button('Abrir sandbox').click())
  const replacement = { ...original, sandbox_generation: 'replacement', metadata: {} }
  await patch(replacement)
  await change(() => page.evaluate(() => window.dispatchEvent(new Event('focus'))))
  await button('Abrir sandbox').waitFor()
  assert.deepEqual(await row(), replacement)
  console.log('PASS: stale device returns to main without writing into a replacement generation')

  await change(() => button('Abrir sandbox').click())
  await page.evaluate(() => {
    const key = 'mock:alice:default'
    const other = JSON.parse(localStorage[key])
    other.local_save_id = other.save_data.localSaveId = 'foreign-revision'
    other.local_updated_at = other.save_data.capturedAt = new Date(Date.now() + 60000).toISOString()
    other.save_data.entries['incremental-idle-hero'] = JSON.stringify({ state: { gold: 9000 }, version: 2 })
    localStorage[key] = JSON.stringify(other)
  })
  await button('Voltar ao save principal').click()
  await button('Manter local').waitFor()
  assert.equal(await page.evaluate(() => JSON.parse(localStorage['mock:alice:default']).local_save_id), 'foreign-revision')
  console.log('PASS: late local gain retained on return, unrelated remote revision still prompts')
}
