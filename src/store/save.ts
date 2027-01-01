import { bindGameStorage, isPlainRecord } from './gamePersistence'
export { mergeSave, migrateSave, gameStorage } from './gamePersistence'
import type { StorageValue } from 'zustand/middleware'
import { createSaveJournal, SAVE_JOURNAL_KEY } from '../core/saveJournal'
import { createMapWriter, DECK_CLOCK_KEY, readLocalEntry } from '../core/localMap'
import { assertSaveEntry, assertSaveSnapshot, SaveValidationError } from '../core/saveValidation'
import { upgradeSupplySlots } from '../modules/loot/consumables'
import { SAVE_KEYS, SAVE_SCHEMA_VERSION, INVENTORY_VERSION, SNAPSHOT_VERSION, entryVersion, type SaveKey } from '../core/saveSchema'
import { LOCAL_PLAY_KEY, saveContext, saveStorage as storage } from '../infrastructure/saveSession'
import { beforeSaveTabRelease, tabLifetime } from '../infrastructure/saveTabLock'
export { LOCAL_PLAY_KEY, SAVE_KEYS, SAVE_SCHEMA_VERSION, SNAPSHOT_VERSION, type SaveKey }

export const CLOUD_SAVE_SLOT_KEY = saveContext.slot
export const CLOUD_SAVE_LOCAL_ID_KEY = 'incremental-idle-cloud-local-id'
export const CLOUD_SAVE_LOCAL_UPDATED_AT_KEY = 'incremental-idle-cloud-local-updated-at'
export const OFFLINE_LAST_ACTIVE_KEY = 'incremental-idle-last-active-at'
export const OFFLINE_SYNC_PENDING_KEY = 'incremental-idle-offline-sync-pending'
export const OFFLINE_SYNC_SNAPSHOT_KEY = 'incremental-idle-offline-sync-snapshot'
export const PERSISTED_STATE_KEYS = [...Object.values(SAVE_KEYS), 'ii-mid-fight'] as const

// Stores the remote row updated_at currently being restored through offline progress.
export const CLOUD_RESTORE_OFFLINE_PENDING_KEY = 'incremental-idle-cloud-restore-offline-pending'
export const CLOUD_ACCEPTED_REMOTE_UPDATED_AT_KEY = 'incremental-idle-cloud-accepted-remote-updated-at'
// Last cloud save row overwritten by an explicit "keep local" choice, kept as a
// recovery copy on this device.
export const CLOUD_OVERWRITTEN_BACKUP_KEY = 'incremental-idle-cloud-overwritten-backup'
export const IMPORT_BACKUP_KEY = 'incremental-idle-import-backup'
export const IMPORT_PENDING_KEY = 'incremental-idle-import-pending'

const APP_STORAGE_PREFIXES = [
  'incremental-idle',
  'incremental_idle',
  'ii-',
] as const

function isAppOwnedStorageKey(key: string): boolean {
  return APP_STORAGE_PREFIXES.some(prefix => key.startsWith(prefix))
}

type Changes = Record<string, string | null>
export type RecoveryReason = 'invalid' | 'future' | 'quota' | 'storage'
const storeKeys = Object.values(SAVE_KEYS)
const backupKey = 'incremental-idle-migration-backup'
const snapshotKeys: string[] = [
  ...PERSISTED_STATE_KEYS, CLOUD_SAVE_LOCAL_ID_KEY, CLOUD_SAVE_LOCAL_UPDATED_AT_KEY,
  OFFLINE_LAST_ACTIVE_KEY, CLOUD_ACCEPTED_REMOTE_UPDATED_AT_KEY, CLOUD_RESTORE_OFFLINE_PENDING_KEY,
]
const managedKeys = [...snapshotKeys, DECK_CLOCK_KEY, OFFLINE_SYNC_PENDING_KEY, OFFLINE_SYNC_SNAPSHOT_KEY,
  CLOUD_OVERWRITTEN_BACKUP_KEY, backupKey, IMPORT_BACKUP_KEY, IMPORT_PENDING_KEY]
const journal = createSaveJournal(storage, managedKeys)
const mapWriter = createMapWriter()
let blocked: RecoveryReason | undefined
let onFailure: (reason: RecoveryReason) => void = () => {}
let hydrating = true
let preview: 'active' | 'discarded' | null = null
let scheduled = false
let passive = false
let passiveTimer: number | undefined
const PASSIVE_SAVE_MS = 1000
let pendingMetadata: Changes = {}
const pending = new Map<string, StorageValue<unknown> | null>()

export function isSaveBlocked() {
  return blocked !== undefined
}

