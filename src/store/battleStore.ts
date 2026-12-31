import { newTimeline, type Timeline } from '../modules/fight/timeline'
import { battleStats } from '../modules/hero/stats'
import type { EncounterReward } from '../modules/loot/encounters'
import { create } from 'zustand'
import { persist, immer } from './sessionStore'
import { buildMonster, pickMonsterRarity } from '../formulas/monsters'
import { initialRandomState, resumeRandom } from '../core/simulation'
import { useHeroStore } from './heroStore'
import { useMapStore } from './mapStore'
import type { Point } from '../modules/world/grid'
import { advanceCombatStage, applyHit, calcHits, liveFight, openingSide, tickStatuses } from '../modules/fight/combat'
import { breakTarget, startTrial, tickTrial, TRIALS, type Trial } from '../modules/fight/trial'
import type { ConsumableLogLabel, Fight, LogEntry, Speed, SpellLogData, Unit } from '../modules/fight/combat'
export type { ConsumableLogLabel, LogEntry, Phase, Side, Speed, SpellLogData, Unit } from '../modules/fight/combat'
import { MONSTER_MAP, MONSTERS, FOREST_RANDOM_MONSTERS } from '../data/monsters'
import { useInventoryStore } from './inventoryStore'
import { useSpellStore } from './spellStore'
import { getWeaponCombatProfile } from '../formulas/weapons'
import { getHeroDerived } from '../lib/heroDerived'
import type { MonsterRarity } from '../types/monster'
import type { SpecialVictoryScript } from '../types/map'
import { elementalModifier, type ActiveStatus, type ElementType } from '../types/element'
import { SAVE_KEYS, SAVE_SCHEMA_VERSION, gameStorage, mergeSave, migrateSave } from './gamePersistence'
export type { ActiveStatus }

export interface DefeatSnapshot {
  killerName: string
  killerLevel: number
  killerMonsterType: string
  log: LogEntry[]
}

export interface DeathRecord {
  id: string
  playerLevel: number
  monsterName: string
  monsterLevel: number
  monsterType: string
  monsterRarity: MonsterRarity
  monsterEnraged: boolean
  monsterHpRemaining: number
  monsterMaxHp: number
  tilesPlaced: number
}

export interface StartBattleOptions {
  encounterReward?: EncounterReward
  level: number
  monsterType?: string
  monsterRarity?: MonsterRarity
  tilesPlaced?: number
  enraged?: boolean
  baseLevel?: number
  questId?: string
  questName?: string
  questNameEn?: string
  questNpc?: boolean
  monsterVariant?: 'golden' | 'predator' | 'boss' | null
  bossSpellIds?: string[]
  specialVictoryScript?: SpecialVictoryScript
}

type HeroSync = ReturnType<typeof battleStats>

interface BattleStore extends Fight {
  // Transient identity, never persisted. Extra logs, DoTs and items don't create swings.
  directHit?: { attacker: Fight['attacker']; result: 'contact' | 'miss' }
  timeline: Timeline
  /** Guardian blow waiting for the player. The world stands still meanwhile. */
  trial: Trial | null
  trialsDone: number
  encounterId: number
  combatRng: readonly number[]
  enemyBase: Unit
  encounterReward: EncounterReward | null
  encounterOrigin: Point | null
  rewardsClaimed: boolean
  speed: Speed
  skipAnim: boolean
  skipSpent: boolean
  nextEnemyLevel: number
  nextEnemyBaseLevel: number
  nextEnemyType: string
  nextEnemyRarity:  MonsterRarity
  nextEnemyVariant: 'golden' | 'predator' | 'boss' | null
  nextTilesPlaced:  number
  /**
   * True when the current enemy is the "enraged" first-encounter boss
   * (spawns at tile.level + random 1–5 above the tile's base level).
   * Cleared back to false after the fight ends or the player moves to
   * a non-enraged tile.
   */
  nextEnemyEnraged: boolean
  nextEnemyQuestId: string | null
  activeEnemyQuestId: string | null
  nextEnemyQuestName: string | null
  nextEnemyQuestNameEn: string | null
  nextEnemyQuestNpc: boolean
  defeatSnapshot: DefeatSnapshot | null
  deathHistory: DeathRecord[]

