// Run directly with node. Synthetic local play, no backend or build required.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { chromium } from 'playwright'

async function check(browser, origin, lang, mobile) {
  const viewport = mobile ? { width: 320, height: 568 } : { width: 1366, height: 768 }
  const context = await browser.newContext({
    viewport, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block', reducedMotion: 'reduce',
  })
  await context.route('**/*', r => new URL(r.request().url()).origin === origin ? r.continue() : r.abort())
  await context.routeWebSocket('**/*', s => s.close())
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => {
    localStorage.setItem('incremental-idle-local-play', '1')
    localStorage.setItem('incremental-idle-battle', JSON.stringify({ version: 2, state: { speed: 0 } }))
  })
  await page.goto(origin)
  const find = selector => page.locator(selector)
  const press = async target => mobile ? target.tap() : target.click()
  const mini = find('#mini-battle-player')
  const toggle = find('#mini-toggle')
  const sheet = find('#ii-open-hero')
  await sheet.waitFor()
  await page.evaluate(async lang => {
    const { useHeroStore } = await import('/src/store/heroStore.ts')
    const { useSettingsStore } = await import('/src/store/settingsStore.ts')
    const { useBattleStore } = await import('/src/store/battleStore.ts')
    const { useNotifStore } = await import('/src/store/notifStore.ts')
    const { useSpellStore } = await import('/src/store/spellStore.ts')
    useNotifStore.setState({ enabled: false, queue: [] })
    useSpellStore.setState({ earnedWordIds: ['ignis', 'sagitta'], craftedSpellIds: ['ignis_sagitta'],
      spellSlots: ['ignis_sagitta', null, null, null, null, null] })
    useSettingsStore.setState({ lang, theme: lang === 'pt' ? 'dark' : 'light' })
    useHeroStore.setState({ freePoints: 7, level: 24 })
    useBattleStore.getState().startBattle({ level: 23, monsterType: 'wolf', monsterRarity: 'rare' })
    useBattleStore.setState({ speed: 0, deathHistory: [{ id: 'fixture', monsterType: 'wolf', monsterLevel: 23,
      monsterHpRemaining: 17, monsterMaxHp: 100 }] })
    await document.fonts.ready
  }, lang)
  page.setDefaultTimeout(5000)
  const openSheet = async () => {
    await press(sheet)
    await find('#ii-hero-sheet:modal').waitFor()
    await press(find('.ih-banner button'))
    await mini.waitFor()
  }
  const spend = async () => {
    const points = find('.ii-level b')
    const before = Number(await points.innerText())
    await press(find('.ih-quick button').nth(3))
    assert.equal(Number(await points.innerText()), before - 1)
    await mini.waitFor()
  }
  await find('.ii-level b').waitFor()
  // Let BattleArena's initial 200 ms visibility debounce finish before the manual toggle.
  await page.waitForTimeout(300)
  await press(toggle)
  await mini.waitFor()
  if (mobile) {
    await openSheet()
    await page.setViewportSize({ width: 844, height: 390 })
  }
  await spend()
  await openSheet()
  await press(find('nav [data-tab="party"]:visible'))
  await find('.ii-tab-content').waitFor()
  await find('.ii-tab-content > :not([role="status"]):not([role="alert"])').first().waitFor()
  if (!mobile) {
    const handle = await find('.mini-resize').boundingBox()
    await page.mouse.move(handle.x + 10, handle.y + 8)
    await page.mouse.down()
    await page.mouse.move(handle.x - 90, handle.y + 8, { steps: 6 })
    await page.mouse.up()
    await page.waitForFunction(() => document.querySelector('.mini-history').offsetWidth === 260)
    await press(toggle)
    await mini.waitFor({ state: 'detached' })
    await press(toggle)
    await mini.waitFor()
    assert.equal(await find('.mini-history').evaluate(e => e.offsetWidth), 260)
    assert.ok(await find('.mini-history').evaluate(e => e.scrollWidth <= e.clientWidth))
    const arrow = find('.mini-history-bar button').last()
    await press(arrow)
    await find('.mini-history-body').waitFor({ state: 'hidden' })
    await press(arrow)
    await find('.mini-history-body').waitFor()
  } else {
    await page.setViewportSize({ width: 568, height: 320 })
    await page.waitForFunction(() => innerWidth === 568)
    const collapse = find('.mini-collapse')
    if (await collapse.getAttribute('aria-expanded') === 'true') await press(collapse)
    await press(find('.mini-collapse[aria-expanded=false]'))
    await find('.mini-fight').waitFor()
    await press(find('nav [data-tab="quests"]:visible'))
    await find('[data-tab="quests"][aria-current="page"]:visible').waitFor()
    await press(find('.mini-groups button').last())
    await find('.mini-slots').waitFor()
    await page.waitForFunction(() => {
      const menu = document.querySelector('.ii-tab-content').getBoundingClientRect()
      const dock = document.querySelector('#mini-battle-player').getBoundingClientRect()
      return menu.height >= 96 && menu.bottom <= dock.top + 1
    })
    await page.setViewportSize({ width: 568, height: 260 })
    const spell = find('.mini-slots button').first()
    await page.waitForFunction(() => {
      const button = document.querySelector('.mini-slots button')
      const r = button.getBoundingClientRect()
      return button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
    })
    const box = await spell.boundingBox()
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
    assert.ok(await spell.isDisabled())
    await press(find('.mini-groups button').last())
    await press(find('.mini-collapse'))
    await page.setViewportSize({ width: 568, height: 320 })
    const speed = find('.ii-speeds button')
    await press(speed.last())
    await press(find('.ii-speed').last())
    const active = find('.ii-speed[aria-pressed=true]:visible')
    assert.match(await active.innerText(), /^5×/)
    await page.setViewportSize(viewport)
    await page.waitForFunction(() => document.querySelectorAll('.ii-speed').length === 3)
    assert.match(await active.innerText(), /^5×/)
    await press(speed.first())
    assert.match(await find('.ii-speed[data-resume=true]:visible').innerText(), /^5×/)
    await press(speed.first())
    assert.match(await active.innerText(), /^5×/)
    await press(speed.first())
    await press(find('.mini-collapse'))
  }
  await press(find('.mini-fight'))
  await mini.waitFor({ state: 'detached' })
  assert.deepEqual(errors, [])
  await context.close()
  console.log('PASS mini:', lang, mobile ? 'touch' : 'desktop')
}

const vite = await createServer({ envFile: false, configLoader: 'runner', cacheDir: '.qa/fix-fixMini/vite',
  server: { host: '127.0.0.1', port: 0, hmr: false, ws: false, watch: null } })
let browser
try {
  await new Promise(resolve => vite.httpServer.listen(0, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + vite.httpServer.address().port
  browser = await chromium.launch({ args: ['--disable-background-networking'] })
  for (const lang of ['pt', 'en']) {
    for (const mobile of [false, true]) await check(browser, origin, lang, mobile)
  }
} finally {
  await browser?.close()
  await vite.close()
}
