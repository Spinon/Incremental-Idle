import { HERO_SKINS } from '../../data/skins.ts'
import { WEAPON_ATTACKS } from '../../formulas/weapons.ts'
import type { EquippedWeapons, WeaponAttack } from '../../types/weapon.ts'

export type RangedAnimation = Extract<WeaponAttack, { kind: 'ranged' }>['animation']
// The staff is braced closer to the torso. Insets are visual only, sampled
// from the silhouettes at contact in the reference 212 px arena.
export type Guard = { x: number; y: number; inset?: Record<string, number> }
export const guards: Record<RangedAnimation, Guard> = {
  casting: { x: 18, y: -62, inset: {
    wolf: 8, giant_spider: 9, slime: 6, goblin: 18, demon: 18, bandit: 18,
    scorpion: 18, sand_serpent: 18, mummy: 18, vulture: 18,
  } },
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
  reactions?: boolean
  appearance: ReturnType<typeof battleAppearance>
  target: string
  action: 'idle' | 'swing' | 'recover' | 'finish' | 'walk'
  speed: number
  encounter: number
}
