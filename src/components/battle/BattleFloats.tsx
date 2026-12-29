import { useEffect, useRef, useState } from 'react'
import { useFloatExpiry, useNewHits, type BattleView } from '../../hooks/useBattleView'
import { ATTACK_MS } from '../../modules/fight/clock'
import { cn } from '../../lib/utils'

// Floating number: a positive value is a heal (green), a negative one is damage
interface DmgFloat { id: number; value: number; missed: boolean; isCrit: boolean; side: 'player' | 'enemy'; icon?: string; stack: number }

/** Damage numbers and the flash of whoever was hit, from the shared battle log. */
export function useBattleFloats(store: BattleView, motion: boolean) {
  const [impact, setImpact] = useState(false)

  const [floats, setFloats] = useState<DmgFloat[]>([])
  const floatId = useRef(0)
  const expire = useFloatExpiry(1300)
  useNewHits(store.log, store.skipAnim, newEntries => {
    const nextFloats: DmgFloat[] = []

    newEntries.forEach((entry, index) => {
      // Float appears on the DEFENDER's side (the unit taking the hit/effect)
      const side: 'player' | 'enemy' = entry.defender === store.player.name ? 'player' : 'enemy'

      let floatValue = 0
      let floatIcon: string | undefined
      const isCrit = !!entry.isCrit

      if (entry.missed) {
        floatValue = 0
      } else if (entry.blocked) {
        floatIcon = entry.weaponEffect?.icon ?? 'blk'
      } else if (entry.spell) {
        if (entry.spell.effectType === 'damage')   floatValue = -(entry.spell.value)
        else if (entry.spell.effectType === 'heal') floatValue = entry.spell.value
        else floatIcon = entry.spell.icon
      } else if (entry.weaponEffect) {
        floatIcon = entry.weaponEffect.icon
        if (entry.dmg > 0) floatValue = -entry.dmg
      } else {
        floatValue = -entry.dmg
      }

      const shouldFloat = entry.missed || floatValue !== 0 || floatIcon !== undefined
      if (shouldFloat) {
        const id = ++floatId.current
        nextFloats.push({ id, value: floatValue, missed: !!entry.missed, isCrit, side, icon: floatIcon, stack: index })
        expire(() => setFloats(prev => prev.filter(f => f.id !== id)))
      }
    })

    if (nextFloats.length > 0) {
      setFloats(prev => [...prev.slice(-6), ...nextFloats].slice(-8))
    }
  })

  useEffect(() => {
    if (!motion || !store.hitLanded || store.skipAnim) {
      setImpact(false)
      return
    }
    setImpact(true)
    const timer = setTimeout(() => setImpact(false), ATTACK_MS * 0.22 / Math.max(0.1, store.speed))
    return () => clearTimeout(timer)
  }, [store.hitLanded, store.skipAnim, store.encounterId, motion])

  const playerHit = store.attacker === 'enemy'  && impact
  const enemyHit  = store.attacker === 'player' && impact
  return { floats, playerHit, enemyHit }
}

export function BattleFloats({ floats }: { floats: DmgFloat[] }) {
  return floats.map(f => (
          <div
            key={f.id}
            className={cn(
              'absolute z-10 anim-dmg-float font-black drop-shadow-lg pointer-events-none leading-none',
              f.side === 'player' ? 'ii-player-float' : 'ii-enemy-float',
              f.missed
                ? 'text-slate-400 dark:text-slate-500 text-sm italic'
                : f.icon
                  ? 'text-2xl'
                  : f.isCrit
                    ? 'text-amber-300 text-2xl drop-shadow-[0_0_10px_rgba(251,191,36,0.9)]'
                    : f.value > 0
                      ? 'text-emerald-400 dark:text-emerald-300 text-lg'
                      : f.side === 'player'
                        ? 'text-red-500 dark:text-red-400 text-lg'
                        : 'text-yellow-300 dark:text-yellow-200 text-xl',
            )}
            style={{ bottom: `min(52%, calc(35% + ${f.stack * 18}px))` }}
          >
            {f.missed
              ? 'MISS'
              : f.icon
                ? (f.value !== 0 ? `${f.icon} ${f.value}` : f.icon)
                : f.isCrit
                  ? `⚡${f.value}`
                  : f.value > 0
                    ? `+${f.value}`
                    : `${f.value}`}
          </div>
  ))
}
