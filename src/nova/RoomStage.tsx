import { Pause } from 'lucide-react'
import dungeon from '../assets/interiors/dungeon.webp'
import house from '../assets/interiors/house-mobile.webp'
import market from '../assets/interiors/market.webp'
import portal from '../assets/interiors/portal.webp'
import sealed from '../assets/interiors/sealed.webp'
import stars from '../assets/interiors/stars.webp'
import tiles from '../assets/interiors/tiles.webp'
import { BLOCKED_RETURN_MS } from '../hooks/useInteriorTimer'
import { floorBelow } from '../modules/world/floors'
import { gridKey, useMapStore } from '../store/mapStore'
import { useUIStore } from '../store/uiStore'
import white from './art/branca.webp'
import whiteOpen from './art/branca-aberta.webp'
import { activeTowers, useTowerRoute } from './towerRoute'

function pictureOf({ scene, grid, playerPos, biome, guardianDefeated }: ReturnType<typeof useMapStore.getState>) {
  switch (scene) {
    case 'home': return house
    case 'market': return market
    case 'tileMarket': return tiles
    case 'tower': return activeTowers(grid) > 1 ? portal : stars
    case 'whiteTower': return floorBelow(biome) || guardianDefeated ? whiteOpen : white
    case 'redTower': return grid[gridKey(playerPos.x, playerPos.y)]?.explored ? sealed : dungeon
    case 'redTowerBlocked': return sealed
    case 'redTowerVictory': return dungeon
    default: return undefined
  }
}

/** The room takes the whole stage. */
export function RoomPicture() {
  const picture = useMapStore(pictureOf)
  const scene = useMapStore(s => s.scene)
  return picture ? <div className="nv-room" data-scene={scene}><img src={picture} alt="" draggable={false} /></div> : null
}

const BACK: Record<string, [pt: string, en: string]> = {
  home: ['Ver casa', 'View home'], market: ['Ver ofertas', 'View offers'], tileMarket: ['Ver ofertas', 'View offers'],
  redTowerVictory: ['Ver prêmios', 'View rewards'],
}

/** The way out, where the speeds of the fight were. */
export function RoomStrip({ en, open, onRoom }: { en: boolean; open: boolean; onRoom(): void }) {
  const scene = useMapStore(s => s.scene)
  const { active, paused, elapsedMs, durationMs } = useUIStore(s => s.sceneAuto)
  const { next } = useTowerRoute()
  const say = (pt: string, english: string) => en ? english : pt
  const left = Math.max(0, durationMs - elapsedMs), seconds = `${Math.ceil(left / 1000)} s`
  const blocked = scene === 'redTowerBlocked', home = scene === 'home'

  const text = blocked ? say('Voltando à Torre Vermelha…', 'Returning to the Red Tower…')
    : !active ? say('A luta espera por você', 'The fight is waiting for you')
    : home ? (paused ? say('Reinício automático pausado', 'Auto-restart paused') : say(`Nova jornada em ${seconds}`, `New journey in ${seconds}`))
    : paused ? say('Ação automática pausada', 'Auto action paused')
    : next ? say(`Teleporte automático em ${seconds}`, `Auto-teleport in ${seconds}`)
    : scene === 'redTower' ? say(`Retorno ao mapa em ${seconds}`, `Auto-return in ${seconds}`)
    : say(`Saída automática em ${seconds}`, `Auto-exit in ${seconds}`)
  const pause = say('Pausar a contagem', 'Pause the countdown')

  return (
    <div className="nv-strip" role="group" aria-label={say('Lugar', 'Place')}>
      {active && !paused && <button type="button" title={pause} aria-label={pause} onClick={() => useUIStore.getState().pauseSceneAuto()}>
        <Pause size={20} fill="currentColor" /></button>}
      <span>{text}</span>
      {!open && <button type="button" data-back onClick={onRoom}>{(BACK[scene] ?? ['Ver torre', 'View tower'])[en ? 1 : 0]}</button>}
      {blocked ? <i className="anim-fill-bar" style={{ animationDuration: `${BLOCKED_RETURN_MS}ms` }} />
        : active && <i style={{ width: `${left / Math.max(1, durationMs) * 100}%` }} />}
    </div>
  )
}
