// A null gap explicitly opts out of the cap. Missing settings default to +0.
export const MAX_AUTO_GAP = 4

export function validAutoGap(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_AUTO_GAP)
}

export function restoreAutoGap(value: unknown, legacyRisk?: boolean): number | null {
  if (value === undefined && legacyRisk === true) return null
  return validAutoGap(value) ? value : 0
}

export function autoTileLimit(level: number, gap: number | null) {
  return gap === null ? undefined : level + gap
}
