import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdir } from 'node:fs/promises'

const staff = process.argv.includes('--staff')
const weapon = staff ? 'staff' : 'bow'
const impactFrame = staff ? 8 : 5
const out = '.qa/' + weapon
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
  for (const layout of ['nova', 'classic', 'mini']) {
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
      await page.clock.install()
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
        await tab('equips')
        if (layout === 'nova') {
          await page.locator('.nv-sheet:not([hidden]) [data-hand=offHand]').click()
          await page.locator('[data-weapon=' + weapon + ']:visible').click()
          await page.locator('.ne-actions [data-strong]:visible').click()
        } else {
          await page.locator('.gear-nav button').nth(2).click()
          await page.locator('.gear-weapon-grid button').filter({ hasText: staff ? /Cajado|Staff/ : /Arco|Bow/ }).click()
          await page.locator('.gear-actions .gear-primary').click()
        }
        await tab(layout === 'mini' ? 'map' : 'battle')
        if (layout === 'nova') await page.keyboard.press('Escape')
        await page.evaluate(async weapon => {
          const { useBattleStore: battle } = await import('/src/store/battleStore.ts')
          const { useInventoryStore: bag } = await import('/src/store/inventoryStore.ts')
          const { initialRandomState } = await import('/src/core/simulation.ts')
          if (bag.getState().equippedWeapons.mainHand !== weapon) throw Error(weapon + ' not equipped')
          window.battle = battle
          window.start = (attacker, monsterType = 'fire_djinn') => {
            battle.setState({ combatRng: initialRandomState(20260617), speed: 0 })
            battle.getState().startBattle({ level: 1, monsterType, monsterRarity: 'rare' })
            const { player, enemy } = battle.getState()
            battle.setState({ attacker, comboSize: 1, hitsLeft: 1,
              player: { ...player, dodgeChance: 0 }, enemy: { ...enemy, dodgeChance: 0 } })
          }
          window.start('player')
        }, weapon)
        const arena = page.locator(layout === 'mini' ? '.mini-arena' : layout === 'nova' ? '.nv-stage' : '.ii-arena').first()
        await arena.locator('[data-ranged] canvas[data-pose=idle]').waitFor()
        await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 800))
        if (name === 'nova-pt') {
          const contacts = await page.evaluate(async projectile => {
            const { shotTarget } = await import('/src/components/battle/shots.ts')
            const { default: clips } = await import('/src/assets/monsters/clips.json')
            const canvas = document.createElement('canvas')
            canvas.width = canvas.height = 128
            const ctx = canvas.getContext('2d', { willReadFrequently: true })
            const checks = {}
            for (const [id, clip] of Object.entries(clips)) {
              const image = new Image()
              image.src = '/src/assets/monsters/' + id + '-body.png'
              await image.decode()
              const target = shotTarget(projectile, id, 212)
              const scale = clip.size / 128
              const x = Math.round(64 + (target.x - 212) / scale)
              const y = Math.round(clip.pivot + (target.y + clip.lift) / scale)
              checks[id] = 0
              for (let i = 0; i < clip.idle.length; i++) {
                ctx.clearRect(0, 0, 128, 128)
                ctx.drawImage(image, -128 * i, 0)
                const row = ctx.getImageData(0, y, 128, 1).data
                const edge = Math.floor(row.findIndex((v, j) => j % 4 === 3 && v > 128) / 4)
                if (row[x * 4 + 3] <= 128 || (x - edge) * scale >= 7) throw Error(id + ' pose ' + i)
                checks[id]++
              }
            }
            return checks
          }, staff ? 'amethyst' : 'arrow')
          console.log('Contacts', contacts)
          assert.equal(Object.keys(contacts).length, 11)
        }
        const capture = async suffix => page.screenshot({ path: out + '/' + name + '-' + suffix + '.png', clip: await arena.boundingBox() })
        const state = () => arena.evaluate(el => {
          const { phase, player, enemy, log, hitLanded, attacker, timeline } = window.battle.getState()
          const hero = el.querySelector('[data-ranged]')
          const actor = hero.querySelector('canvas')
          const p = el.querySelector('[data-projectile=' + (attacker === 'enemy' ? 'left' : 'right') + ']')
          const visible = [...el.querySelectorAll('[data-projectile]')].filter(node => node.style.visibility === 'visible')
          return { hp: attacker === 'enemy' ? player.hp : enemy.hp, hits: log.filter(e => e.dmg > 0).length,
            phase, hitLanded, remaining: timeline.remaining, count: visible.length,
            layers: p.childElementCount, x: p.getBoundingClientRect().left, frame: Number(p.dataset.frame),
            actor: actor.dataset.pose, index: Number(actor.dataset.frame), anchor: hero.getBoundingClientRect().x,
            lunging: !!el.querySelector('.anim-attack-left, .anim-attack-right') }
        })
        const speed = n => page.evaluate(n => window.battle.getState().setSpeed(n), n)
        for (const side of ['player', 'enemy']) {
          if (side === 'enemy') await page.evaluate(() => window.start('enemy'))
          await speed(1)
          await page.clock.runFor(1400)
          for (let i = 0; i < 205 && (await state()).phase === 'idle'; i++) await page.clock.runFor(1)
          const start = await state()
          console.log(side, 'start', start)
          assert.equal(start.phase, 'attacking')
          assert.equal(start.lunging, false)
          await page.clock.runFor(570)
          assert.equal((await state()).count, 0)
          await capture(side + '-charge')
          const casting = staff && side === 'player'
          assert.equal(await arena.locator('[data-charging]').count(), casting ? 1 : 0)
          await page.clock.runFor(casting ? 190 : 130)
          assert.equal(await arena.locator('[data-charging]').count(), 0)
          const flight = await state()
          console.log(side, 'flight', flight)
          assert.ok(!flight.hitLanded && flight.hits === 0 && flight.count === 1)
          assert.equal(flight.layers, side === 'enemy' || casting ? 4 : 3)
          assert.equal(flight.anchor, start.anchor)
          await capture(side + '-flight')
          await speed(0)
          const paused = await state()
          await page.clock.runFor(400)
          assert.deepEqual(await state(), paused)
          await speed(1)
          await page.clock.runFor(casting ? 39 : 99)
          assert.equal((await state()).hits, 0)
          await page.clock.runFor(1)
          const impact = await state()
          console.log(side, 'impact', impact)
          const painted = await arena.evaluate(el => ['[data-ranged]', '[aria-label=fire_djinn]'].every(selector => {
            const canvas = el.querySelector(selector + ' canvas')
            return canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.some(v => v)
          }))
          assert.ok(painted, 'both actors visible on the contact frame')
          await capture(side + '-impact')
          assert.ok(impact.hitLanded && impact.hits === 1 && impact.hp < start.hp)
          assert.ok(impact.count === 1 && impact.frame === (side === 'enemy' ? 4 : impactFrame))
          assert.equal(impact.x > flight.x, side === 'player')
          // 320 ms of amethyst fragments plus the tick and paint boundaries.
          await page.clock.runFor(casting ? 360 : 340)
          assert.equal((await state()).count, 0)
          await speed(2)
          await page.clock.runFor(480)
          assert.equal((await state()).hits, 1)
        }
        if (name === 'nova-pt') {
          // A 3x tick spans 600 ms. Even a lethal hit crossing the 800 ms
          // boundary must show the first impact once, without the sword finish.
          await page.evaluate(() => {
            window.start('player', 'slime')
            const b = window.battle.getState()
            window.battle.setState({ phase: 'attacking', speed: 3,
              enemy: { ...b.enemy, hp: 1 }, timeline: { ...b.timeline, stage: 'attacking', remaining: 200 } })
          })
          await page.clock.runFor(20)
          for (let i = 0; i < 205 && !(await state()).hitLanded; i++) await page.clock.runFor(1)
          const lethal = await state()
          console.log('3x lethal', lethal)
          assert.ok(lethal.phase === 'over' && lethal.count === 1 && lethal.frame === impactFrame && lethal.hits === 1)
          assert.equal(lethal.lunging, false)
          await page.clock.runFor(200)
          assert.equal((await state()).count, 0)
          assert.equal((await state()).hits, 1)
        }
        await page.emulateMedia({ reducedMotion: 'reduce' })
        await page.evaluate(() => { window.start('player'); window.battle.getState().setSpeed(1) })
        await page.clock.runFor(2300)
        assert.equal((await state()).actor, 'idle')
        assert.equal((await state()).count, 0)
        await page.clock.runFor(200)
        assert.equal((await state()).hits, 1)
        if (name === 'nova-pt') {
          const sequence = await page.evaluate(async () => {
            const { startSpriteClock } = await import('/src/components/battle/spriteClock.ts')
            const prev = window.battle.getState().timeline
            const tick = remaining => window.battle.setState({ timeline: { ...prev, stage: 'attacking:hit', remaining } })
            try {
              tick(1200)
              const ref = { current: { attacking: true, hit: false, encounter: 7, remaining: 0, ms: 799 } }
              const draw = startSpriteClock(ref, { attacking: true, hit: true, speed: 1, encounter: 7 }, 2200, 0)
              const poses = [draw(0), draw(300)]
              tick(980) // Catch-up at 1,020 ms must not bring back expired contact.
              return [...poses, draw(310), draw(400)]
            } finally { window.battle.setState({ timeline: prev }) }
          })
          console.log('Delayed tick', sequence)
          assert.deepEqual(sequence, [800, 1100, 1100, 1110])
        }
        assert.deepEqual(errors, [])
        console.log('PASS', name)
      } catch (error) {
        await page.screenshot({ path: out + '/error-' + name + '.png' })
        throw error
      } finally { await page.close() }
    }
  }
} finally {
  await browser?.close()
  await server.close()
}
