import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { mkdir, writeFile } from 'node:fs/promises'

const out = '.qa/live/' + (process.env.RUN || 'final')
await mkdir(out, { recursive: true })
const server = await preview({mode:'github-pages',envFile:false,base:'/',logLevel:'error',
  build:{outDir:process.env.DIST||out+'-dist'},preview:{host:'127.0.0.1',port:0}})
let browser
try {
  const origin=server.resolvedUrls.local[0].replace(/\/$/,'')
  browser = await chromium.launch({executablePath:process.env.CHROMIUM})
  for (const device of (process.env.DEVICE ? [process.env.DEVICE] : ['mobile','desktop'])) {
    const mobile = device==='mobile'
    const page=await browser.newPage({viewport:mobile?{width:430,height:932}:{width:1366,height:768},
      hasTouch:mobile,isMobile:mobile,serviceWorkers:'block'})
    const cdp=await page.context().newCDPSession(page)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('response',r=>{if(r.status()>=400)errors.push(r.url())})
    await cdp.send('Network.enable')
    await cdp.send('Network.setBlockedURLs',{urls:['https://*','wss://*']})
    await page.addInitScript(()=>{
      localStorage['incremental-idle-local-play']='1'
      for(const [key,state] of Object.entries({settings:{lang:'pt',theme:'dark'},battle:{speed:0},map:{scene:'map',autoExplore:'manual',biome:'desert'}}))
        localStorage['incremental-idle-'+key]=JSON.stringify({version:2,state})
      performance.setResourceTimingBufferSize(5000)
      window.traces=[]
      window.note=(event,details={})=>traces.push({event,t:performance.now(),...details})
      const ImageCtor=window.Image
      window.Image=class extends ImageCtor{
        constructor(...args){
          super(...args)
          this.addEventListener('load',()=>{
            if(!this.src.match(/Batedora-arco-|guard-|ranged-/))return
            const file=this.src.split('/').pop().split('?')[0]
            note('loaded',{file})
            this.decode().then(()=>note('decoded',{file}))
          })
        }
      }
    })
    await page.goto(origin+'/?ui=nova')
    await page.locator('.nv-stage').waitFor({timeout:60000})
    // Local fixture only. From the first recorded frame all decisions go through the actual controls.
    await page.evaluate(async()=>{
      const {hero,bag,map,battle,initialRandomState}=window.fixture
      const cycle=map.getState().cycle
      map.setState({cycle:{...cycle, cosmetics:{...cycle.cosmetics,ownedSkins:['ember']},
        achievements:{...cycle.achievements,lifetimePoints:cycle.achievements.points+30}}})
      battle.setState({combatRng:initialRandomState(20260617),speed:0})
      battle.getState().startBattle({level:1,monsterType:'fire_djinn',monsterRarity:'rare'})
      const {player,enemy}=battle.getState()
      battle.setState({attacker:'player',comboSize:1,hitsLeft:1,player:{...player,dodgeChance:0},enemy:{...enemy,dodgeChance:0}})
      window.fightIdle=()=>battle.getState().phase==='idle'
      window.read=()=>{
        const b=battle.getState(),h=hero.getState()
        return {skin:map.getState().cycle.cosmetics.skin,weapon:bag.getState().equippedWeapons.mainHand,
          hero:[h.heroConfig,h.attributes],hp:b.enemy.hp,hits:b.log.filter(e=>e.dmg>0).length}
      }
      bag.subscribe((next,prev)=>{
        if(next.equippedWeapons.mainHand!==prev.equippedWeapons.mainHand)note('equipped',read())
      })
      map.subscribe((next,prev)=>{
        if(next.cycle.cosmetics.skin!==prev.cycle.cosmetics.skin)note('skin',read())
      })
      battle.subscribe((next,prev)=>{
        if(next.hitLanded&&!prev.hitLanded)note('impact',read())
        if(next.phase==='attacking'&&prev.phase!=='attacking')note('start',{side:next.attacker})
      })
      document.addEventListener('click',e=>{
        const el=e.target.closest('button')
        if(!el)return
        const key=el.dataset.weapon||el.dataset.tab||el.getAttribute('aria-label')||el.innerText.split('\n')[0]
        note('click',{key,x:e.clientX,y:e.clientY,wall:Date.now(),trusted:e.isTrusted})
        if(key.startsWith('Equipar ')) requestAnimationFrame(()=>{
          const hero=document.querySelector('.nv-stage [aria-label="Hero"]')
          note('nextFrame',{key,pose:hero?.hasAttribute('data-ranged') ? hero.querySelector('canvas')?.dataset.pose : hero?'melee':'blank'})
        })
      },true)
      new PerformanceObserver(l=>l.getEntries().forEach(e=>{if(e.duration>40) note('long',{duration:e.duration,at:e.startTime})})).observe({type:'longtask'})
      let committed=''
      new MutationObserver(()=>{
        const a=document.querySelector('.nv-stage [aria-label="Hero"]')
        const pose=a ? a.hasAttribute('data-ranged') ? a.querySelector('canvas')?.dataset.pose||'empty' : 'melee' : 'blank'
        if(pose!==committed){committed=pose;note('commit',{pose})}
      }).observe(document.querySelector('.nv-stage'),{childList:true,subtree:true,attributes:true,attributeFilter:['data-pose']})
      let prev='',flight=false
      function frame(){
        const a=document.querySelector('.nv-stage [aria-label="Hero"]')
        const canvas=a?.querySelector('canvas')
        const pose=a ? a.hasAttribute('data-ranged') ? canvas?.dataset.pose||'empty' : 'melee' : 'blank'
        if(pose!==prev){
          const pixels=canvas && pose!=='empty'
          note('frame',{pose,pixels})
          prev=pose
        }
        const visible=document.querySelector('.nv-stage [data-ranged] [data-flying]')
        if(visible&&!flight)note('shot',{index:visible.dataset.frame,pose})
        flight=!!visible
        requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
    })
    const state=()=>page.evaluate(()=>window.read())
    const start=await state()
    assert.equal(start.weapon,'sword')
    assert.equal(start.skin,null)
    const sleep=ms=>page.waitForTimeout(ms)
    const tab=id=>'.nv-post [data-tab='+id+']'
    const choose=id=>'[data-weapon='+id+']'
    const equip='.ne-actions [data-strong]'
    const resume='.nv-pace [aria-label=Continuar]'
    const pause='.nv-pace [aria-label=Pausar]'
    const weapons='.ne .ng-tabs [data-tab=weapons]'
    const dump=async()=>{
      const data=await page.evaluate(()=>({events:traces,resources:performance.getEntriesByType('resource')
        .filter(r=>r.name.match(/Batedora-arco-|guard-|ranged-/)).map(r=>[r.name.split('/').pop(),r.transferSize,r.startTime,r.responseEnd])}))
      await writeFile(out+'/'+device+'.json',JSON.stringify(data,null,2))
      console.log(device,data.events.map(e=>[Math.round(e.t),e.event,e.key||e.file||e.pose||e.weapon,e.pixels]).filter(e=>e[1]!=='loaded'))
      return data.events
    }
    try{
      await page.evaluate(()=>document.fonts.ready)
      await sleep(400)
      await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:mobile?60:20,downloadThroughput:mobile?1250000:6250000,uploadThroughput:1000000})
      await cdp.send('Emulation.setCPUThrottlingRate',{rate:mobile?Number(process.env.CPU || 4):1})
      const click=async s=>{
        const el=page.locator(s+':visible').first()
        await (mobile?el.tap():el.click())
      }
      await click(tab('equips'))
      await click(weapons)
      await click(choose('bow'))
      await click(equip)
      await click(resume)
      await page.waitForFunction(()=>window.read().hits===1,null,{timeout:12000})
      await page.waitForFunction(()=>traces.some(e=>e.event==='impact') && window.fightIdle())
      await click(pause)
      await page.waitForFunction(()=>['idle','attack'].every(key=>traces.some(e=>e.event==='decoded'&&e.file.includes(key))),null,{timeout:35000})
      await click(choose('sword'))
      await click(equip)
      await sleep(300)
      assert.equal((await state()).weapon,'sword')
      await click(choose('bow'))
      await click(equip)
      await sleep(300)
      assert.equal((await state()).weapon,'bow')
      assert.equal((await state()).skin,null)
      await click(resume)
      await page.waitForFunction(()=>traces.filter(e=>e.event==='shot').length>=2 && window.read().hits===3,null,{timeout:14000})
      await page.waitForFunction(()=>window.fightIdle())
      await click(pause)
      await click(tab('quests'))
      await click('.nj [data-tab=shop]')
      await click('[data-item=ember] button')
      await sleep(400)
      const end=await state()
      assert.equal(end.skin,'ember')
      assert.deepEqual(end.hero,start.hero)
      assert.equal(end.hits,3)
      const events=await dump()
      assert.ok(events.filter(e=>e.event==='click').every(e=>e.trusted))
      assert.equal(events.filter(e=>e.event==='skin').length,1)
      const frames=events.filter(e=>e.event==='nextFrame').map(e=>e.pose)
      assert.equal(frames.length,3)
      assert.ok(['guard','idle'].includes(frames[0]))
      assert.deepEqual(frames.slice(1),['melee','idle'])
      assert.ok(events.filter(e=>e.event==='equipped').every(e=>e.skin===null))
      assert.equal(events.filter(e=>e.event==='impact').length,3)
      assert.deepEqual(events.filter(e=>e.event==='shot').map(e=>e.pose),['attack','attack'])
      assert.ok(!events.some(e=>e.pose==='blank'||e.pose==='empty'))
      assert.deepEqual(errors,[])
      console.log('PASS',device)
    }catch(e){
      await dump()
      await page.screenshot({path:out+'/'+device+'-error.png'})
      throw e
    }finally{await page.close()}
  }
}finally{await browser?.close();await server.close()}
