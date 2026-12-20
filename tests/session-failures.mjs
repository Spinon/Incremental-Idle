import assert from 'node:assert/strict'

export async function testSessionFailures(page, url) {
  await testInitFailures(page, url)
  await testLoginFetchFailure(page, url)
  await testFirstWriteCollision(page, url)
}

async function retryScreen(page, expectedRetry, expectedError) {
  const retry = page.getByRole('button', { name: /^(Tentar novamente|Try again)$/ })
  await retry.waitFor()
  assert.equal(await page.getByRole('main').getByRole('button').count(), 1)
  assert.equal(await page.locator('form, input[type=email], input[type=password]').count(), 0)
  assert.deepEqual(await page.evaluate(async () => {
    const { useCloudSaveStore } = await import('/src/store/cloudSaveStore.ts')
    const { status, authRetry, error, remoteChecked, user, session } = useCloudSaveStore.getState()
    return { status, authRetry, error, remoteChecked, user, session }
  }), {
    status: 'error', authRetry: expectedRetry, error: expectedError,
    remoteChecked: false, user: null, session: null,
  })
  return retry
}

async function testInitFailures(page, url) {
  await page.addInitScript(() => {
    const failure = new URL(location.href).searchParams.get('initFailure')
    if (!failure) return
    window.beforeGetSession = async call => {
      window.sessionReads = call
      // Call 1 belongs to saveSession bootstrap; only fail the store's first init.
      if (call !== 2) return
      const error = new Error('Session ' + failure)
      if (failure === 'rejected') throw error
      return { data: { session: null }, error }
    }
  })

  for (const failure of ['rejected', 'returned']) {
    await page.goto(new URL('?initFailure=' + failure, url).href)
    await page.waitForFunction(() => typeof window.testReady === 'function')
    const retry = await retryScreen(page, 'init', 'Session ' + failure)
    assert.equal(await page.evaluate(() => window.sessionReads), 2)
    await retry.click()
    await page.locator('input[type=email]').waitFor()
    assert.deepEqual(await page.evaluate(async () => {
      const { useCloudSaveStore } = await import('/src/store/cloudSaveStore.ts')
      const { init } = useCloudSaveStore.getState()
      await Promise.all([init(), init()])
      const { status, authRetry, error } = useCloudSaveStore.getState()
      return { status, authRetry, error, reads: window.sessionReads, listeners: window.authListeners }
    }), { status: 'signed-out', authRetry: null, error: null, reads: 3, listeners: 1 }, failure)
  }
  console.log('PASS: rejected and returned session errors allow init retry with one auth listener')
}

async function testLoginFetchFailure(page, url) {
  await page.goto(url)
  await page.waitForFunction(() => typeof window.testReady === 'function' && window.authListeners === 1)
  await page.evaluate(() => { localStorage.networkDown = '1' })
  await page.locator('input[type=email]').fill('test@example.invalid')
  await page.locator('input[type=password]').fill('synthetic')
  await page.getByRole('button', { name: /^(Entrar|Sign in)$/ }).click()

  const retry = await retryScreen(page, 'finish-login', 'Network unavailable')
  assert.deepEqual(await page.evaluate(async () => {
    const { supabase } = await import('/src/lib/supabase.ts')
    const { data } = await supabase.auth.getSession()
    return {
      user: data.session?.user.id,
      signedOut: localStorage.getItem('signedOut'),
      fetchFailed: Number(localStorage.cloudRequests) > 0 && Number(localStorage.failedRequests) > 0,
      uploads: Number(localStorage.uploads ?? 0),
    }
  }), { user: 'alice', signedOut: null, fetchFailed: true, uploads: 0 })

  await page.evaluate(() => {
    localStorage.removeItem('networkDown')
    // Replaying the original credentials must not be enough to pass this retry.
    localStorage.mockPassword = 'rotated'
  })
  await Promise.all([page.waitForEvent('load'), retry.click()])
  await page.waitForFunction(() => window.testReady?.())
  assert.deepEqual(await page.evaluate(async () => {
    const { useCloudSaveStore } = await import('/src/store/cloudSaveStore.ts')
    const { user, authRetry } = useCloudSaveStore.getState()
    return { user: user?.id, authRetry, signedOut: localStorage.getItem('signedOut') }
  }), { user: 'alice', authRetry: null, signedOut: null })
  console.log('PASS: failed login fetch keeps the session and resumes without credentials')
}

async function testFirstWriteCollision(page, url) {
  const slot = 'mock:alice:default'
  await page.addInitScript(slot => {
    const lease = new URL(location.href).searchParams.get('rival')
    if (window !== window.top || !lease || sessionStorage.firstWriteCollision === lease) return
    localStorage.clear()
    sessionStorage.clear()
    sessionStorage.firstWriteCollision = lease
    localStorage.actor = 'alice'

    window.beforeCloudInsert = (key, insert) => {
      if (key !== slot) throw new Error('Unexpected first save slot: ' + key)
      delete window.beforeCloudInsert
      const winner = JSON.parse(JSON.stringify(insert))
      winner.local_save_id = 'rival-save'
      winner.save_data.localSaveId = winner.local_save_id
      if (lease === 'active') winner.metadata.activeClientSessionId = 'rival-client'
      else winner.metadata = {}
      winner.updated_at = new Date().toISOString()
      localStorage.setItem(key, JSON.stringify(winner))
      // The mock resolves in microtasks. Sample before the 5 s retry can hide a missed pull.
      const requests = Number(localStorage.cloudRequests)
      setTimeout(() => {
        window.firstWriteCollision = { winner, requestsAfterInsert: Number(localStorage.cloudRequests) - requests }
      }, 0)
    }
  }, slot)

  for (const lease of ['released', 'active']) {
    await page.goto(new URL('?rival=' + lease, url).href)
    // An active rival fences this document, so testReady() cannot become true.
    await page.waitForFunction(() => !!window.firstWriteCollision)
    const result = await page.evaluate(async slot => {
      const { useCloudSaveStore } = await import('/src/store/cloudSaveStore.ts')
      const pushed = await useCloudSaveStore.getState().pushLocalSave(true)
      const { status, user, remoteChecked, pendingRemote } = useCloudSaveStore.getState()
      return {
        ...window.firstWriteCollision,
        remote: JSON.parse(localStorage.getItem(slot)),
        uploads: Number(localStorage.uploads),
        actor: localStorage.actor,
        pushed,
        pending: pendingRemote?.save_data,
        state: { status, user: user?.id ?? null, remoteChecked },
      }
    }, slot)

    assert.ok(result.requestsAfterInsert > 0, '23505 must trigger a reread before the normal retry')
    assert.equal(result.pushed, false)
    assert.equal(result.uploads, 1, 'only the rejected insert may attempt a payload write')
    assert.equal(result.actor, 'alice', 'fencing this document must not revoke shared auth')
    if (lease === 'active') {
      assert.deepEqual(result.remote, result.winner, 'preserve the rival snapshot and active lease')
      assert.deepEqual(result.state, { status: 'signed-out', user: null, remoteChecked: false })
    } else {
      assert.deepEqual(result.state, { status: 'signed-in', user: 'alice', remoteChecked: true })
      assert.deepEqual(result.pending, result.winner.save_data, 'offer the competing save for resolution')
      assert.deepEqual(result.remote.save_data, result.winner.save_data)
      assert.equal(result.remote.local_save_id, result.winner.local_save_id)
    }
  }
  console.log('PASS: first insert collision rereads and protects both active and released rival saves')
}
