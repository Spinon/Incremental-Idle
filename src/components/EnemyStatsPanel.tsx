import { TRAIT_INFO } from '../data/traits'
import {
  attackerAtkFromPrecision,
  attackerCannotCrit,
  attackerMissChance,
  attackSpeedMult,
  damageReductionRemoval,
  damageTakenMult,
  defenderCannotDodge,
} from '../formulas/statusEffects'
import { formatDebuffMultiplier, formatPercent } from '../lib/formatStats'
import { cn } from '../lib/utils'
import type { useBattleStore, Unit } from '../store/battleStore'
import type { useSpellStore } from '../store/spellStore'
import { STATUS_LABEL_EN, STATUS_LABEL_PT } from '../types/element'

type EnemyStatKey =
  | 'atk'
  | 'def'
  | 'maxHp'
  | 'atkSpeed'
  | 'dodgeChance'
  | 'accuracy'
  | 'critChance'
  | 'critDamage'
  | 'damageReduction'
  | 'magicDamage'
  | 'resIgnea'
  | 'resGlacial'
  | 'resSombria'
  | 'resVital'
  | 'missChance'
  | 'damageTaken'

function formatEnemyStat(key: EnemyStatKey, value: number): string {
  switch (key) {
    case 'atkSpeed':
      return `${value.toFixed(2).replace(/\.00$/, '')}x`
    case 'dodgeChance':
    case 'accuracy':
    case 'critChance':
    case 'damageReduction':
    case 'resIgnea':
    case 'resGlacial':
    case 'resSombria':
    case 'resVital':
    case 'missChance':
      return formatPercent(value)
    case 'critDamage':
    case 'damageTaken':
      return `${value.toFixed(2).replace(/\.00$/, '')}x`
    case 'def':
      return value.toFixed(1).replace(/\.0$/, '')
    default:
      return String(Math.round(value))
  }
}

function enemyDisplayStats(enemy: Unit, statuses: ReturnType<typeof useBattleStore.getState>['enemyStatuses']) {
  const missChance = attackerMissChance(statuses)
  const dmgTaken = damageTakenMult(statuses)
  const reductionRemoval = damageReductionRemoval(statuses)
  const effectiveAtk = attackerAtkFromPrecision(statuses)
    ? Math.max(1, Math.round((enemy.critChance + enemy.accuracy) * 100))
    : enemy.atk

  return {
    atk: effectiveAtk,
    def: enemy.def,
    maxHp: enemy.maxHp,
    atkSpeed: Math.max(0.1, enemy.atkSpeed * attackSpeedMult(statuses)),
    dodgeChance: defenderCannotDodge(statuses) ? 0 : enemy.dodgeChance,
    accuracy: enemy.accuracy,
    critChance: attackerCannotCrit(statuses) ? 0 : enemy.critChance,
    critDamage: enemy.critDamage,
    damageReduction: Math.max(0, enemy.damageReduction * (1 - reductionRemoval)),
    magicDamage: enemy.magicDamage,
    resIgnea: enemy.resIgnea,
    resGlacial: enemy.resGlacial,
    resSombria: enemy.resSombria,
    resVital: enemy.resVital,
    missChance,
    damageTaken: dmgTaken,
  } satisfies Record<EnemyStatKey, number>
}

function isEnemyBaseUsable(base: Unit, enemy: Unit): boolean {
  return base.level === enemy.level &&
    base.monsterType === enemy.monsterType &&
    base.rarity === enemy.rarity &&
    base.monsterVariant === enemy.monsterVariant &&
    base.enraged === enemy.enraged
}

