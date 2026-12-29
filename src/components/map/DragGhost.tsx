import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { MapTile } from '../../types/map'
import { TileTerrain } from './TileArt'

const SIZE = 52
const START = 6
const EDGE = 34
const STEP = 7

/** The piece under the pointer. Near the border of the map, the map moves along. */
export default function DragGhost({ tile, dungeon, map, onEdge }: {
  tile: MapTile | undefined
  dungeon: boolean
  map: HTMLElement | null
  onEdge(dx: number, dy: number): void
}) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  const start = useRef<{ x: number; y: number } | null>(null)
  const pointer = useRef<{ x: number; y: number } | null>(null)
  const edge = useRef(onEdge)
  edge.current = onEdge

  useEffect(() => {
    const viewport = map?.querySelector('.ii-map-viewport')
    const move = (e: PointerEvent) => {
      const point = { x: e.clientX, y: e.clientY }
      start.current ??= point
      if (!pointer.current && Math.hypot(point.x - start.current.x, point.y - start.current.y) < START) return
      pointer.current = point
      setAt(point)
    }
    const timer = window.setInterval(() => {
      const box = viewport?.getBoundingClientRect()
      const p = pointer.current
      if (!box || !p || p.x < box.left || p.x > box.right || p.y < box.top || p.y > box.bottom) return
      const pull = (value: number, from: number, to: number) => value < from + EDGE ? -STEP : value > to - EDGE ? STEP : 0
      const dx = pull(p.x, box.left, box.right)
      const dy = pull(p.y, box.top, box.bottom)
      if (dx || dy) edge.current(dx, dy)
    }, 40)
    window.addEventListener('pointermove', move)
    return () => { window.removeEventListener('pointermove', move); window.clearInterval(timer) }
  }, [map])

  if (!at || !tile) return null
  return createPortal(
    <div className="ii-deck-ghost" style={{ left: at.x - SIZE / 2, top: at.y - SIZE * 0.75, width: SIZE, height: SIZE }}>
      <TileTerrain tile={tile} dungeon={dungeon} decorate />
    </div>,
    document.body,
  )
}
