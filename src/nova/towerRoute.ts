import { useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { planInteriorExit } from '../modules/scene/interiors'
import { autoTileLimit } from '../modules/world/exploration'
import { useHeroStore } from '../store/heroStore'
import { useMapStore } from '../store/mapStore'

/** Where the hero goes when leaving the Blue Tower. */
export function useTowerRoute() {
  const level = useHeroStore(s => s.level)
  const route = useMapStore(useShallow(s => ({
    grid: s.grid, scene: s.scene, playerPos: s.playerPos, destination: s.destination,
    blueTowerAutoTarget: s.blueTowerAutoTarget, blueTowerEntryFrom: s.blueTowerEntryFrom,
    interiorEntryFrom: s.interiorEntryFrom, autoLevelGap: s.autoLevelGap,
  })))
  return useMemo(() => {
    const plan = route.scene === 'tower' ? planInteriorExit(route, true, autoTileLimit(level, route.autoLevelGap)) : null
    const next = plan?.teleport ? plan.next : null
    return { next, target: plan?.destination ?? next, chosen: !!(route.destination || route.blueTowerAutoTarget) }
  }, [route, level])
}

export const activeTowers = (grid: ReturnType<typeof useMapStore.getState>['grid']) =>
  Object.values(grid).filter(tile => tile.content.type === 'blueTower' && tile.explored).length
