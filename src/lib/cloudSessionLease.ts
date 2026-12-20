import { saveContext } from '../infrastructure/saveSession'

const LEASE_MS = 2 * 60 * 1000
const documentIds = new Map<string, string>()

function isReload(): boolean {
  const timing = globalThis.performance
  const entry = timing?.getEntriesByType?.('navigation')?.[0] as PerformanceNavigationTiming | undefined
  if (entry?.type) return entry.type === 'reload'
  const legacyType = timing?.navigation?.type
  if (legacyType !== undefined) return legacyType === 1
  // With no navigation timing, only reuse an ID behind the pre-bootstrap
  // Web Lock. Without that guarantee a copied tab needs its own identity.
  return typeof globalThis.navigator?.locks?.request === 'function'
}

function makeClientSessionId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') return crypto.randomUUID()
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    return crypto.getRandomValues(new Uint32Array(4)).join('-')
  }
  return `${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`
}

export function getClientSessionId(userId = saveContext.userId): string {
  const key = `incremental-idle-cloud-client-session-id:${userId}:${saveContext.slot}`
  const cached = documentIds.get(key)
  if (cached) return cached

  // Duplicates can inherit sessionStorage. A login reload must still resume
  // the ID acquired for the incoming user before switching contexts.
  let id: string | null = null
  try {
    if (isReload()) id = sessionStorage.getItem(key)
    if (!id) {
      id = makeClientSessionId()
      sessionStorage.setItem(key, id)
    }
  } catch {
    // Storage can be unavailable or read-only. Keep one ID for this document.
    id ||= makeClientSessionId()
  }
  documentIds.set(key, id)
  return id
}

type Metadata = Record<string, unknown>

export function readSessionLock(metadata: Metadata | null | undefined) {
  const field = (key: string) => {
    const value = metadata?.[key]
    return typeof value === 'string' ? value : undefined
  }
  return {
    activeClientSessionId: field('activeClientSessionId'),
    activeClientHeartbeatAt: field('activeClientHeartbeatAt'),
    activeClientStartedAt: field('activeClientStartedAt'),
    activeClientAppVersion: field('activeClientAppVersion'),
  }
}

export function metadataWithoutLock(metadata: Metadata | null | undefined): Metadata {
  const rest = { ...metadata }
  for (const key of Object.keys(readSessionLock(metadata))) delete rest[key]
  return rest
}

export function isLockedByAnotherClient(
  row: { metadata: Metadata } | null,
  now: number,
  clientSessionId = getClientSessionId(),
): boolean {
  const lock = readSessionLock(row?.metadata)
  return !!lock.activeClientSessionId
    && lock.activeClientSessionId !== clientSessionId
    && !!lock.activeClientHeartbeatAt
    && Date.parse(lock.activeClientHeartbeatAt) > now - LEASE_MS
}

export function sessionLockMetadataFrom(
  current: Metadata,
  now: number,
  clientId = getClientSessionId(),
): Metadata {
  const nowIso = new Date(now).toISOString()
  const previous = readSessionLock(current)
  return {
    ...current,
    source: 'web',
    activeClientSessionId: clientId,
    activeClientHeartbeatAt: nowIso,
    activeClientStartedAt: previous.activeClientSessionId === clientId
      ? previous.activeClientStartedAt ?? nowIso
      : nowIso,
    activeClientAppVersion: __APP_VERSION__,
  }
}

// PostgREST compares the JSON text, so use the same UTC ISO format as the writer.
export function lockOwnershipFilter(now: number, clientId = getClientSessionId()): string {
  const expiredThrough = new Date(now - LEASE_MS).toISOString()
  return [
    'metadata->>activeClientSessionId.is.null',
    `metadata->>activeClientSessionId.eq.${JSON.stringify(clientId)}`,
    'metadata->>activeClientHeartbeatAt.is.null',
    `metadata->>activeClientHeartbeatAt.lte."${expiredThrough}"`,
  ].join(',')
}
