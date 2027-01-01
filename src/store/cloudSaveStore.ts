import { supplyRevision } from '../modules/loot/consumables'
import { bindCriticalSave } from '../lib/cloudAutosave'
import { STARTER_NPCS, starterSlots } from '../modules/party/roster'
import type { PartyNpc, PartyRecruitOffer, PartySlot } from '../types/party'
import type { Quest } from '../types/quest'
import { SaveValidationError } from '../core/saveValidation'
import type { ProgressionCursor } from '../core/progressionCursor'
import { cycleRevision } from '../modules/progression/cycle'
import { pendingImport, readSource, stageImport, type ImportSource } from '../modules/legacyImport/source'
import { clearSlotSelection, sandboxGeneration, saveContext, selectSlot } from '../infrastructure/saveSession'
import { serverNow } from '../infrastructure/serverClock'
import { tabLifetime } from '../infrastructure/saveTabLock'
import {
  getClientSessionId,
  isLockedByAnotherClient,
  lockOwnershipFilter,
  metadataWithoutLock,
  readSessionLock,
  sessionLockMetadataFrom,
} from '../lib/cloudSessionLease'
import { createCloudSaveScheduler, type CloudSavePriority } from '../lib/cloudSaveScheduler'
import { create } from 'zustand'
import type { RealtimeChannel, Session, User } from '@supabase/supabase-js'
import { createRecoveryAuth, supabase, isSupabaseConfigured, supabaseRestConfig } from '../lib/supabase'
import {
  CLOUD_ACCEPTED_REMOTE_UPDATED_AT_KEY,
  CLOUD_OVERWRITTEN_BACKUP_KEY,
  IMPORT_PENDING_KEY,
  CLOUD_SAVE_SLOT_KEY,
  CLOUD_RESTORE_OFFLINE_PENDING_KEY,
  LOCAL_PLAY_KEY,
  OFFLINE_SYNC_PENDING_KEY,
  saveStorage,
  SAVE_KEYS,
  SNAPSHOT_VERSION,
  applyLocalSaveSnapshot,
  assertValidSnapshot,
  blockSave,
  captureLocalSaveSnapshot,
  getLocalSaveUpdatedAt,
  isSaveBlocked,
  markLocalSaveChanged,
  type LocalSaveSnapshot,
} from './save'

type CloudStatus = 'idle' | 'loading' | 'signed-out' | 'signed-in' | 'syncing' | 'error'
type AuthMode = 'sign-in' | 'sign-up' | 'password-recovery-request' | 'password-recovery-verify' | 'password-reset'

interface CloudSaveRow {
  user_id: string
  slot_key: string
  sandbox_generation?: string | null
  save_data: LocalSaveSnapshot
  save_schema_version?: number
  game_version: string
  local_save_id: string | null
  local_updated_at: string | null
  metadata: Record<string, unknown>
  updated_at: string
}

interface CloudSaveStore {
  reviewingImport: boolean
  configured: boolean
  authMode: AuthMode
  authRetry: 'init' | 'finish-login' | null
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
  retryAuth(): Promise<void>
  setAuthMode(mode: AuthMode): void
  signInWithPassword(email: string, password: string): Promise<void>
  signUpWithPassword(email: string, password: string): Promise<void>
  requestPasswordRecovery(email: string): Promise<void>
  verifyRecoveryOtp(email: string, token: string): Promise<void>
  updatePassword(password: string): Promise<void>
  signOut(): Promise<void>
  pushLocalSave(force?: boolean): Promise<boolean>
  pullRemoteSave(): Promise<void>
  chooseLocal(): Promise<void>
  chooseRemote(): Promise<void>
  clearMessage(): void
}

let initPromise: Promise<void> | null = null
const CLOUD_SAVE_CONFLICT_GRACE_MS = 5 * 60 * 1000
let authListenerRegistered = false
let pendingLoginUserId: string | null = null
let exclusiveConflict = false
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
let recoveryAuth: ReturnType<typeof createRecoveryAuth> | null = null
// Latest metadata returned by a lock write, so the pagehide release can build
// its payload without fetching (no async work is reliable during pagehide).
let lastKnownLockMetadata: Record<string, unknown> | null = null

function clearSyncRetry() {
  if (syncRetryTimer !== null) {
    window.clearTimeout(syncRetryTimer)
    syncRetryTimer = null
  }
  syncRetryAttempt = 0
}

function blockCloudSave(error: unknown) {
  if (!isSaveBlocked()) blockSave(error)
  clearSyncRetry()
  clearSessionHeartbeat()
  clearSessionWatch()
  // A storage read can fail inside the scheduler's canPush(). Let it finish
  // settling that batch before cancel() clears its pending reference.
  queueMicrotask(() => cloudWrites.cancel())
  useCloudSaveStore.setState({
    status: 'error',
    remoteChecked: false,
    authRetry: null,
    message: null,
    error: errorMessage(error),
  })
}

// Only synchronous storage and snapshot operations belong here. Transport
// failures must still reach the normal reconciliation/retry path.
function localOperation<T>(operation: () => T): T | undefined {
  if (tabLifetime.aborted || isSaveBlocked()) return
  try {
    const result = operation()
    if (!isSaveBlocked()) return result
  } catch (error) {
    blockCloudSave(error)
  }
}

