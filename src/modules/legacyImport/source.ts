import { SAVE_JOURNAL_KEY } from '../../core/saveJournal'
import { readLocalEntry } from '../../core/localMap'
import {
  assertValidSnapshot, IMPORT_BACKUP_KEY, IMPORT_PENDING_KEY,
  OFFLINE_SYNC_PENDING_KEY, SAVE_KEYS, SAVE_SCHEMA_VERSION, saveStorage,
  type LocalSaveSnapshot,
} from '../../store/save'

export type ImportSource = 'guest' | 'backup'

export function availableSources() {
  try {
    return {
      available: localStorage.getItem(SAVE_KEYS.hero) !== null,
      hasBackup: saveStorage.getItem(IMPORT_BACKUP_KEY) !== null,
    }
  } catch {
    return { available: false, hasBackup: false }
  }
}

// Only game entries cross the boundary. Never transfer guest identity, session,
// offline markers or elapsed time, even when importing an old account on this device.
export function readSource(source: ImportSource): LocalSaveSnapshot['entries'] {
  if (source === 'backup') {
    const backup: unknown = JSON.parse(saveStorage.getItem(IMPORT_BACKUP_KEY) ?? 'null')
    assertValidSnapshot(backup)
    return backup.entries
  }
  if (source !== 'guest' || localStorage.getItem(SAVE_JOURNAL_KEY) !== null ||
      localStorage.getItem(OFFLINE_SYNC_PENDING_KEY) !== null) throw new Error('Guest save not ready')
  const entries: LocalSaveSnapshot['entries'] = {}
  for (const key of Object.values(SAVE_KEYS)) {
    const raw = readLocalEntry(localStorage, key)
    if (raw !== null) entries[key] = raw
  }
  assertValidSnapshot({ schemaVersion: SAVE_SCHEMA_VERSION, entries })
  const hero = entries[SAVE_KEYS.hero]
  if (!hero || !(JSON.parse(hero).state.level >= 1)) throw new Error('Missing hero')
  return entries
}

// The remote write and browser storage cannot share a transaction. Persist a
// unique operation id and the displaced account snapshot before sending the CAS.
export function stageImport(id: string, previousToken: string, backup: LocalSaveSnapshot) {
  assertValidSnapshot(backup)
  const record = JSON.stringify({ id, previousToken, backup })
  saveStorage.setItem(IMPORT_PENDING_KEY, record)
  if (saveStorage.getItem(IMPORT_PENDING_KEY) !== record) throw new Error('Import backup unavailable')
}

export function pendingImport(): { id: string; previousToken: string; backup: LocalSaveSnapshot } | null {
  const raw = saveStorage.getItem(IMPORT_PENDING_KEY)
  if (raw === null) return null
  const pending = JSON.parse(raw)
  if (typeof pending?.id !== 'string' || !pending.id || typeof pending.previousToken !== 'string') {
    throw new SyntaxError('Invalid pending import')
  }
  assertValidSnapshot(pending.backup)
  return pending
}
