import type { PlacedTile } from '../../types/map'
import type { MapScene } from '../world/encounters'
import { chebyshevDistance, connectedExits, findNextStep, gridKey, samePoint, type Point } from '../world/grid.ts'

interface InteriorState {
  scene: MapScene
  grid: Record<string, PlacedTile>
  playerPos: Point
  destination: (Point & { automatic?: boolean }) | null
  blueTowerAutoTarget: (Point & { automatic?: boolean }) | null
  blueTowerEntryFrom: Point | null
  interiorEntryFrom: Point | null
}

export function isPendingScene(scene: MapScene) {
  return scene === 'redTowerVictory' || scene === 'redTowerBlocked'
}

function pendingTarget(state: InteriorState) {
  const { grid, playerPos, destination, scene, blueTowerAutoTarget } = state
  const candidates = scene === 'tower' ? [destination, blueTowerAutoTarget] : [destination]
  for (const target of candidates) {
    if (!target || samePoint(target, playerPos)) continue
    const tile = grid[gridKey(target.x, target.y)]
    if (tile && tile.content.type !== 'dungeonObstacle') return target
  }
  return null
}

// Keep the tower distance rule independent of the length of the road.
export function automaticTower(state: InteriorState, maxLevel?: number): Point | null {
  if (state.scene !== 'tower') return null
  const target = pendingTarget(state)
  if (!target) return null
  let distance = chebyshevDistance(state.playerPos, target)
  let best: Point | null = null
  for (const tile of Object.values(state.grid)) {
    if (!tile.explored || tile.content.type !== 'blueTower') continue
    const nextDistance = chebyshevDistance(tile, target)
    if (nextDistance >= distance) continue
    if (!samePoint(tile, target) && !findNextStep(state.grid, tile, target, target.automatic ? maxLevel : undefined)) continue
    best = { x: tile.x, y: tile.y }
    distance = nextDistance
  }
  return best
}

export function planInteriorExit(state: InteriorState, automatic: boolean, maxLevel?: number) {
  const { grid, playerPos, scene, interiorEntryFrom, blueTowerEntryFrom } = state
  const target = pendingTarget(state)
  // Explicit map destinations are player decisions, even if the timer expires.
  const limit = automatic && (!target || target.automatic) ? maxLevel : undefined
  const tower = automatic ? automaticTower(state, limit) : null
  const step = !tower && target ? findNextStep(grid, playerPos, target, limit) : null
  const from = scene === 'tower' ? blueTowerEntryFrom ?? interiorEntryFrom : interiorEntryFrom
  const exits = connectedExits(grid, playerPos).filter(({ x, y }) => {
    const tile = grid[gridKey(x, y)]
    return limit === undefined || tile.explored || tile.level <= limit
  })
  const next = tower ?? step ?? exits.find(exit => !samePoint(exit, from)) ?? exits[0]
  if (!next) return null
  return {
    next,
    teleport: !!tower,
    destination: (tower || step) && !samePoint(next, target) ? target : null,
  }
}
