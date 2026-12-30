import { useRef } from 'react'
import { ATTACK_MS, CONTACT_MS, VICTORY_MS } from '../../modules/fight/clock'
import { useBattleStore } from '../../store/battleStore'

export interface SpriteMotion {
  speed: number
  attacking: boolean
  hit: boolean
  finishing: boolean
  encounter?: number
}

// Continue the same sub-tick pose when the speed changes or a pause ends.
// Neither sprite can enter its impact frames until the combat store reports a hit.
export function useSpriteClock() {
  return useRef({ encounter: undefined as number | undefined, hit: false, attacking: false,
    remaining: -1, ms: 0, idle: 0 })
}

export function startSpriteClock(ref: ReturnType<typeof useSpriteClock>,
  { speed, attacking, hit, finishing, encounter }: SpriteMotion, cycle: number, now: number, contactMs = 50) {
  const saved = ref.current
  const stage = finishing ? 'over:hit' : hit ? 'attacking:hit' : 'attacking'
  const end = hit ? ATTACK_MS : CONTACT_MS
  const start = hit ? CONTACT_MS : 0
  const boundary = finishing ? CONTACT_MS + VICTORY_MS : end
  let remaining = -1, origin = now, base = start, prior = now
  // A late tick can trail the interpolated pose. Never rewind the same
  // segment or the shot can reappear after its last impact frame.
  let shown = saved.attacking && saved.encounter === encounter && saved.hit === hit ? saved.ms : start
  // At high speed a single tick can cross the whole first frame.
  const impact = hit && saved.attacking && !saved.hit && saved.encounter === encounter
  const contactUntil = impact ? now + contactMs / Math.max(speed, 1) : 0
  return (time: number) => {
    if (!attacking) {
      saved.attacking = false
      saved.remaining = -1
      saved.idle = (saved.idle + Math.max(0, time - prior) * speed) % cycle
      prior = time
      return saved.idle
    }
    const clock = useBattleStore.getState().timeline
    if (clock.stage === stage && remaining !== clock.remaining) {
      remaining = clock.remaining
      const same = saved.encounter === encounter && saved.hit === hit && saved.remaining === remaining
      base = same ? saved.ms : Math.max(start, boundary - remaining)
      origin = time
    }
    const sample = time < contactUntil ? CONTACT_MS : Math.min(end - .001, base + Math.max(0, time - origin) * speed)
    shown = Math.max(shown, sample)
    Object.assign(saved, { encounter, attacking, hit, remaining, ms: shown })
    return shown
  }
}
