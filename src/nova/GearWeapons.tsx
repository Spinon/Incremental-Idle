import { HeroSprite } from '../components/icons/hero/HeroComposer'
import { useWeaponPreview } from '../components/battle/heroSheets'
import { useEffect, useRef, useState } from 'react'
import {
  canEquipWeapon, countUsableWeaponMaterials, enforceWeaponLoadout, getWeaponCombatProfile, getWeaponStatBonuses, isWeaponAtForgeCap,
  normalizeWeaponProgress, TWO_HANDED_WEAPONS, WEAPON_LABELS, WEAPON_MATERIAL_LABELS, WEAPON_MAX_TIER, WEAPON_TYPES,
  weaponForgeCost, weaponForgeMaterialTier, weaponMaterialSpendPlan, weaponMaxLevelForTier,
} from '../formulas/weapons'
import { useInventoryStore } from '../store/inventoryStore'
import type { EquippedWeapons, WeaponHand, WeaponProgress, WeaponType } from '../types/weapon'
import { Picture } from './GearBag'
import { level, number, percent, steelList, steelStock } from './gearText'

type Progress = Record<WeaponType, WeaponProgress>

function effectText(type: WeaponType, progress: Progress, loadout: EquippedWeapons, en: boolean) {
  const p = getWeaponCombatProfile(progress, loadout), pct = (value: number) => percent(value, en)
  switch (type) {
    case 'sword': return en ? `${pct(p.swordExtraHitChance)} double strike chance` : `${pct(p.swordExtraHitChance)} de chance de golpe duplo`
    case 'dagger': return en ? `${pct(p.daggerPoisonChance)} poison chance` : `${pct(p.daggerPoisonChance)} de chance de envenenar`
    case 'axe': return en ? `${pct(p.axeBleedChance)} bleed chance, +${p.axeBleedPower} per stack`
      : `${pct(p.axeBleedChance)} de chance de sangramento, +${p.axeBleedPower} por acúmulo`
    case 'staff': return en ? `Cooldowns ${pct(p.staffCooldownReduction)} shorter and ${pct(p.staffSlotOneManaDiscount)} less mana on slot 1`
      : `Recarga ${pct(p.staffCooldownReduction)} menor e ${pct(p.staffSlotOneManaDiscount)} menos mana no espaço 1`
    case 'bow': return en ? `${pct(p.bowMarkChance)} mark chance` : `${pct(p.bowMarkChance)} de chance de marcar`
    case 'shield': return en ? `${pct(p.shieldBlockChance)} block chance, with ${pct(p.shieldBlockReduction)} reduction`
      : `${pct(p.shieldBlockChance)} de chance de bloquear, com ${pct(p.shieldBlockReduction)} de redução`
  }
}

function bonusText(progress: Progress, loadout: EquippedWeapons, en: boolean) {
  const b = getWeaponStatBonuses(progress, loadout)
  return [
    b.atk && `${en ? 'attack' : 'ataque'} +${b.atk}`,
    b.def && `${en ? 'defense' : 'defesa'} +${b.def}`,
    b.attackSpeed && `${en ? 'attack speed' : 'velocidade de ataque'} ${b.attackSpeed > 0 ? '+' : ''}${percent(b.attackSpeed, en)}`,
    b.critChance && `${en ? 'critical chance' : 'chance crítica'} +${percent(b.critChance, en)}`,
    b.magicDamage && `${en ? 'magic damage' : 'dano mágico'} +${b.magicDamage}`,
  ].filter(Boolean).join(', ')
}

const name = (type: WeaponType, en: boolean) => WEAPON_LABELS[type][en ? 'en' : 'pt']

function loadoutText({ mainHand, offHand }: EquippedWeapons, en: boolean) {
  if (TWO_HANDED_WEAPONS.has(mainHand)) return `${name(mainHand, en)} (${en ? 'both hands' : 'duas mãos'})`.toLowerCase()
  return (offHand ? `${name(mainHand, en)} ${en ? 'and' : 'e'} ${name(offHand, en)}` : name(mainHand, en)).toLowerCase()
}

const Pair = ({ mainHand, offHand }: EquippedWeapons) => (
  <span className="ne-pair" aria-hidden="true">
    <Picture name={mainHand} />{!TWO_HANDED_WEAPONS.has(mainHand) && offHand && <Picture name={offHand} />}
  </span>
)

