// From the DEV root: node tests/balance.mjs
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { chromium } from 'playwright'
import { createServer, version } from 'vite'
import { MONSTERS } from '../src/data/monsters.ts'
import { inspectLevel, xpForLevel } from '../src/modules/hero/resources.ts'
import {
  getWeaponCombatProfile, getWeaponStatBonuses, normalizeEquippedWeapons,
  normalizeWeaponProgress, weaponForgeCost, weaponXpForLevel,
} from '../src/formulas/weapons.ts'

const seeds = [1701, 1702, 1703]
const builds = ['axe', 'pair']
const hour = 3600000
const weapons = normalizeWeaponProgress({
  axe: { level: 9 }, sword: { level: 9 }, dagger: { level: 9 },
})
const loadouts = {
  axe: normalizeEquippedWeapons({ mainHand: 'axe' }),
  pair: normalizeEquippedWeapons({ mainHand: 'sword', offHand: 'dagger' }),
}

// Only the blank local harness runs on the page. Do not bootstrap the app or bind storage.
async function simulate({ level, seed, totalMs, gap, equippedWeapons, weaponProgress, route, equipped, species = 'goblin', study }) {
  const { captureSession } = await import('/src/lib/sessionSnapshot.ts')
  const { initialRandomState } = await import('/src/core/simulation.ts')
  const { createJourney } = await import('/src/modules/world/deck.ts')
  const { xpForLevel } = await import('/src/modules/hero/resources.ts')
  const { resumeProgress, saveCursor } = await import('/src/modules/progression/simulation.ts')
  const session = structuredClone(captureSession())
  const { hero, map, spells } = session
  const half = Math.floor(level / 2)
  Object.assign(hero, {
    level, xpToNext: xpForLevel(level), freePoints: 4, skipCharges: 0,
    attributes: { ...hero.attributes, forca: level, vitalidade: half,
      agilidade: level, destreza: level - half },
  })
  Object.assign(session.inventory, {
    equippedWeapons, weaponProgress, chestRng: initialRandomState(seed + 4),
  })
  session.inventory.equipment.chest = {
    id: 'bal-armor', level, slot: 'chest', rarity: 'epic', stats: { def: level, hp: level * 8 },
  }
  if (equipped) {
    // Fill the other slots for upgrade comparisons without changing combat stats.
    for (const key of ['head', 'shoulder', 'gloves', 'legs', 'feet', 'acc1', 'acc2', 'acc3']) {
      session.inventory.equipment[key] = {
        id: 'bal-' + key, level, slot: key.startsWith('acc') ? 'acc' : key, rarity: 'rare', stats: {},
      }
    }
  }
  session.battle.speed = 4
  session.battle.combatRng = initialRandomState(seed)
  session.party.partyRng = initialRandomState(seed + 1)
  spells.progression = saveCursor(resumeProgress(hero, spells, () => seed + 2).checkpoint, seed + 2)
  const target = level - gap
  Object.assign(map, createJourney(seed + 3, target), { autoExplore: 'manual' })
  Object.assign(map.grid['0,0'], {
    level: target, explored: gap !== 0,
    content: { type: 'monster', monsterType: species, monsterRarity: 'normal' },
  })
  if (route && route !== 'manual') map.autoExplore = 'full'
  if (route === 'risk') map.autoLevelGap = null
  if (route?.startsWith('+')) map.autoLevelGap = Number(route)
  if (route === 'managed' || route === 'risk' || route?.startsWith('+') || route === 'overflow') {
    session.inventory.autoOpenNextChest = true
    session.inventory.autoSell.enabled = true
    session.inventory.autoSell.overflow = route === 'overflow'
  }

  // The suffix is Vite's own for a worker: it brings the build constants, as in the game.
  const file = study ? '/tests/balance-xp-worker.mjs' : '/tests/balance-worker.mjs'
  const worker = new Worker(file + '?worker_file&type=module', { type: 'module' })
  let timer
  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Worker timeout')), 60000)
      worker.onerror = event => reject(new Error(event.message + ' ' + event.filename))
      let ready
      worker.onmessage = ({ data }) => {
        if (data.type === 'error') reject(new Error(data.message))
        if (data.type === 'study') {
          if (study.offline && !ready) return reject(new Error('Missing offline result'))
          resolve({ ...data.result, battles: ready?.battles ?? data.result.battles })
        }
        if (data.type === 'ready') {
          const { hero, spells, inventory } = data.session
          ready = {
            hero, inventory, sand: spells.wordSand, credits: spells.wordBitCredits,
            elapsed: spells.progression.nowMs, battles: data.battles, speed: data.session.battle.speed,
            events: data.events?.filter(e => e.event !== 'swing' || e.winner),
          }
        }
        if (data.type === 'observed') resolve({ ...ready, ...data })
      }
      worker.postMessage({ session, totalMs, trace: !route && !study, study })
    })
  } finally {
    clearTimeout(timer)
    worker.terminate()
  }
}

