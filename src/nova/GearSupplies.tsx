import { useDeferredValue, useState } from 'react'
import { useConsumableById as consume } from '../lib/consumables'
import { useBattleStore } from '../store/battleStore'
import { MAX_CONSUMABLES, useInventoryStore } from '../store/inventoryStore'
import { useSpellStore } from '../store/spellStore'
import type { Consumable, ConsumableEffect, ItemRarity } from '../types/item'
import Chips from './Chips'
import { fold } from './fold'
import { Kind, Picture } from './GearBag'
import { CONSUMABLE_EFFECTS, consumableLine, consumableName, consumableWait, effectName, FIGHT_ONLY, RARITIES, rarityName } from './gearText'
import { effectPicture } from './pictures'
import { stopPlacing, usePlacing } from './placing'
import { turns } from './spellLines'

export default function GearSupplies({ en }: { en: boolean }) {
  const supplies = useInventoryStore(s => s.consumables)
  const belt = useInventoryStore(s => s.quickslots)
  const assign = useInventoryStore(s => s.assignQuickslot)
  const cooldowns = useSpellStore(s => s.cooldowns)
  const idle = useBattleStore(s => s.phase === 'empty' || s.phase === 'over')
  const { itemId, itemSlot } = usePlacing()
  const [query, setQuery] = useState('')
  const [effect, setEffect] = useState<ConsumableEffect | 'all'>('all')
  const [rarity, setRarity] = useState<ItemRarity | 'all'>('all')
  const [open, setOpen] = useState(false)

  const needle = fold(useDeferredValue(query).trim())
  const found = supplies.filter(c => !needle || fold([c.name, c.nameEn, consumableName(c, en), consumableLine(c, en),
    effectName(c.effect, en), rarityName(c.rarity, en)].join(' ')).includes(needle))
  const byEffect = (c: Consumable) => effect === 'all' || c.effect === effect
  const byRarity = (c: Consumable) => rarity === 'all' || c.rarity === rarity
  const shown = found.filter(c => byEffect(c) && byRarity(c))
  const filters = Number(effect !== 'all') + Number(rarity !== 'all')
  // Automatic use may spend the item while it is on its way to the belt.
  const placing = itemId ? supplies.find(c => c.id === itemId) : undefined

  function place(c: Consumable) {
    if (placing === c) return stopPlacing()
    if (itemSlot === null) return usePlacing.setState({ itemId: c.id })
    assign(itemSlot, c.id)
    stopPlacing()
  }

  if (!supplies.length) return <p className="ng-empty">{en ? 'No consumables. Buy some at the market or open chests.'
    : 'Sem consumíveis. Compre no mercado ou abra baús.'}</p>

  return <>
    {(placing || itemSlot !== null) && (
      <div className="ng-placing" role="status">
        {placing && <Picture name={effectPicture(placing.effect)} />}
        <div>
          <b>{placing ? consumableName(placing, en) : en ? `Choose the item for shortcut ${itemSlot! + 1}` : `Escolha o item do atalho ${itemSlot! + 1}`}</b>
          {placing && <span>{en ? 'Tap one of the first four belt slots.' : 'Toque em um dos quatro primeiros espaços do cinto.'}</span>}
        </div>
        <div className="ng-stack">
          {placing && belt.includes(placing.id) && <button type="button" className="ng-button" onClick={() => {
            assign(belt.indexOf(placing.id), null)
            stopPlacing()
          }}>{en ? 'Remove from belt' : 'Tirar do cinto'}</button>}
          <button type="button" className="ng-button" onClick={stopPlacing}>{en ? 'Cancel' : 'Cancelar'}</button>
        </div>
      </div>
    )}
    <div className="ng-search">
      <input type="search" value={query} onChange={event => setQuery(event.target.value)} autoComplete="off"
        placeholder={en ? 'Name or effect...' : 'Nome ou efeito...'} aria-label={en ? 'Search consumables' : 'Buscar consumíveis'} />
      <button type="button" className="ng-button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {en ? 'Filters' : 'Filtros'}{filters > 0 && ` (${filters})`}
      </button>
    </div>
    <div className="ng-filters" data-open={open}>
      <Chips<ConsumableEffect, Consumable> label={en ? 'Effect' : 'Efeito'} all={en ? 'All' : 'Todos'} value={effect} onChange={setEffect}
        entries={found.filter(byRarity)} options={CONSUMABLE_EFFECTS.map(id => [id, effectName(id, en)])} read={c => c.effect} />
      <Chips<ItemRarity, Consumable> label={en ? 'Rarity' : 'Raridade'} all={en ? 'All' : 'Todas'} value={rarity} onChange={setRarity}
        entries={found.filter(byEffect)} options={RARITIES.map(id => [id, rarityName(id, en)])} read={c => c.rarity} rarity />
    </div>
    <div className="ng-count">
      {query.trim() || filters ? <>
        <span role="status">{shown.length} {en ? 'of' : 'de'} {supplies.length} {en ? 'items' : 'itens'}</span>
        <button type="button" className="ng-button" onClick={() => { setQuery(''); setEffect('all'); setRarity('all') }}>{en ? 'Clear' : 'Limpar'}</button>
      </> : <>
        <span>{supplies.length} {en ? 'of' : 'de'} {MAX_CONSUMABLES} {en ? 'items' : 'itens'}</span>
        <button type="button" className="ng-button" aria-haspopup="dialog"
          onClick={() => document.querySelector<HTMLButtonElement>('.nv-belt .ii-auto-open')?.click()}>{en ? 'Auto-use' : 'Uso automático'}</button>
      </>}
    </div>
    {shown.length === 0 && <p className="ng-empty">{en ? 'No consumables match these filters.' : 'Nenhum consumível encontrado com esses filtros.'}</p>}
    <div>
      {shown.map(c => {
        const wait = consumableWait(c, cooldowns), late = FIGHT_ONLY.has(c.effect) && idle
        const active = placing === c, slot = belt.indexOf(c.id) + 1, name = consumableName(c, en)
        const why = wait ? (en ? `Ready in ${turns(wait, en)}` : `Pronto em ${turns(wait, en)}`)
          : late ? (en ? 'Can only be used in battle' : 'Só pode ser usado durante a luta') : ''
        return (
          <article key={c.id} className="ng-spell ne-supply" data-supply={c.id} data-active={active}>
            <span data-drag="supply" data-id={c.id}><Picture name={effectPicture(c.effect)} /></span>
            <div>
              <h3>{name}</h3>
              <Kind rarity={c.rarity} value={c.level} en={en} />
              <p>{consumableLine(c, en)}.{!!c.cooldownTurns && (en ? ` ${c.cooldownTurns}-turn cooldown.` : ` Recarga de ${turns(c.cooldownTurns, en)}.`)}
                {why && <strong id={`why-${c.id}`}> {why}.</strong>}</p>
            </div>
            <div className="ng-stack">
              <button type="button" className="ng-button" data-strong disabled={!!why} aria-label={`${en ? 'Use' : 'Usar'} ${name}`}
                aria-describedby={why ? `why-${c.id}` : undefined} onClick={() => consume(c.id)}>{en ? 'Use' : 'Usar'}</button>
              <button type="button" className="ng-button" aria-pressed={active} onClick={() => place(c)}>
                {active ? (en ? 'Cancel' : 'Cancelar') : itemSlot !== null ? (en ? 'Put here' : 'Colocar')
                  : slot ? `${en ? 'Shortcut' : 'Atalho'} ${slot}` : en ? 'Assign' : 'Atribuir'}
              </button>
            </div>
          </article>
        )
      })}
    </div>
  </>
}
