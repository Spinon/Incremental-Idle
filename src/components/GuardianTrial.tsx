import { useEffect, useRef, useState } from 'react'
import { MONSTER_MAP } from '../data/monsters'
import { STRIKE_MS, TRIALS } from '../modules/fight/trial'
import { useBattleStore } from '../store/battleStore'
import { useSettingsStore } from '../store/settingsStore'
import DecisionDialog from './DecisionDialog'
import SpriteSlot, { useSpriteUrl } from './SpriteSlot'
import { NOVA } from '../lib/nova'
import './GuardianTrial.css'

/** One column per target keeps them apart; the rest of the position is only looks. */
function scatter(count: number) {
  // Half of the largest target, so none leaves a small screen.
  const inside = (percent: number) => `clamp(48px, ${percent}%, 100% - 48px)`
  return Array.from({ length: count }, (_, i) => {
    const x = (i + 0.3 + Math.random() * 0.4) / count * 100
    const y = 20 + Math.random() * 60
    if (!NOVA) return { left: inside(x), top: inside(y) }
    // Keep each target inside its own column and below the announcement.
    return {
      left: `clamp(calc(${i * 100 / count}% + var(--gt-pad)), ${x}%, calc(${(i + 1) * 100 / count}% - var(--gt-pad)))`,
      top: i === 1 ? 'var(--gt-mid)' : `clamp(calc(var(--gt-top) + var(--gt-pad)), ${y}%, var(--gt-bottom))`,
    }
  })
}

export default function GuardianTrial() {
  const en = useSettingsStore(s => s.lang === 'en')
  const trial = useBattleStore(s => s.trial)
  const monster = useBattleStore(s => s.enemy.monsterType ?? '')
  const { runTrial, breakTarget } = useBattleStore.getState()
  const [spots] = useState(() => scatter(trial?.broken.length ?? 0))
  const stage = useRef<HTMLDivElement>(null)
  const running = !!trial?.running
  const left = trial?.broken.filter(done => !done).length ?? 0

  useEffect(() => {
    const stop = () => useBattleStore.getState().runTrial(false)
    const onVisibility = () => { if (document.hidden) stop() }
    window.addEventListener('blur', stop)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('blur', stop)
      document.removeEventListener('visibilitychange', onVisibility)
      stop()
    }
  }, [])

  const strike = useSpriteUrl(monster + '-strike')
  const shatter = useSpriteUrl('trial_target-break')
  useEffect(() => {
    if (strike) new Image().src = strike
    if (shatter) new Image().src = shatter
  }, [strike, shatter])

  // The keyboard goes from one target to the next, then waits for the result.
  useEffect(() => {
    if (running) stage.current?.querySelector<HTMLElement>('button:enabled')?.focus()
  }, [running, left])

  const rules = TRIALS[monster]
  const template = MONSTER_MAP.get(monster)
  if (!trial || !rules || !template) return null
  const { broken, remaining, ended } = trial
  const started = remaining < rules.ms || left < broken.length
  const cast = (
    <SpriteSlot key="cast" name={monster + '-cast'} size="100%">
      <span className="gt-emoji">{template.emoji}</span>
    </SpriteSlot>
  )
  const damage = Math.round(rules.damage * 100)

  return (
    <DecisionDialog titleId="trial-title" descriptionId="trial-text" className="gt-dialog" data-testid="guardian-trial">
      <h2 id="trial-title" tabIndex={-1}>{ended
        ? left ? (en ? 'The blow lands!' : 'O golpe acertou!') : (en ? 'Blow interrupted!' : 'Golpe interrompido!')
        : NOVA && running ? (en ? 'Break the orbs!' : 'Quebre as esferas!')
        : (en ? 'The Guardian prepares a devastating blow' : 'O Guardião prepara um golpe devastador')}</h2>
      <p id="trial-text">{en
        ? `Break the ${broken.length} targets in time. Each one left costs ${damage}% of your maximum health.`
        : `Quebre os ${broken.length} alvos a tempo. Cada um que sobrar tira ${damage}% da sua vida máxima.`}</p>
      <div ref={stage} className="gt-stage">
        <div className="gt-guardian">
          {ended && left
            ? <SpriteSlot key="strike" name={monster + '-strike'} size="100%" onceMs={STRIKE_MS}>{cast}</SpriteSlot>
            : cast}
        </div>
        {(ended ? !left : running) && broken.map((done, i) => (
          <button key={i} type="button" className="gt-target" style={spots[i]} disabled={done || ended}
            data-broken={done} onClick={() => breakTarget(i)}
            aria-label={(en ? 'Target ' : 'Alvo ') + (i + 1)}>
            {done
              ? <SpriteSlot key="break" name="trial_target-break" size="100%" onceMs={400}><span className="gt-orb gt-broken" /></SpriteSlot>
              : <SpriteSlot key="idle" name="trial_target-idle" size="100%"><span className="gt-orb" /></SpriteSlot>}
          </button>
        ))}
        {!running && !ended && (
          <button type="button" className="gt-start" onClick={() => runTrial(true)}>
            {started ? (en ? 'Continue' : 'Continuar') : (en ? 'Defend' : 'Defender')}
          </button>
        )}
      </div>
      <div className="gt-time" aria-hidden="true">
        <div style={{ width: `${ended ? 0 : remaining / rules.ms * 100}%` }} />
      </div>
    </DecisionDialog>
  )
}