  setSpeed(s: Speed): void
  setSkipAnim(v: boolean): void
  syncFromHero(stats: HeroSync): void
  startBattle(opts: StartBattleOptions): void
  captureDefeat(playerLevel: number, tilesPlaced: number): void
  rollCombatRandom(): number
  advanceSwing(expected: BattleStore, instant?: boolean): void
  simulateBattle(): void
  startTrial(): void
  runTrial(running: boolean): void
  breakTarget(index: number): void
  tickTrial(ms: number): void
  skipBattle(encounterId: number): boolean
  reset(): void
  flee(): void
  logSpell(data: SpellLogData & { casterName: string }): void
  applyMagicDamage(dmg: number, element?: ElementType): void
  healPlayer(hp: number): void
  addHeroShield(amount: number, label?: ConsumableLogLabel): void
  applyConsumablePhysicalDamage(dmg: number, label?: ConsumableLogLabel): void
  applyConsumableEnemyDebuff(power: number, turns: number, label?: ConsumableLogLabel): void
  applyElementalStatus(status: ActiveStatus, target: 'enemy' | 'hero'): void
  clearStatuses(): void
  applyEnemyDebuff(atkMult: number, atkSpeedMult: number): void
  restoreEnemyStats(savedAtk: number, savedAtkSpeed: number): void
}

const INITIAL_PLAYER: Unit = {
  name: 'Hero', level: 0, hp: 30, maxHp: 30,
  atk: 5, def: 2, atkSpeed: 1.0, dodgeChance: 0,
  critChance: 0, critDamage: 1.5, accuracy: 0, damageReduction: 0,
  magicDamage: 0, fury: 0, furyMax: 6,
  weakTo: [], resIgnea: 0, resGlacial: 0, resSombria: 0, resVital: 0,
  enraged: false,
}

function makeInitialEnemy(): Unit {
  return buildMonster(MONSTERS[0], 1, 'normal')
}

function syncBattlePlayerFromStores() {
  const derived = getHeroDerived()

  useBattleStore.getState().syncFromHero(battleStats(derived))
}

