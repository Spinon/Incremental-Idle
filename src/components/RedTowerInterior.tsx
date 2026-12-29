import { Castle, Flame, Lock, LogIn, Map } from 'lucide-react'
import dungeon from '../assets/interiors/dungeon.webp'
import sealed from '../assets/interiors/sealed.webp'
import { InteriorScene, ExitClock } from './InteriorScene'
import { useHeroStore } from '../store/heroStore'
import { useMapStore } from '../store/mapStore'
import { useSettingsStore } from '../store/settingsStore'
import { useUIStore } from '../store/uiStore'

export default function RedTowerInterior() {
  const isEn = useSettingsStore(s => s.lang === 'en')
  const heroLevel = useHeroStore(s => s.level)
  const enterRedTowerDungeon = useMapStore(s => s.enterRedTowerDungeon)
  const returnFromRedTower = useMapStore(s => s.returnFromRedTower)
  const tile = useMapStore(s => s.grid[`${s.playerPos.x},${s.playerPos.y}`])
  const setActiveTab = useUIStore(s => s.setActiveTab)
  const explored = tile?.content.type === 'redTower' && tile.explored

  function handleEnter() {
    const entered = enterRedTowerDungeon(heroLevel)
    if (entered) {
      setActiveTab('map')
    }
  }

  function handleReturn() {
    returnFromRedTower()
    setActiveTab('map')
  }

  return (
    <InteriorScene variant="ii-red" art={explored ? sealed : dungeon} timed>
      <div className="ii-heading">
        <h2><Castle />{isEn ? 'Red Tower' : 'Torre Vermelha'}</h2>
        <strong>{explored ? <Lock /> : <Flame />}
          {explored ? (isEn ? 'No aura' : 'Sem aura') : (isEn ? 'Sinister aura' : 'Aura sinistra')}
        </strong>
      </div>
      <p>{explored
        ? (isEn ? 'The passage is sealed. You cannot enter again.' : 'A passagem se fechou. Não é possível entrar novamente.')
        : (isEn ? 'Fight through the dungeon and defeat the boss.' : 'Abra caminho pela masmorra e derrote o chefe.')}</p>
      <div className="ii-footer">
        <ExitClock kind="redTower" />
        <div className="ii-actions">
          <button type="button" onClick={handleReturn} className={explored ? 'ii-primary' : ''}>
            <Map />{isEn ? 'Return to Map' : 'Voltar ao mapa'}
          </button>
          <button type="button" disabled={explored} onClick={handleEnter} className="ii-enter">
            {explored ? <Lock /> : <LogIn />}{isEn ? 'Enter' : 'Entrar'}
          </button>
        </div>
      </div>
    </InteriorScene>
  )
}
