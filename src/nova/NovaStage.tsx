import { lazy, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play, ScrollText, X } from 'lucide-react'
import TabBoundary from '../components/TabBoundary'
import UnitSprite from '../components/UnitSprite'
import { EnemyEffects, HeroEffects } from '../components/battle/BattleEffects'
import { BattleFloats, useBattleFloats } from '../components/battle/BattleFloats'
import BattleLog from '../components/battle/BattleLog'
import { battleNames, useDeathLog, usePartyFollowers } from '../components/battle/useBattleInfo'
import { BIOME_INFO } from '../data/biomes'
import { npcClassLabel } from '../formulas/npcs'
import { partySlotColor } from '../lib/partySlots'
import { useBattleView } from '../hooks/useBattleView'
import { useSpeedControls } from '../hooks/useSpeedControls'
import { useT } from '../i18n/useT'
import { saveContext } from '../infrastructure/saveSession'
import { ATTACK_MS, VICTORY_MS } from '../modules/fight/clock'
import { useMapStore } from '../store/mapStore'
import { useSettingsStore } from '../store/settingsStore'
import { useSpellStore } from '../store/spellStore'
import NovaMotes from './NovaMotes'
import Person from './Person'
import { RoomPicture, RoomStrip } from './RoomStage'

const DeathLogPanel = lazy(() => import('../components/DeathLogPanel'))
const EnemyStatsPanel = lazy(() => import('../components/EnemyStatsPanel'))

// The two fighters keep their original 212-unit separation. Followers no longer take ground space.
const LINE_UP = { width: 384, height: 256 }

const ROOMS: Record<string, [string, string]> = {
  home: ['Casa', 'Home'], market: ['Mercado', 'Market'], tileMarket: ['Mercado de peças', 'Tile market'],
  tower: ['Torre Azul', 'Blue Tower'], whiteTower: ['Torre Branca', 'White Tower'],
  redTower: ['Torre Vermelha', 'Red Tower'], redTowerVictory: ['Torre conquistada', 'Tower conquered'],
  redTowerBlocked: ['Masmorra selada', 'Dungeon sealed'],
}

const short = (value: number) => value < 1e5 ? value : value < 1e6 ? `${Math.floor(value / 1e3)}k` : `${(value / 1e6).toFixed(1)}M`

type History = 'battle' | 'deaths' | 'stats'

