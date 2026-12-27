import { BookOpen, ChartNoAxesColumn, Crosshair, Leaf, Map, Minus, Plus, ShieldPlus, Sparkles, Star, Swords } from 'lucide-react'
import { useT } from '../i18n/useT'
import type { useHeroStats } from '../lib/heroDerived'
import { ATTRIBUTE_KEYS } from '../modules/hero/attributes'
import { useHeroStore } from '../store/heroStore'
import type { Attributes } from '../types/hero'

const details = {
  forca: [Swords, 'Ataque, crítico e stamina', 'Attack, crit and stamina'],
  agilidade: [Leaf, 'Velocidade e esquiva', 'Speed and dodge'],
  destreza: [Crosshair, 'Precisão e chance crítica', 'Accuracy and crit chance'],
  vitalidade: [ShieldPlus, 'Defesa, vida e stamina', 'Defense, HP and stamina'],
  inteligencia: [Sparkles, 'Poder e defesa mágica', 'Magic power and defense'],
  sabedoria: [BookOpen, 'Mana, cura e visão', 'Mana, healing and vision'],
  carisma: [Star, 'Ouro, itens e experiência', 'Gold, drops and XP'],
} as const

type Props = {
  stats: ReturnType<typeof useHeroStats>
  attributes: Attributes
  free: number
  en: boolean
  sources: string[]
  recovery?: { canPay: boolean; title: (key: keyof Attributes) => string }
}

export default function HeroAttributes({ stats, attributes, free, en, sources, recovery }: Props) {
  const t = useT()
  const spend = useHeroStore(s => s.spendPoint)
  const refund = useHeroStore(s => s.refundPoint)
  const { partyAttributes, totalAttributes } = stats
  const decimal = (value: number) => value.toLocaleString(en ? 'en-US' : 'pt-BR', { maximumFractionDigits: 2 })

  return (
    <>
      {ATTRIBUTE_KEYS.map(key => {
        const [Icon, ptHint, enHint] = details[key]
        const label = t.attrNames[key]
        const value = attributes[key]
        const refundTitle = recovery?.title(key)
        const breakdown = [
          sources[0] + ': ' + value,
          sources[1] + ': +' + decimal(partyAttributes[key] - value),
          sources[2] + ': +' + decimal(totalAttributes[key] - partyAttributes[key]),
          'Total: ' + decimal(totalAttributes[key]),
        ].join('\n')
        return (
          <div className="ih-attr" key={key}>
            <Icon className={'ih-' + key} />
            <div title={[...t.attrSmalls[key], ...t.attrBigs[key]].join(' · ')}>
              {label}
              {recovery && <small>{en ? enHint : ptHint}</small>}
            </div>
            {recovery && (
              <button type="button" disabled={!value || !recovery.canPay} title={refundTitle}
                aria-label={refundTitle} onClick={() => refund(key)}><Minus /></button>
            )}
            <strong title={breakdown}>{value}</strong>
            <button type="button" disabled={!free} title={free ? t.addPoint(label) : t.noPoints}
              aria-label={t.addPoint(label)} onClick={() => spend(key)}><Plus /></button>
          </div>
        )
      })}
    </>
  )
}

export function HeroPresets({ free }: { free: number }) {
  const t = useT()
  const preset = useHeroStore(s => s.applyPreset)
  const optimize = useHeroStore(s => s.optimizePoints)

  return (
    <div className="ih-presets">
      <h4>{t.presets.label}</h4>
      {([
        ['combat', Swords, 'forca'],
        ['explorer', Map, 'agilidade'],
        ['mage', Sparkles, 'inteligencia'],
        ['even', ChartNoAxesColumn, 'carisma'],
      ] as const).map(([id, Icon, tone]) => (
        <button type="button" key={id} disabled={!free} onClick={() => id === 'even' ? optimize() : preset(id)}>
          <Icon className={'ih-' + tone} />{t.presets[id].split(' ').slice(1).join(' ')}
        </button>
      ))}
    </div>
  )
}
