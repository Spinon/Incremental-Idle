import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { createTestMailbox } from './mailpit.mjs'

const api = 'http://127.0.0.1:55421'
const root = fileURLToPath(new URL('../../', import.meta.url))
const email = `save03-${randomUUID()}@example.invalid`
const password = `Ii4!${randomUUID()}`
const failures = []
let stage = 'configuracao local'
let service, userId, secondId, server, browser

// Never pass SDK diagnostics, Playwright call logs or assertion payloads to CI.
console.log = console.warn = console.error = () => {}

function check(condition) {
  if (!condition) throw new Error()
}

function ok({ data, error }) {
  check(!error)
  return data
}

function localService() {
  const key = process.env.II_LOCAL_SERVICE_KEY
  delete process.env.II_LOCAL_SERVICE_KEY
  const anon = process.env.II_LOCAL_ANON_KEY
  check(key?.trim() && anon?.trim() && key !== anon)
  return createClient(api, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch(input, options) {
        check(new URL(input instanceof Request ? input.url : input).origin === api)
        return fetch(input, { ...options, redirect: 'error', signal: AbortSignal.timeout(10000) })
      },
    },
  })
}

async function startApp() {
  server = await createServer({
    root,
    configFile: fileURLToPath(new URL('../../vite.config.ts', import.meta.url)),
    envFile: false,
    cacheDir: 'node_modules/.vite-adm04',
    optimizeDeps: { include: ['@supabase/supabase-js', 'immer', 'zustand', 'zustand/middleware', 'zustand/middleware/immer', 'clsx', 'tailwind-merge'] },
    logLevel: 'silent',
    plugins: [{
      name: 'session-observer',
      enforce: 'pre',
      transform(source, id) {
        const path = id.replaceAll('\\', '/')
        if (path.endsWith('/src/store/cloudSaveStore.ts')) return source + '\nwindow.cloudState = useCloudSaveStore.getState'
        if (path.endsWith('/src/store/heroStore.ts')) return source + '\nif (typeof window !== "undefined") window.heroState = useHeroStore.getState'
      },
    }],
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(api),
      'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify(process.env.II_LOCAL_ANON_KEY),
    },
    server: {
      host: '127.0.0.1', port: 0, hmr: false,
      headers: {
        'Content-Security-Policy': `default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:; connect-src 'self' ${api}; form-action 'self'`,
      },
    },
  })
  await server.listen()
  const address = server.httpServer.address()
  check(address?.address === '127.0.0.1')
  return `http://127.0.0.1:${address.port}`
}

async function openClient(origin) {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  await context.route('**/*', route => {
    const target = new URL(route.request().url()).origin
    return target === origin || target === api ? route.continue() : route.abort()
  })
  // Exercise the focus check even when Realtime is unavailable.
  await context.routeWebSocket('**/*', socket => socket.close())
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  await page.goto(origin, { waitUntil: 'domcontentloaded' })
  await page.locator('input[type=email]').waitFor()
  return page
}

async function login(page, gold, credentials = { email, password, id: userId }) {
  const label = stage
  stage = label + ': submit'
  await page.locator('input[type=email]').fill(credentials.email)
  await page.locator('input[type=password]').fill(credentials.password)
  await Promise.all([
    page.waitForEvent('load'),
    page.locator('form button[type=submit]').click(),
  ])
  // Login reloads the document; restoring B's remote snapshot can reload it again.
  stage = label + ': hydration'
  await page.locator('main > div').first().waitFor({ state: 'attached' })
  await page.waitForFunction(({ id, gold }) => {
    const state = window.cloudState?.()
    if (state?.user?.id !== id || !state.remoteChecked || !state.remoteUpdatedAt ||
        state.pendingRemote || state.status !== 'signed-in') return false
    return window.heroState?.().gold === gold && document.querySelector('main > div') !== null
  }, { id: credentials.id, gold })
  stage = label + ': ready'
  await page.getByRole('heading', { name: /^(Sincronizando|Synchronizing)\.\.\.$/ }).waitFor({ state: 'detached' })
  stage = label + ': session'
  const owner = await page.evaluate(async () => {
    const { useBattleStore } = await import('/src/store/battleStore.ts')
    useBattleStore.getState().setSpeed(0)
    const { getClientSessionId } = await import('/src/lib/cloudSessionLease.ts')
    return getClientSessionId()
  })
  check(owner)
  stage = label + ': verification'
  return owner
}

