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
  const all = [objects, map, stage, belt, grimoire, gear, party, journal, corner, rooms, switchLayout, trial]
  const compact = [switchLayout, trial]
  for (const [width, height, lang, checks = all] of [
    [1366, 768, 'pt'], [1100, 700, 'en'], [390, 844, 'pt'], [360, 740, 'en'], [844, 390, 'pt'],
    [320, 640, 'pt', [map, targetMark]], [820, 1180, 'en'], [2560, 1440, 'pt'], [667, 375, 'pt', compact], [568, 320, 'en', compact],
  ]) {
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
    for (const check of checks) {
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
    const notices = await use('notifStore', 'useNotifStore'), quests = await use('questStore', 'useQuestStore')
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
    window.nova = { ui, battle, world, hero, spells, party, bag, notices, quests, fight }
  })
}

async function objects(page, mobile, en) {
  assert.deepEqual(await page.locator('.nv-post button > span').allTextContents(), en
    ? ['Hero', 'Map', 'Gear', 'Grimoire', 'Party', 'Journal']
    : ['Herói', 'Mapa', 'Equipamento', 'Grimório', 'Grupo', 'Diário'])
  const content = { battle: '.nh-attributes', map: '.ii-map-viewport', equips: '.ne-bag', spells: '.ng-tabs', party: '.np-slots', quests: '.nj .ng-tabs' }
  for (const [id, selector] of Object.entries(content)) {
    await press(mobile, object(page, id))
    await sheet(page).locator(selector).first().waitFor()
    assert.equal(await object(page, id).getAttribute('aria-current'), 'page')
    assert.equal(await sheet(page).evaluate(el => el.scrollWidth - el.clientWidth), 0, id + ' overflows its table')
  }
  // The second tab of an object is still there when the player comes back to it.
  await press(mobile, sheet(page).locator('[data-tab=list]'))
  await press(mobile, object(page, 'equips'))
  await press(mobile, object(page, 'quests'))
  assert.equal(await sheet(page).locator('.nj [aria-pressed=true]').first().getAttribute('data-tab'), 'list')
  // The grimoire lists every spell the player knows, with search and filters.
  await press(mobile, object(page, 'spells'))
  await press(mobile, sheet(page).locator('.ng-tabs button').nth(1))
  for (const name of ['Fulgur Sagitta', 'Vitae Manus', 'Ignis Sagitta']) await sheet(page).getByText(name, { exact: true }).waitFor()
  assert.equal(await sheet(page).locator('.ng-filters .ng-chips').count(), 2)
  await sheet(page).locator('.ng-search input').fill('vitae')
  await sheet(page).getByText('Fulgur Sagitta', { exact: true }).waitFor({ state: 'detached' })
}

async function targetMark(page, mobile) {
  await page.evaluate(async () => {
    const { bag, world } = window.nova
    const { generateTile } = await import('/src/modules/world/deck.ts')
    world.setState({ deck: [generateTile(9)] })
    bag.setState({ consumables: [{ id: 'mark', name: 'Marca', nameEn: 'Mark', icon: 'M',
      effect: 'normalizeTile', magnitude: 1, rarity: 'common', qty: 2 }], quickslots: ['mark', null, null, null] })
  })
  const slot = page.locator('.nv-belt .ii-items button').first()
  const count = () => slot.locator('.ii-supply-count').innerText()
  await press(mobile, slot)
  await press(mobile, page.getByRole('button', { name: 'Cancelar', exact: true }))
  assert.equal(await count(), '2')
  await press(mobile, slot)
  await press(mobile, page.locator('.ii-deck-piece').first())
  assert.equal(await count(), '1')
  assert.equal(await page.evaluate(() => window.nova.world.getState().deck[0].level === window.nova.hero.getState().level), true)
}

async function map(page, mobile) {
  await press(mobile, object(page, 'map'))
  const counter = page.locator('.ii-tile-counter button')
  const tip = page.locator('.ii-tile-tip')
  const original = await page.evaluate(() => window.nova.world.getState().tilesPlaced)
  await page.evaluate(() => window.nova.world.setState({ tilesPlaced: 350 }))
  if (mobile) await counter.tap()
  else await counter.hover()
  await tip.waitFor()
  assert.equal(await counter.textContent(), '350')
  assert.equal(await counter.getAttribute('data-capped'), 'true')
  assert.match(await tip.innerText(), /200\/200/)
  assert.match(await tip.innerText(), /×2[,.]75/)
  if (mobile) await counter.tap()
  else await page.keyboard.press('Escape')
  await tip.waitFor({ state: 'hidden' })
  await page.evaluate(tilesPlaced => window.nova.world.setState({ tilesPlaced }), original)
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
      await page.locator('[data-map-cell][data-placement=valid]').first().waitFor({ state: 'attached' })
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
  // Drags need not generate a click. The very next tap must select and place.
  await press(mobile, piece)
  assert.equal(await piece.getAttribute('aria-pressed'), 'true')
  const target = page.locator('[data-map-cell][data-placement=valid]').first()
  await press(mobile, target)
  assert.equal(await placed(), before + 2, 'a single tap after a drag places once')
  assert.equal(await page.locator('.ii-deck-piece').count(), 1)
  assert.equal(await piece.getAttribute('aria-pressed'), 'false')
  assert.equal(await page.locator('.ii-map-viewport').evaluate(el => {
    const { x, y, width, height } = el.getBoundingClientRect()
    for (let u = x + 4; u < x + width; u += 8) {
      for (let v = y + 4; v < y + height; v += 8) {
        if (document.elementFromPoint(u, v)?.matches('.ii-map-layout > div:last-child')) return false
      }
    }
    return true
  }), true, 'the transparent sidebar does not intercept the grid')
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
  const portraits = page.locator('.nv-party button')
  for (const portrait of await portraits.all()) {
    const label = await portrait.getAttribute('aria-label')
    assert(label)
    await press(mobile, portrait)
    const who = sheet(page).locator('.np-who b').first()
    await who.waitFor()
    assert.equal((await who.textContent()).split(' ')[0], label.split(' ')[0])
  }
  await press(mobile, sheet(page).getByRole('button', { name: en ? 'Back' : 'Voltar', exact: true }))
  await sheet(page).locator('.np-slots').waitFor()
  await press(mobile, object(page, 'map'))
  const enemy = await box(page.locator('.nv-enemy')), hero = await box(page.locator('.nv-hero'))
  assert(hero.left < enemy.left && enemy.right <= view.right + 2)
  // Long names stay inside the stage.
  await page.evaluate(() => window.nova.battle.setState(s => ({ enemy: { ...s.enemy, monsterType: 'sand_serpent' } })))
  const name = await box(page.locator('.nv-plate strong'))
  assert(name.right <= view.right + 1 && name.left >= view.left, 'the enemy name stays on the stage')
  const health = await box(page.locator('.nv-plate .nv-bar'))
  if (view.height < 390) assert(health.width <= 100 && health.height < 20)
  const cog = await box(page.locator('.nv-corner > button'))
  assert(name.right <= cog.left || name.top >= cog.bottom, 'settings do not cover the name')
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
  assert((await box(table.locator('.ng-table'))).right <= (await box(table)).right, 'the prism table fits its page')
  assert.equal(await sheet(page).evaluate(el => el.scrollWidth - el.clientWidth), 0)
  await press(mobile, table.locator('header .ng-button'))
  await page.getByRole('dialog').waitFor()
  await page.keyboard.press('Escape')
  await page.evaluate(kept => window.nova.spells.setState(kept), kept)
}

