import { useRef, useEffect, useState } from 'react'
import type { MapTile, PlacedTile, TileContent } from '../../types/map'
import { getVisionRadius, useMapStore } from '../../store/mapStore'
import { canPlaceTile, chebyshevDistance, DIR_DELTA, DIRS, DUNGEON_BOUNDS, gridKey } from '../../modules/world/grid'
import MapTileCell, { type Visibility } from './MapTileCell'
import { TileIcon } from './TileArt'
import { Flag, Package, Swords } from 'lucide-react'
import { cn } from '../../lib/utils'
import type { QuestMapMarker, QuestDifficulty } from '../../types/quest'
import { useActiveInterruption } from '../../hooks/activeInterruption'
import { NOVA } from '../../lib/nova'
import type { PartyExplorerMarker } from '../../types/party'

interface Props {
  grid: Record<string, PlacedTile>
  sightedCells: Record<string, TileContent>
  playerPos: { x: number; y: number }
  destination: { x: number; y: number } | null
  selectedPos: { x: number; y: number } | null
  teleportOriginKey: string | null
  teleportDestinationKeys: ReadonlySet<string> | undefined
  vision: number
  zoom: number
  cameraPos: { x: number; y: number }  // grid units (float); camera centre
  draggingId: string | null
  draggedTile: MapTile | null
  selectedDeckId: string | null
  questMarkers: QuestMapMarker[]
  partyMarkers: PartyExplorerMarker[]
  onDrop(tileId: string, x: number, y: number): void
  onPlaceSelected(x: number, y: number): void
  onTileClick(x: number, y: number): void
  onCameraChange(x: number, y: number): void
  onZoom(dir: 1 | -1): void
  onZoomChange(zoom: number): number
  onUserInteraction(): void
}

// ── Marker colours by difficulty ──────────────────────────────────────────────
const DIFF_RING: Record<QuestDifficulty, string> = {
  easy:   'border-green-400  bg-green-900/60',
  medium: 'border-amber-400  bg-amber-900/60',
  hard:   'border-red-400    bg-red-900/60',
}

function MarkerIcon({ kind }: { kind: QuestMapMarker['kind'] }) {
  switch (kind) {
    case 'escort': return <Flag size="85%" />
    case 'delivery': return <Package size="85%" />
    case 'bounty': return <TileIcon kind="bounty" />
    case 'extermination_center': return <Swords size="85%" />
    default: return null
  }
}

export function baseTileSize(width: number) {
  return __UI_NOVA__ && NOVA && width > 560 ? (width > 900 ? 88 : 64) : 52
}

