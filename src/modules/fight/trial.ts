import { liveFight, type Fight, type LogEntry } from './combat.ts'

/** A guardian stops the fight to announce a blow. Each target left standing lets part of it through. */
export interface Trial {
  broken: boolean[]
  /** Real time left, whatever the game speed. After the end, how long the result stays on screen. */
  remaining: number
  /** Only while the player is looking: it opens stopped, and stops again on blur or reload. */
  running: boolean
  ended: boolean
}

export interface TrialRules {
  /** Enemy health fractions that call a trial, highest first. */
  at: readonly number[]
  targets: number
  ms: number
  /** Share of the hero's maximum health lost per target left. */
  damage: number
}

export const TRIALS: Record<string, TrialRules> = {
  white_guardian: { at: [0.6, 0.3], targets: 3, ms: 5000, damage: 0.2 },
}
const RESULT_MS = 900
/** The guardian finishes the blow on screen when a target is left. */
export const STRIKE_MS = 1600

export type TrialFight = Fight & { trial: Trial | null; trialsDone: number }

/** Thresholds already crossed. One heavy hit through several of them calls a single trial. */
function crossed({ enemy }: Fight, rules: TrialRules) {
  return rules.at.filter(at => enemy.hp <= enemy.maxHp * at).length
}

export function startTrial(st: TrialFight) {
  const rules = TRIALS[st.enemy.monsterType ?? '']
  if (!rules || st.trial || st.phase !== 'idle' || !liveFight(st) || crossed(st, rules) <= st.trialsDone) return
  st.trial = { broken: Array(rules.targets).fill(false), remaining: rules.ms, running: false, ended: false }
}

export function breakTarget({ trial }: TrialFight, index: number) {
  if (!trial?.running || trial.ended || trial.broken[index] !== false) return
  trial.broken[index] = true
  if (trial.broken.every(Boolean)) Object.assign(trial, { ended: true, remaining: RESULT_MS })
}

/** Returns true when the trial is over and the fight may go on. */
export function tickTrial(st: TrialFight, ms: number) {
  const { trial } = st
  if (!trial?.running) return false
  trial.remaining = Math.max(0, trial.remaining - ms)
  if (trial.remaining) return false
  if (!trial.ended) {
    Object.assign(trial, { ended: true, remaining: STRIKE_MS })
    return false
  }
  const rules = TRIALS[st.enemy.monsterType ?? '']
  const missed = trial.broken.filter(done => !done).length
  st.trial = null
  if (!rules) return true
  st.trialsDone = crossed(st, rules)
  const spell: LogEntry['spell'] = missed
    ? { name: 'Golpe do Guardião', nameEn: 'Guardian Blow', icon: '☄️', effectType: 'damage',
      value: Math.max(1, Math.round(st.player.maxHp * rules.damage * missed)) }
    : { name: 'Golpe interrompido', nameEn: 'Blow interrupted', icon: '🛡', effectType: 'buff', value: 0 }
  const [attacker, defender] = missed ? [st.enemy.name, st.player.name] : [st.player.name, st.player.name]
  st.log.unshift({ attacker, defender, dmg: spell.value, spell })
  st.player.hp = Math.max(0, st.player.hp - spell.value)
  if (!st.player.hp) { st.winner = 'enemy'; st.phase = 'over' }
  return true
}
