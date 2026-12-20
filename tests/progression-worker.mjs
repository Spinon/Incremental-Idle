import assert from 'node:assert/strict'

// Test-only worker: no Zustand or storage dependencies allowed in the engine.
export async function testProgressionWorker(page, url) {
  await page.addInitScript(() => {
    localStorage['incremental-idle-local-play'] = '1'
    const persist = state => JSON.stringify({ state, version: 2 })
    localStorage['incremental-idle-hero'] = persist({ level: 1, skipCharges: 2 })
    localStorage['incremental-idle-battle'] = persist({ speed: 0 })
    localStorage['incremental-idle-spells'] = persist({ wordBitCredits: 1, wordBits: { ignis: 1 } })
  })
  await page.goto(url)
  await page.getByRole('button', { name: 'Configurações', exact: true }).waitFor()
  const result = await page.evaluate(async () => {
    const { useHeroStore } = await import('/src/store/heroStore.ts')
    const { useSpellStore } = await import('/src/store/spellStore.ts')
    const { captureLocalSaveSnapshot } = await import('/src/store/save.ts')
    const snapshot = captureLocalSaveSnapshot({ markChanged: false })
    const module = new URL('/src/modules/progression/simulation.ts', location.origin)
    const source = `
      import { progression, readProgress } from '${module}'
      onmessage = ({ data }) => {
        const start = progression.start(readProgress(data), 3)
        const hour = 3600000
        postMessage(progression.run(start, [
          { atMs: hour, value: { type: 'skip' } },
          { atMs: hour, value: { type: 'rates', rates: { level: 2, inteligencia: 0, sabedoria: 0 } } },
          { atMs: hour, value: { type: 'wordBit', source: 'purchase' } },
          { atMs: hour * 4, value: { type: 'wordBit', source: 'reward' } },
          { atMs: hour * 4, value: { type: 'wordBit', source: 'purchase' } },
        ], hour * 4))
      }
    `
    const path = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
    const worker = new Worker(path, { type: 'module' })
    try {
      const { checkpoint, events } = await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Worker timeout')), 10000)
        worker.onerror = error => reject(new Error(error.message || 'Worker import failed'))
        worker.onmessage = e => { clearTimeout(timeout); resolve(e.data) }
        worker.postMessage(snapshot)
      })
      const { progression, readProgress, saveCursor } = await import('/src/modules/progression/simulation.ts')
      useSpellStore.setState({ progression: saveCursor(progression.start(readProgress(snapshot), 3), 3) })
      const hero = useHeroStore.getState()
      const spells = useSpellStore.getState()
      const untouched = spells.wordSand === 0 && hero.skipCharges === 2
      hero.tickResources(3600000, 1, spells.advanceProgression(3600000))
      hero.consumeSkipCharge()
      useHeroStore.setState({ level: 2 })
      spells.generateWordBit()
      hero.tickResources(10800000, 1, spells.advanceProgression(10800000))
      spells.grantRandomWordBits(1)
      spells.generateWordBit()
      const { wordSand, wordBits, earnedWordIds, wordBitCredits } = useSpellStore.getState()
      const { skipCharges } = useHeroStore.getState()
      return { untouched, simulated: checkpoint.state, events, rng: checkpoint.rng,
        saved: useSpellStore.getState().progression,
        actual: { skipCharges, wordSand, wordBits, earnedWordIds, wordBitCredits } }
    } finally {
      worker.terminate()
      URL.revokeObjectURL(path)
    }
  })
  assert.ok(result.untouched)
  assert.deepEqual(result.saved.rng, result.rng)
  assert.equal(result.saved.nowMs, 14400000)
  assert.deepEqual(result.events.filter(e => e.value.type === 'wordBit').map(e => e.value.id),
    ['ignis', 'unda', 'aura'])
  for (const [key, value] of Object.entries(result.actual)) {
    if (key === 'wordSand') assert.ok(Math.abs(value - result.simulated[key]) < 1e-9)
    else assert.deepEqual(value, result.simulated[key], key)
  }
  console.log('PASS: isolated worker replay matches hero and spell stores across rate change, skip and word rolls')
}
