import { visitMarket } from './visitMarket'
import { useBattleStore } from '../store/battleStore'
import { useHeroStore } from '../store/heroStore'
import { useMapStore } from '../store/mapStore'
import { useInventoryStore } from '../store/inventoryStore'
import { useNotifStore } from '../store/notifStore'
import { hasSpellTurn, useSpellStore } from '../store/spellStore'
import { requestCriticalCloudSave } from './cloudAutosave'
import { AUTO_USE_COOLDOWN_MS, tryAutoUseConsumable } from './consumables'
import { tickChestOpening } from './chestOpening'
import { getHeroDerived } from './heroDerived'
import { grantVictoryRewards } from './victoryRewards'
import { getBaseSpeed, getMaxDeck } from '../formulas/derived'
import { usePartyStore } from '../store/partyStore'
import { useUIStore } from '../store/uiStore'
import { getWeaponCombatProfile, WEAPON_MATERIAL_LABELS } from '../formulas/weapons'
import { resumeRandom } from '../core/simulation'
import { advanceCombatStage, applyHit, tickStatuses } from '../modules/fight/combat'
import { regularXpBonus } from '../modules/world/tier'
import { shouldAdvance, STEP_MS } from '../core/offlineTime'
import { advanceFight, syncStage, type Timeline } from '../modules/fight/timeline'
import { staminaRate } from '../modules/hero/resources'
import { battleStats } from '../modules/hero/stats'
import { tileGenerationIntervalMs } from '../modules/world/deck'
import { chestOpenSeconds } from '../formulas/chests'
import type { DerivedStats } from '../types/hero'

const AUTO_PLACE_MAX_PER_STEP = 32
export const INTERIOR_MS = 6000
export const HOME_MS = 10000

function collectWeaponMaterials() {
  const drops = useMapStore.getState().drainWeaponMaterials()
  for (const drop of drops) {
    useInventoryStore.getState().addWeaponMaterial(drop.tier, drop.count)
    useNotifStore.getState().push({
      title:    'Material de forja!',
      titleEn:  'Forge material!',
      body:     `${WEAPON_MATERIAL_LABELS.pt} T${drop.tier} x${drop.count}`,
      bodyEn:   `${WEAPON_MATERIAL_LABELS.en} T${drop.tier} x${drop.count}`,
      rarity:   drop.tier >= 4 ? 'epic' : drop.tier >= 2 ? 'rare' : 'uncommon',
      scrollTo: 'equips',
      actions:  [{ label: 'Ver Armas', labelEn: 'View Weapons', kind: 'scroll', payload: 'equips' }],
    })
  }
  const chests = useMapStore.getState().drainChests()
  for (const chest of chests) {
    useInventoryStore.getState().addChest(chest)
    useNotifStore.getState().push({
      title:    'Baú encontrado!',
      titleEn:  'Chest found!',
      body:     `Baú Lv.${chest.level} (${chest.rarity})`,
      bodyEn:   `Chest Lv.${chest.level} (${chest.rarity})`,
      rarity:   chest.rarity,
      scrollTo: 'equips',
      actions:  [{ label: 'Ver Inventário', labelEn: 'View Inventory', kind: 'scroll', payload: 'equips' }],
    })
  }
}

export function ensureCurrentTileEncounter() {
  if (useMapStore.getState().scene !== 'map') return
  if (useBattleStore.getState().phase !== 'empty') return
  useMapStore.getState().processMarketExitTile()
}

