import { indexContent } from '../../core/content.ts'
import { ACHIEVEMENTS, type Achievement } from '../../data/achievements.ts'
import { HERO_SKINS } from '../../data/skins.ts'
import type { Cycle, ProgressEvent } from './cycle.ts'

export const ACHIEVEMENT_VERSION = 1
export function createAchievements() {
  return { version: ACHIEVEMENT_VERSION, unlocked: [] as string[], points: 0, lifetimePoints: 0 }
}

type Rewards = ReturnType<typeof createAchievements>
const byId = indexContent(ACHIEVEMENTS)
const skins = indexContent(HERO_SKINS)
const byEvent = new Map<ProgressEvent, Achievement[]>()
for (const entry of ACHIEVEMENTS) {
  for (const { event } of entry.goals) {
    const entries = byEvent.get(event) ?? []
    entries.push(entry)
    byEvent.set(event, entries)
  }
}

export function validAchievements(value: unknown, lifetime: Cycle['lifetime']): value is Rewards {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== 4) return false
  const { version, unlocked, points, lifetimePoints } = value as Rewards
  if (version !== ACHIEVEMENT_VERSION || !Array.isArray(unlocked) || unlocked.length > byId.size
    || !Number.isSafeInteger(points) || points < 0 || points > lifetimePoints) return false
  let earned = 0
  const seen = new Set<string>()
  for (const id of unlocked) {
    const entry = byId.get(id)
    // A journey may have ended, but its achievements must still be possible in the slot history.
    if (!entry || seen.has(id) || entry.goals.some(g => lifetime[g.event] < g.target)) return false
    earned += entry.points
    seen.add(id)
  }
  return lifetimePoints === earned
}

// Replay only proven counters on hydration. During play, visit rules for the changed event only.
export function unlockAchievements(cycle: Cycle, event?: ProgressEvent) {
  const candidates = event ? byEvent.get(event) : ACHIEVEMENTS
  if (!candidates) return
  const rewards = cycle.achievements
  for (const entry of candidates) {
    if (rewards.unlocked.includes(entry.id)) continue
    const counts = cycle[entry.scope]
    if (!entry.goals.every(goal => counts[goal.event] >= goal.target)) continue
    rewards.unlocked.push(entry.id)
    rewards.points += entry.points
    rewards.lifetimePoints += entry.points
  }
}

// Only call within the same transaction that grants a shop item.
export function spendAchievementPoints(rewards: Rewards, cost: number) {
  if (!Number.isSafeInteger(cost) || cost <= 0 || cost > rewards.points) return false
  rewards.points -= cost
  return true
}

export function createCosmetics() {
  return { ownedSkins: [] as string[], skin: null as string | null, title: null as string | null }
}

function hasTitle(rewards: Rewards | undefined, id: string) {
  return !!byId.get(id)?.title && !!rewards?.unlocked.includes(id)
}

export function validCosmetics(value: unknown, rewards?: Rewards): value is Cycle['cosmetics'] {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 3) return false
  const { ownedSkins, skin, title } = value as Cycle['cosmetics']
  if (!Array.isArray(ownedSkins) || ownedSkins.length > skins.size) return false
  const owned = new Set<string>()
  let cost = 0
  for (const id of ownedSkins) {
    const entry = skins.get(id)
    if (!entry || owned.has(id)) return false
    owned.add(id)
    cost += entry.cost
  }
  // Older slots can have spending that predates the shop.
  return cost <= (rewards ? rewards.lifetimePoints - rewards.points : 0)
    && (skin === null || owned.has(skin))
    && (title === null || hasTitle(rewards, title))
}

// Plan the debit and grant together, without modifying the current slot snapshot.
export function buySkin(cycle: Cycle, id: string): Cycle | null {
  const entry = skins.get(id)
  const { cosmetics } = cycle
  if (!entry || cosmetics.ownedSkins.includes(id)) return null
  const achievements = { ...cycle.achievements }
  if (!spendAchievementPoints(achievements, entry.cost)) return null
  return { ...cycle, achievements, cosmetics: { ...cosmetics, ownedSkins: [...cosmetics.ownedSkins, id] } }
}

export function equipSkin(cycle: Cycle, id: string | null): Cycle | null {
  const { cosmetics } = cycle
  if (id === cosmetics.skin || (id !== null && !cosmetics.ownedSkins.includes(id))) return null
  return { ...cycle, cosmetics: { ...cosmetics, skin: id } }
}

export function equipTitle(cycle: Cycle, id: string | null): Cycle | null {
  const { cosmetics } = cycle
  if (id === cosmetics.title || (id !== null && !hasTitle(cycle.achievements, id))) return null
  return { ...cycle, cosmetics: { ...cosmetics, title: id } }
}

// A locked secret exposes neither its trigger nor its prize to the menu.
export function achievementProgress(cycle: Cycle, lang: 'pt' | 'en') {
  return ACHIEVEMENTS.map(entry => {
    const unlocked = cycle.achievements.unlocked.includes(entry.id)
    if (entry.secret && !unlocked) return { hidden: true as const }
    return {
      hidden: false as const, id: entry.id, category: entry.category, unlocked,
      name: entry.name[lang], description: entry.description[lang], points: entry.points,
      title: entry.title?.[lang],
      goals: entry.goals.map(({ event, target }) => ({
        event, target, current: unlocked ? target : Math.min(target, cycle[entry.scope][event]),
      })),
    }
  })
}
