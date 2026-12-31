// Run after npm run build:pages. No network, project credentials or live accounts.
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { preview } from 'vite'
import { chromium } from 'playwright'
import { matrix, checkDialog, cycle, focused } from './ux-helpers.mjs'

const limits = { login: 600000, battle: 900000, chunk: 500000 }
const panels = { map: 'MapSection', party: 'PartyPanel', equips: 'InventoryPanel',
  consumables: 'InventoryPanel', spells: 'SpellbookPanel', quests: 'QuestPanel', achievements: 'AchievementPanel' }
const outDir = process.env.II_QA_BUILD === '1' ? '.qa/pages' : 'dist'
const files = new Map()
for (const name of await readdir(outDir + '/assets')) {
  if (!name.endsWith('.js')) continue
  const bytes = await readFile(outDir + '/assets/' + name)
  assert.ok(bytes.length <= limits.chunk, name + ' exceeds chunk budget')
  files.set(name, [bytes.length, gzipSync(bytes).length])
}

async function checkAuthLayout(page, ...controls) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    'AuthGate has horizontal overflow')
  for (const control of controls) {
    await control.scrollIntoViewIfNeeded()
    assert.ok(await control.evaluate(el => {
      const rect = el.getBoundingClientRect()
      return rect.width > 0 && rect.height > 0 && rect.left >= -1
        && rect.right <= document.documentElement.clientWidth + 1
        && (el.matches(':disabled') || el.contains(document.elementFromPoint(
          rect.left + rect.width / 2, rect.top + rect.height / 2)))
    }), 'AuthGate control clipped or covered: ' + control)
  }
}

async function checkAuthArtwork(auth, mobile) {
  const art = auth.locator('.ii-auth-art')
  const title = auth.locator('.ii-auth-title')
  const panel = auth.locator('.ii-auth-panel')
  const emblem = auth.locator('.ii-auth-emblem img')
  await art.waitFor()
  assert.ok(await art.evaluate(async el => {
    const backgrounds = getComputedStyle(el).backgroundImage.matchAll(/url\(["']?([^"')]+)["']?\)/g)
    for (const [, src] of backgrounds) {
      const url = new URL(src, document.baseURI)
      if (url.origin !== location.origin || !/\/citadel[^/]*\.webp$/i.test(url.pathname)) continue
      const image = new Image()
      image.src = url.href
      await image.decode()
      return image.naturalWidth > 0 && image.naturalHeight > 0
    }
    return false
  }), 'AuthGate citadel background must load from the local build')
  await emblem.waitFor()
  assert.ok(await emblem.evaluate(async img => {
    await img.decode()
    return img.naturalWidth > 0 && img.naturalHeight > 0
  }), 'AuthGate emblem must load')

  assert.equal((await title.textContent()).replace(/\s+/g, ' ').trim(), 'Incremental Idle')
  const titleBox = await title.boundingBox()
  const panelBox = await panel.boundingBox()
  assert.ok(titleBox && panelBox, 'AuthGate title and panel must be visible')
  assert.ok(mobile
    ? panelBox.y >= titleBox.y + titleBox.height - 1
    : panelBox.x >= titleBox.x + titleBox.width - 1,
  mobile ? 'AuthGate panel must be below the title' : 'AuthGate panel must be to the right of the title')
}

