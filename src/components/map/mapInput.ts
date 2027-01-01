// A tap may drift a few CSS pixels. Pan, drop and activation are mutually exclusive.
export const TAP_SLOP = 8

export function mapCellAt(map: HTMLElement | null, x: number, y: number) {
  const cell = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-map-cell]')
  if (!cell || !map?.contains(cell)) return null
  const [gx, gy] = cell.dataset.mapCell!.split(',').map(Number)
  return { x: gx, y: gy }
}