async function addGoldAndPush(page, amount) {
  const result = await page.evaluate(async amount => {
    const { useHeroStore } = await import('/src/store/heroStore.ts')
    const { useCloudSaveStore } = await import('/src/store/cloudSaveStore.ts')
    const { saveContext } = await import('/src/infrastructure/saveSession.ts')
    const phases = []
    const stop = useCloudSaveStore.subscribe(s => phases.push([s.status, s.remoteChecked, !!s.pendingRemote]))
    useHeroStore.getState().earnGold(amount)
    const saved = await useCloudSaveStore.getState().pushLocalSave(true)
    stop()
    const { status, error, pendingRemote, remoteChecked, user } = useCloudSaveStore.getState()
    return { saved, status, conflict: !!pendingRemote, clockError: error?.includes('clock'), phases,
      remoteChecked, correctUser: user?.id === saveContext.userId,
      ready: !!document.querySelector('main'), time: Math.round(performance.now()) }
  }, amount)
  if (!result.saved && amount !== 5000) stage += ' (' + JSON.stringify(result) + ')'
  return result.saved
}

async function checkRow(owner, gold, id = userId) {
  const row = ok(await service.from('cloud_saves').select('metadata,save_data')
    .eq('user_id', id).eq('slot_key', 'default').single())
  if (row.metadata.activeClientSessionId !== owner) {
    stage += row.metadata.activeClientSessionId ? ': wrong owner' : ': missing owner'
    throw new Error()
  }
  stage += ': gold'
  check(JSON.parse(row.save_data.entries['incremental-idle-hero']).state.gold === gold)
}

async function cleanup(label, action) {
  try {
    await action()
  } catch {
    failures.push(label)
  }
}