async function checkAuthGate(page, en, mobile) {
  const auth = page.locator('.ii-auth')
  const button = name => auth.getByRole('button', { name, exact: true })
  const action = name => button(name).or(auth.getByRole('link', { name, exact: true }))
  const heading = name => auth.getByRole('heading', { name, level: 1, exact: true })
  const field = name => auth.getByLabel(name, { exact: true })
  const signIn = en ? 'Sign in' : 'Entrar'
  const welcome = heading(en ? 'Welcome back' : 'Boas-vindas')
  const signUp = en ? 'Create account' : 'Criar conta'
  const email = field('E-mail')
  const password = field(en ? 'Password' : 'Senha')
  const confirm = field(en ? 'Confirm password' : 'Confirmar senha')
  const show = button(en ? 'Show password' : 'Mostrar senha')
  const local = button(en ? 'Play local' : 'Jogar local')
  const register = button(signUp)
  const forgot = action(en ? 'Forgot password?' : 'Esqueci a senha')
  const anyForgot = en ? action(/^Forgot password\??$/) : forgot
  const back = button(en ? 'Back to sign in' : 'Voltar para o login')
  const fixtureEmail = 'auth-gate@example.invalid'
  const fixturePassword = 'synthetic-only'
  const activate = async (control, key = 'Enter') => {
    assert.ok(await control.evaluate(el => !el.matches('button') || el.type === 'button'))
    await control.press(key)
  }
  const checkLogin = async () => {
    await welcome.waitFor()
    await forgot.waitFor()
    assert.equal(await button(signIn).getAttribute('type'), 'submit')
    assert.equal(await email.getAttribute('type'), 'email')
    assert.equal(await password.getAttribute('type'), 'password')
    assert.equal(await password.getAttribute('autocomplete'), 'current-password')
    assert.equal(await password.inputValue(), '')
    assert.equal(await confirm.count(), 0)
    await show.waitFor()
  }

  // A signed-out cloud session cannot read the guest save's locale.
  if (en) {
    const settings = auth.getByRole('button', { name: /^(Configurações|Settings)$/ })
    await settings.click()
    await button('EN').click()
    await settings.click()
  }
  await checkLogin()
  assert.equal(await page.locator('html').getAttribute('lang'), en ? 'en' : 'pt-BR')
  await page.evaluate(() => document.fonts.ready)
  await checkAuthArtwork(auth, mobile)
  await checkAuthLayout(page, welcome, local, email, password, show, button(signIn), register, forgot)

  await email.fill(fixtureEmail)
  await password.fill(fixturePassword)
  await password.focus()
  await page.keyboard.press('Tab')
  await focused(show)
  await activate(show, 'Space')
  assert.equal(await password.getAttribute('type'), 'text')
  assert.equal(await password.inputValue(), fixturePassword)
  await page.keyboard.press('Space')
  assert.equal(await password.getAttribute('type'), 'password')
  assert.equal(await password.inputValue(), fixturePassword)
  await focused(show)

  await activate(register)
  await heading(signUp).waitFor()
  assert.equal(await anyForgot.count(), 0, 'Recovery action must not appear in registration')
  assert.equal(await email.inputValue(), fixtureEmail)
  assert.equal(await password.inputValue(), '')
  for (const input of [password, confirm]) {
    assert.equal(await input.getAttribute('type'), 'password')
    assert.equal(await input.getAttribute('autocomplete'), 'new-password')
    await input.fill(fixturePassword)
  }
  await checkAuthLayout(page, heading(signUp), email, password, confirm, button(signUp), button(signIn))
  await activate(button(signIn))
  await checkLogin()

  await password.fill(fixturePassword)
  await activate(forgot)
  const recovery = heading(en ? 'Recover password' : 'Recuperar senha')
  await recovery.waitFor()
  assert.equal(await anyForgot.count(), 0, 'Recovery action must only appear at login')
  assert.equal(await email.inputValue(), fixtureEmail)
  assert.equal(await auth.locator('input:not([type="email"])').count(), 0)
  await checkAuthLayout(page, recovery, email, button(en ? 'Send code' : 'Enviar código'), back)
  await activate(back)
  await checkLogin()
  assert.equal(await email.inputValue(), fixtureEmail)
  await email.clear()
}

