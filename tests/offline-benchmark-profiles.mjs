// Pass directly to page.evaluate in a fresh guest context on the Vite origin.
export async function prepareProfile(scenario) {
  localStorage.setItem('incremental-idle-local-play', '1')
  const save = await import('/src/store/save.ts')
  save.prepareLocalSave(reason => { throw new Error(`Benchmark save blocked: ${reason}`) })

  const { useHeroStore, xpForLevel } = await import('/src/store/heroStore.ts')
  const { useMapStore } = await import('/src/store/mapStore.ts')
  const { useBattleStore } = await import('/src/store/battleStore.ts')
  const { useInventoryStore: bag } = await import('/src/store/inventoryStore.ts')
  save.finishHydration()

  useHeroStore.setState({ name: `Offline benchmark: ${scenario}` })
  if (scenario === 'simple') {
    useMapStore.getState().setAutoExplore('manual')
    useMapStore.getState().goHome()
  } else {
    const level = 85
    useHeroStore.setState({
      level,
      xpToNext: xpForLevel(level),
      freePoints: 4,
      attributes: {
        forca: 110, vitalidade: 70, agilidade: 35, destreza: 40,
        inteligencia: 0, sabedoria: 0, carisma: 0,
      },
    })

    // A pre-placed route isolates map traversal and combat from tile-placement luck.
    const width = 16
    const length = width * 8
    const explored = 16
    const pointAt = index => {
      const y = Math.floor(index / width)
      const column = index % width
      return { x: y % 2 === 0 ? column : width - 1 - column, y }
    }
    const grid = {}
    for (let index = 0; index < length; index++) {
      const { x, y } = pointAt(index)
      const connections = []
      for (const neighbor of [index - 1, index + 1]) {
        if (neighbor < 0 || neighbor >= length) continue
        const next = pointAt(neighbor)
        connections.push(next.y < y ? 'N' : next.y > y ? 'S' : next.x < x ? 'W' : 'E')
      }
      grid[`${x},${y}`] = {
        id: `benchmark-${index}`,
        x, y, connections,
        biome: 'forest',
        level: 22,
        content: { type: 'monster', monsterType: 'wolf', monsterRarity: 'normal' },
        explored: index < explored,
      }
    }

    if (scenario === 'full') grid['0,7'].connections.push('W')
    useMapStore.setState({
      grid,
      tilesPlaced: length - 1,
      playerPos: pointAt(explored - 1),
      autoExplore: scenario === 'full' ? 'full' : 'move',
      easyTilesRemaining: 0,
      deck: [],
    })
    if (scenario === 'consumables') {
      const drink = { id: 'qa', name: 'Mana', nameEn: 'Mana', effect: 'mana', magnitude: 1, icon: 'M' }
      useHeroStore.setState({ mana: 0 })
      bag.getState().addConsumable(drink)
      bag.getState().addConsumable({ ...drink, id: 'qa-stamina', effect: 'stamina' })
      bag.getState().assignQuickslot(0, drink.id)
      bag.getState().assignQuickslot(1, 'qa-stamina')
      bag.getState().setConsumableAutoSlot(0, { enabled: true, threshold: 0.8 })
      bag.getState().setConsumableAutoSlot(1, { enabled: true, threshold: 0.05 })
    }
    if (scenario === 'dungeon') {
      const tower = { ...grid['15,0'], content: { type: 'redTower' }, explored: false }
      useMapStore.setState({ scene: 'redTower', grid: { ...grid, '15,0': tower } })
      if (!useMapStore.getState().enterRedTowerDungeon(level)) throw Error('Dungeon entry failed')
    } else useMapStore.getState().processMarketExitTile()
  }

  save.flushLocalSave()
  const map = useMapStore.getState()
  const tiles = Object.values(map.grid)
  return {
    scenario,
    scene: map.scene,
    autoExplore: map.autoExplore,
    heroLevel: useHeroStore.getState().level,
    gridTiles: tiles.length,
    exploredTiles: tiles.filter(tile => tile.explored).length,
    tilesPlaced: map.tilesPlaced,
    fogSeed: map.fogSeed,
    battlePhase: useBattleStore.getState().phase,
  }
}

// Only read live stores once the preview has been accepted and committed.
export async function readAcceptedProfile() {
  const { useMapStore } = await import('/src/store/mapStore.ts')
  const { useSpellStore } = await import('/src/store/spellStore.ts')
  const { useInventoryStore: bag } = await import('/src/store/inventoryStore.ts')
  const { grid, playerPos, scene, dungeonRun, tilesPlaced, fogSeed, autoExplore } = useMapStore.getState()
  const drinks = bag.getState().quickslots.filter(id => id?.startsWith('qa'))
  const explored = Object.values(grid).filter(tile => tile.explored).length
  return { explored, playerPos, scene, tilesPlaced, fogSeed, autoExplore, inDungeon: !!dungeonRun, drinks,
    progressMs: useSpellStore.getState().progression?.nowMs }
}
