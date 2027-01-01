// Run with node tests/inventory-actions.mjs. Synthetic local saves only.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({
  envFile: false,
  cacheDir: '.qa/inventory-actions/cache',
  server: { host: '127.0.0.1', watch: null, port: 0 },
})
let browser
try {
  const ready = once(server.httpServer, 'listening')
  server.httpServer.listen(0, '127.0.0.1')
  await ready
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port
  browser = await chromium.launch()
  for (const [width, height, lang] of [[390, 844, 'pt'], [1366, 768, 'en']]) {
    const mobile = width < 800
    const page = await browser.newPage({
      viewport: { width, height }, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block',
    })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    page.setDefaultTimeout(10000)
    await page.route('**/*', route =>
      new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
    await page.routeWebSocket('**/*', socket =>
      new URL(socket.url()).host === new URL(origin).host ? socket.connectToServer() : socket.close())
    await page.addInitScript(language => {
      const prefix = 'incremental-idle-'
      if (localStorage[prefix + 'local-play']) return
      localStorage[prefix + 'local-play'] = '1'
      const save = (key, state) => { localStorage[prefix + key] = JSON.stringify({ version: 2, state }) }
      save('settings', { lang: language })
      save('battle', { speed: 0 })
      const tile = { id: 'entry', level: 1, x: 0, y: 0, biome: 'forest', explored: false,
        connections: ['E'], content: { type: 'monster' } }
      save('map', { scene: 'map', autoExplore: 'manual', grid: {
        '0,0': tile, '1,0': { ...tile, id: 'next', x: 1, connections: ['W'] },
      } })
      const bomb = { id: 'bomb', name: 'Bomba', nameEn: 'Bomb', icon: 'B', effect: 'physicalDamage',
        magnitude: 1, cooldownTurns: 2, rarity: 'rare', level: 12, price: 34 }
      const gear = { slot: 'chest', rarity: 'common', level: 1, stats: { def: 1 } }
      save('inventory', {
        inventory: [
          { ...gear, id: 'plate', name: 'Plate', nameEn: 'Plate', stats: { def: 30 } },
          { ...gear, id: 'spare', name: 'Spare', nameEn: 'Spare' },
        ],
        consumables: [bomb, { ...bomb, id: 'first', level: 4, magnitude: 10 }, { ...bomb, id: 'mana', name: 'Mana', nameEn: 'Mana', effect: 'mana' }],
        quickslots: ['first', 'gone', 'bomb', 'mana', 'extra'],
        chests: [{ id: 'chest', rarity: 'common', level: 1, qty: 1 }],
      })
    }, lang)
    await page.goto(origin)
    const hit = locator => mobile ? locator.tap() : locator.click()
    const nav = tab => hit(page.locator('.ii-nav:visible [data-tab=' + tab + ']'))
    const panel = page.locator('#inventory-panel')
    const button = name => panel.getByRole('button', { name })
    const slots = () => page.evaluate(async () =>
      (await import('/src/store/inventoryStore.ts')).useInventoryStore.getState().quickslots)

    await nav('consumables')
    await panel.waitFor()
    assert.deepEqual(await slots(), ['bomb', null, null, 'mana'])
    await page.evaluate(async () => {
      const bag = (await import('/src/store/inventoryStore.ts')).useInventoryStore.getState()
      bag.assignQuickslot(3, 'gone')
      for (const index of [-1, 0.5, 4]) bag.assignQuickslot(index, 'mana')
    })
    assert.deepEqual(await slots(), ['bomb', null, null, 'mana'])
    await hit(button(/^Auto$/))
    await hit(button(/^Auto · 1$/))
    await panel.locator('select[aria-label$=" 1"]').selectOption('0.5')
    assert.match(await panel.innerText(), /(HP inimigo|Enemy HP) ≤ 50%/)
    await hit(button(/^Auto$/))
    await hit(button(/Assign to quickslot|Atribuir atalho/).first())
    await hit(page.locator('.mini-groups button').first())
    const mini = page.locator('.mini-slots button').first()
    assert.equal(await mini.locator('.ii-supply-count').innerText(), '2')
    await hit(mini)
    assert.equal(await mini.locator('.ii-supply-count').innerText(), '1')
    assert(await mini.isDisabled(), 'cooldown still applies on the next dose')
    assert.equal((await slots())[0], 'bomb')
    await page.reload()
    await nav('consumables')
    assert.equal((await slots())[0], 'bomb')
    await page.evaluate(async () => {
      const bag = (await import('/src/store/inventoryStore.ts')).useInventoryStore.getState()
      const next = bag.consumables[0]
      if (next.qty !== 1 || next.magnitude !== 10 || 'level' in next) throw Error('lost legacy dose')
      const { useSpellStore } = await import('/src/store/spellStore.ts')
      useSpellStore.setState({ cooldowns: {} })
    })
    await hit(button(/Assign to quickslot|Atribuir atalho/).first())
    if (!await mini.isVisible()) await hit(page.locator('.mini-groups button').first())
    await hit(mini)
    await panel.getByText(/pick a slot|escolha um slot/).waitFor({ state: 'hidden' })
    await hit(button(/^(Quickslot|Atalho) 4:/))
    await page.reload()
    await nav('equips')
    assert.deepEqual(await slots(), [null, null, null, 'mana'])

    await hit(button(/Chests|Baús/))
    await hit(panel.locator('.gear-chest-grid button').first())
    await page.evaluate(async () => {
      const { tickChestOpening } = await import('/src/lib/chestOpening.ts')
      const { getHeroDerived } = await import('/src/lib/heroDerived.ts')
      const { initialRandomState } = await import('/src/core/simulation.ts')
      const { useInventoryStore } = await import('/src/store/inventoryStore.ts')
      useInventoryStore.setState({ chestRng: initialRandomState(1) })
      tickChestOpening(60000, getHeroDerived())
    })
    await hit(page.getByRole('button', { name: /Ver Inventário|View Inventory/ }))
    await panel.locator('.gear-grid').waitFor()

    const gold = await page.evaluate(async () => {
      const { useMapStore } = await import('/src/store/mapStore.ts')
      const { useHeroStore } = await import('/src/store/heroStore.ts')
      const { grid } = useMapStore.getState()
      useMapStore.setState({ scene: 'market', playerPos: { x: 0, y: 0 },
        grid: { ...grid, '0,0': { ...grid['0,0'], content: { type: 'market' } } } })
      return useHeroStore.getState().gold
    })
    await hit(button(/^Vender$|^Sell$/))
    assert.equal(await page.evaluate(async () =>
      (await import('/src/store/uiStore.ts')).useUIStore.getState().sceneAuto.paused), true)
    await hit(button(/Plate/))
    await hit(button(/^Otimizar$|^Optimize$/))
    const confirm = panel.locator('.gear-actions .gear-primary')
    assert.equal(await confirm.isDisabled(), true)
    assert.match(await panel.getByRole('status').innerText(), /: 0$/)
    await page.evaluate(async () => {
      const { useInventoryStore } = await import('/src/store/inventoryStore.ts')
      useInventoryStore.getState().unequipSlot('chest')
    })
    await hit(button(/Plate/))
    await hit(button(/Spare/))
    await hit(button(/^Otimizar$|^Optimize$/))
    assert.match(await panel.getByRole('status').innerText(), /: 1$/)
    await hit(confirm)
    await page.locator('#market-panel').waitFor()
    assert.deepEqual(await page.evaluate(async () => {
      const { useInventoryStore } = await import('/src/store/inventoryStore.ts')
      const { useHeroStore } = await import('/src/store/heroStore.ts')
      const bag = useInventoryStore.getState()
      return [bag.equipment.chest?.id, bag.inventory.some(i => i.id === 'spare'), useHeroStore.getState().gold]
    }), ['plate', false, gold + 1])
    assert.deepEqual(errors, [])
    await page.close()
    console.log('PASS inventory actions', width, lang)
  }
} finally {
  await browser?.close()
  await server.close()
}
