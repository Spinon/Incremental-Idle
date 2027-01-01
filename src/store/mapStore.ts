import { tileMarketPrice } from '../modules/loot/market'
import { buySkin, equipSkin, equipTitle } from '../modules/progression/achievements'
import { createCycle, endJourney, recordProgress, restoreCycle, type Cycle, type ProgressEvent } from '../modules/progression/cycle'
import { create } from 'zustand'
import { persist, immer } from './sessionStore'
import { useBattleStore } from './battleStore'
import { usePartyStore } from './partyStore'
import { useQuestStore } from './questStore'
import { isPendingScene, planInteriorExit } from '../modules/scene/interiors'
import { hasBossRoute, makeDungeonRun, pickBossSpells, restoreDungeon, restoreDungeonCells, type DungeonRun, type MapSnapshot } from '../modules/scene/dungeon'
import {
  DUNGEON_BOUNDS, gridKey, type Point, samePoint,
  findNearestUnexplored, findNextStep, findTeleportCandidates, findValidPlacements, validPlacements, canPlaceTile,
} from '../modules/world/grid'
import { advanceDeck, addSpellTiles, createJourney, generateTile, startingMarketKey, withWorldRandom } from '../modules/world/deck'
import { autoTileLimit, restoreAutoGap, validAutoGap } from '../modules/world/exploration'
import { changeFloor, floorAbove, initialTile, newFloor, type Floors } from '../modules/world/floors'
import { enqueueInterruption, type Interruption } from '../modules/world/interruptions'
import { runTier } from '../modules/world/tier'
import { encounterTiles } from '../modules/world/tileScaling'
import { revealWhiteTowers, WHITE_TOWER_TILES } from '../modules/world/whiteTower'
import { getVisionRadius, revealFog } from '../modules/world/fog'
import {
  processTileEntry, contentFromBounty, reopenEncounter, type MapScene, type TileEntryResult, type TileEnemyQueue,
} from '../modules/world/encounters'
import { liveFight } from '../modules/fight/combat'
import { generateQuest } from '../formulas/quests'
import { rollEncounterReward } from '../modules/loot/encounters'
import { createTreasureChest } from '../formulas/chests'
import { pickItemRarity } from '../formulas/items'
import type { BountyTileEntry } from '../formulas/quests'
import type { MonsterRarity } from '../types/monster'
import type { Biome, MapTile, PlacedTile, RedTowerVictoryRewards, TileContent, TileMarketOffer } from '../types/map'
import type { MarketOffer, TreasureChest } from '../types/item'
import type { WeaponMaterialDrop } from '../types/weapon'
import type { PartyNpc } from '../types/party'
import { SAVE_KEYS, SAVE_SCHEMA_VERSION, gameStorage, mergeSave, migrateSave } from './gamePersistence'
import type { QuestObjectiveBounty } from '../types/quest'

export { DIR_OPPOSITE, DIR_DELTA, DIRS, gridKey } from '../modules/world/grid'
export { TILE_GEN_BASE_MS, tileGenerationIntervalMs, generateTile } from '../modules/world/deck'
export { PREDATOR_RESCUE_MIN_TILES, VISION_RADIUS_MAX, getVisionRadius, generateContent } from '../modules/world/fog'

function prepareInteriorLanding(
  st: Pick<MapStore, 'interiorEntryFrom' | 'blueTowerEntryFrom' | 'blueTowerAutoTarget'>,
  tile: PlacedTile,
  from: Point,
  target: Point | null = null,
): void {
  if (tile.content.type === 'market' || tile.content.type === 'tileMarket' || tile.content.type === 'redTower'
    || tile.content.type === 'whiteTower') {
    st.interiorEntryFrom = { ...from }
    return
  }

  if (tile.content.type === 'blueTower') {
    st.interiorEntryFrom = { ...from }
    st.blueTowerEntryFrom = { ...from }
    st.blueTowerAutoTarget = target && !samePoint(target, tile) ? { ...target } : null
  }
}

function bountyFromQuest(questId: string, objective: QuestObjectiveBounty): BountyTileEntry {
  return {
    questId,
    targetName: objective.targetName,
    targetNameEn: objective.targetNameEn,
    monsterType: objective.monsterType,
    targetLevel: objective.targetLevel,
    targetRarity: objective.targetRarity as MonsterRarity,
    isNpc: objective.isNpc,
  }
}

function applyBountyToTile(tile: PlacedTile | undefined, bounty: BountyTileEntry): void {
  if (!tile || tile.explored) return
  if (tile.content.bountyQuestId === bounty.questId && tile.level >= bounty.targetLevel) return
  tile.content = contentFromBounty(bounty)
  tile.level = Math.max(tile.level, bounty.targetLevel)
}

function reconcileActiveBounties(st: Pick<MapStore, 'bountyTiles' | 'grid' | 'dungeonRun' | 'biome'>): void {
  if (st.dungeonRun) return
  const activeBountyKeys = new Set<string>()
  const quests = useQuestStore.getState().quests
  for (const quest of quests) {
    if (quest.status !== 'active' || quest.objective.type !== 'bounty'
      || (quest.biome ?? 'forest') !== st.biome) continue
    const objective = quest.objective as QuestObjectiveBounty
    const key = gridKey(objective.targetX, objective.targetY)
    const bounty = st.bountyTiles[key] ?? bountyFromQuest(quest.id, objective)
    st.bountyTiles[key] = bounty
    applyBountyToTile(st.grid[key], bounty)
    activeBountyKeys.add(key)
  }

  for (const key of Object.keys(st.bountyTiles)) {
    if (!activeBountyKeys.has(key)) delete st.bountyTiles[key]
  }
}

