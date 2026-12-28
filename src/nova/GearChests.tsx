import type { CSSProperties, ReactNode } from 'react'
import { chestOpenSeconds } from '../formulas/chests'
import { getItemDisplayName } from '../formulas/items'
import { treasureMaxWeaponTier, WEAPON_MATERIAL_LABELS } from '../formulas/weapons'
import { useHeroStats } from '../lib/heroDerived'
import { useInventoryStore } from '../store/inventoryStore'
import type { TreasureChest } from '../types/item'
import { Picture, Switch } from './GearBag'
import { consumableName, level, number, rarityName } from './gearText'
import { useLastChest } from './lastChest'
import { effectPicture } from './pictures'

const Icon = ({ i }: { i: number }) => <i className="nv-icon" style={{ '--i': i } as CSSProperties} aria-hidden="true" />
const chestName = (chest: TreasureChest, en: boolean) => en ? `${rarityName(chest.rarity, en)} chest ${level(chest.level, en)}`
  : `Baú ${rarityName(chest.rarity, en).toLowerCase()} ${level(chest.level, en)}`
const time = (seconds: number) => seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min${seconds % 60 ? ` ${seconds % 60} s` : ''}`

export default function GearChests({ en }: { en: boolean }) {
  const chests = useInventoryStore(s => s.chests)
  const opening = useInventoryStore(s => s.openingChest)
  const next = useInventoryStore(s => s.autoOpenNextChest)
  const setNext = useInventoryStore(s => s.setAutoOpenNextChest)
  const start = useInventoryStore(s => s.startOpeningChest)
  const { derived } = useHeroStats()
  const seconds = (chest: TreasureChest) => chestOpenSeconds(chest, derived.goldEfficiency, derived.dropChance)

  return <>
    {opening ? <Opening chest={opening} seconds={seconds(opening)} en={en} /> : (
      <div className="ne-opening">
        <Icon i={15} />
        <div>
          <b>{en ? 'Nothing is opening' : 'Nada sendo aberto'}</b>
          <span>{chests.length ? (en ? 'Tap a chest or drag it here.' : 'Toque em um baú ou arraste até aqui.')
            : en ? 'Chests come from the map and from rewards.' : 'Baús aparecem no mapa e nas recompensas.'}</span>
        </div>
      </div>
    )}
    <Switch on={next} title={en ? 'Open the next one automatically' : 'Abrir o próximo sozinho'} onChange={setNext}>
      {en ? 'Starts another chest as soon as one finishes.' : 'Começa outro baú assim que um termina.'}
    </Switch>
    <div className="ne-chests">
      {chests.map(chest => {
        const tier = treasureMaxWeaponTier(chest.level)
        return (
          <button key={chest.id} type="button" data-rarity={chest.rarity} data-drag="chest" data-id={chest.id} disabled={!!opening}
            onClick={() => start(chest.id)}>
            <Icon i={15} />
            <span>
              <b>{chestName(chest, en)}</b>
              <small>{en ? `Takes ${time(seconds(chest))}` : `${time(seconds(chest))} para abrir`}</small>
              <small>{en ? 'Steel' : 'Aço'} {tier > 1 ? `T1 ${en ? 'to' : 'a'} T${tier}` : 'T1'}</small>
            </span>
            <em>× {chest.qty}</em>
          </button>
        )
      })}
      {!chests.length && <p className="ng-empty">{en ? 'No chests stored.' : 'Nenhum baú guardado.'}</p>}
    </div>
    <LastChest en={en} />
  </>
}

function Opening({ chest, seconds, en }: { chest: TreasureChest; seconds: number; en: boolean }) {
  const elapsed = useInventoryStore(s => s.chestProgressMs) / 1000
  const cancel = useInventoryStore(s => s.cancelOpeningChest)
  return (
    <div className="ne-opening" data-rarity={chest.rarity}>
      <Icon i={15} />
      <div>
        <b>{chestName(chest, en)}</b>
        <span>{en ? `${time(Math.max(0, Math.ceil(seconds - elapsed)))} left` : `Faltam ${time(Math.max(0, Math.ceil(seconds - elapsed)))}`}</span>
        <i className="ne-meter"><i style={{ width: `${Math.min(100, 100 * elapsed / seconds)}%` }} /></i>
      </div>
      <button type="button" className="ng-button" onClick={cancel}>{en ? 'Cancel' : 'Cancelar'}</button>
    </div>
  )
}

function LastChest({ en }: { en: boolean }) {
  const last = useLastChest(s => s.last)
  if (!last) return null
  const { loot, lost } = last
  const line = (key: string, picture: ReactNode, text: string) => (
    <li key={key} data-lost={lost.includes(key)}>{picture}
      <span>{text}{lost.includes(key) && (en ? '. Lost, inventory full.' : '. Perdido, inventário cheio.')}</span></li>
  )
  return (
    <section className="ne-last">
      <h3>{en ? 'From the last chest' : 'Do último baú'}</h3>
      <ul>
        {loot.gold > 0 && line('gold', <Icon i={16} />, `${number(loot.gold, en)} ${en ? 'gold' : 'de ouro'}`)}
        {loot.wordSand > 0 && line('sand', <i className="ng-sand" aria-hidden="true" />, `${number(loot.wordSand, en)} ${en ? 'Word Sand' : 'de Areia de Palavra'}`)}
        {loot.items.map(item => line(item.id, <Picture name={item.slot} />, `${getItemDisplayName(item, en)}, ${rarityName(item.rarity, en).toLowerCase()}`))}
        {loot.consumables.map(c => line(c.id, <Picture name={effectPicture(c.effect)} />, `${consumableName(c, en)}, ${rarityName(c.rarity, en).toLowerCase()}`))}
        {loot.materials.map(({ tier, count }, i) => line(`steel${i}`, <Picture name="steel" />, `${WEAPON_MATERIAL_LABELS[en ? 'en' : 'pt']} T${tier} × ${count}`))}
      </ul>
    </section>
  )
}
