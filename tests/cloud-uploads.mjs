import assert from 'node:assert/strict'

export async function testCloudUploads(page, url) {
  await page.addInitScript(() => { localStorage.actor = 'alice' })
  await page.clock.install()
  await page.goto(url)
  // Keep timers running until both the mock and React finish startup.
  await page.waitForFunction(
    () => window.testReady?.() && !!localStorage['mock:alice:default'],
    undefined,
    { polling: 25, timeout: 8000 },
  )
  await page.locator('main').waitFor({ state: 'attached' })
  await page.getByRole('heading', { name: /^(Sincronizando|Synchronizing)\.\.\.$/ })
    .waitFor({ state: 'detached' })
  const now = await page.evaluate(async () => {
    const { useBattleStore } = await import('/src/store/battleStore.ts')
    useBattleStore.getState().setSpeed(0)
    return Date.now()
  })
  await page.clock.pauseAt(new Date(now + 1000))

  await page.evaluate(async () => {
    const { supabase } = await import('/src/lib/supabase.ts')
    const { requestCriticalCloudSave } = await import('/src/lib/cloudAutosave.ts')
    const { useCloudSaveStore } = await import('/src/store/cloudSaveStore.ts')
    const { useHeroStore } = await import('/src/store/heroStore.ts')
    const { SAVE_KEYS } = await import('/src/store/save.ts')

    localStorage.uploads = '0'
    const gold = snapshot => JSON.parse(snapshot.entries[SAVE_KEYS.hero]).state.gold
    const attempts = []
    const probe = window.uploadProbe = {
      earn: amount => useHeroStore.getState().earnGold(amount),
      push: force => useCloudSaveStore.getState().pushLocalSave(force),
      critical: requestCriticalCloudSave,
      read() {
        const snapshot = JSON.parse(localStorage['mock:alice:default']).save_data
        // The login insert can precede the first persisted hero mutation.
        const remote = snapshot.entries[SAVE_KEYS.hero] == null ? 0 : gold(snapshot)
        return { attempts, uploads: Number(localStorage.uploads), remote }
      },
    }
    const held = new Promise(resolve => { probe.release = resolve })
    const from = supabase.from.bind(supabase)
    supabase.from = table => {
      const query = from(table)
      if (table !== 'cloud_saves') return query
      const update = query.update.bind(query)
      query.update = patch => {
        // Only gate payload writes. Lock updates and reads must still complete.
        if (patch.save_data) {
          const then = query.then.bind(query)
          query.then = async resolve => {
            attempts.push(gold(patch.save_data))
            if (attempts.length === 1) await held
            if (probe.failNext) {
              probe.failNext = false
              localStorage.networkDown = '1'
            }
            return then(resolve)
          }
        }
        return update(patch)
      }
      return query
    }

    const gain = () => {
      probe.earn(1)
      probe.critical()
    }
    gain()
    probe.interval = setInterval(gain, 200)
  })

  const read = () => page.evaluate(() => window.uploadProbe.read())
  await page.clock.runFor(2499)
  assert.deepEqual(await read(), { attempts: [], uploads: 0, remote: 0 })
  await page.clock.runFor(1)
  const inFlight = { attempts: [13], uploads: 0, remote: 0 }
  assert.deepEqual(await read(), inFlight, 'critical deadline starts at the first gain')

  await page.evaluate(() => {
    const probe = window.uploadProbe
    clearInterval(probe.interval)
    // Do not await callers that may join the held upload.
    probe.earn(7)
    void probe.push()
    probe.earn(10)
    void probe.push(true)
    probe.earn(12)
  })
  await page.clock.runFor(3000)
  assert.deepEqual(await read(), inFlight, 'manual and forced saves must not overlap')
  await page.evaluate(() => window.uploadProbe.release())
  await page.clock.runFor(5000)
  const drained = { attempts: [13, 42], uploads: 2, remote: 42 }
  assert.deepEqual(await read(), drained, 'one follow-up must capture the latest gold')
  await page.clock.runFor(16000)
  assert.deepEqual(await read(), drained, 'the regular deadline must not replay a drained batch')

  await page.evaluate(() => {
    const probe = window.uploadProbe
    probe.failNext = true
    probe.earn(8)
    probe.critical()
  })
  await page.clock.runFor(2500)
  assert.deepEqual(await read(), { ...drained, attempts: [13, 42, 50] })
  assert.equal(await page.evaluate(() => localStorage.failedRequests), '1')
  await page.evaluate(() => localStorage.removeItem('networkDown'))
  // Allow the 5 s retry, but stay ahead of the normal 20 s autosave.
  await page.clock.runFor(6000)
  assert.deepEqual(await read(), { attempts: [13, 42, 50, 50], uploads: 3, remote: 50 })
  assert.equal(await page.evaluate(() => window.testReady() && !localStorage.signedOut), true)
  console.log('PASS: critical deadline, serialized uploads, latest gold retried after network loss')
}
