import type { Biome } from '../../types/map.ts'
import type { Quest } from '../../types/quest.ts'
import type { Point } from '../world/grid.ts'

export type QuestEvent = Point & (
  | { type: 'arrival' }
  | { type: 'kill'; monsterType: string; bountyId: string | null; inDungeon: boolean }
)

// Apply one world event to the draft. Payment belongs to the store, after this update.
export function advanceQuests(quests: Quest[], event: QuestEvent, biome: Biome = 'forest'): string[] {
  const completed: string[] = []
  let claimedBounty = false
  for (const quest of quests) {
    if (quest.status !== 'active') continue
    const obj = quest.objective
    // The same coordinates exist on every floor.
    if (obj.type !== 'collection' && (quest.biome ?? 'forest') !== biome) continue
    const { x, y } = event
    if (event.type === 'arrival') {
      if ((obj.type === 'escort' || obj.type === 'delivery') && !obj.reached && obj.targetX === x && obj.targetY === y) {
        obj.reached = true
        completed.push(quest.id)
      }
      continue
    }
    if (obj.type === 'collection') {
      if (obj.monsterType !== null && obj.monsterType !== event.monsterType) continue
      obj.collected = Math.min(obj.required, obj.collected + 1)
      if (obj.collected === obj.required) completed.push(quest.id)
      continue
    }
    if (event.inDungeon) continue
    if (obj.type === 'extermination' && Math.max(Math.abs(x - obj.centerX), Math.abs(y - obj.centerY)) <= obj.radius) {
      obj.killed = Math.min(obj.required, obj.killed + 1)
      if (obj.killed === obj.required) completed.push(quest.id)
    }
    // Older battles may lack an ID. Still require both the location and the target.
    if (obj.type === 'bounty' && !claimedBounty && !obj.defeated
      && (event.bountyId == null || event.bountyId === quest.id)
      && obj.targetX === x && obj.targetY === y && obj.monsterType === event.monsterType) {
      obj.defeated = true
      claimedBounty = true
      completed.push(quest.id)
    }
  }
  return completed
}
