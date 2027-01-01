import { useRef } from 'react'
import { NOVA } from '../../lib/nova'
import { TAP_SLOP } from './mapInput'
import type { MapTile } from '../../types/map'
import { tileGenerationIntervalMs } from '../../store/mapStore'
import { useSettingsStore } from '../../store/settingsStore'
import { TileIcon, TileLevel, TileTerrain } from './TileArt'
import { cn } from '../../lib/utils'

interface Props {
  dungeon: boolean
  deck: MapTile[]
  deckAccum: number
  moveSpeed: number
  maxDeck: number
  tilesPlaced: number
  selectedId?: string | null
  activePointer?: number
  onDragStart(id: string, pointer: number): void
  onRelease(id: string, x: number, y: number): void
  onDragEnd(): void
  onSelect?(id: string): void
}

export default function TileDeck({
  dungeon, deck, deckAccum, moveSpeed, maxDeck, tilesPlaced, selectedId, activePointer, onRelease, onDragStart, onDragEnd, onSelect,
}: Props) {
  const interval    = tileGenerationIntervalMs(moveSpeed, tilesPlaced)
  const isFull      = deck.length >= maxDeck
  const progress    = isFull ? 100 : Math.min(100, (deckAccum / interval) * 100)
  const timeLeft    = isFull ? 0   : Math.max(0, (interval - deckAccum) / 1000)

  return (
    <div className="ii-deck mt-3">
      {/* Header + progress bar */}
      <div className="flex items-center gap-2 mb-2 text-xs font-bold text-[var(--ii-gold)]">
        <span>Deck</span>
        <span>{deck.length}/{maxDeck}</span>
        <div className="flex-1 h-1 bg-slate-700 rounded-full overflow-hidden">
          <div
            className={cn(
              'h-full rounded-full transition-[width] duration-200',
              isFull ? 'bg-slate-400' : 'bg-[var(--ii-mint)]',
            )}
            style={{ width: `${progress}%` }}
          />
        </div>
        {!isFull && (
          <span>{timeLeft.toFixed(0)}s</span>
        )}
      </div>

      {/* Tile cards */}
      <div className="ii-deck-pieces flex gap-2 flex-wrap">
        {deck.map(tile => (
          <TileCard
            key={tile.id}
            dungeon={dungeon}
            tile={tile}
            selected={selectedId === tile.id}
            activePointer={activePointer}
            onRelease={onRelease}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
            onSelect={onSelect}
          />
        ))}
        {/* Empty slots */}
        {Array.from({ length: maxDeck - deck.length }).map((_, i) => (
          <div
            key={`empty_${i}`}
            className="ii-deck-gap w-[52px] h-[52px] rounded border border-[#9d8056]"
          />
        ))}
      </div>
    </div>
  )
}

function TileCard({
  dungeon,
  tile,
  selected,
  activePointer,
  onRelease,
  onDragStart,
  onDragEnd,
  onSelect,
}: Pick<Props, 'dungeon' | 'activePointer' | 'onRelease' | 'onDragStart' | 'onDragEnd' | 'onSelect'> &
  { tile: MapTile; selected?: boolean }) {
  const en = useSettingsStore(s => s.lang === 'en')
  const down = useRef<{
    pointer: number; x: number; y: number; time: number
    intent: 'tap' | 'drag' | 'scroll'; scrollLeft: number
  } | null>(null)
  function cancel(pointer: number) {
    if (down.current?.pointer !== pointer) return
    down.current = null
    if (activePointer === pointer) onDragEnd()
  }
  return (
    <button
      type="button"
      aria-pressed={!!selected}
      onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0 || activePointer !== undefined) return
        e.currentTarget.setPointerCapture(e.pointerId)
        down.current = {
          pointer: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp,
          intent: 'tap', scrollLeft: e.currentTarget.parentElement!.scrollLeft,
        }
        onDragStart(tile.id, e.pointerId)
      }}
      onPointerMove={e => {
        const d = down.current
        if (d?.pointer !== e.pointerId) return
        const dx = e.clientX - d.x, dy = e.clientY - d.y
        const row = e.currentTarget.parentElement!
        // Native pan-x also cancels diagonal drops. Only lock a horizontal swipe
        // when this particular hand overflows and the finger stays in the row.
        if (d.intent === 'tap' && Math.hypot(dx, dy) > TAP_SLOP) {
          const swipe = e.pointerType === 'touch' && row.scrollWidth > row.clientWidth &&
            Math.abs(dx) > Math.abs(dy) * 2.5 && Math.abs(dy) < row.clientHeight / 2
          d.intent = swipe ? 'scroll' : 'drag'
          if (swipe) onDragEnd()
        }
        if (d.intent === 'scroll') row.scrollLeft = d.scrollLeft - dx
      }}
      onPointerUp={e => {
        const d = down.current
        if (d?.pointer !== e.pointerId) return
        cancel(e.pointerId)
        if (activePointer !== e.pointerId || d.intent === 'scroll') return
        if (d.intent === 'drag' || Math.hypot(e.clientX - d.x, e.clientY - d.y) > TAP_SLOP) {
          onRelease(tile.id, e.clientX, e.clientY)
        } else if (!NOVA || e.pointerType === 'mouse' || e.timeStamp - d.time < 450) {
          onSelect?.(tile.id)
        }
      }}
      onLostPointerCapture={e => cancel(e.pointerId)}
      onPointerCancel={e => cancel(e.pointerId)}
      // Keyboard and assistive activation. Pointer taps already committed on release.
      onClick={e => { if (e.detail === 0) onSelect?.(tile.id) }}
      className={cn(
        'ii-deck-piece relative w-[52px] h-[52px] cursor-pointer active:cursor-grabbing select-none hover:brightness-110',
        selected && 'ring-2 ring-sky-400 ring-offset-1 ring-offset-slate-900',
      )}
      title={`${en ? `Level ${tile.level} tile` : `Peça de nível ${tile.level}`}: ${
        tile.content.type === 'treasure' ? (en ? 'treasure' : 'tesouro') :
        tile.content.type === 'monster'  ? (en ? `enemy Lv.${tile.content.monsterLevel}` : `inimigo Nv.${tile.content.monsterLevel}`) :
        en ? 'empty' : 'vazia'
      }`}
    >
      <TileTerrain tile={tile} dungeon={dungeon} decorate />
      <div className="ii-map-symbols">
        {(tile.content.type === 'monster' || tile.content.type === 'treasure') && (
          <div className="ii-map-event"><TileIcon kind={tile.content.type} /></div>
        )}
        <TileLevel level={tile.level} />
      </div>
    </button>
  )
}