export function blockSave(error: unknown) {
  if (blocked) return
  blocked = error instanceof SaveValidationError ? error.reason
    : error instanceof SyntaxError ? 'invalid'
    : error instanceof DOMException && error.name === 'QuotaExceededError' ? 'quota' : 'storage'
  onFailure(blocked)
}

function commit(changes: Changes) {
  if (blocked) throw new Error('Save is blocked')
  try {
    // Imports, accepted previews, backups and legacy restores carry complete
    // maps. Remove any earlier clock in the very same undo transaction.
    if (SAVE_KEYS.map in changes && !(DECK_CLOCK_KEY in changes)) {
      mapWriter.clear()
      changes[DECK_CLOCK_KEY] = null
    }
    journal.commit(changes)
  } catch (error) {
    blockSave(error)
    throw error
  }
}

export const saveStorage: typeof storage = {
  ...storage,
  getItem: key => readLocalEntry(storage, key),
  setItem(key, value) {
    if (blocked) return
    try {
      if (key === SAVE_KEYS.map) commit({ [key]: value })
      else storage.setItem(key, value)
    } catch (error) {
      blockSave(error)
      throw error
    }
  },
  removeItem(key) {
    if (blocked) return
    if (key === SAVE_KEYS.map) commit({ [key]: null })
    else storage.removeItem(key)
  },
}

function readSnapshot(): Changes {
  return Object.fromEntries(snapshotKeys.map(key => [key, saveStorage.getItem(key)]))
}

function validateLocal(snapshot: Changes) {
  for (const key of storeKeys) {
    if (snapshot[key] !== null) assertSaveEntry(key, snapshot[key]!, entryVersion(key))
  }
}

function readBackup(): Changes | null {
  const raw = storage.getItem(backupKey)
  if (!raw) return null
  const parsed: unknown = JSON.parse(raw)
  if (!isPlainRecord(parsed) || Object.keys(parsed).length !== snapshotKeys.length) return null
  for (const key of snapshotKeys) {
    if (parsed[key] !== null && typeof parsed[key] !== 'string') return null
  }
  validateLocal(parsed as Changes)
  return parsed as Changes
}

export function canRestoreBackup(): boolean {
  if (!hydrating || blocked !== 'invalid') return false
  try {
    return !storage.getItem(SAVE_JOURNAL_KEY) && !!readBackup()
  } catch { return false }
}

export function restoreBackup() {
  if (!canRestoreBackup()) throw new Error('Backup recovery unavailable')
  const backup = readBackup()
  if (!backup) throw new Error('Missing backup')
  journal.commit({ ...backup, [DECK_CLOCK_KEY]: null, [OFFLINE_SYNC_PENDING_KEY]: null, [OFFLINE_SYNC_SNAPSHOT_KEY]: null })
  window.location.reload()
}