async function checkNavigation(page, en, viewport) {
  const nav = page.locator('.ii-nav:visible')
  assert.equal(await nav.locator('button').count(), 8)
  // Exercise the future slot without publishing an inactive destination.
  for (const [width, height] of [[320,640], [390,844], [568,320], [667,375], [720,320], [720,380], [844,390], [768,1024],
    [1024,844], [1150,844], [1366,844]]) {
    await page.setViewportSize({ width, height })
    const compact = height <= 550
    assert.equal(await nav.evaluate(el => el.classList.contains('ii-top')), compact || width >= 1024)
    assert.ok(await nav.evaluate(bar => {
      const r = bar.getBoundingClientRect()
      for (let x = Math.ceil(r.left) + 1; x < r.right - 1; ++x) {
        for (const y of [r.top + 4, r.top + r.height / 2, r.bottom - 4]) {
          if (!document.elementFromPoint(x, y)?.closest('button[data-tab]')) return false
        }
      }
      return true
    }), 'dead or covered navigation area at ' + width)
    const slots = page.locator('.ii-slots :is(.ii-items, .ii-spells) button')
    assert.equal(await slots.count(), 10)
    assert.ok(await slots.evaluateAll(nodes => nodes.every(el => {
      const r = el.getBoundingClientRect()
      return r.top >= 0 && r.bottom <= innerHeight && r.width > 0 &&
        el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
    })), 'battle shortcuts hidden at ' + width)
    if (compact) {
      const toggle = page.locator('.ii-history-toggle')
      if (width >= 720) {
        const last = await page.locator('.ih-quick .ih-attr').last().boundingBox()
        assert.ok(last && last.y + last.height <= height, 'attributes clipped at ' + width)
        const r = await toggle.boundingBox()
        assert.ok(r.x + r.width <= (await page.locator('#hero-panel').boundingBox()).x)
      }
      await toggle.click()
      await page.locator('#battle-history:popover-open').waitFor()
      await page.keyboard.press('Escape')
      await page.locator('#battle-history').waitFor({ state: 'hidden' })
    }
    const problems = await nav.evaluate((bar, label) => {
      const issues = [...bar.children].filter(button => button.scrollWidth > button.clientWidth + 1)
        .map(button => button.textContent)
      if (document.documentElement.scrollWidth > innerWidth) issues.push('page')
      if (bar.querySelector('[data-tab="achievements"]').title !== label) issues.push('achievements')
      return issues
    }, en ? 'Achievements' : 'Conquistas')
    assert.deepEqual(problems, [], 'navigation at ' + width)
  }
  await page.setViewportSize(viewport)
}

const server = await preview({ mode: 'github-pages', envFile: false, build: { outDir },
  preview: { host: '127.0.0.1', port: 0 } })
