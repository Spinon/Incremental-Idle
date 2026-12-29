import { useMemo } from 'react'
import { followerBonus, inspectHero, resolveHero, type HeroSources } from '../modules/hero/stats'
import { useHeroStore } from '../store/heroStore'
import { useInventoryStore } from '../store/inventoryStore'
import { useSpellStore } from '../store/spellStore'
import { usePartyStore } from '../store/partyStore'
import { usePartyAttributeBonus } from './partyBonuses'

let lastSources: unknown[] | undefined
let lastStats: ReturnType<typeof resolveHero>['derived'] | undefined

export function getHeroDerived(hero: Pick<HeroSources, 'attributes' | 'level'> = useHeroStore.getState()) {
  const { equipment, weaponProgress, equippedWeapons } = useInventoryStore.getState()
  const { slots, knownNpcs } = usePartyStore.getState()
  const activeBuffs = useSpellStore.getState().activeBuffs
  const sources = [hero.level, hero.attributes, slots, knownNpcs, equipment, weaponProgress, equippedWeapons, activeBuffs]
  if (lastStats && lastSources && sources.every((value, i) => value === lastSources![i])) return lastStats
  const stats = resolveHero({
    attributes: hero.attributes, level: hero.level, party: followerBonus(hero.level, slots, knownNpcs),
    equipment, weaponProgress, equippedWeapons, activeBuffs,
  }).derived
  lastSources = sources
  lastStats = stats
  return stats
}

export function useHeroStats() {
  const attributes = useHeroStore(s => s.attributes)
  const level = useHeroStore(s => s.level)
  const equipment = useInventoryStore(s => s.equipment)
  const weaponProgress = useInventoryStore(s => s.weaponProgress)
  const equippedWeapons = useInventoryStore(s => s.equippedWeapons)
  const activeBuffs = useSpellStore(s => s.activeBuffs)
  const party = usePartyAttributeBonus(level)
  return useMemo(() => inspectHero({
    attributes, level, party,
    equipment, weaponProgress, equippedWeapons, activeBuffs,
  }), [attributes, level, party, equipment, weaponProgress, equippedWeapons, activeBuffs])
}