// Pull is the reconciler: it re-applies, prompts, or pushes as needed, so a
// single retry path through pullRemoteSave covers failed pulls and pushes.
function scheduleSyncRetry() {
  if (tabLifetime.aborted || isSaveBlocked() || syncRetryTimer !== null) return
  const delay = Math.min(SYNC_RETRY_BASE_MS * 2 ** syncRetryAttempt, SYNC_RETRY_MAX_MS)
  syncRetryAttempt += 1
  syncRetryTimer = window.setTimeout(() => {
    syncRetryTimer = null
    if (!localOperation(() => localStorage.getItem(LOCAL_PLAY_KEY) !== '1')) return
    const { user, pendingRemote } = useCloudSaveStore.getState()
    if (!user || user.id !== saveContext.userId || pendingRemote) return
    if (localOperation(() => saveStorage.getItem(OFFLINE_SYNC_PENDING_KEY))) {
      scheduleSyncRetry()
      return
    }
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

function rememberLockMetadata(row: CloudSaveRow | null) {
  if (row?.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)) {
    lastKnownLockMetadata = row.metadata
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
  // Supabase shares auth storage across tabs, even for a "local" sign-out.
  // Fence this document until an explicit login, including token refresh events.
  exclusiveConflict = true
  pendingLoginUserId = null
  clearSessionHeartbeat()
  clearSessionWatch()
  clearSyncRetry()
  lastKnownLockMetadata = null
  useCloudSaveStore.setState({
    authRetry: null,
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
  if (!tabLifetime.aborted) window.removeEventListener('pagehide', releaseSessionLockOnPageHide)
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
    paidRefunds: num(hero.paidRefunds),
    refundCredits: num(hero.attributeRefundCredits),
    tilesPlaced: num(map.tilesPlaced),
    hasCycleProgress: !!cycleRevision(map.cycle),
    inventoryCount: Array.isArray(inventory.inventory) ? inventory.inventory.length : 0,
    earnedWordCount: Array.isArray(spells.earnedWordIds) ? spells.earnedWordIds.length : 0,
    questCount: Array.isArray(quests.quests) ? quests.quests.length : 0,
  }
}

function readParty(snapshot: LocalSaveSnapshot) {
  return readPersistedState(snapshot, 'party') as {
    partyRng?: number[]
    slots?: PartySlot[]
    knownNpcs?: PartyNpc[]
    recruitOffers?: PartyRecruitOffer[]
    fightLog?: unknown[]
  }
}

// Starter creation alone is not progress, nor is the unused seed it initializes.
function hasPartyProgress(party: ReturnType<typeof readParty>) {
  const defaults = starterSlots()
  return !!(party.fightLog?.length || party.recruitOffers?.length
    || party.knownNpcs?.some(n => !STARTER_NPCS.includes(n.id) || n.explorerWins || n.explorerLosses)
    || party.slots?.some((slot, i) => slot.memberId || slot.mode !== defaults[i]?.mode))
}

// Conservative: only true when the local save is clearly an untouched new game,
// so restoring the cloud save automatically cannot lose progress.
function isFreshLocalSave(local: LocalSaveSnapshot): boolean {
  const s = saveSummary(local)
  const spells = readPersistedState(local, 'spells')
  const battle = readPersistedState(local, 'battle')
  return s.level <= 1
    && !s.questCount && !hasPartyProgress(readParty(local))
    && !battle.hitLanded && !battle.winner && !battle.turn && !battle.encounterReward
    && s.xp === 0
    && s.gold === 0
    && s.paidRefunds === 0 && s.refundCredits === 0
    && s.tilesPlaced === 0
    && !s.hasCycleProgress
    && s.inventoryCount === 0
    && !supplyRevision(readPersistedState(local, 'inventory'))
    && s.earnedWordCount === 0
    && !spells.progression && !spells.wordSand && !spells.wordBitCredits
    && !Object.keys(spells.wordBits ?? {}).length
}

// Revisions can share the same timestamp, including after device clock changes.
// The cursor is validated before comparison and does not include session data.
function progressRevision(snapshot: LocalSaveSnapshot): string {
  const cursor = readPersistedState(snapshot, 'spells').progression as ProgressionCursor | undefined
  const hero = readPersistedState(snapshot, 'hero')
  const revision = cursor ? JSON.stringify([cursor.version, cursor.seed, cursor.nowMs, ...cursor.rng]) : ''
  const paid = num(hero.paidRefunds)
  const credits = num(hero.attributeRefundCredits)
  let base = paid || credits ? revision + ':refund:' + paid + ':' + credits : revision
  const map = readPersistedState(snapshot, 'map')
  const battle = readPersistedState(snapshot, 'battle')
  const cycle = cycleRevision(map.cycle)
  if (cycle) base += ':cycle:' + cycle
  if (map.worldRng) base += ':world:' + JSON.stringify([map.worldRng, map.fogSeed, map.tilesPlaced,
    map.playerPos, map.scene, battle.encounterOrigin])
  const party = readParty(snapshot)
  if (hasPartyProgress(party)) base += ':party:' + JSON.stringify([
    party.partyRng, party.slots, party.knownNpcs?.map(n => [n.id, n.explorerPos, n.explorerWins, n.explorerLosses]),
    party.recruitOffers?.map(o => o.npc?.id),
  ])
  const quests = readPersistedState(snapshot, 'quests').quests as Quest[] | undefined
  if (quests?.length) base += ':quests:' + JSON.stringify(quests.map(q => [
    q.id, q.status, q.status === 'active' ? q.objective : null,
  ]))
  const inventory = readPersistedState(snapshot, 'inventory')
  const supplies = supplyRevision(inventory)
  if (supplies) base += ':supplies:' + supplies
  const chestRng = inventory.chestRng
  if (chestRng) base += ':chest:' + JSON.stringify(chestRng)
  if (!battle.combatRng) return base
  return base + ':fight:' + JSON.stringify([battle.combatRng, battle.phase, battle.hitLanded,
    battle.attacker, battle.turn, battle.hitsLeft, battle.winner, battle.rewardsClaimed,
    battle.skipSpent, hero.skipCharges, battle.timeline])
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

function untilPageHide<T extends { abortSignal(signal: AbortSignal): unknown }>(query: T): T {
  tabLifetime.throwIfAborted()
  query.abortSignal?.(tabLifetime)
  return query
}

function assertValidRemote(row: CloudSaveRow) {
  const version = row?.save_schema_version
  if (version !== undefined && (!Number.isSafeInteger(version) || version < 1)) {
    throw new SaveValidationError('invalid')
  }
  if (version !== undefined && version > SNAPSHOT_VERSION) {
    throw new SaveValidationError('future')
  }
  assertValidSnapshot(row?.save_data)
  if ((version === SNAPSHOT_VERSION) !== (row.save_data.schemaVersion === SNAPSHOT_VERSION)) {
    throw new SaveValidationError('invalid')
  }
}

function validatedRemote(row: CloudSaveRow): CloudSaveRow {
  tabLifetime.throwIfAborted()
  try {
    assertValidRemote(row)
    return row
  } catch (error) {
    // Never let an invalid row look like an empty slot to the caller.
    blockCloudSave(error)
    throw error
  }
}

async function fetchRemoteSave(userId: string): Promise<CloudSaveRow | null> {
  if (!supabase) return null
  const query = supabase
    .from('cloud_saves')
    .select('*')
    .eq('user_id', userId)
    .eq('slot_key', CLOUD_SAVE_SLOT_KEY)
  const { data, error } = await untilPageHide(query).maybeSingle()
  tabLifetime.throwIfAborted()

  if (error) throw error
  if (CLOUD_SAVE_SLOT_KEY !== 'default' && (!data || (data.sandbox_generation ?? null) !== sandboxGeneration)) {
    // Never upload a stale device's progress into a replacement sandbox.
    cloudWrites.cancel()
    clearSessionHeartbeat()
    clearSessionWatch()
    useCloudSaveStore.setState({ remoteChecked: false })
    selectSlot('default')
    throw new RemoteChangedError()
  }
  return data == null ? null : validatedRemote(data as CloudSaveRow)
}

class RemoteChangedError extends Error {}

function isUniqueViolation(error: unknown) {
  return !!error && typeof error === 'object' && 'code' in error && error.code === '23505'
}

async function upsertSnapshot(
  userId: string,
  snapshot: LocalSaveSnapshot,
  existing: CloudSaveRow | null,
  now: number,
): Promise<CloudSaveRow> {
  if (!supabase) throw new Error('Supabase is not configured.')
  if (isSaveBlocked()) throw new Error('Save recovery required.')

  assertValidSnapshot(snapshot)
  if (snapshot.schemaVersion !== SNAPSHOT_VERSION) throw new SaveValidationError('invalid')
  const payload = {
    save_data: snapshot,
    save_schema_version: SNAPSHOT_VERSION,
    game_version: snapshot.appVersion,
    local_save_id: snapshot.localSaveId,
    local_updated_at: snapshot.capturedAt,
    metadata: sessionLockMetadataFrom(existing?.metadata ?? {}, now),
  }

  if (!existing) {
    if (CLOUD_SAVE_SLOT_KEY !== 'default') throw new RemoteChangedError()
    const query = supabase
      .from('cloud_saves')
      .insert({ user_id: userId, slot_key: CLOUD_SAVE_SLOT_KEY, ...payload })
      .select('*')
    const { data, error } = await untilPageHide(query).single()

    if (error) throw error
    const row = validatedRemote(data as CloudSaveRow)
    rememberLockMetadata(row)
    return row
  }

  let query = supabase
    .from('cloud_saves')
    .update(payload)
    .eq('user_id', userId)
    .eq('slot_key', CLOUD_SAVE_SLOT_KEY)
    .eq('updated_at', existing.updated_at)
    .eq('metadata->>activeClientSessionId', getClientSessionId())
  // Older rows can have either field unset. PostgREST eq.null does not match SQL NULL.
  for (const key of ['local_save_id', 'local_updated_at'] as const) {
    const value = existing[key]
    query = value === null ? query.is(key, null) : query.eq(key, value)
  }
  const { data, error } = await untilPageHide(query.select('*'))

  if (error) throw error
  const row = (data as CloudSaveRow[] | null)?.[0]
  if (!row) throw new RemoteChangedError()
  validatedRemote(row)
  rememberLockMetadata(row)
  return row
}

// A read is only a candidate for ownership. Compare the observed revision
// again on the server, including on intentional takeover and clock refresh.
async function writeSessionLock(
  userId: string,
  existing: CloudSaveRow,
  force = false,
): Promise<CloudSaveRow> {
  if (!supabase) throw new Error('Supabase is not configured.')
  const now = await serverNow()
  if (isSaveBlocked()) throw new Error('Save recovery required.')
  const clientId = getClientSessionId(userId)
  if (!force && isLockedByAnotherClient(existing, now, clientId)) throw new Error(ACTIVE_SESSION_ERROR)
  if (!force && watchedUserId !== userId) throw new Error('Session no longer active.')

  let query = supabase
    .from('cloud_saves')
    .update({ metadata: sessionLockMetadataFrom(existing.metadata ?? {}, now, clientId) })
    .eq('user_id', userId)
    .eq('slot_key', CLOUD_SAVE_SLOT_KEY)
    .eq('updated_at', existing.updated_at)
  const observedOwner = readSessionLock(existing.metadata).activeClientSessionId
  query = force && observedOwner
    ? query.eq('metadata->>activeClientSessionId', observedOwner)
    : query.or(lockOwnershipFilter(now, clientId))

  const { data, error } = await untilPageHide(query.select('*'))
  tabLifetime.throwIfAborted()
  if (error) throw error
  const row = (data as CloudSaveRow[] | null)?.[0]
  if (!row) {
    const latest = await fetchRemoteSave(userId)
    if (isLockedByAnotherClient(latest, await serverNow(), clientId)) throw new Error(ACTIVE_SESSION_ERROR)
    throw new RemoteChangedError('Cloud save changed while claiming the session.')
  }
  validatedRemote(row)
  rememberLockMetadata(row)
  return row
}

async function releaseSessionLock(userId: string): Promise<void> {
  if (!supabase || isSaveBlocked()) return
  const existing = await fetchRemoteSave(userId)
  if (!existing || isSaveBlocked()) return

  const lock = readSessionLock(existing.metadata)
  if (lock.activeClientSessionId !== getClientSessionId()) return

  const { error } = await supabase
    .from('cloud_saves')
    .update({ metadata: metadataWithoutLock(existing.metadata) })
    .eq('updated_at', existing.updated_at)
    .eq('user_id', userId)
    .eq('slot_key', CLOUD_SAVE_SLOT_KEY)
    .eq('metadata->>activeClientSessionId', getClientSessionId())

  if (error) throw error
  lastKnownLockMetadata = null
}

export async function leaveSandbox() {
  if (!saveContext.userId || CLOUD_SAVE_SLOT_KEY === 'default') return
  cloudWrites.cancel()
  clearSessionHeartbeat()
  clearSessionWatch()
  useCloudSaveStore.setState({ remoteChecked: false })
  try {
    await releaseSessionLock(saveContext.userId)
  } catch {
    // A revoked or disconnected tester must still be able to leave.
  }
  selectSlot('default')
}

// pagehide allows no awaited work, so this is a fire-and-forget keepalive PATCH
// built from cached state. The conditional filter makes it a no-op server-side
// if another client already took the lock; the 2 min lease stays the fallback.
function releaseSessionLockOnPageHide() {
  if (isSaveBlocked() || !supabaseRestConfig || !lastKnownLockMetadata) return
  const { user, session } = useCloudSaveStore.getState()
  const accessToken = session?.access_token
  if (!user || !accessToken) return
  const lock = readSessionLock(lastKnownLockMetadata)
  if (lock.activeClientSessionId !== getClientSessionId() || !lock.activeClientHeartbeatAt) return

  const params = new URLSearchParams({
    user_id: `eq.${user.id}`,
    slot_key: `eq.${CLOUD_SAVE_SLOT_KEY}`,
    'metadata->>activeClientSessionId': `eq.${getClientSessionId()}`,
    'metadata->>activeClientHeartbeatAt': `eq.${lock.activeClientHeartbeatAt}`,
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

async function assertExclusiveSession(userId: string): Promise<CloudSaveRow | null> {
  const remote = await fetchRemoteSave(userId)
  return remote && writeSessionLock(userId, remote)
}

async function finishLogin(userId: string) {
  if (!supabase) return
  const { error } = await supabase.auth.signOut({ scope: 'others' })
  if (error) throw error
  // Never upload the login screen's (guest or previous account) stores.
  // A fresh login always starts on the main save, even after a sandbox logout.
  localOperation(() => clearSlotSelection(userId))
  if (tabLifetime.aborted || isSaveBlocked()) return
  if (CLOUD_SAVE_SLOT_KEY === 'default') {
    const existing = await fetchRemoteSave(userId)
    if (existing) await writeSessionLock(userId, existing, true)
  }
  if (!tabLifetime.aborted && !isSaveBlocked()) window.location.reload()
}

async function completeLogin(userId: string) {
  pendingLoginUserId = userId
  try {
    await finishLogin(userId)
  } catch (error) {
    if (isSaveBlocked()) return
    if (error instanceof Error && error.message === ACTIVE_SESSION_ERROR) {
      setExclusiveConflictState()
      return
    }
    // Keep Supabase authenticated, but never expose the guest/old slot to play.
    useCloudSaveStore.setState({
      status: 'error',
      authRetry: 'finish-login',
      user: null,
      session: null,
      remoteChecked: false,
      error: errorMessage(error),
    })
  }
}

function errorMessage(error: unknown): string {
  return error && typeof error === 'object' && 'message' in error
    ? String(error.message)
    : String(error)
}

async function checkWatchedSession(): Promise<void> {
  const userId = watchedUserId
  if (!userId || isSaveBlocked()) return
  try {
    const remote = await fetchRemoteSave(userId)
    const now = await serverNow()
    if (watchedUserId === userId && isLockedByAnotherClient(remote, now)) setExclusiveConflictState()
  } catch {
    // An unavailable server or clock is not evidence of another owner.
  }
}

function handleWatchedRow(row: CloudSaveRow | null) {
  if (row?.user_id !== saveContext.userId || row.slot_key !== CLOUD_SAVE_SLOT_KEY) return
  const owner = readSessionLock(row.metadata).activeClientSessionId
  // A delayed event must not evict the current owner.
  if (owner && owner !== getClientSessionId()) void checkWatchedSession()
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
    if (tabLifetime.aborted || isSaveBlocked() || useCloudSaveStore.getState().status === 'syncing') return
    assertExclusiveSession(userId).catch((error: unknown) => {
      if (!(error instanceof Error) || error.message !== ACTIVE_SESSION_ERROR) return
      if (watchedUserId !== userId) return
      setExclusiveConflictState()
    })
  }, CLOUD_SESSION_HEARTBEAT_MS)
}

function startExclusiveSessionMonitoring(userId: string) {
  if (tabLifetime.aborted || isSaveBlocked() || watchedUserId === userId) return
  startSessionHeartbeat(userId)
  startSessionWatch(userId)
}

function clearAcceptedRemote() {
  saveStorage.removeItem(CLOUD_ACCEPTED_REMOTE_UPDATED_AT_KEY)
}

function isAcceptedRemote(row: CloudSaveRow): boolean {
  return saveStorage.getItem(CLOUD_ACCEPTED_REMOTE_UPDATED_AT_KEY) === remoteSaveToken(row)
}

function remoteSaveToken(row: CloudSaveRow): string {
  const id = `${row.local_save_id}:${row.local_updated_at}`
  const revision = progressRevision(row.save_data)
  return revision ? id + ':' + revision : id
}

function reloadRestoredSlot() {
  // Restoration reloads the same account and slot. Do not race the new
  // document's heartbeat with a pagehide PATCH releasing its own lease.
  window.removeEventListener('pagehide', releaseSessionLockOnPageHide)
  window.location.reload()
}

function applyRemoteSaveAndReload(row: CloudSaveRow, restoreOffline: boolean, importBackup?: LocalSaveSnapshot) {
  cloudWrites.cancel()
  clearSyncRetry()
  const restored = localOperation(() => {
    assertValidRemote(row)
    const remoteLastActiveAt = row.save_data.lastActiveAt
      ?? Date.parse(row.local_updated_at || row.updated_at)
    applyLocalSaveSnapshot({
      ...row.save_data,
      capturedAt: row.save_data.capturedAt || row.local_updated_at || row.updated_at,
      lastActiveAt: Number.isFinite(remoteLastActiveAt) ? remoteLastActiveAt : undefined,
    }, { acceptedToken: remoteSaveToken(row), restoreOffline, importBackup })
    return true
  })
  if (!restored) return
  useCloudSaveStore.setState({
    status: 'syncing',
    pendingRemote: null,
    remoteUpdatedAt: row.updated_at,
    localSnapshotAt: row.local_updated_at,
    remoteChecked: false,
    message: 'Restoring cloud save.',
    error: null,
  })
  reloadRestoredSlot()
}

export const useCloudSaveStore = create<CloudSaveStore>((set, get) => ({
  reviewingImport: false,
  configured: isSupabaseConfigured,
  authRetry: null,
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
    const client = supabase
    if (!client || isSaveBlocked()) return
    const localPlay = localOperation(() => localStorage.getItem(LOCAL_PLAY_KEY))
    if (localPlay === undefined) return
    if (localPlay === '1') {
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
    if (exclusiveConflict || pendingLoginUserId || manualAuthInProgress || get().authMode === 'password-reset') return

    // Defer the first call until the shared promise is assigned, even if
    // getSession throws synchronously or a store subscriber re-enters init.
    initPromise = Promise.resolve().then(async () => {
      set({ status: 'loading', error: null, authRetry: null })
      const { data, error } = await client.auth.getSession()
      if (error) throw error
      const session = data.session
      if ((session?.user.id ?? null) !== saveContext.userId) {
        window.location.reload()
        return
      }
      set({
        status: authStatusFromSession(session),
        session,
        user: session?.user ?? null,
        remoteChecked: false,
      })
      if (session?.user) startExclusiveSessionMonitoring(session.user.id)

      if (!authListenerRegistered) {
        client.auth.onAuthStateChange((event, nextSession) => {
          if (tabLifetime.aborted || manualAuthInProgress || exclusiveConflict || pendingLoginUserId) return
          if ((nextSession?.user.id ?? null) !== saveContext.userId) {
            clearSessionHeartbeat()
            clearSessionWatch()
            clearSyncRetry()
            set({ user: null, session: null, remoteChecked: false, pendingRemote: null })
            window.location.reload()
            return
          }
          const previousUserId = get().user?.id ?? null
          const nextUserId = nextSession?.user?.id ?? null
          const userChanged = previousUserId !== nextUserId
          const shouldClearPending = event === 'SIGNED_OUT' || userChanged
          const keepBusyStatus = !!nextSession?.user && get().status === 'syncing'
          set({
            session: nextSession,
            user: nextSession?.user ?? null,
            status: keepBusyStatus ? get().status : authStatusFromSession(nextSession),
            authMode: event === 'PASSWORD_RECOVERY' ? 'password-reset' : get().authMode,
            pendingRemote: shouldClearPending ? null : get().pendingRemote,
            remoteChecked: nextSession?.user && !userChanged ? get().remoteChecked : false,
          })
          if (nextSession?.user) startExclusiveSessionMonitoring(nextSession.user.id)
          else {
            clearSessionHeartbeat()
            clearSessionWatch()
          }
          if (nextSession?.user && userChanged) {
            window.setTimeout(() => {
              get().pullRemoteSave().catch((err: unknown) => {
                set({ status: 'error', error: err instanceof Error ? err.message : String(err) })
              })
            }, 0)
          }
        })
        authListenerRegistered = true
      }

      if (session?.user) await get().pullRemoteSave()
    }).catch((error: unknown) => {
      initPromise = null
      set({ status: 'error', error: errorMessage(error), authRetry: 'init' })
    })
    return initPromise
  },

  retryAuth: async () => {
    if (!supabase || manualAuthInProgress || isSaveBlocked()) return
    if (get().authRetry === 'init') return get().init()
    const userId = pendingLoginUserId
    if (get().authRetry !== 'finish-login' || !userId) return
    manualAuthInProgress = true
    try {
      set({ status: 'loading', error: null, authRetry: null })
      const { data, error } = await supabase.auth.getSession()
      if (error) throw error
      if (data.session?.user.id !== userId) {
        pendingLoginUserId = null
        window.location.reload()
        return
      }
      await completeLogin(userId)
    } catch (error) {
      set({ status: 'error', error: errorMessage(error), authRetry: 'finish-login' })
    } finally {
      manualAuthInProgress = false
    }
  },

  setAuthMode: (authMode) => {
    if (get().status === 'loading' || get().authMode === 'password-reset') return
    recoveryAuth = null
    set({ authMode, message: null, error: null, recoveryEmail: null })
  },

  signInWithPassword: async (email, password) => {
    if (!supabase) return
    manualAuthInProgress = true
    try {
      pendingLoginUserId = null
      set({ status: 'loading', error: null, message: null, authRetry: null })
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      })
      if (error) {
        set({ status: 'error', error: error.message })
        return
      }
      if (data.session?.user) {
        await completeLogin(data.session.user.id)
        return
      }
      set({
        status: authStatusFromSession(data.session),
        session: data.session,
        user: data.session?.user ?? null,
        authMode: 'sign-in',
        message: 'Login successful.',
      })
    } finally {
      manualAuthInProgress = false
    }
  },

  signUpWithPassword: async (email, password) => {
    if (!supabase) return
    manualAuthInProgress = true
    try {
      pendingLoginUserId = null
      set({ status: 'loading', error: null, message: null, authRetry: null })
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
      })
      if (error) {
        set({ status: 'error', error: error.message })
        return
      }
      if (data.session?.user) {
        await completeLogin(data.session.user.id)
        return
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
    } finally {
      manualAuthInProgress = false
    }
  },

  requestPasswordRecovery: async (email) => {
    if (!supabase || get().user || get().status === 'loading') return
    pendingLoginUserId = null
    set({ status: 'loading', error: null, message: null, authRetry: null })
    try {
      recoveryAuth ??= createRecoveryAuth()
      const { error } = await recoveryAuth.signInWithOtp({
        email,
        options: { shouldCreateUser: false },
      })
      if (error) throw error
      set({
        status: 'signed-out',
        authMode: 'password-recovery-verify',
        recoveryEmail: email,
        message: 'Recovery code sent. Check your email.',
      })
    } catch (error) {
      set({ status: 'error', error: errorMessage(error) })
    }
  },

  verifyRecoveryOtp: async (email, token) => {
    if (!recoveryAuth || get().authMode !== 'password-recovery-verify' ||
        get().status === 'loading' || email !== get().recoveryEmail) return
    try {
      set({ status: 'loading', error: null, message: null })
      const { data, error } = await recoveryAuth.verifyOtp({
        email,
        token,
        type: 'email',
      })
      if (error) throw error
      if (!data.session?.user) throw new Error('Recovery session unavailable.')
      set({
        status: 'signed-out',
        session: null,
        user: null,
        authMode: 'password-reset',
        recoveryEmail: null,
        message: 'Code confirmed. Choose a new password.',
      })
    } catch (error) {
      set({ status: 'error', error: errorMessage(error) })
    }
  },

  updatePassword: async (password) => {
    if (!supabase || get().status === 'loading') return
    const auth = get().authMode === 'password-reset' && !get().user ? recoveryAuth : supabase.auth
    if (!auth) return
    set({ status: 'loading', error: null, message: null })
    try {
      const { error } = await auth.updateUser({ password })
      if (error) throw error
    } catch (err) {
      set({ status: 'error', error: err instanceof Error ? err.message : String(err) })
      return
    }
    const userId = get().user?.id
    if (userId && userId === saveContext.userId) {
      try {
        await releaseSessionLock(userId)
      } catch {
        // Best effort; the lease expiry covers failures.
      }
    }
    try {
      const { error } = await auth.signOut({ scope: 'local' })
      if (error) throw error
      recoveryAuth = null
    } catch (err) {
      // Keep the reset gate closed until the temporary session is gone.
      const reason = err instanceof Error ? err.message : String(err)
      set({ status: 'error', error: `Password updated, but sign-out failed: ${reason}` })
      return
    }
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

  // Manual and forced requests both advance the deadline, never the guards.
  pushLocalSave: async (): Promise<boolean> => canQueueSave() && cloudWrites.pushNow(),

  pullRemoteSave: async () => {
    if (!localOperation(() => localStorage.getItem(LOCAL_PLAY_KEY) !== '1'
      && !saveStorage.getItem(OFFLINE_SYNC_PENDING_KEY))) return
    if (get().pendingRemote || get().reviewingImport || get().status === 'syncing') return
    const user = get().user
    if (!user || user.id !== saveContext.userId) return

    set({ status: 'syncing', error: null, message: null })
    try {
      const remote = await assertExclusiveSession(user.id)
      if (tabLifetime.aborted || isSaveBlocked() || get().user?.id !== user.id) return
      if (localOperation(() => saveStorage.getItem(OFFLINE_SYNC_PENDING_KEY))) {
        if (syncRetryAttempt > 0) scheduleSyncRetry()
        set({ status: 'signed-in' })
        return
      }
      if (reconcilingWrite && !remote) {
        throw new Error('Concurrent save not yet available. Retrying.')
      }
      clearSyncRetry()
      // A lost response must never cause an automatic replay of the replacement.
      const pending = localOperation(pendingImport)
      if (pending === undefined) return
      if (pending) {
        if (!remote) {
          reconcilingWrite = true
          throw new Error('Cannot verify pending import without the account save.')
        }
        if (remote.local_save_id === pending.id) {
          applyRemoteSaveAndReload(remote, false, pending.backup)
          return
        }
        if (remoteSaveToken(remote) !== pending.previousToken) reconcilingWrite = true
        localOperation(() => saveStorage.removeItem(IMPORT_PENDING_KEY))
        if (isSaveBlocked()) return
      }
      const current = localOperation(() => ({
        hadLocalUpdatedAt: getLocalSaveUpdatedAt() !== null,
        local: captureLocalSaveSnapshot({ markChanged: false }),
      }))
      if (!current) return
      const { hadLocalUpdatedAt, local } = current
      checkedRemoteToken = remote && remoteSaveToken(remote)
      if (!remote) {
        // Unblock the game first; the initial upload can finish in background.
        set({
          status: 'signed-in',
          localSnapshotAt: local.capturedAt,
          remoteChecked: true,
          pendingRemote: null,
        })
        void get().pushLocalSave(true)
        return
      }

      const remoteIsNewer = compareIso(remote.local_updated_at, local.capturedAt) > 0
      const differentProgress = progressRevision(local) !== progressRevision(remote.save_data)
      const meaningfulDifference = differentProgress || hasMeaningfulDifference(local, remote.save_data)
      // A restore replaces both markers in its own transaction. Never clear
      // the previous marker first, even if it belongs to an older revision.
      if (!reconcilingWrite && (
        (!hadLocalUpdatedAt && (!meaningfulDifference || isFreshLocalSave(local)))
        || (remoteIsNewer && !meaningfulDifference)
      )) {
        applyRemoteSaveAndReload(remote, false)
        return
      }

      const markers = localOperation(() => {
        const pending = saveStorage.getItem(CLOUD_RESTORE_OFFLINE_PENDING_KEY)
        const acceptedRemote = isAcceptedRemote(remote)
        if (pending && pending !== checkedRemoteToken) saveStorage.removeItem(CLOUD_RESTORE_OFFLINE_PENDING_KEY)
        return { acceptedRemote, restoreOfflinePending: pending === checkedRemoteToken && acceptedRemote }
      })
      if (!markers) return
      const { acceptedRemote, restoreOfflinePending } = markers

      // A competing insert may differ only in fields our summary omits.
      // Neither timestamps nor the normal grace period authorize replacing it.
      if (reconcilingWrite) {
        reconcilingWrite = false
        set({
          status: 'signed-in',
          pendingRemote: remote,
          remoteUpdatedAt: remote.updated_at,
          localSnapshotAt: local.capturedAt,
          remoteChecked: true,
          message: 'Cloud progress changed during upload. Choose which one to keep.',
        })
        return
      }
      const localIsNewer = compareIso(local.capturedAt, remote.local_updated_at) > 0
      const timestampGapMs = Math.abs(compareIso(local.capturedAt, remote.local_updated_at))
      const withinConflictGrace = timestampGapMs <= CLOUD_SAVE_CONFLICT_GRACE_MS

      if (!hadLocalUpdatedAt || (differentProgress && !acceptedRemote)) {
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

      // Only the offline flow may release a matching restoration marker.
      if (localIsNewer && !restoreOfflinePending && (acceptedRemote || (withinConflictGrace && !meaningfulDifference))) {
        set({
          status: 'signed-in',
          remoteUpdatedAt: remote.updated_at,
          localSnapshotAt: local.capturedAt,
          remoteChecked: true,
          pendingRemote: null,
        })
        void get().pushLocalSave(true)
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
        if (!meaningfulDifference) {
          set({
            status: 'signed-in',
            remoteUpdatedAt: remote.updated_at,
            localSnapshotAt: local.capturedAt,
            remoteChecked: true,
            pendingRemote: null,
          })
          void get().pushLocalSave(true)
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
      if (tabLifetime.aborted || isSaveBlocked() || get().user?.id !== user.id) return
      if (err instanceof Error && err.message === ACTIVE_SESSION_ERROR) {
        setExclusiveConflictState()
        return
      }
      scheduleSyncRetry()
      set({ status: 'error', error: err instanceof Error ? err.message : String(err) })
    } finally {
      if (!isSaveBlocked()) cloudWrites.resume()
    }
  },

  chooseLocal: async () => {
    const overwritten = get().pendingRemote
    if (!overwritten || !canResolveConflict(overwritten)) return
    const backedUp = localOperation(() => {
      assertValidRemote(overwritten)
      const backup = JSON.stringify(overwritten)
      saveStorage.setItem(CLOUD_OVERWRITTEN_BACKUP_KEY, backup)
      if (saveStorage.getItem(CLOUD_OVERWRITTEN_BACKUP_KEY) !== backup) {
        throw new Error('Could not verify the cloud save backup.')
      }
      clearAcceptedRemote()
      return true
    })
    if (!backedUp) return
    set({ pendingRemote: null })
    await get().pushLocalSave(true)
  },

  chooseRemote: async () => {
    const remote = get().pendingRemote
    if (!remote || !canResolveConflict(remote)) return
    applyRemoteSaveAndReload(remote, true)
  },

  clearMessage: () => set({ message: null, error: null }),
}))

// saveContext (account + slot) is immutable for this document. Switching
// contexts reloads it; no snapshot or lock is carried by a queued request.
let checkedRemoteToken: string | null = null
let reconcilingWrite = false
let syncPaused = false

function writableContext() {
  const cloud = useCloudSaveStore.getState()
  return !!cloud.user && cloud.user.id === saveContext.userId && cloud.remoteChecked
    && localOperation(() => localStorage.getItem(LOCAL_PLAY_KEY) !== '1'
      && !saveStorage.getItem(OFFLINE_SYNC_PENDING_KEY)
      && !saveStorage.getItem(CLOUD_RESTORE_OFFLINE_PENDING_KEY)) === true
}

function canResolveConflict(remote: CloudSaveRow) {
  return writableContext() && remote.user_id === saveContext.userId
    && remote.slot_key === CLOUD_SAVE_SLOT_KEY && useCloudSaveStore.getState().status !== 'syncing'
}

function canQueueSave() {
  const cloud = useCloudSaveStore.getState()
  return !cloud.reviewingImport && !cloud.pendingRemote && writableContext()
}

let review: {
  source: ImportSource
  entries: LocalSaveSnapshot['entries']
  current: LocalSaveSnapshot
  token: string
} | null = null

function canImport() {
  const cloud = useCloudSaveStore.getState()
  return CLOUD_SAVE_SLOT_KEY === 'default' && cloud.status === 'signed-in' &&
    !cloud.pendingRemote && !syncRetryTimer && !reconcilingWrite && writableContext()
}

export function previewImport(source: ImportSource) {
  if (review || syncPaused || !checkedRemoteToken || !canImport()) return 'busy' as const
  try {
    const entries = readSource(source)
    const current = captureLocalSaveSnapshot({ markChanged: false })
    review = { source, entries, current, token: checkedRemoteToken }
    useCloudSaveStore.setState({ reviewingImport: true })
    return { current: saveSummary(current), incoming: saveSummary({ ...current, entries }) }
  } catch {
    return 'invalid' as const
  }
}

export function cancelImport() {
  if (!review || useCloudSaveStore.getState().status === 'syncing') return
  review = null
  useCloudSaveStore.setState({ reviewingImport: false })
}

export async function confirmImport(ownsGuest: boolean): Promise<'failed' | 'changed' | 'busy' | 'done'> {
  const draft = review
  const userId = saveContext.userId
  if (!draft || !userId || (draft.source === 'guest' && !ownsGuest) || !canImport()) return 'busy'
  const { setState: set, getState: get } = useCloudSaveStore
  set({ status: 'syncing' })
  let staged = false
  try {
    const remote = await assertExclusiveSession(userId)
    const now = await serverNow()
    if (tabLifetime.aborted || get().user?.id !== userId || !writableContext()) return 'busy'
    if (!remote || remote.user_id !== userId || remote.slot_key !== 'default' || remoteSaveToken(remote) !== draft.token) {
      reconcilingWrite = true
      return 'changed'
    }
    let entries
    try { entries = readSource(draft.source) } catch { return 'changed' }
    const current = captureLocalSaveSnapshot({ markChanged: false })
    const same = (a: LocalSaveSnapshot['entries'], b: LocalSaveSnapshot['entries']) =>
      Object.values(SAVE_KEYS).every(key => a[key] === b[key])
    if (!same(entries, draft.entries) || !same(current.entries, draft.current.entries)) return 'changed'

    const snapshot = { ...current, entries, localSaveId: crypto.randomUUID(),
      capturedAt: new Date().toISOString(), lastActiveAt: Date.now() }
    assertValidSnapshot(snapshot)
    stageImport(snapshot.localSaveId, draft.token, current)
    staged = true
    const saved = await upsertSnapshot(userId, snapshot, remote, now)
    if (tabLifetime.aborted || get().user?.id !== userId || isSaveBlocked()) return 'busy'
    if (saved.local_save_id !== snapshot.localSaveId) throw new RemoteChangedError()
    applyRemoteSaveAndReload(saved, false, current)
    return 'done'
  } catch (error) {
    if (error instanceof Error && error.message === ACTIVE_SESSION_ERROR) setExclusiveConflictState()
    if (!staged && !reconcilingWrite) return 'failed'
    return 'changed'
  } finally {
    if (!tabLifetime.aborted && !isSaveBlocked() && get().user?.id === userId) {
      if (staged || reconcilingWrite) {
        review = null
        if (get().reviewingImport && get().remoteChecked) {
          set({ reviewingImport: false, status: 'signed-in', remoteChecked: false })
          void get().pullRemoteSave()
        }
      } else {
        set({ status: 'signed-in' })
      }
    }
  }
}

async function writeLocalSave(): Promise<boolean> {
  const { getState: get, setState: set } = useCloudSaveStore
  const user = get().user
  if (!user || !canQueueSave()) return false
  set({ status: 'syncing', error: null, message: null })
  try {
    const lockedRow = await assertExclusiveSession(user.id)
    const now = await serverNow()
    if (isSaveBlocked() || get().user?.id !== user.id) return false
    if (syncPaused || !canQueueSave()) {
      if (!isSaveBlocked()) set({ status: 'signed-in' })
      return false
    }
    // A queued push can outlive the lock taken by pull or the conflict dialog.
    // Reconcile a changed row (including a concurrent insert) before writing.
    if ((lockedRow && remoteSaveToken(lockedRow)) !== checkedRemoteToken) {
      throw new RemoteChangedError()
    }
    const snapshot = localOperation(() => {
      markLocalSaveChanged()
      const current = captureLocalSaveSnapshot()
      assertValidSnapshot(current)
      return current
    })
    if (!snapshot) return false
    const row = await upsertSnapshot(user.id, snapshot, lockedRow, now)
    if (tabLifetime.aborted || isSaveBlocked() || get().user?.id !== user.id) return false
    const acknowledged = remoteSaveToken(row)
    checkedRemoteToken = acknowledged
    // A later local tick is safe to resume only against the exact acknowledged
    // remote revision. A different cursor must still prompt on the next pull.
    localOperation(() => saveStorage.setItem(CLOUD_ACCEPTED_REMOTE_UPDATED_AT_KEY, acknowledged))
    if (isSaveBlocked()) return false
    clearSyncRetry()
    set({
      status: 'signed-in',
      remoteUpdatedAt: row.updated_at,
      localSnapshotAt: snapshot.capturedAt,
      message: 'Cloud save updated.',
    })
    return true
  } catch (err) {
    if (tabLifetime.aborted || isSaveBlocked() || get().user?.id !== user.id) return false
    if (err instanceof Error && err.message === ACTIVE_SESSION_ERROR) {
      setExclusiveConflictState()
      return false
    }
    if (isUniqueViolation(err) || err instanceof RemoteChangedError) {
      // Re-enter the normal pull while the scheduler still owns the batch.
      // If the read fails, keep the fence across retries and offline previews.
      reconcilingWrite = true
      set({ status: 'signed-in', remoteChecked: false })
      if (localOperation(() => saveStorage.getItem(OFFLINE_SYNC_PENDING_KEY))) scheduleSyncRetry()
      else await get().pullRemoteSave()
      return false
    }
    scheduleSyncRetry()
    set({ status: 'error', error: err instanceof Error ? err.message : String(err) })
    return false
  }
}

const cloudWrites = createCloudSaveScheduler({
  now: () => Date.now(),
  setTimer: (callback, delay) => window.setTimeout(callback, delay),
  clearTimer: id => window.clearTimeout(id),
  markLocalChanged: () => localOperation(markLocalSaveChanged),
  canPush: () => syncRetryTimer === null && useCloudSaveStore.getState().status === 'signed-in' && canQueueSave(),
  push: writeLocalSave,
})

tabLifetime.addEventListener('abort', () => {
  // The independent pagehide keepalive still needs the user and cached lease.
  clearSessionHeartbeat()
  clearSyncRetry()
  clearSessionWatch()
  cloudWrites.cancel()
}, { once: true })

useCloudSaveStore.subscribe((cloud, previous) => {
  if (cloud.user?.id !== previous.user?.id) cloudWrites.cancel()
})

export function requestCloudSave(priority: CloudSavePriority = 'regular') {
  if (canQueueSave()) cloudWrites.request(priority)
}

export function setCloudSavePaused(paused: boolean) {
  syncPaused = paused
  cloudWrites.setPaused(paused)
}

bindCriticalSave(() => requestCloudSave('critical'))
