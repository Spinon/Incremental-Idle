import { createSimulation, type Checkpoint } from '../../core/simulation.ts'
import { PROGRESSION_VERSION, validRates, type ProgressionCursor, type Rates } from '../../core/progressionCursor.ts'
import { SAVE_KEYS, SAVE_SCHEMA_VERSION } from '../../core/saveSchema.ts'
import { assertSaveSnapshot } from '../../core/saveValidation.ts'
import { MAX_SKIP_CHARGES, regenerateSkips } from '../hero/skipCharges.ts'
import { getWordSandPerSecond, isWordCatalogComplete, knownWords, rollWordBit, type WordProgress } from '../magic/words.ts'

export interface Progress extends WordProgress, Rates {
  skipCharges: number
  // Recompute from the last discontinuity, not from rounded frame balances.
  base: { atMs: number; sand: number; skips: number }
}

export type ProgressCommand =
  | { type: 'rates'; rates: Rates }
  | { type: 'skip' }
  | { type: 'wordBit'; source: 'reward' | 'purchase' }

type ProgressEvent =
  | { type: 'ratesChanged'; rates: Rates }
  | { type: 'skipsFull' | 'skipped' | 'noSkip' | 'insufficientSand' | 'wordCatalogComplete' }
  | ({ type: 'wordBit' } & NonNullable<ReturnType<typeof rollWordBit>>)

function checkRates(rates: Rates) {
  if (!validRates(rates)) throw new RangeError('Invalid hero rates')
}

type Snapshot = { schemaVersion: number; entries: Partial<Record<string, string>> }

function readEntries(snapshot: Snapshot) {
  assertSaveSnapshot(snapshot, Object.values(SAVE_KEYS), SAVE_SCHEMA_VERSION)
  const read = (key: string) => JSON.parse(snapshot.entries[key] ?? '{"state":{}}').state
  const hero = read(SAVE_KEYS.hero)
  const spells = read(SAVE_KEYS.spells)
  return { hero, spells }
}

// Read-only projection for replay, never a replacement for a complete save.
export function readProgress(snapshot: Snapshot): Progress {
  const { hero, spells } = readEntries(snapshot)
  return project(hero, spells)
}

interface HeroProgress {
  level?: number
  attributes?: Partial<Pick<Rates, 'inteligencia' | 'sabedoria'>>
  skipCharges?: number
}

function project(hero: HeroProgress, spells: Partial<WordProgress>): Progress {
  const rates = {
    level: hero.level ?? 1,
    inteligencia: hero.attributes?.inteligencia ?? 0,
    sabedoria: hero.attributes?.sabedoria ?? 0,
  }
  checkRates(rates)
  const wordSand = spells.wordSand ?? 0
  const skipCharges = Math.min(MAX_SKIP_CHARGES, hero.skipCharges ?? MAX_SKIP_CHARGES)
  return {
    ...rates, skipCharges, wordSand, wordBitCredits: spells.wordBitCredits ?? 0,
    wordBitMisses: spells.wordBitMisses ?? 0,
    earnedWordIds: spells.earnedWordIds ?? [], wordBits: spells.wordBits ?? {},
    base: { atMs: 0, sand: wordSand, skips: skipCharges },
  }
}

function rebase(state: Progress, atMs: number) {
  state.base = { atMs, sand: state.wordSand, skips: state.skipCharges }
}

function integrate(state: Progress, untilMs: number) {
  const elapsed = untilMs - state.base.atMs
  const rate = getWordSandPerSecond(state.level, state.inteligencia, state.sabedoria)
  state.wordSand = state.base.sand + rate * (elapsed / 1000)
  state.skipCharges = regenerateSkips(state.base.skips, state.level, elapsed)
}