export default function GearWeapons({ en, first }: { en: boolean; first?: WeaponType }) {
  const progress = normalizeWeaponProgress(useInventoryStore(s => s.weaponProgress))
  const loadout = enforceWeaponLoadout(useInventoryStore(s => s.equippedWeapons))
  const materials = useInventoryStore(s => s.weaponMaterials)
  const equip = useInventoryStore(s => s.equipWeapon)
  const forge = useInventoryStore(s => s.forgeWeapon)
  const [type, setType] = useState(first ?? loadout.mainHand)
  useWeaponPreview(type)
  const [picked, setPicked] = useState<WeaponHand | null>(null)
  const [forging, setForging] = useState(false)
  const detail = useRef<HTMLElement>(null)
  const seen = useRef(false)

  // Choosing a weapon brings its sheet into view; opening the tab does not move anything.
  useEffect(() => {
    if (seen.current) detail.current?.scrollIntoView({ block: 'nearest' })
    seen.current = true
  }, [type, forging])

  const p = progress[type], both = TWO_HANDED_WEAPONS.has(loadout.mainHand)
  const atCap = isWeaponAtForgeCap(p), atTop = p.tier >= WEAPON_MAX_TIER
  const steelTier = weaponForgeMaterialTier(p), cost = weaponForgeCost(p), have = countUsableWeaponMaterials(materials, steelTier)
  const plan = weaponMaterialSpendPlan(materials, steelTier, cost), higher = plan.filter(({ tier }) => tier > steelTier)
  const stock = steelStock(materials)
  const forgeable = atCap && !atTop, canForge = forgeable && have >= cost

  const main = canEquipWeapon('mainHand', type, loadout), off = canEquipWeapon('offHand', type, loadout)
  const blocked = type === 'shield' && both, choice = main && off
  const hand: WeaponHand = choice && picked ? picked : off && (!main || type !== loadout.mainHand) ? 'offHand' : 'mainHand'
  const swaps = (hand === 'mainHand' ? main : off) && loadout[hand] !== type
  const after = swaps ? enforceWeaponLoadout({ ...loadout, [hand]: type }) : loadout

  const place = (key: WeaponType) => loadout.mainHand === key && both ? (en ? 'Both hands' : 'Duas mãos')
    : [loadout.mainHand === key && (en ? 'Main' : 'Principal'), loadout.offHand === key && (en ? 'Off-hand' : 'Secundária')]
      .filter(Boolean).join(en ? ' and ' : ' e ')

  return <>
    <div className="ne-steel">
      <Picture name="steel" /><span>{WEAPON_MATERIAL_LABELS[en ? 'en' : 'pt']}</span>
      {stock.length ? stock.map(({ tier, count }) => <b key={tier}>T{tier} × {count}</b>) : <b>0</b>}
    </div>
    <div className="ne-weapons">
      {WEAPON_TYPES.map(key => {
        const weapon = progress[key], share = isWeaponAtForgeCap(weapon) ? 1 : weapon.xp / Math.max(1, weapon.xpToNext)
        return (
          <button key={key} type="button" data-weapon={key} aria-pressed={key === type} onClick={() => {
            setType(key)
            setPicked(null)
            setForging(false)
          }}>
            <Picture name={key} />
            <span><b>{name(key, en)}</b><small>T{weapon.tier}, {level(weapon.level, en)}/{weapon.maxLevel}</small></span>
            <i className="nv-meter"><i style={{ width: `${100 * Math.min(1, share)}%` }} /></i>
            {place(key) && <em>{place(key)}</em>}
          </button>
        )
      })}
    </div>
    <section className="ne-detail" ref={detail} aria-label={name(type, en)}>
      <div className="ne-card">
        {blocked ? <Picture name={type} /> : <div className="ne-model" aria-hidden="true"><HeroSprite size={61} preview={after} /></div>}
        <div>
          <b>{name(type, en)} T{p.tier}</b>
          <span>{effectText(type, progress, blocked ? { mainHand: 'sword', offHand: 'shield' } : after, en)}.</span>
          <small>{atCap ? `${en ? 'Max level for this tier' : 'Nível máximo do grau'}: ${p.level}`
            : en ? `Level ${p.level} of ${p.maxLevel}, ${number(p.xp, en)} / ${number(p.xpToNext, en)} XP`
              : `Nível ${p.level} de ${p.maxLevel}, ${number(p.xp, en)} / ${number(p.xpToNext, en)} de XP`}</small>
        </div>
      </div>
      {forging && forgeable ? <div className="ne-forge">
        <h3>{en ? 'Forge' : 'Forjar'} {name(type, en).toLowerCase()}: T{p.tier} {en ? 'to' : 'para'} T{p.tier + 1}</h3>
        <dl>
          <div><dt>{en ? 'Level cap' : 'Nível máximo'}</dt><dd>{p.maxLevel} → {weaponMaxLevelForTier(p.tier + 1)}</dd></div>
          <div><dt>{en ? 'Steel cost' : 'Custo em aço'}</dt><dd>{canForge ? steelList(plan, en)
            : en ? `${cost} T${steelTier} or higher` : `${cost} de T${steelTier} ou maior`}</dd></div>
          <div><dt>{en ? 'In stock' : 'Em estoque'}</dt><dd>{steelList(stock, en) || 0}</dd></div>
        </dl>
        <p>{higher.length > 0 && (en ? `Uses higher steel in place of T${steelTier}: ${steelList(higher, en)}. `
          : `Vai usar aço superior no lugar de T${steelTier}: ${steelList(higher, en)}. `)}
          {en ? `The weapon stays at level ${p.level}.` : `A arma continua no nível ${p.level}.`}</p>
        <div className="ne-actions">
          <button type="button" className="ng-button" onClick={() => setForging(false)}>{en ? 'Cancel' : 'Cancelar'}</button>
          <button type="button" className="ng-button" data-strong disabled={!canForge} onClick={() => {
            forge(type)
            setForging(false)
          }}>{en ? 'Confirm forge' : 'Confirmar forja'}</button>
        </div>
      </div> : <>
        {choice && <div className="ng-chips" role="group" aria-label={en ? 'Equip destination' : 'Mão de destino'}>
          <button type="button" aria-pressed={hand === 'mainHand'} onClick={() => setPicked('mainHand')}>{en ? 'Main hand' : 'Mão principal'}</button>
          <button type="button" aria-pressed={hand === 'offHand'} onClick={() => setPicked('offHand')}>{en ? 'Off-hand' : 'Mão secundária'}</button>
        </div>}
        <div className="ne-swap">
          <Pair {...loadout} />{swaps && <><b aria-hidden="true">→</b><Pair {...after} /></>}
          <p aria-live="polite">
            {blocked ? (en ? 'Both hands are busy. Equip a sword or dagger in the main hand to use the shield.'
              : 'As duas mãos estão ocupadas. Equipe espada ou adaga na principal para usar o escudo.')
              : `${swaps ? (en ? 'After equipping' : 'Fica com') : en ? 'In use' : 'Em uso'}${en || !swaps ? ',' : ''} ${loadoutText(after, en)}: ${bonusText(progress, after, en)}.`}
            {!blocked && TWO_HANDED_WEAPONS.has(type) && (en ? ' To use the shield, equip a one-handed weapon.' : ' Para usar o escudo, equipe uma arma de uma mão.')}
          </p>
        </div>
        <p className="ne-soft">{atTop ? (en ? 'This weapon is already at the top tier.' : 'Esta arma já está no grau máximo.') : <>
          {!atCap && (en ? `The forge opens at level ${p.maxLevel}. ` : `A forja abre no nível ${p.maxLevel}. `)}
          {en ? `Uses T${steelTier} steel first, then higher tiers.` : `Usa primeiro o aço T${steelTier}, depois graus superiores.`}
        </>}</p>
        <div className="ne-actions">
          <button type="button" className="ng-button" disabled={!canForge} onClick={() => setForging(true)}>
            {atTop ? (en ? 'Top tier' : 'Grau máximo') : `${en ? 'Forge' : 'Forjar'} T${p.tier + 1}: ${en ? 'steel' : 'aço'} ${have}/${cost}`}
          </button>
          <button type="button" className="ng-button" data-strong disabled={!swaps} onClick={() => {
            setPicked(hand)
            equip(hand, type)
          }}>
            {blocked ? (en ? 'Off-hand busy' : 'Secundária ocupada') : !swaps ? (en ? 'In use' : 'Em uso')
              : hand === 'offHand' ? (en ? 'Equip off-hand' : 'Equipar na secundária')
              : choice ? (en ? 'Equip main hand' : 'Equipar na principal')
              : `${en ? 'Equip' : 'Equipar'} ${name(type, en).toLowerCase()}`}
          </button>
        </div>
      </>}
    </section>
  </>
}