async function checkAccounts(page, origin) {
  const other = { email: `adm04-b-${randomUUID()}@example.invalid`, password: `Ii4!${randomUUID()}` }
  const newPassword = `Ii4!${randomUUID()}`
  const button = name => page.getByRole('button', { name, exact: true })
  const signedOut = page => page.locator('input[autocomplete=current-password]').waitFor()
  const signOut = async () => {
    if (!await button('Sair').isVisible()) await button('Configurações').click()
    await Promise.all([page.waitForEvent('load'), button('Sair').click()])
    await signedOut(page)
  }
  const readRows = async () => ok(await service.from('cloud_saves')
    .select('user_id,slot_key,save_data,metadata,updated_at')
    .in('user_id', [userId, secondId]).order('user_id'))
  const localState = () => page.evaluate(() => JSON.stringify(Object.entries(localStorage)
    .filter(([key]) => key.startsWith('ii:save:') || key.startsWith('incremental-idle-')).sort()))

  stage = 'ADM-04: sair de A e criar B'
  await signOut()
  const { user } = ok(await service.auth.admin.createUser({ ...other, email_confirm: true }))
  secondId = user.id
  check(secondId && secondId !== userId)
  stage = 'ADM-04: primeiro login de B'
  const owner = await login(page, 0, { ...other, id: secondId })
  check(await addGoldAndPush(page, 812))
  await checkRow(owner, 812, secondId)
  await button('Configurações').click()
  await button('Sair').waitFor()
  check(await page.getByTestId('legacy-restore').count() === 0)
  stage = 'ADM-04: sair de B'
  await signOut()
  const rows = await readRows()
  check(rows.length === 2 && rows.every(row => row.slot_key === 'default' && !row.metadata.activeClientSessionId))
  const before = await localState()
  const mailbox = createTestMailbox(email)
  const verify = async (testInvalid) => {
    stage = 'ADM-04: solicitar codigo para A'
    await button('Esqueci a senha').click()
    await page.locator('input[type=email]').fill(email)
    await button('Enviar código').click()
    const code = page.locator('input[inputmode=numeric]')
    await code.waitFor()
    const token = await mailbox.readCode()
    if (testInvalid) {
      stage = 'ADM-04: codigo invalido'
      await code.fill((token[0] === '0' ? '1' : '0') + token.slice(1))
      await button('Confirmar código').click()
      await page.waitForFunction(() => window.cloudState().status === 'error' && !window.cloudState().user)
    }
    stage = 'ADM-04: codigo valido'
    await code.fill(token)
    await button('Confirmar código').click()
    await button('Atualizar senha').waitFor()
    check(await page.evaluate(() => !window.cloudState().user && !window.cloudState().session))
  }
  const context = page.context()
  let gameRequests = 0
  const count = request => {
    if (request.url().startsWith(api + '/rest/v1/')) gameRequests++
  }
  context.on('request', count)
  try {
    await verify(true)
    stage = 'ADM-04: isolamento da sessao OTP em outra aba'
    const tab = await context.newPage()
    try {
      await tab.goto(origin)
      await tab.waitForFunction(() => window.cloudState && !['idle', 'loading'].includes(window.cloudState().status))
      check(await tab.evaluate(() => !window.cloudState().user && !window.cloudState().session))
      await signedOut(tab)
    } finally {
      await tab.close()
    }
    stage = 'ADM-04: interromper recuperacao e voltar ao login'
    await mailbox.cleanup()
    await page.reload()
    await signedOut(page)
    await page.waitForFunction(() => window.cloudState().status === 'signed-out')
    check(gameRequests === 0 && await localState() === before)
    // Respect the one-second local GoTrue interval between OTP requests.
    await page.waitForTimeout(1100)
    await verify(false)
    stage = 'ADM-04: nova senha sem tocar nos saves'
    await page.getByLabel('Nova senha', { exact: true }).fill(newPassword)
    await page.getByLabel('Confirmar senha', { exact: true }).fill(newPassword)
    await button('Atualizar senha').click()
    await signedOut(page)
    stage = 'ADM-04: rejeitar senha antiga'
    await page.locator('input[type=email]').fill(email)
    await page.locator('input[autocomplete=current-password]').fill(password)
    await button('Entrar').click()
    await page.waitForFunction(() => window.cloudState().status === 'error' && !window.cloudState().user)
    check(gameRequests === 0 && await localState() === before)
    check(JSON.stringify(await readRows()) === JSON.stringify(rows))
  } finally {
    context.off('request', count)
    await cleanup('Mailpit navegador', () => mailbox.cleanup())
  }

  stage = 'ADM-04: retorno de A apos OTP'
  const restored = await login(page, 43, { email, password: newPassword, id: userId })
  await checkRow(restored, 43)
  const after = await readRows()
  check(JSON.stringify(after.find(row => row.user_id === secondId)) ===
    JSON.stringify(rows.find(row => row.user_id === secondId)))
  check(await page.evaluate(({ first, second }) => {
    const gold = id => JSON.parse(localStorage['ii:save:' + id + ':default:incremental-idle-hero']).state.gold
    return gold(first) === 43 && gold(second) === 812
  }, { first: userId, second: secondId }))
}

