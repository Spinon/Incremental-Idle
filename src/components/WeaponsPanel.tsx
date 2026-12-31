import { HeroSprite } from './icons/hero/HeroComposer'
import { useWeaponPreview } from './battle/heroSheets'
import {
  canEquipWeapon,
  countUsableWeaponMaterials,
  getWeaponCombatProfile,
  getWeaponStatBonuses,
  isWeaponAtForgeCap,
  enforceWeaponLoadout,
  weaponMaxLevelForTier,
  normalizeWeaponProgress,
  TWO_HANDED_WEAPONS,
  weaponForgeCost,
  weaponForgeMaterialTier,
  weaponMaterialSpendPlan,
  WEAPON_EFFECT_LABELS,
  WEAPON_LABELS,
  WEAPON_MATERIAL_LABELS,
  WEAPON_MAX_TIER,
  WEAPON_TYPES,
} from '../formulas/weapons'
import { useState } from 'react'
import { Anvil, ChevronRight } from 'lucide-react'
import { GearIcon, Hands } from './InventoryGear'
import type {
  EquippedWeapons,
  WeaponHand,
  WeaponMaterials,
  WeaponProgress,
  WeaponType,
} from '../types/weapon'

function pct(value: number): string {
  return `${(value * 100).toFixed(1).replace(/\.0$/, '')}%`
}

function formatMaterialPlan(plan: Array<{ tier: number; count: number }>): string {
  return plan.map(entry => `${entry.count}x T${entry.tier}`).join(' + ')
}

function weaponEffectText(
  type: WeaponType,
  progress: Record<WeaponType, WeaponProgress>,
  loadout: EquippedWeapons,
  isEn: boolean,
): string {
  const profile = getWeaponCombatProfile(progress, loadout)
  switch (type) {
    case 'sword': return isEn ? `${pct(profile.swordExtraHitChance)} double strike` : `${pct(profile.swordExtraHitChance)} golpe duplo`
    case 'dagger': return isEn ? `${pct(profile.daggerPoisonChance)} poison` : `${pct(profile.daggerPoisonChance)} veneno`
    case 'axe': return isEn ? `${pct(profile.axeBleedChance)} bleed, +${profile.axeBleedPower}/stack` : `${pct(profile.axeBleedChance)} sangramento, +${profile.axeBleedPower}/stack`
    case 'staff': return isEn ? `${pct(profile.staffCooldownReduction)} cooldown, ${pct(profile.staffSlotOneManaDiscount)} slot 1 mana` : `${pct(profile.staffCooldownReduction)} cooldown, ${pct(profile.staffSlotOneManaDiscount)} mana slot 1`
    case 'bow': return isEn ? `${pct(profile.bowMarkChance)} mark` : `${pct(profile.bowMarkChance)} marcar`
    case 'shield': return isEn ? `${pct(profile.shieldBlockChance)} block, ${pct(profile.shieldBlockReduction)} reduction` : `${pct(profile.shieldBlockChance)} block, ${pct(profile.shieldBlockReduction)} redução`
  }
}

function weaponLoadoutText(loadout: EquippedWeapons, isEn: boolean): string {
  const mainLabel = WEAPON_LABELS[loadout.mainHand][isEn ? 'en' : 'pt']
  if (loadout.offHand === loadout.mainHand && TWO_HANDED_WEAPONS.has(loadout.mainHand)) {
    return `${mainLabel} (${isEn ? 'both hands' : 'duas mãos'})`
  }
  return loadout.offHand
    ? `${mainLabel} + ${WEAPON_LABELS[loadout.offHand][isEn ? 'en' : 'pt']}`
    : mainLabel
}

function LoadoutIcons({ value, isEn }: { value: EquippedWeapons; isEn: boolean }) {
  return <span className="gear-pair" role="img" aria-label={weaponLoadoutText(value, isEn)}>
    <GearIcon type={value.mainHand}/>
    {TWO_HANDED_WEAPONS.has(value.mainHand)
      ? (isEn ? 'Both hands' : 'Duas mãos')
      : value.offHand && <> + <GearIcon type={value.offHand}/></>}
  </span>
}