async function drag(page, mobile, from, to) {
  await from.evaluate(el => el.scrollIntoView({ block: 'center' }))
  const a = await box(from), x = a.left + a.width / 2, y = a.top + a.height / 2
  const touch = mobile && await page.context().newCDPSession(page)
  const send = (type, px, py) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: px, y: py }] })
  if (mobile) {
    await send('touchStart', x, y)
    await page.waitForTimeout(450)
    await send('touchMove', x, y - 10)
  } else {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, y - 10)
  }
  await page.locator('.nv-ghost').waitFor({ state: 'attached' })
  // Close to an edge the sheet scrolls until the target shows up.
  const view = await box(sheet(page)), lift = mobile ? 40 : 0
  const go = (px, py) => mobile ? send('touchMove', px, py + lift) : page.mouse.move(px, py)
  for (let i = 0; i < 40; i++) {
    const b = await box(to), cy = (b.top + b.bottom) / 2, inside = await to.evaluate(el => !!el.closest('.nv-belt'))
    if (inside || (cy > view.top + 20 && cy < view.bottom - 20)) {
      await go((b.left + b.right) / 2, cy)
    } else await go((b.left + b.right) / 2, cy < view.top + 20 ? view.top + 10 : view.bottom - 10)
    if (await to.evaluate(el => el.hasAttribute('data-over'))) break
    await page.waitForTimeout(40)
  }
  assert(await to.evaluate(el => el.hasAttribute('data-over')), 'the target lights up')
  if (mobile) await send('touchEnd')
  else await page.mouse.up()
  await page.locator('.nv-ghost').waitFor({ state: 'detached' })
  await page.waitForTimeout(80)
}

