import type { BountyTileEntry } from '../../formulas/quests'
import type { PartyNpc } from '../../types/party'
import type { MonsterRarity } from '../../types/monster'
import type { PlacedTile, SpecialEncounter, TileContent } from '../../types/map'
import { rollEncounterReward, type EncounterReward } from '../loot/encounters.ts'
import { withWorldRandom, type WorldRandom } from './deck.ts'
import { FOREST_RANDOM_MONSTERS, monstersForBiome } from '../../data/monsters.ts'
import { encounterTiles, maxEnragedBonus, type TileProgress } from './tileScaling.ts'

export function previewEnragedLevel(baseLevel: number, tilesPlaced: number) {
  return baseLevel + Math.ceil(maxEnragedBonus(tilesPlaced) / 2)
}

export function enragedLevelBonus(tilesPlaced: number, random: () => number) {
  return 1 + Math.floor(random() * maxEnragedBonus(tilesPlaced))
}

export function stableMonsterForTile(tile: PlacedTile) {
  const hash = Math.abs((tile.x * 73856093) ^ (tile.y * 19349663) ^ (tile.level * 83492791))
  const candidates = monstersForBiome(tile.biome)
  const pool = candidates.length > 0 ? candidates : FOREST_RANDOM_MONSTERS
  return pool[hash % pool.length]
}

export type MapScene = 'map' | 'home' | 'market' | 'tileMarket' | 'tower' | 'whiteTower' | 'redTower' | 'redTowerVictory' | 'redTowerBlocked'

export interface TileEnemyQueue {
  encounterReward?: EncounterReward
  level: number
  baseLevel: number
  type?: string
  rarity?: MonsterRarity
  tilesPlaced: number
  enraged: boolean
  questId?: string
  targetName?: string
  targetNameEn?: string
  isNpc?: boolean
  variant?: 'golden' | 'predator' | 'boss'
  rescueNpc?: PartyNpc
  bossSpellIds?: string[]
  specialVictoryScript?: SpecialEncounter['victoryScript']
}

export interface TileEntryResult {
  enemy: TileEnemyQueue | null
  questTileLevel: number | null
}

interface TileEntryState extends WorldRandom, TileProgress {
  pendingNpcRecruit: PartyNpc | null
  pendingXp: number
  bountyTiles: Record<string, BountyTileEntry>
  blueTowerBossPending: Record<string, boolean>
  scene: MapScene
  dungeonRun: { bossKey: string } | null
}

type SpecialSpaceHandler = (st: TileEntryState, tile: PlacedTile) => TileEntryResult | null

function enemyFromSpecialEncounter(st: TileEntryState, tile: PlacedTile, encounter: SpecialEncounter): TileEnemyQueue {
  const baseLevel = Math.max(1, tile.level)
  const enemyLevel = Math.max(baseLevel + 1, encounter.monsterLevel ?? baseLevel + 1)
  return {
    level: enemyLevel,
    baseLevel,
    type: encounter.monsterType ?? tile.content.monsterType ?? stableMonsterForTile(tile).id,
    rarity: encounter.monsterRarity ?? (tile.content.monsterRarity ?? 'unique') as MonsterRarity,
    tilesPlaced: encounterTiles(st),
    enraged: false,
    variant: encounter.variant === 'normal' ? undefined : encounter.variant,
    bossSpellIds: encounter.bossSpellIds ? [...encounter.bossSpellIds] : undefined,
    specialVictoryScript: encounter.victoryScript,
  }
}

