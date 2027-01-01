import { useEffect, useRef, useState } from 'react'
import { HeroSprite } from '../components/icons/hero/HeroComposer'
import { getItemDisplayName } from '../formulas/items'
import { TWO_HANDED_WEAPONS, WEAPON_LABELS } from '../formulas/weapons'
import { useHeroStats } from '../lib/heroDerived'
import { getTargetEquipKey } from '../modules/loot/equipment'
import { useHeroStore } from '../store/heroStore'
import { sellPrice, useInventoryStore } from '../store/inventoryStore'
import { useUIStore } from '../store/uiStore'
import type { EquipmentKey, Item, ItemRarity, ItemStats } from '../types/item'
import type { WeaponHand, WeaponType } from '../types/weapon'
import {
  attributeName, compareStats, itemExtras, itemHint, level, number, RARITIES, RARITY_MARK, rarityName,
  slotName, slotOf, statChange, statName, statPlus, statValue,
} from './gearText'
import { pictureStyle } from './pictures'

type Selection = { item: string } | { worn: EquipmentKey } | null

export const Picture = ({ name }: { name: string }) => <i className="nv-item" style={pictureStyle(name)} aria-hidden="true" />

export function Kind({ rarity, value, en }: { rarity: ItemRarity; value?: number; en: boolean }) {
  return <span className="ng-kind" data-rarity={rarity}><i aria-hidden="true" />{rarityName(rarity, en)}{value !== undefined && `, ${level(value, en)}`}</span>
}

