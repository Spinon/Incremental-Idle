import assert from 'node:assert/strict'

export async function testDungeonRestore(page, url) {
  await page.addInitScript(() => localStorage.setItem('incremental-idle-local-play', '1'))
  const ready = () => page.getByRole('button', { name: 'Configurações', exact: true }).waitFor()
  const readMap = () => page.evaluate(async () => {
    const { useMapStore } = await import('/src/store/mapStore.ts')
    const { grid, playerPos, dungeonRun } = useMapStore.getState()
    return { grid, playerPos, dungeonRun }
  })

  await page.goto(url)
  await ready()
  await page.evaluate(async () => {
    const { useMapStore } = await import('/src/store/mapStore.ts')
    const origin = { ...useMapStore.getState().grid['0,0'], id: 'saved-origin' }
    useMapStore.setState({
      autoExplore: 'manual',
      grid: {
        '0,0': origin,
        '1,0': { ...origin, id: 'tower', x: 1, explored: false, content: { type: 'redTower' } },
      },
    })
  })
  const world = await readMap()
  await page.reload()
  await ready()
  assert.deepEqual(await readMap(), world, 'World reload must preserve the saved origin')

  await page.evaluate(async () => {
    const { useMapStore } = await import('/src/store/mapStore.ts')
    useMapStore.setState({ playerPos: { x: 1, y: 0 } })
    useMapStore.getState().enterRedTowerDungeon(1)
  })
  const dungeon = await readMap()
  assert.deepEqual(dungeon.dungeonRun.snapshot.grid, world.grid)
  assert.equal(dungeon.grid['-1,0'].content.type, 'dungeonObstacle')
  assert.equal(Object.hasOwn(dungeon.grid, '0,0'), false)

  await page.reload()
  await ready()
  const restored = await readMap()
  assert.equal(Object.hasOwn(restored.grid, '0,0'), false, 'Dungeon reload injected the world origin')
  assert.deepEqual(restored, dungeon)
  console.log('PASS: local reload preserves world origin, dungeon grid, walls, position and world snapshot')
}
