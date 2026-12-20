export const PROGRESSION_VERSION = 'progression/1'
export const MAX_SKIP_CHARGES = 3

export interface Rates {
  level: number
  inteligencia: number
  sabedoria: number
}

// Persist only the integrator and the random stream, never a second inventory.
export interface ProgressionCursor {
  version: typeof PROGRESSION_VERSION
  seed: number
  nowMs: number
  rng: readonly number[]
  base: Rates & { atMs: number; sand: number; skips: number }
}

export function validRandomState(value: unknown): value is readonly number[] {
  return Array.isArray(value) && value.length === 4 && value.some(Boolean)
    && value.every(n => Number.isInteger(n) && (n | 0) === n)
}

export function validAttribute(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

export function validLevel(value: unknown) {
  return validAttribute(value) && value !== 0
}

export function validRates({ level, inteligencia, sabedoria }: Partial<Record<keyof Rates, unknown>>) {
  return validLevel(level) && validAttribute(inteligencia) && validAttribute(sabedoria)
}
