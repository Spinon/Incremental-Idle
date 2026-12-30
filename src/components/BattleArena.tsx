import { lazy, useEffect, useRef, useState } from 'react'
import { useSpellStore } from '../store/spellStore'
import { useBattleView } from '../hooks/useBattleView'
import { useUIStore } from '../store/uiStore'
import { BIOME_INFO } from '../data/biomes'
import { useMapStore } from '../store/mapStore'
import { partySlotColor } from '../lib/partySlots'
import { useT } from '../i18n/useT'
import { cn } from '../lib/utils'
import { useSettingsStore } from '../store/settingsStore'
import { ATTACK_MS } from '../modules/fight/clock'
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
import { EnemyEffects, HeroEffects } from './battle/BattleEffects'
import { BattleFloats, useBattleFloats } from './battle/BattleFloats'
import BattleLog from './battle/BattleLog'
import { battleNames, useDeathLog, usePartyFollowers } from './battle/useBattleInfo'
import BattleShortcuts from './BattleShortcuts'
import { useMediaQuery } from '../hooks/useMediaQuery'
import './BattleArena.css'
import PartyNpcSprite from './icons/party/PartyNpcSprite'
import TabBoundary from './TabBoundary'

const DeathLogPanel = lazy(() => import('./DeathLogPanel'))
const EnemyStatsPanel = lazy(() => import('./EnemyStatsPanel'))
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
  const { store, mana, derivedStats, items, spells, autoSlots, motion, heroMotion, isPlayerAttacking, slotAttacking, enemyMotion } = useBattleView()
  const biome      = useMapStore(s => s.biome)
  const t          = useT()
  const lang       = useSettingsStore(s => s.lang)
  const isEn       = lang === 'en'

  const activeDebuff    = useSpellStore(s => s.activeDebuff)
  const heroLevel = useHeroStore(s => s.level)
  const { enemyDisplayName, enemyModifierText, heroName } = battleNames(store, isEn)
  const healthLabel = isEn ? 'Health' : 'Vida'
  const levelLabel = isEn ? 'Lv.' : 'Nv.'
  const enemyResourceLabel = isEn ? 'Fury' : 'Fúria'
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
  const { deathHistory, hasUnseenDeath } = useDeathLog(showDeathLog)

  const { floats, playerHit, enemyHit } = useBattleFloats(store, motion)
  const partyFollowers = usePartyFollowers()

  const animationSpeed = Math.max(0.1, store.speed)
  const lunging = isPlayerAttacking || (heroMotion?.action === 'finish' && heroMotion.appearance.attack.kind === 'melee')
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
          <HeroEffects store={store} isEn={isEn} />
          <div
            key={`player-${store.turn}`}
            className={cn('ii-unit', lunging && 'anim-attack-right')}
            style={lunging ? { animationDuration: attackDur } : undefined}
          >
            <UnitSprite side="player" isHit={playerHit} hitDuration={hitDur} heroMotion={heroMotion} />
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
          <EnemyEffects store={store} isEn={isEn} />
          <div
            className={cn('ii-unit', slotAttacking && 'anim-attack-left')}
            style={slotAttacking ? { animationDuration: attackDur } : undefined}
          >
            <UnitSprite
              side="enemy"
              slotAttacking={slotAttacking}
              isHit={enemyHit}
              hitDuration={hitDur}
              monsterType={store.enemy.monsterType}
              monsterRarity={store.enemy.rarity}
              enraged={store.enemy.enraged}
              monsterVariant={store.enemy.monsterVariant}
              enemyMotion={enemyMotion}
              attackDurationMs={ATTACK_MS / animationSpeed}
            />
          </div>
        </div>

        {/* Floating numbers — after sprites so they render on top */}
        <BattleFloats floats={floats} />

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

      {history === 'battle' && <BattleLog store={store} heroName={heroName} enemyDisplayName={enemyDisplayName} isEn={isEn} />}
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
