import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdir } from 'node:fs/promises'

const out = '.qa/forge-ui'
await mkdir(out, { recursive: true })
const server = await createServer({
  envFile: false, configLoader: 'runner', cacheDir: out + '/cache', logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, hmr: false, ws: false, watch: null },
})
let browser
try {
  await new Promise(resolve => server.httpServer.listen(0, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM })
  for (const layout of ['nova', 'classic']) {
    for (const [width, height, lang] of [[390, 844, 'pt'], [1366, 768, 'en']]) {
      const name = layout + '-' + lang
      if (process.env.CASE && name !== process.env.CASE) continue
      console.log(name)
      const page = await browser.newPage({ viewport: { width, height }, isMobile: width < 600,
        hasTouch: width < 600, serviceWorkers: 'block' })
      page.setDefaultTimeout(12000)
      const errors = []
      page.on('pageerror', e => { errors.push(e.message); console.error(e.message) })
      page.on('response', res => { if (res.status() >= 400) errors.push(res.url()) })
      await page.route('**/*', r => new URL(r.request().url()).origin === origin ? r.continue() : r.abort())
      if (!process.env.MEASURE) await page.clock.install()
      await page.addInitScript(lang => {
        localStorage['incremental-idle-local-play'] = '1'
        const seed = (key, state) => { localStorage['incremental-idle-' + key] = JSON.stringify({ version: 2, state }) }
        seed('settings', { lang, theme: 'dark' })
        seed('battle', { speed: 0 })
        seed('map', { autoExplore: 'manual', scene: 'map', biome: 'desert' })
      }, lang)
      await page.goto(origin + (layout === 'nova' ? '/?ui=nova' : '/'))
      await page.locator('#battle-panel').waitFor({ state: 'attached', timeout: 45000 })
      const tab = id => page.locator((layout === 'nova' ? '.nv-post ' : '.ii-nav ') + '[data-tab=' + id + ']:visible').first().click()
      try {
        const nova = layout === 'nova'
        const arena = page.locator(nova ? '.nv-stage' : '.ii-arena').first()
        const capture = suffix => page.screenshot({path: out + '/' + name + '-' + suffix + '.png'})
        // Only seed steel, forge eligibility and ownership. Select and equip weapons through the UI.
        await page.evaluate(async () => {
          const { useInventoryStore: bag } = await import('/src/store/inventoryStore.ts')
          const { useHeroStore: hero } = await import('/src/store/heroStore.ts')
          const { useMapStore: map } = await import('/src/store/mapStore.ts')
          const { useBattleStore: battle } = await import('/src/store/battleStore.ts')
          const { initialRandomState } = await import('/src/core/simulation.ts')
          const w = bag.getState().weaponProgress
          bag.setState({ weaponProgress: { ...w, bow: { ...w.bow, level: 10 } }, weaponMaterials: { 1: 99 } })
          const cycle = map.getState().cycle
          map.setState({ cycle: { ...cycle, cosmetics: { ...cycle.cosmetics, ownedSkins: ['jade','ember'] } } })
          window.snapshot = () => {
            const b = bag.getState(), h = hero.getState()
            return { hands: b.equippedWeapons, steel: b.weaponMaterials[1], tier: b.weaponProgress.bow.tier,
              skin: map.getState().cycle.cosmetics.skin, identity: [h.heroConfig, h.attributes, h.level] }
          }
          battle.setState({ combatRng: initialRandomState(20260617), speed: 0 })
          battle.getState().startBattle({ level: 1, monsterType: 'fire_djinn', monsterRarity: 'rare' })
          const { player, enemy } = battle.getState()
          battle.setState({ attacker: 'player', comboSize: 1, hitsLeft: 1, player: { ...player, dodgeChance: 0 },
            enemy: { ...enemy, dodgeChance: 0 } })
          window.fight = battle
        })
        const read = () => page.evaluate(() => window.snapshot())
        const useSkin = async id => {
          await tab(nova ? 'quests' : 'achievements')
          await page.locator(nova ? '.nj [data-tab=shop]' : '[data-view=shop]').click()
          await page.locator('[data-item=' + id + '] button:visible').click()
        }
        await useSkin('jade')
        const start = await read()
        assert.deepEqual(start.hands, { mainHand: 'sword', offHand: 'shield' })
        assert.equal(start.skin, 'jade')
        const open = async () => {
          await tab('equips')
          if (nova) await page.locator('.nv-sheet:not([hidden]) .ne .ng-tabs [data-tab=weapons]').click()
          else await page.locator('.gear-nav button').nth(2).click()
        }
        const combat = async () => {
          await tab('battle')
          if (nova) await page.keyboard.press('Escape')
          await arena.waitFor()
        }
        const choose = (type, label) => (nova ? page.locator('[data-weapon=' + type + ']:visible')
          : page.locator('.gear-weapon-grid button').filter({ hasText: label })).click()
        const equip = () => page.locator(nova ? '.ne-actions [data-strong]:visible' : '.gear-actions .gear-primary:visible').click()
        await open()
        if (!process.env.MEASURE) {
          const stage = nova ? arena : page.locator('.mini-arena')
          const model = page.locator(nova ? '.ne-model:visible' : '.gear-weapons :is(.gear-model, .gear-scene):visible')
          const snapshot = async (host, main, off) => {
            const sprite = host.locator('canvas[data-main=' + main + '][data-off=' + off + '][data-pose=guard]')
            await sprite.waitFor({ state: 'attached' })
            return sprite.evaluate(c => c.toDataURL())
          }
          const seen = new Set()
          for (const [key, label, slot, main, off] of [
            ['dagger', /Adaga|Dagger/, 0, 'dagger', 'shield'],
            ['dagger', /Adaga|Dagger/, 1, 'dagger', 'dagger'],
            ['sword', /Espada|Sword/, 1, 'dagger', 'sword'],
            ['sword', /Espada|Sword/, 0, 'sword', 'sword'],
            ['dagger', /Adaga|Dagger/, 1, 'sword', 'dagger'],
            ['axe', /Machado|Axe/, null, 'axe', 'axe'],
            ['dagger', /Adaga|Dagger/, null, 'dagger', null],
            ['staff', /Cajado|Staff/, null, 'staff', 'staff'],
            ['sword', /Espada|Sword/, null, 'sword', null],
            ['shield', /Escudo|Shield/, null, 'sword', 'shield'],
          ]) {
            const before = await read()
            await choose(key, label)
            if (slot !== null) await page.locator(nova ? '.ne-detail .ng-chips button' : '.gear-hand-choice button').nth(slot).click()
            assert.deepEqual(await read(), before)
            const proposed = await snapshot(model, main, off ?? 'empty')
            assert(!seen.has(proposed), 'duplicate preview for ' + main + '/' + off)
            seen.add(proposed)
            if (key === 'axe' || main === 'sword' && off === 'dagger') {
              await model.scrollIntoViewIfNeeded()
              await capture(main + '-' + off)
            }
            await equip()
            assert.deepEqual((await read()).hands, { mainHand: main, offHand: off })
            if (main === 'staff') {
              const caster = stage.locator('[data-ranged=casting] canvas[data-main=staff][data-pose]')
              await caster.waitFor({ state: 'attached' })
              assert.ok(await caster.evaluate(c => c.getContext('2d').getImageData(0,0,288,288).data.some(v => v)))
              await capture('staff')
            } else assert.equal(await snapshot(stage, main, off ?? 'empty'), proposed)
          }
        }
        await choose('bow', /Arco|Bow/)
        assert.deepEqual(await read(), start)
        await capture('01-select')
        await page.locator(nova ? '.ne-actions button' : '.gear-detail button').filter({hasText:/Forjar T|Forge T/}).click()
        await capture('02-forge')
        await page.getByRole('button', {name:/Confirmar forja|Confirm forge/}).click()
        const forged = await read()
        assert.equal(forged.tier, 2)
        assert.ok(forged.steel < start.steel)
        assert.deepEqual(forged.hands, start.hands)
        assert.equal(await page.locator('[data-ranged]').count(), 0)
        const throttled = process.env.MEASURE && name === 'nova-pt'
        if (throttled) {
          const cdp = await page.context().newCDPSession(page)
          await cdp.send('Network.enable')
          await cdp.send('Network.emulateNetworkConditions',{offline:false, latency:60,downloadThroughput:1250000,uploadThroughput:625000})
          await cdp.send('Emulation.setCPUThrottlingRate',{rate:4})
          await page.evaluate(() => {

            performance.setResourceTimingBufferSize(5000)
            window.t0 = performance.now()
            window.samples = []
            new MutationObserver(() => {
              const pose = document.querySelector('[data-ranged] canvas')?.dataset.pose
              if (pose && !window.samples.find(x=>x.pose===pose)) window.samples.push({pose,ms:Math.round(performance.now()-window.t0)})
            }).observe(document.body,{subtree:true,attributes:true,attributeFilter:['data-pose']})
          })
        }
        await equip()
        const equipped = await read()
        assert.deepEqual(equipped.hands, { mainHand: 'bow', offHand: 'bow' })
        assert.deepEqual(equipped.identity, start.identity)
        const painted = async () => {
          const node = arena.locator('[data-ranged] canvas[data-pose]')
          await node.waitFor({ state: 'attached', timeout: 30000 })
          assert.ok(await node.evaluate(el => el.getContext('2d').getImageData(0,0,288,288).data.some(v=>v)))
        }
        if (nova) await painted()
        await capture('03-equipped')
        await combat()
        const actor = arena.locator('[data-ranged=archery] canvas[data-pose=idle]')
        await actor.waitFor({timeout:45000})
        if (throttled) {
          await page.waitForFunction(()=>performance.getEntriesByType('resource').some(r=>r.name.includes('ranged-idle-0.png')),null,{timeout:45000})
          console.log('LOAD',await page.evaluate(()=>JSON.stringify({poses:window.samples, sheets:performance.getEntriesByType('resource')
            .filter(r=>r.name.includes('/hero/bow/') && r.name.includes('.png'))
            .map(r=>[r.name.split('/').pop(),r.transferSize,Math.round(r.responseEnd-window.t0)])})))
        }
        const dye = () => actor.evaluate(el => getComputedStyle(el).filter)
        assert.match(await dye(), /dye-jade/)
        await painted()
        await capture('04-archer')
        await useSkin('ember')
        await combat()
        await page.waitForFunction(()=>getComputedStyle(document.querySelector('[data-ranged] canvas')).filter.includes('dye-ember'))
        assert.deepEqual((await read()).hands,equipped.hands)
        await capture('05-ember')
        await open()
        await choose('sword', /Espada|Sword/)
        assert.deepEqual((await read()).hands, equipped.hands)
        await capture('06-sword')
        await equip()
        assert.equal((await read()).hands.mainHand, 'sword')
        await combat()
        assert.equal(await arena.locator('[data-ranged]').count(),0)
        assert.equal(await arena.locator('[data-projectile=right]').count(),0)
        await capture('07-melee')
        await open()
        await choose('bow', /Arco|Bow/)
        await equip()
        await combat()
        await actor.waitFor()
        const end = await read()
        assert.deepEqual(end,{ ...equipped, skin: 'ember' })
        assert.match(await dye(), /dye-ember/)
        await painted()
        await capture('08-return')
        if (process.env.MEASURE) {
          console.log('PASS measurement', name)
          continue
        }
        // Resolve one real attack after the complete round trip, using the battle timer.
        await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 500))
        await page.evaluate(() => window.fight.getState().setSpeed(1))
        await page.clock.runFor(2300)
        const stats = () => arena.evaluate(el => {
          const b = window.fight.getState()
          return { hits: b.log.filter(v => v.dmg > 0).length, actor: el.querySelector('[data-ranged] canvas').dataset.pose,
            shots: el.querySelectorAll('[data-flying]').length, hp: b.enemy.hp }
        })
        const flight = await stats()
        assert.deepEqual([flight.hits, flight.actor, flight.shots], [0, 'attack', 1])
        await capture('09-flight')
        await page.clock.runFor(100)
        const hit = await stats()
        assert.ok(hit.hits === 1 && hit.hp < flight.hp)
        await capture('10-contact')
        await page.clock.runFor(450)
        const finish = await stats()
        assert.equal(finish.hits, 1)
        assert.equal(finish.shots, 0)
        assert.deepEqual(errors, [])
        console.log('PASS',name,JSON.stringify({hands:end.hands,skin:end.skin,tier:end.tier,steel:end.steel}))
      } catch(error) {
        await page.screenshot({path:out+'/error-'+name+'.png'})
        throw error
      } finally {await page.close()}
    }
  }
} finally { await browser?.close(); await server.close() }
