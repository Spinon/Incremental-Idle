import { automaticTower } from '../modules/scene/interiors'
import { useState, useRef, useLayoutEffect } from 'react'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { Castle, ChevronDown, ChevronUp, Droplet, Flame, FlaskConical, Heart, House,
  Maximize2, Pause, Skull, Sparkles, Store, Swords, TriangleAlert, Trophy, X } from 'lucide-react'
import houseArt from '../assets/interiors/house.webp'
import marketArt from '../assets/interiors/market.webp'
import tileMarketArt from '../assets/interiors/tiles.webp'
import portalArt from '../assets/interiors/portal.webp'
import starsArt from '../assets/interiors/stars.webp'
import dungeonArt from '../assets/interiors/dungeon.webp'
import sealedArt from '../assets/interiors/sealed.webp'
import { useHeroStore } from '../store/heroStore'
import { useBattleView, useFloatExpiry, useNewHits } from '../hooks/useBattleView'
import { useUIStore } from '../store/uiStore'
import { gridKey, useMapStore } from '../store/mapStore'
import { useSettingsStore } from '../store/settingsStore'
import { useSpellStore } from '../store/spellStore'
import { STATUS_ICONS, STATUS_LABEL_EN, STATUS_LABEL_PT } from '../types/element'
import { SPELL_ICONS, SPELL_MAP } from '../data/spells'
import { SpellGlyph } from './SpellGlyph'
import { MONSTER_MAP } from '../data/monsters'
import { HeroSprite } from './icons/hero/HeroComposer'
import { MonsterSprite, MONSTER_PIXEL_SPRITES } from './icons/MonsterSprites'
import { cn } from '../lib/utils'
import MiniBattleHistory from './MiniBattleHistory'
import './MiniBattlePlayer.css'

const MINI_RARITY_BORDER: Record<string, string> = {
  common:   'border-slate-500/70',
  uncommon: 'border-green-500/70',
  rare:     'border-blue-500/70',
  epic:     'border-purple-500/70',
  set:      'border-yellow-400/70',
  unique:   'border-orange-500/70',
}

function interiorArt({ scene, grid, playerPos }: ReturnType<typeof useMapStore.getState>) {
  switch (scene) {
    case 'home': return houseArt
    case 'market': return marketArt
    case 'tileMarket': return tileMarketArt
    case 'tower': return Object.values(grid).filter(tile => tile.content.type === 'blueTower' && tile.explored).length > 1
      ? portalArt : starsArt
    case 'whiteTower': return starsArt
    case 'redTower': {
      const tile = grid[gridKey(playerPos.x, playerPos.y)]
      return tile?.content.type === 'redTower' && tile.explored ? sealedArt : dungeonArt
    }
    case 'redTowerBlocked':
    case 'redTowerVictory': return sealedArt
    default: return undefined
  }
}

function MiniBar({ label, current, max, kind = 'hp' }: {
  label: string; current: number; max: number; kind?: 'hp' | 'mana' | 'fury'
}) {
  const pct = max > 0 ? Math.max(0, Math.min(100, current / max * 100)) : 0
  const Icon = kind === 'hp' ? Heart : kind === 'mana' ? Droplet : Flame
  const value = `${Math.floor(current)}/${Math.round(max)}`

  return (
    <span className="mini-bar" data-kind={kind} title={`${label}: ${value}`}>
      <span className="sr-only">{label}: </span>
      <span className="mini-track"><span style={{ width: `${pct}%` }} /></span>
      <Icon size={14} fill="currentColor" aria-hidden />
      <strong>{value}</strong>
      {kind === 'hp' && pct <= 30 && <TriangleAlert className="mini-low" size={13} aria-hidden />}
    </span>
  )
}

function SlotFace({ icon, auto, remaining, cooldown, cost, short }: {
  icon: React.ReactNode; auto: boolean; remaining: number; cooldown?: number; cost?: number; short?: boolean
}) {
  return (
    <>
      <span className="mini-icon">
        <span>{icon}</span>
        {remaining > 0 && (
          <span className="mini-cooldown">
            <svg viewBox="0 0 32 32" aria-hidden>
              <circle cx="16" cy="16" r="14" pathLength="100" fill="none" stroke="currentColor"
                strokeWidth="2" strokeDasharray={`${Math.min(100, 100 * remaining / (cooldown || remaining))} 100`} />
            </svg>
            {remaining}t
          </span>
        )}
      </span>
      {cost != null && (
        <span className="mini-cost" data-short={short}>
          <Droplet size={10} fill={short ? 'none' : 'currentColor'} aria-hidden />{cost}{short && '!'}
        </span>
      )}
      {auto && <span className="mini-auto">A</span>}
    </>
  )
}

