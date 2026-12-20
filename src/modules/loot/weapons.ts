import {
  equippedWeaponTypes,
  isWeaponAtForgeCap,
  normalizeEquippedWeapons,
  normalizeWeaponProgress,
  weaponForgeCost,
  weaponForgeMaterialTier,
  weaponMaterialSpendPlan,
  weaponMaxLevelForTier,
  weaponXpForLevel,
  WEAPON_MAX_TIER,
} from '../../formulas/weapons.ts'
import type { EquippedWeapons, WeaponMaterials, WeaponProgress, WeaponType } from '../../types/weapon.ts'

interface WeaponState {
  weaponProgress: Record<WeaponType, WeaponProgress>
  equippedWeapons: EquippedWeapons
  weaponMaterials: WeaponMaterials
}

export function grantWeaponXp(state: Pick<WeaponState, 'weaponProgress' | 'equippedWeapons'>, amount: number) {
  if (!Number.isFinite(amount) || amount <= 0) return null

  const weaponProgress = normalizeWeaponProgress(state.weaponProgress)
  const equippedWeapons = normalizeEquippedWeapons(state.equippedWeapons)
  const slots = equippedWeaponTypes(equippedWeapons)
  let leveledUp = false

  // Like combat bonuses, XP counts occupied slots, not distinct types.
  // Round each hand separately, even when both advance the same progress.
  for (const [index, type] of slots.entries()) {
    const weapon = weaponProgress[type]
    if (isWeaponAtForgeCap(weapon)) continue
    const share = slots.length === 1 ? 1 : (index === 0 ? 0.75 : 0.55)
    weapon.xp += Math.max(1, Math.round(amount * share))

    while (weapon.xp >= weapon.xpToNext && !isWeaponAtForgeCap(weapon)) {
      weapon.xp -= weapon.xpToNext
      weapon.level += 1
      weapon.xpToNext = weaponXpForLevel(weapon.level, weapon.tier)
      leveledUp = true
    }
    if (isWeaponAtForgeCap(weapon)) weapon.xp = 0
  }
  return { weaponProgress, equippedWeapons, leveledUp }
}

export function forgeWeapon(state: Pick<WeaponState, 'weaponProgress' | 'weaponMaterials'>, type: WeaponType) {
  const weaponProgress = normalizeWeaponProgress(state.weaponProgress)
  const weapon = weaponProgress[type]
  if (!weapon || weapon.tier >= WEAPON_MAX_TIER || !isWeaponAtForgeCap(weapon)) return null

  const cost = weaponForgeCost(weapon)
  const plan = weaponMaterialSpendPlan(state.weaponMaterials, weaponForgeMaterialTier(weapon), cost)
  if (plan.reduce((total, spend) => total + spend.count, 0) !== cost) return null

  const weaponMaterials = { ...state.weaponMaterials }
  for (const { tier, count } of plan) {
    const available = weaponMaterials[tier]
    if (!Number.isSafeInteger(available) || available < count) return null
    weaponMaterials[tier] = available - count
  }
  weapon.tier += 1
  weapon.maxLevel = weaponMaxLevelForTier(weapon.tier)
  weapon.xp = 0
  weapon.xpToNext = weaponXpForLevel(weapon.level, weapon.tier)
  return { weaponProgress, weaponMaterials }
}