const SPECIAL_SPACE_HANDLERS: Partial<Record<TileContent['type'], SpecialSpaceHandler>> = {
  market: (st, tile) => {
    st.scene = 'market'
    if (!tile.explored) tile.explored = true
    return { enemy: null, questTileLevel: null }
  },
  tileMarket: (st, tile) => {
    st.scene = 'tileMarket'
    if (!tile.explored) tile.explored = true
    return { enemy: null, questTileLevel: null }
  },
  // The guardian only fights when challenged, never by walking in or offline.
  whiteTower: (st, tile) => {
    st.scene = 'whiteTower'
    tile.explored = true
    return { enemy: null, questTileLevel: null }
  },
  redTower: (st) => {
    st.scene = 'redTower'
    return { enemy: null, questTileLevel: null }
  },
  quest: (_st, tile) => {
    const questTileLevel = tile.level
    if (!tile.explored) {
      tile.explored = true
      tile.content = { type: 'empty' }
    }
    return { enemy: null, questTileLevel }
  },
  blueTower: (st, tile) => {
    if (tile.explored) {
      st.scene = 'tower'
      return { enemy: null, questTileLevel: null }
    }

    const tileKey = `${tile.x},${tile.y}`
    const baseLevel = Math.max(1, tile.level)
    const enemyLevel = baseLevel + 5
    const count = encounterTiles(st)
    st.blueTowerBossPending[tileKey] = true

    return {
      enemy: {
        level: enemyLevel,
        baseLevel,
        type: 'demon',
        encounterReward: withWorldRandom(st, random => rollEncounterReward('blueTower', enemyLevel, count, random)),
        rarity: 'unique',
        tilesPlaced: count,
        enraged: true,
      },
      questTileLevel: null,
    }
  },
  dungeonEvent: (st, tile) => {
    const tileKey = `${tile.x},${tile.y}`
    const shouldRetryDungeonBoss = !!st.dungeonRun && st.dungeonRun.bossKey === tileKey
    if (tile.explored && !shouldRetryDungeonBoss) return { enemy: null, questTileLevel: null }
    tile.explored = true
    return {
      enemy: enemyFromSpecialEncounter(st, tile, tile.content.specialEncounter ?? {
        variant: 'boss',
        monsterType: tile.content.monsterType,
        monsterLevel: tile.content.monsterLevel,
        monsterRarity: (tile.content.monsterRarity ?? 'unique') as MonsterRarity,
        bossSpellIds: tile.content.dungeonBossSpellIds,
        victoryScript: 'redTowerDungeonSuccess',
      }),
      questTileLevel: null,
    }
  },
  npcRescue: (st, tile) => {
    if (tile.explored) return { enemy: null, questTileLevel: null }

    const baseLevel = Math.max(1, tile.level)
    const enemyLevel = Math.max(baseLevel + 3, tile.content.monsterLevel ?? baseLevel + 3)
    st.pendingNpcRecruit = tile.content.rescueNpc ?? null
    tile.explored = true

    return {
      enemy: tile.content.specialEncounter
        ? enemyFromSpecialEncounter(st, tile, tile.content.specialEncounter)
        : {
            level: enemyLevel,
            baseLevel,
            type: tile.content.monsterType ?? stableMonsterForTile(tile).id,
            rarity: (tile.content.monsterRarity ?? 'uncommon') as MonsterRarity,
            tilesPlaced: encounterTiles(st),
            enraged: false,
            variant: 'predator',
            rescueNpc: tile.content.rescueNpc,
          },
      questTileLevel: null,
    }
  },
}

export function contentFromBounty(bounty: BountyTileEntry): TileContent {
  return {
    type: 'monster',
    monsterLevel: bounty.targetLevel,
    monsterType: bounty.monsterType,
    monsterRarity: bounty.targetRarity,
    bountyQuestId: bounty.questId,
    bountyTargetName: bounty.targetName,
    bountyTargetNameEn: bounty.targetNameEn,
    bountyIsNpc: bounty.isNpc,
  }
}

function bountyFromTileContent(tile: PlacedTile): BountyTileEntry | null {
  if (tile.content.type !== 'monster' || !tile.content.bountyQuestId) return null
  return {
    questId: tile.content.bountyQuestId,
    targetName: tile.content.bountyTargetName ?? tile.content.monsterType ?? 'Bounty',
    targetNameEn: tile.content.bountyTargetNameEn ?? tile.content.bountyTargetName ?? tile.content.monsterType ?? 'Bounty',
    monsterType: tile.content.monsterType ?? 'bandit',
    targetLevel: tile.content.monsterLevel ?? tile.level,
    targetRarity: (tile.content.monsterRarity ?? 'normal') as MonsterRarity,
    isNpc: !!tile.content.bountyIsNpc,
  }
}