function settle(derived: DerivedStats, offline: boolean) {
  const { winner, rewardsClaimed } = useBattleStore.getState()
  if (!winner) return
  if (winner === 'enemy') {
    // ── Defeat: snapshot who killed us, then force player home ────────
    useBattleStore.getState().captureDefeat(
      useHeroStore.getState().level,
      useMapStore.getState().tilesPlaced,
    )
    useSpellStore.getState().clearEnemyDebuff()
    useMapStore.getState().handleDefeat()
    useSpellStore.getState().onBattleEnd()
  } else if (!rewardsClaimed) {
    if (useBattleStore.getState().attacker !== 'enemy') {
      useSpellStore.getState().onBattleTurn()
    }
    useSpellStore.getState().clearEnemyDebuff()
    if (!grantVictoryRewards(derived)) return
    collectWeaponMaterials()
    useSpellStore.getState().onBattleEnd()

    // Settle the scene before any automatic placement or movement.
    if (useMapStore.getState().scene === 'map') useMapStore.getState().activatePendingBlueTower()

    // ── Auto-place tiles (Full Auto mode only) ──────────────────────
    if (useMapStore.getState().scene === 'map' && useMapStore.getState().autoExplore === 'full') {
      const heroLv   = useHeroStore.getState().level
      let autoPlaced = 0
      while (
        autoPlaced < AUTO_PLACE_MAX_PER_STEP &&
        (offline || !useMapStore.getState().interruptions.length) &&
        useMapStore.getState().tryAutoPlace(heroLv)
      ) {
        autoPlaced += 1
      }

      const afterPlace = useMapStore.getState()
      const capacity = getMaxDeck(getHeroDerived().vision)
      if (afterPlace.dungeonRun) {
        if (afterPlace.beginRedTowerDungeonFailure(capacity) && !offline) {
          useUIStore.getState().setActiveTab('battle')
        }
      } else if (afterPlace.deck.length >= capacity && !afterPlace.canAutoPlace()) {
        afterPlace.handleStuck()
      }
    }

    const map = useMapStore.getState()
    if (map.scene === 'map') {
      usePartyStore.getState().simulateExplorersAfterPlayerVictory()
      useMapStore.getState().moveOneStep(useHeroStore.getState().level)
      const nextPhase = useBattleStore.getState().phase
      const nextScene = useMapStore.getState().scene
      if (nextScene === 'map' && nextPhase !== 'idle' && nextPhase !== 'attacking') {
        useMapStore.getState().processMarketExitTile()
      }
    }
  } else {
    // A completed save may still be standing on the resolved encounter.
    useBattleStore.getState().reset()
    ensureCurrentTileEncounter()
  }

  if (!offline) requestCriticalCloudSave()
}

function interiorDuration() {
  const map = useMapStore.getState()
  switch (map.scene) {
    case 'home': return map.defeatPending || map.stuckPending ? HOME_MS : 0
    case 'market':
    case 'tileMarket':
    case 'tower':
    case 'whiteTower':
    case 'redTower': return INTERIOR_MS
    default: return 0
  }
}

function updateInterior(clock: Timeline, deltaMs: number, offline: boolean) {
  const map = useMapStore.getState()
  const duration = interiorDuration()
  const key = duration ? map.scene + ':' + map.playerPos.x + ',' + map.playerPos.y : ''
  if (key !== clock.interior) {
    clock.interior = key
    clock.elapsedMs = 0
    clock.held = false
    const autoSoldGold = map.scene === 'market' || map.scene === 'tileMarket' ? visitMarket() : 0
    if (!offline) useUIStore.setState({ autoSoldGold })
  }
  if (!duration) return
  const ui = useUIStore.getState()
  const kind = map.scene === 'tileMarket' ? 'market' : map.scene
  if (!offline && ui.sceneAuto.kind === kind && deltaMs > 0) {
    clock.held ||= ui.sceneAuto.paused
    if (clock.held && !ui.sceneAuto.paused) ui.pauseSceneAuto()
  }
  if (clock.held) return
  clock.elapsedMs = Math.min(duration, clock.elapsedMs + deltaMs)
  if (!offline) ui.setSceneAutoElapsed(clock.elapsedMs)
  if (clock.elapsedMs < duration) return
  clock.interior = ''
  clock.elapsedMs = 0
  switch (map.scene) {
    case 'market':
    case 'tileMarket':
    case 'tower':
    case 'whiteTower':
    case 'redTower': map.autoExitInterior(useHeroStore.getState().level); break
    case 'home':
      useBattleStore.getState().reset()
      map.resetMap(useHeroStore.getState().level)
      break
  }
}

function syncInteriorSpeed() {
  if (useMapStore.getState().scene === 'map') return
  const battle = useBattleStore.getState()
  if (battle.speed <= 0) return
  const base = getBaseSpeed(getHeroDerived())
  if (battle.speed !== base) battle.setSpeed(base)
}

// Handle manual scene changes and legacy saves before the next live tick.
export function syncLiveScene() {
  const battle = useBattleStore.getState()
  const clock = { ...battle.timeline }
  updateInterior(clock, 0, false)
  if (clock.interior !== battle.timeline.interior) useBattleStore.setState({ timeline: clock })
  syncInteriorSpeed()
}

function worldBoundary(ms: number) {
  return Math.max(STEP_MS, Math.ceil(ms / STEP_MS) * STEP_MS)
}

type Battle = ReturnType<typeof useBattleStore.getState>

