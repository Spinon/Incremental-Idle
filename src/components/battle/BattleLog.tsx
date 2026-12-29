import { useCallback } from 'react'
import type { BattleView } from '../../hooks/useBattleView'
import { useT } from '../../i18n/useT'
import { cn } from '../../lib/utils'

/** Newest entry first: hits, spells, criticals, misses and blocks. */
export default function BattleLog({ store, heroName, enemyDisplayName, isEn }: {
  store: BattleView; heroName: string; enemyDisplayName: string; isEn: boolean
}) {
  const t = useT()
  const displayLogName = useCallback((name: string) => {
    if (name === store.player.name) return heroName
    if (name === store.enemy.name || name === store.enemy.namePt || name === store.enemy.nameEn) {
      return enemyDisplayName
    }
    return name
  }, [enemyDisplayName, heroName, store.player.name, store.enemy.name, store.enemy.nameEn, store.enemy.namePt])

  return (
    <div className="ii-entries" tabIndex={0} role="region" aria-label={t.log}>
        {store.log.length === 0
          ? <p className="text-xs text-slate-400 dark:text-slate-600 italic">{t.awaiting}</p>
          : store.log.map((entry, i) => {
              const isPlayerAttacker = entry.attacker === store.player.name
              const isNew = i === 0
              const attackerName = displayLogName(entry.attacker)
              const defenderName = displayLogName(entry.defender)

              // ── Spell entry ──────────────────────────────────────────────
              if (entry.spell) {
                const { spell } = entry
                const spellName = isEn ? (spell.nameEn ?? spell.name) : spell.name
                const targetName = displayLogName(entry.defender)
                const bgClass =
                  spell.effectType === 'damage'  ? (isNew ? 'bg-orange-50/70 dark:bg-orange-950/30 text-orange-700 dark:text-orange-300' : 'text-slate-400 dark:text-slate-600')
                  : spell.effectType === 'heal'   ? (isNew ? 'bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300' : 'text-slate-400 dark:text-slate-600')
                  : spell.effectType === 'buff'   ? (isNew ? 'bg-blue-50/70 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300' : 'text-slate-400 dark:text-slate-600')
                  : spell.effectType === 'debuff' ? (isNew ? 'bg-purple-50/70 dark:bg-purple-950/30 text-purple-700 dark:text-purple-300' : 'text-slate-400 dark:text-slate-600')
                  :                                 (isNew ? 'bg-amber-50/70 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300' : 'text-slate-400 dark:text-slate-600')
                return (
                  <div key={i} className={cn('text-[11px] leading-tight py-0.5 px-1.5 rounded mb-0.5 flex items-center gap-1', bgClass)}>
                    <span className="shrink-0">{spell.icon}</span>
                    <span className={cn('truncate', isNew && 'font-semibold')}>{spellName}</span>
                    <span className="opacity-40 shrink-0">-&gt;</span>
                    <span className={cn('truncate', isNew && 'font-semibold')}>{targetName}</span>
                    {spell.value > 0 && (
                      <span className={cn('ml-auto font-bold tabular-nums shrink-0', isNew && (
                        spell.effectType === 'damage' ? 'text-orange-600 dark:text-orange-300'
                        : 'text-emerald-600 dark:text-emerald-300'
                      ))}>
                        {spell.effectType === 'heal' ? `+${spell.value}` : `-${spell.value}`}
                      </span>
                    )}
                  </div>
                )
              }

              // ── Physical attack entry ────────────────────────────────────
              return (
                <div key={i} className={cn(
                  'text-[11px] leading-tight py-0.5 px-1.5 rounded mb-0.5 flex items-center gap-1',
                  isNew
                    ? entry.missed
                      ? 'text-slate-500 dark:text-slate-400 italic bg-slate-100/50 dark:bg-slate-800/40'
                      : isPlayerAttacker
                        ? 'text-indigo-700 dark:text-indigo-300 bg-indigo-50/60 dark:bg-indigo-950/30'
                        : 'text-red-700 dark:text-red-300 bg-red-50/60 dark:bg-red-950/30'
                    : 'text-slate-400 dark:text-slate-600',
                )}>
                  {entry.missed
                    ? <span>{attackerName} <span className="font-bold">MISS</span></span>
                    : <>
                        <span className={isNew ? 'font-semibold' : ''}>{attackerName}</span>
                        <span className="opacity-40">→</span>
                        <span className={isNew ? 'font-semibold' : ''}>{defenderName}</span>
                        <span className={cn(
                          'ml-auto font-bold tabular-nums shrink-0 flex items-center gap-0.5',
                          entry.isCrit
                            ? 'text-amber-400 dark:text-amber-300'
                            : isNew
                              ? (isPlayerAttacker ? 'text-indigo-600 dark:text-indigo-300' : 'text-red-600 dark:text-red-300')
                              : '',
                        )}>
                          {entry.isCrit && <span className="text-[9px]">⚡</span>}
                          {entry.weaponEffect && entry.dmg > 0 && <span className="text-[9px] uppercase">{entry.weaponEffect.icon}</span>}
                          {entry.blocked && entry.dmg === 0 ? 'BLOCK' : entry.weaponEffect && entry.dmg === 0 ? entry.weaponEffect.icon : `-${entry.dmg}`}
                        </span>
                      </>
                  }
                </div>
              )
          })
        }
      </div>
  )
}
