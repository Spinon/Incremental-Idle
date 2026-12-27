export type Direction = 'N' | 'S' | 'E' | 'W'
export const BIOMES = ['forest', 'desert'] as const
export type Biome = typeof BIOMES[number]
/** Map fields that each floor keeps for itself. The rest belongs to the journey. */
export const FLOOR_KEYS = [
  'biome', 'fogSeed', 'worldRng', 'grid', 'deck', 'deckAccum', 'playerPos', 'sightedCells',
  'blueTowerBossPending', 'marketOffers', 'tileMarketOffers', 'bountyTiles', 'tilesPlaced', 'easyTilesRemaining',
] as const

import type { PartyNpc } from './party'
import type { MonsterRarity } from './monster'

export type SpecialEncounterVariant = 'normal' | 'golden' | 'predator' | 'boss'
export type SpecialVictoryScript = 'redTowerDungeonSuccess'

export interface RedTowerVictoryRewards {
  itemReceived?: boolean
  gold: number
  xp: number
  wordSand: number
  itemName: string
  itemNameEn: string
  itemRarity: string
  materialTier: number
  materialCount: number
}

export interface SpecialEncounter {
  variant: SpecialEncounterVariant
  monsterType?: string
  monsterLevel?: number
  monsterRarity?: MonsterRarity
  bossSpellIds?: string[]
  victoryScript?: SpecialVictoryScript
}

export interface TileContent {
  type: 'empty' | 'monster' | 'treasure' | 'market' | 'tileMarket' | 'quest' | 'blueTower' | 'redTower' | 'whiteTower' | 'npcRescue' | 'dungeonObstacle' | 'dungeonEvent'
  xpAmount?: number
  monsterLevel?: number
  /** Monster template ID (e.g. 'goblin', 'wolf') */
  monsterType?: string
  /** Monster rarity string (MonsterRarity) */
  monsterRarity?: string
  /** Bounty quest bound to this tile; makes the monster encounter special. */
  bountyQuestId?: string
  bountyTargetName?: string
  bountyTargetNameEn?: string
  bountyIsNpc?: boolean
  rescueNpc?: PartyNpc
  dungeonBossSpellIds?: string[]
  dungeonOriginKey?: string
  specialEncounter?: SpecialEncounter
}

export interface MapTile {
  id: string
  connections: Direction[]
  biome: Biome
  level: number
  content: TileContent
}

export interface TileMarketOffer {
  tiles: Array<MapTile & { price: number }>
  /** IDs already bought from this persisted tile market. */
  boughtIds?: string[]
}

export interface PlacedTile extends MapTile {
  x: number
  y: number
  explored: boolean
  retryEncounter?: boolean
}
