import { useLayoutEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Clock, Pause } from 'lucide-react'
import { useInteriorTimer } from '../hooks/useInteriorTimer'
import { useUIStore } from '../store/uiStore'
import { useSettingsStore } from '../store/settingsStore'
import './interiors.css'

interface SceneProps {
  id?: string
  art: string
  portrait?: string
  badge?: ReactNode
  variant: string
  timed?: boolean
  children: ReactNode
}

export function InteriorScene({ id, art, portrait, badge, variant, timed, children }: SceneProps) {
  const pause = useUIStore(s => s.pauseSceneAuto)
  // The new interface shows the room on its stage and the choices beside it.
  const [stage, setStage] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => setStage(document.getElementById('nv-room')), [])
  const view = (
    <div className="ii-view">
      <picture>
        {portrait && <source media="(max-width: 640px) and (orientation: portrait)" srcSet={portrait} />}
        <img src={art} alt="" loading="lazy" decoding="async" draggable={false} />
      </picture>
      {badge && <h2>{badge}</h2>}
    </div>
  )
  return (
    <section id={id} className={`ii-interior ${variant}`}
      onPointerDown={timed ? pause : undefined} onFocus={timed ? pause : undefined}
      onWheel={timed ? pause : undefined}>
      <div className="ii-room">
        {stage ? createPortal(view, stage) : view}
        <div className="ii-room-content">{children}</div>
      </div>
    </section>
  )
}

export function Countdown({ paused, pct, sec, label, pausedLabel, hint }: {
  paused: boolean
  pct: number
  sec: number
  label: string
  pausedLabel: string
  hint: string
}) {
  return (
    <div className="ii-clock">
      <div>
        <strong>{paused ? <Pause /> : <Clock />}
          {paused ? pausedLabel : <span>{label} <b>{sec}s</b></span>}
        </strong>
        {!paused && <small>{hint}</small>}
      </div>
      <div className="ii-room-track" aria-hidden="true"><div style={{ width: `${pct}%` }} /></div>
    </div>
  )
}

export function ExitClock({ kind, teleport }: { kind: 'market' | 'tower' | 'redTower' | 'whiteTower'; teleport?: boolean }) {
  const en = useSettingsStore(s => s.lang === 'en')
  const timer = useInteriorTimer(kind)
  const label = teleport ? (en ? 'Auto-teleport in' : 'Teleporte automático em')
    : kind === 'redTower' ? (en ? 'Auto-return in' : 'Retorno ao mapa em')
    : (en ? 'Auto-exit in' : 'Saída automática em')
  return <Countdown {...timer} label={label}
    pausedLabel={en ? 'Auto action paused' : 'Ação automática pausada'}
    hint={en ? 'Tap to pause' : 'Toque para pausar'} />
}

const rarityLabels: Record<string, [string, string]> = {
  common: ['Comum', 'Common'], uncommon: ['Incomum', 'Uncommon'], rare: ['Raro', 'Rare'],
  epic: ['Épico', 'Epic'], set: ['Conjunto', 'Set'], unique: ['Único', 'Unique'],
}

export function rarityLabel(rarity: string, en: boolean) {
  return rarityLabels[rarity]?.[en ? 1 : 0] ?? rarity
}