export default function MapViewport({
  grid, sightedCells, playerPos, destination, selectedPos, teleportOriginKey, teleportDestinationKeys, vision, zoom, cameraPos, draggingId, draggedTile, selectedDeckId, questMarkers, partyMarkers, onDrop, onPlaceSelected, onTileClick, onCameraChange, onZoom, onZoomChange, onUserInteraction,
}: Props) {
  const pins = questMarkers.filter(m => m.kind !== 'extermination_area')
  const objectives = new Set(pins.map(m => gridKey(m.x, m.y)))
  const allies = new Set(partyMarkers.map(m => gridKey(m.x, m.y)))
  const visRadius = getVisionRadius(vision)
  const focus = useActiveInterruption()?.focus
  const bounds = useMapStore(state => state.dungeonRun ? DUNGEON_BOUNDS : undefined)

  // Viewport size — fluid: fills the available width, height clamped by ratio.
  const [vpW, setVpW] = useState(676)
  const [vpH, setVpH] = useState(468)
  // The table of the new interface can be much wider, so its tiles grow with it.
  const tilePx = Math.round(baseTileSize(vpW) * zoom)

  // Camera is stored directly in grid units — no rounding, no player follow
  const camX = cameraPos.x
  const camY = cameraPos.y

  // Pixel position of tile (gx, gy)
  const tileLeft = (gx: number) => (gx - camX) * tilePx + vpW / 2 - tilePx / 2
  const tileTop  = (gy: number) => (gy - camY) * tilePx + vpH / 2 - tilePx / 2

  // Range of grid cells to render
  const gxMin = Math.floor(camX - vpW / (2 * tilePx)) - 1
  const gxMax = Math.ceil( camX + vpW / (2 * tilePx)) + 1
  const gyMin = Math.floor(camY - vpH / (2 * tilePx)) - 1
  const gyMax = Math.ceil( camY + vpH / (2 * tilePx)) + 1

  // Background offset — derived from camera position in grid units
  const bgX = (((vpW / 2 - tilePx / 2) - cameraPos.x * tilePx) % tilePx + tilePx) % tilePx
  const bgY = (((vpH / 2 - tilePx / 2) - cameraPos.y * tilePx) % tilePx + tilePx) % tilePx

  // Block page scroll
  const containerRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const block = (e: WheelEvent) => { e.preventDefault() }
    el.addEventListener('wheel', block, { passive: false })
    return () => el.removeEventListener('wheel', block)
  }, [])

  // Responsive sizing — measure available width, derive a clamped height.
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const update = () => {
      const w = el.clientWidth || 676
      setVpW(w)
      setVpH(el.offsetHeight)
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Pixel-level pan — stores camera position at drag start
  const panRef = useRef<{ mx: number; my: number; cx: number; cy: number; moved: boolean } | null>(null)
  const pointersRef = useRef(new Map<number, { x: number; y: number }>())
  const pinchRef = useRef<{
    distance: number
    zoom: number
    gridX: number
    gridY: number
  } | null>(null)
  const suppressNextClick = useRef(false)

  function relativePoint(clientX: number, clientY: number) {
    const rect = containerRef.current?.getBoundingClientRect()
    return {
      x: clientX - (rect?.left ?? 0),
      y: clientY - (rect?.top ?? 0),
    }
  }

  function pinchPoints() {
    const points = Array.from(pointersRef.current.values())
    if (points.length < 2) return null
    return [points[0], points[1]] as const
  }

  function startPinch() {
    const points = pinchPoints()
    if (!points) return

    const [a, b] = points
    const anchorX = (a.x + b.x) / 2
    const anchorY = (a.y + b.y) / 2
    const distance = Math.hypot(b.x - a.x, b.y - a.y)
    if (distance <= 0) return

    pinchRef.current = {
      distance,
      zoom,
      gridX: cameraPos.x + (anchorX - vpW / 2) / tilePx,
      gridY: cameraPos.y + (anchorY - vpH / 2) / tilePx,
    }
    panRef.current = null
    suppressNextClick.current = true
  }

  function updatePinch() {
    const pinch = pinchRef.current
    const points = pinchPoints()
    if (!pinch || !points) return

    const [a, b] = points
    const distance = Math.hypot(b.x - a.x, b.y - a.y)
    if (distance <= 0) return
    const anchorX = (a.x + b.x) / 2
    const anchorY = (a.y + b.y) / 2

    const nextZoom = onZoomChange(pinch.zoom * (distance / pinch.distance))
    const nextTilePx = Math.round(52 * nextZoom)
    onCameraChange(
      pinch.gridX - (anchorX - vpW / 2) / nextTilePx,
      pinch.gridY - (anchorY - vpH / 2) / nextTilePx,
    )
  }

  const handlePointerDown = (e: React.PointerEvent) => {
    if (draggingId !== null || e.button !== 0) return
    e.preventDefault()
    onUserInteraction()
    const point = relativePoint(e.clientX, e.clientY)
    pointersRef.current.set(e.pointerId, point)

    if (pointersRef.current.size >= 2) {
      // Entering pinch mode — capture this pointer so we track it even if
      // it leaves the viewport. Single-pointer clicks/pans do NOT capture
      // so that onClick on child tiles still fires normally.
      e.currentTarget.setPointerCapture(e.pointerId)
      startPinch()
      return
    }

    panRef.current = { mx: e.clientX, my: e.clientY, cx: cameraPos.x, cy: cameraPos.y, moved: false }
  }

  const handlePointerMove = (e: React.PointerEvent) => {
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, relativePoint(e.clientX, e.clientY))
    }

    if (pinchRef.current) {
      e.preventDefault()
      updatePinch()
      return
    }

    if (!panRef.current) return
    const dx = e.clientX - panRef.current.mx
    const dy = e.clientY - panRef.current.my
    if (!panRef.current.moved && Math.hypot(dx, dy) > 4) panRef.current.moved = true
    // Convert pixel drag to grid units
    onCameraChange(panRef.current.cx - dx / tilePx, panRef.current.cy - dy / tilePx)
  }

  const handlePointerUp = (e: React.PointerEvent) => {
    pointersRef.current.delete(e.pointerId)
    if (pinchRef.current) {
      suppressNextClick.current = true
      pinchRef.current = null
      panRef.current = null
      return
    }
    if (panRef.current?.moved) suppressNextClick.current = true
    panRef.current = null
  }

  function placementState(gx: number, gy: number): 'valid' | 'invalid' | 'none' {
    if (!draggedTile || grid[gridKey(gx, gy)]) return 'none'

    if (canPlaceTile(grid, draggedTile, gx, gy, bounds)) return 'valid'

    // Keep distant empty cells neutral; only highlight conflicts near the map.
    const adjacent = DIRS.some(dir => {
      const { dx, dy } = DIR_DELTA[dir]
      const neighbor = grid[gridKey(gx + dx, gy + dy)]
      return neighbor && (neighbor.content.type !== 'dungeonObstacle' || draggedTile.connections.includes(dir))
    })
    return adjacent ? 'invalid' : 'none'
  }

  // Build visible cells
  type Cell = {
    key: string
    gx: number; gy: number
    left: number; top: number
    tile: PlacedTile | null
    sight: TileContent | null
    vis: Visibility
    placement: 'valid' | 'invalid' | 'none'
  }
  const cells: Cell[] = []
  const labelSpace = new Set<string>()

  // Reserve a clear stretch of the row for each callout. In dense rows the
  // coordinates stay inside the destination instead of covering another tile.
  function towerLabel(x: number, y: number) {
    const left = tileLeft(x)
    const top = tileTop(y)
    if (left < 0 || left + tilePx > vpW || top + tilePx <= 0 || top >= vpH) return
    const center = top + tilePx / 2
    const offset = Math.max(12, Math.min(center, vpH - 12)) - center
    const width = `(${x}, ${y})`.length * 7 + 16
    const count = Math.ceil(width / tilePx)
    for (const side of ['left', 'right'] as const) {
      const dir = side === 'left' ? -1 : 1
      const edge = left + (dir === 1 ? tilePx : 0) + dir * width
      if (edge < 0 || edge > vpW) continue
      const keys = Array.from({ length: count }, (_, i) => gridKey(x + dir * (i + 1), y))
      if (keys.some(k => grid[k] || sightedCells[k] || labelSpace.has(k))) continue
      keys.forEach(k => labelSpace.add(k))
      return { side, offset }
    }
  }

  for (let gy = gyMin; gy <= gyMax; gy++) {
    for (let gx = gxMin; gx <= gxMax; gx++) {
      const key = gridKey(gx, gy)
      const tile = grid[key] ?? null
      const dist = chebyshevDistance({ x: gx, y: gy }, playerPos)

      const rawVis: Visibility =
        dist <= visRadius     ? 'clear'    :
        dist <= visRadius + 2 ? 'penumbra' :
                                'fog'
      const previewContent = sightedCells[key] ?? null
      // Only a known landmark rises above the fog, never its neighbours.
      const kind = (tile?.content ?? previewContent)?.type
      const tower = kind === 'whiteTower' || kind === 'blueTower' || kind === 'redTower'
      const vis: Visibility = tower ? 'clear' : rawVis
      const sight = (!tile && (vis !== 'fog' || previewContent?.type === 'dungeonEvent')) ? previewContent : null
      const placement = placementState(gx, gy)

      cells.push({ key, gx, gy, left: tileLeft(gx), top: tileTop(gy), tile, sight, vis, placement })
    }
  }

  return (
    <div
      ref={containerRef}
      className={cn(
        'ii-map-viewport relative rounded-xl border border-slate-200 dark:border-slate-800 select-none',
        draggingId === null ? 'cursor-grab active:cursor-grabbing' : '',
      )}
      style={{ width: '100%', aspectRatio: '100 / 62', minHeight: 'var(--map-floor, 300px)', maxHeight: 'var(--map-ceiling, 468px)', overflow: 'hidden', touchAction: 'none' }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      onWheel={e => {
        onUserInteraction()
        onZoom(e.deltaY > 0 ? -1 : 1)
      }}
    >
      {/* Grid background */}
      <div
        className="absolute inset-0 rounded-xl"
        style={{
          backgroundImage:
            'linear-gradient(var(--map-grid, #1b303e) 1px,transparent 1px),linear-gradient(90deg,var(--map-grid, #1b303e) 1px,transparent 1px)',
          backgroundSize: `${tilePx}px ${tilePx}px`,
          backgroundPosition: `${bgX}px ${bgY}px`,
          backgroundColor: 'var(--map-void, #0e1e2b)',
        }}
      />

      {/* Quest area tints — rendered below tiles so they don't block clicks */}
      {questMarkers.filter(m => m.kind === 'extermination_area').map(m => {
        const left = tileLeft(m.x)
        const top  = tileTop(m.y)
        if (left < -tilePx || left > vpW || top < -tilePx || top > vpH) return null
        return (
          <div
            key={`qa-${m.x},${m.y}`}
            className="absolute pointer-events-none z-10"
            style={{ left, top, width: tilePx, height: tilePx }}
          >
            <div className="absolute inset-1 rounded bg-red-600/10 border border-red-600/15" />
          </div>
        )
      })}

      {cells.map(({ key, gx, gy, left, top, tile, sight, vis, placement }) => (
        <div
          key={key}
          data-event-target={focus?.x === gx && focus.y === gy ? key : undefined}
          className="absolute"
          style={{ left, top, width: tilePx, height: tilePx, padding: tilePx < 36 ? 1 : 2 }}
        >
          {tile ? (
            <MapTileCell
              tile={tile}
              isPlayer={gx === playerPos.x && gy === playerPos.y}
              isDestination={!!(destination?.x === gx && destination?.y === gy)}
              isSelected={!!(selectedPos?.x === gx && selectedPos?.y === gy)}
              teleportRole={key === teleportOriginKey ? 'origin' : teleportDestinationKeys?.has(key) ? 'destination' : undefined}
              towerLabel={teleportDestinationKeys?.has(key) ? towerLabel(gx, gy) : undefined}
              dungeon={!!bounds}
              objective={objectives.has(key)}
              ally={allies.has(key)}
              visibility={vis}
              tileSize={tilePx}
              onClick={() => {
                if (suppressNextClick.current) { suppressNextClick.current = false; return }
                onUserInteraction()
                onTileClick(gx, gy)
              }}
            />
          ) : (
            <div
              className={cn(
                'w-full h-full rounded relative overflow-hidden transition-colors cursor-pointer hover:bg-slate-800/30',
                (draggingId || selectedDeckId) && placement === 'valid' && 'border-2 border-dashed border-emerald-400/70 bg-emerald-900/20 hover:bg-emerald-900/35 cursor-copy',
                (draggingId || selectedDeckId) && placement === 'invalid' && 'border-2 border-dashed border-red-500/60 bg-red-950/25 hover:bg-red-950/35 cursor-not-allowed',
              )}
              onClick={() => {
                if (suppressNextClick.current) { suppressNextClick.current = false; return }
                onUserInteraction()
                if (selectedDeckId) { onPlaceSelected(gx, gy); return }
                onTileClick(gx, gy)
              }}
              onPointerUp={e => {
                if (!draggingId) return
                e.preventDefault()
                e.stopPropagation()
                suppressNextClick.current = true
                onUserInteraction()
                onDrop(draggingId, gx, gy)
              }}
              onDragOver={e => {
                e.preventDefault()
                e.dataTransfer.dropEffect = draggingId !== null && placement === 'valid' ? 'move' : 'none'
              }}
              onDragEnter={e => {
                e.preventDefault()
              }}
              onDrop={e => {
                e.preventDefault()
                const id = e.dataTransfer.getData('tileId') || e.dataTransfer.getData('text/plain') || draggingId
                if (id) {
                  onUserInteraction()
                  onDrop(id, gx, gy)
                }
              }}
            >
              {sight && sight.type !== 'empty' && (
                <div className="ii-map-preview" data-visibility={vis}>
                  <TileIcon kind={sight.type} />
                </div>
              )}
              {selectedPos?.x === gx && selectedPos?.y === gy && !(destination?.x === gx && destination?.y === gy) && (
                <div className="ii-tile-selected" />
              )}
              {destination?.x === gx && destination?.y === gy && (
                <div className="ii-tile-destination" />
              )}
            </div>
          )}
        </div>
      ))}

      {/* Quest pin markers — rendered above tiles */}
      {pins.map((m, i) => {
        const left = tileLeft(m.x)
        const top  = tileTop(m.y)
        if (left < -tilePx || left > vpW || top < -tilePx || top > vpH) return null
        const pinSize = Math.round(tilePx * 0.29)
        return (
          <div
            key={`qm-${i}-${m.x},${m.y}`}
            className={cn('ii-map-pin absolute pointer-events-none z-50 flex items-center justify-center border', DIFF_RING[m.difficulty])}
            style={{ left: left + tilePx * 0.08, top: top + tilePx * 0.08, width: pinSize, height: pinSize }}
            title={`${m.label} (${m.x}, ${m.y})`}
          >
            <MarkerIcon kind={m.kind} />
          </div>
        )
      })}

      {/* Party explorer markers */}
      {partyMarkers.map((m, i) => {
        const left = tileLeft(m.x)
        const top  = tileTop(m.y)
        if (left < -tilePx || left > vpW || top < -tilePx || top > vpH) return null
        const size = Math.max(4, Math.round(tilePx * 0.22))
        // Explorers sharing a tile stand side by side.
        const beside = __UI_NOVA__ && NOVA ? partyMarkers.slice(0, i).filter(o => o.x === m.x && o.y === m.y).length * (size + 3) : 0
        return (
          <div
            key={`party-${m.id}`}
            className="absolute pointer-events-none z-50"
            style={{ left: left + tilePx * 0.8 - beside, top: top + tilePx * 0.8, transform: 'translate(-50%, -50%)' }}
            title={m.name}
          >
            <div
              className="rounded-full border border-[#08121b] shadow-[0_0_0_1px_#08121b]"
              style={{ width: size, height: size, backgroundColor: m.color }}
            />
          </div>
        )
      })}
    </div>
  )
}
