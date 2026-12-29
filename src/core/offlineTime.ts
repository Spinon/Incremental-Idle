export const STEP_MS = 200
export const OFFLINE_MAX_MS = 24 * 60 * 60 * 1000

// A manual pause stops live ticks, not the optional catch-up preview.
// Keep the original speed for speed-dependent resources and after acceptance.
export function shouldAdvance(speed: number, offline: boolean) {
  return offline || speed > 0
}

// Apply once at the boundary of the absence, never once per worker batch.
export function offlineDuration(elapsedMs: number): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 0
  return Math.floor(Math.min(elapsedMs, OFFLINE_MAX_MS) / STEP_MS) * STEP_MS
}
