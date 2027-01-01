// Observe the actual offline handler. One worker per request, no persistence.
import '../src/lib/session.worker.ts'
import { useBattleStore } from '../src/store/battleStore.ts'
import { useInventoryStore } from '../src/store/inventoryStore.ts'
import { useSpellStore } from '../src/store/spellStore.ts'
import { useMapStore } from '../src/store/mapStore.ts'
import { useHeroStore } from '../src/store/heroStore.ts'
import { getHeroDerived } from '../src/lib/heroDerived.ts'
import { getMaxDeck } from '../src/formulas/derived.ts'
import { validPlacements } from '../src/modules/world/grid.ts'
import { autoTileLimit } from '../src/modules/world/exploration.ts'

const visits = []
const route = { deaths: 0, markets: 0, rejected: 0, firstFullMs: null, firstLevelMs: null,
  opened: 0, placed: 0, lastPlacementMs: 0, redVisits: 0 }
useHeroStore.subscribe((current, previous) => {
  if (current.level > previous.level && previous.level > 1) {
    route.firstLevelMs ??= useSpellStore.getState().progression.nowMs
  }
})
const { addItem } = useInventoryStore.getState()
// Forward each real attempt once. Rejected drops leave no store transition to observe.
useInventoryStore.setState({
  addItem(item) {
    const accepted = addItem(item)
    if (!accepted) route.rejected++
    return accepted
  },
})
useMapStore.subscribe((current, previous) => {
  if (current.pendingXp > previous.pendingXp) visits.push(current.pendingXp - previous.pendingXp)
  if (current.scene === 'market' && previous.scene !== 'market') route.markets++
  if (current.scene === 'redTower' && previous.scene !== 'redTower') route.redVisits++
  if (current.tilesPlaced > previous.tilesPlaced) {
    route.placed += current.tilesPlaced - previous.tilesPlaced
    route.lastPlacementMs = useSpellStore.getState().progression.nowMs
  }
})
useInventoryStore.subscribe(({ inventory, maxSlots, openingChest }, previous) => {
  if (!openingChest && previous.openingChest) route.opened++
  if (inventory.length === maxSlots) route.firstFullMs ??= useSpellStore.getState().progression?.nowMs
})
const effects = { axe: 0, sword: 0, dagger: 0 }
const rewards = []
const firstXp = {}
const capMs = {}
useInventoryStore.subscribe(({ weaponProgress }, previous) => {
  if (!rewards.length || weaponProgress === previous.weaponProgress) return
  for (const type of Object.keys(effects)) {
    const weapon = weaponProgress[type]
    if (rewards.length === 1) firstXp[type] ??= weapon.xp
    if (weapon.level === weapon.maxLevel) capMs[type] ??= useSpellStore.getState().progression.nowMs
  }
})
useBattleStore.subscribe((battle, previous) => {
  if (battle.defeatSnapshot && !previous.defeatSnapshot) route.deaths++
  // The log is reset for the next encounter before the session emits settle.
  if (!battle.rewardsClaimed || previous.rewardsClaimed) return
  for (const { weaponEffect } of battle.log) {
    if (weaponEffect) effects[weaponEffect.type] = (effects[weaponEffect.type] ?? 0) + 1
  }
  const { level, maxHp, monsterType } = battle.enemy
  rewards.push({ level, maxHp, monsterType, bonus: previous.encounterReward?.xp ?? 0 })
})

// Registered after session.worker's synchronous message handler (ready/error).
self.addEventListener('message', () => {
  const map = useMapStore.getState()
  const level = useHeroStore.getState().level
  const limit = autoTileLimit(level, map.autoLevelGap)
  const eligible = map.deck.filter(t => limit === undefined || t.level <= limit)
  const capped = map.deck.length >= getMaxDeck(getHeroDerived().vision)
  const blockedByLevel = limit !== undefined && capped && map.canAutoPlace()
    && validPlacements(map.grid, eligible).next().done
  self.postMessage({ type: 'observed', visits, effects, rewards, firstXp, capMs, route: { ...route, blockedByLevel } })
})
