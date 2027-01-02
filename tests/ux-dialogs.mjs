// Isolated UI fixtures only. No project environment, credentials or external requests.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { matrix, checkDialog, cycle, focused } from './ux-helpers.mjs'

const server = await createServer({
  envFile: false, cacheDir: '.qa/ux-dialogs/cache',
  server: { host: '127.0.0.1', port: 0, hmr: false },
  plugins: [{
    name: 'ux-synthetic-account',
    enforce: 'pre',
    load(id) {
      if (id.replaceAll('\\', '/').endsWith('/src/lib/supabase.ts')) {
        return readFile(new URL('mock-cloud.mjs', import.meta.url), 'utf8')
      }
    },
  }],
})
let browser
try {
  await server.listen()
  const url = server.resolvedUrls.local[0]
  browser = await chromium.launch()
  // Both interfaces show these dialogs.
  for (const [ui, { mobile, lang, en, options }] of ['', '?ui=nova'].flatMap(ui => matrix.map(entry => [ui, entry]))) {
    for (const scenario of [account, offline, recovery]) {
      const page = await browser.newPage(options)
      await page.context().routeWebSocket('**/*', () => {})
      page.setDefaultTimeout(10000)
      const errors = []
      page.on('pageerror', error => errors.push(error.message))
      await page.context().route('**/*', route => route.request().url().startsWith(url) ? route.continue() : route.abort())
      await page.addInitScript(({ lang, mode }) => {
        const entry = state => JSON.stringify({ version: 2, state })
        const key = 'incremental-idle-'
        localStorage[key + 'settings'] = entry({ lang })
        localStorage[key + 'battle'] = entry({ speed: 0 })
        if (mode !== 'account') {
          localStorage[key + 'local-play'] = '1'
          if (mode === 'offline') {
            localStorage[key + 'spells'] = entry({ wordSand: 100 })
            localStorage[key + 'last-active-at'] = String(Date.now() - 60000)
          } else if (!localStorage[key + 'hero']) {
            localStorage[key + 'hero'] = JSON.stringify({ version: 1, state: { level: 2 } })
          }
          return
        }
        localStorage.actor = 'alice'
        localStorage.role = 'tester'
        localStorage[key + 'hero'] = entry({ level: 77 })
        const prefix = 'ii:save:alice:default:' + key
        localStorage[prefix + 'hero'] = entry({ level: 8 })
        localStorage[prefix + 'battle'] = localStorage[key + 'battle']
        localStorage[prefix + 'settings'] = localStorage[key + 'settings']
        localStorage[prefix + 'import-backup'] = JSON.stringify({
          schemaVersion: 2, entries: { [key + 'hero']: entry({ level: 3 }) },
        })
      }, { lang, mode: scenario.name })
      await page.goto(url + ui)
      try {
        await scenario(page, en)
        assert.deepEqual(errors, [])
        console.log('PASS', ui || 'current', mobile ? 'mobile' : 'desktop', lang, scenario.name)
      } catch (error) {
        console.error(scenario.name, lang, mobile, errors, (await page.locator('body').innerText()).slice(0, 250))
        throw error
      } finally {
        await page.close()
      }
    }
  }
} finally {
  await browser?.close()
  await server.close()
}

function buttonIn(root, name) {
  return root.getByRole('button', { name, exact: true })
}

