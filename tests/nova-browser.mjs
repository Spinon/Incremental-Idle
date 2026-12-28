import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const object = (page, id) => page.locator(`.nv-post [data-tab=${id}]`)
const sheet = page => page.locator('.nv-sheet:not([hidden])')
const press = (mobile, locator) => mobile ? locator.tap() : locator.click()
const box = locator => locator.evaluate(el => { const { left, right, top, bottom, width, height } = el.getBoundingClientRect(); return { left, right, top, bottom, width, height } })

// The stage-and-table interface behind ?ui=nova. Panels keep their own suites; this one checks
// that the shell reaches all of them, on a computer and on a phone.
const server = await createServer({
  envFile: false, configLoader: 'runner', cacheDir: '.qa/nova/cache', logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, hmr: false, ws: false, watch: null },
})
let browser
try {
  await new Promise(resolve => server.httpServer.listen(0, '127.0.0.1', resolve))
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`
  browser = await chromium.launch({ args: ['--disable-background-networking'] })
  for (const [width, height, lang] of [[1366, 768, 'pt'], [1100, 700, 'en'], [390, 844, 'pt'], [360, 740, 'en'], [844, 390, 'pt']]) {
    const mobile = width < 1024
    const context = await browser.newContext({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile,
      serviceWorkers: 'block', reducedMotion: 'reduce' })
    await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
    await context.routeWebSocket('**/*', socket => socket.close())
    await context.addInitScript(lang => {
      localStorage['incremental-idle-local-play'] = '1'
      localStorage['incremental-idle-settings'] ??= JSON.stringify({ version: 2, state: { lang, theme: 'dark' } })
      localStorage['incremental-idle-battle'] ??= JSON.stringify({ version: 2, state: { speed: 0 } })
      localStorage['incremental-idle-map'] ??= JSON.stringify({ version: 2, state: { autoExplore: 'manual', scene: 'map' } })
    }, lang)
    const page = await context.newPage()
    page.setDefaultTimeout(8000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    console.log('Nova', width, height, lang)
    await page.goto(origin + '/?ui=nova')
    await page.locator('.nv-stage').waitFor({ timeout: 45000 })
    await seed(page)
    for (const check of [objects, map, stage, belt, grimoire, corner, rooms, trial]) {
      try { await check(page, mobile, lang === 'en') }
      catch (error) {
        await page.screenshot({ path: `.qa/nova/${width}-${check.name}.png` })
        throw new Error(`${check.name} at ${width}x${height}`, { cause: error })
      }
    }
    assert.deepEqual(errors, [])
    await context.close()
  }
} finally {
  await browser?.close()
  await server.close()
}

async function seed(page) {
  await page.evaluate(async () => {
    const use = async (file, name) => (await import(`/src/store/${file}.ts`))[name]
    const battle = await use('battleStore', 'useBattleStore'), world = await use('mapStore', 'useMapStore')
    const hero = await use('heroStore', 'useHeroStore'), spells = await use('spellStore', 'useSpellStore')
    const party = await use('partyStore', 'usePartyStore'), bag = await use('inventoryStore', 'useInventoryStore')
    const notices = await use('notifStore', 'useNotifStore')
    const { generateConsumable } = await import('/src/formulas/items.ts')
    const { SPELL_MAP } = await import('/src/data/spells.ts')
    const known = ['fulgur_sagitta', 'vitae_manus', 'ignis_sagitta']
    spells.setState({ craftedSpellIds: known, spellSlots: [...known, null, null, null],
      earnedWordIds: [...new Set(known.flatMap(id => [SPELL_MAP.get(id).word1Id, SPELL_MAP.get(id).word2Id]))] })
    const consumables = Array.from({ length: 4 }, () => generateConsumable(5))
    bag.setState({ consumables, quickslots: consumables.map(c => c.id) })
    hero.setState({ freePoints: 3, gold: 5000 })
    const { knownNpcs } = party.getState()
    party.setState(s => ({ slots: s.slots.map((slot, i) => ({ ...slot, mode: 'follow', memberId: knownNpcs[i].id })) }))
    const fight = () => {
      battle.getState().startBattle({ level: 1, monsterType: 'wolf', monsterRarity: 'rare' })
      battle.setState(s => ({ enemy: { ...s.enemy, hp: 1e6, maxHp: 1e6 } }))
    }
    fight()
    const ui = await use('uiStore', 'useUIStore')
    window.nova = { ui, battle, world, hero, spells, party, bag, notices, fight }
  })
}

async function objects(page, mobile, en) {
  assert.deepEqual(await page.locator('.nv-post button > span').allTextContents(), en
    ? ['Hero', 'Map', 'Gear', 'Grimoire', 'Party', 'Journal']
    : ['Herói', 'Mapa', 'Equipamento', 'Grimório', 'Grupo', 'Diário'])
  const content = { battle: '.ih-allocation', map: '.ii-map-viewport', equips: '.gear-pack', spells: '.ng-tabs', party: '.ii-party', quests: '.ii-journal' }
  for (const [id, selector] of Object.entries(content)) {
    await press(mobile, object(page, id))
    await sheet(page).locator(selector).first().waitFor()
    assert.equal(await object(page, id).getAttribute('aria-current'), 'page')
    assert.equal(await sheet(page).evaluate(el => el.scrollWidth - el.clientWidth), 0, id + ' overflows its table')
  }
  // The second tab of an object is still there when the player comes back to it.
  await press(mobile, page.locator('.nv-tabs button').nth(1))
  await sheet(page).locator('.ac-panel').waitFor()
  await press(mobile, object(page, 'equips'))
  await press(mobile, page.locator('.nv-tabs button').nth(1))
  await press(mobile, object(page, 'quests'))
  await sheet(page).locator('.ac-panel').waitFor()
  // The grimoire lists every spell the player knows, with search and filters.
  await press(mobile, object(page, 'spells'))
  await press(mobile, sheet(page).locator('.ng-tabs button').nth(1))
  for (const name of ['Fulgur Sagitta', 'Vitae Manus', 'Ignis Sagitta']) await sheet(page).getByText(name, { exact: true }).waitFor()
  assert.equal(await sheet(page).locator('.ng-filters .ng-chips').count(), 2)
  await sheet(page).locator('.ng-search input').fill('vitae')
  await sheet(page).getByText('Fulgur Sagitta', { exact: true }).waitFor({ state: 'detached' })
}

async function map(page, mobile) {
  await press(mobile, object(page, 'map'))
  await page.evaluate(async () => {
    const { world } = window.nova
    const { generateTile } = await import('/src/modules/world/deck.ts')
    world.setState({ playerPos: { x: 0, y: 0 } })
    const deck = Array.from({ length: 3 }, () => ({ ...generateTile(1), connections: ['N','S','E','W'] }))
    world.setState({ deck })
  })
  const piece = page.locator('.ii-deck-piece').first()
  const from = await box(piece), tiles = await box(page.locator('.ii-map-viewport'))
  assert(from.width >= 44 && from.top >= tiles.bottom - 1, 'the deck stays below the map')
  const placed = () => page.evaluate(() => Object.keys(window.nova.world.getState().grid).length)
  const before = await placed()
  // The hero stands in the middle of the followed map, one tile away from the free places.
  const x = from.left + from.width / 2, y = from.top + from.height / 2
  const cx = (tiles.left + tiles.right) / 2, cy = (tiles.top + tiles.bottom) / 2
  for (const [dx, dy] of [[52, 0], [-52, 0], [0, 52], [0, -52]]) {
    if (await placed() > before) break
    if (mobile) {
      const touch = await page.context().newCDPSession(page)
      const send = (type, point) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [{ x: point[0], y: point[1] }] : [] })
      await send('touchStart', [x, y])
      for (let i = 1; i <= 8; i++) await send('touchMove', [x + (cx + dx - x) * i / 8, y + (cy + dy - y) * i / 8])
      await page.waitForTimeout(500)
      await send('touchEnd')
    } else {
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(cx, cy, { steps: 6 })
      await page.mouse.move(cx + dx, cy + dy, { steps: 3 })
      await page.mouse.up()
    }
  }
  assert.equal(await placed(), before + 1, 'a piece dragged from the deck lands on the map')
  const modes = page.locator('.ii-map-modes button')
  assert.equal(await modes.count(), 3)
  // Holding a piece while dragging it is not a long press, so the next tap still counts.
  assert.equal(await page.locator('.nv-hint').count(), 0)
  await press(mobile, modes.nth(1))
  assert.equal(await page.evaluate(() => window.nova.world.getState().autoExplore === 'manual'), false)
  await press(mobile, modes.nth(0))
  await press(mobile, page.locator('.ii-nearby > button'))
  assert.equal(await page.locator('.ii-nearby > button').getAttribute('aria-expanded'), 'true')
  await press(mobile, page.locator('.ii-nearby > button'))
}

async function stage(page, mobile, en) {
  const view = await box(page.locator('.nv-stage'))
  const party = await page.locator('.nv-party > *').evaluateAll(all => all.map(el => el.getBoundingClientRect()).map(r => [r.left, r.right]))
  assert.equal(party.length, 3)
  assert(party[0][0] >= view.left - 1, 'the whole party is on the stage')
  for (let i = 1; i < party.length; i++) assert(party[i][0] >= party[i - 1][1] - 1, 'companions stand side by side')
  const enemy = await box(page.locator('.nv-enemy')), hero = await box(page.locator('.nv-hero'))
  assert(hero.left < enemy.left && enemy.right <= view.right + 2)
  // Long names stay inside the stage.
  await page.evaluate(() => window.nova.battle.setState(s => ({ enemy: { ...s.enemy, monsterType: 'sand_serpent' } })))
  const name = await box(page.locator('.nv-plate strong'))
  assert(name.right <= view.right + 1 && name.left >= view.left, 'the enemy name stays on the stage')
  // Tapping the plate opens the enemy's numbers; the same box holds the log and the deaths.
  await press(mobile, page.locator('.nv-plate'))
  const history = page.locator('.nv-history')
  assert.equal(await history.getAttribute('data-view'), 'stats')
  await history.locator('.nv-history-body').getByText('ATK', { exact: true }).waitFor()
  assert.equal(await history.locator('.truncate').evaluateAll(all => all.filter(el => el.scrollWidth > el.clientWidth + 1).length), 0, 'every attribute name is readable')
  for (const [i, id] of [[0, 'battle'], [1, 'deaths']]) {
    await press(mobile, history.getByRole('group').locator('button').nth(i))
    assert.equal(await history.getAttribute('data-view'), id)
  }
  await press(mobile, history.getByRole('button', { name: en ? 'Close history' : 'Fechar histórico' }))
  const open = page.locator('.nv-history-open:visible, .nv-pace-history:visible')
  assert.equal(await open.count(), 1)
  await press(mobile, open)
  await press(mobile, history.getByRole('button', { name: en ? 'Close history' : 'Fechar histórico' }))
  // Pause, speed and skip.
  await press(mobile, page.locator('.nv-pace .nv-speed').nth(1))
  assert.equal(await page.evaluate(() => window.nova.battle.getState().speed), 2)
  await press(mobile, page.locator('.nv-pace button').first())
  assert.equal(await page.evaluate(() => window.nova.battle.getState().speed), 0)
  assert(await page.locator('.nv-pace .nv-skip').isVisible())
  const pace = await box(page.locator('.nv-pace'))
  assert(pace.left >= view.left && pace.right <= view.right + 1, 'the battle bar fits the stage')
}

async function grimoire(page, mobile, en) {
  const kept = await page.evaluate(async () => {
    const { ALL_WORDS } = await import('/src/data/words.ts')
    const { getAvailableSpells } = await import('/src/data/spells.ts')
    const { spells } = window.nova, before = spells.getState()
    const ids = ALL_WORDS.slice(0, 8).map(word => word.id)
    spells.setState({ earnedWordIds: ids, craftedSpellIds: getAvailableSpells(ids).map(spell => spell.id).filter(id => id !== 'ignis_glacies'), wordSand: 1e5, cooldowns: {} })
    return { earnedWordIds: before.earnedWordIds, craftedSpellIds: before.craftedSpellIds, spellSlots: before.spellSlots }
  })
  const slots = () => page.evaluate(() => window.nova.spells.getState().spellSlots)
  const belt = page.locator('.nv-belt .ii-spells button'), table = sheet(page).locator('.ng')
  const card = id => table.locator(`[data-spell=${id}]`)
  // An empty slot asks for a spell from any other object.
  await press(mobile, object(page, 'map'))
  await press(mobile, belt.nth(4))
  await press(mobile, card('ignis_sagitta').locator('.ng-button'))
  assert.equal((await slots())[4], 'ignis_sagitta')
  // Or the spell comes first and the belt takes it, even over another spell, without casting it.
  await press(mobile, card('ignis_manus').locator('.ng-button'))
  await press(mobile, belt.nth(4))
  assert.equal((await slots())[4], 'ignis_manus')
  assert.deepEqual(await page.evaluate(() => window.nova.spells.getState().cooldowns), {})
  await press(mobile, card('ignis_manus').locator('.ng-button'))
  await press(mobile, table.getByRole('button', { name: en ? 'Take off the belt' : 'Tirar do cinto' }))
  assert.equal((await slots())[4], null)
  // Leaving the grimoire gives the belt back to the fight.
  await press(mobile, card('ignis_manus').locator('.ng-button'))
  await press(mobile, object(page, 'map'))
  assert.equal(await page.locator('.nv-belt').getAttribute('data-placing'), null)
  await press(mobile, object(page, 'spells'))
  // Search ignores accents; filters show how many spells they leave.
  const cards = table.locator('.ng-spell'), all = await cards.count()
  await table.locator('input').fill(en ? 'DAMAGE' : 'DANO MAGICO')
  await page.waitForFunction(all => document.querySelectorAll('.ng-spell').length < all, all)
  assert(await cards.count() > 0)
  const toggle = table.locator('.ng-search .ng-button')
  if (await toggle.isVisible()) await press(mobile, toggle)
  const chip = table.locator('.ng-chips button:not([aria-pressed=true], [data-none=true])').first()
  const count = Number(await chip.locator('small').textContent())
  await press(mobile, chip)
  assert.equal(await cards.count(), count)
  await press(mobile, table.locator('.ng-count button'))
  await page.waitForFunction(all => document.querySelectorAll('.ng-spell').length === all, all)
  // Two words make a spell, and the list shows it.
  await press(mobile, table.locator('[data-tab=words]'))
  for (const name of ['Ignis', 'Glacies']) await press(mobile, table.locator('.ng-words button').filter({ hasText: name }).first())
  await press(mobile, table.locator('.ng-close button'))
  await press(mobile, table.locator('.ng-close button'))
  await card('ignis_glacies').waitFor()
  await press(mobile, table.locator('[data-tab=words]'))
  const sand = await page.evaluate(() => window.nova.spells.getState().wordSand)
  await press(mobile, table.locator('.ng-sandbar button'))
  assert(await page.evaluate(() => window.nova.spells.getState().wordSand) < sand)
  await press(mobile, table.locator('[data-tab=elements]'))
  await press(mobile, table.locator('.ng-wheel [data-kind]').first())
  assert.equal(await table.locator('.ng-table tbody tr').count(), 12)
  assert.equal(await sheet(page).evaluate(el => el.scrollWidth - el.clientWidth), 0)
  await press(mobile, table.locator('header .ng-button'))
  await page.getByRole('dialog').waitFor()
  await page.keyboard.press('Escape')
  await page.evaluate(kept => window.nova.spells.setState(kept), kept)
}

async function belt(page, mobile, en) {
  const slots = page.locator('.nv-belt .ii-slots button')
  assert.equal(await slots.evaluateAll(all => all.filter(el => {
    const box = el.getBoundingClientRect()
    return box.bottom > innerHeight || box.right > innerWidth
  }).length), 0, 'every shortcut is on the screen')
  assert.equal(await slots.count(), 11)
  const boxes = await slots.evaluateAll(all => all.map(el => [el.scrollWidth - el.clientWidth, el.getBoundingClientRect().height, el.getBoundingClientRect().right]))
  assert(boxes.every(([over, height, right]) => over <= 1 && height >= 40 && right <= innerWidth(page)), 'every shortcut fits its slot')
  await page.evaluate(() => { const { hero, spells, fight } = window.nova; hero.setState({ mana: 100 }); spells.setState({ cooldowns: {} }); fight() })
  await press(mobile, page.locator('.nv-belt .ii-spells button').first())
  assert(await page.evaluate(() => window.nova.spells.getState().cooldowns.fulgur_sagitta > 0), 'the belt casts')
  await press(mobile, page.locator('.nv-belt .ii-auto-open'))
  const auto = page.getByRole('dialog')
  await auto.waitFor()
  await page.keyboard.press('Escape')
  await auto.waitFor({ state: 'hidden' })
  await press(mobile, page.locator('.nv-portrait'))
  await sheet(page).locator('.ih-allocation').waitFor()
  const free = await page.evaluate(() => window.nova.hero.getState().freePoints)
  await press(mobile, sheet(page).getByRole('button', { name: en ? /Strength/ : /Força/ }).last())
  assert.equal(await page.evaluate(() => window.nova.hero.getState().freePoints), free - 1)
}

async function corner(page, mobile, en) {
  await press(mobile, page.locator('#mini-toggle'))
  await page.locator('#mini-battle-player').waitFor()
  await press(mobile, page.locator('#mini-toggle'))
  await page.locator('#mini-battle-player').waitFor({ state: 'hidden' })
  const gear = page.locator('.nv-corner > div > button')
  await press(mobile, gear)
  const menu = page.locator('.nv-corner > div > div')
  await menu.waitFor()
  const area = await box(menu)
  assert(area.left >= 0 && area.right <= innerWidth(page) && area.bottom <= page.viewportSize().height, 'settings fit the screen')
  await menu.getByText(en ? /restart|reset/i : /resetar/i).first().waitFor()
  await press(mobile, gear)
  await page.evaluate(() => window.nova.notices.setState({ queue: [{ id: 'n1', title: 'Aviso', titleEn: 'Notice', body: 'Texto', bodyEn: 'Text',
    actions: [{ kind: 'scroll', label: 'Ver', labelEn: 'See', payload: 'inventory-panel' }] }] }))
  await press(mobile, page.locator('.ii-notice-actions button').first())
  await sheet(page).locator('.ii-gear').waitFor()
}

async function rooms(page, mobile, en) {
  const enter = (scene, type) => page.evaluate(([scene, type]) => {
    const { world, battle } = window.nova, { playerPos: { x, y }, grid } = world.getState(), key = x + ',' + y
    battle.getState().reset()
    world.setState({ scene: 'map' })
    world.setState({ scene, grid: { ...grid, [key]: { ...grid[key], explored: true, content: { type } } } })
  }, [scene, type])
  for (const [scene, type, pt, name] of [['market', 'market', 'Mercado', 'Market'], ['tileMarket', 'tileMarket', 'Mercado de peças', 'Tile market'],
    ['tower', 'blueTower', 'Torre Azul', 'Blue Tower'], ['redTower', 'redTower', 'Torre Vermelha', 'Red Tower'],
    ['whiteTower', 'whiteTower', 'Torre Branca', 'White Tower'], ['home', 'empty', 'Casa', 'Home']]) {
    await press(mobile, object(page, 'party'))
    await enter(scene, type)
    assert.equal(await page.locator('.nv-place h1').textContent(), en ? name : pt)
    await page.locator('#nv-room .ii-view img').waitFor()
    // The open object stays; the stage leads into the room.
    await sheet(page).locator('.ii-party').waitFor()
    await press(mobile, page.locator('.nv-place button'))
    await sheet(page).locator('.ii-interior button').first().waitFor()
    assert.equal(await sheet(page).evaluate(el => el.scrollWidth - el.clientWidth), 0, scene + ' overflows its table')
    if (scene === 'market') {
      // Selling happens in the bag and leads back to the market.
      await press(mobile, sheet(page).getByRole('button', { name: en ? 'Sell items' : 'Vender itens' }))
      await sheet(page).locator('.ii-gear').waitFor()
      await page.evaluate(() => window.nova.ui.getState().setActiveTab('battle'))
      await sheet(page).locator('.ii-interior').waitFor()
    }
    if (scene === 'tower') {
      // The map may be the object under the room; asking for it still uncovers it.
      await page.evaluate(() => window.nova.ui.getState().setActiveTab('map'))
      await press(mobile, page.locator('.nv-place button'))
      await sheet(page).locator('.ii-interior').waitFor()
      await page.evaluate(() => window.nova.ui.getState().setActiveTab('map'))
      await sheet(page).locator('.ii-map-viewport').waitFor()
    }
  }
  await press(mobile, sheet(page).getByRole('button', { name: en ? /map/i : /mapa/i }).first())
  assert.equal(await page.evaluate(() => window.nova.world.getState().scene), 'map')
}

async function trial(page, mobile, en) {
  await page.evaluate(() => {
    const { battle } = window.nova
    battle.getState().startBattle({ level: 1, monsterType: 'white_guardian', monsterRarity: 'unique' })
    battle.setState(s => ({ enemy: { ...s.enemy, hp: s.enemy.maxHp / 2 } }))
    battle.getState().startTrial()
  })
  await press(mobile, page.getByTestId('guardian-trial').getByRole('button', { name: en ? 'Defend' : 'Defender' }))
  await page.locator('.gt-target').first().waitFor()
}

function innerWidth(page) { return page.viewportSize().width }