export default function NovaStage({ paused, roomOpen, onRoom, onFollower }: { onFollower(id: string): void; paused: boolean; roomOpen: boolean; onRoom(): void }) {
  const { store, motion, heroMotion, isPlayerAttacking, slotAttacking, enemyMotion } = useBattleView()
  const { floats, playerHit, enemyHit } = useBattleFloats(store, motion)
  const t = useT()
  const lang = useSettingsStore(s => s.lang)
  const en = lang === 'en'
  const biome = useMapStore(s => s.biome)
  const scene = useMapStore(s => s.scene)
  const dungeon = useMapStore(s => !!s.dungeonRun)
  const debuff = useSpellStore(s => s.activeDebuff)
  const followers = usePartyFollowers()
  const { enemyDisplayName, enemyModifierText, heroName } = battleNames(store, en)
  const night = useSettingsStore(s => s.theme === 'dark')
  const inRoom = scene !== 'map'
  const { enemy, phase, winner } = store
  const over = phase === 'over'

  const stage = useRef<HTMLElement>(null)
  const [size, setSize] = useState({ unit: 1, scenery: 2 })
  const [history, setHistory] = useState<History | null>(null)
  const { deathHistory, hasUnseenDeath } = useDeathLog(history === 'deaths')

  // Scale both fighters together, leaving headroom for the HUD on short phones.
  useLayoutEffect(() => {
    const el = stage.current!
    const measure = () => {
      const { clientWidth: w, clientHeight: h } = el
      const headroom = h < 246 ? 122 : 144 // stacked header or single row, including ground margin
      const unit = Math.min(w / LINE_UP.width, h / LINE_UP.height, Math.max(.5, (h - headroom) / 113), w > 1100 ? 2.4 : 1.6)
      setSize({ unit, scenery: Math.max(1.5, Math.ceil(h / 128) / 2) })
      // The guardian trial is a dialog, outside the stage it has to cover.
      const root = document.documentElement.style
      root.setProperty('--stage-w', `${w}px`)
      root.setProperty('--stage-h', `${h}px`)
    }
    measure()
    if (el.clientWidth >= 560 && el.clientHeight >= 560) setHistory('battle')
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // The hero walks to the next enemy: the scenery moves, no time is added to the fight.
  const speed = Math.max(0.1, store.speed)
  const scenery = useRef<HTMLDivElement>(null)
  const camera = useRef({ encounter: -1, start: 0, position: 0 })
  const follow = useCallback((encounter: number, distance: number) => {
    const cur = camera.current
    if (cur.encounter !== encounter) {
      cur.start = cur.position
      cur.encounter = encounter
    }
    cur.position = cur.start + distance * size.unit
    scenery.current?.style.setProperty('--walked', cur.position + 'px')
  }, [size.unit])

  const attackMs = ATTACK_MS / speed
  const hitDuration = `${attackMs * 0.22}ms`
  const combo = store.comboSize > 1 && !over
  const fury = Math.min(100, enemy.fury / Math.max(1, enemy.furyMax) * 100)
  const furyLabel = `${en ? 'Fury' : 'Fúria'}: ${Math.floor(enemy.fury)}/${enemy.furyMax}`
  const dots = combo && (
    <div className="nv-combo" data-side={store.attacker}>
      {Array.from({ length: store.comboSize }, (_, i) => <i key={i} data-on={i < store.hitsLeft} />)}
    </div>
  )

  // A room starts with its art in full view; the open log comes back with the fight.
  const [roomHistory, setRoomHistory] = useState(false)
  useEffect(() => setRoomHistory(false), [scene])
  const shown = inRoom && !roomHistory ? null : history
  const showHistory = (next: History | null) => { setHistory(next); setRoomHistory(true) }

  const historyTabs: [History, string][] = [
    ['battle', en ? 'Combat' : 'Combate'], ['deaths', en ? 'Deaths' : 'Mortes'], ['stats', en ? 'Enemy' : 'Inimigo'],
  ]

  // On the stage where there is room; on a phone, the last button of the battle bar.
  const historyButton = (className: string, label: ReactNode) => (
    <button type="button" className={className} title={en ? 'History' : 'Histórico'} aria-label={en ? 'History' : 'Histórico'}
      onClick={() => showHistory(history ?? 'battle')}>
      {label}{hasUnseenDeath && <b title={en ? 'Unseen death' : 'Morte ainda não vista'} />}
    </button>
  )

  return (
    <section ref={stage} id="battle-panel" className="nv-stage" data-room={inRoom} data-dungeon={dungeon} aria-label={en ? 'Battle' : 'Batalha'} style={{
      '--line': LINE_UP.width, '--unit': size.unit, '--scenery': size.scenery,
    } as CSSProperties}>
      <div ref={scenery} className="nv-scenery" />
      {!inRoom && !dungeon && <NovaMotes biome={biome} night={night} moving={motion && store.speed > 0} />}
      <RoomPicture />

      <header className="nv-place">
        <h1>{inRoom ? ROOMS[scene]?.[en ? 1 : 0] : BIOME_INFO[biome].arena[lang]}</h1>
        <p>{dungeon ? (en ? 'Dungeon' : 'Masmorra')
          : biome === 'forest' ? (en ? 'First floor' : 'Primeiro andar') : (en ? 'Second floor' : 'Segundo andar')}</p>
        {saveContext.slot !== 'default' && <b>Sandbox {saveContext.slot.slice(-1)}</b>}
      </header>

      {!inRoom && followers.length > 0 && (
        <div className="nv-party" role="group" aria-label={en ? 'Party' : 'Grupo'}>
          {followers.slice(0, 3).map(({ npc, slotId }) => {
            const label = [en ? npc.nameEn : npc.name, npcClassLabel(npc.class, en)].join(' · ')
            return (
              <button type="button" key={slotId} title={label} aria-label={label} onClick={() => onFollower(npc.id)}
                style={{ '--ring': partySlotColor(slotId) } as CSSProperties}>
                <span><Person npc={npc} /></span>
              </button>
            )
          })}
        </div>
      )}

      {!inRoom && <div className="nv-ground">
        <div className="nv-hero">
          <div className="nv-above">
            <HeroEffects store={store} isEn={en} />
            {store.attacker === 'player' && dots}
          </div>
          <div key={store.turn} className={isPlayerAttacking ? 'ii-unit anim-attack-right' : 'ii-unit'} style={{ animationDuration: `${attackMs}ms` }}>
            <UnitSprite side="player" isHit={playerHit} hitDuration={hitDuration} heroMotion={heroMotion} onTravel={follow} />
          </div>
        </div>
        <div className="nv-enemy" data-kind={enemy.monsterVariant} data-gone={over && winner === 'player'}>
          <button type="button" className="nv-plate" key={store.encounterId} onClick={() => setHistory('stats')}
            title={en ? 'See the enemy attributes' : 'Ver os atributos do inimigo'}>
            <strong>{enemyDisplayName} <span>{en ? 'Lv.' : 'Nv.'} {enemy.level}</span></strong>
            {enemyModifierText && <small data-rarity={enemy.enraged ? 'enraged' : enemy.rarity} data-kind={enemy.monsterVariant}>{enemyModifierText}</small>}
            <span className="nv-bar" data-kind="health">
              <i style={{ width: `${Math.max(0, enemy.hp / Math.max(1, enemy.maxHp) * 100)}%` }} />
              <span>{short(Math.max(0, Math.floor(enemy.hp)))} / {short(Math.round(enemy.maxHp))}</span>
            </span>
            <span className="nv-fury" role="img" aria-label={furyLabel} title={furyLabel}><i style={{ width: `${fury}%` }} /></span>
          </button>
          <div className="nv-above">
            {store.attacker === 'enemy' && dots}
            <EnemyEffects store={store} isEn={en} />
          </div>
          <div className={slotAttacking ? 'ii-unit anim-attack-left' : 'ii-unit'} style={{ animationDuration: `${attackMs}ms` }}>
            <UnitSprite side="enemy" slotAttacking={slotAttacking} isHit={enemyHit} hitDuration={hitDuration} monsterType={enemy.monsterType} monsterRarity={enemy.rarity}
              enraged={enemy.enraged} monsterVariant={enemy.monsterVariant} enemyMotion={enemyMotion} attackDurationMs={attackMs} />
          </div>
        </div>
        <BattleFloats floats={floats} />
        {over && <div className="nv-result" data-winner={winner}>
          <strong>{winner === 'player' ? t.victory : t.defeat}</strong>
          <i><b key={store.turn} className="anim-fill-bar" style={{ animationDuration: `${VICTORY_MS / speed}ms` }} /></i>
        </div>}
      </div>}

      {shown ? (
        <section className="nv-history" data-view={shown} aria-label={en ? 'History' : 'Histórico'}>
          <div role="group">
            {historyTabs.map(([id, label]) => (
              <button key={id} type="button" aria-pressed={shown === id} onClick={() => showHistory(id)}>
                {label}{id === 'deaths' && deathHistory.length > 0 && <b data-unseen={hasUnseenDeath}>{deathHistory.length}</b>}
              </button>
            ))}
            <button type="button" aria-label={en ? 'Close history' : 'Fechar histórico'} onClick={() => inRoom ? setRoomHistory(false) : setHistory(null)}><X size={20} /></button>
          </div>
          <div className="nv-history-body dark nv-night">
            {shown === 'battle' && <BattleLog store={store} heroName={heroName} enemyDisplayName={enemyDisplayName} isEn={en} />}
            <TabBoundary isEn={en}>
              {shown === 'deaths' && <DeathLogPanel deaths={deathHistory} isEn={en} />}
              {shown === 'stats' && (
                <EnemyStatsPanel base={store.enemyBase} enemy={enemy} statuses={store.enemyStatuses} activeDebuff={debuff} isEn={en} />
              )}
            </TabBoundary>
          </div>
        </section>
      ) : historyButton('nv-history-open', en ? 'History' : 'Histórico')}

      {inRoom ? <RoomStrip en={en} open={roomOpen} onRoom={onRoom} />
        : <Pace paused={paused} en={en}>{historyButton('nv-pace-history', <ScrollText size={20} />)}</Pace>}
    </section>
  )
}

function Pace({ paused, en, children }: { paused: boolean; en: boolean; children: ReactNode }) {
  const t = useT()
  const pace = useSpeedControls(paused)
  const pauseLabel = pace.isPaused ? (en ? 'Resume' : 'Continuar') : (en ? 'Pause' : 'Pausar')
  const lower = en ? 'Show lower speeds' : 'Mostrar velocidades menores'
  const higher = en ? 'Show higher speeds' : 'Mostrar velocidades maiores'
  return (
    <div className="nv-pace" role="group" aria-label={t.speed}>
      <button type="button" title={pauseLabel} aria-label={pauseLabel} onClick={pace.handlePauseToggle}>
        {pace.isPaused ? <Play size={20} fill="currentColor" /> : <Pause size={20} fill="currentColor" />}
      </button>
      <button type="button" title={lower} aria-label={lower} disabled={pace.visibleSpeedStart <= 1} onClick={() => pace.shiftSpeedWindow(-1)}>
        <ChevronLeft size={20} />
      </button>
      {pace.speeds.map(({ s, time, active, resume, low, recommended, select }) => (
        <button key={s} type="button" className="nv-speed" aria-pressed={active} data-resume={resume} data-low={low} data-best={recommended}
          title={recommended ? (en ? 'Recommended: highest sustainable speed' : 'Recomendada: maior velocidade sustentável') : undefined} onClick={select}>
          {s}×<small>{time === null ? '∞' : time > 999 ? '999+s' : `${Math.ceil(time)}s`}</small>
        </button>
      ))}
      <button type="button" title={higher} aria-label={higher} onClick={() => pace.shiftSpeedWindow(1)}><ChevronRight size={20} /></button>
      <button type="button" className="nv-skip" disabled={pace.skipDisabled} onClick={pace.handleSkip}>
        {t.skip} <b>{pace.wholeCharges}/{pace.maxSkipCharges}</b>
        {pace.chargeFill !== null && <i style={{ width: `${pace.chargeFill}%` }} />}
      </button>
      {children}
    </div>
  )
}