const url = server.resolvedUrls.local[0]
let browser
try {
  browser = await chromium.launch()
  for (const { mobile, en, lang, options } of matrix) {
    const page = await browser.newPage(options)
    await page.context().routeWebSocket('**/*', socket => socket.close())
    page.setDefaultTimeout(8000)
    await page.addInitScript(lang => {
      localStorage['incremental-idle-settings'] ??= JSON.stringify({ version: 2, state: { lang } })
    }, lang)
    if (mobile) await page.setViewportSize({ width: 320, height: 640 })
    const js = new Set()
    const errors = []
    const authWrites = []
    let checkingAuth = true
    const loaded = prefix => [...js].some(name => name.startsWith(prefix + '-'))
    const budget = (phase) => {
      let raw = 0, gzip = 0
      for (const name of js) {
        const [size, compressed] = files.get(name)
        raw += size
        gzip += compressed
      }
      console.log({ mobile, lang, phase, raw, gzip })
      assert.ok(raw > 0 && raw <= limits[phase])
      for (const panel of Object.values(panels)) assert.ok(!loaded(panel), 'eager ' + panel)
    }
    page.on('pageerror', e => errors.push(e.message))
    let failQuest = false, failMini = false
    await page.route('**/*', route => {
      const request = route.request()
      if (checkingAuth && !['GET', 'HEAD'].includes(request.method())) {
        authWrites.push(request.method())
        return route.abort()
      }
      const href = request.url()
      if (!href.startsWith(url)) return route.abort()
      const name = new URL(href).pathname.split('/').pop()
      if (failQuest && name.startsWith('QuestPanel-')) return route.abort()
      if (failMini && name.startsWith('MiniBattlePlayer-') && name.endsWith('.js')) return route.abort()
      if (name.endsWith('.js')) js.add(name)
      return route.continue()
    })
    await page.goto(url)
    const button = name => page.getByRole('button', { name, exact: true })
    await checkAuthGate(page, en, mobile)
    assert.deepEqual(authWrites, [], 'AuthGate interactions must not send data')
    checkingAuth = false
    if (mobile) await page.setViewportSize(options.viewport)
    budget('login')
    assert.ok(!loaded('App') && !loaded('heroStore'))
    js.clear()
    await page.evaluate(() => {
      localStorage['incremental-idle-battle'] = JSON.stringify({ version: 2, state: { speed: 0 } })
    })
    await page.getByRole('button', { name: /Jogar local|Play local/i }).click()
    await page.locator('#battle-panel').waitFor()
    budget('battle')
    assert.equal(await page.locator('html').getAttribute('lang'), en ? 'en' : 'pt-BR')
    const frames = page.locator('.arena-forest-frame')
    assert.equal(await frames.count(), mobile ? 1 : 9)
    await page.locator('.arena-forest-frame[data-ready=true]').last().waitFor({ state: 'attached' })
    assert.equal(await frames.first().evaluate(el => getComputedStyle(el).opacity), '1')
    if (!mobile) {
      await page.waitForFunction(() => document.querySelectorAll('.arena-forest-frame[data-ready=true]').length === 9)
      assert.ok(await frames.evaluateAll(nodes => nodes.slice(1).every(node =>
        node.getAnimations().some(animation => animation.playState === 'running'))))
    }
    if (mobile) assert.deepEqual(await frames.first().evaluate(el =>
      [getComputedStyle(el).animationName, getComputedStyle(el).opacity]), ['none', '1'])

    await page.evaluate(() => document.fonts.ready)
    const tracks = page.locator('.ii-hud-track, #battle-panel .ii-combat-track')
    assert.equal(await tracks.count(), 6)
    assert.ok(await tracks.evaluateAll(nodes => nodes.every(el => el.clientWidth >= 65 && el.clientHeight >= 6)))
    if (mobile) {
      const arena = await page.locator('.ii-arena').boundingBox()
      const sheet = await page.locator('#ii-open-hero').boundingBox()
      assert.ok(sheet.y >= arena.y + arena.height && sheet.y + sheet.height <= (await page.locator('#bottom-nav').boundingBox()).y)
    } else {
      await checkNavigation(page, en, options.viewport)
    }
    await page.locator('.ii-level').click()
    await page.locator('#ii-hero-sheet:modal').waitFor()
    await page.keyboard.press('Escape')
    await page.locator('#ii-hero-sheet').waitFor({ state: 'hidden' })

    const autoCast = button(en ? 'Configure auto-cast' : 'Configurar auto-uso')
    await autoCast.press('Space')
    assert.equal(await autoCast.getAttribute('aria-expanded'), 'true')
    await page.keyboard.press('Escape')
    await focused(autoCast)
    assert.equal(await autoCast.getAttribute('aria-expanded'), 'false')
    await button(en ? 'Quickslot 1 (empty)' : 'Atalho 1 (vazio)').waitFor()
    await button(en ? 'Spell slot 1 (empty)' : 'Slot de magia 1 (vazio)').waitFor()

    const settings = button(en ? 'Settings' : 'Configurações')
    await settings.press('Enter')
    await button(en ? 'Reset Progress' : 'Resetar Progresso').press('Enter')
    const modal = await checkDialog(page, en ? 'Reset All Progress' : 'Resetar Todo o Progresso')
    await focused(modal.getByRole('heading'))
    await page.keyboard.press('Tab')
    const input = modal.getByRole('textbox', { name: /RESTART/ })
    await cycle(page, input, button(en ? 'Cancel' : 'Cancelar'))
    assert.equal(await input.evaluate(el => getComputedStyle(el).outlineStyle), 'solid')
    await page.keyboard.type('RESTART')
    await cycle(page, input, button(en ? 'Reset Everything' : 'Resetar Tudo'))
    await page.keyboard.press('Escape')
    await modal.waitFor({ state: 'detached' })
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-expanded') === 'false')
    await focused(settings)

    const tab = id => page.locator('[data-tab="' + id + '"]:visible')
    const open = async id => {
      await tab(id).press('Enter')
      await page.waitForSelector('[data-tab="' + id + '"][aria-current="page"]:visible')
    }
    assert.ok(!loaded('MiniBattlePlayer'), 'closed mini player loaded on battle entry')
    const visited = new Set()
    for (const [id, panel] of Object.entries(panels)) {
      await open(id)
      await page.locator('#mini-battle-player').waitFor()
      assert.ok(loaded('MiniBattlePlayer'), 'mini player should load on demand')
      assert.equal(await page.locator('#battle-panel').count(), 0)
      await page.locator('.ii-tab-content > :not([role="status"]):not([role="alert"])').first().waitFor({ state: 'attached' })
      if (mobile) {
        await page.waitForFunction(() =>
          document.querySelector('.ii-tab-content').getBoundingClientRect().bottom <=
          document.querySelector('#mini-battle-player').getBoundingClientRect().top + 1)
      }
      visited.add(panel)
      for (const part of Object.values(panels)) assert.equal(loaded(part), visited.has(part), part)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, id)
      if (id === 'achievements') {
        const panel = page.locator('.ac-panel')
        const shop = panel.getByRole('button', { name: en ? 'Shop' : 'Loja' })
        if (mobile) await shop.tap()
        else await shop.press('Space')
        await panel.locator('[data-item="ember"]').waitFor()
        assert.equal(await panel.locator('.ac-preview').count(), 5)
        assert.ok(await panel.locator('[data-item="ember"] button').isDisabled())
        if (mobile) assert.equal(await page.locator('[aria-controls="ii-mini-content"]').getAttribute('aria-expanded'), 'false')
      }
      if (id === 'map') {
        await page.locator('.ii-map-cell .ii-tile-terrain').first().waitFor()
        assert.ok(await page.locator('.ii-map-cell .ii-tile-terrain').first().evaluate(async tile => {
          const layers = [...getComputedStyle(tile).backgroundImage.matchAll(/url\(["']?([^"')]+)["']?\)/g)]
          for (const [, src] of layers) {
            const image = new Image()
            image.src = src
            await image.decode()
          }
          return layers.length === 2
        }), 'map terrain and paths must both load')
        const marker = page.locator('.ii-map-hero img')
        await marker.waitFor()
        await marker.evaluate(img => img.decode())
        if (mobile) {
          for (const viewport of [{ width: 844, height: 390 }, { width: 320, height: 640 }, options.viewport]) {
            await page.setViewportSize(viewport)
            await page.waitForFunction(() => {
              const hero = document.querySelector('.ii-map-hero').getBoundingClientRect()
              const mini = document.querySelector('#mini-battle-player').getBoundingClientRect()
              const nav = document.querySelector('#bottom-nav')
              return hero.bottom < (nav.offsetHeight ? nav.getBoundingClientRect().top : innerHeight)
                && (hero.right < mini.left || hero.bottom < mini.top)
            })
            assert.ok(await page.locator('.ii-map-tools :is(button, input)').evaluateAll(controls =>
              controls.every(el => {
                const r = el.getBoundingClientRect()
                return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
              })), 'map controls covered at ' + viewport.width)
          }
        }
        const zoomOut = page.getByTitle(en ? 'Zoom out' : 'Afastar', { exact: true })
        for (let i = 0; i < 10; i++) await zoomOut.press('Enter')
        await page.locator('.ii-map-diamond').waitFor()
        await page.getByTitle(en ? 'Zoom in' : 'Aproximar', { exact: true }).press('Enter')
        await marker.waitFor()
        const slider = page.getByRole('slider', { name: en ? /Auto-explore/ : /exploração automática/ })
        assert.equal(await slider.inputValue(), '0')
        await slider.press('ArrowRight')
        assert.equal(await slider.getAttribute('aria-valuetext'), en ? '+1 · Lv. 2' : '+1 · Nv. 2')
        await slider.press('End')
        assert.equal(await slider.getAttribute('aria-valuetext'), en ? 'No limit' : 'Sem limite')
        assert.ok(await slider.evaluate(el => el.offsetWidth >= 80 && el.parentElement.scrollWidth <= el.parentElement.clientWidth))
        await slider.press('Home')
        const mini = page.getByRole('region', { name: en ? 'Mini battle' : 'Mini batalha' })
        const spells = mini.getByRole('button', { name: en ? 'Spells' : 'Magias', exact: true })
        await spells.press('Space')
        const resize = mini.getByRole('button', { name: en ? 'Resize mini battle' : 'Redimensionar mini batalha' })
        const handle = await resize.boundingBox()
        const lastSlot = await mini.getByRole('button', { name: en ? /^Spell slot/ : /^Slot de magia/ }).last().boundingBox()
        assert.ok(lastSlot.y + lastSlot.height <= handle.y)
        if (mobile) await page.waitForFunction(() => document.querySelector('#mini-battle-player').getBoundingClientRect().bottom
          <= document.querySelector('#bottom-nav').getBoundingClientRect().top)
        await resize.press('Escape')
        await focused(spells)
        assert.equal(await spells.getAttribute('aria-expanded'), 'false')
        await mini.getByRole('button', { name: en ? 'Close mini player' : 'Fechar mini player' }).press('Enter')
        await mini.waitFor({ state: 'detached' })
        await focused(page.locator('#mini-toggle'))
      }
      if (id === 'equips') {
        await page.getByRole('button', { name: en ? /Auto-sell/ : /Auto-venda/ }).first().press('Enter')
        const overflow = page.getByRole('checkbox', { name: en ? /Sell when/ : /Vender com/ })
        assert.ok(await overflow.isDisabled())
        await button(en ? 'Toggle auto-sell' : 'Ativar/desativar auto-venda').press('Space')
        await overflow.press('Space')
        assert.ok(await overflow.isChecked())
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      }
    }
    await open('battle')
    await page.locator('#battle-panel').waitFor()
    await page.locator('#mini-battle-player').waitFor({ state: 'detached' })
    failQuest = true
    await page.reload()
    await page.locator('#battle-panel').waitFor()
    await open('quests')
    await button(en ? 'Reload' : 'Recarregar').waitFor()
    await open('battle')
    await page.locator('#battle-panel').waitFor()

    // The optional dock must fail independently of the map and bottom navigation.
    failQuest = false
    failMini = true
    await page.reload()
    await page.locator('#battle-panel').waitFor()
    await open('map')
    await page.locator('.ii-map-viewport').waitFor()
    const retry = page.locator('#ii-mini-dock [role=alert]').getByRole('button', { name: en ? 'Reload' : 'Recarregar' })
    await retry.waitFor()
    failMini = false
    await Promise.all([page.waitForEvent('load'), mobile ? retry.tap() : retry.click()])
    await page.locator('#battle-panel').waitFor()
    await open('map')
    await page.locator('#mini-battle-player').waitFor()
    assert.deepEqual(errors, [])
    await page.close()
  }
  console.log('PASS: AuthGate (including 320px mobile), JS budgets, lazy tabs, failed import recovery, keyboard, motion and desktop/mobile PT/EN')
} finally {
  await browser?.close()
  await server.close()
}
