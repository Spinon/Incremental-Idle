// Observe the actual offline handler. One worker per request, no persistence.
import '../src/lib/session.worker.ts'
import { useBattleStore } from '../src/store/battleStore.ts'
import { useInventoryStore } from '../src/store/inventoryStore.ts'
import { useSpellStore } from '../src/store/spellStore.ts'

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
  // The log is reset for the next encounter before the session emits settle.
  if (!battle.rewardsClaimed || previous.rewardsClaimed) return
  for (const { weaponEffect } of battle.log) {
    if (weaponEffect) effects[weaponEffect.type]++
  }
  const { level, maxHp, monsterType } = battle.enemy
  rewards.push({ level, maxHp, monsterType })
})

// Registered after session.worker's synchronous message handler (ready/error).
self.addEventListener('message', () => {
  self.postMessage({ type: 'observed', effects, rewards, firstXp, capMs })
})
