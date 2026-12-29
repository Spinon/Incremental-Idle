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
  onDragStart(id: string): void
  onDragEnd(): void
  onSelect?(id: string): void
}

export default function TileDeck({
  dungeon, deck, deckAccum, moveSpeed, maxDeck, tilesPlaced, selectedId, onDragStart, onDragEnd, onSelect,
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
  onDragStart,
  onDragEnd,
  onSelect,
}: { dungeon: boolean; tile: MapTile; selected?: boolean; onDragStart(id: string): void; onDragEnd(): void; onSelect?(id: string): void }) {
  const en = useSettingsStore(s => s.lang === 'en')
  return (
    <div
      onPointerDown={e => {
        // A finger captures the piece it touches; let go, so the drop reaches the map.
        if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
        onDragStart(tile.id)
      }}
      onPointerUp={onDragEnd}
      onPointerCancel={onDragEnd}
      onClick={() => onSelect?.(tile.id)}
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
    </div>
  )
}
