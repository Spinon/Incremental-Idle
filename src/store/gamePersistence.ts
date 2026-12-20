import type { PersistStorage } from 'zustand/middleware'
export { SAVE_KEYS, SAVE_SCHEMA_VERSION } from '../core/saveSchema'

// The browser binds its journal before importing the game. A simulation worker
// never loads saveSession, the cloud client, or a physical storage backend.
let storage: PersistStorage<unknown> | undefined
export function bindGameStorage(backend: PersistStorage<unknown>) {
  storage = backend
}

export const gameStorage: PersistStorage<unknown> = {
  getItem: key => storage?.getItem(key) ?? null,
  setItem: (key, value) => storage?.setItem(key, value),
  removeItem: key => storage?.removeItem(key),
}

type PlainRecord = Record<string, unknown>

export function isPlainRecord(value: unknown): value is PlainRecord {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  )
}

function mergeValue(defaultValue: unknown, savedValue: unknown): unknown {
  if (savedValue === undefined) return defaultValue
  if (Array.isArray(savedValue)) return savedValue
  if (isPlainRecord(defaultValue) && isPlainRecord(savedValue)) {
    const merged: PlainRecord = { ...defaultValue }
    for (const [key, value] of Object.entries(savedValue)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype' || typeof merged[key] === 'function') continue
      merged[key] = mergeValue(merged[key], value)
    }
    return merged
  }
  return savedValue
}

export function mergeSave<T>(persistedState: unknown, currentState: T): T {
  return mergeValue(currentState, persistedState) as T
}

export function migrateSave<T>(persistedState: unknown): T {
  return (isPlainRecord(persistedState) ? persistedState : {}) as T
}
