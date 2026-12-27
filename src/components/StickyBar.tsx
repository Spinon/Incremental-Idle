import { useHeroStats } from '../lib/heroDerived'
import { lazy, useLayoutEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, ChevronsRight, List, Pause, Play, PictureInPicture2, Shield, Star, Zap } from 'lucide-react'
import { MeterChange } from './HpBar'
import { saveContext } from '../infrastructure/saveSession'
import TabBoundary from './TabBoundary'
import SettingsMenu from './SettingsMenu'
import GameNav from './GameNav'
import './game-navigation.css'
import { useBattleStore } from '../store/battleStore'
import { useMapStore } from '../store/mapStore'
import { useHeroStore } from '../store/heroStore'
import { useUIStore } from '../store/uiStore'
import { useSettingsStore } from '../store/settingsStore'
import { getBaseSpeed } from '../formulas/derived'
import { staminaRate } from '../modules/hero/resources'
import { useT } from '../i18n/useT'

const SandboxControls = lazy(() => import('./SandboxControls'))

const numbers = { pt: new Intl.NumberFormat('pt-BR'), en: new Intl.NumberFormat('en') }
const compactSpeeds = '(max-width: 369px)'

const compactGold = {
  pt: new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumSignificantDigits: 4 }),
  en: new Intl.NumberFormat('en', { notation: 'compact', maximumSignificantDigits: 4 }),
}

function Meter({ label, value, max, stamina = false }: {
  label: string; value: number; max: number; stamina?: boolean
}) {
  const Icon = stamina ? Zap : Star
  const lang = useSettingsStore(s => s.lang)
  const fmt = numbers[lang].format
  const pct = Math.min(100, Math.max(0, value / Math.max(max, 1) * 100))
  const actual = fmt(Math.floor(value)) + ' / ' + fmt(Math.round(max))
  const short = (v: number) => v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e4 ? Math.floor(v / 1e3) + 'k' : fmt(Math.floor(v))
  return <div className="ii-hud-meter" data-mint={stamina} title={label + ': ' + actual}>
    <div><span><Icon size={13} fill="currentColor" aria-hidden="true" />{label}</span>
      <strong>{actual.length > 14 ? short(value) + ' / ' + short(max) : actual}</strong>
    </div>
    <div className="ii-hud-track" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max}
      aria-valuenow={Math.floor(value)} aria-valuetext={actual}>
      <i style={{ width: pct + '%' }} />
      <MeterChange percent={pct} />
    </div>
  </div>
}

