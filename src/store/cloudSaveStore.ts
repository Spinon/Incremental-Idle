import { create } from 'zustand'
import type { RealtimeChannel, Session, User } from '@supabase/supabase-js'
import { supabase, isSupabaseConfigured, supabaseRestConfig, getSupabaseEmailRedirectTo } from '../lib/supabase'
import {
  CLOUD_ACCEPTED_REMOTE_UPDATED_AT_KEY,
  CLOUD_OVERWRITTEN_BACKUP_KEY,
  CLOUD_SAVE_SLOT_KEY,
  CLOUD_RESTORE_OFFLINE_PENDING_KEY,
  LOCAL_PLAY_KEY,
  SAVE_KEYS,
  SAVE_SCHEMA_VERSION,
  activateLocalSaveAccount,
  applyLocalSaveSnapshot,
  captureLocalSaveSnapshot,
  getLocalSaveUpdatedAt,
  markLocalSaveChanged,
  type LocalSaveSnapshot,
} from './save'

type CloudStatus = 'idle' | 'loading' | 'signed-out' | 'signed-in' | 'syncing' | 'error'
type AuthMode = 'sign-in' | 'sign-up' | 'password-recovery-request' | 'password-recovery-verify' | 'password-reset'

interface CloudSessionLock {
  activeClientSessionId?: string
  activeClientHeartbeatAt?: string
  activeClientStartedAt?: string
  activeClientAppVersion?: string
}

interface CloudSaveRow {
  user_id: string
  slot_key: string
  save_data: LocalSaveSnapshot
  save_schema_version: number
  game_version: string
  local_save_id: string
  local_updated_at: string
  metadata: Record<string, unknown>
  updated_at: string
}

interface PostgrestErrorLike {
  code?: string
}

interface CloudSaveStore {
  configured: boolean
  authMode: AuthMode
  recoveryEmail: string | null
  status: CloudStatus
  session: Session | null
  user: User | null
  remoteUpdatedAt: string | null
  localSnapshotAt: string | null
  remoteChecked: boolean
  message: string | null
  error: string | null
  pendingRemote: CloudSaveRow | null

  init(): Promise<void>
  setAuthMode(mode: AuthMode): void
  signInWithPassword(email: string, password: string): Promise<void>
  signUpWithPassword(email: string, password: string): Promise<void>
  requestPasswordRecovery(email: string): Promise<void>
  verifyRecoveryOtp(email: string, token: string): Promise<void>
  updatePassword(password: string): Promise<void>
  signOut(): Promise<void>
  pushLocalSave(force?: boolean, lockedRow?: CloudSaveRow | null): Promise<void>
  pullRemoteSave(): Promise<void>
  chooseLocal(): Promise<void>
  chooseRemote(): Promise<void>
  clearMessage(): void
}

let initPromise: Promise<void> | null = null
const CLOUD_SAVE_CONFLICT_GRACE_MS = 5 * 60 * 1000
const CLOUD_SESSION_CLIENT_ID_KEY = 'incremental-idle-cloud-client-session-id'
const CLOUD_SESSION_LEASE_MS = 2 * 60 * 1000
const CLOUD_SESSION_HEARTBEAT_MS = 15 * 1000
const SYNC_RETRY_BASE_MS = 5 * 1000
const SYNC_RETRY_MAX_MS = 5 * 60 * 1000
const ACTIVE_SESSION_ERROR = 'This account is active in another browser or device.'
let sessionHeartbeatTimer: number | null = null
let sessionWatchChannel: RealtimeChannel | null = null
let watchedUserId: string | null = null
let syncRetryTimer: number | null = null
let syncRetryAttempt = 0
let manualAuthInProgress = false
let reloadAfterPasswordUpdate = false
// Latest metadata returned by a lock write, so the pagehide release can build
// its payload without fetching (no async work is reliable during pagehide).
let lastKnownLockMetadata: Record<string, unknown> | null = null

function scheduleAccountSwitchReload() {
  window.setTimeout(() => window.location.reload(), 0)
}

function localAccountError(error: unknown): string {
  const detail = error instanceof Error ? error.message : String(error)
  return `Could not safely switch the local save to this account: ${detail}`
}

function clearSyncRetry() {
  if (syncRetryTimer !== null) {
    window.clearTimeout(syncRetryTimer)
    syncRetryTimer = null
  }
  syncRetryAttempt = 0
}

// Pull is the reconciler: it re-applies, prompts, or pushes as needed, so a
// single retry path through pullRemoteSave covers failed pulls and pushes.
function scheduleSyncRetry() {
  if (syncRetryTimer !== null) return
  const delay = Math.min(SYNC_RETRY_BASE_MS * 2 ** syncRetryAttempt, SYNC_RETRY_MAX_MS)
  syncRetryAttempt += 1
  syncRetryTimer = window.setTimeout(() => {
    syncRetryTimer = null
    if (localStorage.getItem(LOCAL_PLAY_KEY) === '1') return
    const { user, pendingRemote } = useCloudSaveStore.getState()
    if (!user || pendingRemote) return
    void useCloudSaveStore.getState().pullRemoteSave()
  }, delay)
}

function authStatusFromSession(session: Session | null): CloudStatus {
  return session ? 'signed-in' : 'signed-out'
}