async function gear(page, mobile, en) {
  await page.evaluate(async () => {
    const { bag, hero, world, spells } = window.nova
    const { generateItem, generateConsumable } = await import('/src/formulas/items.ts')
    const make = (slot, level, rarity) => { for (;;) { const item = generateItem(level); if (item.slot === slot && item.rarity === rarity) return item } }
    const supply = effect => { for (;;) { const c = generateConsumable(9); if (c.effect === effect) return c } }
    world.setState({ scene: 'map' })
    hero.setState({ gold: 5000 })
    spells.setState({ cooldowns: {} })
    const { sword } = bag.getState().weaponProgress
    bag.setState({
      maxSlots: 12, equipment: { head: make('head', 5, 'common') },
      inventory: [make('head', 9, 'rare'), make('acc', 9, 'uncommon'), make('chest', 9, 'common'), make('feet', 3, 'common')],
      consumables: ['mana', 'shield', 'stamina'].map(supply), quickslots: [null, null, null, null],
      weaponProgress: { ...bag.getState().weaponProgress, sword: { ...sword, level: sword.maxLevel } }, weaponMaterials: { 1: 50 },
      equippedWeapons: { mainHand: 'sword', offHand: 'shield' },
      chests: [{ id: 'c1', level: 5, rarity: 'rare', qty: 2 }], openingChest: null, autoOpenNextChest: false,
    })
  })
  const read = key => page.evaluate(key => window.nova.bag.getState()[key], key)
  const table = sheet(page).locator('.ne'), tab = id => press(mobile, table.locator(`.ng-tabs [data-tab=${id}]`))
  const inBag = i => table.locator('.ne-bag button').nth(i), slot = key => table.locator(`.ne-body [data-slot=${key}]`)
  const say = (pt, english) => table.getByRole('button', { name: en ? english : pt, exact: true })
  await press(mobile, object(page, 'equips'))
  assert.equal(await table.locator('.ne-body .ne-slot').count(), 11)

  // Tap to compare with what is worn, then equip.
  const [helmet, ring] = await read('inventory')
  await press(mobile, inBag(0))
  assert.equal(await table.locator('.ne-card').count(), 2)
  await press(mobile, table.locator('.ne-actions [data-strong]'))
  assert.equal((await read('equipment')).head.id, helmet.id)
  // Drag to the body: an accessory stays in the slot it was dropped on. Then back to the bag.
  await drag(page, mobile, inBag(0), slot('acc3'))
  assert.equal((await read('equipment')).acc3?.id, ring.id)
  assert.equal(await table.locator('.ne-detail').count(), 0, 'a drag is not a tap')
  await drag(page, mobile, slot('acc3'), table.locator('.ne-bag'))
  assert.equal((await read('equipment')).acc3, undefined)
  // A full bag explains itself instead of losing the item.
  await page.evaluate(() => window.nova.bag.setState(s => ({ maxSlots: s.inventory.length })))
  await press(mobile, slot('head'))
  assert(await table.locator('.ne-actions [data-strong]').isDisabled())
  await press(mobile, table.locator('[data-buy]'))
  assert.equal(await read('maxSlots'), (await read('inventory')).length + 6)
  await press(mobile, say('Bônus', 'Bonuses'))
  assert(await table.locator('.ne-bonuses dl > div').count() > 0)
  await press(mobile, say('Bônus', 'Bonuses'))
  await press(mobile, say('Otimizar', 'Optimize'))
  assert.deepEqual(Object.keys(await read('equipment')).sort(), ['acc1', 'chest', 'feet', 'head'])
  await say('Vender', 'Sell').dispatchEvent('click')
  await table.getByRole('status').waitFor()
  assert.equal(await read('sellMode'), false, 'selling needs the market')
  await press(mobile, say('Auto-venda', 'Auto-sell'))
  await press(mobile, table.getByRole('switch').first())
  await press(mobile, table.locator('.ne-rules .ng-chips button').nth(1))
  await table.locator('.ne-level input').fill('7')
  assert.deepEqual(await read('autoSell'), { enabled: true, overflow: false, rarities: ['common', 'uncommon'], maxLevel: 7 })
  await page.evaluate(() => window.nova.bag.getState().setAutoSell({ enabled: false }))

  // The hands on the body open the weapons.
  await press(mobile, table.locator('[data-hand=offHand]'))
  await table.locator('[data-weapon=shield][aria-pressed=true]').waitFor()
  await press(mobile, table.locator('[data-weapon=sword]'))
  await press(mobile, table.locator('.ne-actions button').first())
  await press(mobile, table.locator('.ne-forge [data-strong]'))
  assert.equal((await read('weaponProgress')).sword.tier, 2)
  await press(mobile, table.locator('[data-weapon=staff]'))
  await press(mobile, table.locator('.ne-actions [data-strong]'))
  assert.equal((await read('equippedWeapons')).mainHand, 'staff')

  // An empty shortcut asks for an item; an item asks for a shortcut, tapped or dragged.
  const belt = page.locator('.nv-belt .ii-items button'), supply = i => table.locator('.ne-supply').nth(i)
  const [mana, shield] = await read('consumables')
  await press(mobile, object(page, 'map'))
  await press(mobile, belt.nth(2))
  await press(mobile, supply(0).locator('.ng-button').last())
  assert.equal((await read('quickslots'))[2], mana.id)
  await press(mobile, supply(0).locator('.ng-button').last())
  await press(mobile, belt.nth(0))
  assert.deepEqual(await read('quickslots'), [mana.id, null, null, null])
  assert.equal((await read('consumables')).length, 3, 'placing does not use the item')
  await drag(page, mobile, supply(1).locator('[data-drag]'), belt.nth(3))
  assert.equal((await read('quickslots'))[3], shield.id)
  await page.evaluate(() => window.nova.battle.getState().reset())
  assert(await supply(1).locator('.ng-button').first().isDisabled(), 'a shield needs a fight')
  await page.evaluate(() => {
    const { bag, hero } = window.nova
    const [mana] = bag.getState().consumables
    bag.getState().addConsumable({ ...mana, id: 'another' })
    hero.setState({ mana: 100000 })
  })
  const use = supply(0).locator('.ng-button').first()
  assert(await use.isDisabled(), 'never spend a potion on a full resource')
  assert.equal(await belt.first().locator('.ii-supply-count').textContent(), '2')
  await page.evaluate(() => window.nova.hero.setState({ mana: 0 }))
  await press(mobile, use)
  assert.equal((await read('consumables'))[0].qty, 1)
  assert.equal((await read('quickslots'))[0], mana.id)
  assert.equal(await belt.first().locator('.ii-supply-count').textContent(), '1')
  await press(mobile, belt.first())
  assert.equal((await read('quickslots'))[0], null)
  await press(mobile, supply(1).locator('.ng-button').last())
  assert.equal((await read('quickslots'))[0], (await read('consumables'))[1].id, 'pin in one gesture')
  assert.equal((await read('consumables')).length, 2)
  await press(mobile, table.locator('.ng-count button'))
  await page.getByRole('dialog').locator('.ii-auto-modes button').first().waitFor()
  assert.equal(await page.getByRole('dialog').locator('.ii-auto-modes button').first().getAttribute('aria-pressed'), 'true')
  await page.keyboard.press('Escape')

  // A chest opens by tap or drag, and tells what it gave and what was lost.
  await tab('chests')
  await drag(page, mobile, table.locator('.ne-chests button').first(), table.locator('.ne-opening'))
  assert.equal((await read('openingChest')).rarity, 'rare')
  await press(mobile, table.locator('.ne-opening button'))
  assert.equal(await read('openingChest'), null)
  await press(mobile, table.locator('.ne-chests button').first())
  await page.evaluate(async () => {
    const { bag } = window.nova
    const { tickChestOpening } = await import('/src/lib/chestOpening.ts')
    const { getHeroDerived } = await import('/src/lib/heroDerived.ts')
    const { rollChestLoot } = await import('/src/formulas/chests.ts')
    const { resumeRandom } = await import('/src/core/simulation.ts')
    let seed = [1, 2, 3, 4]
    while (!rollChestLoot(bag.getState().openingChest, resumeRandom(seed).random, 'x').items.length) seed = [seed[0] + 1, 2, 3, 4]
    bag.setState(s => ({ chestRng: seed, maxSlots: s.inventory.length }))
    tickChestOpening(1e9, getHeroDerived())
  })
  await table.locator('.ne-last [data-lost=true]').first().waitFor()
  await press(mobile, table.getByRole('switch'))
  assert.equal(await read('autoOpenNextChest'), true)
  assert((await read('openingChest')) !== null)
  for (const id of ['bag', 'weapons', 'supplies', 'chests']) {
    await tab(id)
    assert.equal(await sheet(page).evaluate(el => el.scrollWidth - el.clientWidth), 0, id + ' overflows its table')
  }
  await page.evaluate(() => {
    window.nova.bag.setState(s => ({ openingChest: null, autoOpenNextChest: false, maxSlots: s.inventory.length + 6 }))
    window.nova.notices.setState({ queue: [] })
    window.nova.fight()
  })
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
  // The hero: points, refunds, sources by tap and the numbers in groups.
  const hero = sheet(page).locator('.nh'), read = () => page.evaluate(() => window.nova.hero.getState())
  await hero.waitFor()
  const before = await read(), row = hero.locator('[data-attribute=forca]')
  await press(mobile, row.locator('.ng-button').last())
  let now = await read()
  assert.deepEqual([now.freePoints, now.attributes.forca], [before.freePoints - 1, before.attributes.forca + 1])
  await press(mobile, row.locator('.ng-button').first())
  now = await read()
  assert.deepEqual([now.freePoints, now.attributes.forca, now.gold < before.gold], [before.freePoints, before.attributes.forca, true])
  await press(mobile, row.locator('.nh-what'))
  assert.equal(await hero.locator('.nh-sources span').count(), 4)
  await press(mobile, hero.locator('.nh-main button').first())
  assert.equal(await hero.locator('.nh-sources span').count(), 5)
  const { width, height } = page.viewportSize()
  if (width >= 1366 || (width >= 390 && height >= 844)) {
    await press(mobile, hero.locator('.nh-main button').first())
    const [rows, table] = [await box(hero.locator('.nh-attributes')), await box(sheet(page))]
    assert(rows.bottom <= table.bottom, 'the seven attributes fit without scrolling')
  }
  await press(mobile, hero.locator('.ng-tabs button').nth(1))
  let numbers = 0
  for (const button of await hero.locator('.nh-groups button').all()) {
    await press(mobile, button)
    numbers += await hero.locator('.nh-table tbody tr').count()
  }
  assert.equal(numbers, 28)
  await press(mobile, hero.locator('.nh-table tbody button').first())
  assert.equal(await hero.locator('.nh-sources span').count(), 5)
  assert.equal(await sheet(page).evaluate(el => el.scrollWidth - el.clientWidth), 0, 'the hero overflows the table')
  await press(mobile, hero.locator('.ng-tabs button').first())
  await press(mobile, hero.locator('.nh-guide button').last())
  assert.equal((await read()).freePoints, 0)
}