/** How far the guardian is above the hero, or above the tower if that is higher. */
const GUARDIAN_LEVELS = 3

function startTileBattle(enemy: TileEnemyQueue | null): void {
  if (!enemy) return
  useBattleStore.getState().startBattle({
    level:          enemy.level,
    monsterType:    enemy.type,
    monsterRarity:  enemy.rarity,
    tilesPlaced:    enemy.tilesPlaced,
    enraged:        enemy.enraged,
    baseLevel:      enemy.baseLevel,
    questId:        enemy.questId,
    questName:      enemy.targetName,
    questNameEn:    enemy.targetNameEn,
    questNpc:       enemy.isNpc,
    monsterVariant: enemy.variant,
    bossSpellIds:   enemy.bossSpellIds,
    specialVictoryScript: enemy.specialVictoryScript,
    encounterReward: enemy.encounterReward,
  })
}

type Movement = 'step' | 'teleport' | 'interior' | 'dungeon-enter' | 'dungeon-return' | 'floor' | 'new-journey'

// Publish only committed position changes. Restoring a map is not a second arrival.
function publishMovement(kind: Movement) {
  const { playerPos, dungeonRun } = useMapStore.getState()
  if (kind === 'dungeon-enter' || kind === 'dungeon-return' || kind === 'floor' || kind === 'new-journey') {
    if (kind === 'new-journey') useQuestStore.getState().failAllQuests()
    usePartyStore.getState().resetExplorerPositions(playerPos)
    return
  }
  if (!dungeonRun) useQuestStore.getState().applyEvent({ type: 'arrival', ...playerPos })
}

function createQuestFromTile(tileLevel: number): void {
  const { biome, grid, playerPos, worldRng, sightedCells, bountyTiles } = useMapStore.getState()
  const reserved = new Set(Object.keys(bountyTiles))
  for (const [key, cell] of Object.entries(sightedCells)) {
    if (!grid[key] && cell.type !== 'empty' && cell.type !== 'monster') reserved.add(key)
  }
  const cursor = { worldRng }
  const quest = withWorldRandom(cursor, random => generateQuest(tileLevel, grid, playerPos, random, reserved))
  useMapStore.setState(cursor)
  if (!quest) return
  if (quest.objective.type === 'bounty') {
    useMapStore.getState().registerBountyTile(quest.id, quest.objective)
  }
  useQuestStore.getState().addQuest({ ...quest, biome })
}

function normalizeTileToLevel(tile: MapTile | PlacedTile | undefined, heroLevel: number): boolean {
  if (!tile) return false
  const nextLevel = Math.max(1, Math.round(heroLevel))
  tile.level = nextLevel
  if (tile.content.type === 'monster') tile.content.monsterLevel = nextLevel
  return true
}

export function generateTileMarketOffer(level: number, count = 4, random = Math.random, biome: Biome = 'forest'): TileMarketOffer {
  const tiles = Array.from({ length: count }, () => {
    const tile = generateTile(level, random, biome)
    return { ...tile, price: tileMarketPrice(tile) }
  })
  return { tiles }
}

interface MapStore {
  cycle: Cycle
  recordProgress(event: ProgressEvent, amount?: number): void
  buySkin(id: string): boolean
  equipSkin(id: string | null): boolean
  equipTitle(id: string | null): boolean
  worldRng: number[]
  /** Biome of the current map: new deck, market and spell tiles are drawn for it. */
  biome: Biome
  /** The other floors of this journey, kept as they were left. */
  floors: Floors
  /** Opens every White Tower until the journey ends. */
  guardianDefeated: boolean
  interruptions: Interruption[]
  interrupt(event: Interruption): void
  pauseInterruption(event: Interruption): void
  acknowledgeInterruption(event: Interruption): void
  fogSeed: number
  grid: Record<string, PlacedTile>
  deck: MapTile[]
  playerPos: { x: number; y: number }
  destination: (Point & { automatic?: boolean }) | null
  deckAccum: number
  pendingXp: number
  pendingGold: number
  pendingWeaponMaterials: WeaponMaterialDrop[]
  pendingChests: TreasureChest[]
  /** Legacy only. New encounters carry their own gold and bonus XP. */
  pendingMonsterXp: { xp: number; monsterLevel: number }[]
  pendingNpcRecruit: PartyNpc | null
  sightedCells: Record<string, TileContent>
  blueTowerBossPending: Record<string, boolean>
  blueTowerAutoTarget: (Point & { automatic?: boolean }) | null
  blueTowerEntryFrom: { x: number; y: number } | null
  interiorEntryFrom: { x: number; y: number } | null
  /**
   * 'manual'   — player controls everything (no automation)
   * 'move'     — auto-pathfinding to unexplored tiles (original Auto behaviour)
   * 'full'     — auto-pathfinding + auto-tile-placement + auto-restart when stuck
   */
  autoExplore: 'manual' | 'move' | 'full'
  scene: MapScene
  dungeonRun: DungeonRun | null
  redTowerVictoryRewards: RedTowerVictoryRewards | null
  tilesPlaced: number
  defeatPending: boolean
  /**
   * Set when auto-explore detects the map is fully enclosed and triggers a
   * forced home transition so the journey can be restarted automatically.
   * Persisted until resetMap / leaveScene so a reload can resume the countdown.
   */
  stuckPending: boolean
  /** Flat bonus added to the position-based level formula when a new journey starts. */
  levelOffset: number
  /**
   * How many more deck tiles should spawn at heroLevel-5 before the normal
   * hero-relative distribution kicks in.  Reset to 5 at every journey start
   * so the player can't immediately face a too-strong enemy after a defeat.
   */
  easyTilesRemaining: number
  autoLevelGap: number | null
  /**
   * Market offers keyed by "x,y" of the market tile.
   * Persisted so the same shop is shown on every visit — prevents
   * refresh-to-reroll exploits.  Cleared on new journey (resetMap).
   */
  marketOffers: Record<string, MarketOffer>
  /** Tile market offers keyed by "x,y" of the tile market. */
  tileMarketOffers: Record<string, TileMarketOffer>
  /** Tiles reserved for bounty quests: key = "x,y", value = bounty data */
  bountyTiles: Record<string, BountyTileEntry>

