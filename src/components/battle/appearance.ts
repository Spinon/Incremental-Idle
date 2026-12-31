import { HERO_SKINS } from '../../data/skins.ts'
import { WEAPON_ATTACKS } from '../../formulas/weapons.ts'
import type { EquippedWeapons, WeaponAttack } from '../../types/weapon.ts'

export type RangedAnimation = Extract<WeaponAttack, { kind: 'ranged' }>['animation']
export const guards: Record<RangedAnimation, { x: number; y: number }> = {
  casting: { x: 18, y: -62 },
  archery: { x: 38, y: -51 },
}

// Existing skins are dyes over one shared set of poses. Keep this selection
// independent of the weapon, the saved hero configuration and derived stats.
export function battleAppearance(skin: string | null, hands: EquippedWeapons) {
  const dye = HERO_SKINS.find(item => item.id === skin)?.id ?? null
  const attack: WeaponAttack = WEAPON_ATTACKS[hands.mainHand] ?? WEAPON_ATTACKS.sword
  return { dye, hands, attack, guard: attack.kind === 'ranged' ? guards[attack.animation] : undefined }
}

export type HeroMotion = {
  appearance: ReturnType<typeof battleAppearance>
  target: string
  action: 'idle' | 'swing' | 'recover' | 'finish' | 'walk'
  speed: number
  encounter: number
}