async function corner(page, mobile, en) {
  // The fight is always on the stage, so there is no mini player, even if it was open in the other interface.
  const mini = open => page.evaluate(async open => (await import('/src/store/uiStore.ts')).useUIStore.getState().setShowMiniPlayer(open), open)
  await mini(true)
  assert.equal(await page.locator('#mini-toggle, #ii-mini-dock, #mini-battle-player').count(), 0)
  await mini(false)
  const cog = page.locator('#nv-cog'), settings = sheet(page).locator('.ns')
  const say = (pt, english) => settings.getByRole('button', { name: en ? english : pt, exact: true })
  await press(mobile, object(page, 'spells'))
  await press(mobile, cog)
  await settings.waitFor()
  assert.equal(await sheet(page).evaluate(el => el.scrollWidth - el.clientWidth), 0, 'settings overflow the table')
  assert.equal(await page.locator('.nv-post [aria-current]').count(), 0)
  // By biome, the first choice, is night in the Forest and day in the Desert.
  const dark = () => page.evaluate(() => document.documentElement.classList.contains('dark'))
  const travel = biome => page.evaluate(async biome => {
    const { useSettingsStore } = await import('/src/store/settingsStore.ts'), { useMapStore } = await import('/src/store/mapStore.ts')
    useMapStore.setState({ biome })
    await new Promise(requestAnimationFrame)
    return useSettingsStore.getState().theme
  }, biome)
  assert.equal(await say('Do bioma', 'By biome').getAttribute('aria-pressed'), 'true')
  assert.equal(await dark(), true)
  assert.equal(await travel('desert'), 'light')
  assert.equal(await dark(), false)
  await press(mobile, say('Escuro', 'Dark'))
  assert.equal(await travel('desert'), 'dark')
  await press(mobile, say('Do bioma', 'By biome'))
  await page.waitForFunction(() => !document.documentElement.classList.contains('dark'))
  assert.equal(await travel('forest'), 'dark')
  await press(mobile, say('Claro', 'Light'))
  assert.equal(await dark(), false)
  await press(mobile, say('Escuro', 'Dark'))
  await press(mobile, say('Desativados', 'Off'))
  assert.equal(await page.evaluate(() => window.nova.notices.getState().enabled), false)
  await press(mobile, say('Ativados', 'On'))
  // The reset asks for the exact word, and giving up returns to its button.
  await press(mobile, say('Resetar progresso', 'Reset progress'))
  const reset = page.getByRole('dialog'), erase = reset.locator('[data-danger]')
  assert.equal(await erase.isDisabled(), true)
  await reset.locator('input').fill('RESTAR')
  assert.equal(await erase.isDisabled(), true)
  await reset.locator('input').fill('RESTART')
  assert.equal(await erase.isEnabled(), true)
  await page.keyboard.press('Escape')
  await reset.waitFor({ state: 'detached' })
  await page.waitForFunction(() => document.activeElement.matches('.ns [data-danger]'))
  // The cog and Escape uncover the object that was open.
  await press(mobile, cog)
  await sheet(page).locator('.ng-tabs').waitFor()
  await press(mobile, cog)
  await settings.waitFor()
  await page.keyboard.press('Escape')
  await sheet(page).locator('.ng-tabs').waitFor()

  const tell = notices => page.evaluate(notices => window.nova.notices.setState({ queue: notices.map((n, i) => ({ id: 'n' + i + Math.random(), scrollTo: 'equips', ...n })) }), notices)
  const card = page.locator('.nv-notice')
  const go = payload => [{ kind: 'scroll', label: 'Ver', labelEn: 'See', payload }]
  // Each notice opens the page it is about.
  for (const [titleEn, title, place, extra] of [['Chest found!', 'Baú encontrado!', '[data-tab=chests][aria-pressed=true]', { body: 'Baú Lv.7 (rare)', bodyEn: 'Chest Lv.7 (rare)' }],
    ['Forge material!', 'Material de forja!', '[data-tab=weapons][aria-pressed=true]'], ['Item found!', 'Item encontrado!', '[data-tab=bag][aria-pressed=true]', { body: 'Raro - Elmo * Upgrade!', bodyEn: 'Rare - Helm * Upgrade!' }]]) {
    await tell([{ title, titleEn, body: '+3 AP', bodyEn: '+3 WS', actions: go('equips'), ...extra }, { title: 'x', titleEn: 'x', body: 'x', bodyEn: 'x', actions: [] }])
    assert.equal(await card.locator('em').textContent(), '+1')
    const [area, stage] = [await box(card), await box(page.locator('.nv-stage'))]
    assert(area.left >= stage.left && area.right <= stage.right && area.bottom <= stage.bottom, 'the notice stays on the stage')
    if (extra) assert.match(await card.locator('p').textContent(), en ? /Rare chest, lv. 7|Helm, rare. Better/ : /Baú raro, nv. 7|Elmo, raro. Melhor/)
    await press(mobile, card.locator('footer [data-strong=true]'))
    await sheet(page).locator('.ne ' + place).waitFor()
  }
  await tell([{ title: '🎉 Nível 9!', titleEn: '🎉 Level 9!', body: 'x', bodyEn: 'x', actions: go('battle') }])
  await press(mobile, card.locator('footer [data-strong=true]'))
  await sheet(page).locator('.nh').waitFor()
  // The time runs out by itself, and waits for the mouse.
  await tell([{ title: 'x', titleEn: 'x', body: 'x', bodyEn: 'x', actions: [] }])
  if (!mobile) {
    await card.hover()
    const width = () => card.locator(':scope > i').evaluate(el => el.style.width)
    const before = await width()
    await page.waitForTimeout(400)
    assert.equal(await width(), before)
    await page.mouse.move(5, page.viewportSize().height - 5)
  }
  await card.waitFor({ state: 'detached' })
}