  placeTile(tileId: string, x: number, y: number): boolean
  normalizePlacedTileLevel(x: number, y: number, heroLevel: number): boolean
  normalizeDeckTileLevel(tileId: string, heroLevel: number): boolean
  saveMarketOffer(key: string, offer: MarketOffer): void
  saveTileMarketOffer(key: string, offer: TileMarketOffer): void
  addDeckTile(tile: MapTile): void
  clearSightedCells(): number
  setDestination(x: number, y: number): void
  setAutoExplore(v: 'manual' | 'move' | 'full'): void
  setAutoLevelGap(gap: number | null): void
  /**
   * Grants the chest of a treasure tile after its golden demon is defeated.
   * Converts the tile content to empty so it can't be farmed. Returns true
   * if a chest was queued.
   */
  claimTreasureAt(x: number, y: number, random: () => number, chestId: string): boolean
  drainXp(): number
  drainLegacyEncounter(): { gold: number; rewards: { xp: number; monsterLevel: number }[] }
  drainWeaponMaterials(): WeaponMaterialDrop[]
  drainChests(): TreasureChest[]
  drainNpcRecruit(): PartyNpc | null
  goHome(): void
  leaveScene(): void
  exitMarket(): void
  autoExitInterior(heroLevel: number): void
  returnFromRedTower(): void
  exitWhiteTower(): void
  challengeGuardian(heroLevel: number): boolean
  /** Take the open White Tower to the other floor, leaving this one as it is. */
  travelFloor(heroLevel: number): boolean
  enterRedTowerDungeon(heroLevel: number): boolean
  beginRedTowerDungeonFailure(maxDeck: number): boolean
  completeRedTowerDungeon(success: boolean, rewards?: RedTowerVictoryRewards): void
  exitBlueTower(): void
  holdBlueTower(): void
  /** Resolve the current map tile after startup, a spell or a completed encounter. */
  processMarketExitTile(): void
  handleDefeat(): void
  releaseBounty(x: number, y: number, completed: string[]): void
  registerBountyTile(questId: string, objective: import('../types/quest').QuestObjectiveBounty): void
  activatePendingBlueTower(): boolean
  teleportBySpell(radius: number, target: 'explored' | 'blueTower'): boolean
  teleportToBlueTower(x: number, y: number): boolean
  /**
   * Try to place a random valid deck tile on the grid.
   * Apply the same hero-relative limit as automatic movement.
   * Returns true if a tile was placed.
   */
  tryAutoPlace(heroLevel: number): boolean
  /** Returns true if ANY deck tile can be legally placed (no level filter). */
  canAutoPlace(): boolean
  /** Send the player home and mark the map as stuck (triggers auto-restart UI). */
  handleStuck(): void
  /**
   * Spell effect — add `count` tiles at exactly `heroLevel` to the deck,
   * ignoring the normal deck-size cap (bonus tiles from magic).
   */
  generateSpellTiles(count: number, heroLevel: number): void
  /**
   * Spell effect — discard the `count` highest-level tiles from the deck
   * (the ones most likely to be above the hero's auto-explore range) then
   * generate that many fresh tiles at `heroLevel`.
   */
  refreshSpellDeck(count: number, heroLevel: number): void
  moveOneStep(heroLevel?: number): void
  /** Every new journey starts in the forest unless a biome is given. */
  resetMap(startLevel?: number, biome?: Biome): void
  tickMap(deltaMs: number, moveSpeed: number, maxDeck: number, vision: number, heroLevel: number): void
}

function leaveInterior(kind: 'market' | 'tower' | 'redTower' | 'whiteTower', automatic = false, maxLevel?: number) {
  const map = useMapStore.getState()
  if (map.scene !== kind && !(kind === 'market' && map.scene === 'tileMarket')
    && !(kind === 'redTower' && map.scene === 'redTowerVictory')) return
  const plan = planInteriorExit(map, automatic, maxLevel)
  if (!plan) return

  const { next, destination, teleport } = plan
  let result: TileEntryResult = { enemy: null, questTileLevel: null }
  useMapStore.setState(st => {
    reconcileActiveBounties(st)
    st.playerPos = next
    st.destination = destination
    st.scene = 'map'
    st.redTowerVictoryRewards = null
    st.blueTowerAutoTarget = null
    st.blueTowerEntryFrom = null
    st.interiorEntryFrom = null
    const tile = st.grid[gridKey(next.x, next.y)]
    if (!teleport) prepareInteriorLanding(st, tile, map.playerPos, destination)
    result = enterTile(st, tile)
  })
  if (result.enemy) startTileBattle(result.enemy)
  else useBattleStore.getState().reset()
  publishMovement('interior')
  if (result.questTileLevel !== null) createQuestFromTile(result.questTileLevel)
}

