import type { Attributes, DerivedStats } from '../../types/hero.ts'
import type { EquipmentSlots } from '../../types/item.ts'
import type { ActiveBuff, Spell } from '../../types/spell.ts'
import type { EquippedWeapons, WeaponCombatProfile, WeaponProgress, WeaponType } from '../../types/weapon.ts'
import { getDerivedStats } from '../../formulas/derived.ts'
import { getEquipmentBonuses } from '../../formulas/items.ts'
import { getWeaponCombatProfile, getWeaponStatBonuses } from '../../formulas/weapons.ts'
import { applySpellBuffs, getSpellManaCost } from '../../formulas/spells.ts'
import type { PartyNpc, PartySlot } from '../../types/party.ts'
import { npcEffectiveAttributes } from '../../formulas/npcs.ts'
import { addAttributes, ATTRIBUTE_KEYS, INITIAL_ATTRS } from './attributes.ts'

export function followerBonus(level: number, slots: PartySlot[], members: PartyNpc[]) {
  const bonus = { ...INITIAL_ATTRS }
  for (const slot of slots) {
    if (slot.mode !== 'follow' || !slot.memberId) continue
    const member = members.find(npc => npc.id === slot.memberId)
    if (!member) continue
    const attributes = npcEffectiveAttributes(level, member)
    for (const key of ATTRIBUTE_KEYS) bonus[key] += attributes[key] * 0.05
  }
  return bonus
}

export interface HeroSources {
  attributes: Attributes
  level: number
  party: Attributes
  equipment: EquipmentSlots
  weaponProgress: Record<WeaponType, WeaponProgress>
  equippedWeapons: EquippedWeapons
  activeBuffs: ActiveBuff[]
}

// Apply modifiers in game order. Keep the intermediate values so inspection
// reflects actual caps and rounding, not the nominal sum of individual bonuses.
export function resolveHero(sources: HeroSources) {
  const { attributes, level, party, equipment, weaponProgress, equippedWeapons, activeBuffs } = sources
  const partyAttributes = addAttributes(attributes, party)
  const equipBonuses = getEquipmentBonuses(equipment)
  const equipped = getDerivedStats(partyAttributes, equipBonuses, level)
  const weapon = getWeaponStatBonuses(weaponProgress, equippedWeapons)
  const armed = {
    ...equipped,
    atk: equipped.atk + weapon.atk,
    def: equipped.def + weapon.def,
    attackSpeed: Math.max(0.1, equipped.attackSpeed + weapon.attackSpeed),
    critChance: Math.min(0.75, equipped.critChance + weapon.critChance),
    magicDamage: equipped.magicDamage + weapon.magicDamage,
  }
  const derived = applySpellBuffs(armed, activeBuffs)
  return { partyAttributes, equipBonuses, equipped, armed, derived }
}

export function inspectHero(sources: HeroSources) {
  const { attributes, level, weaponProgress, equippedWeapons } = sources
  const result = resolveHero(sources)
  return {
    ...result,
    baseDerived: getDerivedStats(attributes, undefined, level),
    withParty: getDerivedStats(result.partyAttributes, undefined, level),
    totalAttributes: addAttributes(result.partyAttributes, result.equipBonuses.attrBonus),
    weaponProfile: getWeaponCombatProfile(weaponProgress, equippedWeapons),
  }
}

export function battleStats(d: DerivedStats) {
  return {
    atk: d.atk, def: d.def, maxHp: d.maxHp,
    atkSpeed: Math.max(0.1, d.attackSpeed), dodgeChance: d.dodgeChance,
    critChance: Math.min(0.75, d.critChance), critDamage: d.critDamage,
    accuracy: d.accuracy, damageReduction: d.damageReduction,
    resIgnea: d.resIgnea, resGlacial: d.resGlacial,
    resSombria: d.resSombria, resVital: d.resVital,
  }
}

export function marketPrice(base: number, goldEfficiency: number) {
  return Math.max(1, Math.round(base / goldEfficiency))
}

export function spellCosts(spell: Spell, profile: WeaponCombatProfile, firstSlot: string | null,
  { manaEfficiency }: Pick<DerivedStats, 'manaEfficiency'>) {
  const discount = spell.id === firstSlot ? profile.staffSlotOneManaDiscount : 0
  return {
    mana: Math.max(1, Math.round(getSpellManaCost(spell) * (1 - discount) / Math.max(1, manaEfficiency))),
    cooldown: Math.max(1, Math.ceil(spell.cooldown * (1 - profile.staffCooldownReduction))),
  }
}
