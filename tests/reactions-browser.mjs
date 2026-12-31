import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdir } from 'node:fs/promises'

const out = '.qa/reactions'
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
      page.setDefaultTimeout(18000)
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
        if (layout === 'mini') await tab('map')
        const arena = page.locator(layout === 'mini' ? '.mini-arena' : layout === 'nova' ? '.nv-stage' : '.ii-arena').first()
        await arena.waitFor()
        await page.evaluate(async () => {
          const { useBattleStore: b } = await import('/src/store/battleStore.ts')
          const { useInventoryStore: bag } = await import('/src/store/inventoryStore.ts')
          const { enforceWeaponLoadout } = await import('/src/formulas/weapons.ts')
          const { initialRandomState: seed } = await import('/src/core/simulation.ts')
          window.b = b
          window.start = ([weapon, attacker, id, speed, option]) => {
            const [mainHand, off] = weapon.split('-')
            bag.setState({ equippedWeapons: enforceWeaponLoadout({ mainHand, offHand: off || null }) })
            b.setState({ combatRng: seed(20260617), speed: 0 })
            const guardian = id === 'white_guardian'
            b.getState().startBattle({ level: 1, monsterType:id, monsterRarity:guardian ? 'rare' : 'unique',
              monsterVariant:guardian ? 'boss' : option === 'golden' ? 'golden' : undefined, enraged:option === 'enraged' })
            const { player, enemy } = b.getState()
            const unit = (base, side) => ({ ...base, accuracy:0, dodgeChance:option === 'dodge' ? 1 : 0,
              hp:option === 'lethal' && side !== attacker ? 1 : 9999, maxHp:9999 })
            b.setState({ attacker, comboSize:1, hitsLeft:1, speed, player:unit(player,'player'), enemy:unit(enemy,'enemy') })
          }
        })
        await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 500))
        const run = ms => page.clock.runFor(ms)
        const speed = n => page.evaluate(n => b.getState().setSpeed(n), n)
        const state = () => arena.evaluate(el => {
          const s = window.b.getState()
          const shown = [...el.querySelectorAll('[data-reaction]:not([hidden])')]
          const layer = shown[0]
          const base = layer?.parentElement.firstElementChild
          const pixels = layer?.getContext('2d').getImageData(0,0,layer.width,layer.height).data
          return { phase:s.phase, hit:s.hitLanded, result:s.directHit?.result, attacker:s.attacker,
            remaining:s.timeline.remaining, poses:shown.length, key:layer?.dataset.reaction,
            frame:Number(layer?.dataset.frame), mode:layer?.dataset.pose, visible:pixels?.some(v=>v),
            hiddenBase:base && getComputedStyle(base).visibility==='hidden',
            shots:el.querySelectorAll('[data-flying]').length, log:s.log.length, trial:!!s.trial,
            shake:el.querySelectorAll('.anim-shake,.anim-flash').length }
        })
        const capture = async tag => page.screenshot({ path:out+'/'+name+'-'+tag+'.png',clip:await arena.boundingBox() })
        const start = async (weapon, attacker, id, n, option) => {
          await page.evaluate(options => window.start(options), [weapon,attacker,id,n,option])
          await run(n===1 ? 1399 : 390)
          for (let i=0;i<22 && await page.evaluate(()=>b.getState().phase==='idle');i++) await run(10)
          // Equipment recalculates derived hero stats on the first tick.
          if (option==='dodge' || option==='lethal') await page.evaluate(([side, opt]) => {
            b.setState(s=>({ [side]: { ...s[side], dodgeChance:opt==='dodge'?1:0,
              hp:opt==='lethal'?1:s[side].hp } }))
          },[attacker==='enemy'?'player':'enemy',option])
          const begin = await state()
          assert.equal(begin.phase,'attacking',JSON.stringify(begin))
          return begin
        }
        const resolved = async () => {
          for(let i=0;i<105 && !await page.evaluate(()=>b.getState().hitLanded);i++) await run(2)
          const hit = await state()
          assert.equal(hit.hit,true,JSON.stringify(hit))
          return hit
        }
        const impact = (s,key,frame) => {
          console.log(key,s.mode,s.frame,s.result,s.phase)
          assert(s.key===key && s.poses===1 && s.visible && s.hiddenBase && s.shake===0 && s.result==='contact'
            && s.frame===frame && s.mode==='impact',JSON.stringify(s))
        }
        const first = name==='nova-pt'
        const melee = ['wolf','giant_spider','slime','goblin','demon','bandit','scorpion','sand_serpent','mummy','vulture']
        const overlaps = id => arena.evaluate((el,id) => {
          const guard=el.querySelector('canvas[data-reaction=staff]:not([hidden])')
          const foe=el.querySelector('[aria-label="'+id+'"] canvas[data-pose=attack]')
          const canvas=document.createElement('canvas')
          const ctx=canvas.getContext('2d',{willReadFrequently:true})
          const bounds=guard.getBoundingClientRect()
          canvas.width=canvas.height=288
          const sample = node => {
            const box=node.getBoundingClientRect()
            const k=288/bounds.width
            ctx.clearRect(0,0,288,288)
            ctx.drawImage(node,(box.left-bounds.left)*k,(box.top-bounds.top)*k,box.width*k,box.height*k)
            return ctx.getImageData(0,0,288,288).data
          }
          const a=sample(guard), b=sample(foe)
          let pixels=0
          for(let i=3;i<a.length;i+=4) if(a[i]>128&&b[i]>128)pixels++
          return pixels
        }, id)
        for(const id of (first ? melee : ['wolf'])){
          await start('staff','enemy',id,1)
          await run(760)
          impact(await resolved(),'staff',9)
          const pixels=await overlaps(id)
          console.log('staff contact',id,pixels)
          await capture('staff-'+id)
          assert(pixels>0,id)
        }
        const weapons = first && !process.env.SHORT ? ['axe','bow','staff','sword','dagger','dagger-shield','sword-shield','sword-sword',
          'sword-dagger','dagger-sword','dagger-dagger'] : [lang==='en' ? 'sword-shield' : 'axe']
        for (const weapon of weapons) {
          await start(weapon,'enemy','fire_djinn',1)
          const lead = weapon==='axe'?200:300
          await run(800-lead-25)
          assert.equal((await state()).poses,0)
          await run(lead-45)
          const guard = await state()
          assert(guard.mode==='prepare' && guard.key===weapon && !guard.hit,JSON.stringify(guard))
          if(weapon===weapons[0]){
            await speed(0)
            const frozen=await state()
            await run(400)
            assert.deepEqual(await state(),frozen)
            await speed(1)
          }
          const hit=await resolved()
          impact(hit,weapon,weapon==='axe'?7:9)
          if (first || weapon===weapons[0]) await capture(weapon)
          await run(190)
          const after=await state()
          assert(after.frame>hit.frame,JSON.stringify(after))
          if (first && weapon==='staff') {
            await speed(0)
            const frozen=await state()
            await page.evaluate(()=>b.setState(s=>({log:[{dmg:1,attacker:'DoT',defender:s.player.name},...s.log]})))
            await run(400)
            assert.equal((await state()).frame,frozen.frame)
            await speed(1)
          }
          await run(620)
          assert.equal((await state()).poses,0)
        }
        for(const id of (first && !process.env.SHORT?['wolf','demon','giant_spider','slime','goblin','bandit','scorpion','sand_serpent',
          'mummy','vulture','fire_djinn','white_guardian']:['bandit','white_guardian'])){
          await start('bow','player',id,1,lang==='pt'?'golden':'enraged')
          await run(765)
          assert.equal((await state()).poses,0)
          impact(await resolved(),id,0)
          await run(220)
          if(first || id==='white_guardian')await capture(id)
          await run(800)
          assert.equal((await state()).poses,0)
        }
        for (const attacker of ['player','enemy']) {
          await start('bow',attacker,'fire_djinn',1,'dodge')
          await run(750)
          const miss=await resolved()
          assert(miss.result==='miss' && miss.shots===0 && miss.mode!=='impact',JSON.stringify(miss))
          await run(210)
          assert.equal((await state()).poses,0)
          const begin=await start('axe',attacker,'wolf',3,'lethal')
          await run(171)
          const prep=await state()
          if(attacker==='enemy') assert.equal(prep.mode,'prepare',JSON.stringify({begin,prep}))
          const finish=await resolved()
          assert.equal(finish.phase,'over',JSON.stringify(finish))
          impact(finish,attacker==='player'?'wolf':'axe',attacker==='player'?0:7)
          await capture('3x-'+attacker)
          await run(310)
          assert.equal((await state()).poses,0)
        }
        if(first){
          await start('bow','player','white_guardian',1)
          for(const hp of [60,30]){
            await page.evaluate(hp=>{
              b.setState(s=>({phase:'idle',hitLanded:false,enemy:{...s.enemy,hp,maxHp:100}}))
              b.getState().startTrial()
            },hp)
            await run(32)
            assert((await state()).trial)
            assert.equal((await state()).poses,0)
            for(let i=0;i<30 && !await page.locator('.gt-start').count();i++){
              await page.waitForTimeout(35)
              await run(100)
            }
            await page.getByTestId('guardian-trial').getByRole('button',{name:'Defender'}).evaluate(el=>el.click())
            for(const target of await page.locator('.gt-target').all())await target.evaluate(el=>el.click())
            await page.locator('.gt-target:disabled img[src*="trial_target-break"]').first().waitFor({state:'attached'})
            await run(1050)
            assert.equal((await state()).trial,false)
          }
          assert.equal(await page.evaluate(()=>b.getState().trialsDone),2)
          console.log('PASS 60%, 30%, trial_target-break')
        }
        if (first) {
          // Withhold just one required layer until after contact. The actor
          // stays whole, and resolving a late decode must not start a replay.
          let pending
          const path = '**/reactions/wolf-body.png*'
          await page.route(path, route => { pending = route })
          await start('sword','player','wolf',1)
          await run(765)
          const hit = await resolved()
          assert(pending && hit.result==='contact' && hit.poses===0)
          await pending.continue()
          await page.unroute(path)
          await run(350)
          assert.equal((await state()).poses,0)
          assert(await arena.locator('[aria-label="wolf"] canvas').first().isVisible())
          console.log('PASS late sheet fallback')
        }
        await page.emulateMedia({reducedMotion:'reduce'})
        await start('staff','enemy','fire_djinn',1)
        await run(900)
        const reduced=await state()
        assert(reduced.hit && !reduced.poses && !reduced.shots && !reduced.shake)
        assert.deepEqual(errors,[])
        console.log('PASS',name)
      } catch(error){
        await page.screenshot({path:out+'/error-'+name+'.png'})
        throw error
      } finally {await page.close()}
    }
  }
} finally {
  await browser?.close()
  await server.close()
}