function enterTile(st: MapStore, tile: PlacedTile) {
  const firstVisit = !tile.explored && !tile.retryEncounter
  const result = processTileEntry(st, tile)
  // Towers transition to explored later, when their own event resolves.
  if (firstVisit && tile.explored) {
    recordProgress(st.cycle, 'tilesExplored')
    if (st.dungeonRun) recordProgress(st.cycle, 'dungeonTilesExplored')
  }
  return result
}

function placeDeckTile(st: MapStore, tileId: string, x: number, y: number): boolean {
  const idx = st.deck.findIndex(t => t.id === tileId)
  if (idx === -1) return false
  const tile = st.deck[idx]
  if (!canPlaceTile(st.grid, tile, x, y, st.dungeonRun ? DUNGEON_BOUNDS : undefined)) return false
  reconcileActiveBounties(st)
  const key = gridKey(x, y)
  const bounty = !st.dungeonRun && st.bountyTiles[key]
  const level = bounty ? Math.max(tile.level, bounty.targetLevel) : tile.level
  // Placement activates a revealed space, never a fresh roll.
  const content = bounty ? contentFromBounty(bounty) : st.sightedCells[key] ?? { type: 'empty' }
  st.grid[key] = { ...tile, level, x, y, explored: false, content }
  delete st.sightedCells[key]
  st.deck.splice(idx, 1)
  st.tilesPlaced++
  if (st.tilesPlaced % WHITE_TOWER_TILES === 0) revealWhiteTowers(st)
  recordProgress(st.cycle, 'tilesPlaced')
  if (st.dungeonRun) recordProgress(st.cycle, 'dungeonTilesPlaced')
  return true
}

// An immutable snapshot can be reused between ticks. Never persist this cache.
const explored = new WeakMap<MapStore['grid'], number>()
const revealed = new WeakMap<MapStore['sightedCells'], { grid: MapStore['grid']; pos: Point; radius: number }>()

function commitCycle(set: (update: Pick<MapStore, 'cycle'>) => void, cycle: Cycle | null): boolean {
  if (!cycle) return false
  set({ cycle })
  return true
}

