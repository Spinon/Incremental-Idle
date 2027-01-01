import { lazy, Suspense, useState } from 'react'
import { Droplet, FlaskConical, Settings, Sparkles, X } from 'lucide-react'
import { ItemGlyph } from './ItemGlyph'
import { SpellGlyph } from './SpellGlyph'
import type { useBattleView } from '../hooks/useBattleView'
import DecisionDialog from './DecisionDialog'

const AutoSettings = lazy(() => import('./BattleAutoSettings'))

export type ShortcutProps = Pick<ReturnType<typeof useBattleView>, 'items' | 'spells' | 'autoSlots'> & { isEn: boolean }

type TakeOver = (slot: number) => { label: string; activate(): void } | null

interface Props extends ShortcutProps {
  mana: number
  /** Take over a slot while something is being placed. */
  onSpellSlot?: TakeOver
  onItemSlot?: TakeOver
  /** Opens the automatic use on the items. */
  itemsFirst?: boolean
}

function Cooldown({ turns, total }: { turns: number; total: number }) {
  return (
    <span className="ii-cooldown" aria-hidden>
      <svg viewBox="0 0 40 40" fill="none" strokeWidth="3">
        <circle cx="20" cy="20" r="18" stroke="#ffffff40" />
        <circle cx="20" cy="20" r="18" stroke="#ffcf73" pathLength="1"
          strokeDasharray={`${Math.min(1, turns / Math.max(1, total))} 1`} />
      </svg>
      {turns}t
    </span>
  )
}

export default function BattleShortcuts({ items, spells, autoSlots, mana, isEn, onSpellSlot, onItemSlot, itemsFirst }: Props) {
  const [open, setOpen] = useState(false)
  const config = isEn ? 'Configure auto-cast' : 'Configurar auto-uso'
  const itemLabel = isEn ? 'Items' : 'Itens'
  const spellLabel = isEn ? 'Spells' : 'Magias'
  const close = isEn ? 'Close' : 'Fechar'
  function cooldownLabel(total: number, left: number) {
    return ` · CD ${total} ${isEn ? 'turns' : 'turnos'}${left > 0 ? ` (${left} ${isEn ? 'left' : 'rest.'})` : ''}`
  }

  return (
    <div className="ii-shortcuts">
      <div className="ii-slots">
        <div className="ii-items" role="group" aria-label={itemLabel}>
          <span className="ii-group-label"><FlaskConical size={16} />{itemLabel}</span>
          {items.map(({ item, itemCd, itemFull, itemAuto, activate }, slot) => {
            const place = onItemSlot?.(slot)
            const label = place ? place.label : item
              ? `[${slot + 1}] ${isEn ? item.nameEn : item.name} ×${item.qty ?? 1}${itemFull ? (isEn ? " · Full" : " · Cheio") : ""}${item.cooldownTurns ? cooldownLabel(item.cooldownTurns, itemCd) : ''}`
              : (isEn ? `Quickslot ${slot + 1} (empty)` : `Atalho ${slot + 1} (vazio)`)
            return (
              <button key={slot} type="button" onClick={place ? place.activate : activate} disabled={!place && (!item || itemFull || itemCd > 0)}
                data-rarity={item?.rarity} title={label} aria-label={label + (itemAuto ? ' · Auto' : '')}>
                {item ? <span className="ii-glyph"><ItemGlyph item={item} /></span> : <FlaskConical size={19} />}
                {itemCd > 0 && <Cooldown turns={itemCd} total={item?.cooldownTurns ?? 1} />}
                {item && <span className="ii-supply-count" aria-hidden="true">{(item.qty ?? 1) > 999 ? '999+' : item.qty ?? 1}</span>}
                {itemAuto && <b>A</b>}
              </button>
            )
          })}
        </div>
        <div className="ii-spells" role="group" aria-label={spellLabel}>
          <span className="ii-group-label"><Sparkles size={16} />{spellLabel}</span>
          {spells.map(({ spell, cd, costs, canCast, isAuto, activate }, slot) => {
            const insufficient = !!costs && mana < costs.mana
            const place = onSpellSlot?.(slot)
            const label = place ? place.label : spell && costs
              ? `[${slot + 5}] ${spell.name} - ${costs.mana} mana${cooldownLabel(costs.cooldown, cd)}`
                + (insufficient ? (isEn ? ' · Not enough mana' : ' · Mana insuficiente') : '')
              : (isEn ? `Spell slot ${slot + 1} (empty)` : `Slot de magia ${slot + 1} (vazio)`)
            return (
              <button key={slot} type="button" onClick={place ? place.activate : activate} disabled={!place && !canCast}
                data-rarity={spell?.rarity} title={label} aria-label={label + (spell && isAuto ? ' · Auto' : '')}>
                {spell && costs ? <>
                  <span className="ii-glyph"><SpellGlyph spell={spell} /></span>
                  {cd > 0 && <Cooldown turns={cd} total={costs.cooldown} />}
                  <span className="ii-cost" data-low={insufficient}>
                    <Droplet size={10} fill={insufficient ? 'none' : 'currentColor'} />
                    {costs.mana}{insufficient && '!'}
                  </span>
                  {isAuto && <b>A</b>}
                </> : <Sparkles size={19} />}
              </button>
            )
          })}
        </div>
        <button type="button" className="ii-auto-open" aria-expanded={open} aria-haspopup="dialog"
          aria-label={config} title={config} onClick={() => setOpen(true)}>
          <Settings size={19} />Auto
        </button>
      </div>
      {open && (
        <DecisionDialog className="ii-auto-dialog" titleId="ii-auto-title" onCancel={() => setOpen(false)}>
          <div className="ii-auto-header">
            <Settings size={21} />
            <h2 id="ii-auto-title" tabIndex={-1}>{isEn ? 'Auto-use' : 'Uso automático'}</h2>
            <button type="button" title={close} aria-label={close} onClick={() => setOpen(false)}><X size={19} /></button>
          </div>
          <Suspense fallback={<p role="status">{isEn ? 'Loading...' : 'Carregando...'}</p>}>
            <AutoSettings items={items} spells={spells} autoSlots={autoSlots} isEn={isEn} itemsFirst={itemsFirst} />
          </Suspense>
        </DecisionDialog>
      )}
    </div>
  )
}