async function party(page, mobile, en) {
  await page.evaluate(async () => {
    const { party, world } = window.nova
    const { generateNpc } = await import('/src/formulas/npcs.ts')
    const crew = ['guardian', 'ranger', 'cleric', 'rogue'].map((kind, i) => generateNpc('crew_' + i, 8, kind))
    world.setState({ scene: 'map' })
    party.setState(s => ({
      knownNpcs: crew, fightLog: [], recruitOffers: ['join', 'leave'].map(id => ({ npc: generateNpc(id, 8, 'arcanist'), rescuedAt: 1 })),
      slots: s.slots.map(slot => ({ ...slot, memberId: null, mode: 'follow' })),
    }))
  })
  const crew = () => page.evaluate(() => window.nova.party.getState().slots.map(slot => slot.memberId))
  const table = sheet(page).locator('.np'), face = i => table.locator('.np-face').nth(i), reserve = i => table.locator('.np-pick').nth(i)
  const undo = table.locator('[data-undo]'), bonus = () => table.locator('.np-bonus span').allTextContents()
  const say = (pt, english) => table.getByRole('button', { name: en ? english : pt, exact: true })
  await press(mobile, object(page, 'party'))
  assert.equal(await undo.isDisabled(), true)

  // Tap a slot and then a companion, or the other way round.
  await press(mobile, face(1))
  await press(mobile, reserve(0))
  assert.deepEqual(await crew(), [null, 'crew_0', null])
  assert.match((await bonus())[0], /^\+/)
  await press(mobile, reserve(0))
  assert.equal(await table.locator('[data-slot][data-target=true]').count(), 3)
  await page.keyboard.press('Escape')
  assert.equal(await table.locator('[aria-pressed=true]').count(), 3, 'only the three modes stay pressed')
  await press(mobile, reserve(0))
  await press(mobile, table.locator('.np-status [role=status]'))
  await press(mobile, face(0))
  assert.deepEqual(await crew(), [null, 'crew_0', null], 'a tap outside ends the selection')
  await press(mobile, say('Cancelar', 'Cancel'))

  // Drag to join, to swap and to leave; undo brings everyone back.
  await drag(page, mobile, reserve(0), face(0).locator('..'))
  assert.deepEqual(await crew(), ['crew_1', 'crew_0', null])
  await drag(page, mobile, face(0), face(1).locator('..'))
  assert.deepEqual(await crew(), ['crew_0', 'crew_1', null])
  await drag(page, mobile, face(1), table.locator('.np-reserve'))
  assert.deepEqual(await crew(), ['crew_0', null, null])
  for (const back of [['crew_0', 'crew_1', null], ['crew_1', 'crew_0', null]]) {
    await press(mobile, undo)
    assert.deepEqual(await crew(), back)
  }
  await press(mobile, table.locator('[data-remove]').first())
  assert.deepEqual(await crew(), [null, 'crew_0', null])

  // A rescued companion joins the reserve or leaves.
  await press(mobile, say('Chamar', 'Invite').first())
  await press(mobile, say('Recusar', 'Skip'))
  await table.locator('.np-rescued').waitFor({ state: 'detached' })
  assert.equal(await table.locator('.np-pick').count(), 4)

  // Explorers stop adding strength and fight on their own.
  await press(mobile, table.locator('.np-modes').nth(1).locator('button').nth(1))
  assert.deepEqual(await bonus(), [en ? 'No bonus' : 'Sem bônus'])
  await page.evaluate(() => {
    const { party, world } = window.nova
    const tile = (x, content, connection) => ({ id: x + ',0', x, y: 0, level: 1, content, biome: 'forest', connections: [connection], explored: true })
    const { grid, playerPos } = world.getState()
    world.setState({ playerPos: { x: 90, y: 0 }, grid: { ...grid, '90,0': tile(90, { type: 'empty' }, 'E'), '91,0': tile(91, { type: 'monster', monsterType: 'wolf' }, 'W') } })
    for (let i = 0; i < 7; i++) party.getState().simulateExplorersAfterPlayerVictory()
    world.setState({ grid, playerPos })
  })
  assert.equal(await table.locator('li').count(), 5)
  await press(mobile, say('Ver as 7', 'Show all 7'))
  assert.equal(await table.locator('li').count(), 7)
  assert(await table.locator('.np-record').first().innerText())

  // The profile takes the sheet and gives it back where it was.
  const button = table.locator('.np-reserve [data-profile]').last()
  await button.evaluate(el => el.scrollIntoView({ block: 'center' }))
  const top = await sheet(page).evaluate(el => el.scrollTop)
  await press(mobile, button)
  assert.equal(await table.locator('dl > div').count(), 7)
  assert(await table.locator('.np-spell').count() > 0)
  await press(mobile, say('Voltar', 'Back'))
  assert(Math.abs(await sheet(page).evaluate(el => el.scrollTop) - top) < 3)
  assert.equal(await sheet(page).evaluate(el => el.scrollWidth - el.clientWidth), 0)
}