async function checkSandbox(page) {
  const button = name => page.getByRole('button', { name, exact: true })
  const settings = async gold => {
    await page.waitForFunction(gold => {
      const state = window.cloudState?.()
      return state?.remoteChecked && state.status === 'signed-in' && window.heroState?.().gold === gold
    }, gold)
    await button('Configurações').click()
  }
  const target = async () => ok(await service.from('cloud_saves')
    .select('sandbox_generation,save_data,metadata').eq('user_id', userId).eq('slot_key', 'sandbox-1').maybeSingle())
  const confirm = async kind => {
    await page.getByTestId('sandbox-' + kind).click()
    await page.getByTestId('sandbox-confirmation').fill('sandbox-1')
    await page.getByTestId('sandbox-confirm').click()
  }
  stage = 'ADM-05: liberar tester e copiar'
  const cursor = (draw = false) => page.evaluate(async draw => {
    const { useSpellStore } = await import('/src/store/spellStore.ts')
    if (draw) useSpellStore.getState().grantRandomWordBits(1)
    return JSON.stringify(useSpellStore.getState().progression)
  }, draw)
  const savedCursor = row => JSON.stringify(JSON.parse(row.save_data.entries['incremental-idle-spells']).state.progression)
  ok(await service.rpc('set_game_role', { p_user_id: userId, p_role: 'tester' }))
  await page.reload()
  await settings(43)
  const mainCursor = await cursor(true)
  check(mainCursor)
  await Promise.all([page.waitForEvent('load'), button('Copiar save principal para sandbox vazio').click()])
  stage = 'ADM-05: hidratar copia'
  await settings(43)
  const original = await target()
  check(original.sandbox_generation)
  check(savedCursor(original) === mainCursor && await cursor() === mainCursor)
  const cloneCursor = await cursor(true)
  check(cloneCursor !== mainCursor)
  stage = 'ADM-05: autorizar ferramenta e voltar'
  await button('+1.000 ouro').click()
  await page.getByText('Recurso adicionado.').waitFor()
  const cloneGold = await page.evaluate(() => {
    const hero = window.heroState()
    hero.spendPoint('forca')
    if (!window.heroState().refundPoint('forca')) throw Error('refund failed')
    return window.heroState().gold
  })
  check(cloneGold === 1043 - (25 * await page.evaluate(() => window.heroState().level) + 40))
  await Promise.all([page.waitForEvent('load'), button('Voltar ao save principal').click()])
  await settings(43)
  const changed = await target()
  check(savedCursor(changed) === cloneCursor && await cursor() === mainCursor)
  check(!changed.metadata.activeClientSessionId)
  const cloneHero = JSON.parse(changed.save_data.entries['incremental-idle-hero']).state
  check(cloneHero.gold === cloneGold && cloneHero.paidRefunds === 1)
  check(await page.evaluate(() => window.heroState().paidRefunds === 0))
  stage = 'ADM-05: recriar'
  await confirm('recreate')
  await page.getByText('Sandbox recriado a partir do principal.').waitFor()
  const fresh = await target()
  check(savedCursor(fresh) === mainCursor)
  check(fresh.sandbox_generation && fresh.sandbox_generation !== original.sandbox_generation)
  check(JSON.parse(fresh.save_data.entries['incremental-idle-hero']).state.gold === 43)
  check(!JSON.parse(fresh.save_data.entries['incremental-idle-hero']).state.paidRefunds)
  stage = 'ADM-05: descartar'
  await confirm('discard')
  await page.getByText('Sandbox descartado.').waitFor()
  check(!await target())
  const events = ok(await service.from('game_audit').select('action').eq('subject_id', userId).order('id'))
  check(events.map(e => e.action).join(',') ===
    'role_changed,sandbox_created,tool_gold,sandbox_discarded,sandbox_created,sandbox_discarded')
  stage = 'ADM-05: abrir vazio'
  await Promise.all([page.waitForEvent('load'), button('Abrir sandbox').click()])
  await settings(0)
  await Promise.all([page.waitForEvent('load'), button('Voltar ao save principal').click()])
  await settings(43)
}

async function checkLegacyImport(page, owner) {
  stage = 'ADM-04: previa sem adocao automatica'
  const guest = JSON.stringify({ version: 1, state: { level: 12, gold: 735 } })
  await page.evaluate(guest => {
    localStorage['incremental-idle-hero'] = guest
    localStorage['incremental-idle-battle'] = JSON.stringify({ version: 2, state: { speed: 0 } })
  }, guest)
  const action = name => page.getByTestId('legacy-' + name)
  const menu = async () => {
    await page.waitForFunction(() => {
      const state = window.cloudState?.()
      return state?.remoteChecked && state.status === 'signed-in' && !state.pendingRemote
    })
    await page.getByRole('button', { name: /^(Configurações|Settings)$/ }).click()
  }
  const confirm = async (current, backup) => {
    await Promise.all([page.waitForEvent('load'), action('confirm').click()])
    await menu()
    check(await page.evaluate(({ guest, userId, current, backup }) => {
      const prefix = 'ii:save:' + userId + ':default:incremental-idle-'
      const copy = JSON.parse(localStorage[prefix + 'import-backup'])
      return window.heroState().gold === current &&
        JSON.parse(copy.entries['incremental-idle-hero']).state.gold === backup &&
        !localStorage[prefix + 'import-pending'] && localStorage['incremental-idle-hero'] === guest
    }, { guest, userId, current, backup }))
    await checkRow(owner, current)
  }
  await menu()
  await action('import').click()
  check(await action('confirm').isDisabled())
  await action('cancel').click()
  await checkRow(owner, 43)
  stage = 'ADM-04: confirmacao e copia anterior'
  await action('import').click()
  await action('owner').check()
  await confirm(735, 43)
  stage = 'ADM-04: restauracao da copia anterior'
  await action('restore').click()
  await confirm(43, 735)
}

