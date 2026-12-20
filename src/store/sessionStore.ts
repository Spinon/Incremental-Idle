import { persist as browserPersist } from 'zustand/middleware'
import { immer as browserImmer } from 'zustand/middleware/immer'
import type { StateCreator } from 'zustand'

// One dedicated worker, one structured clone, no subscribers, persistence or
// React. Reuse the exact action bodies against worker-owned mutable drafts.
// Preserve the previous top-level snapshot for actions that read it after set.
const isolated = typeof document === 'undefined'
const inMemory = <T extends object>(initialize: StateCreator<T>): StateCreator<T> =>
  (set, get, api) => {
    api.setState = (update: T | Partial<T> | ((state: T) => T | Partial<T> | void)) => {
      const draft = { ...get() }
      const result = typeof update === 'function' ? update(draft) : update
      if (result) Object.assign(draft, result)
      set(draft, true)
    }
    return initialize(api.setState, get, api)
  }

export const persist = isolated ? ((initialize => initialize) as typeof browserPersist) : browserPersist
export const immer = isolated ? (inMemory as typeof browserImmer) : browserImmer