async function journal(page, mobile, en) {
  await page.evaluate(async () => {
    const { world, quests } = window.nova
    const { recordProgress } = await import('/src/modules/progression/cycle.ts')
    world.setState({ scene: 'map', biome: 'forest', dungeonRun: null, playerPos: { x: 0, y: 0 } })
    world.setState(s => {
      const cycle = JSON.parse(JSON.stringify(s.cycle))
      for (const scope of ['journey', 'existence', 'lifetime']) cycle[scope].victories = 49
      recordProgress(cycle, 'victories', 1)
      Object.assign(cycle.achievements, { points: 40 })
      return { cycle }
    })
    const quest = (id, status, objective, biome = 'forest') => ({ id, type: objective.type, difficulty: 'hard', status, tileLevel: 6, biome,
      title: id, titleEn: id, description: 'd', descriptionEn: 'd', objective,
      rewards: { xp: 1000, gold: 50, wordSand: 4, wordBits: 1, items: [{}], consumables: [{}] } })
    quests.setState({ quests: [
      quest('near', 'active', { type: 'extermination', centerX: 2, centerY: 0, radius: 3, required: 4, killed: 1 }),
      quest('far', 'active', { type: 'escort', targetX: 9, targetY: 9, reached: false }, 'desert'),
      quest('bag', 'active', { type: 'collection', monsterType: null, required: 3, collected: 2 }),
      quest('won', 'completed', { type: 'delivery', targetX: 1, targetY: 1, reached: true }),
      quest('lost', 'failed', { type: 'delivery', targetX: 1, targetY: 1, reached: false }),
    ] })
  })
  const table = sheet(page).locator('.nj'), tab = id => press(mobile, table.locator(`.ng-tabs [data-tab=${id}]`))
  const cosmetics = () => page.evaluate(() => window.nova.world.getState().cycle.cosmetics)
  const fits = async what => assert.equal(await sheet(page).evaluate(el => el.scrollWidth - el.clientWidth), 0, what + ' overflow')
  await press(mobile, object(page, 'quests'))
  await tab('quests')
  assert.equal(await object(page, 'quests').locator('[data-count]').textContent(), '3')
  assert.equal(await table.locator('.nj-entry').count(), 5)
  assert.equal(await table.locator('.nj-entry').first().locator('.nj-rewards > span').count(), 6, 'every kind of reward')
  assert.equal(await table.locator('.nj-entry button').count(), 2, 'only a place can be shown')
  await fits('quests')
  // A quest on another floor says where it is; one on this floor opens the map there.
  await press(mobile, table.locator('.nj-entry button').nth(1))
  await table.locator('.nj-entry [role=status]').waitFor()
  await press(mobile, table.locator('.nj-entry button').first())
  await sheet(page).locator('.ii-map-place').getByText('(2, 0)').waitFor()
  const tiles = await box(page.locator('.ii-map-viewport')), hero = await box(page.locator('.ii-map-viewport .ii-map-hero').first())
  assert(hero.left < (tiles.left + tiles.right) / 2 - 60, 'the camera moved to the quest')

  await press(mobile, object(page, 'quests'))
  await tab('list')
  await fits('achievements')
  const all = await table.locator('.nj-entry').count()
  await press(mobile, table.locator('.nj-options button').nth(1))
  assert(await table.locator('.nj-entry').count() < all)
  await press(mobile, table.locator('.nj-categories button').nth(6))
  await table.locator('.ng-empty').waitFor()
  await tab('stats')
  assert.equal(await table.locator('dl > div').count(), 21)
  await press(mobile, table.locator('.nj-options button').nth(2))
  assert.equal(await table.locator('[data-stat=victories] dd').textContent(), '50')
  await fits('statistics')

  // The title in use leads from the hero to the titles.
  await tab('titles')
  await press(mobile, table.locator('.nj-title [data-strong=true]').first())
  assert((await cosmetics()).title)
  await press(mobile, object(page, 'battle'))
  await press(mobile, sheet(page).locator('button.nh-title'))
  assert.equal(await table.locator('.ng-tabs [aria-pressed=true]').getAttribute('data-tab'), 'titles')
  await press(mobile, table.locator('.nj-title [aria-pressed=true]'))
  assert.equal((await cosmetics()).title, null)

  await tab('shop')
  await fits('shop')
  const buy = table.locator('.nj-shop [data-strong]:enabled').first()
  await press(mobile, buy)
  await page.keyboard.press('Escape')
  await table.locator('.nj-buy').waitFor({ state: 'detached' })
  await press(mobile, buy)
  await press(mobile, table.locator('.nj-buy [data-strong]'))
  assert.equal((await cosmetics()).ownedSkins.length, 1)
  await press(mobile, table.locator('.nj-shop button:enabled:not([data-strong])').first())
  assert.equal((await cosmetics()).skin, (await cosmetics()).ownedSkins[0])
}