export default function GearBag({ en, bonuses, inMarket, say, onWeapon }: {
  en: boolean; bonuses: boolean; inMarket: boolean; say(notice: string): void; onWeapon(type: WeaponType): void
}) {
  const bag = useInventoryStore(s => s.inventory)
  const worn = useInventoryStore(s => s.equipment)
  const slots = useInventoryStore(s => s.maxSlots)
  const loadout = useInventoryStore(s => s.equippedWeapons)
  const progress = useInventoryStore(s => s.weaponProgress)
  const autoSell = useInventoryStore(s => s.autoSell.enabled)
  const selling = useInventoryStore(s => s.sellMode)
  const marked = useInventoryStore(s => s.selectedForSale)
  const cost = useInventoryStore(s => s.getExpandCost())
  const gold = useHeroStore(s => s.gold)
  const [selected, setSelected] = useState<Selection>(null)
  const [rules, setRules] = useState(false)
  const full = bag.length >= slots
  const store = useInventoryStore.getState

  const chosen = selected && 'item' in selected ? bag.find(item => item.id === selected.item) : undefined
  const wornKey = selected && 'worn' in selected && worn[selected.worn] ? selected.worn : undefined
  const shown = chosen ?? (wornKey && worn[wornKey])

  function equip(id: string, key?: EquipmentKey) {
    store().equipItem(id, key)
    setSelected(null)
  }

  function bodySlot(key: EquipmentKey) {
    const item = worn[key], name = slotName(key, en), fits = !!chosen && chosen.slot === slotOf(key)
    return (
      <button key={key} type="button" className="ne-slot" data-slot={key} data-kind={slotOf(key)} data-target={fits} data-empty={!item}
        data-rarity={item?.rarity} data-drag={item && 'worn'} data-id={key} aria-pressed={wornKey === key}
        title={item ? itemHint(item, null, name, en) : `${name}\n${en ? 'Empty' : 'Vazio'}`}
        aria-label={`${name}: ${item ? `${getItemDisplayName(item, en)}, ${rarityName(item.rarity, en)}, ${level(item.level, en)}` : en ? 'empty' : 'vazio'}`}
        onClick={() => {
          if (fits) equip(chosen.id, key)
          else setSelected(item && wornKey !== key ? { worn: key } : null)
        }}>
        <Picture name={slotOf(key)} />
        {item && <em aria-hidden="true">{RARITY_MARK[item.rarity]}</em>}
      </button>
    )
  }

  function handSlot(hand: WeaponHand) {
    const type = loadout[hand]
    const place = TWO_HANDED_WEAPONS.has(loadout.mainHand) ? (en ? 'Both hands' : 'Duas mãos')
      : hand === 'mainHand' ? (en ? 'Main hand' : 'Mão principal') : (en ? 'Off-hand' : 'Mão secundária')
    const name = type ? WEAPON_LABELS[type][en ? 'en' : 'pt'] : en ? 'Empty' : 'Vazia'
    const grade = type ? `, T${progress[type].tier}, ${level(progress[type].level, en)}` : ''
    return (
      <button type="button" className="ne-slot" data-hand={hand} title={`${name}\n${place}${grade}`} aria-label={`${place}: ${name}${grade}`}
        onClick={() => onWeapon(type ?? loadout.mainHand)}>{type && <Picture name={type} />}</button>
    )
  }

  return <>
    {!selling && <div className="ne-body">
      <div>{(['head', 'shoulder', 'chest', 'gloves'] as const).map(bodySlot)}</div>
      <div>
        <div className="ne-hero" aria-hidden="true"><HeroSprite size={150} /></div>
        <div>{(['acc1', 'acc2', 'acc3'] as const).map(bodySlot)}</div>
      </div>
      <div>{(['legs', 'feet'] as const).map(bodySlot)}{handSlot('mainHand')}{handSlot('offHand')}</div>
    </div>}
    {bonuses && !selling && <Bonuses en={en} />}
    <div className="ne-line">
      <h3>{en ? 'Bag' : 'Mochila'} <span data-bad={full}>{bag.length} / {slots}</span></h3>
      {!selling && <button type="button" className="ng-button" data-buy disabled={gold < cost} onClick={() => {
        useHeroStore.getState().spendGold(cost)
        store().expandSlots()
      }}>{en ? `+6 slots for ${number(cost, en)}` : `+6 vagas por ${number(cost, en)}`}<i className="nv-icon" style={{ '--i': 16 } as React.CSSProperties} role="img" aria-label={en ? 'gold' : 'de ouro'} /></button>}
    </div>
    {!selling && <div className="ne-tools">
      <button type="button" className="ng-button" title={en ? 'Puts the best item in each place.' : 'Põe a melhor peça em cada lugar.'} onClick={() => {
        store().optimizeEquipment()
        const now = store().equipment
        const swaps = (Object.keys(now) as EquipmentKey[]).filter(key => now[key]?.id !== worn[key]?.id).length
        setSelected(null)
        say(swaps ? `${en ? 'Items swapped' : 'Peças trocadas'}: ${swaps}` : en ? 'You already wear the best items.' : 'Você já usa as melhores peças.')
      }}>{en ? 'Optimize' : 'Otimizar'}</button>
      <button type="button" className="ng-button" aria-expanded={rules} onClick={() => setRules(!rules)}>
        {en ? 'Auto-sell' : 'Auto-venda'}{autoSell && (en ? ' on' : ' ligada')}
      </button>
      <button type="button" className="ng-button" aria-disabled={!inMarket}
        title={inMarket ? undefined : en ? 'Only at the market' : 'Somente no mercado'} onClick={() => {
          if (!inMarket) return say(en ? 'You can only sell at the market.' : 'Você só vende no mercado.')
          useUIStore.getState().pauseSceneAuto()
          setSelected(null)
          store().setSellMode(true)
        }}>{en ? 'Sell' : 'Vender'}</button>
    </div>}
    {rules && !selling && <AutoSellRules en={en} />}
    <div className="ne-bag">
      {bag.map(item => {
        const on = selling ? marked.includes(item.id) : chosen === item
        return (
          <button key={item.id} type="button" className="ne-slot" data-rarity={item.rarity} data-item={item.id}
            data-drag={selling ? undefined : 'item'} data-id={item.id} data-fits={item.slot} aria-pressed={on}
            title={itemHint(item, worn[getTargetEquipKey(item, worn)] ?? null, slotName(getTargetEquipKey(item, worn), en), en)}
            aria-label={`${getItemDisplayName(item, en)}, ${rarityName(item.rarity, en)}, ${level(item.level, en)}`}
            onClick={() => selling ? store().toggleSellSelection(item.id) : setSelected(on ? null : { item: item.id })}>
            <Picture name={item.slot} />
            <em aria-hidden="true">{RARITY_MARK[item.rarity]}</em>
            <small aria-hidden="true">{item.level}</small>
            {selling && on && <b className="ne-mark" aria-hidden="true" />}
          </button>
        )
      })}
      {Array.from({ length: Math.max(0, slots - bag.length) }, (_, i) => <span key={i} className="ne-slot" aria-hidden="true" />)}
    </div>
    {selling ? <SaleBar en={en} bag={bag} marked={marked} />
      : shown ? <ItemSheet key={shown.id} item={shown} worn={!!wornKey} slot={wornKey ?? getTargetEquipKey(shown, worn)} full={full} en={en}
          current={wornKey ? null : worn[getTargetEquipKey(shown, worn)] ?? null}
          onUse={() => {
            if (!wornKey) return equip(shown.id)
            store().unequipSlot(wornKey)
            setSelected(null)
          }}
          onDiscard={() => { store().dropItem(shown.id); setSelected(null) }} />
      : <p className="ng-empty">{bag.length ? (en ? 'Tap an item to view and compare, or drag it onto the body.' : 'Toque em uma peça para ver e comparar, ou arraste até o corpo.')
        : en ? 'No items yet.' : 'Nenhum item ainda.'}</p>}
  </>
}

