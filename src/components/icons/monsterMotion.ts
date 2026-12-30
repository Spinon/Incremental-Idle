// Approved paths, in local pixels at the reference arena's 212 px separation.
// Sampling is visual only. Combat owns both the clock and contact.
const smooth = (p: number) => p * p * (3 - 2 * p)
const wave = (p: number) => Math.sin(Math.PI * p)
export const rest = { x: 0, y: 0, scale: 1 }

interface Approach {
  reach: number
  contact: number
  start?: number
  hold?: number
  end?: number
  leap?: number
  arc?: number
}
const paths: Record<string, Approach> = {
  wolf: { reach: 113, contact: 126, leap: 16 },
  giant_spider: { reach: 118, contact: 130.5, leap: 21 },
  slime: { reach: 111, contact: 129.5, leap: 18 },
  goblin: { reach: 118, contact: 118, arc: 4 },
  demon: { reach: 113, contact: 119, arc: 4 },
  bandit: { reach: 120, contact: 120, arc: 4, hold: 950 },
  scorpion: { reach: 138, contact: 140, arc: 5 },
  sand_serpent: { reach: 136, contact: 138 },
  mummy: { reach: 134, contact: 136, start: 350, hold: 910, end: 1480 },
}

const dive = [
  [0, 0, 0, 1], [220, 3, -11, 1], [480, 7, -38, 1], [800, -136, -16, 1.08],
  [850, -136, -16, 1.08], [980, -114, -14, 1.06], [1320, 5, -26, 1.01],
  [1530, 2, 2, 1], [1750, 0, 0, 1], [2000, 0, 0, 1],
]
const cast = [
  [0, 0, 0, 1], [500, 6, -6, 1], [650, -14, -4, 1], [800, -10, -2, 1],
  [1050, -4, 0, 1], [1250, 0, 2, 1], [1500, 0, 0, 1],
]

function follow(path: number[][], ms: number) {
  const i = path.findIndex(key => key[0] > ms)
  if (i < 1) return rest
  const a = path[i - 1], b = path[i]
  const t = smooth((ms - a[0]) / (b[0] - a[0]))
  const axis = (n: number) => a[n] + (b[n] - a[n]) * t
  return { x: axis(1), y: axis(2), scale: axis(3) }
}

// Only extend the horizontal approach when the classic or mini arena is wider.
// At contact the gap left for the attacking limb is invariant.
export function monsterPose(id: string, ms: number, separation = 212) {
  if (id === 'fire_djinn') return follow(cast, ms)
  if (id === 'vulture') {
    const pose = follow(dive, ms)
    if (pose.x >= 0) return pose
    return { ...pose, x: pose.x * (1 + (separation - 212) / 136) }
  }
  const { start = 500, hold = 900, end = 1300, leap = 0, arc = 0, reach, contact } = paths[id]
  if (ms <= start || ms >= end) return rest
  const distance = contact + separation - 212
  if (ms < 800) {
    const a = (ms - start) / (800 - start), t = smooth(a)
    const forward = leap ? a * a * (2 - a) : id === 'sand_serpent' ? smooth(a * a) : t
    return { x: -(reach + separation - 212) * forward, y: -leap * t - arc * wave(a), scale: 1 + .08 * t }
  }
  if (ms < hold) return { x: -distance, y: -leap, scale: 1.08 }
  const a = (ms - hold) / (end - hold)
  const light = leap || id === 'bandit'
  const back = 1 - smooth(light ? a : a * (.8 + .2 * a))
  const bob = id === 'wolf' ? 5 : light ? 3 : arc ? 3 * a : 0
  return { x: -distance * back, y: -leap * back - bob * wave(a), scale: 1 + .08 * back }
}

// The original fire_djinn-flame sheet has its own anchor during the cast.
export function flamePose(ms: number, separation = 212) {
  if (ms < 600 || ms >= 1100) return follow(cast, ms)
  if (ms >= 800) return { x: 70 - separation, y: -7, scale: 1 }
  const t = (ms - 600) / 200
  return { x: -9 - (separation - 85) * t, y: -5 - 2 * t - 5 * wave(t), scale: 1 }
}

export function frameIndex(times: number[], ms: number) {
  for (let i = 0; i < times.length; i++) {
    if (ms < times[i]) return i
    ms -= times[i]
  }
  return times.length - 1
}