async function rooms(page, mobile, en) {
  const enter = (scene, type) => page.evaluate(([scene, type]) => {
    const { world, battle } = window.nova, { playerPos: { x, y }, grid } = world.getState(), key = x + ',' + y
    battle.getState().reset()
    world.setState({ scene: 'map' })
    world.setState({ scene, grid: { ...grid, [key]: { ...grid[key], explored: true, content: { type } } } })
  }, [scene, type])
  const tab = id => page.evaluate(id => window.nova.ui.getState().setActiveTab(id), id)
  const wealth = () => page.evaluate(() => [window.nova.bag.getState().inventory.length, window.nova.hero.getState().gold])
  const back = page.locator('.nv-strip [data-back]')
  await page.evaluate(() => window.nova.hero.setState({ gold: 1e6 }))
  for (const [scene, type, pt, name] of [['market', 'market', 'Mercado', 'Market'], ['tileMarket', 'tileMarket', 'Mercado de peças', 'Tile market'],
    ['tower', 'blueTower', 'Torre Azul', 'Blue Tower'], ['redTower', 'redTower', 'Torre Vermelha', 'Red Tower'],
    ['whiteTower', 'whiteTower', 'Torre Branca', 'White Tower'], ['home', 'empty', 'Casa', 'Home']]) {
    await press(mobile, object(page, 'party'))
    await enter(scene, type)
    assert.equal(await page.locator('.nv-place h1').textContent(), en ? name : pt)
    assert(await page.locator('.nv-room img').evaluate(async img => { await img.decode(); return img.naturalWidth > 0 }), scene + ' has its picture')
    // The open object stays; the stage leads into the room.
    await sheet(page).locator('.np-slots').waitFor()
    await press(mobile, back)
    await sheet(page).locator('.nr-actions button').first().waitFor()
    assert.equal(await back.count(), 0, 'the way in goes away')
    assert.equal(await sheet(page).evaluate(el => el.scrollWidth - el.clientWidth), 0, scene + ' overflows its table')
    const [strip, stage] = [await box(page.locator('.nv-strip')), await box(page.locator('.nv-stage'))]
    assert(strip.left >= stage.left && strip.right <= stage.right, 'the way out fits the stage')
    // The way out is always in sight.
    const [actions, table] = [await box(sheet(page).locator('.nr-actions button').last()), await box(sheet(page))]
    assert(actions.bottom <= table.bottom + 1 && actions.top >= table.top, scene + ' hides its actions')

    if (scene === 'market') {
      const offers = sheet(page).locator('.nr-offer')
      assert(await offers.count() >= 4, 'supplies, gear and arcane resources')
      const [, gold] = await wealth()
      await press(mobile, offers.first().locator('button'))
      await offers.first().getByRole('button', { name: en ? 'Bought' : 'Comprado' }).waitFor()
      assert((await wealth())[1] < gold, 'the purchase is paid')
      // Selling happens in the bag and leads back to the market.
      await press(mobile, sheet(page).getByRole('button', { name: en ? 'Sell items' : 'Vender itens' }))
      await sheet(page).locator('.ne').waitFor()
      assert.equal(await sheet(page).locator('.ne-body').count(), 0, 'the body leaves room for the sale')
      const before = await wealth()
      await press(mobile, sheet(page).locator('.ne-bag button').first())
      await press(mobile, sheet(page).locator('.ng-bar [data-strong]'))
      await sheet(page).locator('.nr').waitFor()
      const after = await wealth()
      assert(after[0] === before[0] - 1 && after[1] > before[1], 'the sale pays')
    }
    if (scene === 'tileMarket') {
      const deck = () => page.evaluate(() => window.nova.world.getState().deck.length)
      const before = await deck()
      await press(mobile, sheet(page).locator('.nr-offer button').first())
      await page.waitForFunction(count => window.nova.world.getState().deck.length === count, before + 1)
      assert(await sheet(page).locator('.nr-deck').textContent().then(text => text.includes(`${before + 1}/`)), 'the deck counts the tile')
    }
    if (scene === 'tower') {
      // The map may be the object under the room; asking for it still uncovers it.
      await tab('map')
      await press(mobile, back)
      await sheet(page).locator('.nr').waitFor()
      await tab('map')
      await sheet(page).locator('.ii-map-viewport').waitFor()
      // With another tower, the map chooses it, and giving up leads back to the tower.
      await page.evaluate(() => {
        const { world } = window.nova, { playerPos: { x, y }, grid } = world.getState()
        world.setState({ grid: { ...grid, [`${x + 6},${y}`]: { ...grid[`${x},${y}`], id: 'far-tower', x: x + 6 } } })
      })
      await press(mobile, back)
      await press(mobile, sheet(page).getByRole('button', { name: en ? 'Choose tower' : 'Escolher torre' }))
      await sheet(page).locator('.ii-map-viewport').waitFor()
      await press(mobile, sheet(page).getByRole('button', { name: en ? 'Cancel' : 'Cancelar' }).first())
      await sheet(page).locator('.nr').waitFor()
    }
  }
  await press(mobile, sheet(page).getByRole('button', { name: en ? 'Return to map' : 'Voltar ao mapa' }))
  assert.equal(await page.evaluate(() => window.nova.world.getState().scene), 'map')

  // From the map a room takes the table, and leaving uncovers the map again.
  await press(mobile, object(page, 'map'))
  await enter('redTowerVictory', 'redTower')
  await sheet(page).locator('.nr[data-scene=redTowerVictory] .nr-actions button').click()
  await sheet(page).locator('.ii-map-viewport').waitFor()

  // A lost journey tells who won and how, and starts the next one.
  await page.evaluate(() => {
    const { battle, world, hero } = window.nova
    battle.getState().startBattle({ level: 60, monsterType: 'wolf', monsterRarity: 'rare' })
    battle.setState({ log: [{ attacker: hero.getState().name, defender: 'Lobo', dmg: 12, isCrit: true }] })
    battle.getState().captureDefeat(1, 4)
    world.getState().handleDefeat()
  })
  await sheet(page).getByRole('heading', { name: en ? 'Defeated' : 'Derrota' }).waitFor()
  assert.match(await sheet(page).locator('.nr-lead').textContent(), en ? /Wolf.*level 60/ : /Lobo.*nível 60/)
  assert.equal(await sheet(page).locator('.nr-box li').count(), 1)
  await sheet(page).locator('.nr-actions button').click()
  await page.waitForFunction(() => { const s = window.nova.world.getState(); return s.scene === 'map' && !s.defeatPending })
  await sheet(page).locator('.ii-map-viewport').waitFor()
}