export default function EnemyStatsPanel({
  base: saved,
  enemy,
  statuses,
  activeDebuff,
  isEn,
}: {
  base: Unit
  enemy: Unit
  statuses: ReturnType<typeof useBattleStore.getState>['enemyStatuses']
  activeDebuff: ReturnType<typeof useSpellStore.getState>['activeDebuff']
  isEn: boolean
}) {
  const base = isEnemyBaseUsable(saved, enemy) ? saved : enemy
  const baseStats = enemyDisplayStats(base, [])
  const currentStats = enemyDisplayStats(enemy, statuses)
  const rows: { key: EnemyStatKey; label: string }[] = [
    { key: 'atk', label: 'ATK' },
    { key: 'def', label: 'DEF' },
    { key: 'maxHp', label: isEn ? 'Max HP' : 'HP Max' },
    { key: 'atkSpeed', label: isEn ? 'Atk Speed' : 'Vel. Atk' },
    { key: 'dodgeChance', label: isEn ? 'Dodge' : 'Esquiva' },
    { key: 'accuracy', label: isEn ? 'Accuracy' : 'Precisao' },
    { key: 'critChance', label: isEn ? 'Crit Chance' : 'Crit' },
    { key: 'critDamage', label: isEn ? 'Crit Dmg' : 'Dano Crit' },
    { key: 'damageReduction', label: isEn ? 'Dmg Red.' : 'Red. Dano' },
    { key: 'magicDamage', label: isEn ? 'Magic' : 'Magico' },
    { key: 'resIgnea', label: isEn ? 'Fire Res.' : 'Res. Fogo' },
    { key: 'resGlacial', label: isEn ? 'Cold Res.' : 'Res. Gelo' },
    { key: 'resSombria', label: isEn ? 'Dark Res.' : 'Res. Sombra' },
    { key: 'resVital', label: isEn ? 'Bio Res.' : 'Res. Vital' },
    { key: 'missChance', label: isEn ? 'Miss +' : 'Erro +' },
    { key: 'damageTaken', label: isEn ? 'Dmg Taken' : 'Dano Receb.' },
  ]
  const activeStatusText = statuses.length > 0
    ? statuses.map(s => `${isEn ? STATUS_LABEL_EN[s.type] : STATUS_LABEL_PT[s.type]} ${s.turnsLeft}t`).join(' / ')
    : (isEn ? 'No status effects' : 'Sem status ativos')

  return (
    <div className="w-full rounded-xl border border-slate-700/70 bg-slate-950/95 shadow-xl overflow-hidden">
      <div className="px-3 py-2 border-b border-slate-800 flex items-center justify-between gap-2">
        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
          {isEn ? 'Enemy Attributes' : 'Atributos do Inimigo'}
        </p>
        <span className="text-[10px] text-slate-600 tabular-nums">base -&gt; {isEn ? 'current' : 'atual'}</span>
      </div>

      <div className="p-2">
        {enemy.trait && (
          <p className="mb-2 rounded-lg border border-amber-700/50 bg-amber-950/25 px-2.5 py-2 text-[11px] leading-4 text-amber-200">
            {TRAIT_INFO[enemy.trait][isEn ? 'en' : 'pt']}
          </p>
        )}
        <div className="mb-2 rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-2">
          <p className="text-[9px] uppercase tracking-widest text-slate-500 font-bold">
            {isEn ? 'Active modifiers' : 'Modificadores ativos'}
          </p>
          <p className="mt-1 text-[10px] leading-4 text-slate-400">{activeStatusText}</p>
          {activeDebuff && (
            <p className="mt-1 text-[10px] leading-4 text-purple-300">
              {isEn ? 'Spell debuff' : 'Debuff de magia'}: ATK {formatDebuffMultiplier(activeDebuff.atkMult)}, {isEn ? 'Speed' : 'Vel.'} {formatDebuffMultiplier(activeDebuff.atkSpeedMult)} ({activeDebuff.remaining}t)
            </p>
          )}
        </div>

        <div className="max-h-64 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {rows.map(({ key, label }) => {
            const baseValue = baseStats[key]
            const currentValue = currentStats[key]
            const changed = Math.abs(baseValue - currentValue) > 0.0001
            return (
              <div key={key} className={cn(
                'rounded-lg border px-2 py-1.5 flex items-center gap-2',
                changed
                  ? 'border-indigo-700/60 bg-indigo-950/25'
                  : 'border-slate-800 bg-slate-900/55',
              )}>
                <span className="min-w-0 flex-1 truncate text-[10px] font-bold text-slate-400">{label}</span>
                <span className="shrink-0 text-[10px] font-black tabular-nums text-slate-500">
                  {formatEnemyStat(key, baseValue)}
                </span>
                <span className="shrink-0 text-[10px] text-slate-600">-&gt;</span>
                <span className={cn(
                  'shrink-0 text-[10px] font-black tabular-nums',
                  changed ? 'text-indigo-300' : 'text-slate-300',
                )}>
                  {formatEnemyStat(key, currentValue)}
                </span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
