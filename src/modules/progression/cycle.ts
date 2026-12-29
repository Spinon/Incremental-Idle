import { createAchievements, createCosmetics, unlockAchievements, validAchievements, validCosmetics } from './achievements.ts'

// These are observed totals, never estimates reconstructed from a legacy map.
function counters() {
  return {
    tilesPlaced: 0, tilesExplored: 0, dungeonTilesPlaced: 0, dungeonTilesExplored: 0,
    victories: 0, bossesDefeated: 0, defeats: 0, escapes: 0,
    explorerVictories: 0, explorerDefeats: 0,
    questsCompleted: 0, chestsOpened: 0, spellsCreated: 0,
    xpEarned: 0, goldEarned: 0, levelsGained: 0,
    redTowersCleared: 0, redTowersBlocked: 0,
    journeysEnded: 0, manualResets: 0, stuckResets: 0,
  }
}

type Counters = ReturnType<typeof counters>
type Counter = keyof Counters
export type ProgressEvent = Exclude<Counter, 'journeysEnded' | 'manualResets' | 'stuckResets'>
export type JourneyEnd = 'manual' | 'stuck' | 'defeat'
export const CYCLE_VERSION = 1

export function createCycle() {
  return {
    version: CYCLE_VERSION, remorts: 0,
    journey: counters(), existence: counters(), lifetime: counters(),
    achievements: createAchievements(),
    cosmetics: createCosmetics(),
  }
}

export type Cycle = ReturnType<typeof createCycle>
type SavedCycle = Omit<Cycle, 'achievements' | 'cosmetics'> & Partial<Pick<Cycle, 'achievements' | 'cosmetics'>>
const keys = Object.keys(counters()) as Counter[]
const total = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

function validCounters(value: unknown): value is Counters {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const data = value as Counters
  return Object.keys(data).length === keys.length && keys.every(key => total(data[key]))
    && data.bossesDefeated <= data.victories
    && data.dungeonTilesPlaced <= data.tilesPlaced && data.dungeonTilesExplored <= data.tilesExplored
    && data.manualResets <= data.journeysEnded && data.stuckResets <= data.journeysEnded
}

export function validCycle(value: unknown): value is SavedCycle {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const { version, remorts, journey, existence, lifetime, achievements, cosmetics } = value as SavedCycle
  const hasRewards = 'achievements' in value
  const hasCosmetics = 'cosmetics' in value
  return Object.keys(value).length === 5 + Number(hasRewards) + Number(hasCosmetics)
    && version === CYCLE_VERSION && total(remorts)
    && validCounters(journey) && validCounters(existence) && validCounters(lifetime)
    && journey.journeysEnded === 0 && remorts <= lifetime.journeysEnded
    && keys.every(key => journey[key] <= existence[key] && existence[key] <= lifetime[key])
    && (!hasRewards || validAchievements(achievements, lifetime))
    && (!hasCosmetics || validCosmetics(cosmetics, achievements))
}

// Hydration may revisit an old slot or add new catalog entries. Never mutate the source snapshot.
export function restoreCycle(saved?: SavedCycle): Cycle {
  if (!saved) return createCycle()
  const achievements = saved.achievements
    ? { ...saved.achievements, unlocked: [...saved.achievements.unlocked] }
    : createAchievements()
  const cosmetics = saved.cosmetics
    ? { ...saved.cosmetics, ownedSkins: [...saved.cosmetics.ownedSkins] }
    : createCosmetics()
  const cycle = { ...saved, achievements, cosmetics }
  unlockAchievements(cycle)
  return cycle
}

// Canonical order across JSON round trips. An empty cycle is equivalent to a legacy save.
export function cycleRevision(value: unknown): string {
  if (!validCycle(value) || !keys.some(key => value.lifetime[key])) return ''
  const history = JSON.stringify([value.version, value.remorts,
    ...[value.journey, value.existence, value.lifetime].map(scope => keys.map(key => scope[key]))])
  const rewards = value.achievements
  if (!rewards?.unlocked.length) return history
  const revision = history + ':ach:' + JSON.stringify([rewards.version, [...rewards.unlocked].sort(), rewards.points, rewards.lifetimePoints])
  const cosmetics = value.cosmetics
  if (!cosmetics || (!cosmetics.ownedSkins.length && cosmetics.title === null)) return revision
  return revision + ':cos:' + JSON.stringify([[...cosmetics.ownedSkins].sort(), cosmetics.skin, cosmetics.title])
}

function increment(data: Counters, key: Counter, amount = 1) {
  data[key] = Math.min(Number.MAX_SAFE_INTEGER, data[key] + amount)
}

// Mutate only an Immer draft or a worker-owned session. No listeners or event replay.
export function recordProgress(cycle: Cycle, key: ProgressEvent, amount = 1) {
  if (!(amount > 0) || !Number.isFinite(amount) || !Number.isInteger(amount)) return
  increment(cycle.journey, key, amount)
  increment(cycle.existence, key, amount)
  increment(cycle.lifetime, key, amount)
  unlockAchievements(cycle, key)
}

export function endJourney(cycle: Cycle, reason: JourneyEnd) {
  // Defeat is counted on arrival at home, even if the game closes during the timer.
  for (const scope of [cycle.existence, cycle.lifetime]) {
    increment(scope, 'journeysEnded')
    if (reason === 'manual') increment(scope, 'manualResets')
    if (reason === 'stuck') increment(scope, 'stuckResets')
  }
  cycle.journey = counters()
}

// Reserved for the future confirmed Remort transaction. Death is not a Remort.
export function endExistence(cycle: Cycle) {
  increment(cycle.lifetime, 'journeysEnded')
  cycle.remorts = Math.min(Number.MAX_SAFE_INTEGER, cycle.remorts + 1)
  cycle.existence = counters()
  cycle.journey = counters()
}
