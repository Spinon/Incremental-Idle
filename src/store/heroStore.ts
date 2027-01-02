import { create } from 'zustand'
import { persist, immer } from './sessionStore'
import type { Attributes, DerivedStats, HeroConfig } from '../types/hero'
import { DEFAULT_HERO_CONFIG } from '../types/hero'
import { getHeroDerived } from '../lib/heroDerived'
import { useMapStore } from './mapStore'
import { allocatePoints, INITIAL_ATTRS, refundAttribute } from '../modules/hero/attributes'
import { advanceResources, clampResources, gainHeroXp, xpForLevel } from '../modules/hero/resources'
import type { Speed } from './battleStore'
import { SAVE_KEYS, SAVE_SCHEMA_VERSION, gameStorage, isPlainRecord, mergeSave, migrateSave } from './gamePersistence'
import { requestCriticalCloudSave } from '../lib/cloudAutosave'
import { MAX_SKIP_CHARGES } from '../modules/hero/skipCharges'

export { xpForLevel }

interface HeroStore {
  name: string
  level: number
  xp: number
  xpToNext: number
  freePoints: number
  attributeRefundCredits: number
  paidRefunds: number
  attributes: Attributes
  stamina: number
  mana: number
  skipCharges: number
  maxSkipCharges: number
  gold: number
  /**
   * Floating "+X" labels (StickyBar). Gains landing within GAIN_FLOAT_WINDOW_MS
   * are SUMMED into the visible float — a victory tick fires several sources
   * (kill XP, tile XP, party explorers...) and the label must show the total.
   * New reward sources only need to call gainXp/earnGold; no extra wiring.
   */
  lastXpGain: number
  lastXpGainAt: number
  xpGainVersion: number
  lastGoldGain: number
  lastGoldGainAt: number
  goldGainVersion: number
  heroConfig: HeroConfig

  spendPoint(attr: keyof Attributes): void
  refundPoint(attr: keyof Attributes): boolean
  grantAttributeRefunds(amount: number): void
  setHeroConfig(config: HeroConfig): void
  optimizePoints(): void
  applyPreset(preset: 'combat' | 'explorer' | 'mage'): void
  resetAttributes(): void
  gainXp(amount: number, xpBonusOverride?: number): number
  earnGold(amount: number): void
  spendGold(amount: number): boolean
  /** Cap (max) is required: callers must pass the EFFECTIVE max (with equip/weapons/buffs) — use getHeroDerived(). */
  restoreStamina(amount: number, max: number): void
  restoreMana(amount: number, max: number): void
  consumeMana(amount: number): void
  gainSkipCharge(): void
  tickResources(deltaMs: number, speed: Speed, skipCharges: number, derivedOverride?: DerivedStats): void
  consumeSkipCharge(): void
}

// Matches the .anim-xp-float duration (2.4s in index.css): while the float is
// still on screen, further gains are summed into it instead of replacing it.
const GAIN_FLOAT_WINDOW_MS = 2400

/** Windowed accumulator for the floating "+X" labels (see HeroStore docs). */
function accumulateGainFloat(prevValue: number, prevAt: number, amount: number, now: number): number {
  return now - prevAt <= GAIN_FLOAT_WINDOW_MS ? prevValue + amount : amount
}

function applyAllocation(st: HeroStore, change: ReturnType<typeof allocatePoints>) {
  if (!change) return
  Object.assign(st, change)
  Object.assign(st, clampResources(st, getHeroDerived(st)))
}

