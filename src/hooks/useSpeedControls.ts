import { useLayoutEffect, useState } from 'react'
import { useBattleStore } from '../store/battleStore'
import { useMapStore } from '../store/mapStore'
import { useHeroStore } from '../store/heroStore'
import { useHeroStats } from '../lib/heroDerived'
import { getBaseSpeed } from '../formulas/derived'
import { NOVA } from '../lib/nova'
import { staminaRate } from '../modules/hero/resources'

/** Pause, the visible window of speeds and the skip button, for any layout. */
export function useSpeedControls(paused: boolean) {
  // The new battle bar also holds the history button on a phone.
  const compactSpeeds = NOVA ? '(max-width: 440px), (max-width: 720px) and (max-height: 550px)' : '(max-width: 369px)'
  const speed       = useBattleStore(s => s.speed)
  const skipAnim    = useBattleStore(s => s.skipAnim)
  const skipSpent   = useBattleStore(s => s.skipSpent)
  const phase       = useBattleStore(s => s.phase)
  const setSpeed    = useBattleStore(s => s.setSpeed)
  const setSkipAnim = useBattleStore(s => s.setSkipAnim)
  const skipBattle  = useBattleStore(s => s.skipBattle)
  const encounterId = useBattleStore(s => s.encounterId)
  const stamina        = useHeroStore(s => s.stamina)
  const skipCharges    = useHeroStore(s => s.skipCharges)
  const maxSkipCharges = useHeroStore(s => s.maxSkipCharges)
  const inMap = useMapStore(s => s.scene === 'map')
  const { derived } = useHeroStats()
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
  }, [compactSpeeds])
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

  return {
    stamina, derived, isPaused, visibleSpeedStart, shiftSpeedWindow, handlePauseToggle, handleSkip, skipDisabled,
    wholeCharges, maxSkipCharges, chargeFill: skipCharges < maxSkipCharges ? chargeFill : null,
    speeds: SPEEDS.map(s => ({
      s, time: timeAt(s), active: speed === s && !skipAnim, resume: isPaused && s === resumeSpeed,
      low: isLow(s) && s > baseSpeed, recommended: s === recommendedSpeed, select: () => handleSpeed(s),
    })),
  }
}
