import { saveStorage } from '../store/save'
import { lazy, useEffect, useRef, useState, useCallback } from 'react'
import { STATUS_ICONS, STATUS_COLOR, STATUS_LABEL_PT, STATUS_LABEL_EN, type StatusType } from '../types/element'
import { useBattleStore } from '../store/battleStore'
import { useSpellStore } from '../store/spellStore'
import { useBattleView, useFloatExpiry, useNewHits } from '../hooks/useBattleView'
import { useUIStore } from '../store/uiStore'
import { SPELL_ICONS, SPELL_MAP, WORD_ICONS } from '../data/spells'
import { MONSTER_MAP } from '../data/monsters'
import { MONSTER_RARITY_LABEL, MONSTER_RARITY_LABEL_EN } from '../formulas/monsters'
import { formatDebuffMultiplier, formatPercent } from '../lib/formatStats'
import { BIOME_INFO } from '../data/biomes'
import { useMapStore } from '../store/mapStore'
import { partySlotColor } from '../lib/partySlots'
import { useT } from '../i18n/useT'
import { cn } from '../lib/utils'
import { useSettingsStore } from '../store/settingsStore'
import { ATTACK_MS } from '../modules/fight/clock'
import { usePartyStore } from '../store/partyStore'
import forestFrame000 from '../assets/backgrounds/forest/frame_000.png'
import forestFrame001 from '../assets/backgrounds/forest/frame_001.png'
import forestFrame002 from '../assets/backgrounds/forest/frame_002.png'
import forestFrame003 from '../assets/backgrounds/forest/frame_003.png'
import forestFrame004 from '../assets/backgrounds/forest/frame_004.png'
import forestFrame005 from '../assets/backgrounds/forest/frame_005.png'
import forestFrame006 from '../assets/backgrounds/forest/frame_006.png'
import forestFrame007 from '../assets/backgrounds/forest/frame_007.png'
import forestFrame008 from '../assets/backgrounds/forest/frame_008.png'
import UnitSprite from './UnitSprite'
import { ChartColumn, ChevronDown, List, Skull } from 'lucide-react'
import { useHeroStore } from '../store/heroStore'
import HpBar, { ResourceBar } from './HpBar'
import BattleShortcuts from './BattleShortcuts'
import { useMediaQuery } from '../hooks/useMediaQuery'
import './BattleArena.css'
import PartyNpcSprite from './icons/party/PartyNpcSprite'
import TabBoundary from './TabBoundary'

const DeathLogPanel = lazy(() => import('./DeathLogPanel'))
const EnemyStatsPanel = lazy(() => import('./EnemyStatsPanel'))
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

const SEEN_DEATH_KEY = 'incremental_idle_seen_death_id'
const FOREST_ARENA_FRAMES = [
  forestFrame000,
  forestFrame001,
  forestFrame002,
  forestFrame003,
  forestFrame004,
  forestFrame005,
  forestFrame006,
  forestFrame007,
  forestFrame008,
]
const FOREST_ARENA_FRAME_MS = 210
const STATIC_FOREST = [forestFrame000]

function ForestFrames({ motion }: { motion: boolean }) {
  const [baseReady, setBaseReady] = useState(false)
  const [cycleReady, setCycleReady] = useState(false)
  const frames = motion ? FOREST_ARENA_FRAMES : STATIC_FOREST

  useEffect(() => {
    if (!motion) setCycleReady(false)
    let active = true
    const loading = frames.map(async (src, index) => {
      const image = new Image()
      image.src = src
      await image.decode()
      if (active && index === 0) setBaseReady(true)
    })
    Promise.all(loading).then(() => {
      if (active && motion) setCycleReady(true)
    }).catch(() => {
      // A failed frame must not interrupt the static forest.
    })
    return () => { active = false }
  }, [frames, motion])

  return frames.map((frame, index) => (
    <div
      key={frame}
      className="arena-forest-frame"
      data-ready={index === 0 ? baseReady : cycleReady}
      style={{
        '--forest-image': `url(${frame})`,
        animationDelay: `${index * FOREST_ARENA_FRAME_MS}ms`,
      } as React.CSSProperties}
    />
  ))
}

const PARTY_SPRITE_SIZE = 68