async function switchLayout(page, mobile, en) {
  await page.evaluate(() => window.nova.fight())
  const progress = () => page.evaluate(() => [window.nova.hero.getState().gold, window.nova.battle.getState().enemy.hp])
  const before = await progress()
  const choice = page.getByRole('group', { name: 'Interface', exact: true })
  for (const [opener, label, layout, shell] of [
    ['#nv-cog', en ? 'Classic' : 'Clássica', 'classic', '.ii-shell:not(.nv)'],
    ['.ii-settings button[aria-expanded]', en ? 'New' : 'Nova', 'nova', '.nv-stage'],
  ]) {
    await press(mobile, page.locator(opener).first())
    await press(mobile, choice.getByRole('button', { name: label, exact: true }))
    await page.locator(shell).waitFor()
    assert.equal(new URL(page.url()).searchParams.get('ui'), layout)
    assert.equal(await page.evaluate(() => localStorage['incremental-idle-interface']), layout)
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains('nova')), layout === 'nova')
    assert.deepEqual(await progress(), before, 'switching keeps the fight on the same page')
  }
}

async function trial(page, mobile, en) {
  await page.evaluate(() => {
    const { battle } = window.nova
    battle.getState().startBattle({ level: 1, monsterType: 'white_guardian', monsterRarity: 'unique' })
    battle.setState(s => ({ enemy: { ...s.enemy, hp: s.enemy.maxHp / 2 } }))
    battle.getState().startTrial()
  })
  await page.locator('.gt-guardian img[src*="vigia/white_guardian-cast"]').evaluate(img => img.decode())
  await press(mobile, page.getByTestId('guardian-trial').getByRole('button', { name: en ? 'Defend' : 'Defender' }))
  await page.locator('.gt-target img[src*="vigia/trial_target-idle"]').first().evaluate(img => img.decode())
  const [dialog, stage] = [await box(page.getByTestId('guardian-trial')), await box(page.locator('.nv-stage'))]
  for (const side of ['left', 'right', 'top', 'bottom']) assert(Math.abs(dialog[side] - stage[side]) <= 1, 'the trial covers the stage')
  let previousRight = stage.left
  for (const target of await page.locator('.gt-target').all()) {
    const { left, right, top, bottom, width } = await box(target)
    assert(width >= 80 && left >= stage.left && right <= stage.right && top >= stage.top && bottom <= stage.bottom, 'the target is in reach')
    assert(left >= previousRight, 'targets do not overlap')
    previousRight = right
  }
  await press(mobile, page.locator('.gt-target').first())
  await page.locator('.gt-target:disabled img[src*="vigia/trial_target-break"]').waitFor({ state: 'attached' })
}

function innerWidth(page) { return page.viewportSize().width }
