import type { PersistStorage, StorageValue } from 'zustand/middleware'

export const SAVE_SCHEMA_VERSION = 2

export const SAVE_KEYS = {
  hero:      'incremental-idle-hero',
  inventory: 'incremental-idle-inventory',
  map:       'incremental-idle-map',
  battle:    'incremental-idle-battle',
  spells:    'incremental-idle-spells',
  quests:    'incremental-idle-quests',
  party:     'incremental-idle-party',
  settings:  'incremental-idle-settings',
  notifs:    'incremental-idle-notifs',
} as const

export const CLOUD_SAVE_SLOT_KEY = 'default'
export const CLOUD_SAVE_LOCAL_ID_KEY = 'incremental-idle-cloud-local-id'
export const CLOUD_SAVE_LOCAL_UPDATED_AT_KEY = 'incremental-idle-cloud-local-updated-at'
export const OFFLINE_LAST_ACTIVE_KEY = 'incremental-idle-last-active-at'
export const LOCAL_PLAY_KEY = 'incremental-idle-local-play'
// Stores the remote row updated_at currently being restored through offline progress.
export const CLOUD_RESTORE_OFFLINE_PENDING_KEY = 'incremental-idle-cloud-restore-offline-pending'
export const CLOUD_ACCEPTED_REMOTE_UPDATED_AT_KEY = 'incremental-idle-cloud-accepted-remote-updated-at'
// Last cloud save row overwritten by an explicit "keep local" choice, kept as a
// best-effort recovery copy on this device.
export const CLOUD_OVERWRITTEN_BACKUP_KEY = 'incremental-idle-cloud-overwritten-backup'
export const CLOUD_SAVE_LOCAL_OWNER_KEY = 'incremental-idle-cloud-local-owner-id'

const CLOUD_ACCOUNT_ARCHIVE_PREFIX = 'incremental-idle-account-slot:'
const CLOUD_ACCOUNT_ARCHIVE_PRESENT = '__present__'
const VERSION_RELOAD_ATTEMPT_KEY = 'ii-version-reload-attempt'

const APP_STORAGE_PREFIXES = [
  'incremental-idle',
  'incremental_idle',
  'ii-',
] as const

function isAppOwnedStorageKey(key: string): boolean {
  return APP_STORAGE_PREFIXES.some(prefix => key.startsWith(prefix))
}

function isAccountScopedStorageKey(key: string): boolean {
  return (
    isAppOwnedStorageKey(key)
    && key !== LOCAL_PLAY_KEY
    && key !== CLOUD_SAVE_LOCAL_OWNER_KEY
    && key !== VERSION_RELOAD_ATTEMPT_KEY
    && !key.startsWith(CLOUD_ACCOUNT_ARCHIVE_PREFIX)
  )
}

function accountArchivePrefix(userId: string): string {
  return `${CLOUD_ACCOUNT_ARCHIVE_PREFIX}${encodeURIComponent(userId)}:`
}

function accountArchiveKey(userId: string, storageKey: string): string {
  return `${accountArchivePrefix(userId)}${encodeURIComponent(storageKey)}`
}

function accountArchiveMarker(userId: string): string {
  return `${accountArchivePrefix(userId)}${CLOUD_ACCOUNT_ARCHIVE_PRESENT}`
}

function activeAccountEntries(): Array<[string, string]> {
  const entries: Array<[string, string]> = []
  for (const key of Object.keys(localStorage)) {
    if (!isAccountScopedStorageKey(key)) continue
    const value = localStorage.getItem(key)
    if (value !== null) entries.push([key, value])
  }
  return entries
}

function archivedAccountEntries(userId: string): Array<[string, string]> {
  const prefix = accountArchivePrefix(userId)
  const entries: Array<[string, string]> = []
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith(prefix) || key === accountArchiveMarker(userId)) continue
    const value = localStorage.getItem(key)
    if (value === null) continue
    entries.push([decodeURIComponent(key.slice(prefix.length)), value])
  }
  return entries
}

function clearAccountArchive(userId: string): void {
  const prefix = accountArchivePrefix(userId)
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith(prefix)) localStorage.removeItem(key)
  }
}

function clearActiveAccountStorage(): void {
  for (const key of Object.keys(localStorage)) {
    if (isAccountScopedStorageKey(key)) localStorage.removeItem(key)
  }
  for (const key of [...deferredPersistValues.keys()]) {
    if (isAccountScopedStorageKey(key)) deferredPersistValues.delete(key)
  }
}