export const useHeroStore = create<HeroStore>()(
  persist(
  immer((set) => ({
    name: 'Hero',
    level: 1,
    xp: 0,
    xpToNext: xpForLevel(1),
    freePoints: 7,
    attributeRefundCredits: 0,
    paidRefunds: 0,
    attributes: { ...INITIAL_ATTRS },
    stamina: 100,
    mana: 150,
    skipCharges: MAX_SKIP_CHARGES,
    maxSkipCharges: MAX_SKIP_CHARGES,
    gold: 0,
    lastXpGain: 0,
    lastXpGainAt: 0,
    xpGainVersion: 0,
    lastGoldGain: 0,
    lastGoldGainAt: 0,
    goldGainVersion: 0,
    heroConfig: { ...DEFAULT_HERO_CONFIG },

    setHeroConfig: (config) => set((st) => { st.heroConfig = config }),

    optimizePoints: () => set(st => applyAllocation(st, allocatePoints(st, 'optimize'))),
    applyPreset: preset => set(st => applyAllocation(st, allocatePoints(st, preset))),
    spendPoint: attr => set(st => applyAllocation(st, allocatePoints(st, attr))),

    refundPoint: attr => {
      let ok = false
      set(st => {
        const change = refundAttribute(st, attr)
        if (!change) return
        applyAllocation(st, change)
        ok = true
      })
      if (ok) requestCriticalCloudSave()
      return ok
    },

    grantAttributeRefunds: (amount) => set((st) => {
      st.attributeRefundCredits += Math.max(0, Math.floor(amount))
    }),

    resetAttributes: () => set((st) => {
      const spent = Object.values(st.attributes).reduce((sum, value) => sum + value, 0)
      st.attributeRefundCredits = 0
      applyAllocation(st, { attributes: { ...INITIAL_ATTRS }, freePoints: st.freePoints + spent })
    }),

    earnGold: (amount) => {
      set((st) => {
        const now = Date.now()
        st.gold += amount
        st.lastGoldGain = accumulateGainFloat(st.lastGoldGain, st.lastGoldGainAt, amount, now)
        st.lastGoldGainAt = now
        st.goldGainVersion += 1
      })
      useMapStore.getState().recordProgress('goldEarned', amount)
    },

    spendGold: (amount) => {
      let ok = false
      set((st) => { if (st.gold >= amount) { st.gold -= amount; ok = true } })
      return ok
    },

    restoreStamina: (amount, max) => set((st) => {
      st.stamina = Math.min(max, st.stamina + amount)
    }),

    restoreMana: (amount, max) => set((st) => {
      st.mana = Math.min(max, st.mana + amount)
    }),

    consumeMana: (amount) => set((st) => {
      st.mana = Math.max(0, st.mana - amount)
    }),

    gainSkipCharge: () => set((st) => {
      // Hard cap at 3 — also normalizes saves inflated by the old ratchet bug
      st.maxSkipCharges = MAX_SKIP_CHARGES
      st.skipCharges = Math.min(MAX_SKIP_CHARGES, st.skipCharges + 1)
    }),

    gainXp: (amount, xpBonusOverride) => {
      let levelsGained = 0
      let credited = 0
      set((st) => {
        const { actual, ...next } = gainHeroXp(st, amount, xpBonusOverride ?? getHeroDerived(st).xpBonus)
        credited = actual
        levelsGained = next.level - st.level
        if (levelsGained > 0) st.paidRefunds = 0
        Object.assign(st, next)
        const now = Date.now()
        st.lastXpGain = accumulateGainFloat(st.lastXpGain, st.lastXpGainAt, actual, now)
        st.lastXpGainAt = now
        st.xpGainVersion += 1
      })
      const { recordProgress } = useMapStore.getState()
      if (credited > 0) recordProgress('xpEarned', credited)
      if (levelsGained > 0) {
        recordProgress('levelsGained', levelsGained)
        requestCriticalCloudSave()
      }
      return credited
    },

    tickResources: (deltaMs, speed, skipCharges, derivedOverride) => set((st) => {
      Object.assign(st, advanceResources(st, deltaMs, speed, derivedOverride ?? getHeroDerived(st)))
      st.maxSkipCharges = MAX_SKIP_CHARGES
      st.skipCharges = skipCharges
    }),

    consumeSkipCharge: () => set((st) => {
      if (st.skipCharges >= 1) st.skipCharges -= 1
    }),
  })),
  {
    name: SAVE_KEYS.hero,
    version: SAVE_SCHEMA_VERSION,
    storage: gameStorage,
    migrate: migrateSave,
    // Floating labels are presentation state, not a reward to replay on load.
    partialize: ({ lastXpGain, lastXpGainAt, xpGainVersion, lastGoldGain, lastGoldGainAt, goldGainVersion, ...hero }) => hero,
    merge: (saved, current) => {
      const hero = mergeSave(saved, current)
      // Keep valid in-flight thresholds. A missing legacy cost must never inherit
      // level one's 102 XP, trigger an unsolicited level-up or erase banked XP.
      const cost = isPlainRecord(saved) ? saved.xpToNext : undefined
      const xpToNext = typeof cost === 'number' && Number.isFinite(cost) && cost > hero.xp
        ? cost : Math.max(hero.xp + 1, xpForLevel(hero.level))
      return {
        ...hero, xpToNext,
        lastXpGain: 0, lastXpGainAt: 0, xpGainVersion: 0,
        lastGoldGain: 0, lastGoldGainAt: 0, goldGainVersion: 0,
      }
    },
  }
  )
)
