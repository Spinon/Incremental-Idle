// node tests/stack-upgrade.mjs ../legacy1068
// Two real clients, one loopback origin, isolated browser contexts and synthetic API.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createServer as http } from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'

assert(process.argv[2], 'Pass the path to a clean local 1.0.68 checkout')
const old = resolve(process.argv[2])
assert.equal(execFileSync('git', ['rev-parse', 'HEAD'], { cwd: old, encoding: 'utf8' }).trim(),
  'c71cbe7a9513919a97c7e02013d608dda4699781')
execFileSync('git', ['diff', '--exit-code', 'HEAD', '--', 'src'], { cwd: old })
async function client(root, id) {
  return createServer({
    root, envFile: false, cacheDir: resolve('.qa/upgrade/' + id),
    server: { middlewareMode: true, hmr: false, ws: false, watch: null,
      fs: { allow: [root, resolve('node_modules'), resolve('.qa/upgrade/' + id)] } },
    plugins: [{ name: 'mock-auth', enforce: 'pre', async load(file) {
      if (file.endsWith('/src/lib/supabase.ts')) return readFile(new URL('mock-cloud.mjs', import.meta.url), 'utf8')
    } }],
  })
}
const legacy = await client(old, 'v2'), current = await client(process.cwd(), 'v3')
const server = http((req, res) => (req.headers['x-ii-client'] === 'v2' ? legacy : current).middlewares(req, res))
await new Promise(done => server.listen(0, '127.0.0.1', done))
const url = 'http://127.0.0.1:' + server.address().port + '/?ui=nova'
const browser = await chromium.launch()
const errors = []
async function newPage(context, version = 'v3') {
  const page = await context.newPage()
  page.setDefaultTimeout(16000)
  await page.setExtraHTTPHeaders({ 'x-ii-client': version })
  await page.route('**/*', r => new URL(r.request().url()).origin === new URL(url).origin ? r.continue() : r.abort())
  // Keep Vite's mocked socket open. Closing it requests a browser reload.
  await page.routeWebSocket('**/*', () => {})
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', msg => { if (msg.type() === 'error') console.log(msg.text().slice(0, 160)) })
  return page
}
const key = 'incremental-idle-inventory', rowKey = 'mock:alice:default'
const potion = { effect: 'mana', name: 'Mana', nameEn: 'Mana', icon: 'M', price: 15, rarity: 'common' }
const inventory = { version: 2, state: {
  consumables: [1, 2, 3].map(i => ({ ...potion, id: 'm' + i, magnitude: i / 10, level: i })),
  quickslots: ['m2', 'm1', null, null],
} }
const read = (page, name) => page.evaluate(k => localStorage.getItem(k), name)
const count = page => page.locator('.nv-belt .ii-items button').first().locator('.ii-supply-count')
const save = (state, version = 2) => JSON.stringify({ state, version })
const local = { [key]: JSON.stringify(inventory), 'incremental-idle-battle': save({ speed: 0 }),
  'incremental-idle-hero': save({ mana: 0 }) }
