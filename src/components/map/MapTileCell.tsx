import heroMarker from '../../assets/hero/batedora/map.webp'
import type { PlacedTile } from '../../types/map'
import { previewEnragedLevel, stableMonsterForTile } from '../../modules/world/encounters'
import type { MonsterRarity } from '../../types/monster'
import { estimateMonster } from '../../formulas/monsters'
import { MONSTER_MAP } from '../../data/monsters'
import { useSettingsStore } from '../../store/settingsStore'
import { TileIcon, TileLevel, TileTerrain } from './TileArt'
import { cn } from '../../lib/utils'

export type Visibility = 'clear' | 'penumbra' | 'fog'

interface Props {
  encounterTiles: number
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
}

function visualContent(tile: PlacedTile, isPlayer: boolean): PlacedTile['content'] {
  if (tile.content.type === 'monster' && tile.explored && !isPlayer) {
    return { type: 'empty' }
  }
  return tile.content
}

const PLACES: Partial<Record<PlacedTile['content']['type'], [pt: string, en: string]>> = {
  treasure: ['Tesouro: Demônio Dourado e baú', 'Treasure: Golden Demon and chest'],
  market: ['Mercado', 'Market'],
  tileMarket: ['Mercado de peças', 'Tile market'],
  blueTower: ['Torre Azul', 'Blue Tower'],
  whiteTower: ['Torre Branca', 'White Tower'],
  dungeonObstacle: ['Parede', 'Wall'],
  dungeonEvent: ['Evento da masmorra', 'Dungeon event'],
}

function buildTitle(tile: PlacedTile, en: boolean, count: number): string {
  const { level, content, explored } = tile
  const base = en ? `Level ${level} tile` : `Peça de nível ${level}`
  const template = MONSTER_MAP.get(content.monsterType ?? '') ?? stableMonsterForTile(tile)
  const enemy = (lvl: number) => `${(en ? template.nameEn : template.namePt) ?? template.name} ${en ? 'Lv.' : 'Nv.'}${lvl}`
  if (content.type === 'monster') {
    const baseLevel = content.monsterLevel ?? level
    const lvl = !explored && !content.bountyQuestId ? previewEnragedLevel(baseLevel, count) : baseLevel
    const g = estimateMonster(template, lvl, (content.monsterRarity ?? 'normal') as MonsterRarity, count)
    return `${base}: ${enemy(lvl)}\nHP ${g.hp}  ATK ${g.atk}  DEF ${g.def}`
  }
  if (content.type === 'redTower') return `${base}: ${explored
    ? (en ? 'a red tower, its aura has faded.' : 'uma torre vermelha, ela perdeu sua aura.')
    : (en ? 'a red tower with a sinister aura.' : 'uma torre vermelha, tem uma aura sinistra.')}`
  if (content.type === 'npcRescue') {
    return `${base}: ${en ? 'Predator' : 'Predador'} ${enemy(content.monsterLevel ?? level + 3)}\nNPC: ${content.rescueNpc?.name ?? (en ? 'Unknown' : 'Desconhecido')}`
  }
  const place = PLACES[content.type]
  return place ? `${base}: ${place[en ? 1 : 0]}` : base
}

export default function MapTileCell({
  encounterTiles, tile, isPlayer, isDestination, isSelected, teleportRole, towerLabel, visibility, dungeon, objective, ally, tileSize,
}: Props) {
  const en = useSettingsStore(s => s.lang === 'en')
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
      title={coordinates ?? (visibility !== 'fog' ? buildTitle(tile, en, encounterTiles) : undefined)}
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
