import { useMemo } from 'react'
import type { Attributes } from '../types/hero'
import { usePartyStore } from '../store/partyStore'
import { ATTRIBUTE_KEYS } from '../modules/hero/attributes'
import { followerBonus } from '../modules/hero/stats'

export function usePartyAttributeBonus(playerLevel: number): Attributes {
  const slots = usePartyStore(s => s.slots)
  const members = usePartyStore(s => s.knownNpcs)
  return useMemo(() => followerBonus(playerLevel, slots, members), [playerLevel, slots, members])
}

export function hasAttributeBonus(bonus: Attributes): boolean {
  return ATTRIBUTE_KEYS.some(key => Math.abs(bonus[key]) > 0.001)
}
