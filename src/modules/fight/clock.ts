import type { Fight } from './combat.ts'

export const ATTACK_MS = 2000
export const VICTORY_MS = 1800
export const CONTACT_MS = ATTACK_MS * 0.4
const IDLE_MS = 1600
const COMBO_MS = 350

type ClockState = Pick<Fight, 'phase' | 'hitLanded' | 'hitsLeft' | 'comboSize'> & {
  encounterId: number
  speed: number
}

export function segmentDuration(state: ClockState) {
  if (state.phase === 'idle') return state.hitsLeft === state.comboSize ? IDLE_MS : COMBO_MS
  if (state.phase !== 'attacking') return 0
  return state.hitLanded ? ATTACK_MS - CONTACT_MS : CONTACT_MS
}
