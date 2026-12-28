import type { CSSProperties } from 'react'
import BattleShortcuts from '../components/BattleShortcuts'
import { useBattleView } from '../hooks/useBattleView'
import { useT } from '../i18n/useT'
import { useHeroStore } from '../store/heroStore'
import { useSettingsStore } from '../store/settingsStore'

const formats = { pt: new Intl.NumberFormat('pt-BR'), en: new Intl.NumberFormat('en') }
const compact = {
  pt: new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumSignificantDigits: 4 }),
  en: new Intl.NumberFormat('en', { notation: 'compact', maximumSignificantDigits: 4 }),
}

function Bar({ kind, label, value, max, note }: {
  kind: string; label: string; value: number; max: number; note?: string
}) {
  const lang = useSettingsStore(s => s.lang)
  const now = Math.max(0, Math.floor(value))
  const text = `${formats[lang].format(now)} / ${formats[lang].format(Math.round(max))}`
  return (
    <div className="nv-bar" data-kind={kind} title={`${label}: ${text}${note ? ` (${note})` : ''}`} role="meter" aria-label={label}
      aria-valuemin={0} aria-valuemax={Math.max(1, max)} aria-valuenow={Math.min(now, Math.max(1, max))} aria-valuetext={text}>
      <i style={{ width: `${Math.min(100, now / Math.max(1, max) * 100)}%` }} />
      <span>{text}</span>
      {note && <small>{note}</small>}
    </div>
  )
}

/** Always in sight: portrait, health, mana, stamina, XP, shortcuts and gold. */
export default function NovaBelt({ onPortrait }: { onPortrait(): void }) {
  const { store, mana, derivedStats, items, spells, autoSlots } = useBattleView()
  const t = useT()
  const lang = useSettingsStore(s => s.lang)
  const en = lang === 'en'
  const level = useHeroStore(s => s.level)
  const free = useHeroStore(s => s.freePoints)
  const stamina = useHeroStore(s => s.stamina)
  const xp = useHeroStore(s => s.xp)
  const xpToNext = useHeroStore(s => s.xpToNext)
  const xpGain = useHeroStore(s => s.lastXpGain)
  const xpVersion = useHeroStore(s => s.xpGainVersion)
  const gold = useHeroStore(s => s.gold)
  const goldGain = useHeroStore(s => s.lastGoldGain)
  const goldVersion = useHeroStore(s => s.goldGainVersion)
  const { hp, maxHp } = store.player
  const heroLabel = en ? 'Character sheet' : 'Ficha do herói'
  const number = formats[lang].format

  return (
    <section className="nv-belt" aria-label={en ? 'Hero' : 'Herói'} data-danger={hp > 0 && hp <= maxHp * 0.25}>
      <button type="button" className="nv-portrait" title={heroLabel} aria-label={heroLabel} onClick={onPortrait}>
        <i className="nv-face" aria-hidden="true" />
        <span>{en ? 'Level' : 'Nível'} {level}</span>
        {free > 0 && <b>+{free}</b>}
      </button>
      <div className="nv-vitals">
        <Bar kind="health" label={en ? 'Health' : 'Vida'} value={hp} max={maxHp} />
        <Bar kind="mana" label={t.mana} value={mana} max={derivedStats.maxMana}
          note={`+${(derivedStats.manaRegen * store.speed).toLocaleString(en ? 'en' : 'pt-BR', { maximumFractionDigits: 1 })}/s`} />
        <Bar kind="stamina" label={t.stamina} value={stamina} max={derivedStats.maxStamina} />
      </div>
      <BattleShortcuts items={items} spells={spells} autoSlots={autoSlots} mana={mana} isEn={en} />
      <div className="nv-purse" title={`${number(gold)} ${en ? 'gold' : 'de ouro'}`}>
        <i className="nv-icon" style={{ '--i': 16 } as CSSProperties} aria-hidden="true" />
        <strong>{gold < 1e6 ? number(gold) : compact[lang].format(gold)}</strong>
        {goldVersion > 0 && <em key={goldVersion}>+{number(goldGain)}</em>}
      </div>
      <div className="nv-xp" title={`XP: ${number(Math.floor(xp))} / ${number(xpToNext)}`}>
        <span>XP {number(Math.floor(xp))} / {number(xpToNext)}</span>
        {xpVersion > 0 && <em key={xpVersion}>+{number(xpGain)} XP</em>}
        <i><b style={{ width: `${Math.min(100, xp / Math.max(1, xpToNext) * 100)}%` }} /></i>
      </div>
    </section>
  )
}
