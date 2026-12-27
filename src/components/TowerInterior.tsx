import { useMemo } from 'react'
import { ArrowRight, Castle, Diamond, LogOut, Map } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { planInteriorExit } from '../modules/scene/interiors'
import { autoTileLimit } from '../modules/world/exploration'
import { useHeroStore } from '../store/heroStore'
import portal from '../assets/interiors/portal.webp'
import stars from '../assets/interiors/stars.webp'
import { InteriorScene, ExitClock } from './InteriorScene'
import { useMapStore, gridKey } from '../store/mapStore'
import { useSettingsStore } from '../store/settingsStore'
import { useUIStore } from '../store/uiStore'

export default function TowerInterior() {
  const exitBlueTower = useMapStore(s => s.exitBlueTower)
  const holdBlueTower = useMapStore(s => s.holdBlueTower)
  const level = useHeroStore(s => s.level)
  const route = useMapStore(useShallow(s => ({
    grid: s.grid, scene: s.scene, playerPos: s.playerPos, destination: s.destination,
    blueTowerAutoTarget: s.blueTowerAutoTarget, blueTowerEntryFrom: s.blueTowerEntryFrom,
    interiorEntryFrom: s.interiorEntryFrom, autoLevelGap: s.autoLevelGap,
  })))
  const { grid, playerPos, autoLevelGap } = route
  const plan = useMemo(() => planInteriorExit(route, true, autoTileLimit(level, autoLevelGap)), [route, level, autoLevelGap])
  const count = useMemo(() => Object.values(grid).filter(tile =>
    tile.content.type === 'blueTower' && tile.explored).length, [grid])
  const next = plan?.teleport ? plan.next : null
  const target = plan?.destination ?? next
  const isEn = useSettingsStore(s => s.lang === 'en')
  const pauseSceneAuto = useUIStore(s => s.pauseSceneAuto)
  const setActiveTab = useUIStore(s => s.setActiveTab)
  const setBlueTowerTeleportSelecting = useUIStore(s => s.setBlueTowerTeleportSelecting)
  const setBlueTowerTeleportOrigin = useUIStore(s => s.setBlueTowerTeleportOrigin)

  const currentTile = grid[gridKey(playerPos.x, playerPos.y)]
  const connected = count > 1
  const currentTowerExplored = currentTile?.content.type === 'blueTower' && currentTile.explored
  const hasOtherTower = count > (currentTowerExplored ? 1 : 0)

  function startTeleportSelection() {
    pauseSceneAuto()
    holdBlueTower()
    setBlueTowerTeleportOrigin({ x: playerPos.x, y: playerPos.y })
    setBlueTowerTeleportSelecting(true)
    setActiveTab('map')
  }

  return (
    <InteriorScene variant="ii-blue" art={connected ? portal : stars} timed>
      <div className="ii-heading">
        <h2><Castle />{isEn ? 'Blue Tower' : 'Torre Azul'}</h2>
        <strong><Diamond fill="currentColor" />{count} {isEn
          ? (count === 1 ? 'active tower' : 'active towers')
          : (count === 1 ? 'torre ativa' : 'torres ativas')}</strong>
      </div>
      <p>{isEn ? 'Lv.' : 'Nv.'} {currentTile?.level} · ({playerPos.x}, {playerPos.y})</p>
      <div className="ii-route">
        {next && <>{isEn ? 'Next tower' : 'Próxima torre'} <b>({next.x}, {next.y})</b> <ArrowRight /></>}
        {target ? <>{isEn ? 'Destination' : 'Destino'} <b>({target.x}, {target.y})</b></>
          : connected ? (isEn ? 'No route set.' : 'Sem rota definida.')
          : (isEn ? 'Activate another tower to travel.' : 'Ative outra torre para viajar.')}
      </div>
      <div className="ii-footer">
        <ExitClock kind="tower" teleport={!!next} />
        <div className="ii-actions">
          <button type="button" onClick={exitBlueTower} className={!connected ? 'ii-primary' : ''}>
            <LogOut />{isEn ? 'Leave' : 'Sair'}
          </button>
          <button type="button" onClick={startTeleportSelection} disabled={!hasOtherTower} className={connected ? 'ii-sky' : ''}>
            <Map />{isEn ? 'Choose tower' : 'Escolher torre'}
          </button>
        </div>
      </div>
      {(route.destination || route.blueTowerAutoTarget) &&
        <small>{isEn ? 'Choosing a tower clears your route.' : 'Abrir a seleção cancela a rota atual.'}</small>}
    </InteriorScene>
  )
}
