import { monsterTarget } from './target.ts'
export { monsterTarget } from './target.ts'
import type { RangedAnimation } from './appearance.ts'
import { monsterPose } from '../icons/monsterMotion.ts'
import { frameAt, sampleProjectile } from './projectile.ts'
import type { ProjectileId } from '../../types/weapon.ts'
import type { Projectile } from './projectile.ts'
import bow from '../../assets/hero/bow/arco.json' with { type: 'json' }
import flight from '../../assets/hero/bow/projectile.json' with { type: 'json' }
import staff from '../../assets/hero/staff/staff.json' with { type: 'json' }
import shard from '../../assets/hero/staff/projectile.json' with { type: 'json' }
import charge from '../../assets/hero/staff/carga.json' with { type: 'json' }
import gems from '../../assets/hero/staff/gemas.json' with { type: 'json' }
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
  casting: {
    sheet: staff, folder: 'staff', guard: 'guard.png',
    pages: { cell: 288, idle: staff.idle.file, attack: [{ start: 0, file: staff.attack.file }] },
  },
  archery: {
    sheet: bow, folder: 'bow', guard: 'ranged-guard-0.png',
    pages: { cell: 288, idle: 'ranged-idle-0.png', attack: [
      { start: 0, file: 'ranged-attack-0.png' },
      { start: 32, file: 'ranged-attack-4.png' },
    ] },
  },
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
export const amethyst: Projectile = { ...shard, facing: 'right' }
export const projectiles: Record<ProjectileId, Projectile> = { arrow, fireball, amethyst }
export const staffCharge = charge

// The charge follows the moving gem. At release the projectile takes over
// from the fixed reference point, even if the next paint skips a frame.
export function chargePose(ms: number) {
  if (ms < charge.startMs || ms >= charge.endExclusiveMs) return null
  const gem = gems.find(g => ms >= g.startMs && ms < g.startMs + g.durationMs)
  if (!gem) return null
  return {
    frame: frameAt(ms - charge.startMs, charge.frameMs),
    x: (gem.x - staff.attack.pivot.x) * staff.scale,
    y: (gem.y - staff.attack.pivot.y) * staff.scale,
    flip: false, angle: 0, impact: false,
  }
}

export function shotTarget(id: ProjectileId, target: string, gap: number) {
  if (id === 'amethyst' && target === 'demon') return { x: gap - 31, y: -69 }
  return monsterTarget(target, gap)
}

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
