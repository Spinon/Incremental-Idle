// node tests/offline-benchmark.mjs [simple|advanced|full|dungeon|consumables] [1|4|8|24 ...]
import assert from 'node:assert/strict'
import { cpus, platform, release } from 'node:os'
import { chromium } from 'playwright'
import { createServer, version } from 'vite'
import { prepareProfile, readAcceptedProfile } from './offline-benchmark-profiles.mjs'

const seed = Number(process.env.II_QA_SEED ?? 20260617)
assert.ok(Number.isSafeInteger(seed) && seed > 0 && seed <= 0xffffffff)
const mobile = process.env.II_QA_MOBILE === '1'
const profileActions = process.env.II_QA_PROFILE === '1'
const savedAt = Date.UTC(2026, 0, 1, 12)
const heartbeatMs = 16
const scenarios = ['simple', 'advanced']
const durations = [1, 4, 8, 24]
// Reproduce independently with II_QA_SEED=431 II_QA_FIXED=1 (432000 ticks).
// WHITE-01 changes floor XP, encounter scaling and the dungeon spell shuffle.
// Both paths must match the same exact totals and random stream checkpoints.
const fixed = process.env.II_QA_FIXED === '1'
const reference24h = {
  full: {
    battles: 6569, level: 85, xp: 5768526, gold: 55359, sand: 101439,
    combat: [1916577799, -1536456629, -1351743685, 908656720],
    world: [-1342525100, -948926050, -1549423301, 618066042],
  },
  dungeon: {
    battles: 14818, level: 85, xp: 55, gold: 0, sand: 100656,
    combat: [1221005167, -1284851014, -1502750732, -1777609421],
    world: [-153387545, -1206455654, -774391221, 1631177252],
  },
}
const [scenario, ...hours] = process.argv.slice(2)
if (scenario) assert.ok([...scenarios, 'full', 'dungeon', 'consumables'].includes(scenario), 'Unknown profile')
for (const h of hours) assert.ok(durations.includes(Number(h)), 'Expected 1, 4, 8 or 24 hours')

// Probe only the modules served by this Vite instance. Leave the loop,
// scheduling, store hydration and React rendering on the normal startup path.
const server = await createServer({
  cacheDir: 'node_modules/.vite-qa-offline',
  envFile: false,
  define: {
    'import.meta.env.VITE_SUPABASE_URL': 'undefined',
    'import.meta.env.VITE_SUPABASE_ANON_KEY': 'undefined',
  },
  server: { host: '127.0.0.1', port: 0, hmr: false, ws: false, watch: null },
  plugins: [{
    name: 'offline-benchmark',
    enforce: 'pre',
    transform(source, id) {
      if (fixed && id.replaceAll('\\', '/').endsWith('/src/lib/session.ts')) {
        const batching = 'const group = offline && !checkNextTick'
        assert.equal(source.split(batching).length, 2)
        return source.replace(batching, 'const group = false')
      }
      if (profileActions && id.split('?')[0].replaceAll('\\', '/').endsWith('/src/lib/session.worker.ts')
          && source.includes('self.onmessage')) {
        const start = 'const simulation = createSession('
        assert.ok(source.includes(start) && source.includes('...simulation.counters()'))
        return `import { useMapStore } from '../store/mapStore'
          import { useBattleStore } from '../store/battleStore'
          import { useSpellStore } from '../store/spellStore'
` + source
          .replace(start, 'const actions = (' + measureActions.toString() + ')(useMapStore, useHeroStore, useBattleStore, useSpellStore); ' + start)
          .replace('...simulation.counters()', '...simulation.counters(), actions')
      }
      if (!id.replaceAll('\\', '/').endsWith('/src/hooks/useGameLoop.ts')) return
      const start = 'try { beginOfflinePreview()'
      assert.equal(source.split(start).length, 2, 'Check offline probe: ' + start)
      return source.replace(start, 'window.startBenchmark(totalMs); ' + start)
    },
  }],
})

// Optional diagnostic run only. Inclusive action times overlap: never sum them.
function measureActions(...stores) {
  const metrics = {}
  for (const name of ['beginRedTowerDungeonFailure', 'canAutoPlace', 'tryAutoPlace', 'tickMap', 'moveOneStep',
    'tickResources', 'advanceProgression', 'advanceSwing', 'processMarketExitTile']) {
    const state = stores.find(store => store.getState()[name]).getState()
    const action = state[name]
    const entry = metrics[name] = { calls: 0, ms: 0 }
    state[name] = (...args) => {
      entry.calls++
      const start = performance.now()
      const result = action(...args)
      entry.ms += performance.now() - start
      return result
    }
  }
  return metrics
}

