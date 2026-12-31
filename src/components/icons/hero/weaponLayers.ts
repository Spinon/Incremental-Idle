import { enforceWeaponLoadout } from '../../../formulas/weapons.ts'
import type { EquippedWeapons } from '../../../types/weapon.ts'
import type { Sheet } from './batedora.ts'

// Row-major slots in guards.webp.
export const guardSlots = {
  rear: 0, support: 1, body: 2, shield: 3, empty: 4, offSword: 5, offDagger: 6,
  sword: 7, dagger: 8, axe: 9, staff: 10,
}
export type WeaponLayer = keyof typeof guardSlots

// The second slash uses its own far arm until the transition to walking.
// Keep the same layer order and share the resting arm with shield and empty hand.
export function weaponPages(layers: WeaponLayer[], sheet: Sheet): (WeaponLayer | 'dual')[] {
  if ((sheet === 'attack' || sheet === 'bridge') &&
      (layers.includes('offSword') || layers.includes('offDagger'))) {
    return layers.map(layer => layer === 'rear' ? 'dual' : layer)
  }
  return layers
}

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