async function account(page, en) {
  const settings = buttonIn(page, en ? 'Settings' : 'Configurações')
  await settings.waitFor()
  assert.equal(await page.locator('html').getAttribute('lang'), en ? 'en' : 'pt-BR')
  await page.waitForFunction(() => localStorage['mock:alice:default'])
  const slot = await page.evaluate(() => {
    const row = JSON.parse(localStorage['mock:alice:default'])
    return localStorage['mock:alice:sandbox-1'] = JSON.stringify({
      ...row, slot_key: 'sandbox-1', sandbox_generation: 'synthetic', metadata: {},
    })
  })
  await settings.press('Enter')
  const cancel = en ? 'Cancel' : 'Cancelar'
  for (const [id, name, confirm] of [
    ['legacy-import', en ? 'Import local progress' : 'Importar progresso local', en ? 'Import and replace' : 'Importar e substituir'],
    ['legacy-restore', en ? 'Restore backup' : 'Voltar ao backup', en ? 'Replace with backup' : 'Substituir pelo backup'],
    ['sandbox-discard', en ? 'Discard sandbox' : 'Descartar sandbox'],
    ['sandbox-recreate', en ? 'Recreate from main save' : 'Recriar do principal'],
  ]) {
    const trigger = buttonIn(page, name)
    await trigger.press('Enter')
    const dialog = await checkDialog(page, name)
    const action = buttonIn(dialog, confirm ?? name)
    if (confirm) {
      await focused(dialog.getByRole('heading'))
      await page.keyboard.press('Tab')
      if (id === 'legacy-import') {
        const owner = dialog.getByRole('checkbox', { name: en ? /belongs to me/ : /me pertence/ })
        await cycle(page, owner, buttonIn(dialog, cancel))
        assert.ok(await action.isDisabled())
        await page.keyboard.press('Space')
        await cycle(page, owner, action)
      } else {
        await cycle(page, buttonIn(dialog, cancel), action)
      }
    } else {
      const input = dialog.getByRole('textbox', { name: /sandbox-1/ })
      await page.getByTestId('sandbox-confirmation').and(page.locator(':focus')).waitFor()
      await cycle(page, input, buttonIn(dialog, cancel))
      assert.ok(await action.isDisabled())
      await page.keyboard.type('sandbox-1')
      await cycle(page, input, action)
    }
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'detached' })
    await focused(trigger)
  }
  await page.keyboard.press('Escape')
  await focused(settings)
  assert.equal(await page.evaluate(() => localStorage['mock:alice:sandbox-1']), slot)

  // Hold the two blocking UI states independently of network timing.
  await page.evaluate(async () => {
    const { useCloudSaveStore } = await import('/src/store/cloudSaveStore.ts')
    useCloudSaveStore.setState({ status: 'syncing', remoteChecked: false })
  })
  const waiting = await checkDialog(page, en ? 'Synchronizing...' : 'Sincronizando...')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Escape')
  await focused(waiting.getByRole('heading'))
  await page.evaluate(async () => {
    const { useCloudSaveStore } = await import('/src/store/cloudSaveStore.ts')
    useCloudSaveStore.setState({ status: 'signed-in', remoteChecked: true,
      pendingRemote: JSON.parse(localStorage['mock:alice:default']) })
  })
  const choice = await checkDialog(page, en ? 'Choose which progress to keep' : 'Escolha qual progresso manter')
  await mandatory(page, choice, en ? 'Keep local' : 'Manter local', en ? 'Restore cloud' : 'Restaurar nuvem')
}

async function mandatory(page, dialog, first, last) {
  await focused(dialog.locator('[tabindex="-1"]'))
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Tab')
  await cycle(page, buttonIn(dialog, first), buttonIn(dialog, last))
}

async function offline(page, en) {
  const name = en ? 'Offline progress' : 'Progresso offline'
  const dialog = await checkDialog(page, name)
  await buttonIn(dialog, en ? 'Use progress' : 'Usar progresso').waitFor()
  assert.equal(await dialog.getByRole('progressbar', { name }).getAttribute('aria-valuenow'), '100')
  await mandatory(page, dialog, en ? 'Discard' : 'Descartar', en ? 'Use progress' : 'Usar progresso')
  assert.equal(await page.evaluate(() => JSON.parse(localStorage['incremental-idle-spells']).state.wordSand), 100)
}

async function recovery(page, en) {
  await page.locator('#battle-panel').waitFor()
  await page.evaluate(() => { localStorage['incremental-idle-hero'] = '{' })
  await page.reload()
  const restore = buttonIn(page, en ? 'Restore backup' : 'Voltar ao backup')
  await restore.press('Enter')
  const group = page.getByRole('group', { name: en ? /Restoring/ : /Restaurar/ })
  await focused(buttonIn(group, en ? 'Cancel' : 'Cancelar'))
  await page.keyboard.press('Tab')
  await focused(buttonIn(group, en ? 'Confirm backup restore' : 'Confirmar restauração do backup'))
  await page.keyboard.press('Escape')
  await focused(restore)
  assert.equal(await restore.getAttribute('aria-expanded'), 'false')
}
