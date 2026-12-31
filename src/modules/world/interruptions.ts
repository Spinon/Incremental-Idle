import type { Point } from './grid.ts'

// Only identifiers, world coordinates and pause state cross the save/Worker boundary.
// Text, artwork and animation components belong to the presentation catalog.
export const INTERRUPTION_IDS = ['whiteTower'] as const
export type Interruption = {
  id: typeof INTERRUPTION_IDS[number]
  focus?: Point
  paused?: boolean
}

export function enqueueInterruption(queue: Interruption[], event: Interruption) {
  if (queue.some(item => item.id === event.id && item.focus?.x === event.focus?.x && item.focus?.y === event.focus?.y)) return
  queue.push(event)
}
