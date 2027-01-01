import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { MapTile } from '../../types/map'
import { TileTerrain } from './TileArt'

const SIZE = 52
const START = 6
const EDGE = 34
const STEP = 7
const EDGE_DWELL_MS = 220

/** The piece under the pointer. Near the border of the map, the map moves along. */
export default function DragGhost({ tile, dungeon, map, onEdge, pointerId }: {
  pointerId: number
  tile: MapTile | undefined
  dungeon: boolean
  map: HTMLElement | null
  onEdge(dx: number, dy: number, width: number): void
}) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  const start = useRef<{ x: number; y: number } | null>(null)
  const pointer = useRef<{ x: number; y: number } | null>(null)
  const edge = useRef(onEdge)
  edge.current = onEdge

  useEffect(() => {
    const viewport = map?.querySelector('.ii-map-viewport')
    if (!viewport) return
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return
      const point = { x: e.clientX, y: e.clientY }
      start.current ??= point
      if (!pointer.current && Math.hypot(point.x - start.current.x, point.y - start.current.y) < START) return
      pointer.current = point
      setAt(point)
    }
    // Crossing the rim on the way from the deck is not a request to pan.
    let edgeSince = 0
    let edgeX = 0, edgeY = 0
    const timer = window.setInterval(() => {
      const box = viewport.getBoundingClientRect()
      const p = pointer.current
      if (!p || p.x < box.left || p.x > box.right || p.y < box.top || p.y > box.bottom) {
        edgeX = edgeY = 0
        return
      }
      const pull = (value: number, from: number, to: number) => {
        const margin = Math.min(EDGE, (to - from) / 8)
        return value < from + margin ? -STEP : value > to - margin ? STEP : 0
      }
      const dx = pull(p.x, box.left, box.right)
      const dy = pull(p.y, box.top, box.bottom)
      if (edgeX !== dx || edgeY !== dy) {
        edgeX = dx
        edgeY = dy
        edgeSince = performance.now()
      } else if ((dx || dy) && performance.now() - edgeSince >= EDGE_DWELL_MS) {
        edge.current(dx, dy, viewport.clientWidth)
      }
    }, 40)
    window.addEventListener('pointermove', move)
    return () => { window.removeEventListener('pointermove', move); window.clearInterval(timer) }
  }, [map, pointerId])

  if (!at || !tile) return null
  return createPortal(
    <div className="ii-deck-ghost" style={{ left: at.x - SIZE / 2, top: at.y - SIZE * 0.75, width: SIZE, height: SIZE }}>
      <TileTerrain tile={tile} dungeon={dungeon} decorate />
    </div>,
    document.body,
  )
}