function MiniAutoBar({ kind }: { kind: 'home' | 'market' | 'tower' | 'redTower' | 'whiteTower' }) {
  const sceneAuto = useUIStore(s => s.sceneAuto)
  const lang = useSettingsStore(s => s.lang)
  const hasTeleportTarget = useMapStore(s => kind === 'tower' && !!automaticTower(s))
  const isEn = lang === 'en'

  if (!sceneAuto.active || sceneAuto.kind !== kind || sceneAuto.durationMs <= 0) return null

  const pct = Math.max(0, Math.min(100, (sceneAuto.elapsedMs / sceneAuto.durationMs) * 100))
  const sec = Math.ceil(Math.max(0, (sceneAuto.durationMs - sceneAuto.elapsedMs) / 1000))
  const fill = kind === 'tower' ? 'bg-sky-500/80' : kind === 'redTower' ? 'bg-red-500/80' : kind === 'market' ? 'bg-indigo-500/80' : 'bg-red-500/80'
  const text = sceneAuto.paused
    ? (isEn ? 'Auto paused' : 'Auto pausado')
    : kind === 'home' ? (isEn ? `New journey in ${sec}s` : `Nova jornada em ${sec}s`)
    : hasTeleportTarget ? (isEn ? `Teleporting in ${sec}s` : `Teleportando em ${sec}s`)
    : (isEn ? `Leaving in ${sec}s` : `Saindo em ${sec}s`)

  return (
    <div className="mini-timer">
      <div className="mini-progress">
        <div className={fill} style={{ width: `${pct}%` }} />
      </div>
      {text}
    </div>
  )
}

export default function MiniBattlePlayer() {
  const show = useUIStore(s => s.showMiniPlayer)
  const [width, setWidth] = useState<number>()
  return show ? <VisibleMini width={width} setWidth={setWidth} /> : null
}

