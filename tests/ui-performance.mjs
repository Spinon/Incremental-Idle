// Run after npm run build:pages. No network, project credentials or live accounts.
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { preview } from 'vite'
import { chromium } from 'playwright'
import { matrix, checkDialog, cycle, focused } from './ux-helpers.mjs'

const limits = { login: 600000, battle: 900000, chunk: 500000 }
const panels = { map: 'MapSection', party: 'PartyPanel', equips: 'InventoryPanel',
  consumables: 'InventoryPanel', spells: 'SpellbookPanel', quests: 'QuestPanel' }
const outDir = process.env.II_QA_BUILD === '1' ? '.qa/pages' : 'dist'
const files = new Map()
for (const name of await readdir(outDir + '/assets')) {
  if (!name.endsWith('.js')) continue
  const bytes = await readFile(outDir + '/assets/' + name)
  assert.ok(bytes.length <= limits.chunk, name + ' exceeds chunk budget')
  files.set(name, [bytes.length, gzipSync(bytes).length])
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
    const js = new Set()
    const errors = []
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
    let failQuest = false
    await page.route('**/*', route => {
      const href = route.request().url()
      if (!href.startsWith(url)) return route.abort()
      const name = new URL(href).pathname.split('/').pop()
      if (failQuest && name.startsWith('QuestPanel-')) return route.abort()
      if (name.endsWith('.js')) js.add(name)
      return route.continue()
    })
    await page.goto(url)
    const button = name => page.getByRole('button', { name, exact: true })
    await page.locator('input[type=email]').waitFor()
    budget('login')
    assert.ok(!loaded('App') && !loaded('heroStore'))
    js.clear()
    await page.evaluate(lang => {
      localStorage['incremental-idle-settings'] = JSON.stringify({ version: 2, state: { lang } })
      localStorage['incremental-idle-battle'] = JSON.stringify({ version: 2, state: { speed: 0 } })
    }, lang)
    await page.getByRole('button', { name: /Jogar local|Play local/i }).click()
    await page.locator('#battle-panel').waitFor()
    budget('battle')
    assert.equal(await page.locator('html').getAttribute('lang'), en ? 'en' : 'pt-BR')
    const frames = page.locator('.arena-forest-frame')
    assert.equal(await frames.count(), mobile ? 1 : 9)
    if (mobile) assert.deepEqual(await frames.first().evaluate(el =>
      [getComputedStyle(el).animationName, getComputedStyle(el).opacity]), ['none', '1'])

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
    const visited = new Set()
    for (const [id, panel] of Object.entries(panels)) {
      await open(id)
      await page.locator('#mini-battle-player').waitFor()
      assert.equal(await page.locator('#battle-panel').count(), 0)
      await page.locator('main > :not([role="status"]):not([role="alert"])').first().waitFor({ state: 'attached' })
      visited.add(panel)
      for (const part of Object.values(panels)) assert.equal(loaded(part), visited.has(part), part)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, id)
      if (id === 'map') {
        await page.getByRole('button', { name: en ? /Safe/ : /Seguro/ }).waitFor()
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
    assert.deepEqual(errors, [])
    await page.close()
  }
  console.log('PASS: JS budgets, lazy tabs, failed import recovery, keyboard, motion and desktop/mobile PT/EN')
} finally {
  await browser?.close()
  await server.close()
}
