import { MONSTER_MAP, monsterName } from '../data/monsters'
import { MONSTER_RARITY_LABEL, MONSTER_RARITY_LABEL_EN } from '../formulas/monsters'
import { cn } from '../lib/utils'
import type { DeathRecord } from '../store/battleStore'

const DEATH_RARITY_COLOR = {
  normal: 'text-slate-300',
  uncommon: 'text-green-300',
  rare: 'text-blue-300',
  epic: 'text-purple-300',
  unique: 'text-orange-300',
} as const

export default function DeathLogPanel({ deaths, isEn }: { deaths: DeathRecord[]; isEn: boolean }) {
  return (
    <div className="w-full rounded-xl border border-slate-700/70 bg-slate-950/95 shadow-xl overflow-hidden">
      <div className="px-3 py-2 border-b border-slate-800 flex items-center justify-between">
        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
          {isEn ? 'Deaths' : 'Últimas mortes'}
        </p>
        <span className="text-[10px] text-slate-600 tabular-nums">{deaths.length}/8</span>
      </div>

      {deaths.length === 0 ? (
        <div className="px-3 py-5 text-center">
          <p className="text-xs text-slate-500">
            {isEn ? 'No deaths recorded yet.' : 'Nenhuma morte registrada ainda.'}
          </p>
        </div>
      ) : (
        <div className="max-h-64 overflow-y-auto p-2 flex flex-col gap-1.5">
          {deaths.map((death) => {
            const template = MONSTER_MAP.get(death.monsterType)
            const deathMonsterName = template ? monsterName(template, isEn) : death.monsterName
            const rarityLabel = isEn
              ? MONSTER_RARITY_LABEL_EN[death.monsterRarity]
              : MONSTER_RARITY_LABEL[death.monsterRarity]
            const variation = [
              death.monsterRarity !== 'normal' ? rarityLabel : null,
              death.monsterEnraged ? (isEn ? 'Enraged' : 'Furioso') : null,
            ].filter(Boolean).join(' · ')

            return (
              <div key={death.id} className="rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-base leading-none">🪦</span>
                  <p className="text-[11px] font-bold text-slate-200 truncate flex-1">
                    {deathMonsterName}
                  </p>
                  <span className="text-[10px] font-black text-red-300 tabular-nums">
                    Lv.{death.monsterLevel}
                  </span>
                </div>

                <div className="mt-1 grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] text-slate-500">
                  <span>{isEn ? 'Player' : 'Player'} <b className="text-slate-300">Lv.{death.playerLevel}</b></span>
                  <span>{isEn ? 'Tiles' : 'Tiles'} <b className="text-slate-300">{death.tilesPlaced}</b></span>
                  <span className="col-span-2">
                    HP {isEn ? 'left' : 'restante'}{' '}
                    <b className="text-red-300">{death.monsterHpRemaining}/{death.monsterMaxHp}</b>
                  </span>
                  <span className="col-span-2">
                    {isEn ? 'Variation' : 'Variação'}{' '}
                    <b className={cn(DEATH_RARITY_COLOR[death.monsterRarity], !variation && 'text-slate-400')}>
                      {variation || (isEn ? 'None' : 'Nenhuma')}
                    </b>
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
