import { pickMonsterForBiome } from '../../data/monsters.ts'
import { ALL_SPELLS } from '../../data/spells.ts'
import type { BountyTileEntry } from '../../formulas/quests.ts'
import type { MarketOffer } from '../../types/item.ts'
import type { Biome, Direction, PlacedTile, RedTowerVictoryRewards, TileContent, TileMarketOffer } from '../../types/map.ts'
import { shuffle } from '../world/deck.ts'
import type { MapScene } from '../world/encounters.ts'
import { findNextStep, gridKey, samePoint, type Point } from '../world/grid.ts'

export interface MapSnapshot {
  grid: Record<string, PlacedTile>
  playerPos: Point
  destination: Point | null
  sightedCells: Record<string, TileContent>
  blueTowerBossPending: Record<string, boolean>
  blueTowerAutoTarget: Point | null
  blueTowerEntryFrom: Point | null
  interiorEntryFrom: Point | null
  scene: MapScene
  stuckPending: boolean
  marketOffers: Record<string, MarketOffer>
  tileMarketOffers: Record<string, TileMarketOffer>
  bountyTiles: Record<string, BountyTileEntry>
}

export interface DungeonRun {
  active: boolean
  origin: Point
  originKey: string
  bossKey: string
  bossLevel: number
  bossMonsterType: string
  bossSpellIds: string[]
  snapshot: MapSnapshot
}

// Map snapshots are save data and may contain nested Immer drafts.
function cloneSnapshot(snapshot: MapSnapshot): MapSnapshot {
  return JSON.parse(JSON.stringify(snapshot)) as MapSnapshot
}

function bossContent({ bossLevel, bossMonsterType, bossSpellIds, originKey }: DungeonRun): TileContent {
  return {
    type: 'dungeonEvent',
    monsterLevel: bossLevel,
    monsterType: bossMonsterType,
    monsterRarity: 'unique',
    dungeonBossSpellIds: bossSpellIds,
    dungeonOriginKey: originKey,
    specialEncounter: {
      variant: 'boss',
      monsterLevel: bossLevel,
      monsterType: bossMonsterType,
      monsterRarity: 'unique',
      bossSpellIds,
      victoryScript: 'redTowerDungeonSuccess',
    },
  }
}

// Older saves sometimes applied an overworld bounty to the dungeon at
// the same coordinates. Repair only the instance, never its snapshot.
export function restoreDungeonCells(run: DungeonRun, grid: MapSnapshot['grid'], fog: MapSnapshot['sightedCells']) {
  for (const [key, tile] of Object.entries(grid)) {
    if (tile.content?.bountyQuestId && key !== run.bossKey) {
      grid[key] = { ...tile, content: { type: 'empty' } }
    }
  }
  if (!run.bossKey || !run.bossMonsterType || !run.bossLevel || !run.bossSpellIds) return
  const tile = grid[run.bossKey]
  if (tile?.content?.bountyQuestId) {
    grid[run.bossKey] = { ...tile, explored: false, content: bossContent(run) }
  } else if (!tile && (!fog[run.bossKey] || fog[run.bossKey].bountyQuestId)) {
    fog[run.bossKey] = bossContent(run)
  }
}

function pickDungeonBossSpells(tileLevel: number, random: () => number): string[] {
  const rarityCap = tileLevel >= 35 ? 4 : tileLevel >= 24 ? 3 : tileLevel >= 12 ? 2 : tileLevel >= 6 ? 1 : 0
  const rank: Record<string, number> = { common: 0, uncommon: 1, rare: 2, epic: 3, unique: 4 }
  const pool = ALL_SPELLS.filter(spell => spell.effect.type === 'damage' && rank[spell.rarity] <= rarityCap)
  const shuffled = shuffle(pool.length > 0 ? pool : ALL_SPELLS.filter(spell => spell.effect.type === 'damage'), random)
  return shuffled.slice(0, 3).map(spell => spell.id)
}

function makeDungeonTile(biome: Biome, id: string, x: number, y: number, level: number, content: TileContent, connections: Direction[] = []): PlacedTile {
  return {
    id,
    x,
    y,
    connections,
    biome,
    level,
    content,
    explored: content.type === 'dungeonObstacle',
  }
}

