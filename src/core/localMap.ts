import { SAVE_KEYS, SAVE_SCHEMA_VERSION } from './saveSchema.ts'
import { parseSaveEntry, SaveValidationError } from './saveValidation.ts'
import { validCycle } from '../modules/progression/cycle.ts'

// Physical keys only. A snapshot, backup or guest import always sees a full v2 map.
export const DECK_CLOCK_KEY = 'incremental-idle-deck-clock'
type Reader = Pick<Storage, 'getItem'>
type MapState = Record<string, unknown>
type Stored = { state: unknown; version?: number }
type Changes = Record<string, string | null>

export function readLocalEntry(storage: Reader, key: string) {
  const raw = storage.getItem(key)
  if (key !== SAVE_KEYS.map || raw === null) return raw
  const map = parseSaveEntry(key, raw, SAVE_SCHEMA_VERSION)
  // A legacy client may replace the map without knowing about the clock.
  if (!Object.prototype.hasOwnProperty.call(map, 'localMapId')) return raw
  const clock = JSON.parse(storage.getItem(DECK_CLOCK_KEY) ?? 'null')
  if (typeof map.localMapId !== 'string' || !map.localMapId || clock?.id !== map.localMapId
    || !Number.isFinite(clock.deckAccum)) throw new SaveValidationError('invalid')
  delete map.localMapId
  const state = map.state as MapState
  state.deckAccum = clock.deckAccum
  if ('cycle' in clock) {
    if (!state.cycle || !validCycle(clock.cycle)) throw new SaveValidationError('invalid')
    state.cycle = clock.cycle
  }
  return JSON.stringify(map)
}

// Browser Immer updates replace every changed branch. Never use this check
// for the Worker's mutable grid or across hydration/remote replacement.
function sameMap(previous: MapState, next: MapState) {
  const keys = Object.keys(next)
  return keys.length === Object.keys(previous).length && keys.every(key =>
    key === 'deckAccum' || (key === 'cycle' && 'cycle' in previous)
    || (Object.prototype.hasOwnProperty.call(previous, key) && Object.is(previous[key], next[key])))
}

export function createMapWriter() {
  let base: { id: string; state: MapState } | undefined
  return {
    clear() { base = undefined },
    write(value: Stored, changes: Changes) {
      const state = value.state as MapState
      if (value.version !== SAVE_SCHEMA_VERSION || !Number.isFinite(state.deckAccum)) {
        throw new SaveValidationError('invalid')
      }
      if (!base || !sameMap(base.state, state)) {
        const id = crypto.getRandomValues(new Uint32Array(4)).join('-')
        changes[SAVE_KEYS.map] = JSON.stringify({ ...value, localMapId: id })
        base = { id, state }
      }
      // Repeated victories on a cleared tile must not serialize the grid.
      // Compare to the persisted base, not the previous tick: each delta replaces the last.
      const cycle = state.cycle === base.state.cycle ? undefined : state.cycle
      changes[DECK_CLOCK_KEY] = JSON.stringify({ id: base.id, deckAccum: state.deckAccum, cycle })
    },
  }
}