export function exportRecoveryCopy() {
  const keys = [...managedKeys, SAVE_JOURNAL_KEY]
  const raw = Object.fromEntries(keys.map(key => [key, storage.getItem(key)]))
  const url = URL.createObjectURL(new Blob([JSON.stringify(raw)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'incremental-idle-' + saveContext.slot + '-recovery.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// The old preview wrote intermediate stores; the new one never persists its gains before acceptance.
function recoverPreview() {
  const marker = storage.getItem(OFFLINE_SYNC_PENDING_KEY)
  if (marker === null) return
  const changes: Changes = { [OFFLINE_SYNC_PENDING_KEY]: null, [OFFLINE_SYNC_SNAPSHOT_KEY]: null }
  if (marker === '1') {
    const old: unknown = JSON.parse(storage.getItem(OFFLINE_SYNC_SNAPSHOT_KEY) ?? 'null')
    if (!isPlainRecord(old)) throw new SyntaxError('Invalid offline backup')
    for (const key of PERSISTED_STATE_KEYS) {
      const value = old[key]
      if (typeof value !== 'string' && value !== null) throw new SyntaxError('Incomplete offline backup')
      changes[key] = value
    }
    validateLocal(changes)
    changes[OFFLINE_LAST_ACTIVE_KEY] = String(Date.now())
  } else if (marker !== 'preview') {
    throw new SyntaxError('Unknown offline transaction')
  }
  commit(changes)
}

// Must run before App imports any persisted store.
export function prepareLocalSave(report: typeof onFailure) {
  onFailure = report
  try {
    journal.recover()
    recoverPreview()
    validateLocal(readSnapshot())
  } catch (error) {
    blockSave(error)
  }
}

function serializePending(incremental = false): Changes {
  const changes: Changes = { ...pendingMetadata }
  for (const [key, value] of pending) {
    if (incremental && key === SAVE_KEYS.map && value) mapWriter.write(value, changes)
    else changes[key] = value === null ? null : JSON.stringify(value)
  }
  return changes
}

export function finishHydration() {
  if (blocked) return
  try {
    if (pending.size) {
      const updates = serializePending()
      const previous = readSnapshot()
      validateLocal({ ...previous, ...updates })
      commit({ ...updates, [backupKey]: JSON.stringify(previous) })
      pending.clear()
    }
    hydrating = false
    beforeSaveTabRelease(flushPending)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) flushPending()
    })
  } catch (error) { blockSave(error) }
}

function flushPending() {
  if (tabLifetime.aborted || preview || blocked || hydrating) return
  try { flushLocalSave() } catch (error) { blockSave(error) }
}

// Only passive simulation ticks may defer a commit. Active actions, snapshots
// and entry into preview drain the entire batch, including the clock and RNG.
export function batchPassiveSave(action: () => void) {
  const previous = passive
  passive = true
  try { action() } finally { passive = previous }
}

export function flushLocalSave() {
  if (blocked || hydrating || preview) throw new Error('Save not ready')
  if (passiveTimer !== undefined) {
    window.clearTimeout(passiveTimer)
    passiveTimer = undefined
  }
  if (!pending.size && !Object.keys(pendingMetadata).length) return
  try {
    commit(serializePending(true))
    pending.clear()
    pendingMetadata = {}
  } catch (error) {
    blockSave(error)
    throw error
  }
}

function queueWrite(key: string, value: StorageValue<unknown> | null) {
  if (blocked) return
  pending.set(key, value)
  scheduleFlush()
}

function scheduleFlush() {
  if (hydrating || preview || scheduled) return
  if (passive) {
    passiveTimer ??= window.setTimeout(flushPending, PASSIVE_SAVE_MS)
    return
  }
  scheduled = true
  queueMicrotask(() => {
    scheduled = false
    flushPending()
  })
}

bindGameStorage({
  getItem(name) {
    const raw = saveStorage.getItem(name)
    if (raw === null) return null
    const value = JSON.parse(raw) as StorageValue<unknown>
    // Zustand only schedules its migration write for numeric versions.
    if (name === SAVE_KEYS.inventory && value.version === undefined) value.version = 0
    return value
  },
  setItem: queueWrite,
  removeItem: key => queueWrite(key, null),
})

export function recordActivity(finishStartup = false) {
  if (blocked || hydrating || preview) return
  pendingMetadata[OFFLINE_LAST_ACTIVE_KEY] = String(Date.now())
  if (finishStartup) pendingMetadata[CLOUD_RESTORE_OFFLINE_PENDING_KEY] = null
  scheduleFlush()
}

export function beginOfflinePreview() {
  tabLifetime.throwIfAborted()
  flushLocalSave()
  commit({ [OFFLINE_SYNC_PENDING_KEY]: 'preview' })
  preview = 'active'
}

export function finishOfflinePreview(accept: boolean) {
  if (tabLifetime.aborted || blocked || preview !== 'active') return false
  try {
    const changes: Changes = accept
      ? { ...serializePending(), [CLOUD_SAVE_LOCAL_UPDATED_AT_KEY]: new Date().toISOString() }
      : {}
    commit({
      ...changes,
      [OFFLINE_SYNC_PENDING_KEY]: null,
      [OFFLINE_LAST_ACTIVE_KEY]: String(Date.now()),
      [CLOUD_RESTORE_OFFLINE_PENDING_KEY]: null,
    })
    pending.clear()
    pendingMetadata = {}
    // On discard ignore any final store changes while the document reloads.
    preview = accept ? null : 'discarded'
    return true
  } catch (error) {
    blockSave(error)
    return false
  }
}

export function resetLocalGameStorage(options: { keepLocalPlay?: boolean } = {}): void {
  mapWriter.clear()
  pending.clear()
  pendingMetadata = {}
  if (isSaveBlocked()) return
  const keys = storage.keys().filter(isAppOwnedStorageKey)
  commit({
    ...Object.fromEntries(keys.filter(key => managedKeys.includes(key)).map(key => [key, null])),
    [CLOUD_SAVE_LOCAL_UPDATED_AT_KEY]: new Date().toISOString(),
  })
  for (const key of keys) {
    if (!managedKeys.includes(key)) storage.removeItem(key)
  }
  if (options.keepLocalPlay) {
    localStorage.setItem(LOCAL_PLAY_KEY, '1')
  } else {
    localStorage.removeItem(LOCAL_PLAY_KEY)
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

function makeLocalSaveId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}

export function getLocalSaveId(): string {
  const existing = saveStorage.getItem(CLOUD_SAVE_LOCAL_ID_KEY)
  if (existing) return existing

  const id = makeLocalSaveId()
  saveStorage.setItem(CLOUD_SAVE_LOCAL_ID_KEY, id)
  return id
}

export function getLocalSaveUpdatedAt(): string | null {
  return pendingMetadata[CLOUD_SAVE_LOCAL_UPDATED_AT_KEY] ?? saveStorage.getItem(CLOUD_SAVE_LOCAL_UPDATED_AT_KEY)
}

export function markLocalSaveChanged(date = new Date()): string {
  const value = date.toISOString()
  // Subscribers run before Zustand calls gameStorage.setItem for the same action.
  if (!blocked && !preview && !hydrating) {
    pendingMetadata[CLOUD_SAVE_LOCAL_UPDATED_AT_KEY] = value
    scheduleFlush()
  }
  return value
}

export function captureLocalSaveSnapshot(options: { markChanged?: boolean } = {}): LocalSaveSnapshot {
  flushLocalSave()
  const entries: LocalSaveSnapshot['entries'] = {}
  for (const key of Object.values(SAVE_KEYS)) {
    try {
      const value = saveStorage.getItem(key)
      if (value !== null) {
        assertSaveEntry(key, value, entryVersion(key))
        entries[key] = value
      }
    } catch (error) {
      blockSave(error)
      throw error
    }
  }

  const existingUpdatedAt = getLocalSaveUpdatedAt()
  const shouldMarkChanged = options.markChanged !== false
  const lastActiveAt = Number(saveStorage.getItem(OFFLINE_LAST_ACTIVE_KEY))

  return {
    schemaVersion: SNAPSHOT_VERSION,
    appVersion: __APP_VERSION__,
    localSaveId: getLocalSaveId(),
    capturedAt: existingUpdatedAt ?? (shouldMarkChanged ? markLocalSaveChanged() : ''),
    lastActiveAt: Number.isFinite(lastActiveAt) && lastActiveAt > 0 ? lastActiveAt : Date.now(),
    entries,
  }
}

export function assertValidSnapshot(snapshot: unknown): asserts snapshot is LocalSaveSnapshot {
  assertSaveSnapshot(snapshot, storeKeys, SNAPSHOT_VERSION)
}

// Restores and imports can bypass Zustand before the next reload. Upgrade
// only the inventory, never the source, backup or original capture time.
export function upgradeInventory(entries: LocalSaveSnapshot['entries']) {
  const raw = entries[SAVE_KEYS.inventory]
  if (raw === undefined) return entries
  assertSaveEntry(SAVE_KEYS.inventory, raw, INVENTORY_VERSION)
  const envelope = JSON.parse(raw)
  if (envelope.version === INVENTORY_VERSION) return entries
  const { state } = envelope
  const normalized = upgradeSupplySlots(state)
  return { ...entries, [SAVE_KEYS.inventory]: JSON.stringify({
    ...envelope, version: INVENTORY_VERSION, state: { ...state, ...normalized },
  }) }
}

export function applyLocalSaveSnapshot(
  snapshot: LocalSaveSnapshot,
  markers?: { acceptedToken: string; restoreOffline: boolean; importBackup?: LocalSaveSnapshot },
) {
  assertValidSnapshot(snapshot)
  flushLocalSave()
  const previous = readSnapshot()
  const changes: Changes = {}
  const entries = upgradeInventory(snapshot.entries)
  for (const key of storeKeys) changes[key] = entries[key] ?? null
  if (markers?.importBackup) {
    assertValidSnapshot(markers.importBackup)
    changes[IMPORT_BACKUP_KEY] = JSON.stringify(markers.importBackup)
    changes[IMPORT_PENDING_KEY] = null
  } else if (storeKeys.some(key => previous[key] !== null)) {
    changes[backupKey] = JSON.stringify(previous)
  }
  changes['ii-mid-fight'] = null
  changes[CLOUD_SAVE_LOCAL_ID_KEY] = previous[CLOUD_SAVE_LOCAL_ID_KEY] ?? makeLocalSaveId()
  changes[CLOUD_SAVE_LOCAL_UPDATED_AT_KEY] = snapshot.capturedAt || null
  const active = snapshot.lastActiveAt ?? Date.parse(snapshot.capturedAt)
  changes[OFFLINE_LAST_ACTIVE_KEY] = Number.isFinite(active) && active > 0 ? String(active) : null
  changes[CLOUD_ACCEPTED_REMOTE_UPDATED_AT_KEY] = markers?.acceptedToken ?? null
  changes[CLOUD_RESTORE_OFFLINE_PENDING_KEY] = markers?.restoreOffline ? markers.acceptedToken : null
  commit(changes)
}
