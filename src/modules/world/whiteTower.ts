import { floorAbove, type Floor } from './floors.ts'
import { DIRS, DIR_DELTA, gridKey, type Point } from './grid.ts'
import { enqueueInterruption, type Interruption } from './interruptions.ts'
import { WHITE_TOWER_TILES } from './tileScaling.ts'

export { WHITE_TOWER_TILES }
export const WHITE_TOWER_RANGE = 5

type World = Pick<Floor, 'grid' | 'biome' | 'tilesPlaced' | 'sightedCells' | 'bountyTiles'> & {
  dungeonRun: object | null
  interruptions: Interruption[]
}

// Grow the same square radius as vision from the entire footprint, including
// unexplored roads. A bend or a second branch must not shorten the distance.
function* towerSites({ grid, sightedCells, bountyTiles }: World) {
  const tiles = Object.values(grid).reverse()
  const inside = new Set(Object.keys(grid))
  let edge: Point[] = tiles
  for (let d = 1; d <= WHITE_TOWER_RANGE; d++) {
    const next: Point[] = []
    for (const tile of edge) {
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const x = tile.x + dx, y = tile.y + dy
          if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) continue
          const key = gridKey(x, y)
          if (inside.has(key)) continue
          inside.add(key)
          next.push({ x, y })
        }
      }
    }
    edge = next
  }
  const sites = new Map<string, Point>()
  for (const { x, y } of edge) {
    const key = gridKey(x, y)
    if (!bountyTiles[key] && (!sightedCells[key] || sightedCells[key].type === 'empty')) sites.set(key, { x, y })
  }

  // Search from open road ends, most recent tile first. A straight five-tile
  // extension wins over a detour. Reachable sites always take precedence.
  const queue: Point[] = []
  function visit(x: number, y: number) {
    const key = gridKey(x, y)
    if (!grid[key] && inside.delete(key)) queue.push({ x, y })
  }
  for (const tile of tiles) {
    for (const dir of tile.connections ?? []) {
      if (!DIR_DELTA[dir]) continue
      const { dx, dy } = DIR_DELTA[dir]
      visit(tile.x + dx, tile.y + dy)
    }
  }
  for (const { x, y } of queue) {
    if (sites.delete(gridKey(x, y))) yield { x, y }
    for (const dir of DIRS) {
      const { dx, dy } = DIR_DELTA[dir]
      visit(x + dx, y + dy)
    }
  }
  // The milestone still reveals a landmark if the last tile closed every exit.
  yield* sites.values()
}

/** Called at placement milestones and when restoring a pre-event journey. */
export function revealWhiteTowers(world: World) {
  if (world.dungeonRun || !floorAbove(world.biome) || world.tilesPlaced < WHITE_TOWER_TILES) return
  let due = Math.floor(world.tilesPlaced / WHITE_TOWER_TILES)
  for (const { content } of Object.values(world.grid)) if (content?.type === 'whiteTower') due--
  for (const cell of Object.values(world.sightedCells)) if (cell.type === 'whiteTower') due--
  if (due <= 0) return
  for (const focus of towerSites(world)) {
    world.sightedCells[gridKey(focus.x, focus.y)] = { type: 'whiteTower' }
    enqueueInterruption(world.interruptions, { id: 'whiteTower', focus })
    if (--due === 0) break
  }
}
