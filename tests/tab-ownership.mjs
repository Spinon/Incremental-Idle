import assert from 'node:assert/strict'

const sessionKey = 'incremental-idle-cloud-client-session-id:alice:default'
async function ready(page) {
  await page.waitForFunction(() => window.testReady?.() && !!localStorage['mock:alice:default'])
  // A background tab stops the animation frame that finishes the first offline check.
  await page.locator('main > div').first().waitFor({ state: 'attached' })
  await page.getByRole('heading', { name: /^(Sincronizando|Synchronizing)\.\.\.$/ }).waitFor({ state: 'detached' })
}

export async function testTabOwnership(page, url) {
  await page.addInitScript(() => {
    if (location.protocol !== 'http:') return
    localStorage.actor = 'alice'
    if (!sessionStorage.failedOnce) {
      sessionStorage.failedOnce = '1'
      window.beforeGetSession = () => { throw Error('Synthetic bootstrap failure') }
    }
  })
  await page.goto(url)
  await page.getByTestId('save-bootstrap-retry').waitFor()
  assert.equal(await page.evaluate(() => typeof window.testReady), 'undefined')
  await page.getByTestId('save-bootstrap-retry').click()
  await ready(page)
  const initial = await page.evaluate(key => sessionStorage[key], sessionKey)
  assert.ok(initial)
  await page.reload()
  await ready(page)
  assert.equal(await page.evaluate(key => sessionStorage[key], sessionKey), initial)
  const [copy] = await Promise.all([
    page.waitForEvent('popup'),
    page.evaluate(() => { window.open(location.href, '_blank') }),
  ])
  copy.setDefaultTimeout(8000)
  try {
    await copy.getByTestId('save-tab-retry').waitFor()
    const state = await copy.evaluate(key => ({
      copiedId: sessionStorage[key],
      hydrated: typeof window.testReady !== 'undefined',
      signedOut: !!localStorage.signedOut,
    }), sessionKey)
    assert.deepEqual(state, { copiedId: initial, hydrated: false, signedOut: false })
    const write = await page.evaluate(async () => {
      const { useCloudSaveStore } = await import('/src/store/cloudSaveStore.ts')
      const saved = await useCloudSaveStore.getState().pushLocalSave()
      const { status, error, pendingRemote } = useCloudSaveStore.getState()
      return { saved, status, error, conflict: !!pendingRemote }
    })
    assert.deepEqual(write, { saved: true, status: 'signed-in', error: null, conflict: false })
    // Navigate away to release the lock without closing the parent test context.
    await page.goto('about:blank')
    await copy.getByTestId('save-tab-retry').click()
    await ready(copy)
    assert.equal(await copy.evaluate(() => !!localStorage.signedOut), false)
    console.log('PASS: bootstrap retry, reload, duplicate blocked before hydration, ownership recovered')
  } finally {
    await copy.close()
  }
}
