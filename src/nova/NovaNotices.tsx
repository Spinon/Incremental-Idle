import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { X } from 'lucide-react'
import { useInventoryStore } from '../store/inventoryStore'
import { useNotifStore, type GameNotif } from '../store/notifStore'
import { Picture } from './GearBag'
import { Note } from './JournalParts'
import { readNotice } from './noticeText'
import './grimoire.css'
import './journal.css'

const TIME = 5000, STEP = 100

/** One notice at a time on the stage. The mouse, a finger or the keyboard on it holds the time. */
export default function NovaNotices({ en, onHero }: { en: boolean; onHero(): void }) {
  const queue = useNotifStore(s => s.queue)
  const shown = useNotifStore(s => s.enabled && !s.paused)
  return shown && queue[0] ? <Notice key={queue[0].id} notice={queue[0]} more={queue.length - 1} en={en} onHero={onHero} /> : null
}

function Notice({ notice, more, en, onHero }: { notice: GameNotif; more: number; en: boolean; onHero(): void }) {
  const { kind, title, body, better, label, open } = readNotice(notice, en)
  const card = useRef<HTMLDivElement>(null)
  const [left, setLeft] = useState(TIME)
  const [held, setHeld] = useState(false)
  const close = () => useNotifStore.getState().dismiss(notice.id)
  const go = () => kind === 'level' ? onHero() : open()

  useEffect(() => {
    if (held) return
    let last = performance.now()
    const timer = setInterval(() => {
      const now = performance.now(), passed = Math.min(1000, now - last)
      last = now
      if (!document.hidden && !card.current?.querySelector(':focus-visible')) setLeft(time => Math.max(0, time - passed))
    }, STEP)
    return () => clearInterval(timer)
  }, [held])
  useEffect(() => { if (left <= 0) useNotifStore.getState().dismiss(notice.id) }, [left, notice.id])
  // A finger may lift anywhere.
  useEffect(() => {
    const release = (event: PointerEvent) => { if (event.pointerType !== 'mouse') setHeld(false) }
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    return () => {
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
    }
  }, [])

  function act({ kind, payload }: GameNotif['actions'][number]) {
    close()
    if (kind === 'equip' && payload) useInventoryStore.getState().equipItem(payload)
    if (kind !== 'dismiss') go()
  }

  return (
    <div ref={card} className="nv-notice" role="status" data-rarity={notice.rarity} data-held={held}
      onPointerEnter={event => { if (event.pointerType === 'mouse') setHeld(true) }}
      onPointerLeave={event => { if (event.pointerType === 'mouse') setHeld(false) }}
      onPointerDown={() => setHeld(true)}
      onClick={event => { if (!(event.target as Element).closest('button')) go() }}>
      <div className="nv-notice-figure"><Figure kind={kind} title={title} /></div>
      <div className="nv-notice-text">
        <h3>{title}{more > 0 && <em>+{more}</em>}</h3>
        <p>{body}{better && <>. <b>{en ? 'Better than equipped' : 'Melhor que o atual'}</b></>}</p>
      </div>
      <button type="button" data-close aria-label={en ? 'Dismiss notification' : 'Fechar notificação'} onClick={close}><X size={20} /></button>
      <footer>
        {notice.actions.map((action, i) => <button key={i} type="button" data-strong={!i} onClick={() => act(action)}>{label(action)}</button>)}
        <button type="button" onClick={close}>{en ? 'Ignore' : 'Ignorar'}</button>
      </footer>
      <i style={{ width: `${left / TIME * 100}%` }} />
    </div>
  )
}

function Figure({ kind, title }: { kind: ReturnType<typeof readNotice>['kind']; title: string }) {
  switch (kind) {
    case 'level': return <b>{title.match(/\d+/)?.[0]}</b>
    case 'chest': case 'opened': return <i className="nv-icon" style={{ '--i': 15 } as CSSProperties} aria-hidden="true" />
    case 'item': return <Picture name="chest" />
    case 'steel': return <Picture name="steel" />
    case 'sand': case 'credits': return <i className="ng-sand" data-bit={kind === 'credits'} aria-hidden="true" />
    case 'achievement': return <Note of="point" />
    case 'boss': return <Note of="extermination" />
    default: return <Note of="done" />
  }
}
