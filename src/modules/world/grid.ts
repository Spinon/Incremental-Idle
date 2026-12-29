import type { Direction, MapTile, PlacedTile, TileContent } from '../../types/map'

export type Point = { x: number; y: number }
type Grid = Record<string, PlacedTile>
type Bounds = { minX: number; minY: number; maxX: number; maxY: number }

export const DUNGEON_BOUNDS = { minX: 0, minY: 0, maxX: 9, maxY: 9 } as const
export const DIRS: Direction[] = ['N', 'S', 'E', 'W']
export const DIR_OPPOSITE: Record<Direction, Direction> = { N: 'S', S: 'N', E: 'W', W: 'E' }
export const DIR_DELTA: Record<Direction, { dx: number; dy: number }> = {
  N: { dx: 0, dy: -1 },
  S: { dx: 0, dy: 1 },
  E: { dx: 1, dy: 0 },
  W: { dx: -1, dy: 0 },
}

export function gridKey(x: number, y: number): string { return `${x},${y}` }

export function samePoint(a: Point | null | undefined, b: Point | null | undefined): boolean {
  return !!a && !!b && a.x === b.x && a.y === b.y
}

export function chebyshevDistance(a: Point, b: Point): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))
}

export function isInteriorContentType(type: TileContent['type']): boolean {
  return type === 'market' || type === 'tileMarket' || type === 'quest' || type === 'redTower' || type === 'whiteTower'
}

function opens(tile: PlacedTile, dir: Direction): boolean {
  return tile.content.type !== 'dungeonObstacle' && tile.connections.includes(dir)
}

export function connectedExits(grid: Grid, current: Point): Point[] {
  const tile = grid[gridKey(current.x, current.y)]
  if (!tile || tile.content.type === 'dungeonObstacle') return []

  const exits: Point[] = []
  // Connection order breaks ties for both navigation and interior exits.
  for (const dir of tile.connections) {
    const { dx, dy } = DIR_DELTA[dir]
    const next = { x: current.x + dx, y: current.y + dy }
    const neighbor = grid[gridKey(next.x, next.y)]
    if (neighbor && opens(neighbor, DIR_OPPOSITE[dir])) exits.push(next)
  }
  return exits
}

type Route = { point: Point; first: Point; steps: number }

function* routes(grid: Grid, from: Point, canEnter: (tile: PlacedTile) => boolean, maxSteps = Infinity) {
  const visited = new Set([gridKey(from.x, from.y)])
  const queue: Route[] = [{ point: from, first: from, steps: 0 }]
  for (let i = 0; i < queue.length; i++) {
    const { point, first, steps } = queue[i]
    if (steps >= maxSteps) continue
    for (const next of connectedExits(grid, point)) {
      const key = gridKey(next.x, next.y)
      if (visited.has(key) || !canEnter(grid[key])) continue
      // A rejected edge must not hide a valid approach from another side.
      visited.add(key)
      const route = { point: next, first: steps === 0 ? next : first, steps: steps + 1 }
      queue.push(route)
      yield route
    }
  }
}

export function findNearestUnexplored(grid: Grid, from: Point, maxLevel?: number): Point | null {
  const accessible = (tile: PlacedTile) => tile.explored || maxLevel === undefined || tile.level <= maxLevel
  for (const { point } of routes(grid, from, accessible)) {
    if (!grid[gridKey(point.x, point.y)].explored) return point
  }
  return null
}

export function findNextStep(grid: Grid, from: Point, destination: Point, maxLevel?: number): Point | null {
  if (samePoint(from, destination)) return null
  for (const { point, first } of routes(grid, from, tile => tile.explored || maxLevel === undefined || tile.level <= maxLevel)) {
    if (samePoint(point, destination)) return first
  }
  return null
}

export function findTeleportCandidates(
  grid: Grid,
  from: Point,
  radius: number,
  target: 'explored' | 'blueTower',
): Point[] {
  if (!grid[gridKey(from.x, from.y)]?.explored) return []
  const maxSteps = Math.max(1, Math.floor(radius))
  const results: Point[] = []
  for (const { point } of routes(grid, from, tile => tile.explored, maxSteps)) {
    const type = grid[gridKey(point.x, point.y)].content.type
    if (target === 'blueTower' ? type === 'blueTower' : !isInteriorContentType(type)) results.push(point)
  }
  return results
}

function inBounds(x: number, y: number, bounds?: Bounds): boolean {
  return !bounds || (x >= bounds.minX && y >= bounds.minY && x <= bounds.maxX && y <= bounds.maxY)
}

// Compute the constraints once per empty slot, not once per deck tile.
function placementSlot(grid: Grid, x: number, y: number, bounds?: Bounds) {
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y) || !inBounds(x, y, bounds) || grid[gridKey(x, y)]) return null
  const required: Direction[] = []
  const blocked: Direction[] = []
  for (const dir of DIRS) {
    const { dx, dy } = DIR_DELTA[dir]
    const nx = x + dx, ny = y + dy
    const neighbor = grid[gridKey(nx, ny)]
    if (!inBounds(nx, ny, bounds)) blocked.push(dir)
    else if (neighbor) {
      if (opens(neighbor, DIR_OPPOSITE[dir])) required.push(dir)
      else blocked.push(dir)
    }
  }
  return required.length ? { required, blocked } : null
}

function fits(slot: NonNullable<ReturnType<typeof placementSlot>>, tile: MapTile): boolean {
  return slot.required.every(dir => tile.connections.includes(dir))
    && !slot.blocked.some(dir => tile.connections.includes(dir))
}

export function canPlaceTile(grid: Grid, tile: MapTile, x: number, y: number, bounds?: Bounds): boolean {
  const slot = placementSlot(grid, x, y, bounds)
  return !!slot && fits(slot, tile)
}

export function* validPlacements(
  grid: Grid,
  deck: MapTile[],
  bounds?: Bounds,
) {
  if (!deck.length) return
  const seen = new Set<string>()
  for (const source of Object.values(grid)) {
    if (source.content.type === 'dungeonObstacle') continue
    for (const dir of source.connections) {
      const { dx, dy } = DIR_DELTA[dir]
      const x = source.x + dx, y = source.y + dy
      const key = gridKey(x, y)
      if (grid[key] || seen.has(key)) continue
      seen.add(key)
      const slot = placementSlot(grid, x, y, bounds)
      if (!slot) continue
      for (const tile of deck) {
        if (fits(slot, tile)) yield { tileId: tile.id, x, y }
      }
    }
  }
}

export function findValidPlacements(grid: Grid, deck: MapTile[], bounds?: Bounds) {
  return Array.from(validPlacements(grid, deck, bounds))
}