function measure({ level, build, totalMs, gap }, result) {
  const { events, rewards, battles, hero, inventory, effects, elapsed, sand, credits } = result
  const { firstXp, capMs } = result
  assert.equal(result.speed, 4)
  assert.equal(elapsed, totalMs)
  assert.ok(battles > 0)
  assert.equal(rewards.length, battles, 'Expected only victories on the fixed tile')
  const ttk = []
  let start = 0
  let kill
  let firstLevelMs = null
  for (const e of events) {
    assert.equal(e.scene, 'map')
    if (e.event === 'swing') {
      assert.equal(e.winner, 'player')
      assert.equal(kill, undefined)
      kill = e.at
    } else if (e.event === 'settle') {
      assert.ok(kill > start && e.at >= kill)
      ttk.push(kill - start)
      start = e.at
      kill = undefined
      if (e.level > level) firstLevelMs ??= e.at
    }
  }
  assert.equal(ttk.length, battles)
  let xp = hero.xp
  for (let l = level; l < hero.level; l++) xp += xpForLevel(l)
  assert.equal(hero.xpToNext, xpForLevel(hero.level))
  assert.equal(xp > 0, gap < 10)
  if (totalMs === 8 * hour) {
    // Level 60 on the first floor is at the 25% floor. Round each grant separately.
    const quarter = amount => Math.round(amount * 0.25)
    const combat = rewards.reduce((n, e) => n + quarter(e.maxHp) + quarter(e.bonus), 0)
    const exploration = result.visits.reduce((n, amount) => n + quarter(amount), 0)
    assert.equal(xp, combat + exploration)
    assert.ok(xp > 0 && xp < xpForLevel(level))
    assert.equal(firstLevelMs, null)
    assert.equal(hero.level, level)
  }
  assert.ok(sand > 0 && hero.skipCharges > 0)
  assert.ok(gap ? hero.gold === 0 : hero.gold > 0)
  for (const [type, count] of Object.entries(effects)) {
    assert.equal(count > 0, Object.values(loadouts[build]).includes(type))
  }

  // Independent accounting oracle, per victory and per hand, before the forge cap.
  let main = 0
  let off = 0
  for (const [i, enemy] of rewards.entries()) {
    assert.equal(enemy.monsterType, 'goblin')
    if (i || gap) assert.equal(enemy.level, level - gap)
    else assert.ok(enemy.level > level)
    const base = Math.max(5, Math.round(enemy.maxHp * 0.25 + enemy.level * 8))
    main += Math.round(base * 0.75)
    off += Math.round(base * 0.55)
    if (!i) assert.deepEqual(firstXp, build === 'axe'
      ? { axe: main + off, sword: 0, dagger: 0 }
      : { axe: 0, sword: main, dagger: off })
  }
  const expected = build === 'axe' ? { axe: main + off } : { sword: main, dagger: off }
  const retained = {}
  let steelNeeded = 0
  for (const [type, amount] of Object.entries(expected)) {
    const weapon = inventory.weaponProgress[type]
    assert.equal(weapon.tier, 1)
    retained[type] = weapon.xp
    for (let l = weapons[type].level; l < weapon.level; l++) retained[type] += weaponXpForLevel(l, 1)
    assert.equal(retained[type], Math.min(amount, weapons[type].xpToNext))
    assert.equal(capMs[type] > 0, amount >= weapons[type].xpToNext)
    if (weapon.level === weapon.maxLevel) steelNeeded += weaponForgeCost(weapon)
  }
  const steel = Object.values(inventory.weaponMaterials).reduce((a, b) => a + b, 0)
  return {
    battles, ttk, firstLevelMs, level: hero.level, xp, gold: hero.gold, sand, credits,
    skips: hero.skipCharges, items: inventory.inventory.length, slots: inventory.maxSlots,
    steel, steelNeeded, effects, firstXp, main, off, retained, capMs,
  }
}