async function expectFuture(page) {
  await page.getByTestId('save-recovery').waitFor()
  assert.match(await page.locator('body').innerText(), /mais recente|newer version/i)
  assert.equal(await page.getByTestId('restore-save-backup').count(), 0)
}
async function seed(page, entries) {
  await page.addInitScript(data => {
    if (sessionStorage.started) return
    sessionStorage.started = '1'
    Object.assign(localStorage, data)
  }, entries)
  await page.goto(url)
}
try {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const page = await newPage(ctx)
  await seed(page, local)
  await page.getByRole('button', { name: /Jogar local|Play local/ }).tap()
  await count(page).waitFor()
  assert.equal(await count(page).innerText(), '3')
  const backup = await read(page, 'incremental-idle-migration-backup')
  assert.deepEqual(JSON.parse(JSON.parse(backup)[key]), inventory)
  const before = await read(page, key)
  assert.equal(JSON.parse(before).version, 3)
  assert.deepEqual(JSON.parse(before).state.quickslots, ['m1',null,null,null])
  const stale = await newPage(ctx, 'v2')
  await stale.goto(url)
  await stale.getByTestId('save-tab-retry').waitFor()
  await page.locator('.nv-belt .ii-items button').first().tap()
  await page.waitForFunction(k => JSON.parse(localStorage[k]).state.consumables[0].qty === 2, key)
  const after = await read(page, key)
  assert.equal(JSON.parse(after).state.consumables[0].magnitude, 0.2)
  await page.close()
  await stale.getByTestId('save-tab-retry').click()
  await expectFuture(stale)
  assert.equal(await read(stale, key), after)
  await stale.close()
  const again = await newPage(ctx)
  await again.goto(url)
  for (let i=0; i<2; i++) {
    await count(again).waitFor()
    assert.equal(await count(again).innerText(), '2')
    assert.equal(await read(again, key), after)
    assert.equal(await read(again, 'incremental-idle-migration-backup'), backup)
    if (!i) await again.reload()
  }
  await ctx.close()
  console.log('PASS real 1.0.68 and DEV on one origin, guest button, pre-upgrade backup, concurrent tab, future block, FIFO and two reloads')

  for (const version of [undefined, 0, 1, 2]) {
    const migration = await browser.newContext({ serviceWorkers: 'block' })
    const client = await newPage(migration)
    // The pre-release DEV package could already have qty under a v2 wrapper.
    const raw = JSON.stringify({ ...JSON.parse(after), version })
    await seed(client, { ...local, [key]:raw, 'incremental-idle-local-play':'1' })
    await count(client).waitFor()
    assert.equal(await count(client).innerText(), '2')
    const result = await read(client,key)
    assert.equal(JSON.parse(result).version,3)
    assert.equal(JSON.parse(await read(client, 'incremental-idle-migration-backup'))[key], raw)
    await client.reload()
    await count(client).waitFor()
    assert.equal(await read(client,key),result)
    await migration.close()
  }
  console.log('PASS unversioned, v0, v1 and pre-release v2 stacks migrate once without doubling')
  const now = new Date().toISOString()
  const row = { user_id: 'alice', slot_key: 'default', save_schema_version: 2,
    save_data: { schemaVersion: 2, localSaveId: 'old', capturedAt: now, lastActiveAt: Date.now(), entries: local },
    local_save_id: 'old', local_updated_at: now, updated_at: now, metadata: {} }
  const cloud = await browser.newContext({ serviceWorkers: 'block' })
  const login = await newPage(cloud)
  await seed(login, { [rowKey]: JSON.stringify(row) })
  await login.locator('input[type=email]').fill('test@example.invalid')
  await login.locator('input[type=password]').fill('synthetic')
  await login.getByRole('button', { name: 'Entrar', exact: true }).click()
  await count(login).waitFor()
  assert.equal(await count(login).innerText(), '3')
  await login.locator('.nv-belt .ii-items button').first().click()
  await login.waitForFunction(k => JSON.parse(localStorage[k]).save_schema_version === 3 &&
    JSON.parse(JSON.parse(localStorage[k]).save_data.entries['incremental-idle-inventory']).state.consumables[0].qty === 2,
    rowKey, { timeout: 35000 })
  const saved = JSON.parse(await read(login, rowKey))
  assert.equal(saved.save_data.schemaVersion, 3)
  assert.equal(JSON.parse(saved.save_data.entries[key]).version, 3)
  await cloud.close()
  console.log('PASS login, v2 cloud restore, use, actual autosave with three v3 markers')

  const second = await browser.newContext({ serviceWorkers: 'block' })
  const other = await newPage(second, 'v2')
  saved.metadata = {}
  await seed(other, { actor: 'alice', [rowKey]: JSON.stringify(saved) })
  await expectFuture(other)
  assert.equal(await other.evaluate(async () =>
    (await import('/src/store/cloudSaveStore.ts')).useCloudSaveStore.getState().pushLocalSave(true)), false)
  assert.equal(await read(other,'uploads'),null)
  assert.deepEqual(JSON.parse(await read(other,rowKey)).save_data,saved.save_data)
  await second.close()
  console.log('PASS old device reads remote v3, refuses forced upload, no overwrite')

  // A v2 session that is already running must stop on a fresh read, too.
  const active = await browser.newContext({ serviceWorkers: 'block' })
  const running = await newPage(active, 'v2')
  await seed(running, { actor:'alice', [rowKey]:JSON.stringify(row) })
  await running.locator('.nv-stage').waitFor()
  const staleWrite = await running.evaluate(async ({ rowKey, saved }) => {
    const { useCloudSaveStore } = await import('/src/store/cloudSaveStore.ts')
    const uploads = localStorage.uploads
    localStorage[rowKey] = JSON.stringify(saved)
    const pushed = await useCloudSaveStore.getState().pushLocalSave(true)
    return [pushed, uploads === localStorage.uploads]
  }, { rowKey, saved })
  assert.deepEqual(staleWrite, [false, true])
  await expectFuture(running)
  assert.deepEqual(JSON.parse(await read(running,rowKey)).save_data,saved.save_data)
  await active.close()
  console.log('PASS already running v2 client sees upgrade and stops before upload')

  const collision = await browser.newContext({ serviceWorkers: 'block' })
  const candidate = await newPage(collision)
  const prefix = 'ii:save:alice:default:'
  const rival = JSON.parse(saved.save_data.entries[key])
  rival.state.consumables[0].qty++
  await seed(candidate, { actor:'alice', [rowKey]:JSON.stringify(saved),
    ...Object.fromEntries(Object.entries(saved.save_data.entries).map(([k,v])=>[prefix+k,v])),
    [prefix+key]:JSON.stringify(rival),
    [prefix+'incremental-idle-cloud-local-updated-at']: saved.local_updated_at,
    [prefix+'incremental-idle-cloud-local-id']: saved.local_save_id })
  await candidate.getByRole('button',{name:/Restaurar nuvem|Restore cloud/}).waitFor()
  assert.equal(await read(candidate,'uploads'),null)
  assert.deepEqual(JSON.parse(await read(candidate,rowKey)).save_data,saved.save_data)
  await candidate.getByRole('button',{name:/Restaurar nuvem|Restore cloud/}).click()
  await count(candidate).waitFor()
  assert.equal(await count(candidate).innerText(),'2')
  await collision.close()
  console.log('PASS same clock, same local ID, divergent quantity prompts; explicit cloud choice restores exactly two')
  // A head from an old market and a new batch share the original belt ID.
  // Use the actual sheet and belt across a level-up. No store calls after load.
  for (const [width, lang] of [[320, 'pt'], [1366, 'en']]) {
    const mobile = width === 320
    const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width, height: mobile ? 640 : 768 },
      hasTouch: mobile, isMobile: mobile })
    const p = await newPage(context)
    const tap = el => mobile ? el.tap() : el.click()
    const t = { id: 'first', effect: 'xp', rarity: 'rare', name: 'Tomo Antigo', nameEn: 'Ancient Tome',
      icon: '📖', magnitude: 73, price: 64 }
    const heroKey = 'incremental-idle-hero'
    const heroState = async () => JSON.parse(await read(p, heroKey)).state
    await seed(p, { ...local, 'incremental-idle-local-play': '1', 'incremental-idle-settings': save({ lang }),
      [heroKey]: save({ level: 60, xp: 671302, xpToNext: 671376 }),
      [key]: save({ quickslots: ['first', null, null, null], consumables: [{ ...t, qty: 3, reserve: [
        { ...t, id: 'next', qty: 2, magnitude: 0.004, basis: 'xpToNext' },
      ] }] }, 3) })
    await count(p).waitFor()
    const open = async () => {
      await tap(p.locator('.nv-post [data-tab=equips]'))
      await tap(p.locator('.nv-sheet:not([hidden]) .ng-tabs [data-tab=supplies]'))
    }
    await open()
    const card = p.locator('.ne-supply').first()
    await card.getByText(/\+73 (?:de )?XP/).waitFor()
    await tap(card.locator('button').first())
    await card.getByText(mobile ? /\+2\.686 XP/ : /\+2,686 XP/).waitFor()
    assert.equal((await heroState()).xp, 671375)
    await p.reload()
    await count(p).waitFor()
    assert.equal(await count(p).innerText(), '2')
    await open()
    await card.getByText(mobile ? /\+2\.686 XP/ : /\+2,686 XP/).waitFor()
    const slot = p.locator('.nv-belt .ii-items button').first()
    await tap(slot)
    const after = await heroState()
    assert.deepEqual([after.level, after.xp], [61, 2685])
    const next = Math.round(after.xpToNext * 0.004)
    assert.ok(next > 2686)
    await card.getByText('+' + next.toLocaleString(mobile ? 'pt-BR' : 'en-US') + ' XP').waitFor()
    await tap(slot)
    assert.equal((await heroState()).xp, 2685 + next)
    const empty = JSON.parse(await read(p, key)).state
    assert.equal(empty.quickslots[0], null)
    assert.equal(empty.consumables.length, 0)
    console.log('PASS mixed tome, reload, level-up, updated amount, empty belt', width, lang, [73, 2686, next])
    await context.close()
  }
  assert.deepEqual(errors, [])
} finally {
  for(const context of browser.contexts()) for(const p of context.pages()) console.log(await p.locator('body').innerText().then(t=>t.slice(0,440)).catch(()=>''), errors)
  await browser.close()
  server.closeAllConnections()
  server.close()
  await Promise.all([legacy.close(), current.close()])
}
