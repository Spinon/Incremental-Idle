import type { Direction, MapTile, PlacedTile, TileContent } from '../../types/map'
import './tile-art.css'

// ART-017: road columns are NESW bit masks, rows are fresh/visited per zone.
const bits: Record<Direction, number> = { N: 1, E: 2, S: 4, W: 8 }
const events = {
  treasure: 0, market: 1, tileMarket: 2, monster: 3, quest: 4, blueTower: 5, whiteTower: 5,
  redTower: 6, npcRescue: 7, dungeonEvent: 8, dungeonObstacle: 9, bounty: 10,
}

export function TileIcon({ kind, visited }: { kind: TileContent['type'] | 'bounty'; visited?: boolean }) {
  if (kind === 'empty') return null
  const index = kind === 'redTower' && visited ? 11 : events[kind]
  return <span aria-hidden className="ii-tile-icon" data-kind={kind} style={{ backgroundPositionX: `${index * 100 / 11}%` }} />
}

export function TileLevel({ level, visited }: { level: number; visited?: boolean }) {
  return (
    <span className="ii-map-level" data-visited={visited}>
      {visited && level < 100 && (
        <svg aria-hidden viewBox="0 0 8 8">
          <path d="M1 4l2 2 4-5" stroke="#77ffbc" strokeWidth="1.7" fill="none" />
        </svg>
      )}
      {level}
    </span>
  )
}

interface TerrainProps {
  tile: MapTile | PlacedTile
  dungeon: boolean
  decorate: boolean
  objective?: boolean
  ally?: boolean
}

export function TileTerrain({ tile, dungeon, decorate, objective, ally }: TerrainProps) {
  const wall = tile.content.type === 'dungeonObstacle'
  const mask = wall ? 0 : tile.connections.reduce((value, dir) => value | bits[dir], 0)
  const placed = 'explored' in tile
  const row = (dungeon ? 2 : 0) + (placed && tile.explored ? 1 : 0)
  // Keep the scenery fixed while panning, zooming and revisiting.
  const key = placed ? `${tile.x},${tile.y}` : tile.id
  let seed = dungeon ? 71 : 23
  for (let i = 0; i < key.length; i++) seed = (Math.imul(seed, 31) + key.charCodeAt(i)) >>> 0
  const zone = dungeon ? '100%' : '0%'
  const prop = (index: number, corner: 'top' | 'bottom') => index < 4 && (
    <span className={`ii-tile-prop ii-tile-${corner}`} style={{ backgroundPosition: `${index * 100 / 3}% ${zone}` }} />
  )
  return (
    <div aria-hidden className="ii-tile-terrain" data-biome={dungeon ? undefined : tile.biome} style={{
      backgroundPosition: `${mask * 100 / 15}% ${row * 100 / 3}%, ${seed % 4 * 100 / 3}% ${zone}`,
    }}>
      {decorate && !wall && !objective && prop(seed % 5, 'top')}
      {decorate && !wall && !ally && seed % 3 !== 1 && prop((seed % 5 + 2 + seed % 2) % 4, 'bottom')}
    </div>
  )
}
