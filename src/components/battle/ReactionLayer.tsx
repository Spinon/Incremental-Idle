import { useLayoutEffect, useRef } from 'react'
import { TWO_HANDED_WEAPONS } from '../../formulas/weapons'
import { CONTACT_MS } from '../../modules/fight/clock'
import { useBattleStore } from '../../store/battleStore'
import { frameAt } from './projectile'
import type { ReactionProps } from './ReactionSlot'
import clips from '../../assets/reactions/clips.json'

const urls = import.meta.glob<string>('../../assets/reactions/*.{webp,png}', {
  eager: true, query: '?url&no-inline', import: 'default',
})

function selection(props: ReactionProps) {
  if ('hands' in props) {
    const { mainHand, offHand } = props.hands
    const id = offHand && !TWO_HANDED_WEAPONS.has(mainHand) ? mainHand + '-' + offHand : mainHand
    return { id, files: id + '.webp', cell: 288, columns: 6 }
  }
  const parts = props.id === 'fire_djinn' ? [...props.parts, 'fire_djinn-cinders'] : props.parts
  return { id: props.id, files: parts.map(k => k + '.png').join(','), cell: 128, columns: 0 }
}

export default function ReactionLayer(props: ReactionProps) {
  const { encounter, speed } = props
  const { id, files, cell, columns } = selection(props)
  const hero = 'hands' in props
  const clip = clips[id as keyof typeof clips]
  const canvas = useRef<HTMLCanvasElement>(null)
  const images = useRef<HTMLImageElement[]>([])
  const preparing = useBattleStore(s => hero && s.attacker === 'enemy' && s.phase === 'attacking' && !s.hitLanded)
  const event = useBattleStore(s => s.directHit)
  // A mount during recovery must not replay an old hit. Identity survives log
  // changes, speed changes and extra effects from the same attack.
  const playback = useRef({ event, encounter, elapsed: 0, mode: 'rest', remaining: -1 })
  useLayoutEffect(() => {
    if (!clip) return
    images.current = files.split(',').map(file => {
      const image = new Image()
      image.src = urls['../../assets/reactions/' + file]
      image.decode().catch(() => {}) // leave the existing actor visible on failure
      return image
    })
  }, [files, clip])
  useLayoutEffect(() => {
    const el = canvas.current!
    const state = playback.current
    const ctx = el.getContext('2d')
    if (!clip || !ctx) return
    const { times, lead } = clip
    const sheets = images.current
    const ready = () => sheets.every(img => img.complete && img.naturalWidth)
    if (state.encounter !== encounter) {
      Object.assign(state, { encounter, mode: 'rest', remaining: -1, elapsed: 0 })
    }
    if (preparing && state.mode !== 'prepare') {
      Object.assign(state, { mode: 'prepare', elapsed: 0, remaining: -1 })
    } else if (event && event !== state.event && event.attacker === (hero ? 'enemy' : 'player')) {
      // Start at the actual contact, even if a 3x world tick crosses it.
      // A missed attack unwinds only poses the defender had time to raise.
      if (!ready()) state.mode = 'rest' // never replay a late download
      else if (event.result === 'contact') Object.assign(state, { mode: 'impact', elapsed: 0 })
      else state.mode = state.mode === 'prepare' ? 'release' : 'rest'
    } else if (!preparing && state.mode === 'prepare') state.mode = 'rest'
    state.event = event
    if (state.mode === 'rest') return
    const width = columns || times.length
    let raf = 0, last = -1, prior = performance.now()
    const draw = (now: number) => {
      const delta = Math.max(0, now - prior) * speed
      prior = now
      let ms: number
      if (state.mode === 'prepare') {
        const clock = useBattleStore.getState().timeline
        if (clock.stage === 'attacking' && state.remaining !== clock.remaining) {
          state.remaining = clock.remaining
          state.elapsed = Math.max(state.elapsed, CONTACT_MS - clock.remaining)
        } else state.elapsed += delta
        ms = Math.min(lead - .001, state.elapsed + lead - CONTACT_MS)
      } else if (state.mode === 'release') {
        state.elapsed = Math.min(CONTACT_MS, state.elapsed) - delta * 2
        ms = Math.min(lead - .001, state.elapsed + lead - CONTACT_MS)
      } else {
        state.elapsed += delta
        ms = lead + state.elapsed
      }
      const frame = frameAt(ms, times)
      if (frame >= times.length || (ms < 0 && state.mode === 'release')) {
        state.mode = 'rest'
        el.hidden = true
        return
      }
      if (ms >= 0 && last !== frame && ready()) {
        ctx.clearRect(0, 0, cell, cell)
        for (const sheet of sheets) ctx.drawImage(sheet, frame % width * cell,
          Math.floor(frame / width) * cell, cell, cell, 0, 0, cell, cell)
        el.dataset.frame = String(frame)
        el.dataset.pose = state.mode
        el.hidden = false
        last = frame
      }
      if (speed) raf = requestAnimationFrame(draw)
    }
    draw(prior)
    return () => { cancelAnimationFrame(raf); el.hidden = true }
  }, [encounter, speed, files, clip, preparing, event, cell, columns, hero])
  return <canvas hidden aria-hidden ref={canvas} data-reaction={id} width={cell} height={cell} style={props.style} />
}
