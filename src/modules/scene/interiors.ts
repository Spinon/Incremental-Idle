import type { PlacedTile } from '../../types/map'
import type { MapScene } from '../world/encounters'
import { chebyshevDistance, connectedExits, findNextStep, gridKey, samePoint, type Point } from '../world/grid.ts'

interface InteriorState {
  scene: MapScene
  grid: Record<string, PlacedTile>
  playerPos: Point
  destination: Point | null
  blueTowerAutoTarget: Point | null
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
export function automaticTower(state: InteriorState): Point | null {
  if (state.scene !== 'tower') return null
  const target = pendingTarget(state)
  if (!target) return null
  let distance = chebyshevDistance(state.playerPos, target)
  let best: Point | null = null
  for (const tile of Object.values(state.grid)) {
    if (!tile.explored || tile.content.type !== 'blueTower') continue
    const nextDistance = chebyshevDistance(tile, target)
    if (nextDistance >= distance) continue
    if (!samePoint(tile, target) && !findNextStep(state.grid, tile, target)) continue
    best = { x: tile.x, y: tile.y }
    distance = nextDistance
  }
  return best
}

export function planInteriorExit(state: InteriorState, automatic: boolean) {
  const { grid, playerPos, scene, interiorEntryFrom, blueTowerEntryFrom } = state
  const target = pendingTarget(state)
  const tower = automatic ? automaticTower(state) : null
  const step = !tower && target ? findNextStep(grid, playerPos, target) : null
  const from = scene === 'tower' ? blueTowerEntryFrom ?? interiorEntryFrom : interiorEntryFrom
  const exits = connectedExits(grid, playerPos)
  const next = tower ?? step ?? exits.find(exit => !samePoint(exit, from)) ?? exits[0]
  if (!next) return null
  return {
    next,
    teleport: !!tower,
    destination: (tower || step) && !samePoint(next, target) ? target : null,
  }
}