function summary(runs) {
  const times = runs.flatMap(r => r.ttk).sort((a, b) => a - b)
  const percentile = p => times[Math.ceil(times.length * p) - 1]
  return {
    p50ms: percentile(0.5), p90ms: percentile(0.9),
    runs: runs.map(({ ttk, ...data }) => data),
  }
}

async function compareRoutes(page, mode) {
  const riskControl = mode === '--risk'
  const equipped = mode === '--bag'
  const routes = equipped ? ['managed', 'overflow']
    : riskControl ? ['managed', '+1', '+2', '+3', '+4', 'risk'] : ['manual', 'full', 'managed', 'overflow']
  for (const level of equipped ? [85] : riskControl ? [60, 85] : [60, 85, 100]) {
    const hours = riskControl ? 1 : level === 60 ? 8 : 24
    for (const route of routes) {
      for (const build of builds) {
        for (const seed of seeds) {
          const totalMs = hours * hour
          const input = { level, route, gap: 0, totalMs, equippedWeapons: loadouts[build], weaponProgress: weapons, seed, equipped }
          const { hero, inventory, rewards, battles, elapsed, sand, credits, speed, route: metrics } =
            await page.evaluate(simulate, input)
          assert.equal(elapsed, totalMs)
          assert.equal(rewards.length + metrics.deaths, battles)
          assert.equal(metrics.firstLevelMs !== null, hero.level > level)
          let xp = hero.xp
          for (let l = level; l < hero.level; l++) xp += xpForLevel(l)
          const chests = inventory.chests.reduce((sum, c) => sum + c.qty, 0)
          console.log(JSON.stringify({ level, build, seed, hours, route, speed, xp, gold: hero.gold,
            sand, credits, chests, steel: inventory.weaponMaterials, items: inventory.inventory.length,
            wins: rewards.length, ...metrics }))
        }
      }
    }
  }
}

