import { MAX_SKIP_CHARGES } from '../../core/progressionCursor.ts'

export { MAX_SKIP_CHARGES }

export function regenerateSkips(current: number, level: number, elapsedMs: number) {
  return Math.min(MAX_SKIP_CHARGES, current + (level / 3600) * (elapsedMs / 1000))
}
