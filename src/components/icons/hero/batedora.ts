import { ATTACK_MS, CONTACT_MS, VICTORY_MS } from '../../../modules/fight/clock.ts'

// Cell indices and pivots refer to the 512 px export from Editor 2D.
export const FRAME_SCALE = 140 * 104 / 128 / 444
export const FRAME_SIZE = FRAME_SCALE * 512
export const sheets = {
  idle: { columns: 8, pivot: 256 },
  attack: { columns: 8, pivot: 224 },
  walk: { columns: 6, pivot: 256 },
  bridge: { columns: 5, pivot: 256 },
}
export type Sheet = keyof typeof sheets
export type HeroMotion = {
  action: 'idle' | 'swing' | 'recover' | 'finish' | 'walk'
  speed: number
  encounter: number
}

const attackTimes = [
  0, 40, 80, 120, 160, 200, 240, 280, 320, 360, 400, 440, 480, 520, 560, 600,
  640, 660, 680, 700, 720, 730, 740, 750, 760, 770, 780, 790, 800, 810, 820,
  830, 840, 860, 880, 900, 920, 950, 980, 1020, 1060, 1100, 1140, 1180, 1220,
  1260, 1300, 1350, 1400, 1450, 1500, 1550, 1600, 1660, 1720, 1800,
]
const clamp = (x: number) => Math.max(0, Math.min(1, x))
const ease = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x))
function attackFrame(ms: number) {
  let index = attackTimes.length - 1
  while (index > 0 && attackTimes[index] > ms) index--
  return index
}
const pose = (sheet: Sheet, frame: number, offset = 0, scale = 1, travel = 0) =>
  ({ sheet, frame, offset, scale, travel })

export function heroPose(action: HeroMotion['action'], ms: number) {
  if (action === 'idle') return pose('idle', Math.floor(ms / 55) % 40)
  if (action === 'swing') return pose('attack', attackFrame(Math.min(CONTACT_MS - 1, ms)))
  if (action === 'recover') return pose('attack', attackFrame(Math.min(ATTACK_MS, CONTACT_MS + ms)))

  // The last pose can be held until the next world tick settles the fight.
  const t = Math.min(ms, VICTORY_MS - 1)
  const stop = clamp((t - 1520) / 280)
  const settle = 46 / 1120 * FRAME_SIZE * (1 - (1 - stop) ** 3)
  if (action === 'walk') {
    // A spell or damage over time killed the enemy without a sword contact.
    const steps = Math.min(t / 40, 38)
    const travel = steps / 30 * 256 * FRAME_SCALE + settle
    return t < 1520 ? pose('walk', (24 + Math.floor(steps)) % 30, 0, 1, travel)
      : pose('bridge', 10 + Math.floor(stop * 10), 0, 1, travel)
  }

  // Match attack-right at impact. The camera absorbs the lunge and the
  // distance covered by the planted foot during the two hand-authored clips.
  const camera = ease((t - 170) / 1250)
  const entry = clamp((t - 180) / 300)
  const offset = 88 * (1 - camera)
  const scale = 1 + .08 * (1 - ease(entry))
  const push = (167 * entry ** 2 * (2 - entry) + 20.24 * ease(entry)) / 1120 * FRAME_SIZE
  const stride = 256 * FRAME_SCALE * 26 / 30 * clamp((t - 480) / 1040)
  const travel = 88 * camera + push + stride + settle
  if (t < 180) return pose('attack', attackFrame(CONTACT_MS + t), offset, scale, travel)
  if (t < 480) return pose('bridge', Math.floor((t - 180) / 30), offset, scale, travel)
  if (t < 1520) return pose('walk', (6 + Math.floor((t - 480) / 40)) % 30, offset, scale, travel)
  return pose('bridge', 10 + Math.floor(stop * 10), offset, scale, travel)
}