function instrument({ seed, time, heartbeatMs }) {
  // Playwright's clock would also replace performance.now() and timers.
  Date.now = () => time
  function resetRandom() {
    let state = seed
    Math.random = () => {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0
      return state / 2 ** 32
    }
  }
  resetRandom()
  let ready
  window.Worker = class extends Worker {
    #sent = false

    constructor(...args) {
      super(...args)
      // Register before the game's onmessage can render the decision.
      this.addEventListener('message', event => {
        if (!this.#sent || !event.isTrusted || event.data?.type !== 'ready') return
        if (ready) throw new Error('Duplicate Worker ready')
        const { steps, battles } = event.data
        if (!Number.isSafeInteger(steps) || steps <= 0 ||
            !Number.isSafeInteger(battles) || battles < 0) {
          throw new Error('Invalid Worker counters')
        }
        const { hero, map, battle, spells } = event.data.session
        ready = { steps, battles, actions: event.data.actions,
          outcome: { level: hero.level, xp: hero.xp, gold: hero.gold, sand: spells.wordSand,
            combat: battle.combatRng, world: map.worldRng } }
      })
    }

    postMessage(...args) {
      super.postMessage(...args)
      if (window.started && !window.result) this.#sent = true
    }
  }

  window.startBenchmark = totalMs => {
    if (window.started) throw new Error('Duplicate preview')
    window.started = true
    resetRandom()
    let beats = 0
    let maxGapMs = 0
    const timer = setInterval(() => {
      const now = performance.now()
      maxGapMs = Math.max(maxGapMs, now - lastBeat)
      lastBeat = now
      beats++
    }, heartbeatMs)
    const observer = new MutationObserver(() => {
      const buttons = [...document.querySelectorAll('#root button')].map(b => b.textContent)
      if (!buttons.includes('Descartar') || !buttons.includes('Usar progresso')) return
      const end = performance.now()
      clearInterval(timer)
      observer.disconnect()
      // Count the trailing gap even if a blocked thread never ran the timer.
      maxGapMs = Math.max(maxGapMs, end - lastBeat)
      window.result = { totalMs, ms: end - start, beats, maxGapMs, ...ready }
    })
    observer.observe(document.getElementById('root'), { childList: true, subtree: true })
    const start = performance.now()
    let lastBeat = start
  }
}

let browser
try {
  await server.listen()
  browser = await chromium.launch()
  const url = server.resolvedUrls.local[0]
  console.log({ seed, mobile, savedAt, heartbeatMs, node: process.version, vite: version, chromium: browser.version(),
    os: platform() + ' ' + release(), cpu: cpus()[0].model })

  async function isolated(time, storageState, run) {
    const context = await browser.newContext({ storageState, locale: 'pt-BR', serviceWorkers: 'block',
      ...(mobile && { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }) })
    try {
      await context.route('**/*', route => route.request().url().startsWith(url)
        ? route.continue() : route.abort())
      await context.routeWebSocket('**/*', ws => ws.close())
      await context.addInitScript(instrument, { seed, time, heartbeatMs })
      const page = await context.newPage()
      const errors = []
      page.on('pageerror', error => errors.push(error.message))
      const result = await run(page)
      assert.deepEqual(errors, [])
      return result
    } finally {
      await context.close()
    }
  }

  for (const name of scenario ? [scenario] : scenarios) {
    const profile = await isolated(savedAt, undefined, async page => {
      await page.route(url + 'fixture', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
      await page.goto(url + 'fixture')
      const initial = await page.evaluate(prepareProfile, name)
      console.log(initial)
      await page.evaluate(async () => {
        const save = await import('/src/store/save.ts')
        save.recordActivity(true)
        save.flushLocalSave()
        if (Number(save.saveStorage.getItem(save.OFFLINE_LAST_ACTIVE_KEY)) !== Date.now()) {
          throw new Error('Unexpected profile timestamp')
        }
      })
      return { initial, storage: await page.context().storageState() }
    })

    for (const h of hours.length ? hours.map(Number) : durations) {
      const duration = h * 3600000
      console.log('Running', name, h + 'h')
      const result = await isolated(savedAt + duration, profile.storage, async page => {
        await page.goto(url)
        const decision = await page.waitForFunction(() => window.result, null, { timeout: 60000, polling: 250 })
        const timing = await decision.jsonValue()
        assert.equal(timing.totalMs, duration)
        assert.ok(timing.steps, 'No valid Worker ready before decision (main-thread fallback)')
        if (profileActions) assert.ok(timing.actions?.tickMap.calls > 0, 'Missing Worker profile')
        const pendingKey = await page.evaluate(async () => {
          const { OFFLINE_SYNC_PENDING_KEY } = await import('/src/store/save.ts')
          if (localStorage.getItem(OFFLINE_SYNC_PENDING_KEY) !== 'preview') {
            throw new Error('Offline preview is not pending')
          }
          return OFFLINE_SYNC_PENDING_KEY
        })
        await page.getByRole('button', { name: 'Usar progresso', exact: true }).click()
        await page.waitForFunction(key => localStorage.getItem(key) === null, pendingKey)
        return { ...timing, ...await page.evaluate(readAcceptedProfile) }
      })
      assert.ok(result.progressMs >= duration, 'Missing accepted progression')
      if (h === 24 && seed === 431 && reference24h[name]) {
        assert.deepEqual({ battles: result.battles, ...result.outcome }, reference24h[name])
        if (fixed) assert.equal(result.steps, 432000)
        else assert.ok(result.steps < 50000, 'Unexpected number of world steps')
      }
      if (name !== 'simple') assert.ok(result.battles > 0, 'Expected offline battles')
      if (name === 'full') {
        // A new journey replaces the fog and resets the placement counter.
        const reset = result.fogSeed !== profile.initial.fogSeed
        assert.equal(result.autoExplore, 'full')
        assert.ok(result.tilesPlaced > (reset ? 0 : profile.initial.tilesPlaced), JSON.stringify(result))
      } else if (name === 'dungeon') {
        assert.ok(result.inDungeon)
      } else if (name !== 'simple') {
        if (name === 'consumables') assert.deepEqual(result.drinks, ['qa-stamina'])
        assert.equal(result.scene, 'map')
        assert.equal(result.explored, 128)
        assert.deepEqual(result.playerPos, { x: 0, y: 7 })
      } else {
        assert.equal(result.battles, 0)
        assert.equal(result.scene, 'home')
      }
      console.log({ name, h, ...result, ms: +result.ms.toFixed(1), maxGapMs: +result.maxGapMs.toFixed(1) })
    }
  }
} finally {
  await browser?.close()
  await server.close()
}