async function batch(page) {
  console.log(JSON.stringify({ seeds, node: process.version, vite: version, chromium: page.context().browser().version() }))
  if (['--routes', '--risk', '--bag'].includes(process.argv[2])) return compareRoutes(page, process.argv[2])
  if (process.argv[2] === '--weapons') {
    for (const tier of [2, 4]) {
      const weaponProgress = normalizeWeaponProgress(Object.fromEntries(
        Object.keys(weapons).map(type => [type, { tier, level: tier * 10 - 1 }])))
      for (const species of ['goblin', 'wolf']) {
        for (const build of [...builds, 'bow', 'staff']) {
          const equippedWeapons = loadouts[build] ?? normalizeEquippedWeapons({ mainHand: build })
          const wins = []
          for (const seed of seeds) {
            const input = { level: 60, route: 'manual', gap: 0, totalMs: hour, equippedWeapons, weaponProgress, seed, species }
            const { rewards, elapsed, battles } = await page.evaluate(simulate, input)
            assert.equal(elapsed, hour)
            assert.ok(battles > 0 && rewards.length === battles && rewards.every(e => e.monsterType === species))
            wins.push(battles)
          }
          console.log(JSON.stringify({ tier, species, build, wins }))
        }
      }
    }
    return
  }
  if (process.argv[2] === '--biomes') {
    for (const level of [20, 60]) {
      for (const { id: species, biomes } of MONSTERS.filter(m => m.biomes.length)) {
        const input = { level, route: 'manual', gap: 0, totalMs: hour, equippedWeapons: loadouts.axe, weaponProgress: weapons, species }
        const runs = []
        for (const seed of seeds) runs.push(await page.evaluate(simulate, { ...input, seed }))
        console.log(JSON.stringify({ level, biome: biomes[0], species,
          wins: runs.map(r => r.rewards.length), deaths: runs.map(r => r.route.deaths) }))
      }
    }
    return
  }
  for (const [build, equipment] of Object.entries(loadouts)) {
    console.log(JSON.stringify({
      build, equipment, bonuses: getWeaponStatBonuses(weapons, equipment),
      profile: getWeaponCombatProfile(weapons, equipment), xpToCap: weapons.axe.xpToNext,
    }))
  }
  const scenarios = [50, 60, 85].map(level => ({ level, totalMs: hour, gap: 0 }))
  scenarios.push({ level: 60, totalMs: 8 * hour, gap: 0 })
  for (const gap of [5, 6, 9, 10]) scenarios.push({ level: 60, totalMs: 600000, gap })
  for (const scenario of scenarios) {
    for (const build of builds) {
      const runs = []
      for (const seed of seeds) {
        const input = { ...scenario, build, seed, equippedWeapons: loadouts[build], weaponProgress: weapons }
        const run = async () => measure(input, await page.evaluate(simulate, input))
        const result = await run()
        if (seed === seeds[0] && scenario.level === 60 && scenario.totalMs === hour) {
          assert.deepEqual(await run(), result, 'Non-repeatable metrics')
        }
        runs.push(result)
      }
      console.log(JSON.stringify({ ...scenario, build, curve: inspectLevel(scenario.level), ...summary(runs) }))
    }
  }
}

const cacheParent = resolve('node_modules')
const cacheDir = await mkdtemp(resolve(cacheParent, '.vite-bal-01-'))
let server
let browser
try {
  server = await createServer({
    configFile: false, envFile: false, envPrefix: 'BAL01_UNUSED_', cacheDir, publicDir: false,
    define: { __UI_NOVA__: 'false' },
    server: {
      host: '127.0.0.1', port: 0, hmr: false, ws: false, watch: null,
      headers: { 'Content-Security-Policy': "default-src 'self'; connect-src 'none'" },
    },
    optimizeDeps: {
      noDiscovery: true,
      include: ['pure-rand', 'react', 'zustand', 'zustand/middleware', 'zustand/middleware/immer'],
    },
  })
  await server.listen()
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port
  browser = await chromium.launch()
  const context = await browser.newContext({ serviceWorkers: 'block' })
  const blocked = []
  await context.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin !== origin || route.request().method() !== 'GET') {
      blocked.push(url.origin)
      return route.abort()
    }
    if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' })
    return route.continue()
  })
  await context.routeWebSocket('**/*', socket => {
    blocked.push('websocket')
    return socket.close()
  })
  const page = await context.newPage()
  await page.goto(origin)
  const xpStudy = process.argv[2] === '--xp'
  if (xpStudy) {
    const { compareXp } = await import('./balance-xp.mjs')
    await compareXp(page, simulate, { equippedWeapons: loadouts.axe, weaponProgress: weapons, gap: 0, totalMs: hour }, seeds)
  } else await batch(page)
  assert.deepEqual(blocked, [])
  console.log(xpStudy ? 'BAL-02 OK' : 'BAL-01 OK')
} finally {
  await browser?.close()
  await server?.close()
  assert.equal(dirname(cacheDir), cacheParent)
  await rm(cacheDir, { recursive: true, force: true })
}