export default function WeaponsPanel({
  initialWeapon,
  progress,
  equipped,
  materials,
  isEn,
  onEquip,
  onForge,
}: {
  initialWeapon?: WeaponType
  progress: Record<WeaponType, WeaponProgress>
  equipped: EquippedWeapons
  materials: WeaponMaterials
  isEn: boolean
  onEquip: (hand: WeaponHand, type: WeaponType) => void
  onForge: (type: WeaponType) => void
}) {
  const weaponProgress = normalizeWeaponProgress(progress)
  const loadout = enforceWeaponLoadout(equipped)
  const statBonuses = getWeaponStatBonuses(weaponProgress, loadout)

  const statChips = [
    statBonuses.atk ? `ATK +${statBonuses.atk}` : null,
    statBonuses.def ? `DEF +${statBonuses.def}` : null,
    statBonuses.attackSpeed ? `${isEn ? 'AtkSpd' : 'Vel. Atk'} ${statBonuses.attackSpeed > 0 ? '+' : ''}${pct(statBonuses.attackSpeed)}` : null,
    statBonuses.critChance ? `${isEn ? 'Crit' : 'Crít'} +${pct(statBonuses.critChance)}` : null,
    statBonuses.magicDamage ? `${isEn ? 'Magic' : 'Mágico'} +${statBonuses.magicDamage}` : null,
  ].filter(Boolean) as string[]

  const [type, setType] = useState(initialWeapon ?? loadout.mainHand)
  useWeaponPreview(type)
  const [chosenHand, setChosenHand] = useState<WeaponHand | null>(null)
  const [forging, setForging] = useState(false)
  const [details, setDetails] = useState(false)
  function select(next: WeaponType) {
    setType(next)
    setChosenHand(null)
    setForging(false)
    setDetails(false)
  }

  const lang = isEn ? 'en' : 'pt'
  const label = WEAPON_LABELS[type][lang]
  const effect = WEAPON_EFFECT_LABELS[type][lang]
  const p = weaponProgress[type]
  const atCap = isWeaponAtForgeCap(p)
  const tier = weaponForgeMaterialTier(p)
  const cost = weaponForgeCost(p)
  const available = countUsableWeaponMaterials(materials, tier)
  const plan = weaponMaterialSpendPlan(materials, tier, cost)
  const higher = plan.filter(entry => entry.tier > tier)
  const stock = Object.entries(materials).filter(([, count]) => count > 0)
    .map(([t, count]) => `T${t} × ${count}`).join(' · ') || '0'
  const forgeable = atCap && p.tier < WEAPON_MAX_TIER
  const canForge = forgeable && available >= cost
  const mainAllowed = canEquipWeapon('mainHand', type, loadout)
  const offAllowed = canEquipWeapon('offHand', type, loadout)
  const blocked = type === 'shield' && TWO_HANDED_WEAPONS.has(loadout.mainHand)
  const chooseHand = mainAllowed && offAllowed
  const hand = chooseHand && chosenHand ? chosenHand
    : offAllowed && (!mainAllowed || type !== loadout.mainHand) ? 'offHand' : 'mainHand'
  const canEquip = (hand === 'mainHand' ? mainAllowed : offAllowed) && loadout[hand] !== type
  const preview = canEquip ? enforceWeaponLoadout({ ...loadout, [hand]: type }) : loadout
  const effectPreview = blocked ? { mainHand: 'sword', offHand: type } as const : preview
  const level = isEn ? 'Lv.' : 'Nv.'
  const xp = (v: number) => v.toLocaleString(isEn ? 'en-US' : 'pt-BR')
  const current = weaponLoadoutText(loadout, isEn)
  const equipText = blocked ? (isEn ? 'Off-hand locked' : 'Secundária ocupada')
    : !canEquip ? (isEn ? 'Equipped' : 'Equipada')
    : hand === 'offHand' ? (isEn ? 'Equip off-hand' : 'Equipar na secundária')
    : chooseHand ? (isEn ? 'Equip main hand' : 'Equipar na principal')
    : (isEn ? 'Equip ' : 'Equipar ') + label.toLowerCase()

  return <div className="gear-layout gear-weapons">
    <div className="gear-side">
      <div className="gear-heading"><h3>{label}</h3>T{p.tier} · {level} {p.level}/{p.maxLevel}</div>
      <div className="gear-scene">{blocked ? <GearIcon type={type}/> : <HeroSprite preview={preview} size={108}/>}<h3>{effect}</h3></div>
      <Hands loadout={loadout} isEn={isEn} onSelect={select}/>
      <small>{isEn ? 'In use' : 'Em uso'} · {current}</small>
    </div>
    <div className="gear-main">
      <div className="gear-heading">
        <h3>{isEn ? 'Weapons' : 'Armas'}</h3>
        <small><Anvil size={16}/> {WEAPON_MATERIAL_LABELS[lang]} {stock}</small>
      </div>
      <div className="gear-weapon-grid">
        {WEAPON_TYPES.map(key => {
          const weapon = weaponProgress[key]
          return <button key={key} onClick={() => select(key)} aria-pressed={key === type}>
            <GearIcon type={key}/>
            <span>{WEAPON_LABELS[key][lang]}<small>T{weapon.tier} · {level} {weapon.level}/{weapon.maxLevel}</small></span>
            <progress aria-label={WEAPON_LABELS[key][lang] + ' XP'} max={weapon.xpToNext}
              value={isWeaponAtForgeCap(weapon) ? weapon.xpToNext : weapon.xp}/>
          </button>
        })}
      </div>
      {forging && forgeable ? <div className="gear-detail gear-forge">
        <div className="gear-heading"><Anvil size={20}/>{isEn ? 'Forge' : 'Forjar'} {label}<b>T{p.tier} → T{p.tier + 1}</b></div>
        <div>
          <div className="gear-row">{isEn ? 'Level cap' : 'Nível máximo'}<b>{p.maxLevel} → {weaponMaxLevelForTier(p.tier + 1)}</b></div>
          <div className="gear-row">{isEn ? 'In stock' : 'Em estoque'}<b>{stock}</b></div>
          <div className="gear-row">{isEn ? 'Steel cost' : 'Custo em aço'}<b>{canForge ? formatMaterialPlan(plan) : `${cost}x T${tier}+`}</b></div>
        </div>
        <p className="gear-note">
          {higher.length > 0 && (isEn
            ? `Higher tier steel instead of T${tier}: ${formatMaterialPlan(higher)}. `
            : `Aço superior no lugar de T${tier}: ${formatMaterialPlan(higher)}. `)}
          {isEn ? `Weapon stays at level ${p.level}.` : `A arma continua no nível ${p.level}.`}
        </p>
        <div className="gear-actions">
          <button onClick={() => setForging(false)}>{isEn ? 'Cancel' : 'Cancelar'}</button>
          <button className="gear-primary" disabled={!canForge} onClick={() => {
            onForge(type)
            setForging(false)
          }}>{isEn ? 'Confirm forge' : 'Confirmar forja'}</button>
        </div>
      </div> : <div className="gear-detail">
        <div className="gear-heading">
          <strong>{label} · {effect}</strong>
          <b>{atCap ? (isEn ? 'Max level' : 'Nível máx.') : `${xp(p.xp)} / ${xp(p.xpToNext)} XP`}</b>
        </div>
        {chooseHand && <div className="gear-hand-choice" role="group" aria-label={isEn ? 'Equip destination' : 'Mão de destino'}>
          <button type="button" aria-pressed={hand === 'mainHand'} onClick={() => setChosenHand('mainHand')}>
            {isEn ? 'Main hand' : 'Mão principal'}
          </button>
          <button type="button" aria-pressed={hand === 'offHand'} onClick={() => setChosenHand('offHand')}>
            {isEn ? 'Off-hand' : 'Mão secundária'}
          </button>
        </div>}
        <div className="gear-preview">
          {!blocked && <div className="gear-model" aria-hidden="true"><HeroSprite preview={preview} size={48}/></div>}
          <LoadoutIcons value={loadout} isEn={isEn}/>
          {(blocked || canEquip) && <ChevronRight size={19}/>}
          {blocked ? <span className="gear-pair gear-loss"><GearIcon type={type}/>{isEn ? 'Unavailable' : 'Indisponível'}</span>
            : canEquip && <LoadoutIcons value={preview} isEn={isEn}/>}
        </div>
        {blocked ? <p className="gear-note">{isEn
          ? 'Both hands are occupied. Equip a sword or dagger in the main hand to use the shield.'
          : 'As duas mãos estão ocupadas. Equipe espada ou adaga na principal para liberar a secundária.'}</p>
          : <p aria-live="polite">{canEquip ? (isEn ? 'After equipping: ' : 'Após equipar: ') + weaponLoadoutText(preview, isEn)
            : (isEn ? 'In use: ' : 'Em uso: ') + current}
            {TWO_HANDED_WEAPONS.has(type) && (isEn ? '. Equip a one-handed weapon to use the shield.' : '. Para usar o escudo, equipe uma arma de uma mão.')}
          </p>}
        {details && <div className="gear-note">
          <p>{label}: {weaponEffectText(type, weaponProgress, effectPreview, isEn)}</p>
          <p>{current}: {statChips.join(' · ')}</p>
          <p>{isEn ? 'Exact steel tier is spent first, then higher tiers.' : 'A forja usa primeiro o aço do grau exato, depois graus superiores.'}</p>
        </div>}
        {(forgeable || details) && <button disabled={!canForge} onClick={() => setForging(true)}>
          <Anvil size={15}/>{p.tier === WEAPON_MAX_TIER ? 'MAX' :
            `${isEn ? 'Forge' : 'Forjar'} T${tier}+ · ${available}/${cost}`}
        </button>}
        <div className="gear-actions">
          <button aria-expanded={details} onClick={() => setDetails(!details)}>{isEn ? 'Details' : 'Detalhes'}</button>
          <button className="gear-primary" disabled={!canEquip} onClick={() => {
            setChosenHand(hand)
            onEquip(hand, type)
          }}>{equipText}</button>
        </div>
      </div>}
    </div>
  </div>
}
