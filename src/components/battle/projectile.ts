// Local CSS pixels, before arena zoom. Sampling is stateless and never deals damage.
type Point = { x: number; y: number }
export type Projectile = {
  layers: readonly string[]
  cell: number
  size: number
  pivot: Point
  facing: 'left' | 'right'
  frames: number
  frameMs: number | readonly number[]
  playbackRate?: number
  impactFrame: number
  releaseMs?: number
  arc?: number
  alignToPath?: boolean
  // Keep the leading edge clear until the first impact frame.
  contactStep?: number
} & ({ travelMs: number; speedPxPerSec?: never } | { speedPxPerSec: number; travelMs?: never })

export function frameAt(ms: number, times: readonly number[]) {
  for (let i = 0; i < times.length; i++) {
    if (ms < times[i]) return i
    ms -= times[i]
  }
  return times.length
}

export function sampleProjectile(initiator: Point, target: Point, art: Projectile, elapsedMs: number) {
  const age = elapsedMs - (art.releaseMs ?? 0)
  if (age < 0) return null
  const dx = target.x - initiator.x
  const dy = target.y - initiator.y
  const travel = art.travelMs ?? Math.hypot(dx, dy) * 1000 / art.speedPxPerSec
  const impact = age >= travel
  const localMs = (impact ? age - travel : age) * (art.playbackRate ?? 1)
  const first = impact ? art.impactFrame : 0
  const end = impact ? art.frames : art.impactFrame
  let frame = first
  let remaining = localMs
  for (; frame < end; frame++) {
    const duration = typeof art.frameMs === 'number' ? art.frameMs : art.frameMs[frame]
    if (remaining < duration) break
    remaining -= duration
  }
  // A long flight holds its last frame. Impact always starts at contact.
  if (impact && frame === end) return null
  const u = impact ? 1 : age / travel
  const step = Math.sign(dx) * Math.min(Math.abs(dx), art.contactStep ?? 0)
  return {
    frame: Math.min(frame, end - 1), impact,
    flip: (dx < 0) !== (art.facing === 'left'),
    angle: art.alignToPath ? Math.atan2(dy * (dx < 0 ? -1 : 1), Math.abs(dx)) : 0,
    x: impact ? target.x : initiator.x + (dx - step) * u,
    y: impact ? target.y : initiator.y + dy * u - (art.arc ?? 0) * Math.sin(Math.PI * u),
  }
}
