import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const sizes = [
  [1366, 768, 'pt', 'dark'], [1024, 768, 'en', 'light'],
  [390, 844, 'pt', 'light'], [320, 640, 'en', 'dark'],
  [844, 390, 'pt', 'dark'], [568, 320, 'en', 'light'],
  [320, 568, 'pt', 'dark'],
]

async function exercise(page, origin, lang, theme, mobile) {
  const l = q => page.locator(q)
  const click = el => mobile ? el.tap() : el.click()
  const slot = i => l('.party-slot').nth(i)
  const face = i => slot(i).locator('.party-face')
  const bench = () => l('.party-bench').first()
  const undo = () => click(l('.party-undo'))
  const open = async () => {
    await l('.ii-arena').waitFor()
    await click(l('.ii-nav:visible [data-tab=party]'))
    await face(0).waitFor()
    const mini = l('.mini-collapse')
    await mini.waitFor()
    if (page.viewportSize().width < 720) {
      assert.equal(await mini.getAttribute('aria-expanded'), 'false')
      await click(face(1))
      await l('.party-status button').waitFor()
      await page.keyboard.press('Escape')
      await click(mini)
      await l('.mini-collapse[aria-expanded=true]').waitFor()
    }
    await page.evaluate(async () => {
      await document.fonts.ready
      window.party = (await import('/src/store/partyStore.ts')).usePartyStore
    })
  }
  const check = async expected => {
    const ids = await page.evaluate(() => {
      const { slots, knownNpcs } = party.getState()
      return slots.map(s => knownNpcs.findIndex(n => n.id === s.memberId))
    })
    assert.deepEqual(ids, expected)
  }
  const hit = el => el.evaluate(node => {
    const box = node.getBoundingClientRect()
    const x = box.left + box.width / 2
    const y = box.top + box.height / 2
    if (!node.contains(document.elementFromPoint(x, y))) throw Error('Covered: ' + node.outerHTML.slice(0, 160))
    return { x, y }
  })
  const showBench = async () => {
    await bench().evaluate(el => el.scrollIntoView({ block: 'end' }))
    await hit(bench())
    for (let i = 0; i < 3; i++) await hit(face(i))
  }
  const cd = await page.context().newCDPSession(page)
  const drag = async (from, to) => {
    const a = await hit(from)
    const b = await hit(to)
    if (!mobile) {
      await page.mouse.move(a.x, a.y)
      await page.mouse.down()
      await page.mouse.move(b.x, b.y, { steps: 10 })
      await page.mouse.up()
    } else {
      const touch = (type, point) => cd.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] })
      await touch('touchStart', a)
      for (let i = 1; i <= 10; i++) {
        await touch('touchMove', { x: a.x + (b.x - a.x) * i / 10, y: a.y + (b.y - a.y) * i / 10 })
      }
      // Settle over the target so Chromium doesn't classify the gesture as a fling.
      await page.waitForTimeout(160)
      await touch('touchEnd')
    }
    await l('.party-ghost').waitFor({ state: 'detached' })
  }

  await page.addInitScript(() => {
    if (localStorage['incremental-idle-local-play']) return
    localStorage['incremental-idle-local-play'] = '1'
    localStorage['incremental-idle-battle'] = JSON.stringify({ version: 2, state: { speed: 0 } })
  })
  await page.goto(origin, { timeout: 45000 })
  await l('.ii-arena').waitFor({ timeout: 45000 })
  await page.evaluate(async ({ lang, theme }) => {
    const { useSettingsStore } = await import('/src/store/settingsStore.ts')
    useSettingsStore.setState({ lang, theme })
  }, { lang, theme })
  await open()
  assert.equal(await l('.party-editor [aria-pressed=true]:not(.party-modes button)').count(), 0)
  assert.equal(await l('.ii-tab-content').evaluate(el => el.scrollWidth > el.clientWidth), false)
  await click(face(1))
  await l('.party-status button').waitFor()
  await check([-1, -1, -1])
  await hit(bench())
  await page.keyboard.press('Escape')
  await showBench()
  await click(bench())
  await l('.party-status button').waitFor()
  await click(l('.party-status output'))
  await l('.party-status button').waitFor({ state: 'detached' })
  await check([-1, -1, -1])
  await drag(bench().locator('.party-face-art'), face(0))
  await check([0, -1, -1])
  const initialBonus = await l('.party-bonus').innerText()
  assert.match(initialBonus, /\+/)
  await click(face(1))
  await l('.party-status button').waitFor()
  await check([0, -1, -1])
  await click(bench())
  await check([0, 1, -1])
  await showBench()
  await drag(face(1).locator('.party-face-art'), face(0))
  await check([1, 0, -1])
  assert.notEqual(await l('.party-bonus').innerText(), initialBonus)
  await undo()
  await check([0, 1, -1])
  assert.equal(await l('.party-bonus').innerText(), initialBonus)
  await showBench()
  await drag(bench().locator('[data-grab]').last(), l('.party-status'))
  await check([0, 1, -1])
  assert.equal(await l('.party-status button').count(), 0)
  await drag(bench().locator('[data-grab]').last(), face(0))
  await check([2, 1, -1])
  await bench().press('Enter')
  await face(2).press('Space')
  await check([2, 1, 0])
  await click(slot(0).locator('.party-modes button').last())
  assert.doesNotMatch(await l('.party-bonus').innerText(), /\+/)
  await click(slot(0).locator('.party-modes button').first())
  await click(slot(2).locator('.party-remove'))
  await check([2, 1, -1])
  await page.evaluate(async () => {
    const { generateNpc } = await import('/src/formulas/npcs.ts')
    party.getState().addRecruitOffer(generateNpc('npc_qa_guard', 8, 'guardian'))
    party.getState().addRecruitOffer(generateNpc('npc_qa_skip', 8))
  })
  await click(l('.party-offer').first().locator('button').last())
  await click(l('.party-offer .party-action'))
  await l('.party-offer').waitFor({ state: 'detached' })
  await undo()
  await check([2, 1, 0])
  await showBench()
  await click(l('.party-roster .party-info'))
  const profile = await l('dialog[open]').innerText()
  assert.match(profile, lang === 'en' ? /Fortis Scutum \(Strength \+ Shield\)/ : /Fortis Scutum \(Força \+ Escudo\)/)
  assert.match(profile, lang === 'en' ? /Vitae Scutum \(Life \+ Shield\)/ : /Vitae Scutum \(Vida \+ Escudo\)/)
  await page.keyboard.press('Escape')
  await click(bench())
  await click(face(0))
  await check([3, 1, 0])
  await click(slot(0).locator('.party-info'))
  await l('dialog[open]').waitFor()
  await click(l('dialog button'))

  // A real patrol advances between the edit and undo, on a new synthetic map.
  await click(slot(2).locator('.party-remove'))
  const progress = () => page.evaluate(() => {
    const { knownNpcs, partyRng, fightLog } = party.getState()
    return [knownNpcs[1], partyRng, fightLog]
  })
  await page.evaluate(async () => {
    const { useMapStore } = await import('/src/store/mapStore.ts')
    const { initialRandomState } = await import('/src/core/simulation.ts')
    const tile = (x, content, connection) => ({
      id: x + ',0', x, y: 0, level: 1, content, biome: 'forest', connections: [connection], explored: true,
    })
    useMapStore.setState({ scene: 'map', playerPos: { x: 4, y: 0 }, destination: null, grid: {
      '4,0': tile(4, { type: 'empty' }, 'E'),
      '5,0': tile(5, { type: 'monster', monsterType: 'wolf' }, 'W'),
    } })
    party.setState({ partyRng: initialRandomState(42) })
    party.getState().simulateExplorersAfterPlayerVictory()
  })
  const advanced = await progress()
  assert.equal(advanced[2].length, 1)
  await l('.party-log li').waitFor()
  await undo()
  assert.deepEqual(await progress(), advanced)
  assert.deepEqual(await page.evaluate(() => party.getState().knownNpcs[0].explorerPos), { x: 4, y: 0 })
  await check([3, 1, 0])
  await click(slot(1).locator('.party-modes button').first())
  await page.evaluate(async () => (await import('/src/store/save.ts')).flushLocalSave())
  await page.reload()
  await open()
  await check([3, 1, 0])
  assert.deepEqual(await page.evaluate(() => party.getState().slots.map(s => s.mode)), ['follow', 'follow', 'explore'])
  assert.equal(await l('.party-undo').isDisabled(), true)
  assert.equal(await l('.party-log li').count(), 1)
}

const server = await createServer({
  envFile: false, configLoader: 'runner', cacheDir: '.qa/fix-fixParty/cache',
  server: { host: '127.0.0.1', port: 0, hmr: false, ws: false, watch: null },
})
let browser
try {
  await new Promise(resolve => server.httpServer.listen(0, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port
  browser = await chromium.launch({ args: ['--disable-background-networking'] })
  for (const [width, height, lang, theme] of sizes) {
    const mobile = width < 1024
    const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width, height }, isMobile: mobile, hasTouch: mobile })
    try {
      await ctx.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
      await ctx.routeWebSocket('**/*', socket => socket.close())
      const page = await ctx.newPage()
      const errors = []
      page.on('pageerror', error => errors.push(error.message))
      page.setDefaultTimeout(20000)
      console.log('Party formation:', width, height, lang, theme)
      await exercise(page, origin, lang, theme, mobile)
      assert.deepEqual(errors, [])
    } finally {
      await ctx.close()
    }
  }
} finally {
  await browser?.close()
  await server.close()
}