export default function BattleArena() {
  const compactHistory = useMediaQuery('(orientation: landscape) and (max-height: 550px) and (max-width: 1023px)')
  const { store, mana, derivedStats, items, spells, autoSlots, motion, isPlayerAttacking, isEnemyAttacking } = useBattleView()
  const deathHistory = useBattleStore(s => s.deathHistory)
  const biome      = useMapStore(s => s.biome)
  const t          = useT()
  const lang       = useSettingsStore(s => s.lang)
  const isEn       = lang === 'en'

  const activeBuffs     = useSpellStore(s => s.activeBuffs)
  const activeDebuff    = useSpellStore(s => s.activeDebuff)
  const heroLevel = useHeroStore(s => s.level)
  const statusLabels = isEn ? STATUS_LABEL_EN : STATUS_LABEL_PT
  const currentEnemyTemplate = MONSTER_MAP.get(store.enemy.monsterType ?? '')
  const enemyDisplayName = isEn
    ? (store.enemy.monsterVariant === 'golden' ? (store.enemy.nameEn ?? store.enemy.name) : (currentEnemyTemplate?.nameEn ?? store.enemy.nameEn ?? store.enemy.name))
    : (store.enemy.monsterVariant === 'golden' ? (store.enemy.namePt ?? store.enemy.name) : (currentEnemyTemplate?.namePt ?? store.enemy.namePt ?? store.enemy.name))
  const enemyRarityLabel = store.enemy.rarity && store.enemy.rarity !== 'normal'
    ? (isEn ? MONSTER_RARITY_LABEL_EN[store.enemy.rarity] : MONSTER_RARITY_LABEL[store.enemy.rarity])
    : null
  const enemyModifierText = [
    enemyRarityLabel,
    store.enemy.monsterVariant === 'golden' ? (isEn ? 'Golden' : 'Dourado') : null,
    store.enemy.monsterVariant === 'predator' ? (isEn ? 'Predator' : 'Predador') : null,
    store.enemy.monsterVariant === 'boss' ? 'BOSS' : null,
    store.enemy.enraged ? (isEn ? 'Enraged' : 'Furioso') : null,
  ].filter(Boolean).join(' · ')
  const heroName = store.player.name === 'Hero' ? (isEn ? 'Adventurer' : 'Aventureiro') : store.player.name
  const healthLabel = isEn ? 'Health' : 'Vida'
  const levelLabel = isEn ? 'Lv.' : 'Nv.'
  const enemyResourceLabel = isEn ? 'Fury' : 'Fúria'
  const displayLogName = useCallback((name: string) => {
    if (name === store.player.name) return heroName
    if (name === store.enemy.name || name === store.enemy.namePt || name === store.enemy.nameEn) {
      return enemyDisplayName
    }
    return name
  }, [enemyDisplayName, heroName, store.player.name, store.enemy.name, store.enemy.nameEn, store.enemy.namePt])

  const setShowMini    = useUIStore(s => s.setShowMiniPlayer)

  // Auto-open mini player when the arena scrolls out of view;
  // auto-close it when the arena returns to view.
  const arenaRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = arenaRef.current
    if (!el) return
    // Debounce prevents rapid toggling from micro-viewport-changes (e.g. when
    // the browser shows toolbar tooltips on hover over the reload button).
    let timer: ReturnType<typeof setTimeout> | null = null
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (timer) clearTimeout(timer)
        timer = setTimeout(() => setShowMini(!entry.isIntersecting), 200)
      },
      { threshold: 0.1 },
    )
    obs.observe(el)
    return () => { obs.disconnect(); if (timer) clearTimeout(timer) }
  }, [setShowMini])

  const [history, setHistory] = useState<'battle' | 'deaths' | 'stats' | null>('battle')
  const showDeathLog = history === 'deaths'
  const [seenDeathId, setSeenDeathId] = useState(() => {
    if (typeof window === 'undefined') return ''
    return saveStorage.getItem(SEEN_DEATH_KEY) ?? ''
  })
  const latestDeathId = deathHistory[0]?.id ?? ''
  const hasUnseenDeath = latestDeathId !== '' && latestDeathId !== seenDeathId

  const markDeathsSeen = useCallback(() => {
    if (!latestDeathId) return
    setSeenDeathId(latestDeathId)
    saveStorage.setItem(SEEN_DEATH_KEY, latestDeathId)
  }, [latestDeathId])

  useEffect(() => {
    if (showDeathLog) markDeathsSeen()
  }, [showDeathLog, markDeathsSeen])

  const [impact, setImpact] = useState(false)

  // Floating number state — positive value = heal (green), negative = damage
  interface DmgFloat { id: number; value: number; missed: boolean; isCrit: boolean; side: 'player' | 'enemy'; icon?: string; stack: number }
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
  const partySlots = usePartyStore(s => s.slots)
  const knownPartyNpcs = usePartyStore(s => s.knownNpcs)
  const partyFollowers = partySlots
    .filter(slot => slot.mode === 'follow' && slot.memberId)
    .flatMap(slot => {
      const npc = knownPartyNpcs.find(n => n.id === slot.memberId)
      return npc ? [{ npc, slotId: slot.id }] : []
    })

  const animationSpeed = Math.max(0.1, store.speed)
  const attackDur = `${ATTACK_MS / animationSpeed}ms`
  const hitDur    = `${(ATTACK_MS / animationSpeed) * 0.22}ms`

  // Combo indicator dots
  const showCombo = store.comboSize > 1 && store.phase !== 'over'
  const comboAttacker = store.attacker

  return (
    <div id="battle-panel">
      <div ref={arenaRef} className={`ii-arena arena-bg arena-bg--${biome}`}>
        {biome === 'forest' && <ForestFrames motion={motion} />}
        <div className="arena-forest-foreground-overlay" />

        <div className="ii-arena-title">{BIOME_INFO[biome].arena[lang]}</div>
        <div className="ii-arena-corners" aria-hidden><i /><i /><i /><i /></div>

        {partyFollowers.length > 0 && (
          <div className="ii-followers">
            {partyFollowers.slice(0, 3).map(({ npc, slotId }, index) => (
              <PartyNpcSprite
                key={npc.id}
                seed={npc.id}
                accent={partySlotColor(slotId)}
                size={PARTY_SPRITE_SIZE}
                title={isEn ? npc.nameEn : npc.name}
                className={cn(index === 1 ? 'opacity-95' : 'opacity-85')}
              />
            ))}
          </div>
        )}

        {/* Combo dots — shown above the attacker when comboSize > 1 */}
        {showCombo && (
          <div className="ii-combo" data-side={comboAttacker}>
            {Array.from({ length: store.comboSize }).map((_, i) => (
              <div
                key={i}
                className={`w-2 h-2 rounded-full border transition-colors ${
                  i < store.hitsLeft
                    ? 'bg-indigo-400 border-indigo-300'
                    : 'bg-slate-600 border-slate-500'
                }`}
              />
            ))}
          </div>
        )}

        {/* Player */}
        <div className="ii-side ii-player">
          <div className="ii-gauges">
            <HpBar
              name={heroName}
              levelLabel={levelLabel}
              level={heroLevel}
              label={healthLabel}
              current={store.player.hp}
              max={store.player.maxHp}
            />
            <ResourceBar kind="mana"
              current={mana}
              max={derivedStats.maxMana}
              regen={derivedStats.manaRegen * store.speed}
              label={t.mana}
            />
          </div>
          {/* Hero elemental statuses (regen, blessed…) */}
          {(store.heroStatuses.length > 0 || activeBuffs.length > 0) && (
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
          )}
          <div
            key={`player-${store.turn}`}
            className={cn('ii-unit', isPlayerAttacking && 'anim-attack-right')}
            style={isPlayerAttacking ? { animationDuration: attackDur } : undefined}
          >
            <UnitSprite side="player" isHit={playerHit} hitDuration={hitDur} attacking={isPlayerAttacking} attackDurationMs={ATTACK_MS / animationSpeed} />
          </div>
        </div>

        {/* Enemy */}
        <div className="ii-side ii-enemy">
          <div className="ii-gauges" key={store.encounterId}>
            <HpBar
              name={enemyDisplayName}
              level={store.enemy.level}
              levelLabel={levelLabel}
              current={store.enemy.hp}
              max={store.enemy.maxHp}
              label={healthLabel}
              modifierText={enemyModifierText}
              modifierColor={
                store.enemy.enraged ? 'text-red-400' :
                store.enemy.rarity === 'unique'   ? 'text-orange-400' :
                store.enemy.rarity === 'epic'     ? 'text-purple-400' :
                store.enemy.rarity === 'rare'     ? 'text-blue-400'   :
                store.enemy.rarity === 'uncommon' ? 'text-green-400'  :
                undefined
              }
            />
            <ResourceBar
              current={store.enemy.fury}
              max={store.enemy.furyMax}
              label={enemyResourceLabel}
              kind="fury"
            />
          </div>
          {/* Enemy elemental statuses */}
          {(store.enemyStatuses.length > 0 || activeDebuff || store.enemyBleedPower > 0) && (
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
          )}
          <div
            key={`enemy-${store.turn}`}
            className={cn('ii-unit', isEnemyAttacking && 'anim-attack-left')}
            style={isEnemyAttacking ? { animationDuration: attackDur } : undefined}
          >
            <UnitSprite
              side="enemy"
              isHit={enemyHit}
              hitDuration={hitDur}
              monsterType={store.enemy.monsterType}
              monsterRarity={store.enemy.rarity}
              enraged={store.enemy.enraged}
              monsterVariant={store.enemy.monsterVariant}
              attacking={isEnemyAttacking}
              attackDurationMs={ATTACK_MS / animationSpeed}
            />
          </div>
        </div>

        {/* Floating numbers — after sprites so they render on top */}
        {floats.map(f => (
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
        ))}

        {/* Battle over overlay */}
        {store.phase === 'over' && (
          <div className={cn(
            'absolute inset-0 z-30 flex flex-col items-center justify-center backdrop-blur-[2px]',
            store.winner === 'player'
              ? 'bg-amber-50/80 dark:bg-amber-950/60'
              : 'bg-red-50/80 dark:bg-red-950/60',
          )}>
            <p className={cn(
              'text-5xl font-black mb-1 tracking-tight',
              store.winner === 'player'
                ? 'text-yellow-500 dark:text-yellow-300 drop-shadow-[0_0_12px_rgba(251,191,36,0.6)]'
                : 'text-red-500 dark:text-red-400 drop-shadow-[0_0_12px_rgba(239,68,68,0.5)]',
            )}>
              {store.winner === 'player' ? t.victory : t.defeat}
            </p>
            <p className="text-slate-500 dark:text-slate-400 text-xs mb-4 tracking-wide">{t.nextBattle}</p>
            <div className="w-40 h-1 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
              <div
                key={store.turn}
                className={cn('h-full rounded-full anim-fill-bar', store.winner === 'player' ? 'bg-yellow-400' : 'bg-red-500')}
                style={{ animationDuration: `${1800 / store.speed}ms` }}
              />
            </div>
          </div>
        )}
      </div>

      <BattleShortcuts items={items} spells={spells} autoSlots={autoSlots} mana={mana} isEn={isEn} />

      <div id="battle-history" className="ii-battle-log" popover={compactHistory ? 'auto' : undefined}>
        <div className="ii-log-buttons">
          <button type="button" onClick={() => setHistory(history === 'battle' ? null : 'battle')}
            aria-expanded={history === 'battle'} title={isEn ? 'Battle log' : 'Diário de batalha'}>
            <List size={15} />{isEn ? 'Combat' : 'Combate'}
          </button>
          <button type="button" onClick={() => setHistory(showDeathLog ? null : 'deaths')}
            aria-expanded={showDeathLog} title={isEn ? 'Death history' : 'Histórico de mortes'}>
            <Skull size={15} />{isEn ? 'Deaths' : 'Mortes'}
            {deathHistory.length > 0 && <b data-unseen={hasUnseenDeath}>{deathHistory.length}</b>}
          </button>
          <button type="button" onClick={() => setHistory(history === 'stats' ? null : 'stats')}
            aria-expanded={history === 'stats'} title={isEn ? 'Enemy attributes' : 'Atributos do inimigo'}>
            <ChartColumn size={15} />{isEn ? 'Stats' : 'Estatísticas'}
          </button>
          <button type="button" onClick={() => setHistory(history ? null : 'battle')}
            aria-expanded={!!history} aria-label={history ? (isEn ? 'Collapse' : 'Recolher') : (isEn ? 'Expand' : 'Expandir')}>
            <ChevronDown size={16} />
          </button>
        </div>

      {history === 'battle' && <div className="ii-entries" tabIndex={0} role="region" aria-label={t.log}>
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
      </div>}
        <TabBoundary isEn={isEn}>
          {showDeathLog && <DeathLogPanel deaths={deathHistory} isEn={isEn} />}
          {history === 'stats' && (
            <EnemyStatsPanel base={store.enemyBase} enemy={store.enemy} statuses={store.enemyStatuses}
              activeDebuff={activeDebuff} isEn={isEn} />
          )}
        </TabBoundary>
      </div>
    </div>
  )
}
