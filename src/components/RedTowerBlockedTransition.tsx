import { Clock, Lock } from 'lucide-react'
import sealed from '../assets/interiors/sealed.webp'
import { InteriorScene } from './InteriorScene'
import { BLOCKED_RETURN_MS } from '../hooks/useInteriorTimer'
import { useSettingsStore } from '../store/settingsStore'

export default function RedTowerBlockedTransition() {
  const isEn = useSettingsStore(s => s.lang === 'en')
  return (
    <InteriorScene variant="ii-red ii-blocked" art={sealed}>
      <div role="status">
        <h2><Lock />{isEn ? 'Dungeon sealed' : 'Masmorra selada'}</h2>
        <p>{isEn ? 'No tile can be placed' : 'Nenhuma peça pode ser posicionada'}</p>
        <strong><Clock />{isEn ? 'Returning to the Red Tower…' : 'Voltando à Torre Vermelha…'}</strong>
      </div>
      <div className="ii-room-track" aria-hidden="true">
        <div className="anim-fill-bar" style={{ animationDuration: `${BLOCKED_RETURN_MS}ms` }} />
      </div>
    </InteriorScene>
  )
}