async function checkRecovery(page) {
  const prefix = 'ii:save:' + userId + ':default:incremental-idle-'
  const ready = async () => {
    await page.waitForFunction(() => {
      const state = window.cloudState?.()
      return state?.remoteChecked && state.status === 'signed-in' && !state.pendingRemote
    })
    await page.getByRole('button', { name: /^(Configurações|Settings)$/ }).waitFor()
    await page.getByRole('heading', { name: /^(Sincronizando|Synchronizing)\.\.\.$/ }).waitFor({ state: 'detached' })
  }
  const sand = async () => {
    const row = ok(await service.from('cloud_saves').select('save_data')
      .eq('user_id', userId).eq('slot_key', 'default').single())
    return JSON.parse(row.save_data.entries['incremental-idle-spells']).state.wordSand
  }
  stage = 'SAVE-04: envio lento'
  await page.evaluate(async () => {
    const { useSpellStore } = await import('/src/store/spellStore.ts')
    useSpellStore.setState({ wordSand: 100 })
  })
  let delayed = false
  const pattern = api + '/rest/v1/cloud_saves**'
  await page.route(pattern, async route => {
    const request = route.request()
    if (request.method() === 'PATCH' && request.postDataJSON()?.save_data) {
      delayed = true
      await new Promise(resolve => setTimeout(resolve, 500))
    }
    await route.fallback()
  })
  check(await addGoldAndPush(page, 0))
  await page.unroute(pattern)
  check(delayed && await sand() === 100)

  stage = 'SAVE-04: interrupcao de restauracao'
  await page.evaluate(prefix => {
    const key = prefix + 'spells'
    const undo = [['incremental-idle-spells', localStorage[key]], ['incremental-idle-hero', localStorage[prefix + 'hero']]]
    localStorage[prefix + 'save-journal'] = JSON.stringify({ version: 1, undo })
    localStorage[key] = JSON.stringify({ version: 2, state: { wordSand: 9999 } })
    localStorage[prefix + 'last-active-at'] = String(Date.now() - 60000)
  }, prefix)
  await page.reload()
  await page.getByRole('button', { name: /^(Usar progresso|Use progress)$/ }).waitFor()
  check(await page.evaluate(async prefix => {
    const { useSpellStore } = await import('/src/store/spellStore.ts')
    return useSpellStore.getState().wordSand > 100 &&
      JSON.parse(localStorage[prefix + 'spells']).state.wordSand === 100 &&
      !localStorage[prefix + 'save-journal'] && !await window.cloudState().pushLocalSave(true)
  }, prefix))
  check(await sand() === 100)
  stage = 'SAVE-04: descarte de previa e recarga'
  await Promise.all([
    page.waitForEvent('load'),
    page.getByRole('button', { name: /^(Descartar|Discard)$/ }).click(),
  ])
  await ready()
  check(await addGoldAndPush(page, 0))
  check(await sand() === 100)

  stage = 'SAVE-04: quota e bloqueio do envio'
  await page.evaluate(async prefix => {
    const { useSpellStore } = await import('/src/store/spellStore.ts')
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === prefix + 'spells') {
        Storage.prototype.setItem = original
        throw new DOMException('Synthetic quota', 'QuotaExceededError')
      }
      return original.call(this, key, value)
    }
    window.heroState().earnGold(5000)
    useSpellStore.getState().addWordSand(5000)
  }, prefix)
  await page.getByTestId('save-recovery').waitFor()
  check(!await page.evaluate(() => window.cloudState().pushLocalSave(true)))
  await page.reload()
  await ready()
  check(await page.evaluate(() => window.heroState().gold === 43))
  check(await sand() === 100)
}

