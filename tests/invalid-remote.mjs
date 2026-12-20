import assert from 'node:assert/strict'

export async function testInvalidRemote(page, url) {
  await page.clock.install()
  await page.addInitScript(() => {
    const scenario = new URL(location.href).searchParams.get('invalidRemote')
    if (!scenario || window !== window.top || sessionStorage.seeded === scenario) return
    sessionStorage.seeded = scenario
    localStorage.actor = scenario
    localStorage.uploads = '0'

    const capturedAt = new Date().toISOString()
    if (scenario === 'after-check') {
      // An already reconciled timestamp avoids any initial insert or restore.
      localStorage['ii:save:after-check:default:incremental-idle-cloud-local-updated-at'] = capturedAt
    }
    const row = {
      user_id: scenario,
      slot_key: 'default',
      save_schema_version: scenario === 'future-row' ? 999 : 2,
      game_version: '1.0.36',
      local_save_id: 'remote-device',
      local_updated_at: capturedAt,
      metadata: {},
      updated_at: capturedAt,
      save_data: {
        schemaVersion: scenario === 'future-snapshot' ? 999 : 2,
        appVersion: '1.0.36',
        localSaveId: 'remote-device',
        capturedAt,
        lastActiveAt: Date.now(),
        entries: {
          // A valid first entry must not be applied before a later one fails.
          'incremental-idle-hero': JSON.stringify({ state: { level: 77, gold: 98765 }, version: 2 }),
          'incremental-idle-spells': scenario === 'corrupt' ? '{"state":' : JSON.stringify({
            state: scenario === 'future-engine' ? { progression: { version: 'progression/2' } } : {}, version: 2,
          }),
        },
      },
    }
    window.originalRemote = JSON.stringify(row)
    localStorage['mock:' + scenario + ':default'] = window.originalRemote
  })

  for (const scenario of ['corrupt', 'future-snapshot', 'future-row', 'future-engine', 'after-check']) {
    await page.goto(new URL('?invalidRemote=' + scenario, url).href)
    if (scenario === 'after-check') {
      await page.waitForFunction(() => window.testReady?.())
      await page.locator('main').waitFor({ state: 'attached' })
      await page.getByRole('heading', { name: /^(Sincronizando|Synchronizing)\.\.\.$/ }).waitFor({ state: 'detached' })
      const pushed = await page.evaluate(async () => {
        const { useCloudSaveStore } = await import('/src/store/cloudSaveStore.ts')
        // Keep the already checked token: comparing revisions alone cannot protect this row.
        const key = 'mock:after-check:default'
        const row = JSON.parse(localStorage[key])
        row.save_data.entries['incremental-idle-spells'] = '{'
        window.originalRemote = JSON.stringify(row)
        localStorage[key] = window.originalRemote
        return useCloudSaveStore.getState().pushLocalSave(true)
      })
      assert.equal(pushed, false, scenario)
    }

    await page.getByTestId('save-recovery').waitFor()
    const requests = await page.evaluate(async () => {
      const { requestCloudSave, useCloudSaveStore } = await import('/src/store/cloudSaveStore.ts')
      const before = localStorage.cloudRequests
      requestCloudSave('critical')
      const pushed = await useCloudSaveStore.getState().pushLocalSave(true)
      await useCloudSaveStore.getState().pullRemoteSave()
      return { before, pushed }
    })
    assert.equal(requests.pushed, false, scenario)
    await page.clock.runFor(6000) // Cross both the critical deadline and the first sync retry.
    const result = await page.evaluate(async () => {
      const { useCloudSaveStore } = await import('/src/store/cloudSaveStore.ts')
      const { isSaveBlocked, saveStorage, SAVE_KEYS, CLOUD_ACCEPTED_REMOTE_UPDATED_AT_KEY,
        CLOUD_RESTORE_OFFLINE_PENDING_KEY } = await import('/src/store/save.ts')
      const hero = JSON.parse(saveStorage.getItem(SAVE_KEYS.hero))
      return {
        blocked: isSaveBlocked(),
        pending: !!useCloudSaveStore.getState().pendingRemote,
        requests: localStorage.cloudRequests,
        uploads: Number(localStorage.uploads),
        unchanged: localStorage['mock:' + localStorage.actor + ':default'] === window.originalRemote,
        restored: hero?.state.level === 77 || hero?.state.gold === 98765,
        accepted: saveStorage.getItem(CLOUD_ACCEPTED_REMOTE_UPDATED_AT_KEY),
        offline: saveStorage.getItem(CLOUD_RESTORE_OFFLINE_PENDING_KEY),
      }
    })
    assert.deepEqual(result, {
      blocked: true, pending: false, requests: requests.before, uploads: 0,
      unchanged: true, restored: false, accepted: null, offline: null,
    }, scenario)
  }
  console.log('PASS: invalid and future cloud saves block restore, forced upload and retry')
}
