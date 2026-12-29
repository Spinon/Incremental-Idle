// Insertion order is also the roll order. Never silently replace an existing id.
export function indexContent<T extends { id: string }>(entries: readonly T[]): ReadonlyMap<string, T> {
  const index = new Map<string, T>()
  for (const entry of entries) {
    if (!entry.id.trim() || entry.id.trim() !== entry.id || index.has(entry.id)
      || ['constructor', 'prototype', '__proto__'].includes(entry.id)) {
      throw new Error('Invalid or duplicate content id: ' + entry.id)
    }
    index.set(entry.id, entry)
  }
  return index
}