try {
  service = localService()
  stage = 'Vite e Chromium'
  const origin = await startApp()
  browser = await chromium.launch()
  const a = await openClient(origin)
  const b = await openClient(origin)

  stage = 'criacao da conta'
  const { user } = ok(await service.auth.admin.createUser({ email, password, email_confirm: true }))
  check(user?.email === email && user.id)
  userId = user.id

  stage = 'login A e primeiro save'
  const ownerA = await login(a, 0)
  stage = 'gravacao e releitura de A'
  check(await addGoldAndPush(a, 42))
  stage = 'confirmacao da linha gravada por A'
  await checkRow(ownerA, 42)

  stage = 'login B, tomada da sessao e restauracao do ouro'
  const ownerB = await login(b, 42)
  stage = 'distinct ids'
  check(ownerB !== ownerA)
  stage = 'B after login'
  await checkRow(ownerB, 42)

  stage = 'perda da sessao A ao focar'
  await a.bringToFront()
  // Headless Chromium can keep both independent contexts focused.
  await a.evaluate(() => window.dispatchEvent(new Event('focus')))
  await a.locator('input[type=email]').waitFor()
  check(await a.evaluate(async () => {
    const { useCloudSaveStore } = await import('/src/store/cloudSaveStore.ts')
    const state = useCloudSaveStore.getState()
    return state.status === 'signed-out' && !state.user && !state.session && !state.remoteChecked
  }))
  stage = 'bloqueio de gravacao de A e preservacao da linha de B'
  check(await addGoldAndPush(a, 5000) === false)
  await checkRow(ownerB, 42)
  await b.bringToFront()
  stage = 'save legado sem identificador ou timestamp local'
  ok(await service.from('cloud_saves').update({ local_save_id: null, local_updated_at: null })
    .eq('user_id', userId).eq('slot_key', 'default').select('slot_key').single())
  await b.evaluate(async () => {
    const { useCloudSaveStore } = await import('/src/store/cloudSaveStore.ts')
    await useCloudSaveStore.getState().pullRemoteSave()
  })
  stage = 'reconciliacao do legado'
  await b.waitForFunction(() => {
    const state = window.cloudState()
    return state.remoteChecked && state.status === 'signed-in'
  })
  const conflict = await b.evaluate(async () => {
    const { useCloudSaveStore } = await import('/src/store/cloudSaveStore.ts')
    return !!useCloudSaveStore.getState().pendingRemote
  })
  if (conflict) {
    await b.getByRole('button', { name: /^(Manter local|Keep local)$/ }).first().click()
    await b.waitForFunction(() => {
      const state = window.cloudState()
      return state.remoteChecked && state.status === 'signed-in' && !state.pendingRemote
    })
  }
  stage = 'gravacao do legado'
  check(await addGoldAndPush(b, 1))
  await checkRow(ownerB, 43)
  await checkRecovery(b)
  await checkRow(ownerB, 43)
  await checkLegacyImport(b, ownerB)
  await checkAccounts(b, origin)
  await checkSandbox(b)
} catch (error) {
  const kind = ['Execution context was destroyed', 'Timeout', 'Target page', 'navigation', 'Failed to fetch']
    .find(text => String(error.message).includes(text))
  failures.push(kind ? stage + ': ' + kind : stage)
} finally {
  await cleanup('Chromium', () => browser?.close())
  await cleanup('Vite', () => server?.close())
  for (const id of [userId, secondId].filter(Boolean)) {
    await cleanup('limpeza do save', async () => {
      ok(await service.from('cloud_saves').delete().eq('user_id', id))
    })
    await cleanup('limpeza da conta', async () => {
      ok(await service.auth.admin.deleteUser(id))
    })
  }
}

if (failures.length) {
  process.stderr.write(`SAVE-03/04 browser: falha em ${failures.join(', ')}.\n`)
  process.exitCode = 1
} else {
  process.stdout.write('SAVE-03/04 + ADM-04/05 legacy import, A/B/A, OTP and sandbox browser: OK\n')
}