export const useMapStore = create<MapStore>()(
  persist(
    immer((set, get) => ({
      cycle: createCycle(),
      recordProgress: (event, amount) => set(st => { recordProgress(st.cycle, event, amount) }),
      buySkin: id => commitCycle(set, buySkin(get().cycle, id)),
      equipSkin: id => commitCycle(set, equipSkin(get().cycle, id)),
      equipTitle: id => commitCycle(set, equipTitle(get().cycle, id)),
      grid: { [gridKey(0, 0)]: initialTile() },
      ...createJourney(Math.floor(Math.random() * 0x100000000)),
      floors: {},
      guardianDefeated: false,
      interruptions: [],
      interrupt: event => set(st => enqueueInterruption(st.interruptions, event)),
      pauseInterruption: event => {
        if (get().interruptions[0] === event && !event.paused) set(st => { st.interruptions[0].paused = true })
      },
      acknowledgeInterruption: event => {
        if (get().interruptions[0] === event) set(st => { st.interruptions.shift() })
      },
      playerPos: { x: 0, y: 0 },
      destination: null,
      deckAccum: 0,
      pendingXp: 0,
      pendingGold: 0,
      pendingWeaponMaterials: [],
      pendingChests: [],
      pendingMonsterXp: [],
      pendingNpcRecruit: null,
      blueTowerBossPending: {},
      blueTowerAutoTarget: null,
      blueTowerEntryFrom: null,
      interiorEntryFrom: null,
      autoExplore: 'move' as 'manual' | 'move' | 'full',
      scene: 'map' as MapScene,
      dungeonRun: null,
      redTowerVictoryRewards: null,
      tilesPlaced: 0,
      defeatPending: false,
      stuckPending: false,
      levelOffset: 0,
      easyTilesRemaining: 5,
      autoLevelGap: 0,
      marketOffers: {},
      tileMarketOffers: {},
      bountyTiles: {},

      setAutoExplore:  (v) => set((st) => { st.autoExplore = v }),
      setAutoLevelGap: gap => set(st => {
        if (!validAutoGap(gap) || st.autoLevelGap === gap) return
        st.autoLevelGap = gap
        if (st.destination?.automatic) st.destination = null
        if (st.blueTowerAutoTarget?.automatic) st.blueTowerAutoTarget = null
      }),
      saveMarketOffer: (key, offer) => set((st) => { st.marketOffers[key] = offer }),
      saveTileMarketOffer: (key, offer) => set((st) => { st.tileMarketOffers[key] = offer }),
      addDeckTile: (tile) => set((st) => {
        st.deck.push({
          id: tile.id,
          connections: [...tile.connections],
          biome: tile.biome,
          level: tile.level,
          content: { type: 'empty' },
        })
      }),
      clearSightedCells: () => {
        let removed = 0
        set((st) => {
          if (st.dungeonRun) return
          const market = st.biome === 'forest' ? startingMarketKey(st.fogSeed) : null
          for (const [key, cell] of Object.entries(st.sightedCells)) {
            if (cell.type === 'whiteTower' || (key === market && cell.type === 'market')) continue
            delete st.sightedCells[key]
            removed++
          }
        })
        return removed
      },
      normalizePlacedTileLevel: (x, y, heroLevel): boolean => {
        let changed = false
        set((st) => {
          changed = normalizeTileToLevel(st.grid[gridKey(x, y)], heroLevel)
        })
        return changed
      },
      normalizeDeckTileLevel: (tileId, heroLevel): boolean => {
        let changed = false
        set((st) => {
          changed = normalizeTileToLevel(st.deck.find(t => t.id === tileId), heroLevel)
        })
        return changed
      },

      goHome: () => set(st => {
        if (isPendingScene(st.scene)) return
        st.scene = 'home'
        st.destination = null
      }),
      leaveScene: () => set((st) => {
        if (st.scene !== 'home') return
        st.scene = 'map'
        st.stuckPending = false
        st.blueTowerAutoTarget = null
        st.blueTowerEntryFrom = null
        st.interiorEntryFrom = null
        st.redTowerVictoryRewards = null
      }),
      returnFromRedTower: () => leaveInterior('redTower'),
      exitWhiteTower: () => leaveInterior('whiteTower'),
      challengeGuardian: heroLevel => {
        const { scene, guardianDefeated, biome } = get()
        if (scene !== 'whiteTower' || guardianDefeated || !floorAbove(biome)) return false
        let enemy: TileEnemyQueue | null = null
        set(st => {
          const { x, y } = st.playerPos
          const baseLevel = Math.max(heroLevel, st.grid[gridKey(x, y)]?.level ?? 1)
          const level = baseLevel + GUARDIAN_LEVELS
          const count = encounterTiles(st)
          enemy = withWorldRandom(st, random => ({
            level, baseLevel, type: 'white_guardian', rarity: 'rare', variant: 'boss', enraged: false,
            tilesPlaced: count, bossSpellIds: pickBossSpells(runTier(st.biome), random),
            encounterReward: rollEncounterReward('blueTower', level, count, random),
          }))
          // Settled with the Blue Tower bosses: escaping or dying clears it.
          st.blueTowerBossPending[gridKey(x, y)] = true
          st.destination = null
          st.scene = 'map'
        })
        startTileBattle(enemy)
        return true
      },
      travelFloor: heroLevel => {
        let moved = false
        set(st => {
          if (st.scene !== 'whiteTower' || st.dungeonRun) return
          moved = changeFloor(st, heroLevel)
          if (!moved) return
          st.destination = null
          st.blueTowerAutoTarget = null
          st.blueTowerEntryFrom = null
          st.interiorEntryFrom = null
        })
        if (moved) publishMovement('floor')
        return moved
      },
      enterRedTowerDungeon: (heroLevel): boolean => {
        let entered = false
        let tileResult: TileEntryResult = { enemy: null, questTileLevel: null }
        set((st) => {
          const origin = { ...st.playerPos }
          const key = gridKey(origin.x, origin.y)
          const tower = st.grid[key]
          if (!tower || tower.content.type !== 'redTower' || tower.explored || st.dungeonRun) return

          const snapshot: MapSnapshot = {
            grid: st.grid,
            playerPos: { ...st.playerPos },
            destination: st.destination ? { ...st.destination } : null,
            sightedCells: st.sightedCells,
            blueTowerBossPending: st.blueTowerBossPending,
            blueTowerAutoTarget: st.blueTowerAutoTarget ? { ...st.blueTowerAutoTarget } : null,
            blueTowerEntryFrom: st.blueTowerEntryFrom ? { ...st.blueTowerEntryFrom } : null,
            interiorEntryFrom: st.interiorEntryFrom ? { ...st.interiorEntryFrom } : null,
            scene: 'map',
            stuckPending: st.stuckPending,
            marketOffers: st.marketOffers,
            tileMarketOffers: st.tileMarketOffers,
            bountyTiles: st.bountyTiles,
          }
          const dungeon = withWorldRandom(st, random => makeDungeonRun(snapshot, origin, tower.level, heroLevel, random))
          st.dungeonRun = dungeon.run
          st.grid = dungeon.grid
          st.sightedCells = dungeon.sightedCells
          st.playerPos = { x: 1, y: 1 }
          st.destination = null
          st.scene = 'map'
          st.blueTowerBossPending = {}
          st.blueTowerAutoTarget = null
          st.blueTowerEntryFrom = null
          st.interiorEntryFrom = null
          st.bountyTiles = {}
          st.marketOffers = {}
          st.tileMarketOffers = {}
          st.stuckPending = false
          const entranceTile = st.grid[gridKey(st.playerPos.x, st.playerPos.y)]
          if (entranceTile) tileResult = enterTile(st, entranceTile)
          entered = true
        })
        if (entered) {
          publishMovement('dungeon-enter')
          startTileBattle(tileResult.enemy)
          if (tileResult.questTileLevel !== null) createQuestFromTile(tileResult.questTileLevel)
        }
        return entered
      },
      beginRedTowerDungeonFailure: (maxDeck) => {
        const map = get()
        const run = map.dungeonRun
        if (!run || map.scene !== 'map' || map.deck.length < maxDeck || map.canAutoPlace()
          || hasBossRoute(map.grid, map.playerPos, run.bossKey)) return false
        const battle = useBattleStore.getState()
        if (battle.phase === 'over' && !battle.rewardsClaimed) return false
        set({ destination: null, scene: 'redTowerBlocked' })
        battle.reset()
        return true
      },
      completeRedTowerDungeon: (success, rewards) => {
        const { dungeonRun, scene } = get()
        if (!dungeonRun || scene !== (success ? 'map' : 'redTowerBlocked')) return
        const restored = restoreDungeon(dungeonRun, success, rewards)
        set(st => {
          const tower = dungeonRun.snapshot.grid[dungeonRun.originKey]
          if (tower?.content.type === 'redTower' && !tower.explored) recordProgress(st.cycle, 'tilesExplored')
          recordProgress(st.cycle, success ? 'redTowersCleared' : 'redTowersBlocked')
          // A saved dungeon snapshot must never rewind the live history.
          Object.assign(st, restored, { cycle: st.cycle })
          revealWhiteTowers(st)
        })
        publishMovement('dungeon-return')
      },

      tryAutoPlace: (heroLevel): boolean => {
        if (get().scene !== 'map') return false
        const { grid, deck, dungeonRun, autoLevelGap, bountyTiles } = get()
        const maxTileLevel = autoTileLimit(heroLevel, autoLevelGap)
        const bounds = dungeonRun ? DUNGEON_BOUNDS : undefined
        // Only consider tiles within the hero's reachable level — tiles above
        // the cap would be invisible to findNearestUnexplored, making the hero
        // stand still with "no destination" after placing them.
        const eligible = maxTileLevel !== undefined
          ? deck.filter(t => t.level <= maxTileLevel)
          : deck
        let placements = findValidPlacements(grid, eligible, bounds)
        if (!dungeonRun && maxTileLevel !== undefined && Object.keys(bountyTiles).length) {
          placements = placements.filter(({ x, y }) => (bountyTiles[gridKey(x, y)]?.targetLevel ?? 0) <= maxTileLevel)
        }
        if (placements.length === 0) return false
        let placed = false
        set(st => {
          const choice = withWorldRandom(st, random => placements[Math.floor(random() * placements.length)])
          placed = placeDeckTile(st, choice.tileId, choice.x, choice.y)
        })
        return placed
      },

      canAutoPlace: (): boolean => {
        const { grid, deck, dungeonRun } = get()
        const bounds = dungeonRun ? DUNGEON_BOUNDS : undefined
        return !validPlacements(grid, deck, bounds).next().done
      },

      handleStuck: () => set((st) => {
        if (st.scene !== 'map' || st.dungeonRun) return
        st.scene        = 'home'
        st.destination  = null
        st.stuckPending = true
        st.interruptions = []
      }),

      generateSpellTiles: (count, heroLevel) => set(st => addSpellTiles(st, count, heroLevel)),
      refreshSpellDeck: (count, heroLevel) => set(st => addSpellTiles(st, count, heroLevel, true)),

      processMarketExitTile: () => {
        if (get().scene !== 'map') return
        let result: TileEntryResult = { enemy: null, questTileLevel: null }

        set((st) => {
          reconcileActiveBounties(st)
          const tile = st.grid[gridKey(st.playerPos.x, st.playerPos.y)]
          if (!tile) return
          const entryFrom = st.interiorEntryFrom ? { ...st.interiorEntryFrom } : null
          if (entryFrom) prepareInteriorLanding(st, tile, entryFrom, st.destination)
          result = enterTile(st, tile)
          if (st.scene === 'map') st.interiorEntryFrom = null
        })

        startTileBattle(result.enemy)
        if (result.questTileLevel !== null) createQuestFromTile(result.questTileLevel)
      },

      exitMarket: () => leaveInterior('market'),
      autoExitInterior: heroLevel => {
        const { scene, autoLevelGap } = get()
        const kind = scene === 'tileMarket' ? 'market' : scene
        if (kind === 'market' || kind === 'tower' || kind === 'redTower' || kind === 'whiteTower') {
          leaveInterior(kind, true, autoTileLimit(heroLevel, autoLevelGap))
        }
      },
      exitBlueTower: () => leaveInterior('tower'),
      holdBlueTower: () => set(st => {
        if (st.scene !== 'tower') return
        st.destination = null
        st.blueTowerAutoTarget = null
      }),

      handleDefeat: () => {
        if (get().defeatPending) return
        set((st) => {
          recordProgress(st.cycle, 'defeats')
          st.pendingGold = 0
          st.pendingMonsterXp = []
          st.scene         = 'home'
          st.destination   = null
          st.defeatPending = true
          st.interruptions = []
          st.pendingNpcRecruit = null
        })
        useQuestStore.getState().failAllQuests()
      },

      releaseBounty: (x, y, completed) => set(st => {
        const key = gridKey(x, y)
        if (completed.includes(st.bountyTiles[key]?.questId)) delete st.bountyTiles[key]
        const content = st.grid[key]?.content
        if (!content?.bountyQuestId || !completed.includes(content.bountyQuestId)) return
        delete content.bountyQuestId
        delete content.bountyTargetName
        delete content.bountyTargetNameEn
        delete content.bountyIsNpc
      }),

      registerBountyTile: (questId, objective) => set((st) => {
        if (st.dungeonRun) return
        const key = `${objective.targetX},${objective.targetY}`
        const bounty = bountyFromQuest(questId, objective)
        st.bountyTiles[key] = bounty
        applyBountyToTile(st.grid[key], bounty)
      }),

      activatePendingBlueTower: (): boolean => {
        let activated = false
        const origin = useBattleStore.getState().encounterOrigin ?? get().playerPos
        set((st) => {
          const key = gridKey(origin.x, origin.y)
          if (!st.blueTowerBossPending[key]) return
          delete st.blueTowerBossPending[key]
          const tile = st.grid[key]
          if (tile?.content.type === 'whiteTower') {
            st.guardianDefeated = true
            st.scene = 'whiteTower'
            activated = true
          } else if (tile?.content.type === 'blueTower') {
            if (!tile.explored) recordProgress(st.cycle, 'tilesExplored')
            tile.explored = true
            if (!samePoint(st.playerPos, origin)) return
            st.scene = 'tower'
            st.blueTowerAutoTarget = st.destination ?? st.blueTowerAutoTarget
            activated = true
          }
        })
        return activated
      },

      teleportBySpell: (radius, target): boolean => {
        const map = get()
        const battle = useBattleStore.getState()
        if (map.scene !== 'map' || battle.phase === 'over') return false
        const candidates = findTeleportCandidates(map.grid, map.playerPos, radius, target)
        if (!candidates.length) return false
        const origin = battle.encounterOrigin ?? map.playerPos
        const fighting = liveFight(battle)
        set(st => {
          const chosen = withWorldRandom(st, random => candidates[Math.floor(random() * candidates.length)])
          const tower = st.grid[gridKey(chosen.x, chosen.y)].content.type === 'blueTower'
          if (fighting) {
            recordProgress(st.cycle, 'escapes')
            const key = gridKey(origin.x, origin.y)
            const source = st.grid[key]
            if (source) reopenEncounter(source, battle.nextEnemyEnraged, !!battle.activeEnemyQuestId)
            explored.delete(map.grid)
            delete st.blueTowerBossPending[key]
            st.pendingNpcRecruit = null
            st.pendingGold = 0
            st.pendingMonsterXp = []
            st.pendingXp = 0
          }
          st.playerPos = chosen
          st.destination = null
          st.scene = tower ? 'tower' : 'map'
          st.blueTowerAutoTarget = null
          st.blueTowerEntryFrom = null
          st.interiorEntryFrom = null
        })
        if (fighting) battle.flee()
        publishMovement('teleport')
        return true
      },

      teleportToBlueTower: (x, y): boolean => {
        if (get().scene !== 'tower' || liveFight(useBattleStore.getState())) return false
        let moved = false
        set((st) => {
          const tile = st.grid[gridKey(x, y)]
          if (!tile || !tile.explored || tile.content.type !== 'blueTower') return
          if (st.playerPos.x === x && st.playerPos.y === y) return
          st.playerPos = { x, y }
          st.destination = null
          st.scene = 'tower'
          st.blueTowerAutoTarget = null
          st.blueTowerEntryFrom = null
          moved = true
        })
        if (moved) publishMovement('teleport')
        return moved
      },

      setDestination: (x, y) => set((st) => {
        if (isPendingScene(st.scene)) return
        if (st.playerPos.x === x && st.playerPos.y === y) return
        if (!st.grid[gridKey(x, y)]) return
        st.destination = { x, y }
        if (st.scene === 'tower') st.blueTowerAutoTarget = { x, y }
      }),

      placeTile: (tileId, x, y): boolean => {
        if (isPendingScene(get().scene)) return false
        let placed = false
        set((st) => {
          placed = placeDeckTile(st, tileId, x, y)
        })
        return placed
      },

      claimTreasureAt: (x, y, random, chestId) => {
        let claimed = false
        set((st) => {
          const tile = st.grid[gridKey(x, y)]
          if (!tile || tile.content.type !== 'treasure') return
          st.pendingChests.push(createTreasureChest(tile.level, pickItemRarity(tile.level, random), chestId))
          tile.content = { type: 'empty' }
          claimed = true
        })
        return claimed
      },

      drainXp: () => {
        const xp = get().pendingXp
        if (xp > 0) set((st) => { st.pendingXp = 0 })
        return xp
      },

      drainLegacyEncounter: () => {
        const { pendingGold: gold, pendingMonsterXp: rewards } = get()
        if (gold || rewards.length) set((st) => {
          st.pendingGold = 0
          st.pendingMonsterXp = []
        })
        return { gold, rewards }
      },

      drainWeaponMaterials: () => {
        const drops = get().pendingWeaponMaterials
        if (drops.length > 0) set((st) => { st.pendingWeaponMaterials = [] })
        return drops
      },

      drainChests: () => {
        const chests = get().pendingChests
        if (chests.length > 0) set((st) => { st.pendingChests = [] })
        return chests
      },

      drainNpcRecruit: () => {
        const npc = get().pendingNpcRecruit
        if (npc) set((st) => { st.pendingNpcRecruit = null })
        return npc
      },

      moveOneStep: (heroLevel?: number) => {
        if (get().scene !== 'map') return
        let tileResult: TileEntryResult = { enemy: null, questTileLevel: null }
        let didMove = false
        const base = get()

        set((st) => {
          reconcileActiveBounties(st)
          // Only active bounties can change the level cap during reconciliation.
          const grid = Object.keys(st.bountyTiles).length ? st.grid : base.grid
          const cap = heroLevel === undefined ? undefined : autoTileLimit(heroLevel, st.autoLevelGap)
          if (!st.destination && st.autoExplore !== 'manual') {
            // Repeated farming on a cleared grid has no path to search.
            // Placement changes tilesPlaced even on a mutable worker snapshot.
            if (explored.get(grid) !== st.tilesPlaced) {
              const target = findNearestUnexplored(grid, base.playerPos, cap)
              if (target) st.destination = { ...target, automatic: true }
              else if (Object.values(grid).every(t => t.explored)) explored.set(grid, st.tilesPlaced)
            }
          }

          if (!st.destination) return

          const previous = { ...st.playerPos }
          const destinationBeforeStep = { ...st.destination }
          const next = findNextStep(grid, base.playerPos, st.destination, st.destination.automatic ? cap : undefined)
          if (next) {
            st.playerPos = next
            didMove = true
            if (next.x === st.destination.x && next.y === st.destination.y) {
              st.destination = null
            }
            const tile = st.grid[gridKey(next.x, next.y)]
            if (tile) {
              prepareInteriorLanding(st, tile, previous, destinationBeforeStep)
              tileResult = enterTile(st, tile)
            }
          } else {
            st.destination = null
          }
        })

        startTileBattle(tileResult.enemy)
        if (didMove) publishMovement('step')
        if (tileResult.questTileLevel !== null) createQuestFromTile(tileResult.questTileLevel)
      },

      resetMap: (startLevel, biome = 'forest') => {
        set(st => {
          endJourney(st.cycle, st.defeatPending ? 'defeat' : st.stuckPending ? 'stuck' : 'manual')
          Object.assign(st, newFloor(st, startLevel, biome))
          st.floors             = {}
          st.guardianDefeated   = false
          st.interruptions = []
          st.destination        = null
          st.pendingXp          = 0
          st.pendingGold        = 0
          st.pendingWeaponMaterials = []
          st.pendingChests      = []
          st.pendingMonsterXp   = []
          st.pendingNpcRecruit  = null
          st.blueTowerAutoTarget = null
          st.blueTowerEntryFrom = null
          st.interiorEntryFrom = null
          st.dungeonRun        = null
          st.redTowerVictoryRewards = null
          st.scene              = 'map'
          st.defeatPending      = false
          st.stuckPending       = false
          st.levelOffset        = 0
        })
        publishMovement('new-journey')
      },

      tickMap: (deltaMs, moveSpeed, maxDeck, vision, heroLevel) => {
        const base = get()
        const radius = getVisionRadius(vision)
        const known = revealed.get(base.sightedCells)
        const unchanged = known?.grid === base.grid && known.pos === base.playerPos && known.radius >= radius
        const fog = unchanged ? null : revealFog(base, vision, heroLevel)
        const bounties = !base.dungeonRun && (Object.keys(base.bountyTiles).length > 0
          || useQuestStore.getState().quests.some(q => q.status === 'active' && q.objective.type === 'bounty'))
        if (!fog && !bounties && base.deck.length >= maxDeck) return
        set(st => {
          if (fog) {
            for (const key of fog.removed) delete st.sightedCells[key]
            Object.assign(st.sightedCells, fog.additions)
          }
          if (bounties) reconcileActiveBounties(st)
          advanceDeck(st, deltaMs, moveSpeed, maxDeck, heroLevel)
        })
        if (fog) revealed.set(get().sightedCells, { grid: base.grid, pos: base.playerPos, radius })
      },
    })),
    {
      name: SAVE_KEYS.map,
      version: SAVE_SCHEMA_VERSION,
      storage: gameStorage,
      // mergeSave + normalization: pendingMonsterXp was `object | null` in old
      // saves (and migrate only runs on version bumps), so coerce to array here.
      merge: (persisted, current) => {
        // The grid and fog belong to the saved journey. Never merge in a fresh
        // starting tile or market when restoring a different map.
        const { grid, sightedCells, riskMode, cycle, ...rest } = (persisted ?? {}) as Partial<MapStore> & { riskMode?: boolean }
        const merged = mergeSave(rest, current)
        merged.cycle = restoreCycle(cycle)
        // Maps saved before biomes existed are forests, whatever was open before.
        merged.biome = rest.biome ?? 'forest'
        merged.floors = rest.floors ?? {}
        merged.guardianDefeated = rest.guardianDefeated ?? false
        if (grid && typeof grid === 'object' && !Array.isArray(grid)) merged.grid = grid
        if (sightedCells || grid || rest.fogSeed !== undefined) merged.sightedCells = sightedCells ?? {}
        merged.interruptions = rest.interruptions ?? []
        if (!rest.interruptions && (rest.tilesPlaced ?? 0) >= WHITE_TOWER_TILES && !merged.defeatPending && !merged.stuckPending) {
          merged.sightedCells = { ...merged.sightedCells }
          revealWhiteTowers(merged)
        }
        merged.autoLevelGap = restoreAutoGap(rest.autoLevelGap, riskMode)
        if (merged.dungeonRun) {
          merged.bountyTiles = {}
          merged.grid = { ...merged.grid }
          merged.sightedCells = { ...merged.sightedCells }
          restoreDungeonCells(merged.dungeonRun, merged.grid, merged.sightedCells)
        }
        const pmx = merged.pendingMonsterXp as unknown
        merged.pendingMonsterXp = Array.isArray(pmx) ? pmx : pmx ? [pmx as { xp: number; monsterLevel: number }] : []
        return merged
      },
      migrate: (raw, version) => {
        const s = migrateSave<Record<string, unknown>>(raw)
        // v0 stored autoExplore as boolean — migrate to the 3-state string
        if (version < 1 && typeof s.autoExplore === 'boolean') {
          s.autoExplore = s.autoExplore ? 'move' : 'manual'
        }
        return s as unknown as MapStore
      },
    },
  ),
)
