import { enforceWeaponLoadout } from '../../../formulas/weapons.ts'
import type { EquippedWeapons } from '../../../types/weapon.ts'

// Row-major slots in guards.webp. Animated pages use the same layer names.
export const guardSlots = {
  rear: 0, support: 1, body: 2, shield: 3, empty: 4, offSword: 5, offDagger: 6,
  sword: 7, dagger: 8, axe: 9, staff: 10,
}
export type WeaponLayer = keyof typeof guardSlots

// The far arm passes behind the torso. The near glove covers the grip.
// Archery has its own two-handed rig and independent projectile.
export function weaponLayers(hands: EquippedWeapons): WeaponLayer[] {
  const { mainHand, offHand } = enforceWeaponLoadout(hands)
  if (mainHand === 'bow') return []
  if (mainHand === 'axe' || mainHand === 'staff') return ['support', 'body', mainHand]
  const off = offHand === 'dagger' ? 'offDagger' : offHand === 'sword' ? 'offSword'
    : offHand === null ? 'empty' : 'shield'
  return ['rear', 'body', off, mainHand === 'dagger' ? 'dagger' : 'sword']
}