function archiveActiveAccount(userId: string): void {
  const entries = activeAccountEntries()
  clearAccountArchive(userId)

  try {
    // Move one entry at a time to avoid temporarily duplicating a potentially
    // large map/inventory save within localStorage's small quota.
    for (const [key, value] of entries) {
      localStorage.setItem(accountArchiveKey(userId, key), value)
      localStorage.removeItem(key)
    }
    localStorage.setItem(accountArchiveMarker(userId), '1')
  } catch (error) {
    clearAccountArchive(userId)
    for (const [key, value] of entries) localStorage.setItem(key, value)
    throw error
  }
}

function restoreArchivedAccount(userId: string): boolean {
  if (localStorage.getItem(accountArchiveMarker(userId)) !== '1') return false
  const entries = archivedAccountEntries(userId)
  clearActiveAccountStorage()

  try {
    for (const [key, value] of entries) {
      localStorage.setItem(key, value)
      localStorage.removeItem(accountArchiveKey(userId, key))
    }
    localStorage.removeItem(accountArchiveMarker(userId))
    return true
  } catch (error) {
    clearActiveAccountStorage()
    for (const [key, value] of entries) {
      localStorage.setItem(accountArchiveKey(userId, key), value)
    }
    localStorage.setItem(accountArchiveMarker(userId), '1')
    throw error
  }
}

export interface LocalAccountActivation {
  adoptedLegacySave: boolean
  restoredArchive: boolean
  switchedAccount: boolean
}

/**
 * Makes one user's save the only active set of Zustand persistence keys.
 * Existing installations have no owner marker, so their current save is
 * adopted by the first authenticated account without changing its contents.
 */
export function activateLocalSaveAccount(userId: string): LocalAccountActivation {
  const currentOwner = localStorage.getItem(CLOUD_SAVE_LOCAL_OWNER_KEY)
  if (!currentOwner) {
    localStorage.setItem(CLOUD_SAVE_LOCAL_OWNER_KEY, userId)
    return { adoptedLegacySave: true, restoredArchive: false, switchedAccount: false }
  }
  if (currentOwner === userId) {
    return { adoptedLegacySave: false, restoredArchive: false, switchedAccount: false }
  }

  archiveActiveAccount(currentOwner)
  let restoredArchive = false
  try {
    restoredArchive = restoreArchivedAccount(userId)
    if (!restoredArchive) clearActiveAccountStorage()
    localStorage.setItem(CLOUD_SAVE_LOCAL_OWNER_KEY, userId)
  } catch (error) {
    // Put the previous account back in the active slot so a quota/storage
    // failure can never leave the browser showing a mixed or empty save.
    if (restoredArchive || activeAccountEntries().length > 0) archiveActiveAccount(userId)
    else clearActiveAccountStorage()
    restoreArchivedAccount(currentOwner)
    localStorage.setItem(CLOUD_SAVE_LOCAL_OWNER_KEY, currentOwner)
    throw error
  }

  return { adoptedLegacySave: false, restoredArchive, switchedAccount: true }
}

export type SaveKey = typeof SAVE_KEYS[keyof typeof SAVE_KEYS]

let deferredPersistDepth = 0
const deferredPersistValues = new Map<string, StorageValue<unknown>>()

// Custom PersistStorage instead of createJSONStorage: deferred mode must skip
// JSON.stringify entirely, not just the localStorage write. During offline
// simulation every set() persists, so serializing whole stores (map tiles,
// inventory) thousands of times dominated the simulation cost. Deferred mode
// keeps only the latest state object per key and serializes once on flush.
export const gameStorage: PersistStorage<unknown> = {
  getItem: (name) => {
    const raw = localStorage.getItem(name)
    if (raw === null) return null
    try {
      return JSON.parse(raw) as StorageValue<unknown>
    } catch {
      return null
    }
  },
  setItem: (name, value) => {
    if (deferredPersistDepth > 0) {
      deferredPersistValues.set(name, value)
      return
    }
    localStorage.setItem(name, JSON.stringify(value))
  },
  removeItem: (name) => {
    deferredPersistValues.delete(name)
    localStorage.removeItem(name)
  },
}