export const useBattleStore = create<BattleStore>()(
  persist(
  immer((set, get) => ({
    timeline: newTimeline(),
    trial: null,
    trialsDone: 0,
    encounterId: 0,
    hitLanded: false,
    combatRng: initialRandomState(Math.floor(Math.random() * 0x100000000)),
    player: { ...INITIAL_PLAYER },
    enemy:  makeInitialEnemy(),
    enemyBase: makeInitialEnemy(),
    phase: 'empty',
    attacker: 'player',
    speed: 1,
    skipAnim: false,
    skipSpent: false,
    winner: null,
    rewardsClaimed: false,
    encounterReward: null,
    encounterOrigin: null,
    log: [],
    turn: 0,
    nextEnemyLevel: 1,
    nextEnemyBaseLevel: 1,
    nextEnemyType: 'goblin',
    nextEnemyRarity: 'normal' as MonsterRarity,
    nextEnemyVariant: null,
    nextTilesPlaced: 0,
    nextEnemyEnraged: false,
    nextEnemyQuestId: null,
    activeEnemyQuestId: null,
    nextEnemyQuestName: null,
    nextEnemyQuestNameEn: null,
    nextEnemyQuestNpc: false,
    hitsLeft: 1,
    comboSize: 1,
    defeatSnapshot: null,
    deathHistory: [],
    enemyStatuses: [],
    heroStatuses:  [],
    enemyBleedPower: 0,
    heroShield: 0,

    setSpeed:    (s) => set((st) => { st.speed    = s }),
    setSkipAnim: (v) => set((st) => { st.skipAnim = v }),

    startBattle: ({ level, monsterType, monsterRarity, tilesPlaced, enraged, baseLevel, questId, questName, questNameEn, questNpc, monsterVariant, bossSpellIds, specialVictoryScript, encounterReward }) => {
      useSpellStore.getState().clearEnemyDebuff()
      syncBattlePlayerFromStores()
      set((st) => {
        st.encounterId++
        st.timeline.stage = ''
        st.directHit = undefined
        st.hitLanded = false
        st.trial = null
        st.trialsDone = 0
        const rng = resumeRandom(st.combatRng)
        const resolvedTilesPlaced = tilesPlaced ?? st.nextTilesPlaced
        const resolvedType = monsterType ?? FOREST_RANDOM_MONSTERS[Math.floor(rng.random() * FOREST_RANDOM_MONSTERS.length)].id
        const resolvedRarity = monsterRarity ?? pickMonsterRarity(resolvedTilesPlaced, rng.random)
        const template = MONSTER_MAP.get(resolvedType) ?? MONSTERS[0]
        const isEnraged = enraged ?? false
        const resolvedBaseLevel = baseLevel ?? level

        st.nextEnemyLevel     = level
        st.nextEnemyBaseLevel = resolvedBaseLevel
        st.nextEnemyType      = resolvedType
        st.nextTilesPlaced    = resolvedTilesPlaced
        st.nextEnemyRarity    = resolvedRarity
        st.nextEnemyVariant   = monsterVariant ?? null
        st.nextEnemyEnraged   = isEnraged
        st.nextEnemyQuestId   = questId       ?? null
        st.nextEnemyQuestName = questName     ?? null
        st.nextEnemyQuestNameEn = questNameEn ?? null
        st.nextEnemyQuestNpc  = questNpc      ?? false

        st.player.hp    = st.player.maxHp
        st.enemy        = buildMonster(template, level, resolvedRarity, resolvedTilesPlaced, rng.random)
        st.combatRng = [...rng.snapshot()]
        st.enemy.enraged = isEnraged
        st.enemy.monsterVariant = monsterVariant ?? undefined
        st.enemy.bossSpellIds = bossSpellIds
        st.enemy.bossSpellIndex = 0
        st.enemy.specialVictoryScript = specialVictoryScript
        if (monsterVariant === 'golden') {
          st.enemy.name = 'Demon Dourado'
          st.enemy.namePt = 'Demon Dourado'
          st.enemy.nameEn = 'Golden Demon'
        }
        if (monsterVariant === 'predator') {
          st.enemy.name = `[Predador] ${st.enemy.name}`
          st.enemy.namePt = `[Predador] ${st.enemy.namePt ?? st.enemy.name}`
          st.enemy.nameEn = `[Predator] ${st.enemy.nameEn ?? st.enemy.name}`
          st.enemy.maxHp = Math.round(st.enemy.maxHp * 1.22)
          st.enemy.hp = st.enemy.maxHp
          st.enemy.atk = Math.round(st.enemy.atk * 1.16)
          st.enemy.def = Math.round(st.enemy.def * 1.12)
          st.enemy.atkSpeed = Math.round(st.enemy.atkSpeed * 1.08 * 100) / 100
          st.enemy.accuracy = Math.min(0.55, st.enemy.accuracy + 0.04)
        }
        if (monsterVariant === 'boss') {
          st.enemy.name = `[BOSS] ${st.enemy.name}`
          st.enemy.namePt = `[BOSS] ${st.enemy.namePt ?? st.enemy.name}`
          st.enemy.nameEn = `[BOSS] ${st.enemy.nameEn ?? st.enemy.name}`
          st.enemy.maxHp = Math.round(st.enemy.maxHp * 1.8)
          st.enemy.hp = st.enemy.maxHp
          st.enemy.atk = Math.round(st.enemy.atk * 1.25)
          st.enemy.def = Math.round(st.enemy.def * 1.2)
          st.enemy.magicDamage = Math.max(st.enemy.magicDamage, Math.round(st.enemy.atk * 0.85))
          st.enemy.furyMax = Math.max(3, st.enemy.furyMax - 2)
        }
        if (questId) {
          st.enemy.name   = questName   ?? st.enemy.name
          st.enemy.namePt = questName   ?? st.enemy.namePt
          st.enemy.nameEn = questNameEn ?? st.enemy.nameEn
        }
        st.enemyBase = { ...st.enemy }
        st.activeEnemyQuestId = questId ?? null
        st.phase        = 'idle'
        st.encounterOrigin = { ...useMapStore.getState().playerPos }
        st.encounterReward = encounterReward ?? null
        st.rewardsClaimed = false
        st.attacker     = openingSide(st.enemy)
        st.winner       = null
        st.log          = []
        st.turn         = 0
        st.skipAnim     = false
        st.skipSpent    = false
        st.defeatSnapshot = null
        st.enemyStatuses  = []
        st.heroStatuses   = []
        st.enemyBleedPower = 0
        st.heroShield = 0
        const hits      = st.attacker === 'player'
          ? calcHits(st.player.atkSpeed, st.enemy.atkSpeed)
          : calcHits(st.enemy.atkSpeed, st.player.atkSpeed)
        st.hitsLeft     = hits
        st.comboSize    = hits
      })
    },

    captureDefeat: (playerLevel, tilesPlaced) => set((st) => {
      st.encounterReward = null
      st.defeatSnapshot = {
        killerName:        st.enemy.name,
        killerLevel:       st.enemy.level,
        killerMonsterType: st.enemy.monsterType ?? st.nextEnemyType,
        log:               st.log.slice(0, 20),
      }
      st.deathHistory.unshift({
        id: `${Date.now()}_${st.deathHistory.length}`,
        playerLevel,
        monsterName:        st.enemy.name,
        monsterLevel:       st.enemy.level,
        monsterType:        st.enemy.monsterType ?? st.nextEnemyType,
        monsterRarity:      st.enemy.rarity ?? 'normal',
        monsterEnraged:     st.enemy.enraged,
        monsterHpRemaining: st.enemy.hp,
        monsterMaxHp:       st.enemy.maxHp,
        tilesPlaced,
      })
      st.deathHistory = st.deathHistory.slice(0, 8)
    }),

    syncFromHero: ({ atk, def, maxHp, atkSpeed, dodgeChance, critChance, critDamage, accuracy, damageReduction,
                     resIgnea, resGlacial, resSombria, resVital }) => set((st) => {
      const prevMaxHp = Math.max(1, st.player.maxHp)
      const hpRatio = st.player.hp > 0 ? st.player.hp / prevMaxHp : 0
      const nextMaxHp = Math.round(maxHp)

      st.player.atk             = Math.round(atk)
      st.player.def             = def
      st.player.maxHp           = nextMaxHp
      st.player.atkSpeed        = atkSpeed
      st.player.dodgeChance     = dodgeChance
      st.player.critChance      = critChance
      st.player.critDamage      = critDamage
      st.player.accuracy        = accuracy
      st.player.damageReduction = damageReduction
      st.player.resIgnea        = resIgnea
      st.player.resGlacial      = resGlacial
      st.player.resSombria      = resSombria
      st.player.resVital        = resVital
      if (st.player.hp <= 0) {
        st.player.hp = 0
      } else if (prevMaxHp !== nextMaxHp) {
        st.player.hp = Math.max(1, Math.min(nextMaxHp, Math.round(nextMaxHp * hpRatio)))
      } else if (st.player.hp > st.player.maxHp) {
        st.player.hp = st.player.maxHp
      }
    }),

    rollCombatRandom: () => {
      const rng = resumeRandom(get().combatRng)
      const value = rng.random()
      set({ combatRng: rng.snapshot() })
      return value
    },

    advanceSwing: (expected, instant = false) => {
      const battle = get()
      if (!liveFight(battle) || battle.trial || battle.encounterId !== expected.encounterId
        || battle.phase !== expected.phase || battle.turn !== expected.turn
        || battle.hitsLeft !== expected.hitsLeft || battle.hitLanded !== expected.hitLanded) return
      let endOfRound = false
      set(st => {
        st.directHit = undefined
        endOfRound = advanceCombatStage(st, () => {
          // Prepending to an Immer draft proxies every old log entry. Use a
          // fresh array so a long skip retains the same history as live play.
          st.log = battle.log.slice()
          const { weaponProgress, equippedWeapons } = useInventoryStore.getState()
          const { activeBuffs } = useSpellStore.getState()
          const rng = resumeRandom(st.combatRng)
          const result = applyHit(st, {
            weaponProfile: getWeaponCombatProfile(weaponProgress, equippedWeapons),
            attackElement: activeBuffs.find(b => b.attackElement)?.attackElement,
            elementalForm: activeBuffs.find(b => b.elementalForm)?.elementalForm,
            random: rng.random,
          })
          if (result && !instant && !st.skipAnim) st.directHit = { attacker: st.attacker, result }
          st.combatRng = [...rng.snapshot()]
        }, instant)
      })
      if (!endOfRound || get().encounterId !== expected.encounterId) return
      useSpellStore.getState().onBattleTurn()
      if (get().encounterId !== expected.encounterId || !liveFight(get())) return
      syncBattlePlayerFromStores()
      set(st => tickStatuses(st))
    },

    simulateBattle: () => {
      const id = get().encounterId
      syncBattlePlayerFromStores()
      // A pathological fight (e.g. indefinite dodges) must yield back to the
      // live clock or the next offline step, never leave animation disabled.
      for (let i = 0; i < 2000; i++) {
        const current = get()
        // A skip stops at a guardian blow and goes on once it is settled.
        if (current.encounterId !== id || !liveFight(current) || current.trial) return
        current.advanceSwing(current, true)
        current.startTrial()
      }
      if (get().encounterId === id && liveFight(get())) set({ skipAnim: false })
    },

    startTrial: () => {
      const { trial, enemy } = get()
      if (!trial && TRIALS[enemy.monsterType ?? '']) set(startTrial)
    },
    runTrial: running => set(st => { if (st.trial && !st.trial.ended) st.trial.running = running }),
    breakTarget: index => set(st => breakTarget(st, index)),
    tickTrial: ms => {
      if (!get().trial?.running) return
      let settled = false
      set(st => { settled = tickTrial(st, ms) })
      if (settled && get().skipAnim) get().simulateBattle()
    },

    skipBattle: (encounterId) => {
      const battle = get()
      if (battle.encounterId !== encounterId || !liveFight(battle) || battle.trial || battle.skipAnim || battle.skipSpent
        || useMapStore.getState().scene !== 'map' || !(useHeroStore.getState().skipCharges >= 1)) return false
      set({ skipAnim: true, skipSpent: true })
      if (get().encounterId !== encounterId || !liveFight(get())) return false
      useHeroStore.getState().consumeSkipCharge()
      if (get().encounterId === encounterId) battle.simulateBattle()
      return true
    },

    logSpell: ({ casterName, name, nameEn, icon, effectType, value }) => set((st) => {
      // For damage/debuff the target is the enemy; for heal/buff the caster benefits
      const defender = (effectType === 'damage' || effectType === 'debuff')
        ? st.enemy.name
        : casterName
      st.log.unshift({
        attacker: casterName,
        defender,
        dmg: effectType === 'damage' ? value : 0,
        spell: { name, nameEn, icon, effectType, value },
      })
    }),

    applyMagicDamage: (dmg, element) => set((st) => {
      if (st.phase === 'over' || st.phase === 'empty') return
      let effective = dmg
      if (element) {
        const mod = elementalModifier(
          element, st.enemy.weakTo,
          st.enemy.resIgnea, st.enemy.resGlacial, st.enemy.resSombria, st.enemy.resVital,
        )
        effective = Math.max(1, Math.round(dmg * mod))
      }
      const newHp = Math.max(0, st.enemy.hp - effective)
      st.enemy.hp = newHp
      if (newHp === 0) { st.winner = 'player'; st.phase = 'over' }
    }),

    applyElementalStatus: (status, target) => set((st) => {
      const arr = target === 'enemy' ? st.enemyStatuses : st.heroStatuses
      const idx = arr.findIndex(s => s.element === status.element)
      if (idx >= 0) {
        // Replace only if same or stronger power ("fire replaces with the strongest")
        if (status.power >= arr[idx].power) arr[idx] = { ...status }
      } else {
        arr.push({ ...status })
      }
    }),

    clearStatuses: () => set((st) => {
      st.enemyStatuses = []
      st.heroStatuses  = []
      st.enemyBleedPower = 0
    }),


    healPlayer: (hp) => set((st) => {
      st.player.hp = Math.min(st.player.maxHp, st.player.hp + hp)
    }),

    addHeroShield: (amount, label) => set((st) => {
      if (st.phase === 'empty' || st.phase === 'over') return
      st.heroShield += Math.max(1, Math.round(amount))
      st.log.unshift({
        attacker: st.player.name,
        defender: st.player.name,
        dmg: 0,
        spell: {
          name: label?.name ?? 'Escudo',
          nameEn: label?.nameEn ?? 'Shield',
          icon: label?.icon ?? '🛡',
          effectType: 'buff',
          value: 0,
        },
      })
    }),

    applyConsumablePhysicalDamage: (dmg, label) => set((st) => {
      if (st.phase === 'empty' || st.phase === 'over') return
      const effective = Math.max(1, Math.round(dmg))
      st.enemy.hp = Math.max(0, st.enemy.hp - effective)
      st.log.unshift({
        attacker: st.player.name,
        defender: st.enemy.name,
        dmg: effective,
        spell: {
          name: label?.name ?? 'Item',
          nameEn: label?.nameEn ?? 'Item',
          icon: label?.icon ?? '💥',
          effectType: 'damage',
          value: effective,
        },
      })
      if (st.enemy.hp === 0) { st.winner = 'player'; st.phase = 'over' }
    }),

    applyConsumableEnemyDebuff: (power, turns, label) => set((st) => {
      if (st.phase === 'empty' || st.phase === 'over') return
      const status: ActiveStatus = {
        element: 'umbra',
        type: 'curse',
        power: Math.max(0.01, power),
        turnsLeft: Math.max(1, Math.round(turns)),
      }
      const idx = st.enemyStatuses.findIndex(s => s.type === status.type)
      if (idx >= 0) {
        st.enemyStatuses[idx].power = Math.max(st.enemyStatuses[idx].power, status.power)
        st.enemyStatuses[idx].turnsLeft = Math.max(st.enemyStatuses[idx].turnsLeft, status.turnsLeft)
      } else {
        st.enemyStatuses.push(status)
      }
      st.log.unshift({
        attacker: st.player.name,
        defender: st.enemy.name,
        dmg: 0,
        spell: {
          name: label?.name ?? 'Debilitar',
          nameEn: label?.nameEn ?? 'Weaken',
          icon: label?.icon ?? '☠️',
          effectType: 'debuff',
          value: 0,
        },
      })
    }),

    applyEnemyDebuff: (atkMult, atkSpeedMult) => set((st) => {
      st.enemy.atk      = Math.max(1, Math.round(st.enemy.atk      * atkMult))
      st.enemy.atkSpeed = Math.max(0.1, st.enemy.atkSpeed * atkSpeedMult)
    }),

    restoreEnemyStats: (savedAtk, savedAtkSpeed) => set((st) => {
      st.enemy.atk      = savedAtk
      st.enemy.atkSpeed = savedAtkSpeed
    }),

    flee: () => {
      if (!liveFight(get())) return
      get().reset()
      useSpellStore.getState().onBattleEnd()
    },

    reset: () => {
      useSpellStore.getState().clearEnemyDebuff()
      set((st) => {
        st.encounterId++
        st.timeline.stage = ''
        st.directHit = undefined
        st.hitLanded = false
        st.trial = null
        st.trialsDone = 0
        st.rewardsClaimed = false
        st.encounterReward = null
        st.encounterOrigin = null
        st.player.hp    = st.player.maxHp
        st.enemyBase    = { ...st.enemy }
        st.phase        = 'empty'
        st.attacker     = 'player'
        st.winner       = null
        st.log          = []
        st.turn         = 0
        st.skipAnim     = false
        st.skipSpent    = false
        st.defeatSnapshot = null
        st.enemyStatuses  = []
        st.heroStatuses   = []
        st.enemyBleedPower = 0
        st.heroShield = 0
        st.activeEnemyQuestId = null
        st.nextEnemyEnraged  = false
        st.nextEnemyQuestId  = null
        st.nextEnemyQuestName = null
        st.nextEnemyQuestNameEn = null
        st.nextEnemyQuestNpc = false
        st.hitsLeft     = 0
        st.comboSize    = 0
      })
    },
  })),
  {
    name: SAVE_KEYS.battle,
    version: SAVE_SCHEMA_VERSION,
    storage: gameStorage,
    migrate: migrateSave,
    merge: (persisted, current) => {
      const state = mergeSave(persisted, current)
      // Old saves demoted attacking to idle, even after the final contact.
      if (liveFight(state) && (state.hitLanded || state.hitsLeft <= 0)) {
        state.phase = 'attacking'
        state.hitLanded = true
      }
      state.directHit = undefined
      state.skipAnim = false
      if (state.trial && !state.trial.ended) state.trial = { ...state.trial, running: false }
      state.encounterId = current.encounterId + 1
      return state
    },
    partialize: (state) => ({
      timeline:             state.timeline,
      trial:                state.trial,
      trialsDone:           state.trialsDone,
      player:               state.player,
      enemy:                state.enemy,
      enemyBase:            state.enemyBase,
      phase:                state.phase,
      hitLanded:            state.hitLanded,
      combatRng:            state.combatRng,
      attacker:             state.attacker,
      speed:                state.speed,
      skipAnim:             false,
      skipSpent:            state.skipSpent,
      winner:               state.winner,
      encounterReward:      state.encounterReward,
      encounterOrigin:      state.encounterOrigin,
      rewardsClaimed:       state.rewardsClaimed,
      log:                  state.log.slice(0, 20),
      turn:                 state.turn,
      nextEnemyLevel:       state.nextEnemyLevel,
      nextEnemyBaseLevel:   state.nextEnemyBaseLevel,
      nextEnemyType:        state.nextEnemyType,
      nextEnemyRarity:      state.nextEnemyRarity,
      nextEnemyVariant:     state.nextEnemyVariant,
      nextTilesPlaced:      state.nextTilesPlaced,
      nextEnemyEnraged:     state.nextEnemyEnraged,
      nextEnemyQuestId:     state.nextEnemyQuestId,
      activeEnemyQuestId:   state.activeEnemyQuestId,
      nextEnemyQuestName:   state.nextEnemyQuestName,
      nextEnemyQuestNameEn: state.nextEnemyQuestNameEn,
      nextEnemyQuestNpc:    state.nextEnemyQuestNpc,
      hitsLeft:             state.hitsLeft,
      comboSize:            state.comboSize,
      defeatSnapshot:       state.defeatSnapshot,
      deathHistory:         state.deathHistory,
      enemyStatuses:        state.enemyStatuses,
      heroStatuses:         state.heroStatuses,
      enemyBleedPower:      state.enemyBleedPower,
      heroShield:           state.heroShield,
    }),
  }
  )
)
