import { useState } from 'react'
import { Check, FlaskConical, Sparkles } from 'lucide-react'
import { ItemGlyph } from './ItemGlyph'
import { SpellGlyph } from './SpellGlyph'
import { useInventoryStore } from '../store/inventoryStore'
import { useSpellStore } from '../store/spellStore'
import type { ShortcutProps } from './BattleShortcuts'

function AutoRow({ index, name, icon, detail, enabled, toggle, threshold, change, options, condition }: {
  index: number
  name: string
  icon?: React.ReactNode
  detail?: string
  enabled: boolean
  toggle?: () => void
  threshold: number
  change: (value: number) => void
  options: number[]
  condition?: string
}) {
  return (
    <div className="ii-auto-row" data-enabled={enabled}>
      <div>
        <span>{index + 1}</span>
        <span aria-hidden>{icon}</span>
        <strong>{name}<small>{detail}</small></strong>
        {toggle && (
          <button type="button" aria-label={`Auto: ${name} (${index + 1})`} aria-pressed={enabled} onClick={toggle}>
            {enabled ? <><Check size={15} />Auto</> : 'Manual'}
          </button>
        )}
      </div>
      {enabled && condition && (
        <fieldset>
          <legend>{condition}</legend>
          {options.map(percent => (
            <button key={percent} type="button" aria-pressed={threshold === percent / 100}
              onClick={() => change(percent / 100)}>{percent}%</button>
          ))}
        </fieldset>
      )}
    </div>
  )
}

export default function BattleAutoSettings({ items, spells, autoSlots, isEn, itemsFirst }: ShortcutProps & { itemsFirst?: boolean }) {
  const [showSpells, setShowSpells] = useState(!itemsFirst)
  const configs = useInventoryStore(s => s.consumableAutoSlots)
  const setItem = useInventoryStore(s => s.setConsumableAutoSlot)
  const setSpell = useSpellStore(s => s.setAutoSlot)
  const empty = isEn ? 'Empty' : 'Vazio'

  return (
    <>
      <div className="ii-auto-modes">
        <button type="button" aria-pressed={!showSpells} onClick={() => setShowSpells(false)}>
          <FlaskConical size={17} />{isEn ? 'Items' : 'Itens'}
        </button>
        <button type="button" aria-pressed={showSpells} onClick={() => setShowSpells(true)}>
          <Sparkles size={17} />{isEn ? 'Spells' : 'Magias'}
        </button>
      </div>
      {!showSpells && <p>{isEn ? 'Auto repeats until the stack runs out. Inherited shortcuts use one dose. Turn Auto off and on to repeat.'
        : 'O automático repete até acabar a pilha. Atalhos herdados usam uma dose. Desligue e religue para repetir.'}</p>}
      <div className="ii-auto-list" key={String(showSpells)}>
        {showSpells ? spells.map(({ spell, costs }, i) => {
          const cfg = autoSlots[i] ?? { enabled: false, hpThreshold: 0.7 }
          return (
            <AutoRow key={i} index={i} name={spell?.name ?? empty}
              icon={spell && <SpellGlyph spell={spell} />}
              detail={costs ? `${costs.mana} mana · ${costs.cooldown} ${isEn ? 'turns' : 'turnos'}` : undefined}
              enabled={!!spell && cfg.enabled}
              toggle={spell ? () => setSpell(i, { ...cfg, enabled: !cfg.enabled }) : undefined}
              threshold={cfg.hpThreshold} change={hpThreshold => setSpell(i, { ...cfg, hpThreshold })}
              options={[50, 60, 70, 80, 90, 100]}
              condition={spell?.effect.type === 'heal' ? (isEn ? 'Heal when HP is below' : 'Curar com vida abaixo de') : undefined} />
          )
        }) : items.map(({ item }, i) => {
          const cfg = configs[i] ?? { enabled: false, threshold: 0.35 }
          const effect = item?.effect
          const resource = effect === 'stamina' ? 'Stamina' : effect === 'mana' ? 'Mana'
            : effect === 'physicalDamage' ? (isEn ? 'Enemy HP' : 'Vida inimiga') : undefined
          const start = effect === 'statBuff' || effect === 'enemyDebuff'
          const eligible = !!resource || start || effect === 'shield'
          const percent = Math.round(cfg.threshold * 100)
          const detail = resource ? `${resource} ≤ ${percent}%`
            : effect === 'shield' ? `HP ≤ ${Math.max(65, percent)}%`
            : start ? (isEn ? 'Battle start' : 'Início da batalha')
            : item ? (isEn ? 'Manual only' : 'Somente manual') : undefined
          return (
            <AutoRow key={i} index={i} name={item ? `${isEn ? item.nameEn : item.name} ×${item.qty ?? 1}` : empty}
              icon={item && <ItemGlyph item={item} />} detail={cfg.singleDose ? `${detail} · 1×` : detail} enabled={eligible && cfg.enabled}
              toggle={eligible ? () => setItem(i, { ...cfg, enabled: !cfg.enabled }) : undefined}
              threshold={cfg.threshold} change={threshold => setItem(i, { ...cfg, threshold })}
              options={[25, 35, 50, 70]}
              condition={resource ? `${resource} ${isEn ? 'at or below' : 'igual ou abaixo de'}` : undefined} />
          )
        })}
      </div>
    </>
  )
}
