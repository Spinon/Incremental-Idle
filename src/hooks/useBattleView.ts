import { useActiveInterruption } from './activeInterruption'
import monsterClips from '../assets/monsters/clips.json'
import { battleAppearance, type HeroMotion } from '../components/battle/appearance'
import { useMapStore } from '../store/mapStore'
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useBattleStore } from '../store/battleStore'
import { useHeroStore } from '../store/heroStore'
import { useInventoryStore } from '../store/inventoryStore'
import { useSpellStore, getKnownWordIds, getPlayerSpells } from '../store/spellStore'
import { useHeroStats } from '../lib/heroDerived'
import { useConsumableById as consume, useFullResources } from '../lib/consumables'
import { spellCosts } from '../modules/hero/stats'
import { canTargetSpell } from '../modules/fight/combat'

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
function subscribeMotion(notify: () => void) {
  reduced.addEventListener('change', notify)
  document.addEventListener('visibilitychange', notify)
  return () => {
    reduced.removeEventListener('change', notify)
    document.removeEventListener('visibilitychange', notify)
  }
}
const allowMotion = () => !reduced.matches && !document.hidden

// Both renderers read the same fight. Ignore the persisted clock's quiet ticks.
export function useBattleView() {
  const store = useBattleStore(useShallow(s => ({
    player: s.player, enemy: s.enemy, phase: s.phase, winner: s.winner, attacker: s.attacker,
    trialActive: !!s.trial, log: s.log, speed: s.speed, turn: s.turn, hitLanded: s.hitLanded, skipAnim: s.skipAnim,
    encounterId: s.encounterId, comboSize: s.comboSize, hitsLeft: s.hitsLeft, enemyBase: s.enemyBase,
    enemyStatuses: s.enemyStatuses, heroStatuses: s.heroStatuses, enemyBleedPower: s.enemyBleedPower,
  })))
  const mana = useHeroStore(s => s.mana)
  const { derived: derivedStats, weaponProfile } = useHeroStats()
  const consumables = useInventoryStore(s => s.consumables)
  const quickslots = useInventoryStore(s => s.quickslots)
  const consumableAutoSlots = useInventoryStore(s => s.consumableAutoSlots)
  const earned = useSpellStore(s => s.earnedWordIds)
  const bits = useSpellStore(s => s.wordBits)
  const crafted = useSpellStore(s => s.craftedSpellIds)
  const spellSlots = useSpellStore(s => s.spellSlots)
  const cooldowns = useSpellStore(s => s.cooldowns)
  const autoSlots = useSpellStore(s => s.autoSlots)
  const cast = useSpellStore(s => s.castSpell)
  const available = useMemo(() => getPlayerSpells(getKnownWordIds(earned, bits), crafted), [earned, bits, crafted])

  const full = useFullResources(derivedStats)
  const items = quickslots.map((id, slot) => {
    const item = id ? consumables.find(c => c.id === id) : null
    const itemCd = item && (item.cooldownTurns ?? 0) > 0 ? cooldowns['consumable_cd_' + item.effect] ?? 0 : 0
    return { item, itemCd, itemFull: !!item && full(item.effect), itemAuto: !!(item && consumableAutoSlots[slot]?.enabled),
      activate: () => { if (item && !itemCd) consume(item.id) } }
  })
  const spells = spellSlots.map((id, slot) => {
    const spell = id ? available.find(s => s.id === id) : null
    const cd = id ? cooldowns[id] ?? 0 : 0
    const costs = spell && spellCosts(spell, weaponProfile, spellSlots[0], derivedStats)
    const canCast = !!(spell && costs && mana >= costs.mana && cd === 0 && canTargetSpell(store, spell.effect.type))
    return { spell, cd, costs, canCast, isAuto: autoSlots[slot]?.enabled ?? false,
      activate: () => { if (canCast && spell) cast(spell.id) } }
  })

  const interrupted = useActiveInterruption()
  const motion = useSyncExternalStore(subscribeMotion, allowMotion) && !interrupted
  const attacking = motion && store.speed > 0 && store.phase === 'attacking'
  const playerTurn = store.attacker === 'player'
  const loadout = useInventoryStore(s => s.equippedWeapons)
  const skin = useMapStore(s => s.cycle.cosmetics.skin)
  const appearance = battleAppearance(skin, loadout)
  const ranged = appearance.attack.kind === 'ranged'
  const animate = motion && !store.skipAnim && !store.trialActive
  const heroMotion: HeroMotion | undefined = ranged || animate ? {
    reactions: animate, appearance, target: store.enemy.monsterType ?? '',
    speed: animate ? store.speed : 0, encounter: store.encounterId,
    action: !animate ? 'idle' : store.phase === 'attacking' && playerTurn ? (store.hitLanded ? 'recover' : 'swing')
      : store.phase === 'over' && store.winner === 'player' ? (playerTurn && store.hitLanded ? 'finish' : 'walk')
      : 'idle',
  } : undefined
  return { store, mana, derivedStats, items, spells, autoSlots, motion, heroMotion,
    isPlayerAttacking: attacking && playerTurn && !ranged,
    // SpriteSlot encounters (including the Guardian) keep their original CSS lunge.
    slotAttacking: attacking && store.attacker === 'enemy'
      && !Object.prototype.hasOwnProperty.call(monsterClips, store.enemy.monsterType ?? ''),
    enemyMotion: animate ? {
      speed: store.speed, encounter: store.encounterId,
      guard: appearance.guard,
      attacking: store.attacker === 'enemy' && (store.phase === 'attacking'
        || (store.phase === 'over' && store.winner === 'enemy' && store.hitLanded)),
      hit: store.attacker === 'enemy' && store.hitLanded, finishing: store.phase === 'over',
    } : undefined }
}

export type BattleView = ReturnType<typeof useBattleView>['store']

type Log = ReturnType<typeof useBattleStore.getState>['log']

// Logs are newest first and can be capped. Length alone misses new hits at the cap.
// Starting at the current head avoids replaying history when a panel reopens.
export function useNewHits(log: Log, skipped: boolean, render: (entries: Log) => void) {
  const head = useRef(log[0])
  useEffect(() => {
    const previous = head.current
    head.current = log[0]
    if (skipped || !log.length || previous === log[0]) return
    const index = log.indexOf(previous)
    render(log.slice(0, index < 0 ? 8 : Math.min(index, 8)).reverse())
  }, [log, skipped, render])
}

export function useFloatExpiry(duration: number) {
  const timers = useRef(new Set<number>())
  useEffect(() => {
    const active = timers.current
    return () => {
      active.forEach(id => window.clearTimeout(id))
      active.clear()
    }
  }, [])
  return (expire: () => void) => {
    const timer = window.setTimeout(() => {
      timers.current.delete(timer)
      expire()
    }, duration)
    timers.current.add(timer)
  }
}
