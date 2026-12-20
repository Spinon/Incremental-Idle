export const SANDBOX_SLOTS = ['sandbox-1', 'sandbox-2', 'sandbox-3'] as const
export type SandboxSlot = typeof SANDBOX_SLOTS[number]
export type SaveSlot = 'default' | SandboxSlot
export type GameRole = 'player' | 'tester' | 'admin'

export interface SaveContext {
  readonly userId: string | null
  readonly role: GameRole
  readonly slot: SaveSlot
}

export function isSandbox(slot: unknown): slot is SandboxSlot {
  return SANDBOX_SLOTS.some(candidate => candidate === slot)
}

export function resolveContext(userId: string | null, role: unknown, requested: unknown): SaveContext {
  const allowed = userId && (role === 'admin' || role === 'tester') ? role : 'player'
  return Object.freeze({
    userId,
    role: allowed,
    slot: allowed !== 'player' && isSandbox(requested) ? requested : 'default',
  })
}

export function eligibleForGlobalProgress(context: SaveContext) {
  return !!context.userId && context.slot === 'default'
}

// Only physical keys are scoped. Legacy slots have no generation.
export function storageFor(storage: Storage, context: SaveContext, generation?: string | null) {
  const suffix = isSandbox(context.slot) && generation ? `${generation}:` : ''
  const prefix = context.userId ? `ii:save:${context.userId}:${context.slot}:${suffix}` : ''
  return {
    getItem: (key: string) => storage.getItem(prefix + key),
    setItem: (key: string, value: string) => storage.setItem(prefix + key, value),
    removeItem: (key: string) => storage.removeItem(prefix + key),
    keys: () => Object.keys(storage)
      .filter(key => key.startsWith(prefix))
      .map(key => key.slice(prefix.length)),
  }
}