export function resetLocalGameStorage(options: { keepLocalPlay?: boolean } = {}): void {
  for (const key of [...deferredPersistValues.keys()]) {
    if (isAppOwnedStorageKey(key)) deferredPersistValues.delete(key)
  }

  for (const key of Object.keys(localStorage)) {
    if (isAppOwnedStorageKey(key) || key.startsWith('sb-')) {
      localStorage.removeItem(key)
    }
  }

  if (options.keepLocalPlay) {
    localStorage.setItem(LOCAL_PLAY_KEY, '1')
  } else {
    localStorage.removeItem(LOCAL_PLAY_KEY)
  }
}

export function beginDeferredPersistWrites(): void {
  deferredPersistDepth += 1
}

export function endDeferredPersistWrites(options: { flush: boolean } = { flush: true }): void {
  deferredPersistDepth = Math.max(0, deferredPersistDepth - 1)
  if (deferredPersistDepth > 0) return

  const writes = [...deferredPersistValues.entries()]
  deferredPersistValues.clear()

  if (!options.flush) return
  for (const [key, value] of writes) {
    localStorage.setItem(key, JSON.stringify(value))
  }
}

export interface LocalSaveSnapshot {
  schemaVersion: number
  appVersion: string
  localSaveId: string
  capturedAt: string
  lastActiveAt?: number
  entries: Partial<Record<SaveKey, string>>
}

type PlainRecord = Record<string, unknown>

function isPlainRecord(value: unknown): value is PlainRecord {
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

function makeLocalSaveId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}

export function getLocalSaveId(): string {
  const existing = localStorage.getItem(CLOUD_SAVE_LOCAL_ID_KEY)
  if (existing) return existing

  const id = makeLocalSaveId()
  localStorage.setItem(CLOUD_SAVE_LOCAL_ID_KEY, id)
  return id
}

export function getLocalSaveUpdatedAt(): string | null {
  return localStorage.getItem(CLOUD_SAVE_LOCAL_UPDATED_AT_KEY)
}

export function markLocalSaveChanged(date = new Date()): string {
  const value = date.toISOString()
  localStorage.setItem(CLOUD_SAVE_LOCAL_UPDATED_AT_KEY, value)
  return value
}

export function captureLocalSaveSnapshot(options: { markChanged?: boolean } = {}): LocalSaveSnapshot {
  const entries: LocalSaveSnapshot['entries'] = {}
  for (const key of Object.values(SAVE_KEYS)) {
    const value = localStorage.getItem(key)
    if (value !== null) entries[key] = value
  }

  const existingUpdatedAt = getLocalSaveUpdatedAt()
  const shouldMarkChanged = options.markChanged !== false
  const lastActiveAt = Number(localStorage.getItem(OFFLINE_LAST_ACTIVE_KEY))

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    appVersion: __APP_VERSION__,
    localSaveId: getLocalSaveId(),
    capturedAt: existingUpdatedAt ?? (shouldMarkChanged ? markLocalSaveChanged() : ''),
    lastActiveAt: Number.isFinite(lastActiveAt) && lastActiveAt > 0 ? lastActiveAt : Date.now(),
    entries,
  }
}

export function applyLocalSaveSnapshot(snapshot: LocalSaveSnapshot): void {
  if (!isPlainRecord(snapshot) || !isPlainRecord(snapshot.entries)) return

  for (const key of Object.values(SAVE_KEYS)) {
    const value = snapshot.entries[key]
    if (typeof value === 'string') localStorage.setItem(key, value)
    else localStorage.removeItem(key)
  }

  getLocalSaveId()
  if (typeof snapshot.capturedAt === 'string' && snapshot.capturedAt) {
    localStorage.setItem(CLOUD_SAVE_LOCAL_UPDATED_AT_KEY, snapshot.capturedAt)
  }

  const fallbackLastActiveAt = typeof snapshot.capturedAt === 'string'
    ? Date.parse(snapshot.capturedAt)
    : NaN
  const lastActiveAt = typeof snapshot.lastActiveAt === 'number' && Number.isFinite(snapshot.lastActiveAt)
    ? snapshot.lastActiveAt
    : fallbackLastActiveAt
  if (Number.isFinite(lastActiveAt) && lastActiveAt > 0) {
    localStorage.setItem(OFFLINE_LAST_ACTIVE_KEY, String(lastActiveAt))
  }
}