// Only in the isolated Worker, with fixed stats and no spell turn. Publish
// once instead of copying the store and log on every animation stage.
function advanceBatch(clock: Timeline, elapsed: number, observe?: (battle: Battle, at: number) => void) {
  const draft = { ...useBattleStore.getState() }
  const { weaponProgress, equippedWeapons } = useInventoryStore.getState()
  const rng = resumeRandom(draft.combatRng)
  const context = { random: rng.random, weaponProfile: getWeaponCombatProfile(weaponProgress, equippedWeapons) }
  const hit = () => applyHit(draft, context)
  const settledAt = advanceFight(clock, elapsed, () => draft, (_, at) => {
    if (advanceCombatStage(draft, hit)) tickStatuses(draft)
    if (observe) {
      draft.combatRng = rng.snapshot()
      observe(draft, at)
    }
  })
  draft.combatRng = rng.snapshot()
  useBattleStore.setState(draft, true)
  return settledAt
}

function nextStep(clock: Timeline, remaining: number, stats: DerivedStats, batchFight: boolean) {
  const battle = useBattleStore.getState()
  const map = useMapStore.getState()
  const inv = useInventoryStore.getState()
  const hero = useHeroStore.getState()
  if (map.pendingXp || map.pendingChests.length || map.pendingWeaponMaterials.length
    || inv.quickslots.some((id, i) => id && inv.consumableAutoSlots[i]?.enabled)) return STEP_MS
  let due = remaining
  if (map.scene === 'map') {
    if (battle.phase === 'empty') return STEP_MS
    if (!batchFight) {
      syncStage(clock, battle)
      due = Math.min(due, clock.remaining / (battle.speed || 1))
    }
  } else if (interiorDuration() && !clock.held) {
    due = Math.min(due, interiorDuration() - clock.elapsedMs)
  }
  if (map.deck.length < getMaxDeck(stats.vision)) {
    due = Math.min(due, tileGenerationIntervalMs(stats.moveSpeed, map.tilesPlaced) - map.deckAccum)
  }
  if (inv.openingChest) {
    due = Math.min(due, chestOpenSeconds(inv.openingChest, stats.goldEfficiency, stats.dropChance) * 1000 - inv.chestProgressMs)
  }
  if (battle.speed > 1) {
    const rate = staminaRate(battle.speed, stats)
    // Never group past a possible speed change, even with a fractional remainder.
    if (rate < 0) due = Math.min(due, Math.floor(hero.stamina * 1000 / -rate / STEP_MS) * STEP_MS)
  }
  return worldBoundary(due)
}

export type SessionEvent = {
  at: number; event: 'swing' | 'settle' | 'arrival'; phase: string; turn: number
  scene: string; x: number; y: number; hp: number; enemyHp: number; winner: string | null
  xp: number; gold: number; level: number; combatRng: readonly number[]
}