function VisibleMini({ width, setWidth }: { width?: number; setWidth: (value: number) => void }) {
  const setShow = useUIStore(s => s.setShowMiniPlayer)
  const setActiveTab = useUIStore(s => s.setActiveTab)
  const pauseSceneAuto = useUIStore(s => s.pauseSceneAuto)

  const { store, derivedStats, mana, items, spells, motion, heroMotion, enemyMotion } = useBattleView()
  const { player, enemy, phase, winner, log, speed: battleSpeed } = store
  const heroLevel = useHeroStore(s => s.level)
  const heroConfig = useHeroStore(s => s.heroConfig)
  const gold = useHeroStore(s => s.gold)
  const scene = useMapStore(s => s.scene)
  const biome = useMapStore(s => s.biome)
  const art = useMapStore(interiorArt)
  const defeatPending = useMapStore(s => s.defeatPending)
  const stuckPending = useMapStore(s => s.stuckPending)
  const lang = useSettingsStore(s => s.lang)
  const isEn = lang === 'en'
  const buffs = useSpellStore(s => s.activeBuffs)
  const activeTab = useUIStore(s => s.activeTab)
  const narrow = useMediaQuery('(max-width: 719px)')
  const normalDock = useState(false)
  const partyDock = useState(true)
  const achievementDock = useState(true)
  const [collapsed, setCollapsed] = !narrow ? normalDock
    : activeTab === 'party' ? partyDock : activeTab === 'achievements' ? achievementDock : normalDock
  const [openQuickslots, setOpenQuickslots] = useState<'consumables' | 'spells' | null>(null)
  const anchor = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const resize = useRef<{ x: number; width: number; direction: number } | null>(null)

  // Reveal the requested shortcuts inside the dock without scrolling the active tab.
  useLayoutEffect(() => {
    const player = panel.current
    const slots = player?.querySelector<HTMLElement>('.mini-slots')
    if (!player || !slots || collapsed) return
    const reveal = () => {
      const last = slots.lastElementChild as HTMLElement | null
      if (!last) return
      const overflow = last.getBoundingClientRect().bottom - player.getBoundingClientRect().bottom
      if (overflow > 0) player.scrollTop += overflow + 3
    }
    const observer = new ResizeObserver(reveal)
    observer.observe(player)
    reveal()
    return () => observer.disconnect()
  }, [openQuickslots, collapsed, art])

  // The dock stays in the tree. Only fixed mobile layouts need space above the nav.
  useLayoutEffect(() => {
    const dock = anchor.current!
    const shell = dock.closest<HTMLElement>('.ii-shell')
    if (!shell) return
    const mobile = window.matchMedia('(width < 1024px)')
    const reserveSpace = () => {
      if (mobile.matches) shell.style.setProperty('--ii-mini-height', `${dock.offsetHeight}px`)
      else shell.style.removeProperty('--ii-mini-height')
    }
    const observer = new ResizeObserver(reserveSpace)
    observer.observe(dock)
    mobile.addEventListener('change', reserveSpace)
    reserveSpace()
    return () => {
      observer.disconnect()
      mobile.removeEventListener('change', reserveSpace)
      shell.style.removeProperty('--ii-mini-height')
    }
  }, [])

  function resizeTo(next: number) {
    const available = anchor.current!.clientWidth
    setWidth(Math.min(available, Math.max(260, next)))
  }

  // Restart the flash in place. Rekeying the target recreated an empty
  // canvas on the exact frame when a projectile should touch it.
  const heroUnit = useRef<HTMLSpanElement>(null)
  const enemyUnit = useRef<HTMLSpanElement>(null)
  function clearFlash(event: React.AnimationEvent<HTMLSpanElement>) {
    if (event.target === event.currentTarget) event.currentTarget.classList.remove('anim-flash')
  }
  function flash(unit: HTMLSpanElement | null) {
    if (!unit) return
    unit.classList.add('anim-flash')
    for (const animation of unit.getAnimations()) {
      if (animation instanceof CSSAnimation && animation.animationName === 'flash-hit') {
        animation.currentTime = 0
      }
    }
  }

  // ── Floating texts ────────────────────────────────────────────────────────
  interface FloatEntry { id: number; text: string; side: 'player' | 'enemy'; color: string; stack: number }
  const [floats,     setFloats]     = useState<FloatEntry[]>([])
  const floatIdRef   = useRef(0)
  const expire = useFloatExpiry(1100)
  useNewHits(log, store.skipAnim || !motion || collapsed, entries => {
    const nextFloats: FloatEntry[] = []
    entries.forEach((entry, index) => {
      const hitsPlayer = entry.defender === player.name

      let text  = ''
      let color = ''

      if (entry.missed) {
        text  = 'MISS'
        color = 'text-slate-400'
      } else if (entry.spell) {
        const { spell } = entry
        if (spell.effectType === 'damage') {
          text  = `-${spell.value}`
          color = 'text-yellow-300'
          flash(enemyUnit.current)
        } else if (spell.effectType === 'heal') {
          text  = `+${spell.value}`
          color = 'text-emerald-400'
        } else {
          text  = spell.icon
          color = 'text-blue-300'
        }
      } else if (entry.isCrit) {
        text  = `⚡-${entry.dmg}`
        if (entry.weaponEffect) text = `${entry.weaponEffect.icon} ${text}`
        color = 'text-amber-300 text-[13px]'
        if (hitsPlayer) flash(heroUnit.current)
        else            flash(enemyUnit.current)
      } else if (entry.weaponEffect) {
        text  = entry.dmg > 0 ? `${entry.weaponEffect.icon} -${entry.dmg}` : entry.weaponEffect.icon
        color = hitsPlayer ? 'text-red-400' : 'text-yellow-300'
        if (entry.dmg > 0) {
          if (hitsPlayer) flash(heroUnit.current)
          else            flash(enemyUnit.current)
        }
      } else {
        text  = `-${entry.dmg}`
        color = hitsPlayer ? 'text-red-400' : 'text-yellow-300'
        if (hitsPlayer) flash(heroUnit.current)
        else            flash(enemyUnit.current)
      }

      if (!text) return

      const side: 'player' | 'enemy' = hitsPlayer ? 'player' : 'enemy'
      const id = ++floatIdRef.current
      nextFloats.push({ id, text, side, color, stack: index })
      expire(() => setFloats(prev => prev.filter(f => f.id !== id)))
    })

    if (nextFloats.length > 0) {
      setFloats(prev => [...prev.slice(-4), ...nextFloats].slice(-6))
    }
  })

  function openBattleTabAndPause() {
    pauseSceneAuto()
    setActiveTab('battle')
    setShow(false)
  }

  function toggleQuickslotDrawer(kind: 'consumables' | 'spells') {
    setOpenQuickslots(current => current === kind ? null : kind)
  }

  const home = scene === 'home'
  const market = scene === 'market' || scene === 'tileMarket'
  const victory = scene === 'redTowerVictory'
  const blocked = scene === 'redTowerBlocked'
  const interior = !!art
  const timerKind = market ? 'market' : home || scene === 'tower' || scene === 'redTower' || scene === 'whiteTower' ? scene : null
  const timer = timerKind && <MiniAutoBar kind={timerKind} />
  const SceneIcon = home ? House : market ? Store : victory ? Trophy : interior ? Castle : Swords
  const title = home ? (isEn ? 'Home' : 'Casa')
    : scene === 'market' ? (isEn ? 'Market' : 'Mercado')
    : scene === 'tileMarket' ? (isEn ? 'Tile Market' : 'Mercado de Tiles')
    : scene === 'tower' ? (isEn ? 'Blue Tower' : 'Torre Azul')
    : scene === 'whiteTower' ? (isEn ? 'White Tower' : 'Torre Branca')
    : scene === 'redTower' ? (isEn ? 'Red Tower' : 'Torre Vermelha')
    : blocked ? (isEn ? 'Dungeon sealed' : 'Masmorra selada')
    : victory ? (isEn ? 'Tower conquered' : 'Torre conquistada')
    : (isEn ? 'Battle' : 'Batalha')
  const openLabel = home ? (isEn ? 'Open home' : 'Abrir casa')
    : scene === 'market' ? (isEn ? 'Open market' : 'Abrir mercado')
    : scene === 'tileMarket' ? (isEn ? 'Open tile market' : 'Abrir mercado de tiles')
    : scene === 'tower' ? (isEn ? 'Open blue tower' : 'Abrir torre azul')
    : scene === 'whiteTower' ? (isEn ? 'Open white tower' : 'Abrir torre branca')
    : scene === 'redTower' || blocked ? (isEn ? 'Open red tower' : 'Abrir torre vermelha')
    : victory ? (isEn ? 'Open red tower victory' : 'Abrir vitoria da torre vermelha')
    : (isEn ? 'Open battle tab' : 'Abrir aba de batalha')
  const toggleLabel = collapsed
    ? (isEn ? 'Expand mini player' : 'Expandir mini player')
    : (isEn ? 'Collapse mini player' : 'Recolher mini player')
  const closeLabel = isEn ? 'Close mini player' : 'Fechar mini player'
  const resizeLabel = isEn ? 'Resize mini battle' : 'Redimensionar mini batalha'
  const enemyTemplate = MONSTER_MAP.get(enemy.monsterType ?? '')
  const enemyName   = isEn ? (enemy.nameEn ?? enemy.name) : (enemy.namePt ?? enemy.name)
  const statusLabels = isEn ? STATUS_LABEL_EN : STATUS_LABEL_PT
  const heroName = player.name === 'Hero' ? (isEn ? 'Adventurer' : 'Aventureiro') : player.name
  const level = isEn ? 'Lv.' : 'Nv.'
  const enemyVisual = enemyTemplate && MONSTER_PIXEL_SPRITES[enemyTemplate.id]
    ? (
      <MonsterSprite
        monsterId={enemyTemplate.id}
        rarity={enemy.rarity}
        enraged={enemy.enraged}
        variant={enemy.monsterVariant}
        size={82}
        motion={enemyMotion}
      />
    )
    : (
      <span className="text-[38px] leading-none">
        {enemyTemplate?.emoji ?? '👾'}
      </span>
    )

  const health = (unit: typeof player, name: string) => (
    <MiniBar label={`${name} · ${isEn ? 'HP' : 'Vida'}`} current={unit.hp} max={unit.maxHp} />
  )

  return (
    <div className="ii-mini-anchor" ref={anchor}>
      <div className="mini-stack" style={{ width }}>
      <div
        ref={panel} id="mini-battle-player"
        role="region" aria-label={isEn ? 'Mini battle' : 'Mini batalha'}
        onKeyDown={event => {
          if (event.key === 'Escape' && openQuickslots && !collapsed && !interior) {
            event.currentTarget.querySelector<HTMLButtonElement>('.mini-groups [aria-expanded="true"]')?.focus()
            setOpenQuickslots(null)
          }
        }}
      >
        <div className="mini-header">
          {collapsed ? (
            <button type="button" className="mini-open" title={openLabel} aria-label={openLabel}
              onClick={openBattleTabAndPause}>
              <SceneIcon size={17} aria-hidden />
              {interior && title}
            </button>
          ) : (
            <span className="mini-open"><SceneIcon size={17} aria-hidden />{title}</span>
          )}
          {collapsed && !interior ? (
            <div className="mini-summary">
              {health(player, heroName)}
              {health(enemy, enemyName)}
            </div>
          ) : !interior && (
            <span className="mini-speed">
              {battleSpeed ? `${battleSpeed}×` : <Pause size={13} aria-label={isEn ? 'Paused' : 'Pausado'} />}
            </span>
          )}
          <button type="button" className="mini-collapse" title={toggleLabel} aria-label={toggleLabel}
            aria-expanded={!collapsed} aria-controls="ii-mini-content" onClick={() => setCollapsed(!collapsed)}>
            {collapsed ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
          </button>
          <button type="button" title={closeLabel} aria-label={closeLabel} onClick={() => {
            setShow(false)
            document.getElementById('mini-toggle')?.focus()
          }}>
            <X size={18} />
          </button>
        </div>

        <div id="ii-mini-content" hidden={collapsed}>
          {art ? (
            <div className="mini-interior" data-scene={scene}>
              <img src={art} alt="" draggable={false} />
              <div className="mini-interior-content">
                <strong>{home && stuckPending ? (isEn ? 'Map blocked' : 'Mapa bloqueado')
                  : home && defeatPending ? (isEn ? 'Defeated' : 'Derrotado') : title}</strong>
                {market && <small>{gold} {isEn ? 'gold' : 'ouro'}</small>}
                <button type="button" onClick={openBattleTabAndPause}>
                  {victory ? (isEn ? 'Open reward summary' : 'Abrir resumo das recompensas') : openLabel}
                  <Maximize2 size={14} aria-hidden />
                </button>
                {timer}
              </div>
            </div>
          ) : (
            <>
              <div className="mini-arena" data-biome={biome}>
                {[player, enemy].map((unit, i) => {
                  const name = i ? enemyName : heroName
                  const statuses = i ? store.enemyStatuses : store.heroStatuses
                  return (
                    <div key={i} className="mini-side">
                      <div className="mini-name">
                        <strong title={name}>{name}</strong>
                        <span>{level} {i ? unit.level : heroLevel}</span>
                      </div>
                      {health(unit, name)}
                      {i ? <MiniBar kind="fury" label={isEn ? 'Fury' : 'Fúria'} current={enemy.fury} max={enemy.furyMax} />
                        : <MiniBar kind="mana" label="Mana" current={mana} max={derivedStats.maxMana} />}
                      <div className="mini-status">
                        {statuses.map(s => (
                          <span key={s.element} title={statusLabels[s.type]}>
                            {STATUS_ICONS[s.type]} {s.turnsLeft}t
                          </span>
                        ))}
                        {!i && buffs.map(b => (
                          <span key={b.spellId} title={SPELL_MAP.get(b.spellId)?.name}>
                            {SPELL_ICONS[b.spellId] ?? '▲'} {b.remaining}{b.durationUnit === 'battle' ? 'b' : 't'}
                          </span>
                        ))}
                      </div>
                    </div>
                  )
                })}
                <button type="button" className="mini-fight" title={openLabel} aria-label={openLabel}
                  onClick={openBattleTabAndPause}>
                  <span ref={heroUnit} className="mini-hero" onAnimationEnd={clearFlash}>
                    <HeroSprite config={heroConfig} size={54} motion={heroMotion} />
                  </span>
                  <span ref={enemyUnit} className="mini-enemy" onAnimationEnd={clearFlash}>
                    {enemyVisual}
                  </span>
                  {phase === 'over' && (winner === 'player'
                    ? <Trophy aria-label={isEn ? 'Victory' : 'Vitória'} />
                    : <Skull aria-label={isEn ? 'Defeat' : 'Derrota'} />)}
                </button>
                {motion && floats.map(f => (
                  <span key={f.id} className={cn('mini-float anim-dmg-float', f.color)}
                    style={{ left: f.side === 'player' ? '37%' : '63%', bottom: 20 + f.stack * 14 }}>
                    {f.text}
                  </span>
                ))}
              </div>
              <div className="mini-groups">
                <button type="button" title={isEn ? 'Items' : 'Itens'} aria-expanded={openQuickslots === 'consumables'}
                  onClick={() => toggleQuickslotDrawer('consumables')}>
                  <FlaskConical size={14} aria-hidden />{isEn ? 'Items' : 'Itens'}
                </button>
                <button type="button" title={isEn ? 'Spells' : 'Magias'} aria-expanded={openQuickslots === 'spells'}
                  onClick={() => toggleQuickslotDrawer('spells')}>
                  <Sparkles size={14} aria-hidden />{isEn ? 'Spells' : 'Magias'}
                </button>
                <span title="Mana"><Droplet size={13} fill="currentColor" aria-hidden />
                  <span className="sr-only">Mana: </span>{Math.floor(mana)}/{Math.round(derivedStats.maxMana)}
                </span>
              </div>
              {openQuickslots === 'consumables' && (
                <div className="mini-slots">
                  {items.map(({ item, itemCd, itemAuto, activate }, slot) => {
                    const label = item
                      ? `[${slot + 1}] ${isEn ? item.nameEn : item.name}${itemCd > 0 ? ` (${itemCd} ${isEn ? 'left' : 'rest.'})` : ''}`
                      : (isEn ? `Quickslot ${slot + 1} empty` : `Atalho ${slot + 1} vazio`)
                    return (
                      <button key={slot} type="button" disabled={!item || itemCd > 0} onClick={activate}
                        className={item ? MINI_RARITY_BORDER[item.rarity] : 'mini-empty'}
                        title={label} aria-label={label + (itemAuto ? ' · Auto' : '')}>
                        {item ? <SlotFace icon={item.icon} auto={itemAuto} remaining={itemCd} cooldown={item.cooldownTurns} />
                          : slot + 1}
                      </button>
                    )
                  })}
                </div>
              )}
              {openQuickslots === 'spells' && (
                <div className="mini-slots">
                  {spells.map(({ spell, cd, costs, canCast, isAuto, activate }, slot) => {
                    const short = !!costs && mana < costs.mana
                    const label = spell && costs
                      ? `[${slot + 5}] ${spell.name} - ${costs.mana} mana${cd > 0 ? ` (${cd} ${isEn ? 'left' : 'rest.'})` : ''}`
                      : (isEn ? `Spell slot ${slot + 1} empty` : `Slot de magia ${slot + 1} vazio`)
                    const detail = short ? (isEn ? ' · Not enough mana' : ' · Mana insuficiente') : ''
                    return (
                      <button key={slot} type="button" disabled={!spell || !canCast} onClick={activate}
                        className={spell ? MINI_RARITY_BORDER[spell.rarity] : 'mini-empty'}
                        title={label + detail} aria-label={label + detail + (spell && isAuto ? ' · Auto' : '')}>
                        {spell && costs ? (
                          <SlotFace icon={<SpellGlyph spell={spell} />}
                            auto={isAuto} remaining={cd} cooldown={costs.cooldown} cost={costs.mana} short={short} />
                        ) : slot + 5}
                      </button>
                    )
                  })}
                </div>
              )}
            </>
          )}
          <button type="button" className="mini-resize" aria-label={resizeLabel} title={resizeLabel}
            onPointerDown={event => {
              if (event.button !== 0 || !event.isPrimary) return
              event.currentTarget.setPointerCapture(event.pointerId)
              const width = panel.current!.offsetWidth
              const direction = event.currentTarget.offsetLeft < width / 2 ? -1 : 1
              resize.current = { x: event.clientX, width, direction }
            }}
            onPointerMove={event => {
              const start = resize.current
              if (!start || !event.currentTarget.hasPointerCapture(event.pointerId)) return
              resizeTo(start.width + (event.clientX - start.x) * start.direction)
            }}
            onLostPointerCapture={() => { resize.current = null }}
            onKeyDown={event => {
              if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
              event.preventDefault()
              resizeTo(panel.current!.offsetWidth + (event.key === 'ArrowRight' ? 16 : -16))
            }}
          >
            <span aria-hidden />
          </button>
        </div>
        {collapsed && timer}
      </div>
      {!collapsed && !interior && <MiniBattleHistory en={isEn} log={log} player={player} enemy={enemy} />}
      </div>
    </div>
  )
}
