import heroMarker from '../../assets/hero/map-chibi.png'
import type { PlacedTile } from '../../types/map'
import { estimateMonster } from '../../formulas/monsters'
import { MONSTER_MAP, MONSTERS } from '../../data/monsters'
import { TileIcon, TileLevel, TileTerrain } from './TileArt'
import { cn } from '../../lib/utils'

export type Visibility = 'clear' | 'penumbra' | 'fog'

interface Props {
  tile: PlacedTile
  isPlayer: boolean
  isDestination: boolean
  isSelected: boolean
  teleportRole?: 'origin' | 'destination'
  towerLabel?: { side: 'left' | 'right'; offset: number }
  visibility: Visibility
  dungeon: boolean
  objective: boolean
  ally: boolean
  tileSize: number
  onClick(): void
}

function visualContent(tile: PlacedTile, isPlayer: boolean): PlacedTile['content'] {
  if (tile.content.type === 'monster' && tile.explored && !isPlayer) {
    return { type: 'empty' }
  }
  return tile.content
}

function buildTitle(tile: PlacedTile): string {
  const base = `Tile Nível ${tile.level}`
  if (tile.content.type === 'monster') {
    const lvl      = tile.content.monsterLevel ?? tile.level
    const template = MONSTER_MAP.get(tile.content.monsterType ?? '') ?? MONSTERS[0]
    const g        = estimateMonster(template, lvl, 'normal')
    return `${base} — ${template.name} Nv.${lvl}\nHP ${g.hp}  ATK ${g.atk}  DEF ${g.def}`
  }
  if (tile.content.type === 'treasure') return `${base} — Tesouro: Demon Dourado e baú`
  if (tile.content.type === 'market')   return `${base} — Mercado`
  if (tile.content.type === 'tileMarket') return `${base} — Mercado de Tiles`
  if (tile.content.type === 'blueTower') return `${base} — Torre Azul`
  if (tile.content.type === 'whiteTower') return `${base} — Torre Branca`
  if (tile.content.type === 'redTower') {
    return tile.explored
      ? `${base} - Uma torre vermelha, ela perdeu sua aura.`
      : `${base} - Uma torre vermelha, tem uma aura sinistra.`
  }
  if (tile.content.type === 'dungeonObstacle') return `${base} - Parede`
  if (tile.content.type === 'dungeonEvent') return `${base} - Evento de dungeon`
  if (tile.content.type === 'npcRescue') {
    const lvl      = tile.content.monsterLevel ?? tile.level + 3
    const template = MONSTER_MAP.get(tile.content.monsterType ?? '') ?? MONSTERS[0]
    return base + ' - Predador ' + template.name + ' Nv.' + lvl + '\nNPC: ' + (tile.content.rescueNpc?.name ?? 'Desconhecido')
  }
  return base
}

export default function MapTileCell({
  tile, isPlayer, isDestination, isSelected, teleportRole, towerLabel, visibility, dungeon, objective, ally, tileSize, onClick,
}: Props) {
  const content = visualContent(tile, isPlayer)

  const showContentIcon =
    visibility === 'clear' &&
    content.type !== 'empty' &&
    (!tile.explored || content.type === 'market' || content.type === 'tileMarket' || content.type === 'quest' || content.type === 'blueTower' || content.type === 'redTower' || content.type === 'whiteTower' || content.type === 'npcRescue' || content.type === 'dungeonObstacle' || content.type === 'dungeonEvent')

  const centeredContentIcon = !isPlayer && (content.type === 'blueTower' || content.type === 'whiteTower' || content.type === 'dungeonObstacle')
  const coordinates = teleportRole === 'destination' ? `(${tile.x}, ${tile.y})` : null
  const inlineCoordinates = coordinates && tileSize < 44 ? `${tile.x},${tile.y}` : coordinates

  return (
    <div
      onClick={onClick}
      title={coordinates ?? (visibility !== 'fog' ? buildTitle(tile) : undefined)}
      data-teleport={teleportRole}
      data-visibility={visibility}
      className={cn(
        'ii-map-cell relative w-full h-full',
        tileSize < 36 && 'ii-map-compact',
        !isPlayer && 'cursor-pointer hover:brightness-125 transition-[filter] duration-100',
      )}
    >
      <TileTerrain
        tile={tile}
        dungeon={dungeon}
        decorate={visibility === 'clear' && tileSize >= 42 && !isPlayer}
        objective={objective}
        ally={ally}
      />
      <div className={cn('ii-map-symbols', objective && 'ii-map-objective', ally && 'ii-map-ally')}>
        {showContentIcon && (
          <div className={cn('ii-map-event', centeredContentIcon && 'ii-map-centered', content.type === 'dungeonObstacle' && 'ii-map-wall')}>
            <TileIcon kind={content.type} visited={tile.explored} />
          </div>
        )}

        {inlineCoordinates && !towerLabel ? (
          <span className="ii-map-coords" style={{ fontSize: `min(${150 / inlineCoordinates.length}cqi, 11px)` }}>
            {inlineCoordinates}
          </span>
        ) : visibility === 'clear' && content.type !== 'dungeonObstacle' && (
          <TileLevel level={tile.level} visited={tile.explored} />
        )}

        {/* Player marker */}
        {isPlayer && (
          <div className="ii-map-player">
            {tileSize > 26 ? (
              <span className="ii-map-hero">
                <img src={heroMarker} alt="" draggable={false} />
              </span>
            ) : <span className="ii-map-diamond" />}
          </div>
        )}
      </div>

      {coordinates && towerLabel && (
        <span className="ii-map-coords" data-side={towerLabel.side} style={{ marginTop: towerLabel.offset }}>
          {coordinates}
        </span>
      )}

      {!teleportRole && (isDestination || isSelected) && (
        <div className={isDestination ? 'ii-tile-destination' : 'ii-tile-selected'} />
      )}
    </div>
  )
}
