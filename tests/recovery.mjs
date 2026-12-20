import assert from 'node:assert/strict'

export async function testRecovery(page, url) {
  const hero = 'incremental-idle-hero'
  const accountHero = 'ii:save:alice:default:' + hero
  const guest = JSON.stringify({ state: { gold: 77 }, version: 2 })
  const account = JSON.stringify({ state: { gold: 42 }, version: 2 })
  await page.addInitScript(({ hero, accountHero, guest, account }) => {
    if (localStorage.seeded) return
    localStorage.seeded = '1'
    localStorage[hero] = guest
    localStorage[accountHero] = account
  }, { hero, accountHero, guest, account })
  await page.goto(url)

  const button = name => page.getByRole('button', { name, exact: true })
  const email = page.locator('input[type=email]')
  const code = page.locator('input[inputmode=numeric]')
  const password = page.locator('input[autocomplete=current-password]')
  const progress = () => page.evaluate(() => {
    const snapshot = storage => Object.fromEntries(Object.entries(storage)
      .filter(([key]) => /^(incremental[-_]idle|ii[-:]|mock:)/.test(key)))
    return { local: snapshot(localStorage), tab: snapshot(sessionStorage) }
  })
  await button('Esqueci a senha').waitFor()
  const before = await progress()
  assert.equal(before.local[hero], guest)
  assert.equal(before.local[accountHero], account)
  const recoveryOrigin = await page.evaluate(() => performance.timeOrigin)
  const navigations = []
  const recordNavigation = request => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) navigations.push(request.url())
  }
  page.on('request', recordNavigation)

  // An OTP session is allowed for the password change, never for game data.
  async function checkIsolation() {
    assert.equal(await page.evaluate(() => performance.timeOrigin), recoveryOrigin, 'Reload during OTP recovery')
    assert.deepEqual(navigations, [], 'Unexpected navigation during OTP recovery')
    assert.deepEqual(await page.evaluate(async () => {
      const { saveContext } = await import('/src/infrastructure/saveSession.ts')
      const { useCloudSaveStore } = await import('/src/store/cloudSaveStore.ts')
      const state = useCloudSaveStore.getState()
      return {
        authenticated: !!(state.user || state.session),
        actor: localStorage.getItem('actor'),
        owner: saveContext.userId,
        requests: Number(localStorage.cloudRequests ?? 0),
        uploads: Number(localStorage.uploads ?? 0),
      }
    }), { actor: null, authenticated: false, owner: null, requests: 0, uploads: 0 })
    assert.deepEqual(await progress(), before)
  }

  await button('Esqueci a senha').click()
  await email.fill('test@example.invalid')
  await button('Enviar código').click()
  await code.waitFor()
  await checkIsolation()

  await code.fill('654321')
  await button('Confirmar código').click()
  await button('Invalid recovery code').waitFor()
  await checkIsolation()

  await code.fill('123456')
  await button('Confirmar código').click()
  await button('Atualizar senha').waitFor()
  await checkIsolation()

  const newPassword = 'synthetic-updated'
  async function submitUpdate(value = newPassword) {
    await page.getByLabel('Nova senha', { exact: true }).fill(value)
    await page.getByLabel('Confirmar senha', { exact: true }).fill(value)
    await button('Atualizar senha').click()
  }
  await page.evaluate(() => { window.failNextPasswordUpdate = true })
  await submitUpdate()
  await button('Temporary password update failure').waitFor()
  assert.equal(await page.evaluate(() => localStorage.getItem('mockPassword')), null)
  await checkIsolation()

  await page.evaluate(() => {
    window.beforeLocalSignOut = async () => { throw new Error('Temporary logout failure') }
  })
  await submitUpdate('synthetic-intermediate')
  await button('Password updated, but sign-out failed: Temporary logout failure').waitFor()
  assert.equal(await page.evaluate(() => localStorage.mockPassword), 'synthetic-intermediate')
  await checkIsolation()

  // Keep the isolated OTP session live until the test releases signOut.
  await page.evaluate(() => {
    window.beforeLocalSignOut = () => new Promise(resolve => {
      window.releaseLocalSignOut = resolve
    })
  })
  await submitUpdate()
  await page.waitForFunction(origin =>
    typeof window.releaseLocalSignOut === 'function' || performance.timeOrigin !== origin, recoveryOrigin)
  await checkIsolation()
  assert.equal(await page.evaluate(() => localStorage.getItem('signedOut')), null)
  assert.equal(await password.isVisible(), false)
  await page.evaluate(() => {
    delete window.beforeLocalSignOut
    window.releaseLocalSignOut()
    delete window.releaseLocalSignOut
  })
  await password.waitFor()
  assert.equal(await page.evaluate(() => localStorage.signedOut), '1')
  await checkIsolation()

  await email.fill('test@example.invalid')
  await password.fill('synthetic')
  await button('Entrar').click()
  await button('Invalid login credentials').waitFor()
  await checkIsolation()

  await password.fill(newPassword)
  await checkIsolation()
  page.off('request', recordNavigation)
  await Promise.all([page.waitForEvent('load'), button('Entrar').click()])
  await page.waitForFunction(() => window.testReady?.() && localStorage['mock:alice:default'])
  assert.deepEqual(await page.evaluate(async hero => {
    const { saveContext } = await import('/src/infrastructure/saveSession.ts')
    const { useHeroStore } = await import('/src/store/heroStore.ts')
    const row = JSON.parse(localStorage['mock:alice:default'])
    return {
      owner: saveContext.userId,
      slot: saveContext.slot,
      gold: useHeroStore.getState().gold,
      cloudGold: JSON.parse(row.save_data.entries[hero]).state.gold,
      guest: localStorage[hero],
    }
  }, hero), { owner: 'alice', slot: 'default', gold: 42, cloudGold: 42, guest })
  console.log('PASS: invalid and valid OTP, password rotation, progress isolated until fresh login')

  // Unlike OTP recovery, an authenticated change must release the account lock and reload.
  const lock = await page.evaluate(() => {
    const row = JSON.parse(localStorage['mock:alice:default'])
    localStorage.removeItem('signedOut')
    return {
      owner: row.metadata.activeClientSessionId,
      client: sessionStorage['incremental-idle-cloud-client-session-id:alice:default'],
    }
  })
  assert.ok(lock.client)
  assert.equal(lock.owner, lock.client)
  await Promise.all([
    page.waitForEvent('load'),
    page.evaluate(async () => {
      const { useCloudSaveStore } = await import('/src/store/cloudSaveStore.ts')
      void useCloudSaveStore.getState().updatePassword('synthetic-normal')
    }),
  ])
  await password.waitFor()
  assert.deepEqual(await page.evaluate(() => {
    const row = JSON.parse(localStorage['mock:alice:default'])
    return {
      password: localStorage.mockPassword,
      signedOut: localStorage.signedOut,
      actor: localStorage.getItem('actor'),
      lock: row.metadata.activeClientSessionId ?? null,
    }
  }), { password: 'synthetic-normal', signedOut: '1', actor: null, lock: null })
  console.log('PASS: authenticated password change releases the lock, signs out and reloads')
}