export function createSession(offline: boolean, observe?: (event: SessionEvent) => void) {
  let time = 0
  function emit(event: SessionEvent['event'], at = time, state = useBattleStore.getState()) {
    if (!observe) return
    const { phase, turn, player, enemy, winner, combatRng } = state
    const { scene, playerPos } = useMapStore.getState()
    const { xp, gold, level } = useHeroStore.getState()
    observe({ at, event, phase, turn, scene, ...playerPos, hp: player.hp, enemyHp: enemy.hp,
      winner, xp, gold, level, combatRng })
  }
  let checkNextTick = true
  let steps = 0
  let battles = 0
  let previousStats: DerivedStats | undefined

  function advance(remaining = STEP_MS) {
    const battle = useBattleStore.getState()
    // An accepted absence still earns its full time. Only the live clock waits
    // for the player, without changing their chosen speed or spending resources.
    if (!offline && !battle.trial && useMapStore.getState().interruptions.length) return STEP_MS
    const clock = { ...battle.timeline }
    // Nobody can answer a guardian blow from the Worker: it waits for the player.
    if (offline && battle.trial) useBattleStore.setState({ trial: null })
    const speed = battle.speed
    const active = shouldAdvance(speed, offline)
    const scene = useMapStore.getState().scene
    if (!active && !interiorDuration()) return STEP_MS
    if (!offline && battle.trial) {
      battle.tickTrial(STEP_MS)
      return STEP_MS
    }
    const derived = getHeroDerived()
    if (derived !== previousStats) {
      battle.syncFromHero(battleStats(derived))
      // A change in vision may make a dungeon deck full immediately.
      if (useMapStore.getState().dungeonRun) checkNextTick = true
      previousStats = derived
    }
    if (scene !== 'map' || clock.interior) updateInterior(clock, 0, offline)
    const group = offline && !checkNextTick
    const batchFight = group && scene === 'map' && battle.phase !== 'empty' && !hasSpellTurn(useSpellStore.getState())
    // Bound a single Worker iteration even for a prolonged fight without a
    // pending draw, so progress reporting can run between combat batches.
    const budget = batchFight ? Math.min(remaining, 60000) : remaining
    let deltaMs = group ? nextStep(clock, budget, derived, batchFight) : STEP_MS
    checkNextTick = false
    steps++
    const position = useMapStore.getState().playerPos
    if (active) {
      // Integrate quiet ticks before a possible cast or move. The event tick's
      // own regen comes after contact, exactly like the interactive loop.
      const hero = useHeroStore.getState()
      if (!batchFight && deltaMs > STEP_MS) {
        const quiet = deltaMs - STEP_MS
        hero.tickResources(quiet, speed, useSpellStore.getState().advanceProgression(quiet), derived)
        useMapStore.getState().tickMap(quiet, derived.moveSpeed, getMaxDeck(derived.vision), derived.vision, hero.level)
      }
      const fightSpeed = speed || 1
      const onSwing = (state: Battle, elapsed: number) =>
        emit('swing', time + worldBoundary(elapsed / fightSpeed), state)
      let settledAt: number | null = null
      if (batchFight) {
        settledAt = advanceBatch(clock, deltaMs * fightSpeed, observe ? onSwing : undefined)
      } else if (scene === 'map') {
        settledAt = advanceFight(clock, deltaMs * fightSpeed, useBattleStore.getState, (current, elapsed) => {
          current.advanceSwing(current)
          if (observe) onSwing(useBattleStore.getState(), elapsed)
        })
        if (!offline) useBattleStore.getState().startTrial()
      }
      // An early victory or defeat belongs to its own world tick. Leave the
      // rest of the budget to the new encounter, with its own rates and map.
      if (batchFight && settledAt !== null) deltaMs = worldBoundary(settledAt / fightSpeed)
      time += deltaMs
      const resourceMs = batchFight ? deltaMs : STEP_MS
      const skips = useSpellStore.getState().advanceProgression(resourceMs)
      hero.tickResources(resourceMs, speed, skips, derived)
      tickChestOpening(deltaMs, derived)
      clock.autoUseMs = Math.max(0, clock.autoUseMs - deltaMs)
      if (!clock.autoUseMs && tryAutoUseConsumable() === 'used') clock.autoUseMs = AUTO_USE_COOLDOWN_MS
      if (useHeroStore.getState().stamina <= 0 && speed > 1) battle.setSpeed(getBaseSpeed(derived))

      const maxDeck = getMaxDeck(derived.vision)
      useMapStore.getState().tickMap(resourceMs, derived.moveSpeed, maxDeck, derived.vision, useHeroStore.getState().level)
      if (useMapStore.getState().beginRedTowerDungeonFailure(maxDeck)) {
        if (!offline) useUIStore.getState().setActiveTab('battle')
      } else {
        ensureCurrentTileEncounter()
        const xp = useMapStore.getState().drainXp()
        if (xp > 0) hero.gainXp(xp, regularXpBonus(useMapStore.getState().biome, useHeroStore.getState().level, derived.xpBonus))
        collectWeaponMaterials()
        if (settledAt !== null && useMapStore.getState().scene === 'map') {
          battles++
          settle(derived, offline)
          // Movement, loot or a new deck capacity can invalidate a previous
          // dungeon placement check before the next scheduled draw.
          checkNextTick = !!useMapStore.getState().dungeonRun
          emit('settle')
        }
      }
    } else time += deltaMs
    if (scene !== 'map' && scene === useMapStore.getState().scene) updateInterior(clock, deltaMs, offline)
    if (useMapStore.getState().scene !== 'map' || clock.interior) updateInterior(clock, 0, offline)
    const map = useMapStore.getState()
    if (scene !== map.scene || position !== map.playerPos) emit('arrival')
    const after = useBattleStore.getState()
    if (after.phase === 'over' && scene === 'map' && after.winner && after.encounterId === battle.encounterId) syncStage(clock, after)
    if (after.encounterId !== battle.encounterId) clock.stage = ''
    syncInteriorSpeed()
    if (clock.stage !== after.timeline.stage || clock.remaining !== after.timeline.remaining
      || clock.autoUseMs !== after.timeline.autoUseMs || clock.interior !== after.timeline.interior
      || clock.elapsedMs !== after.timeline.elapsedMs || clock.held !== after.timeline.held) {
      useBattleStore.setState({ timeline: clock })
    }
    return deltaMs
  }

  return { advance, counters: () => ({ steps, battles }) }
}
