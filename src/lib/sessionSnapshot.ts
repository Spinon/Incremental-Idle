import type { SessionEvent } from './session'
import { useBattleStore } from '../store/battleStore'
import { useHeroStore } from '../store/heroStore'
import { useInventoryStore } from '../store/inventoryStore'
import { useMapStore } from '../store/mapStore'
import { usePartyStore } from '../store/partyStore'
import { useQuestStore } from '../store/questStore'
import { useSpellStore } from '../store/spellStore'
import { SAVE_KEYS, entryVersion } from '../core/saveSchema'
import { assertSaveEntry } from '../core/saveValidation'
import { restoreCycle, validCycle } from '../modules/progression/cycle'

const stores = {
  hero: useHeroStore, inventory: useInventoryStore, map: useMapStore, battle: useBattleStore,
  party: usePartyStore, quests: useQuestStore, spells: useSpellStore,
}
const keys = Object.keys(stores) as (keyof typeof stores)[]
type SessionData = Record<keyof typeof stores, Record<string, unknown>>

export function captureSession(): SessionData {
  const result = {} as SessionData
  for (const key of keys) {
    const state = stores[key].getState()
    result[key] = Object.fromEntries(Object.entries(state).filter(([, value]) => typeof value !== 'function'))
  }
  // Animation identities are local to the mounted encounter, never worker input.
  delete result.battle.encounterId
  delete result.battle.directHit
  result.battle.log = useBattleStore.getState().log.slice(0, 20)
  return result
}

// Only full session data from this build, never auth, UI, callbacks or physical save keys.
export function loadSession(data: SessionData) {
  for (const key of keys) {
    const state = data[key]
    const current = stores[key].getState()
    if (!state) throw new Error('Missing store: ' + key)
    for (const [name, value] of Object.entries(current)) {
      if (key === 'battle' && (name === 'encounterId' || name === 'directHit')) continue
      if (typeof value !== 'function' && value !== undefined && !Object.prototype.hasOwnProperty.call(state, name)) {
        throw new Error('Incomplete session: ' + key + '.' + name)
      }
    }
    const version = entryVersion(SAVE_KEYS[key])
    assertSaveEntry(SAVE_KEYS[key], JSON.stringify({ state, version }), version)
  }
  for (const key of keys) {
    const store: { setState(update: object): void } = stores[key]
    const state = data[key]
    if (key === 'map' && validCycle(state.cycle)) store.setState({ ...state, cycle: restoreCycle(state.cycle) })
    else store.setState(state)
  }
  useBattleStore.setState({ directHit: undefined, encounterId: useBattleStore.getState().encounterId + 1 })
}

export type OfflineRequest = { session: SessionData; totalMs: number; trace?: boolean }
export type OfflineMessage =
  | { type: 'progress'; processedMs: number }
  | { type: 'ready'; session: SessionData; steps: number; battles: number; events?: SessionEvent[] }
  | { type: 'error'; message: string }
