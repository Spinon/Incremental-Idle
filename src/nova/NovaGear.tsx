import { useWeaponGuards } from '../components/battle/heroSheets'
import { useEffect, useRef, useState } from 'react'
import { useMapStore } from '../store/mapStore'
import { useInventoryStore } from '../store/inventoryStore'
import { useSettingsStore } from '../store/settingsStore'
import { useUIStore } from '../store/uiStore'
import type { EquipmentKey } from '../types/item'
import type { WeaponType } from '../types/weapon'
import GearBag from './GearBag'
import GearChests from './GearChests'
import GearSupplies from './GearSupplies'
import GearWeapons from './GearWeapons'
import { stopPlacing } from './placing'
import { useSheetDrag } from './useSheetDrag'
import './grimoire.css'
import './gear.css'

const TABS = {
  bag: ['Mochila', 'Bag'], weapons: ['Armas e forja', 'Weapons & forge'],
  supplies: ['Consumíveis', 'Consumables'], chests: ['Baús', 'Chests'],
} as const
type Tab = keyof typeof TABS

const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]

/** Bag, weapons, consumables and chests in one sheet. Notices and rooms still open them through the tab and the page. */
export default function NovaGear() {
  useWeaponGuards()
  const en = useSettingsStore(s => s.lang === 'en')
  const page = useUIStore(s => s.inventoryPage)
  const tab: Tab = useUIStore(s => s.activeTab) === 'consumables' ? 'supplies' : page === 'hero' ? 'bag' : page
  const inMarket = useMapStore(s => s.scene === 'market')
  const opening = useInventoryStore(s => !!s.openingChest)
  const [bonuses, setBonuses] = useState(false)
  const [weapon, setWeapon] = useState<WeaponType>()
  const [notice, setNotice] = useState('')
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => { root.current?.closest('.nv-sheet')?.scrollTo({ top: 0 }) }, [tab])
  useEffect(() => {
    if (!notice) return
    const id = window.setTimeout(() => setNotice(''), 4000)
    return () => window.clearTimeout(id)
  }, [notice])

  function open(next: Tab) {
    const ui = useUIStore.getState()
    ui.setActiveTab(next === 'supplies' ? 'consumables' : 'equips')
    if (next !== 'supplies') ui.setInventoryPage(next)
    setNotice('')
  }

  useSheetDrag(root, {
    targetsOf({ dataset: { drag, fits } }) {
      if (drag === 'item') return all('.ne-body [data-slot]').filter(el => el.dataset.kind === fits)
      return all(drag === 'worn' ? '.ne-bag' : drag === 'supply' ? '.nv-belt .ii-items button' : '.ne-opening')
    },
    drop({ dataset }, target) {
      const bag = useInventoryStore.getState(), id = dataset.id!
      if (dataset.drag === 'item') bag.equipItem(id, target.dataset.slot as EquipmentKey)
      else if (dataset.drag === 'chest') bag.startOpeningChest(id)
      else if (dataset.drag === 'supply') {
        bag.assignQuickslot([...target.parentElement!.querySelectorAll('button')].indexOf(target as HTMLButtonElement), id)
        stopPlacing()
      } else if (bag.inventory.length < bag.maxSlots) bag.unequipSlot(id as EquipmentKey)
      else setNotice(en ? 'Bag full. Free a slot or swap it with another item.' : 'Mochila cheia. Libere uma vaga ou troque por outra peça.')
    },
  })

  return (
    <div className="ng ne" ref={root}>
      <header>
        <h2>{en ? 'Gear' : 'Equipamento'}</h2>
        <div>
          {inMarket && <button type="button" className="ng-button" onClick={() => useUIStore.getState().setActiveTab('battle')}>
            {en ? 'To market' : 'Ao mercado'}
          </button>}
          {tab === 'bag' && <button type="button" className="ng-button" aria-expanded={bonuses} onClick={() => setBonuses(!bonuses)}
            title={en ? 'The sum of everything you wear.' : 'A soma de tudo o que você veste.'}>{en ? 'Bonuses' : 'Bônus'}</button>}
        </div>
      </header>
      <div className="ng-tabs" role="group" aria-label={en ? 'Gear' : 'Equipamento'}>
        {(Object.keys(TABS) as Tab[]).map(id => (
          <button key={id} type="button" data-tab={id} aria-pressed={tab === id} onClick={() => open(id)}>
            {TABS[id][en ? 1 : 0]}
            {id === 'chests' && opening && <i className="ne-dot" role="img" aria-label={en ? 'opening' : 'abrindo'} />}
          </button>
        ))}
      </div>
      {notice && <p className="ne-notice" role="status">{notice}</p>}
      {tab === 'bag' && <GearBag en={en} bonuses={bonuses} inMarket={inMarket} say={setNotice}
        onWeapon={type => { setWeapon(type); open('weapons') }} />}
      {tab === 'weapons' && <GearWeapons key={weapon} en={en} first={weapon} />}
      {tab === 'supplies' && <GearSupplies en={en} />}
      {tab === 'chests' && <GearChests en={en} />}
    </div>
  )
}
