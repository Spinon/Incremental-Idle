export const SAVE_JOURNAL_KEY = 'incremental-idle-save-journal'

interface JournalStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

type Entry = [string, string | null]

export function createSaveJournal(storage: JournalStorage, allowed: readonly string[]) {
  const keys = new Set(allowed)
  keys.delete(SAVE_JOURNAL_KEY)

  function validateEntries(entries: unknown): asserts entries is Entry[] {
    if (!Array.isArray(entries)) throw new Error('Invalid save journal entries')

    const seen = new Set<string>()
    for (const entry of entries) {
      if (!Array.isArray(entry) || entry.length !== 2) throw new Error('Invalid save journal entry')
      const [key, value] = entry
      if (typeof key !== 'string' || !key || !keys.has(key) || seen.has(key)) {
        throw new Error('Invalid or duplicate save journal key')
      }
      if (value !== null && typeof value !== 'string') throw new Error('Invalid save journal value')
      seen.add(key)
    }
  }

  function restore(undo: Entry[]): void {
    // Free space from all divergent writes before putting any old values back.
    const missing: [string, string][] = []
    for (const [key, previous] of undo) {
      const current = storage.getItem(key)
      if (current === previous) continue
      if (current !== null) storage.removeItem(key)
      if (previous !== null) missing.push([key, previous])
    }
    for (const [key, value] of missing) storage.setItem(key, value)
    storage.removeItem(SAVE_JOURNAL_KEY)
  }

  function recover(): void {
    const raw = storage.getItem(SAVE_JOURNAL_KEY)
    if (raw === null) return

    const journal: unknown = JSON.parse(raw)
    if (
      typeof journal !== 'object' || journal === null || Array.isArray(journal) ||
      Object.keys(journal).length !== 2 ||
      !('version' in journal) || journal.version !== 1 || !('undo' in journal)
    ) {
      throw new Error('Invalid save journal envelope')
    }
    validateEntries(journal.undo)
    if (!journal.undo.length) throw new Error('Empty save journal')
    restore(journal.undo)
  }

  function commit(changes: Record<string, string | null>): void {
    if (storage.getItem(SAVE_JOURNAL_KEY) !== null) {
      throw new Error('Pending save journal requires explicit recovery')
    }

    const entries = Object.entries(changes)
    validateEntries(entries)
    const undo: Entry[] = []
    const writes: Entry[] = []
    for (const [key, value] of entries) {
      const previous = storage.getItem(key)
      if (previous === value) continue
      undo.push([key, previous])
      writes.push([key, value])
    }
    if (!writes.length) return

    storage.setItem(SAVE_JOURNAL_KEY, JSON.stringify({ version: 1, undo }))
    try {
      for (const [key, value] of writes) {
        if (value === null) storage.removeItem(key)
        else storage.setItem(key, value)
      }
      storage.removeItem(SAVE_JOURNAL_KEY)
    } catch (error) {
      try {
        restore(undo)
      } catch (rollbackError) {
        throw Object.assign(new Error('Save rollback failed; journal recovery required'), {
          cause: error,
          rollbackError,
        })
      }
      throw error
    }
  }

  return { recover, commit }
}