export const progression = createSimulation<Progress, ProgressCommand, ProgressEvent>({
  version: PROGRESSION_VERSION,
  nextEvent({ base, level }) {
    if (base.skips >= MAX_SKIP_CHARGES) return null
    // Round against the actual integration formula, including fractional saves.
    const whole = Math.floor((MAX_SKIP_CHARGES - base.skips) * 3600000 / level)
    const full = regenerateSkips(base.skips, level, whole) >= MAX_SKIP_CHARGES
    return base.atMs + (full ? whole : whole + 1)
  },
  integrate,
  onDeadline(state, step) {
    state.skipCharges = MAX_SKIP_CHARGES
    rebase(state, step.nowMs)
    step.emit({ type: 'skipsFull' })
  },
  onCommand(state, command, step) {
    switch (command.type) {
      case 'rates': {
        checkRates(command.rates)
        const { level, inteligencia, sabedoria } = command.rates
        state.level = level
        state.inteligencia = inteligencia
        state.sabedoria = sabedoria
        step.emit({ type: 'ratesChanged', rates: command.rates })
        break
      }
      case 'skip':
        if (state.skipCharges < 1) return step.emit({ type: 'noSkip' })
        state.skipCharges--
        step.emit({ type: 'skipped' })
        break
      case 'wordBit': {
        if (command.source !== 'reward' && command.source !== 'purchase') throw new Error('Invalid bit source')
        const roll = rollWordBit(state, step.random, command.source)
        if (!roll) {
          const complete = isWordCatalogComplete(knownWords(state.earnedWordIds, state.wordBits))
          return step.emit({ type: complete ? 'wordCatalogComplete' : 'insufficientSand' })
        }
        step.emit({ type: 'wordBit', ...roll })
        if (!roll.cost) return
        break
      }
      default: throw new Error('Unknown progression command')
    }
    rebase(state, step.nowMs)
  },
})

// A freshly projected checkpoint is already independent of the stores.
// Without commands or a skip deadline only two balances and the time change.
export function advancePassive(checkpoint: Checkpoint<Progress>, deltaMs: number) {
  const until = checkpoint.nowMs + deltaMs
  if (checkpoint.state.base.skips < MAX_SKIP_CHARGES || !Number.isSafeInteger(until) || deltaMs < 0) {
    return progression.run(checkpoint, [], until).checkpoint
  }
  integrate(checkpoint.state, until)
  checkpoint.nowMs = until
  return checkpoint
}

type SavedSpells = Partial<WordProgress> & { progression?: ProgressionCursor }

export function resumeProgress(hero: HeroProgress, spells: SavedSpells, makeSeed: () => number) {
  const state = project(hero, spells)
  const cursor = spells.progression
  if (!cursor) {
    const seed = makeSeed()
    return { seed, checkpoint: progression.start(state, seed) }
  }
  const { seed, version, nowMs, rng, base } = cursor
  // A chest, skill, level-up or consumable can change balances between ticks.
  // Keep the original integration anchor only if it still explains both stores.
  const expected = { ...state, base: { atMs: base.atMs, skips: base.skips, sand: base.sand } }
  integrate(expected, nowMs)
  const missedDeadline = base.skips < MAX_SKIP_CHARGES && expected.skipCharges === MAX_SKIP_CHARGES
  if (state.level === base.level && state.inteligencia === base.inteligencia && state.sabedoria === base.sabedoria
    && !missedDeadline && state.wordSand === expected.wordSand && state.skipCharges === expected.skipCharges) {
    state.base = expected.base
  } else {
    rebase(state, nowMs)
  }
  return { seed, checkpoint: { version, nowMs, rng, state } }
}

export function resumeSnapshot(snapshot: Snapshot, makeSeed: () => number) {
  const { hero, spells } = readEntries(snapshot)
  return resumeProgress(hero, spells, makeSeed)
}

export function saveCursor({ nowMs, rng, state }: Checkpoint<Progress>, seed: number): ProgressionCursor {
  const { level, inteligencia, sabedoria, base } = state
  return { version: PROGRESSION_VERSION, seed, nowMs, rng, base: { ...base, level, inteligencia, sabedoria } }
}
