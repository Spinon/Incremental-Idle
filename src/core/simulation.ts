import { xoroshiro128plus } from 'pure-rand'
import { validRandomState } from './progressionCursor.ts'

export interface Timed<T> {
  atMs: number
  value: T
}

export interface Checkpoint<State> {
  version: string
  nowMs: number
  rng: readonly number[]
  state: State
}

export interface Step<Event> {
  nowMs: number
  random(): number
  emit(value: Event): void
}

// Only the draft passed to these handlers is writable. No persistence, UI or
// wall clock. Integrating a partial interval must not consume randomness.
export interface Rules<State, Command, Event> {
  version: string
  nextEvent(state: Readonly<State>, nowMs: number): number | null
  integrate(state: State, untilMs: number): void
  onDeadline(state: State, step: Step<Event>): void
  onCommand(state: State, command: Command, step: Step<Event>): void
}

function checkTime(time: number) {
  if (!Number.isSafeInteger(time) || time < 0) throw new RangeError('Invalid simulation time')
}

export function initialRandomState(seed: number) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError('Invalid seed')
  // Jump past the first output, which mirrors the seed.
  const rng = xoroshiro128plus(seed | 0)
  rng.unsafeJump!()
  return rng.getState()
}

export function resumeRandom(state: readonly number[]) {
  if (!validRandomState(state)) throw new Error('Invalid random state')
  const rng = xoroshiro128plus.fromState(state)
  return {
    random: () => (rng.unsafeNext() >>> 0) / 0x100000000,
    snapshot: () => rng.getState(),
  }
}

export function createSimulation<State, Command, Event>(rules: Rules<State, Command, Event>) {
  function start(initial: State, seed: number): Checkpoint<State> {
    return {
      version: rules.version, nowMs: 0, state: structuredClone(initial),
      rng: initialRandomState(seed),
    }
  }

  // Each command belongs to exactly one batch. At a tie settle the internal
  // deadline first, then apply commands in caller order, including at untilMs.
  function run(from: Checkpoint<State>, commands: readonly Timed<Command>[], untilMs: number) {
    if (from.version !== rules.version) throw new Error('Incompatible simulation version')
    checkTime(from.nowMs)
    checkTime(untilMs)
    if (untilMs < from.nowMs) throw new RangeError('Simulation cannot rewind')
    const rng = resumeRandom(from.rng)
    const state = structuredClone(from.state)
    const events: Timed<Event>[] = []
    let nowMs = from.nowMs
    const step: Step<Event> = {
      get nowMs() { return nowMs },
      random: rng.random,
      emit: value => events.push({ atMs: nowMs, value: structuredClone(value) }),
    }

    function advance(target: number) {
      checkTime(target)
      if (target < nowMs || target > untilMs) throw new RangeError('Command outside simulation interval')
      while (nowMs < target) {
        const due = rules.nextEvent(state, nowMs)
        if (due !== null) {
          checkTime(due)
          if (due <= nowMs) throw new Error('Deadline must advance the clock')
        }
        nowMs = Math.min(target, due ?? target)
        rules.integrate(state, nowMs)
        if (nowMs === due) rules.onDeadline(state, step)
      }
    }

    for (const command of commands) {
      advance(command.atMs)
      rules.onCommand(state, structuredClone(command.value), step)
    }
    advance(untilMs)
    const checkpoint: Checkpoint<State> = {
      version: rules.version, nowMs, state, rng: rng.snapshot(),
    }
    return { checkpoint, events }
  }
  return { start, run }
}