function isoMs(value: string | null | undefined): number {
  const parsed = value ? Date.parse(value) : 0
  return Number.isFinite(parsed) ? parsed : 0
}

function compareIso(a: string | null | undefined, b: string | null | undefined): number {
  return isoMs(a) - isoMs(b)
}

function makeClientSessionId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}

function getClientSessionId(): string {
  try {
    const existing = sessionStorage.getItem(CLOUD_SESSION_CLIENT_ID_KEY)
    if (existing) return existing

    const id = makeClientSessionId()
    sessionStorage.setItem(CLOUD_SESSION_CLIENT_ID_KEY, id)
    return id
  } catch {
    return makeClientSessionId()
  }
}

function readSessionLock(metadata: Record<string, unknown> | null | undefined): CloudSessionLock {
  return {
    activeClientSessionId: typeof metadata?.activeClientSessionId === 'string' ? metadata.activeClientSessionId : undefined,
    activeClientHeartbeatAt: typeof metadata?.activeClientHeartbeatAt === 'string' ? metadata.activeClientHeartbeatAt : undefined,
    activeClientStartedAt: typeof metadata?.activeClientStartedAt === 'string' ? metadata.activeClientStartedAt : undefined,
    activeClientAppVersion: typeof metadata?.activeClientAppVersion === 'string' ? metadata.activeClientAppVersion : undefined,
  }
}

function isFreshLock(lock: CloudSessionLock, now = Date.now()): boolean {
  const heartbeatAt = isoMs(lock.activeClientHeartbeatAt)
  return heartbeatAt > 0 && now - heartbeatAt < CLOUD_SESSION_LEASE_MS
}

function metadataWithoutLock(metadata: Record<string, unknown> | null | undefined): Record<string, unknown> {
  const {
    activeClientSessionId,
    activeClientHeartbeatAt,
    activeClientStartedAt,
    activeClientAppVersion,
    ...rest
  } = metadata ?? {}
  void activeClientSessionId
  void activeClientHeartbeatAt
  void activeClientStartedAt
  void activeClientAppVersion
  return rest
}

function rememberLockMetadata(row: CloudSaveRow | null) {
  if (row?.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)) {
    lastKnownLockMetadata = row.metadata
  }
}

function isLockedByAnotherClient(row: CloudSaveRow | null, clientSessionId = getClientSessionId()): boolean {
  if (!row) return false
  const lock = readSessionLock(row.metadata)
  return !!lock.activeClientSessionId
    && lock.activeClientSessionId !== clientSessionId
    && isFreshLock(lock)
}

function withSessionLockMetadata(row: CloudSaveRow | null, nowIso = new Date().toISOString()): Record<string, unknown> {
  const current = row?.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
    ? row.metadata
    : {}
  return sessionLockMetadataFrom(current, nowIso)
}

function sessionLockMetadataFrom(current: Record<string, unknown>, nowIso = new Date().toISOString()): Record<string, unknown> {
  const previous = readSessionLock(current)

  return {
    ...current,
    source: 'web',
    activeClientSessionId: getClientSessionId(),
    activeClientHeartbeatAt: nowIso,
    activeClientStartedAt: previous.activeClientSessionId === getClientSessionId()
      ? previous.activeClientStartedAt ?? nowIso
      : nowIso,
    activeClientAppVersion: __APP_VERSION__,
  }
}

function clearSessionHeartbeat() {
  if (sessionHeartbeatTimer === null) return
  window.clearInterval(sessionHeartbeatTimer)
  sessionHeartbeatTimer = null
}

function exclusiveConflictMessage() {
  return 'Sua conta foi aberta em outro lugar. Entre novamente para assumir este dispositivo.'
}

function setExclusiveConflictState() {
  useCloudSaveStore.setState({
    status: 'signed-out',
    session: null,
    user: null,
    pendingRemote: null,
    remoteChecked: false,
    authMode: 'sign-in',
    error: exclusiveConflictMessage(),
    message: null,
  })
}

function clearSessionWatch() {
  if (sessionWatchChannel && supabase) {
    void supabase.removeChannel(sessionWatchChannel)
  }
  sessionWatchChannel = null
  watchedUserId = null
  window.removeEventListener('focus', checkWatchedSession)
  document.removeEventListener('visibilitychange', checkWatchedSession)
  window.removeEventListener('pagehide', releaseSessionLockOnPageHide)
}