export function makeDungeonRun(
  snapshot: MapSnapshot,
  origin: Point,
  tileLevel: number,
  heroLevel: number,
  random: () => number,
): { run: DungeonRun; grid: Record<string, PlacedTile>; sightedCells: Record<string, TileContent> } {
  const size = 10
  const entrance = { x: 1, y: 1 }
  const farCells = [
    { x: size - 2, y: size - 2 },
    { x: size - 2, y: 1 },
    { x: 1, y: size - 2 },
  ]
  const boss = farCells[Math.floor(random() * farCells.length)]
  const bossKey = gridKey(boss.x, boss.y)
  const bossLevel = Math.max(1, heroLevel + 1 + Math.floor(random() * 3))
  const { biome } = snapshot.grid[gridKey(origin.x, origin.y)]
  const bossMonsterType = pickMonsterForBiome(biome, random).id
  const bossSpellIds = pickDungeonBossSpells(tileLevel, random)

  const grid: Record<string, PlacedTile> = {
    [gridKey(entrance.x, entrance.y)]: makeDungeonTile(biome, 'dungeon_entrance', entrance.x, entrance.y, Math.max(1, tileLevel), { type: 'empty' }, ['N', 'S', 'E', 'W']),
  }

  for (let x = -1; x <= size; x++) {
    for (const y of [-1, size]) {
      const key = gridKey(x, y)
      grid[key] = makeDungeonTile(biome, `dungeon_wall_${key}`, x, y, tileLevel, { type: 'dungeonObstacle' })
    }
  }
  for (let y = 0; y < size; y++) {
    for (const x of [-1, size]) {
      const key = gridKey(x, y)
      grid[key] = makeDungeonTile(biome, `dungeon_wall_${key}`, x, y, tileLevel, { type: 'dungeonObstacle' })
    }
  }

  const reserved = new Set<string>([gridKey(entrance.x, entrance.y), bossKey])
  for (const point of [entrance, boss]) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = point.x + dx
        const y = point.y + dy
        if (x >= 0 && y >= 0 && x < size && y < size) reserved.add(gridKey(x, y))
      }
    }
  }
  const pathXStep = boss.x >= entrance.x ? 1 : -1
  for (let x = entrance.x; x !== boss.x + pathXStep; x += pathXStep) reserved.add(gridKey(x, entrance.y))
  const pathYStep = boss.y >= entrance.y ? 1 : -1
  for (let y = entrance.y; y !== boss.y + pathYStep; y += pathYStep) reserved.add(gridKey(boss.x, y))

  const obstacleKeys = new Set<string>()
  const candidates: string[] = []
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const key = gridKey(x, y)
      if (!reserved.has(key)) candidates.push(key)
    }
  }
  for (const key of shuffle(candidates, random).slice(0, Math.round(size * size * 0.1))) {
    obstacleKeys.add(key)
  }
  for (const key of obstacleKeys) {
    const [x, y] = key.split(',').map(Number)
    grid[key] = makeDungeonTile(biome, `dungeon_obstacle_${key}`, x, y, tileLevel, { type: 'dungeonObstacle' })
  }

  const run: DungeonRun = {
    active: true,
    origin: { x: origin.x, y: origin.y },
    originKey: gridKey(origin.x, origin.y),
    bossKey, bossLevel, bossMonsterType, bossSpellIds,
    snapshot: cloneSnapshot(snapshot),
  }
  return { run, grid, sightedCells: { [bossKey]: bossContent(run) } }
}

export function hasBossRoute(grid: Record<string, PlacedTile>, playerPos: Point, bossKey: string): boolean {
  const boss = grid[bossKey]
  if (!boss || boss.content.type === 'dungeonObstacle') return false
  return samePoint(playerPos, boss) || findNextStep(grid, playerPos, boss) !== null
}

export function restoreDungeon(
  run: DungeonRun,
  success: boolean,
  rewards?: RedTowerVictoryRewards,
): MapSnapshot & {
  scene: 'redTowerVictory' | 'redTower'
  dungeonRun: null
  redTowerVictoryRewards: RedTowerVictoryRewards | null
} {
  const snapshot = cloneSnapshot(run.snapshot)
  const tower = snapshot.grid[run.originKey]
  if (tower?.content.type === 'redTower') tower.explored = true

  const playerPos = { x: run.origin.x, y: run.origin.y }
  const { grid, destination } = snapshot
  // findNextStep also rejects a destination already reached at the tower.
  return {
    ...snapshot,
    playerPos,
    destination: destination && findNextStep(grid, playerPos, destination) ? destination : null,
    scene: success ? 'redTowerVictory' : 'redTower',
    stuckPending: false,
    dungeonRun: null,
    redTowerVictoryRewards: success && rewards ? { ...rewards } : null,
  }
}
