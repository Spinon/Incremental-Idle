import { useMapStore } from '../store/mapStore'
import { useSettingsStore } from '../store/settingsStore'
import { useUIStore } from '../store/uiStore'
import RoomHome from './RoomHome'
import { RoomMarket, RoomTileMarket } from './RoomMarkets'
import { RoomBlueTower, RoomRedTower, RoomSealed, RoomVictory, RoomWhiteTower } from './RoomTowers'
import './grimoire.css'
import './rooms.css'

const ROOMS = {
  home: RoomHome, market: RoomMarket, tileMarket: RoomTileMarket, tower: RoomBlueTower, whiteTower: RoomWhiteTower,
  redTower: RoomRedTower, redTowerVictory: RoomVictory, redTowerBlocked: RoomSealed,
}

/** The choices of the current room. Its picture is on the stage, and touching the sheet holds the way out. */
export default function NovaRoom({ interiorKey }: { interiorKey: string | null }) {
  const scene = useMapStore(s => s.scene)
  const en = useSettingsStore(s => s.lang === 'en')
  if (scene === 'map') return null
  const Room = ROOMS[scene], hold = useUIStore.getState().pauseSceneAuto
  return (
    <section className="ng nr" data-scene={scene} onPointerDown={hold} onFocus={hold} onWheel={hold}>
      <Room key={interiorKey} en={en} />
    </section>
  )
}
