import { Castle, LogOut, MoveDown, MoveUp, Swords } from 'lucide-react'
import portal from '../assets/interiors/portal.webp'
import stars from '../assets/interiors/stars.webp'
import { BIOME_INFO } from '../data/biomes'
import { requestCriticalCloudSave } from '../lib/cloudAutosave'
import { floorAbove, floorBelow } from '../modules/world/floors'
import { useHeroStore } from '../store/heroStore'
import { useMapStore } from '../store/mapStore'
import { useSettingsStore } from '../store/settingsStore'
import { ExitClock, InteriorScene } from './InteriorScene'

export default function WhiteTowerInterior() {
  const lang = useSettingsStore(s => s.lang)
  const isEn = lang === 'en'
  const heroLevel = useHeroStore(s => s.level)
  const biome = useMapStore(s => s.biome)
  const guardianDefeated = useMapStore(s => s.guardianDefeated)
  const exitWhiteTower = useMapStore(s => s.exitWhiteTower)
  const challengeGuardian = useMapStore(s => s.challengeGuardian)
  const travelFloor = useMapStore(s => s.travelFloor)
  const below = floorBelow(biome)
  const target = below ?? floorAbove(biome)
  const place = target && BIOME_INFO[target].arena[lang]
  const open = !!below || guardianDefeated

  function challenge() {
    // Have the trial screen ready before the guardian calls for it.
    void import('./GuardianTrial').catch(() => {})
    challengeGuardian(heroLevel)
  }

  function travel() {
    if (travelFloor(heroLevel)) requestCriticalCloudSave()
  }

  return (
    <InteriorScene variant="ii-white" art={open ? portal : stars} timed>
      <div className="ii-heading">
        <h2><Castle />{isEn ? 'White Tower' : 'Torre Branca'}</h2>
        <strong>{open ? (isEn ? 'Passage open' : 'Passagem aberta') : (isEn ? 'Guarded' : 'Vigiada')}</strong>
      </div>
      <p>{open
        ? (isEn ? `The passage leads to: ${place}. This map stays as you leave it.`
          : `A passagem leva para: ${place}. Este mapa fica como você deixar.`)
        : (isEn ? `A guardian blocks the way to: ${place}. Losing ends the journey, like any defeat.`
          : `Um guardião bloqueia o caminho para: ${place}. Perder encerra a jornada, como em qualquer derrota.`)}</p>
      <div className="ii-footer">
        <ExitClock kind="whiteTower" />
        <div className="ii-actions">
          <button type="button" onClick={exitWhiteTower}>
            <LogOut />{isEn ? 'Leave' : 'Sair'}
          </button>
          {open ? (
            <button type="button" onClick={travel} className="ii-primary">
              {below ? <MoveDown /> : <MoveUp />}{below ? (isEn ? 'Go down' : 'Descer') : (isEn ? 'Go up' : 'Subir')}
            </button>
          ) : (
            <button type="button" onClick={challenge} className="ii-enter">
              <Swords />{isEn ? 'Challenge' : 'Enfrentar'}
            </button>
          )}
        </div>
      </div>
    </InteriorScene>
  )
}
