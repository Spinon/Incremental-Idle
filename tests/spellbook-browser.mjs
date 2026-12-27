import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({
  envFile: false, configLoader: 'runner', cacheDir: '.qa/fix-fixSpell/cache',
  server: { host: '127.0.0.1', port: 0, hmr: false, ws: false, watch: null },
})
let browser
try {
  await new Promise(resolve => server.httpServer.listen(0, '127.0.0.1', resolve))
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`
  browser = await chromium.launch({ args: ['--disable-background-networking'] })
  for (const [width, height] of [[1366, 768], [320, 640], [390, 844], [844, 390], [667, 375]]) {
    for (const lang of ['pt', 'en']) {
      const mobile = width < 1024
      const context = await browser.newContext({
        viewport: { width, height }, isMobile: mobile, hasTouch: mobile,
        serviceWorkers: 'block', reducedMotion: 'reduce',
      })
      await context.route('**/*', route => new URL(route.request().url()).origin === origin
        ? route.continue() : route.abort())
      await context.routeWebSocket('**/*', socket => socket.close())
      await context.addInitScript(() => {
        localStorage.setItem('incremental-idle-local-play', '1')
        localStorage.setItem('incremental-idle-battle', JSON.stringify({ version: 2, state: { speed: 0 } }))
      })
      const page = await context.newPage()
      page.setDefaultTimeout(8000)
      console.log('Spellbook', width, height, lang)
      const errors = []
      page.on('pageerror', error => errors.push(error.message))
      await page.goto(origin, { timeout: 45000 })
      await page.locator('#ii-open-hero').waitFor({ timeout: 30000 })
      await page.evaluate(async lang => {
        const { useBattleStore } = await import('/src/store/battleStore.ts')
        const { useSpellStore } = await import('/src/store/spellStore.ts')
        const { useSettingsStore } = await import('/src/store/settingsStore.ts')
        const { SPELL_MAP } = await import('/src/data/spells.ts')
        useSettingsStore.setState({ lang, theme: lang === 'pt' ? 'dark' : 'light' })
        useBattleStore.getState().startBattle({ level: 1, monsterType: 'wolf', monsterRarity: 'rare' })
        const spells = ['ignis_sagitta', 'glacies_sagitta', 'fulgur_sagitta', 'vitae_manus', 'glacies_scutum', 'arcanum_vortex']
        const words = spells.flatMap(id => [SPELL_MAP.get(id).word1Id, SPELL_MAP.get(id).word2Id])
        useSpellStore.setState({
          earnedWordIds: [...new Set(words)], craftedSpellIds: spells, spellSlots: spells,
          cooldowns: { ignis_sagitta: 2 },
          autoSlots: spells.map((_, i) => ({ enabled: i === 3, hpThreshold: 0.7 })),
        })
      }, lang)
      await checkSpells(page, mobile, lang)
      assert.deepEqual(errors, [])
      await context.close()
    }
  }
} finally {
  await browser?.close()
  await server.close()
}

async function checkSpells(page, mobile, lang) {
  const tap = locator => mobile ? locator.tap() : locator.click()
  const press = key => page.keyboard.press(key)
  const focused = locator => locator.evaluate(el => el === document.activeElement)
  const gear = page.locator('.sb-slots button[aria-expanded]')
  const panel = page.locator('.sb-auto')
  const buttons = panel.locator('button')
  const search = page.locator('.sb-filters input')
  const mini = page.locator('#mini-battle-player')
  await tap(page.locator('[data-tab=spells]:visible'))
  await tap(page.locator('.sb-tabs button').nth(1))
  assert.equal(await mini.locator('.mini-collapse').getAttribute('aria-expanded'), 'true')
  await tap(gear)
  await press('Escape')
  assert.equal(await panel.count(), 0)
  assert(await focused(gear))
  await press('Enter')
  await press('Tab')
  assert(await focused(buttons.first()))
  await press('Shift+Tab')
  assert(await focused(gear))
  await press('Escape')
  assert.equal(await panel.count(), 0)
  await press('Enter')
  for (let i = 0; i < 8; i++) await press('Tab')
  assert(await focused(search))
  assert.equal(await panel.count(), 0)
  assert(await hit(search), 'search obscured on Tab')

  for (const resized of [false, true]) {
    if (resized) {
      const before = (await mini.boundingBox()).width
      await mini.locator('.mini-resize').press('ArrowLeft')
      await page.waitForFunction(before => document.querySelector('#mini-battle-player').offsetWidth < before, before)
    }
    await tap(gear)
    const last = buttons.nth(5)
    await last.waitFor()
    if (mobile && !await hit(last)) await swipeToLast(page, panel, last)
    assert(await hit(last), 'sixth shortcut obscured')
    await tap(last)
    assert.equal(await last.getAttribute('aria-pressed'), String(!resized))
    await press('Escape')
    assert(await focused(gear))
    assert(await hit(gear), 'gear obscured after Escape')
  }

  const assign = page.locator('.sb-entry').filter({ hasText: 'Ignis Sagitta' }).locator('button')
  const second = page.locator('.sb-slots button').nth(1)
  const label = lang === 'en' ? 'Slot' : 'Atalho'
  await tap(assign)
  await tap(second)
  assert.equal(await assign.textContent(), label + 's 1, 2')
  assert.deepEqual(await page.locator('.sb-slots b').allTextContents(), ['2t', '2t'])
  await tap(second)
  assert.equal(await assign.textContent(), label + ' 1')
  for (let i = 1; i < 6; i++) {
    await tap(assign)
    await tap(page.locator('.sb-slots button').nth(i))
  }
  assert.equal(await assign.textContent(), label + 's 1, 2, 3, 4, 5, 6')
  assert(await assign.evaluate(el => el.closest('.sb-entry').scrollWidth <= el.closest('.sb-entry').clientWidth))
  await tap(gear)
  assert.equal(new Set(await buttons.evaluateAll(list => list.map(b => b.ariaLabel))).size, 6)
  await press('Escape')
}

function hit(locator) {
  return locator.evaluate(el => {
    const r = el.getBoundingClientRect()
    return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
  })
}

// Tap/click auto-scrolls. Check the reachable target after actual touch gestures first.
async function swipeToLast(page, panel, last) {
  const cdp = await page.context().newCDPSession(page)
  for (let i = 0; i < 6 && !await hit(last); i++) {
    const { x, start, end } = await panel.evaluate(el => {
      const r = el.getBoundingClientRect()
      const tab = el.closest('.ii-tab-content').getBoundingClientRect()
      return { x: r.x + 30, start: Math.min(r.bottom, tab.bottom, innerHeight) - 10, end: Math.max(tab.top, r.top, 0) + 8 }
    })
    for (let k = 0; k <= 10; k++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: k ? 'touchMove' : 'touchStart', touchPoints: [{ x, y: start + (end - start) * k / 10 }],
      })
      await page.waitForTimeout(24)
    }
    // Release at rest. Otherwise the next tap may just stop a kinetic scroll.
    await page.waitForTimeout(160)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.waitForTimeout(160)
  }
  await cdp.detach()
}
