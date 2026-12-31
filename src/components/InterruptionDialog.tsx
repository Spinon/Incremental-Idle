import { useCallback, useEffect, useState, type ComponentType } from 'react'
import { ArrowRight, MapPin, Pause } from 'lucide-react'
import portal from '../assets/interiors/portal.webp'
import type { Interruption } from '../modules/world/interruptions'
import { requestCriticalCloudSave } from '../lib/cloudAutosave'
import { useMapStore } from '../store/mapStore'
import { useSettingsStore } from '../store/settingsStore'
import { useUIStore } from '../store/uiStore'
import DecisionDialog from './DecisionDialog'
import './InterruptionDialog.css'

type Message = { title: string; body: string; action?: string }
type Presentation = {
  kind: 'lore' | 'notice' | 'animation' | 'tutorial'
  pt: Message
  en: Message
  Scene?: ComponentType<{ event: Interruption }>
}

const catalog: Record<Interruption['id'], Presentation> = {
  whiteTower: {
    kind: 'lore',
    Scene: () => <img src={portal} alt="" className="ii-event-portal" />,
    pt: {
      title: 'A Torre Branca',
      body: 'Acima das copas, uma torre rompe a névoa. Leve a trilha até ela e enfrente o Guardião para abrir a passagem ao Deserto.',
      action: 'Continuar',
    },
    en: {
      title: 'The White Tower',
      body: 'Above the treetops, a tower rises through the mist. Extend your trail to it and face the Guardian to open the way to the Desert.',
      action: 'Continue',
    },
  },
}

const AUTO_CONTINUE_SECONDS = 10

function ContinueButton({ event, label }: { event: Interruption; label: string }) {
  const [seconds, setSeconds] = useState(AUTO_CONTINUE_SECONDS)
  const dismiss = useCallback(() => {
    const map = useMapStore.getState()
    if (document.hidden || map.interruptions[0] !== event) return
    map.acknowledgeInterruption(event)
    requestCriticalCloudSave()
  }, [event])

  useEffect(() => {
    if (event.paused) return
    // The session clock is paused. Measure real time only while the dialog is open.
    const deadline = performance.now() + AUTO_CONTINUE_SECONDS * 1000
    let timer: number
    function tick() {
      const remaining = deadline - performance.now()
      if (remaining <= 0) return dismiss()
      const next = Math.ceil(remaining / 1000)
      setSeconds(next)
      timer = window.setTimeout(tick, remaining - (next - 1) * 1000)
    }
    // Listen after the dialog's initial focus, including input on its backdrop.
    const inputs = new AbortController()
    function stop() {
      window.clearTimeout(timer)
      inputs.abort()
    }
    function pause() {
      if (document.hidden) return
      stop()
      useMapStore.getState().pauseInterruption(event)
    }
    for (const type of ['pointerdown', 'wheel', 'keydown', 'focusin']) {
      document.addEventListener(type, pause, { capture: true, passive: true, signal: inputs.signal })
    }
    tick()
    return stop
  }, [dismiss, event])

  return (
    <button type="button" onClick={dismiss}>
      {label} {!event.paused && <small aria-hidden="true">({seconds}s)</small>} <ArrowRight size={18} />
    </button>
  )
}

export default function InterruptionDialog({ event }: { event: Interruption }) {
  const lang = useSettingsStore(s => s.lang)
  const { kind, Scene, [lang]: message } = catalog[event.id]
  const { focus } = event
  useEffect(() => {
    // Request the tab even if it is active. A room or settings can cover it.
    if (focus) useUIStore.getState().setActiveTab('map')
  }, [focus])

  return (
    <DecisionDialog key={event.id + '/' + focus?.x + '/' + focus?.y} titleId="ii-event-title" descriptionId="ii-event-text" data-testid="interruption"
      className={'ii-interruption' + (focus ? ' ii-event-map' : '')}>
      <article data-kind={kind}>
        {Scene && <Scene event={event} />}
        <div className="ii-event-copy">
          <h2 id="ii-event-title" tabIndex={-1}>{message.title}</h2>
          <p id="ii-event-text">
            {message.body}
            {!event.paused && <span className="sr-only">{lang === 'pt'
              ? ` Avança automaticamente em ${AUTO_CONTINUE_SECONDS} segundos.`
              : ` Continues automatically in ${AUTO_CONTINUE_SECONDS} seconds.`}</span>}
          </p>
          <small className="ii-event-hint" role="status">
            <Pause size={14} aria-hidden="true" />
            {event.paused
              ? (lang === 'pt' ? 'Ação automática pausada' : 'Auto action paused')
              : (lang === 'pt' ? 'Toque para pausar' : 'Tap to pause')}
          </small>
          <footer>
            {focus && <span><MapPin size={16} />({focus.x}, {focus.y})</span>}
            <ContinueButton event={event} label={message.action ?? 'OK'} />
          </footer>
        </div>
      </article>
    </DecisionDialog>
  )
}
