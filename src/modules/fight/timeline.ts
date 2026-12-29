import { segmentDuration, VICTORY_MS } from './clock.ts'

type Swing = Parameters<typeof segmentDuration>[0]
export interface Timeline {
  stage: string
  remaining: number
  autoUseMs: number
  interior: string
  elapsedMs: number
  held: boolean
}

export function newTimeline(): Timeline {
  return { stage: '', remaining: 0, autoUseMs: 0, interior: '', elapsedMs: 0, held: false }
}

export function syncStage(clock: Timeline, battle: Swing) {
  const stage = battle.phase + (battle.hitLanded ? ':hit' : '')
  if (clock.stage === stage) return
  clock.stage = stage
  clock.remaining = battle.phase === 'over' ? VICTORY_MS : segmentDuration(battle)
}

// Several contacts can fit in one world tick at high speed. Keep the unused
// fraction for the next segment, including the victory/defeat hold.
// Return the exact elapsed fight time at settlement, or null if still running.
export function advanceFight<T extends Swing>(clock: Timeline, elapsed: number, read: () => T,
  advance: (battle: T, elapsed: number) => void): number | null {
  let budget = elapsed
  while (budget > 0) {
    const current = read()
    syncStage(clock, current)
    if (current.phase === 'empty') return null
    if (budget < clock.remaining) {
      clock.remaining -= budget
      return null
    }
    budget -= clock.remaining
    clock.remaining = 0
    if (current.phase === 'over') return elapsed - budget
    // A Worker can reuse one mutable combat draft for the entire batch.
    const { encounterId, phase, hitLanded } = current
    advance(current, elapsed - budget)
    const next = read()
    if (next.encounterId !== encounterId) {
      clock.stage = ''
      return null
    }
    if (next.phase === phase && next.hitLanded === hitLanded) {
      throw new Error('Fight did not advance')
    }
    syncStage(clock, next)
  }
  return null
}