function readPersistedState(snapshot: LocalSaveSnapshot, key: keyof typeof SAVE_KEYS): Record<string, unknown> {
  const raw = snapshot.entries[SAVE_KEYS[key]]
  if (!raw) return {}

  try {
    const parsed = JSON.parse(raw)
    const state = parsed?.state
    return state && typeof state === 'object' && !Array.isArray(state) ? state : {}
  } catch {
    return {}
  }
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function saveSummary(snapshot: LocalSaveSnapshot) {
  const hero = readPersistedState(snapshot, 'hero')
  const map = readPersistedState(snapshot, 'map')
  const inventory = readPersistedState(snapshot, 'inventory')
  const spells = readPersistedState(snapshot, 'spells')
  const quests = readPersistedState(snapshot, 'quests')

  return {
    entryCount: Object.keys(snapshot.entries).length,
    level: num(hero.level),
    xp: num(hero.xp),
    gold: num(hero.gold),
    tilesPlaced: num(map.tilesPlaced),
    inventoryCount: Array.isArray(inventory.inventory) ? inventory.inventory.length : 0,
    earnedWordCount: Array.isArray(spells.earnedWordIds) ? spells.earnedWordIds.length : 0,
    questCount: Array.isArray(quests.quests) ? quests.quests.length : 0,
  }
}

// Conservative: only true when the local save is clearly an untouched new game,
// so restoring the cloud save automatically cannot lose progress.
function isFreshLocalSave(local: LocalSaveSnapshot): boolean {
  const s = saveSummary(local)
  return s.level <= 1
    && s.xp === 0
    && s.gold === 0
    && s.tilesPlaced === 0
    && s.inventoryCount === 0
    && s.earnedWordCount === 0
}

function hasMeaningfulDifference(local: LocalSaveSnapshot, remote: LocalSaveSnapshot): boolean {
  const l = saveSummary(local)
  const r = saveSummary(remote)

  if (l.entryCount === 0 || r.entryCount === 0) return true
  if (Math.abs(l.entryCount - r.entryCount) >= 3) return true
  if (Math.abs(l.level - r.level) >= 1) return true
  if (Math.abs(l.tilesPlaced - r.tilesPlaced) >= 5) return true
  if (Math.abs(l.inventoryCount - r.inventoryCount) >= 5) return true
  if (Math.abs(l.earnedWordCount - r.earnedWordCount) >= 3) return true
  if (Math.abs(l.questCount - r.questCount) >= 2) return true

  const goldGap = Math.abs(l.gold - r.gold)
  const biggestGold = Math.max(l.gold, r.gold)
  if (goldGap >= 100 && goldGap / Math.max(1, biggestGold) >= 0.25) return true

  const xpGap = Math.abs(l.xp - r.xp)
  const biggestXp = Math.max(l.xp, r.xp)
  if (xpGap >= 100 && xpGap / Math.max(1, biggestXp) >= 0.25) return true

  return false
}

async function fetchRemoteSave(userId: string): Promise<CloudSaveRow | null> {
  if (!supabase) return null
  const { data, error } = await supabase
    .from('cloud_saves')
    .select('*')
    .eq('user_id', userId)
    .eq('slot_key', CLOUD_SAVE_SLOT_KEY)
    .maybeSingle()

  if (error) throw error
  return data as CloudSaveRow | null
}

// PostgREST or-filter matching rows this client may still write to: lock free,
// owned by this client, or expired. Keeps lock writes atomic against races.
function lockOwnershipFilter(now = Date.now()): string {
  const staleBefore = new Date(now - CLOUD_SESSION_LEASE_MS).toISOString()
  return [
    'metadata->>activeClientSessionId.is.null',
    `metadata->>activeClientSessionId.eq."${getClientSessionId()}"`,
    'metadata->>activeClientHeartbeatAt.is.null',
    `metadata->>activeClientHeartbeatAt.lt."${staleBefore}"`,
  ].join(',')
}

async function upsertSnapshot(
  userId: string,
  snapshot: LocalSaveSnapshot,
  existing?: CloudSaveRow | null,
): Promise<CloudSaveRow> {
  if (!supabase) throw new Error('Supabase is not configured.')
  if (existing === undefined) existing = await fetchRemoteSave(userId)

  const payload = {
    save_data: snapshot,
    save_schema_version: SAVE_SCHEMA_VERSION,
    game_version: snapshot.appVersion,
    local_save_id: snapshot.localSaveId,
    local_updated_at: snapshot.capturedAt,
    metadata: withSessionLockMetadata(existing),
  }

  if (!existing) {
    const { data, error } = await supabase
      .from('cloud_saves')
      .insert({ user_id: userId, slot_key: CLOUD_SAVE_SLOT_KEY, ...payload })
      .select('*')
      .single()

    if (!error) {
      rememberLockMetadata(data as CloudSaveRow)
      return data as CloudSaveRow
    }

    // Another client may have created the row after our fetch. Never let an
    // upsert overwrite that client's fresh save/lock: fetch it, acquire the
    // lock conditionally, then retry through the guarded UPDATE path.
    if ((error as PostgrestErrorLike).code !== '23505') throw error
    const racedRow = await fetchRemoteSave(userId)
    if (!racedRow) throw error
    const lockedRow = await writeSessionLock(userId, racedRow)
    return upsertSnapshot(userId, snapshot, lockedRow)
  }

  const { data, error } = await supabase
    .from('cloud_saves')
    .update(payload)
    .eq('user_id', userId)
    .eq('slot_key', CLOUD_SAVE_SLOT_KEY)
    .or(lockOwnershipFilter())
    .select('*')

  if (error) throw error
  const row = (data as CloudSaveRow[] | null)?.[0]
  if (!row) throw new Error(ACTIVE_SESSION_ERROR)
  rememberLockMetadata(row)
  return row
}

async function writeSessionLock(
  userId: string,
  existing: CloudSaveRow | null,
  force = false,
): Promise<CloudSaveRow | null> {
  if (!supabase) return null
  if (!existing) return upsertSnapshot(userId, captureLocalSaveSnapshot(), null)

  let query = supabase
    .from('cloud_saves')
    .update({ metadata: withSessionLockMetadata(existing) })
    .eq('user_id', userId)
    .eq('slot_key', CLOUD_SAVE_SLOT_KEY)
  if (!force) query = query.or(lockOwnershipFilter())

  const { data, error } = await query.select('*')
  if (error) throw error
  const row = (data as CloudSaveRow[] | null)?.[0]
  if (!row) throw new Error(ACTIVE_SESSION_ERROR)
  rememberLockMetadata(row)
  return row
}

async function releaseSessionLock(userId: string): Promise<void> {
  if (!supabase) return
  const existing = await fetchRemoteSave(userId)
  if (!existing) return

  const lock = readSessionLock(existing.metadata)
  if (lock.activeClientSessionId !== getClientSessionId()) return

  const { error } = await supabase
    .from('cloud_saves')
    .update({ metadata: metadataWithoutLock(existing.metadata) })
    .eq('user_id', userId)
    .eq('slot_key', CLOUD_SAVE_SLOT_KEY)
    .eq('metadata->>activeClientSessionId', getClientSessionId())

  if (error) throw error
  lastKnownLockMetadata = null
}

// pagehide allows no awaited work, so this is a fire-and-forget keepalive PATCH
// built from cached state. The conditional filter makes it a no-op server-side
// if another client already took the lock; the 2 min lease stays the fallback.
function releaseSessionLockOnPageHide() {
  if (!supabaseRestConfig || !lastKnownLockMetadata) return
  const { user, session } = useCloudSaveStore.getState()
  const accessToken = session?.access_token
  if (!user || !accessToken) return
  if (readSessionLock(lastKnownLockMetadata).activeClientSessionId !== getClientSessionId()) return

  const params = new URLSearchParams({
    user_id: `eq.${user.id}`,
    slot_key: `eq.${CLOUD_SAVE_SLOT_KEY}`,
    'metadata->>activeClientSessionId': `eq.${getClientSessionId()}`,
  })
  void fetch(`${supabaseRestConfig.url}/rest/v1/cloud_saves?${params.toString()}`, {
    method: 'PATCH',
    keepalive: true,
    headers: {
      apikey: supabaseRestConfig.anonKey,
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify({ metadata: metadataWithoutLock(lastKnownLockMetadata) }),
  }).catch(() => {
    // Best effort only; the lease expiry covers failures.
  })
}

// Optimistic single round trip: conditionally take/refresh the lock and read
// the row back in one request. Falls back to fetch + write only when no row
// matched (row missing, or held by another client — which then throws).
async function assertExclusiveSession(userId: string): Promise<CloudSaveRow | null> {
  if (!supabase) return null

  const currentMetadata = lastKnownLockMetadata ?? {}
  const { data, error } = await supabase
    .from('cloud_saves')
    .update({ metadata: sessionLockMetadataFrom(currentMetadata) })
    .eq('user_id', userId)
    .eq('slot_key', CLOUD_SAVE_SLOT_KEY)
    .or(lockOwnershipFilter())
    .select('*')

  if (error) throw error
  const row = (data as CloudSaveRow[] | null)?.[0]
  if (row) {
    rememberLockMetadata(row)
    return row
  }

  const remote = await fetchRemoteSave(userId)
  if (isLockedByAnotherClient(remote)) {
    throw new Error(ACTIVE_SESSION_ERROR)
  }
  return writeSessionLock(userId, remote)
}

async function claimExclusiveSession(userId: string, revokeOtherSessions: boolean): Promise<void> {
  if (revokeOtherSessions) {
    const { error } = await supabase!.auth.signOut({ scope: 'others' })
    if (error) throw error
  }
  const existing = await fetchRemoteSave(userId)
  await writeSessionLock(userId, existing, true)
}

async function signOutLocalForExclusiveConflict(): Promise<void> {
  clearSessionHeartbeat()
  clearSessionWatch()
  clearSyncRetry()
  lastKnownLockMetadata = null
  if (supabase) await supabase.auth.signOut({ scope: 'local' })
}

async function checkWatchedSession(): Promise<void> {
  if (!watchedUserId) return

  try {
    const remote = await fetchRemoteSave(watchedUserId)
    if (!isLockedByAnotherClient(remote)) return
    setExclusiveConflictState()
    await signOutLocalForExclusiveConflict()
  } catch {
    // Network/RLS errors should not kick the player out by themselves.
  }
}

function handleWatchedRow(row: CloudSaveRow | null) {
  if (!isLockedByAnotherClient(row)) return
  setExclusiveConflictState()
  void signOutLocalForExclusiveConflict()
}

function startSessionWatch(userId: string) {
  clearSessionWatch()
  watchedUserId = userId
  window.addEventListener('focus', checkWatchedSession)
  document.addEventListener('visibilitychange', checkWatchedSession)
  window.addEventListener('pagehide', releaseSessionLockOnPageHide)

  if (!supabase) return
  sessionWatchChannel = supabase
    .channel(`cloud-session-lock:${userId}:${getClientSessionId()}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'cloud_saves',
        filter: `user_id=eq.${userId}`,
      },
      (payload) => {
        const row = (payload.new && typeof payload.new === 'object')
          ? payload.new as CloudSaveRow
          : null
        handleWatchedRow(row)
      },
    )
    .subscribe()
}

function startSessionHeartbeat(userId: string) {
  clearSessionHeartbeat()
  sessionHeartbeatTimer = window.setInterval(() => {
    assertExclusiveSession(userId).catch(() => {
      setExclusiveConflictState()
      void signOutLocalForExclusiveConflict()
    })
  }, CLOUD_SESSION_HEARTBEAT_MS)
}

function startExclusiveSessionMonitoring(userId: string) {
  startSessionHeartbeat(userId)
  startSessionWatch(userId)
  void checkWatchedSession()
}

function markAcceptedRemote(row: CloudSaveRow) {
  localStorage.setItem(CLOUD_ACCEPTED_REMOTE_UPDATED_AT_KEY, remoteSaveToken(row))
}

function clearAcceptedRemote() {
  localStorage.removeItem(CLOUD_ACCEPTED_REMOTE_UPDATED_AT_KEY)
}

function isAcceptedRemote(row: CloudSaveRow): boolean {
  return localStorage.getItem(CLOUD_ACCEPTED_REMOTE_UPDATED_AT_KEY) === remoteSaveToken(row)
}

function clearStalePendingRestore(row: CloudSaveRow) {
  const pendingRestore = localStorage.getItem(CLOUD_RESTORE_OFFLINE_PENDING_KEY)
  if (pendingRestore && pendingRestore !== remoteSaveToken(row)) {
    localStorage.removeItem(CLOUD_RESTORE_OFFLINE_PENDING_KEY)
  }
}

function remoteSaveToken(row: CloudSaveRow): string {
  return `${row.local_save_id}:${row.local_updated_at}`
}

function applyRemoteSaveAndReload(row: CloudSaveRow) {
  const remoteLastActiveAt = row.save_data.lastActiveAt
    ?? Date.parse(row.local_updated_at || row.updated_at)
  applyLocalSaveSnapshot({
    ...row.save_data,
    capturedAt: row.save_data.capturedAt || row.local_updated_at,
    lastActiveAt: Number.isFinite(remoteLastActiveAt) ? remoteLastActiveAt : undefined,
  })
  markAcceptedRemote(row)
  window.location.reload()
}

export const useCloudSaveStore = create<CloudSaveStore>((set, get) => ({
  configured: isSupabaseConfigured,
  authMode: 'sign-in',
  recoveryEmail: null,
  status: isSupabaseConfigured ? 'idle' : 'error',
  session: null,
  user: null,
  remoteUpdatedAt: null,
  localSnapshotAt: null,
  remoteChecked: false,
  message: isSupabaseConfigured ? null : 'Cloud save is missing Supabase environment variables.',
  error: null,
  pendingRemote: null,

  init: async () => {
    if (!supabase) return
    if (localStorage.getItem(LOCAL_PLAY_KEY) === '1') {
      set({
        status: 'signed-out',
        session: null,
        user: null,
        pendingRemote: null,
        remoteChecked: false,
      })
      return
    }
    if (initPromise) return initPromise

    let initialized = false
    initPromise = (async () => {
      try {
        set({ status: 'loading', error: null })

        const { data, error } = await supabase.auth.getSession()
        if (error) {
          set({ status: 'error', error: error.message })
          return
        }

        const session = data.session
        if (session?.user) {
          try {
            const activation = activateLocalSaveAccount(session.user.id)
            if (activation.switchedAccount) {
              set({
                status: 'loading',
                session: null,
                user: null,
                pendingRemote: null,
                remoteChecked: false,
                message: 'Loading this account\'s local save.',
              })
              scheduleAccountSwitchReload()
              initialized = true
              return
            }
          } catch (accountError) {
            await supabase.auth.signOut({ scope: 'local' })
            set({ status: 'error', session: null, user: null, error: localAccountError(accountError) })
            return
          }
        }
        set({
          status: authStatusFromSession(session),
          session,
          user: session?.user ?? null,
          remoteChecked: false,
        })
        if (session?.user) startExclusiveSessionMonitoring(session.user.id)

        supabase.auth.onAuthStateChange((event, nextSession) => {
          const previousUserId = get().user?.id ?? null
          const nextUserId = nextSession?.user?.id ?? null
          const userChanged = previousUserId !== nextUserId
          const shouldClearPending = event === 'SIGNED_OUT' || userChanged
          // Manual flows (sign in/up, OTP) claim the lock, monitor and pull
          // themselves; reacting here too would race them and could reset
          // remoteChecked after their pull already completed.
          const explicitAuthFlow = manualAuthInProgress
          if (nextSession?.user && !explicitAuthFlow) {
            try {
              const activation = activateLocalSaveAccount(nextSession.user.id)
              if (activation.switchedAccount && event !== 'PASSWORD_RECOVERY') {
                clearSessionHeartbeat()
                clearSessionWatch()
                set({
                  status: 'loading',
                  session: null,
                  user: null,
                  pendingRemote: null,
                  remoteChecked: false,
                  message: 'Loading this account\'s local save.',
                })
                scheduleAccountSwitchReload()
                return
              }
              if (activation.switchedAccount) reloadAfterPasswordUpdate = true
            } catch (accountError) {
              void supabase?.auth.signOut({ scope: 'local' })
              set({ status: 'error', session: null, user: null, error: localAccountError(accountError) })
              return
            }
          }
          const keepBusyStatus = !!nextSession?.user && (explicitAuthFlow || get().status === 'syncing')
          set({
            session: nextSession,
            user: nextSession?.user ?? null,
            status: keepBusyStatus ? get().status : authStatusFromSession(nextSession),
            authMode: event === 'PASSWORD_RECOVERY' ? 'password-reset' : get().authMode,
            pendingRemote: shouldClearPending ? null : get().pendingRemote,
            remoteChecked: nextSession?.user && !userChanged ? get().remoteChecked : false,
          })
          if (nextSession?.user && !explicitAuthFlow) startExclusiveSessionMonitoring(nextSession.user.id)
          else {
            clearSessionHeartbeat()
            clearSessionWatch()
          }
          if (nextSession?.user && !explicitAuthFlow && (userChanged || !get().remoteChecked)) {
            window.setTimeout(() => {
              get().pullRemoteSave().catch((err: unknown) => {
                set({ status: 'error', error: err instanceof Error ? err.message : String(err) })
              })
            }, 0)
          }
        })

        if (session?.user) await get().pullRemoteSave()
        initialized = true
      } finally {
        // Keep the successful singleton (and its auth subscription), but let a
        // later call retry after transient startup failures.
        if (!initialized) initPromise = null
      }
    })()

    return initPromise
  },

  setAuthMode: (authMode) => set({ authMode, message: null, error: null }),

  signInWithPassword: async (email, password) => {
    if (!supabase) return
    manualAuthInProgress = true
    try {
      set({ status: 'loading', error: null, message: null })
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      })
      if (error) {
        set({ status: 'error', error: error.message })
        return
      }
      if (data.session?.user) {
        try {
          const activation = activateLocalSaveAccount(data.session.user.id)
          if (activation.switchedAccount) {
            clearSessionHeartbeat()
            clearSessionWatch()
            set({
              status: 'loading',
              session: null,
              user: null,
              pendingRemote: null,
              remoteChecked: false,
              message: 'Loading this account\'s local save.',
            })
            scheduleAccountSwitchReload()
            return
          }
          await claimExclusiveSession(data.session.user.id, true)
          startExclusiveSessionMonitoring(data.session.user.id)
        } catch (err) {
          await signOutLocalForExclusiveConflict()
          set({ status: 'error', session: null, user: null, error: err instanceof Error ? err.message : String(err) })
          return
        }
      }
      set({
        status: authStatusFromSession(data.session),
        session: data.session,
        user: data.session?.user ?? null,
        authMode: 'sign-in',
        message: 'Login successful.',
      })
      if (data.session?.user) await get().pullRemoteSave()
    } finally {
      manualAuthInProgress = false
    }
  },

  signUpWithPassword: async (email, password) => {
    if (!supabase) return
    manualAuthInProgress = true
    try {
      set({ status: 'loading', error: null, message: null })
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: getSupabaseEmailRedirectTo(),
        },
      })
      if (error) {
        set({ status: 'error', error: error.message })
        return
      }
      if (data.session?.user) {
        try {
          const activation = activateLocalSaveAccount(data.session.user.id)
          if (activation.switchedAccount) {
            clearSessionHeartbeat()
            clearSessionWatch()
            set({
              status: 'loading',
              session: null,
              user: null,
              pendingRemote: null,
              remoteChecked: false,
              message: 'Loading this account\'s local save.',
            })
            scheduleAccountSwitchReload()
            return
          }
          await claimExclusiveSession(data.session.user.id, true)
          startExclusiveSessionMonitoring(data.session.user.id)
        } catch (err) {
          await signOutLocalForExclusiveConflict()
          set({ status: 'error', session: null, user: null, error: err instanceof Error ? err.message : String(err) })
          return
        }
      }
      set({
        status: authStatusFromSession(data.session),
        session: data.session,
        user: data.session?.user ?? null,
        authMode: 'sign-in',
        message: data.session
          ? 'Account created.'
          : 'Account created. Check your email to confirm before logging in.',
      })
      if (data.session?.user) await get().pullRemoteSave()
    } finally {
      manualAuthInProgress = false
    }
  },

  requestPasswordRecovery: async (email) => {
    if (!supabase) return
    set({ status: 'loading', error: null, message: null })
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false },
    })
    if (error) {
      set({ status: 'error', error: error.message })
      return
    }
    set({
      status: 'signed-out',
      authMode: 'password-recovery-verify',
      recoveryEmail: email,
      message: 'Recovery code sent. Check your email.',
    })
  },

  verifyRecoveryOtp: async (email, token) => {
    if (!supabase) return
    manualAuthInProgress = true
    try {
      set({ status: 'loading', error: null, message: null })
      const { data, error } = await supabase.auth.verifyOtp({
        email,
        token,
        type: 'email',
      })
      if (error) {
        set({ status: 'error', error: error.message })
        return
      }
      if (data.session?.user) {
        try {
          const activation = activateLocalSaveAccount(data.session.user.id)
          reloadAfterPasswordUpdate ||= activation.switchedAccount
          await claimExclusiveSession(data.session.user.id, true)
          startExclusiveSessionMonitoring(data.session.user.id)
        } catch (err) {
          await signOutLocalForExclusiveConflict()
          set({ status: 'error', session: null, user: null, error: err instanceof Error ? err.message : String(err) })
          return
        }
      }
      set({
        status: authStatusFromSession(data.session),
        session: data.session,
        user: data.session?.user ?? null,
        authMode: 'password-reset',
        recoveryEmail: null,
        message: 'Code confirmed. Choose a new password.',
      })
    } finally {
      manualAuthInProgress = false
    }
  },

  updatePassword: async (password) => {
    if (!supabase) return
    set({ status: 'loading', error: null, message: null })
    const { error } = await supabase.auth.updateUser({ password })
    if (error) {
      set({ status: 'error', error: error.message })
      return
    }
    const userId = get().user?.id
    if (userId) {
      try {
        await releaseSessionLock(userId)
      } catch {
        // Best effort; the lease expiry covers failures.
      }
    }
    await supabase.auth.signOut({ scope: 'local' })
    clearSessionHeartbeat()
    clearSessionWatch()
    clearSyncRetry()
    set({
      status: 'signed-out',
      session: null,
      user: null,
      authMode: 'sign-in',
      message: 'Password updated. Sign in again.',
    })
    if (reloadAfterPasswordUpdate) {
      reloadAfterPasswordUpdate = false
      scheduleAccountSwitchReload()
    }
  },

  signOut: async () => {
    if (!supabase) return
    const userId = get().user?.id
    if (userId) {
      try {
        await releaseSessionLock(userId)
      } catch {
        // Signing out should not be blocked by a best-effort lock release.
      }
    }
    const { error } = await supabase.auth.signOut({ scope: 'local' })
    if (error) {
      set({ status: 'error', error: error.message })
      return
    }
    clearSessionHeartbeat()
    clearSessionWatch()
    clearSyncRetry()
    set({
      status: 'signed-out',
      session: null,
      user: null,
      pendingRemote: null,
      remoteChecked: false,
      authMode: 'sign-in',
      message: 'Signed out. Local progress remains on this device.',
    })
  },

  pushLocalSave: async (force = false, providedLockedRow) => {
    if (localStorage.getItem(LOCAL_PLAY_KEY) === '1') return
    if (!force && (get().pendingRemote || !get().remoteChecked || get().status === 'syncing')) return
    const user = get().user
    if (!user) return

    set({ status: 'syncing', error: null, message: null })
    try {
      // Callers that just locked the row (pullRemoteSave) pass it in so the
      // push doesn't redo the lock round trips.
      const lockedRow = providedLockedRow !== undefined
        ? providedLockedRow
        : await assertExclusiveSession(user.id)
      markLocalSaveChanged()
      const snapshot = captureLocalSaveSnapshot()
      const row = await upsertSnapshot(user.id, snapshot, lockedRow)
      clearAcceptedRemote()
      clearSyncRetry()
      set({
        status: 'signed-in',
        remoteUpdatedAt: row.updated_at,
        localSnapshotAt: snapshot.capturedAt,
        remoteChecked: true,
        pendingRemote: null,
        message: 'Cloud save updated.',
      })
    } catch (err) {
      if (err instanceof Error && err.message === ACTIVE_SESSION_ERROR) {
        await signOutLocalForExclusiveConflict()
        setExclusiveConflictState()
        return
      }
      set({ status: 'error', error: err instanceof Error ? err.message : String(err) })
      scheduleSyncRetry()
    }
  },

  pullRemoteSave: async () => {
    if (localStorage.getItem(LOCAL_PLAY_KEY) === '1') return
    if (get().pendingRemote || get().status === 'syncing') return
    const user = get().user
    if (!user) return

    set({ status: 'syncing', error: null, message: null })
    try {
      const remote = await assertExclusiveSession(user.id)
      clearSyncRetry()
      const hadLocalUpdatedAt = getLocalSaveUpdatedAt() !== null
      const local = captureLocalSaveSnapshot({ markChanged: false })
      if (!remote) {
        // Unblock the game first; the initial upload can finish in background.
        set({
          status: 'signed-in',
          localSnapshotAt: local.capturedAt,
          remoteChecked: true,
          pendingRemote: null,
        })
        void get().pushLocalSave(true, null)
        return
      }

      const remoteSnapshot = remote.save_data
      const remoteSchemaVersion = Math.max(num(remote.save_schema_version), num(remoteSnapshot?.schemaVersion))
      if (remoteSchemaVersion > SAVE_SCHEMA_VERSION) {
        // Loading (or overwriting) a newer-schema save from an older client can
        // corrupt it. Keep remoteChecked false so autosaves stay blocked too.
        set({
          status: 'error',
          remoteUpdatedAt: remote.updated_at,
          localSnapshotAt: local.capturedAt,
          remoteChecked: false,
          pendingRemote: null,
          error: 'Cloud save was created by a newer game version. Update this device to keep syncing.',
        })
        return
      }
      const acceptedRemote = isAcceptedRemote(remote)
      const localIsNewer = compareIso(local.capturedAt, remote.local_updated_at) > 0
      const remoteIsNewer = compareIso(remote.local_updated_at, local.capturedAt) > 0
      const timestampGapMs = Math.abs(compareIso(local.capturedAt, remote.local_updated_at))
      const withinConflictGrace = timestampGapMs <= CLOUD_SAVE_CONFLICT_GRACE_MS
      const restoreRemoteUpdatedAt = localStorage.getItem(CLOUD_RESTORE_OFFLINE_PENDING_KEY)
      const restoreOfflinePending = restoreRemoteUpdatedAt === remoteSaveToken(remote) && acceptedRemote
      const meaningfulDifference = hasMeaningfulDifference(local, remoteSnapshot)
      clearStalePendingRestore(remote)

      if (!hadLocalUpdatedAt && !meaningfulDifference) {
        applyRemoteSaveAndReload(remote)
        return
      }

      if (!hadLocalUpdatedAt && meaningfulDifference) {
        if (isFreshLocalSave(local)) {
          applyRemoteSaveAndReload(remote)
          return
        }
        set({
          status: 'signed-in',
          pendingRemote: remote,
          remoteUpdatedAt: remote.updated_at,
          localSnapshotAt: local.capturedAt,
          remoteChecked: true,
          message: 'Cloud and local progress differ. Choose which one to keep.',
        })
        return
      }

      if (localIsNewer && (restoreOfflinePending || (acceptedRemote && !meaningfulDifference) || (withinConflictGrace && !meaningfulDifference))) {
        localStorage.removeItem(CLOUD_RESTORE_OFFLINE_PENDING_KEY)
        // Local wins: unblock the game and push in background with the row
        // this pull already locked.
        set({
          status: 'signed-in',
          remoteUpdatedAt: remote.updated_at,
          localSnapshotAt: local.capturedAt,
          remoteChecked: true,
          pendingRemote: null,
        })
        void get().pushLocalSave(true, remote)
        return
      }

      if (acceptedRemote && !remoteIsNewer) {
        set({
          status: 'signed-in',
          remoteUpdatedAt: remote.updated_at,
          localSnapshotAt: local.capturedAt,
          remoteChecked: true,
          pendingRemote: null,
          message: 'Cloud save is up to date.',
        })
        return
      }

      if (remoteIsNewer && !meaningfulDifference) {
        applyRemoteSaveAndReload(remote)
        return
      }

      if (remoteIsNewer) {
        set({
          status: 'signed-in',
          pendingRemote: remote,
          remoteUpdatedAt: remote.updated_at,
          localSnapshotAt: local.capturedAt,
          remoteChecked: true,
          message: 'A newer cloud save is available.',
        })
        return
      }

      if (localIsNewer) {
        if (restoreOfflinePending || !meaningfulDifference) {
          localStorage.removeItem(CLOUD_RESTORE_OFFLINE_PENDING_KEY)
          set({
            status: 'signed-in',
            remoteUpdatedAt: remote.updated_at,
            localSnapshotAt: local.capturedAt,
            remoteChecked: true,
            pendingRemote: null,
          })
          void get().pushLocalSave(true, remote)
          return
        }
        set({
          status: 'signed-in',
          pendingRemote: remote,
          remoteUpdatedAt: remote.updated_at,
          localSnapshotAt: local.capturedAt,
          remoteChecked: true,
          message: 'Local progress is newer than the cloud save. Choose which one to keep.',
        })
        return
      }

      set({
        status: 'signed-in',
        remoteUpdatedAt: remote.updated_at,
        localSnapshotAt: local.capturedAt,
        remoteChecked: true,
        pendingRemote: null,
        message: 'Cloud save is up to date.',
      })
    } catch (err) {
      if (err instanceof Error && err.message === ACTIVE_SESSION_ERROR) {
        await signOutLocalForExclusiveConflict()
        setExclusiveConflictState()
        return
      }
      set({ status: 'error', error: err instanceof Error ? err.message : String(err) })
      scheduleSyncRetry()
    }
  },

  chooseLocal: async () => {
    const overwritten = get().pendingRemote
    if (overwritten) {
      try {
        localStorage.setItem(CLOUD_OVERWRITTEN_BACKUP_KEY, JSON.stringify(overwritten))
      } catch {
        // Best-effort backup; quota errors must not block the user's choice.
      }
    }
    clearAcceptedRemote()
    await get().pushLocalSave(true)
  },

  chooseRemote: async () => {
    const remote = get().pendingRemote
    if (!remote) return
    const remoteLastActiveAt = remote.save_data.lastActiveAt
      ?? Date.parse(remote.local_updated_at || remote.updated_at)
    localStorage.removeItem(LOCAL_PLAY_KEY)
    localStorage.setItem(CLOUD_RESTORE_OFFLINE_PENDING_KEY, remoteSaveToken(remote))
    markAcceptedRemote(remote)
    set({
      status: 'syncing',
      pendingRemote: null,
      remoteUpdatedAt: remote.updated_at,
      localSnapshotAt: remote.local_updated_at,
      remoteChecked: false,
      message: 'Restoring cloud save.',
      error: null,
    })
    applyLocalSaveSnapshot({
      ...remote.save_data,
      capturedAt: remote.save_data.capturedAt || remote.local_updated_at,
      lastActiveAt: Number.isFinite(remoteLastActiveAt) ? remoteLastActiveAt : undefined,
    })
    window.location.reload()
  },

  clearMessage: () => set({ message: null, error: null }),
}))