export default function StickyBar({ paused = false }: { paused?: boolean }) {
  // Selective subscriptions — the whole-store hook re-rendered this sticky
  // header on every battle log entry / HP change
  const speed       = useBattleStore(s => s.speed)
  const skipAnim    = useBattleStore(s => s.skipAnim)
  const skipSpent   = useBattleStore(s => s.skipSpent)
  const phase       = useBattleStore(s => s.phase)
  const setSpeed    = useBattleStore(s => s.setSpeed)
  const setSkipAnim = useBattleStore(s => s.setSkipAnim)
  const skipBattle  = useBattleStore(s => s.skipBattle)
  const activeTab    = useUIStore(s => s.activeTab)
  const setActiveTab = useUIStore(s => s.setActiveTab)
  const showMiniPlayer = useUIStore(s => s.showMiniPlayer)
  const toggleMiniPlayer = useUIStore(s => s.toggleMiniPlayer)

  const stamina           = useHeroStore(s => s.stamina)
  const skipCharges       = useHeroStore(s => s.skipCharges)
  const maxSkipCharges    = useHeroStore(s => s.maxSkipCharges)
  const inMap = useMapStore(s => s.scene === 'map')
  const encounterId = useBattleStore(s => s.encounterId)
  const level             = useHeroStore(s => s.level)
  const xp                = useHeroStore(s => s.xp)
  const xpToNext          = useHeroStore(s => s.xpToNext)
  const freePoints        = useHeroStore(s => s.freePoints)
  const lastXpGain        = useHeroStore(s => s.lastXpGain)
  const xpGainVersion     = useHeroStore(s => s.xpGainVersion)
  const gold              = useHeroStore(s => s.gold)
  const lastGoldGain      = useHeroStore(s => s.lastGoldGain)
  const goldGainVersion   = useHeroStore(s => s.goldGainVersion)

  const { derived } = useHeroStats()
  const t          = useT()
  const lang       = useSettingsStore(s => s.lang)
  const isEn       = lang === 'en'
  const baseSpeed  = getBaseSpeed(derived)
  const [speedWindowStart, setSpeedWindowStart] = useState<number | null>(null)
  const [compact, setCompact] = useState(() => window.matchMedia(compactSpeeds).matches)
  const [resumeSpeed, setResumeSpeed] = useState(baseSpeed)
  useLayoutEffect(() => {
    const media = window.matchMedia(compactSpeeds)
    function resize() {
      setCompact(media.matches)
      // Re-anchor to the active (or paused) speed only when capacity changes.
      setSpeedWindowStart(null)
    }
    media.addEventListener('change', resize)
    return () => media.removeEventListener('change', resize)
  }, [])
  const recommendedSpeed = baseSpeed
  const speedAnchor = speedWindowStart ?? Math.max(1, Math.floor(speed > 0 ? speed : resumeSpeed || baseSpeed))
  const visibleSpeedStart = Math.max(1, speedAnchor)
  const SPEEDS = Array.from({ length: compact ? 3 : 4 }, (_, i) => visibleSpeedStart + i)
  const isPaused = speed <= 0

  const isOver       = phase === 'over' || phase === 'empty'
  const hasCharge    = skipCharges >= 1
  const skipDisabled = isOver || !hasCharge || !inMap || skipSpent || paused
  const wholeCharges = Math.floor(skipCharges)
  const chargeFill   = skipCharges < maxSkipCharges ? (skipCharges % 1) * 100 : 100
  const miniLabel = showMiniPlayer ? (isEn ? 'Close mini player' : 'Fechar mini player') : (isEn ? 'Open mini player' : 'Abrir mini player')
  const pauseLabel = isPaused ? (isEn ? 'Resume' : 'Continuar') : (isEn ? 'Pause' : 'Pausar')
  const lower = isEn ? 'Show lower speeds' : 'Mostrar velocidades menores'
  const higher = isEn ? 'Show higher speeds' : 'Mostrar velocidades maiores'
  const heroLabel = isEn ? 'Character sheet' : 'Ficha do herói'
  function openHero() {
    if (activeTab !== 'battle') setActiveTab('battle')
    requestAnimationFrame(() => document.getElementById('ii-open-hero')?.click())
  }

  function timeAt(s: number) {
    const nd = -staminaRate(s, derived)
    return nd > 0 ? stamina / nd : null
  }
  function isLow(s: number) { const tt = timeAt(s); return tt !== null && tt < 8 }

  function handleSkip()           { skipBattle(encounterId) }
  function handleSpeed(s: number) {
    setResumeSpeed(s)
    setSkipAnim(false)
    setSpeed(s)
  }
  function handlePauseToggle() {
    setSkipAnim(false)
    if (isPaused) {
      setSpeed(Math.max(1, resumeSpeed || baseSpeed))
    } else {
      setResumeSpeed(Math.max(1, speed))
      setSpeed(0)
    }
  }
  function shiftSpeedWindow(delta: number) {
    setSpeedWindowStart(prev => Math.max(1, (prev ?? visibleSpeedStart) + delta))
  }

  return (
    <header className="ii-header">
      <div className="ii-mast ii-row">
        <div className="ii-brand" title={t.build + ' v' + __APP_VERSION__}>
          <span className="ii-crest" aria-hidden="true"><Shield /><i /></span>
          <span className="ii-brand-name">{saveContext.slot === 'default' ? 'Incremental Idle' : saveContext.slot.toUpperCase()}</span>
        </div>
        <GameNav />
        <div className="ii-gold" title={numbers[lang].format(gold)}>
          <i aria-hidden="true" />{gold < 1e8 ? numbers[lang].format(gold) : compactGold[lang].format(gold)}
          {goldGainVersion > 0 && <span key={goldGainVersion} className="anim-xp-float">+{lastGoldGain}</span>}
        </div>
        <div className="ii-settings">
          <SettingsMenu><TabBoundary isEn={lang === 'en'}><SandboxControls /></TabBoundary></SettingsMenu>
        </div>
      </div>
      <div className="ii-hud">
        <div className="ii-row">
          <div className="ii-resources">
            <button className="ii-level" type="button" title={heroLabel} aria-label={heroLabel} onClick={openHero}>
              <i aria-hidden="true" />{isEn ? 'Lv.' : 'Nv.'} {level}
              {freePoints > 0 && <b>+{freePoints}</b>}
            </button>
            <div className="ii-xp">
              <Meter label="XP" value={xp} max={xpToNext} />
              {xpGainVersion > 0 && <span key={xpGainVersion} className="anim-xp-float">+{lastXpGain} XP</span>}
            </div>
            <Meter label={t.stamina} value={stamina} max={derived.maxStamina} stamina />
          </div>
          <div className="ii-controls">
            <div className="ii-speeds">
              <button type="button" aria-label={pauseLabel} title={pauseLabel} onClick={handlePauseToggle}>
                {isPaused ? <Play size={15} fill="currentColor" /> : <Pause size={15} fill="currentColor" />}
              </button>
              <button type="button" aria-label={lower} title={lower} onClick={() => shiftSpeedWindow(-1)}
                disabled={visibleSpeedStart <= 1}><ChevronLeft size={16} /></button>
              {SPEEDS.map(s => {
                const time = timeAt(s)
                return <button type="button" key={s} onClick={() => handleSpeed(s)}
                  className="ii-speed" aria-pressed={speed === s && !skipAnim}
                  data-resume={isPaused && s === resumeSpeed} data-low={isLow(s) && s > baseSpeed}
                  title={s === recommendedSpeed ? (isEn ? 'Recommended: highest sustainable speed' : 'Recomendada: maior velocidade sustentável') : undefined}>
                  {s}×
                  <small>{time === null ? '∞' : time > 999 ? '999+s' : Math.ceil(time) + 's'}</small>
                </button>
              })}
              <button type="button" aria-label={higher} title={higher} onClick={() => shiftSpeedWindow(1)}>
                <ChevronRight size={16} />
              </button>
            </div>
            <button type="button" className="ii-skip" onClick={handleSkip} disabled={skipDisabled}>
              <ChevronsRight size={16} aria-hidden="true" />{t.skip}
              <b>{wholeCharges}/{maxSkipCharges}</b>
              {skipCharges < maxSkipCharges && <i style={{ width: chargeFill + '%' }} />}
            </button>
            <button type="button" id="mini-toggle" onClick={toggleMiniPlayer}
              aria-pressed={showMiniPlayer} title={miniLabel} aria-label={miniLabel}>
              <PictureInPicture2 size={18} />
            </button>
            {activeTab === 'battle' && inMap && (
              <button className="ii-history-toggle" type="button" popoverTarget="battle-history"
                aria-label={t.log} title={t.log}><List size={18} /></button>
            )}
          </div>
        </div>
      </div>
    </header>
  )
}
