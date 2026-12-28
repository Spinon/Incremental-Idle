import { STATUS_ICONS, STATUS_COLOR, STATUS_LABEL_PT, STATUS_LABEL_EN, type StatusType } from '../../types/element'
import { useSpellStore } from '../../store/spellStore'
import { SPELL_ICONS, SPELL_MAP, WORD_ICONS } from '../../data/spells'
import { formatDebuffMultiplier, formatPercent } from '../../lib/formatStats'
import { cn } from '../../lib/utils'
import type { BattleView } from '../../hooks/useBattleView'

type Props = { store: BattleView; isEn: boolean }

const BUFF_STATUS_TYPES = new Set<StatusType>(['regen', 'blessed'])
const PERCENT_BUFF_STATS = new Set([
  'attackSpeed', 'dodgeChance', 'critChance', 'critDamage', 'damageReduction',
  'healBonus', 'moveSpeed', 'dropChance', 'xpBonus',
])

function formatBuffValue(stat: string, value: number): string {
  return PERCENT_BUFF_STATS.has(stat)
    ? `+${formatPercent(value)} ${stat}`
    : `+${value} ${stat}`
}

function abbreviateSpellName(name?: string): string {
  if (!name) return 'SP'
  const words = name
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(w => w.length > 0)
    .filter(w => !['de', 'da', 'do', 'das', 'dos', 'the', 'of'].includes(w.toLowerCase()))
  if (words.length === 0) return name.slice(0, 3).toUpperCase()
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase()
  return words.slice(0, 3).map(w => w[0]?.toUpperCase() ?? '').join('')
}

function statusBadgeTone(type: StatusType) {
  return BUFF_STATUS_TYPES.has(type)
    ? 'bg-emerald-950/35 border-emerald-700/35'
    : 'bg-red-950/35 border-red-800/35'
}

function BleedIcon({ size = 11 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 2.8c3.8 4.5 6.4 8.2 6.4 12A6.3 6.3 0 0 1 12 21.2a6.3 6.3 0 0 1-6.4-6.4c0-3.8 2.6-7.5 6.4-12Z"
        fill="#ef4444"
        stroke="#fecaca"
        strokeWidth="1.4"
      />
      <path
        d="M9 15.1c.2 1.5 1.4 2.6 3 2.6"
        stroke="#fee2e2"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.8"
      />
    </svg>
  )
}

/** Elemental statuses and spell buffs on the hero. */
export function HeroEffects({ store, isEn }: Props) {
  const activeBuffs = useSpellStore(s => s.activeBuffs)
  const statusLabels = isEn ? STATUS_LABEL_EN : STATUS_LABEL_PT
  return (store.heroStatuses.length > 0 || activeBuffs.length > 0) && (
    <div className="ii-effects">
      {store.heroStatuses.map(s => (
        <span
          key={s.element}
          title={`${statusLabels[s.type]} — ${s.turnsLeft}t${isEn ? ' left' : ' restantes'}`}
          className={cn(
            'inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full',
            'border',
            statusBadgeTone(s.type),
            STATUS_COLOR[s.type],
          )}
        >
          {STATUS_ICONS[s.type]}
          {s.power > 1 && (
            <span className="text-[9px] font-bold">{s.power}</span>
          )}
          <span className="text-[8px] opacity-50 ml-0.5">{s.turnsLeft}t</span>
        </span>
      ))}
      {activeBuffs.map(b => {
        const spell = SPELL_MAP.get(b.spellId)
        const icon  = SPELL_ICONS[b.spellId] ?? WORD_ICONS[spell?.word1Id ?? ''] ?? '▲'
        const details = [
          ...Object.entries(b.statAdds ?? {}).map(([k, v]) => formatBuffValue(k, v)),
          ...(b.attackElement ? [isEn ? `Attack: ${b.attackElement}` : `Ataque: ${b.attackElement}`] : []),
          ...(b.elementalForm ? [isEn ? `Form: ${b.elementalForm}` : `Forma: ${b.elementalForm}`] : []),
        ].join(' ')
        const label = abbreviateSpellName(spell?.name ?? b.spellId)
        const isBattleBuff = b.durationUnit === 'battle'
        const remainingUnit = isBattleBuff ? 'c' : 't'
        const remainingLabel = isBattleBuff
          ? (isEn ? `battle${b.remaining === 1 ? '' : 's'}` : `combate${b.remaining === 1 ? '' : 's'}`)
          : (isEn ? 'turns' : 'turnos')
        return (
          <span
            key={b.spellId}
            title={`${spell?.name ?? b.spellId}${details ? ` - ${details}` : ''} - ${b.remaining} ${remainingLabel}`}
            className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-blue-950/35 border border-blue-700/35 text-blue-300"
          >
            <span>{icon}</span>
            <span>{label}</span>
            <span className="text-[8px] opacity-60 ml-0.5">{b.remaining}{remainingUnit}</span>
          </span>
        )
      })}
    </div>
  )
}

/** Bleeding, elemental statuses and the active debuff on the enemy. */
export function EnemyEffects({ store, isEn }: Props) {
  const activeDebuff = useSpellStore(s => s.activeDebuff)
  const statusLabels = isEn ? STATUS_LABEL_EN : STATUS_LABEL_PT
  return (store.enemyStatuses.length > 0 || activeDebuff || store.enemyBleedPower > 0) && (
    <div className="ii-effects">
      {store.enemyBleedPower > 0 && (
        <span
          title={isEn ? `Bleeding (${Math.round(store.enemyBleedPower)}/t)` : `Sangrando (${Math.round(store.enemyBleedPower)}/t)`}
          className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full border bg-red-950/35 border-red-800/35 text-red-300"
        >
          <BleedIcon />
          <span className="text-[9px] font-bold">{Math.round(store.enemyBleedPower)}</span>
        </span>
      )}
      {store.enemyStatuses.map(s => (
        <span
          key={s.element}
          title={`${statusLabels[s.type]}${s.power > 1 ? ` (${s.power}/t)` : ''} — ${s.turnsLeft}t${isEn ? ' left' : ''}`}
          className={cn(
            'inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full',
            'border',
            statusBadgeTone(s.type),
            STATUS_COLOR[s.type],
          )}
        >
          {STATUS_ICONS[s.type]}
          {s.power > 1 && (
            <span className="text-[9px] font-bold">{s.power}</span>
          )}
          <span className="text-[8px] opacity-50 ml-0.5">{s.turnsLeft}t</span>
        </span>
      ))}
      {activeDebuff && (() => {
        const spell = SPELL_MAP.get(activeDebuff.spellId)
        const icon  = SPELL_ICONS[activeDebuff.spellId] ?? WORD_ICONS[spell?.word1Id ?? ''] ?? '▼'
        const parts: string[] = []
        if (activeDebuff.atkMult !== 1)      parts.push(`ATK ${formatDebuffMultiplier(activeDebuff.atkMult)}`)
        if (activeDebuff.atkSpeedMult !== 1)  parts.push(`${isEn ? 'Speed' : 'Vel'} ${formatDebuffMultiplier(activeDebuff.atkSpeedMult)}`)
        const label = abbreviateSpellName(spell?.name ?? activeDebuff.spellId)
        return (
          <span
            title={`${spell?.name ?? activeDebuff.spellId}${parts.length > 0 ? ` - ${parts.join(' ')}` : ''}`}
            className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-purple-950/35 border border-purple-700/35 text-purple-300"
          >
            <span>{icon}</span>
            <span>{label}</span>
            <span className="text-[8px] opacity-60 ml-0.5">{activeDebuff.remaining}t</span>
          </span>
        )
      })()}
    </div>
  )
}
