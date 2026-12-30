import type { RangedAnimation } from './appearance.ts'
import { monsterPose } from '../icons/monsterMotion.ts'
import { sampleProjectile } from './projectile.ts'
import type { ProjectileId } from '../../types/weapon.ts'
import type { Projectile } from './projectile.ts'
import bow from '../../assets/hero/bow/arco.json' with { type: 'json' }
import flight from '../../assets/hero/bow/projectile.json' with { type: 'json' }
import fire from '../../assets/zafir/projectile.json' with { type: 'json' }

export const arrow: Projectile = { ...flight, facing: 'right', alignToPath: true }
interface Clip {
  file: string
  columns: number
  cell: number
  pivot: { x: number; y: number }
  frameMs: number[]
  durationMs: number
}
interface RangedClip {
  sheet: {
    idle: Clip; attack: Clip; size: number; scale: number
    initiator: { x: number; y: number }
    reference: { distance: number }
  }
  folder: string
  guard: string
  pages: { cell: number; idle: string; attack: { start: number; file: string }[] }
}

export const rangedClips: Record<RangedAnimation, RangedClip> = {
  archery: {
    sheet: bow, folder: 'bow', guard: 'ranged-guard-0.png',
    pages: { cell: 288, idle: 'ranged-idle-0.png', attack: [
      { start: 0, file: 'ranged-attack-0.png' },
      { start: 32, file: 'ranged-attack-4.png' },
    ] },
  },
}

// Front edges sampled from the idle silhouettes at the chosen height,
// in arena pixels before zoom. Includes the lift of flying creatures.
const surfaces: Record<string, [number, number]> = {
  wolf: [41, 50], demon: [32, 81.7257882882883], giant_spider: [37, 65],
  slime: [36, 43], goblin: [27, 70], bandit: [30, 72],
  scorpion: [34, 50], sand_serpent: [25, 72], mummy: [18, 72],
  vulture: [32, 52], fire_djinn: [11, 75],
}

export function monsterTarget(id: string, gap: number) {
  const [edge, height] = surfaces[id] ?? [24, 54]
  return { x: gap - edge, y: -height }
}

const { shot } = fire.clips
export const fireball: Projectile = {
  layers: fire.order.map(key => shot.layers[key as keyof typeof shot.layers]),
  cell: fire.cell[0], size: fire.display, facing: 'left',
  pivot: { x: shot.pivot[0], y: shot.pivot[1] },
  frames: shot.count, frameMs: shot.ms, impactFrame: shot.contactIndex,
  releaseMs: fire.event.releaseMs, travelMs: fire.event.contactMs - fire.event.releaseMs,
  arc: 5, contactStep: 6,
}
export const projectiles: Record<ProjectileId, Projectile> = { arrow, fireball }

const [x, y] = shot.frames[0].anchorOffset
export const hand = { x, y }
const [hitX, hitY] = shot.frames[shot.contactIndex].anchorOffset
export const fireTarget = (gap: number, guard = { x: 212 + hitX, y: hitY }) =>
  ({ x: guard.x - gap, y: guard.y })

// The original fire_djinn-flame sheet has its own anchor during the cast.
export function flamePose(ms: number, separation = 212, guard?: { x: number; y: number }) {
  const shot = sampleProjectile(hand, fireTarget(separation, guard), fireball, ms)
  if (!shot) return monsterPose('fire_djinn', ms)
  // Express the shot pivot in the original actor coordinates for motion previews.
  return { x: shot.x + 29.25, y: shot.y + 38.390625, scale: 1, shot }
}
