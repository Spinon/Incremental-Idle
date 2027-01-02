// One new hero per worker. Only PRNG cursors are seeded. No injected loot,
// stats, levels, currency, healing, tile choices, victory or guardian attempts.
self.onmessage = async ({ data: { seed, hours } }) => {
  try {
    let state = seed
    Math.random = () => ((state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 2 ** 32)
    const { initialRandomState } = await import('../src/core/simulation.ts')
    const { createJourney } = await import('../src/modules/world/deck.ts')
    const { createSession, ensureCurrentTileEncounter } = await import('../src/lib/session.ts')
    const { useHeroStore: hero } = await import('../src/store/heroStore.ts')
    const { useBattleStore: battle } = await import('../src/store/battleStore.ts')
    const { useMapStore: map } = await import('../src/store/mapStore.ts')
    const { useSpellStore: spells } = await import('../src/store/spellStore.ts')
    const { useInventoryStore: bag } = await import('../src/store/inventoryStore.ts')
    const { usePartyStore: party } = await import('../src/store/partyStore.ts')
    const { useNotifStore } = await import('../src/store/notifStore.ts')
    useNotifStore.getState().setPaused(true)
    if (hero.getState().level !== 1 || hero.getState().xp || bag.getState().inventory.length) throw Error('Not a fresh start')
    map.setState(createJourney(seed))
    battle.setState({ combatRng: initialRandomState(10000 + seed) })
    map.getState().setAutoExplore('full')
    map.getState().setAutoLevelGap(0)
    party.getState().ensureStarterNpcs(1)
    party.getState().knownNpcs.forEach((npc, i) => {
      const slot = 'slot_' + (i + 1)
      party.getState().assignToSlot(slot, npc.id)
      party.getState().setSlotMode(slot, 'follow')
    })
    bag.getState().setAutoOpenNextChest(true)
    bag.getState().setAutoSell({ enabled: true, overflow: true })
    const milestones = {}
    const levels = {}
    let peak = 0, deaths = 0, elapsed = 0
    const clock = () => spells.getState().progression?.nowMs ?? elapsed
    map.subscribe((s, old) => {
      if (s.defeatPending && !old.defeatPending) deaths++
      if (s.dungeonRun) return
      peak = Math.max(peak, s.tilesPlaced)
      for (const mark of [100, 200, 400]) {
        if (s.tilesPlaced >= mark) milestones[mark] ??= [clock(), hero.getState().level]
      }
    })
    hero.subscribe((s, old) => {
      if (s.level > old.level) levels[s.level] ??= clock()
    })
    const maintain = () => {
      if (hero.getState().freePoints) hero.getState().optimizePoints()
      bag.getState().optimizeEquipment()
      bag.getState().performAutoSell()
      for (const event of [...map.getState().interruptions]) map.getState().acknowledgeInterruption(event)
    }
    maintain()
    ensureCurrentTileEncounter()
    const session = createSession(true)
    for (let i = 1; i <= hours * 60; i++) {
      while (elapsed < i * 60000) elapsed += session.advance(i * 60000 - elapsed)
      maintain()
    }
    const { level, xp, xpToNext } = hero.getState()
    self.postMessage({ seed, elapsed, level, xp, xpToNext, levels, peak, deaths, milestones,
      followers: party.getState().getActiveFollowers().length, ...session.counters() })
  } catch (e) { self.postMessage({ error: e.stack }) }
}