export function processTileEntry(st: TileEntryState, tile: PlacedTile): TileEntryResult {
  // A cleared rescue is a road, including on older saves stuck on this cell.
  if (tile.content.type === 'npcRescue' && tile.explored && !st.pendingNpcRecruit) {
    tile.content = { type: 'empty' }
  }
  const tileKey = `${tile.x},${tile.y}`
  const bounty = st.dungeonRun ? null : st.bountyTiles[tileKey] ?? bountyFromTileContent(tile)
  let questTileLevel: number | null = null

  if (!bounty) {
    const specialResult = SPECIAL_SPACE_HANDLERS[tile.content.type]?.(st, tile)
    if (specialResult) return specialResult
  }

  if (!bounty && tile.content.specialEncounter) {
    if (tile.explored) return { enemy: null, questTileLevel: null }
    tile.explored = true
    return {
      enemy: enemyFromSpecialEncounter(st, tile, tile.content.specialEncounter),
      questTileLevel: null,
    }
  }

  const baseLevel        = Math.max(1, tile.level)
  const isMonster        = tile.content.type === 'monster'
  const isTreasure       = tile.content.type === 'treasure'
  const generatesBattle  = bounty || isMonster || tile.content.type === 'empty' || tile.content.type === 'treasure'
  if (!generatesBattle) return { enemy: null, questTileLevel }

  const count = encounterTiles(st)
  const isFirstEncounter = isMonster && !tile.explored
  const fallbackMonster  = stableMonsterForTile(tile)

  const enemyLevel = isFirstEncounter
    ? (bounty ? bounty.targetLevel : baseLevel + withWorldRandom(st, random => enragedLevelBonus(count, random)))
    : (bounty ? bounty.targetLevel : baseLevel)

  const tileEnemy: TileEnemyQueue = {
    level:       enemyLevel,
    baseLevel:   baseLevel,
    type:        isTreasure ? 'demon' : bounty ? bounty.monsterType : (tile.content.monsterType ?? fallbackMonster.id),
    rarity:      isTreasure ? 'normal' : bounty ? bounty.targetRarity as MonsterRarity : (tile.content.monsterRarity ?? 'normal') as MonsterRarity,
    tilesPlaced: count,
    enraged:     isFirstEncounter && !bounty,
    questId:     bounty?.questId,
    targetName:  bounty?.targetName,
    targetNameEn: bounty?.targetNameEn,
    isNpc:       bounty?.isNpc,
    variant:     isTreasure ? 'golden' : undefined,
  }
  if (isTreasure) tileEnemy.enraged = false

  if (bounty) {
    delete st.bountyTiles[tileKey]
  }

  if (isFirstEncounter) {
    tileEnemy.encounterReward = withWorldRandom(st, random => rollEncounterReward('monster', enemyLevel, count, random))
  }

  if (!tile.explored) {
    tile.explored = true
    // A retreat reopens the encounter, but a second visit is not a discovery.
    if (!tile.retryEncounter) {
      st.pendingXp += withWorldRandom(st, random => Math.round((4 + tile.level * 2) * (0.8 + random() * 0.4)))
    }
    delete tile.retryEncounter
  }

  return { enemy: tileEnemy, questTileLevel }
}


export function reopenEncounter(tile: PlacedTile, firstMonster: boolean, bounty: boolean) {
  const { type, specialEncounter } = tile.content
  if (type === 'npcRescue' || type === 'treasure' || specialEncounter || firstMonster || bounty) {
    if (tile.explored || type === 'monster' || type === 'treasure') tile.retryEncounter = true
    tile.explored = false
  }
}
