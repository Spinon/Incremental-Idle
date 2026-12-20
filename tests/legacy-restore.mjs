import assert from 'node:assert/strict'

// Minimal synthetic v2 data from the contracts at 15fe035 (1.0.36).
// Keep the wire keys and versions independent of today's save serializer.
const persisted = state => JSON.stringify({ state, version: 2 })

export async function testLegacyRestore(page, url) {
  const now = Date.now()
  const capturedAt = new Date(now - 1000).toISOString()
  const legacy = {
    'incremental-idle-hero': persisted({ level: 77, gold: 98765 }),
    'incremental-idle-spells': persisted({ earnedWordIds: ['glacies'] }),
    'incremental-idle-cloud-local-id': 'guest-device',
    'incremental-idle-cloud-local-updated-at': new Date(now).toISOString(),
    'incremental-idle-last-active-at': String(now),
  }
  const snapshot = {
    schemaVersion: 2,
    appVersion: '1.0.36',
    localSaveId: 'remote-device',
    capturedAt,
    lastActiveAt: now - 1000,
    entries: {
      'incremental-idle-hero': persisted({ level: 12, gold: 1036, xp: 36 }),
      'incremental-idle-spells': persisted({ earnedWordIds: ['ignis', 'sagitta'] }),
      'incremental-idle-battle': persisted({ speed: 0 }),
    },
  }
  const row = {
    user_id: 'alice',
    slot_key: 'default',
    save_data: snapshot,
    save_schema_version: 2,
    game_version: '1.0.36',
    local_save_id: snapshot.localSaveId,
    local_updated_at: capturedAt,
    metadata: { source: 'web' },
    updated_at: capturedAt,
  }
  await page.addInitScript(({ legacy, row }) => {
    if (sessionStorage.seeded) return
    sessionStorage.seeded = '1'
    Object.assign(localStorage, legacy)
    localStorage['mock:alice:default'] = JSON.stringify(row)
  }, { legacy, row })
  await page.goto(url)
  await page.locator('input[type=email]').fill('test@example.invalid')
  await page.locator('input[type=password]').fill('synthetic')
  assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('ii:save:'))), [])
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  // Login and automatic restore each reload the page. Wait for reconciliation.
  await page.waitForFunction(() => window.testReady?.())
  const result = await page.evaluate(async () => {
    const { saveContext } = await import('/src/infrastructure/saveSession.ts')
    const { useCloudSaveStore } = await import('/src/store/cloudSaveStore.ts')
    const { useHeroStore } = await import('/src/store/heroStore.ts')
    const { useSpellStore } = await import('/src/store/spellStore.ts')
    const { level, gold, xp } = useHeroStore.getState()
    const prefix = 'ii:save:alice:default:'
    return {
      saveContext,
      conflict: useCloudSaveStore.getState().pendingRemote !== null,
      hero: { level, gold, xp },
      words: useSpellStore.getState().earnedWordIds,
      savedHero: JSON.parse(localStorage[prefix + 'incremental-idle-hero']).state,
      savedWords: JSON.parse(localStorage[prefix + 'incremental-idle-spells']).state.earnedWordIds,
      localId: localStorage[prefix + 'incremental-idle-cloud-local-id'],
      guest: Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith('incremental-idle-'))),
      remote: JSON.parse(localStorage['mock:alice:default']).save_data,
      uploads: Number(localStorage.uploads ?? 0),
    }
  })
  assert.deepEqual(result.saveContext, { userId: 'alice', slot: 'default', role: 'player' })
  assert.equal(result.conflict, false)
  assert.deepEqual(result.hero, { level: 12, gold: 1036, xp: 36 })
  assert.deepEqual(result.words, ['ignis', 'sagitta'])
  assert.equal(result.savedHero.level, result.hero.level)
  assert.equal(result.savedHero.gold, result.hero.gold)
  assert.deepEqual(result.savedWords, result.words)
  assert.ok(result.localId && result.localId !== 'guest-device' && result.localId !== snapshot.localSaveId)
  assert.deepEqual(result.guest, legacy)
  assert.deepEqual(result.remote, snapshot)
  assert.equal(result.uploads, 0)
  console.log('PASS: 1.0.36 remote v2 restored on first login, newer unowned local save preserved')
}
