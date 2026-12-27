import { useEffect } from 'react'
import { useUIStore, type SceneAutoKind } from '../store/uiStore'

import { useMapStore } from '../store/mapStore'
import { useInventoryStore } from '../store/inventoryStore'
import { HOME_MS, INTERIOR_MS as EXIT_MS } from '../lib/session'

export const BLOCKED_RETURN_MS = 2500

// Interactions belong to the current room, not to a mounted panel. The
// countdown itself advances in session.ts, including when another tab is open.
export function useSceneLifecycle(paused: boolean) {
  const scene = useMapStore(s => s.scene)
  const position = useMapStore(s => s.scene === 'map' ? null : s.playerPos)
  const restart = useMapStore(s => s.defeatPending || s.stuckPending)
  // The picker survives tab changes, but never a departure from its origin.
  useEffect(() => {
    const origin = useUIStore.getState().blueTowerTeleportOrigin
    if (!origin || (scene === 'tower' && position?.x === origin.x && position.y === origin.y)) return
    useUIStore.setState({ blueTowerTeleportSelecting: false, blueTowerTeleportOrigin: null })
  }, [scene, position?.x, position?.y])

  useEffect(() => {
    if (paused || scene === 'map' || scene === 'redTowerVictory') return
    if (scene === 'redTowerBlocked') {
      const timer = window.setTimeout(() => {
        const map = useMapStore.getState()
        if (map.scene === 'redTowerBlocked') map.completeRedTowerDungeon(false)
      }, BLOCKED_RETURN_MS)
      return () => window.clearTimeout(timer)
    }
    const ui = useUIStore.getState()
    const kind = scene === 'tileMarket' ? 'market' : scene
    ui.configureSceneAuto(kind, kind === 'home' ? HOME_MS : EXIT_MS, kind !== 'home' || restart)
    return () => ui.clearSceneAuto(kind)
  }, [paused, scene, position, restart])

  useEffect(() => {
    if (paused || scene === 'market') return
    const bag = useInventoryStore.getState()
    if (bag.sellMode) bag.setSellMode(false)
  }, [paused, scene])
}

export function useInteriorTimer(kind: Exclude<SceneAutoKind, 'home'>) {
  const scene = useUIStore(s => s.sceneAuto)
  const pauseSceneAuto = useUIStore(s => s.pauseSceneAuto)

  const elapsed = scene.kind === kind ? scene.elapsedMs : 0
  return {
    paused: scene.kind === kind && scene.paused,
    pauseSceneAuto,
    pct: Math.min(100, elapsed / EXIT_MS * 100),
    sec: Math.ceil(Math.max(0, EXIT_MS - elapsed) / 1000),
  }
}