function Bonuses({ en }: { en: boolean }) {
  const { equipBonuses: { attrBonus, ...stats } } = useHeroStats()
  const rows = [
    ...(Object.entries(stats) as [keyof ItemStats, number][]).filter(([, value]) => value).map(([stat, value]) => [statName(stat, en), statPlus(stat, value, en)]),
    ...Object.entries(attrBonus).map(([key, value]) => [attributeName(key, en), `+${value}`]),
  ]
  return (
    <section className="ne-bonuses" aria-label={en ? 'Gear bonuses' : 'Bônus do equipamento'}>
      <h3>{en ? 'Gear bonuses' : 'Bônus do equipamento'}</h3>
      {rows.length ? <dl>{rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
        : <p>{en ? 'Nothing equipped.' : 'Nenhuma peça em uso.'}</p>}
    </section>
  )
}

function ItemSheet({ item, current, worn, slot, full, en, onUse, onDiscard }: {
  item: Item; current: Item | null; worn: boolean; slot: EquipmentKey; full: boolean; en: boolean; onUse(): void; onDiscard(): void
}) {
  const [details, setDetails] = useState(false)
  const root = useRef<HTMLElement>(null)
  const where = slotName(slot, en), inUse = en ? 'Equipped' : 'Em uso'
  useEffect(() => { root.current?.scrollIntoView({ block: 'nearest' }) }, [details])

  const card = (piece: Item, place: string) => (
    <div className="ne-card" data-rarity={piece.rarity}>
      <Picture name={piece.slot} />
      <div>
        <small>{place}</small>
        <b>{getItemDisplayName(piece, en)}</b>
        <Kind rarity={piece.rarity} value={piece.level} en={en} />
        {itemExtras(piece, en).map(text => <span key={text}>{text}</span>)}
      </div>
    </div>
  )

  return (
    <section className="ne-detail" ref={root} aria-label={getItemDisplayName(item, en)}>
      <div className="ne-cards">
        {current && card(current, inUse)}
        {card(item, worn ? inUse : en ? 'In bag' : 'Na mochila')}
      </div>
      <table className="ne-stats">
        <thead><tr>
          <th>{en ? 'Attribute' : 'Atributo'}</th>
          {current && <th>{en ? 'Current' : 'Atual'}</th>}
          <th>{worn ? (en ? 'Current' : 'Atual') : en ? 'New' : 'Novo'}</th>
          {current && <th>{en ? 'Diff.' : 'Dif.'}</th>}
        </tr></thead>
        <tbody>{compareStats(current, item).map(({ stat, before, after, change }) => (
          <tr key={stat}>
            <th scope="row">{statName(stat, en)}</th>
            {current && <td>{statValue(stat, before, en)}</td>}
            <td>{statValue(stat, after, en)}</td>
            {current && <td data-good={change > 0} data-bad={change < 0}>{change ? statChange(stat, change, en) : '='}</td>}
          </tr>
        ))}</tbody>
      </table>
      {worn && full && <p>{en ? 'Bag full. Free a slot to remove this item, or swap it with one in your bag.'
        : 'Mochila cheia. Libere uma vaga para retirar a peça, ou troque por outra da mochila.'}</p>}
      {details && <div className="ne-line">
        <span>{en ? `${where}. Worth ${number(sellPrice(item), en)} gold at the market.`
          : `${where}. Vale ${number(sellPrice(item), en)} de ouro no mercado.`}</span>
        <button type="button" className="ng-button" onClick={onDiscard}>{en ? 'Drop' : 'Descartar'}</button>
      </div>}
      <div className="ne-actions">
        {!worn && <button type="button" className="ng-button" aria-expanded={details} onClick={() => setDetails(!details)}>{en ? 'Details' : 'Detalhes'}</button>}
        <button type="button" className="ng-button" data-strong disabled={worn && full} onClick={onUse}>
          {worn ? (en ? 'Remove' : 'Retirar') : `${en ? 'Equip' : 'Equipar'}: ${where.toLowerCase()}`}
        </button>
      </div>
    </section>
  )
}

function SaleBar({ en, bag, marked }: { en: boolean; bag: Item[]; marked: string[] }) {
  const items = bag.filter(item => marked.includes(item.id)), count = items.length
  const total = items.reduce((sum, item) => sum + sellPrice(item), 0)
  const back = () => useUIStore.getState().setActiveTab('battle')
  return (
    <div className="ng-bar">
      <p role="status">{!count ? (en ? 'Tap items to mark them.' : 'Toque nas peças para marcar.')
        : en ? `${count} ${count === 1 ? 'item' : 'items'} marked` : `${count} ${count === 1 ? 'peça marcada' : 'peças marcadas'}`}</p>
      <button type="button" className="ng-button" onClick={() => { useInventoryStore.getState().setSellMode(false); back() }}>
        {en ? 'Cancel' : 'Cancelar'}
      </button>
      <button type="button" className="ng-button" data-strong disabled={!count} onClick={() => {
        const earned = useInventoryStore.getState().confirmSale()
        if (earned <= 0) return
        useHeroStore.getState().earnGold(earned)
        back()
      }}>{en ? `Sell for ${number(total, en)}` : `Vender por ${number(total, en)}`}</button>
    </div>
  )
}

export function Switch({ on, disabled, title, children, onChange }: {
  on: boolean; disabled?: boolean; title: string; children: string; onChange(on: boolean): void
}) {
  return (
    <button type="button" role="switch" className="ne-switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)}>
      <i aria-hidden="true" /><span><b>{title}</b>{children}</span>
    </button>
  )
}

function AutoSellRules({ en }: { en: boolean }) {
  const rules = useInventoryStore(s => s.autoSell)
  const set = useInventoryStore(s => s.setAutoSell)
  return (
    <div className="ne-rules">
      <Switch on={rules.enabled} title={en ? 'Auto-sell' : 'Auto-venda'} onChange={enabled => set({ enabled })}>
        {en ? 'On entering the market, sells everything that matches the filters.' : 'Vende ao entrar no mercado tudo o que passar pelos filtros.'}
      </Switch>
      <div className="ng-chips" role="group" aria-label={en ? 'Rarities' : 'Raridades'}>
        {RARITIES.map(rarity => {
          const on = rules.rarities.includes(rarity)
          return <button key={rarity} type="button" aria-pressed={on} data-rarity={rarity}
            onClick={() => set({ rarities: on ? rules.rarities.filter(other => other !== rarity) : [...rules.rarities, rarity] })}>{rarityName(rarity, en)}</button>
        })}
      </div>
      <label className="ne-level">
        {en ? 'Max level' : 'Nível máximo'}
        <input type="number" min={0} inputMode="numeric" value={rules.maxLevel}
          onChange={event => set({ maxLevel: Math.max(0, parseInt(event.target.value, 10) || 0) })} />
        {rules.maxLevel === 0 && <span>{en ? '0 means any level' : '0 vale para qualquer nível'}</span>}
      </label>
      <Switch on={rules.overflow === true} disabled={!rules.enabled} title={en ? 'Sell when the bag is full' : 'Vender com a mochila cheia'}
        onChange={overflow => set({ overflow })}>
        {en ? 'Sells one item that matches the filters to make room for another. Keeps upgrades and what you marked for sale.'
          : 'Vende uma peça que passe pelos filtros para receber outra. Preserva melhorias e o que você marcou para vender.'}
      </Switch>
    </div>
  )
}
