import { isSandbox, storageFor, type SandboxSlot, type SaveSlot } from '../../core/saveContext'
import { readRole, sandboxGeneration, saveContext, selectSlot } from '../../infrastructure/saveSession'
import { supabase } from '../../lib/supabase'
import { requestCriticalCloudSave } from '../../lib/cloudAutosave'
import { tabLifetime } from '../../infrastructure/saveTabLock'
import { serverNow } from '../../infrastructure/serverClock'
import { isLockedByAnotherClient } from '../../lib/cloudSessionLease'
import { leaveSandbox, useCloudSaveStore } from '../../store/cloudSaveStore'
import { useHeroStore } from '../../store/heroStore'
import { useSpellStore } from '../../store/spellStore'
import {
  isSaveBlocked, CLOUD_RESTORE_OFFLINE_PENDING_KEY, OFFLINE_SYNC_PENDING_KEY, saveStorage,
} from '../../store/save'

export const tools = {
  gold: { pt: '+1.000 ouro', en: '+1,000 gold', run: () => useHeroStore.getState().earnGold(1000) },
  sand: { pt: '+1.000 areia de palavra', en: '+1,000 Word Sand', run: () => useSpellStore.getState().addWordSand(1000) },
  bits: { pt: '+10 créditos de palavra', en: '+10 Word Bit credits', run: () => useSpellStore.getState().grantWordBitCredits(10) },
}

export type SandboxAction =
  | { kind: 'switch'; slot: SaveSlot }
  | { kind: 'clone'; slot: SandboxSlot }
  | { kind: 'discard' | 'recreate'; slot: SandboxSlot; revision: string; confirmation: string }
  | { kind: 'tool'; id: keyof typeof tools }

function ready(allowSyncing = false) {
  const cloud = useCloudSaveStore.getState()
  return !tabLifetime.aborted && !isSaveBlocked() && !cloud.reviewingImport
    && cloud.user?.id === saveContext.userId
    && (cloud.status === 'signed-in' || (allowSyncing && cloud.status === 'syncing'))
    && cloud.remoteChecked && !cloud.pendingRemote && !saveStorage.getItem(OFFLINE_SYNC_PENDING_KEY)
    && !saveStorage.getItem(CLOUD_RESTORE_OFFLINE_PENDING_KEY)
}

export async function prepareReplacement(slot: SandboxSlot): Promise<
  { revision: string } | 'empty' | 'denied' | 'busy'
> {
  const { userId } = saveContext
  if (!supabase || !userId || saveContext.slot !== 'default' || !isSandbox(slot)
    || saveContext.role === 'player' || await readRole(userId) === 'player') return 'denied'
  if (!ready()) return 'busy'
  const { data, error } = await supabase.from('cloud_saves').select('updated_at,metadata')
    .eq('user_id', userId).eq('slot_key', slot).maybeSingle()
  if (error) return 'denied'
  if (!data) return 'empty'
  if (isLockedByAnotherClient(data, await serverNow(), '')) return 'busy'
  return { revision: data.updated_at }
}

type Result = 'denied' | 'busy' | 'occupied' | 'changed' | 'done' | 'discarded' | 'recreated' | 'failed' | undefined

export async function execute(action: SandboxAction): Promise<Result> {
  const { userId, slot, role } = saveContext
  const client = supabase
  if (!client || !userId || role === 'player') return 'denied'
  if (action.kind === 'switch' && action.slot === 'default') {
    // Always allow leaving a revoked sandbox, even if sync has failed.
    if (ready(true)) await useCloudSaveStore.getState().pushLocalSave()
    await leaveSandbox()
    return
  }
  if (!ready()) return 'busy'
  if (await readRole(userId) === 'player' || !ready()) return 'denied'
  if (action.kind === 'tool') {
    if (!isSandbox(slot) || !Object.prototype.hasOwnProperty.call(tools, action.id)) return 'denied'
    const { data, error } = await client.rpc('authorize_sandbox_tool', {
      p_slot: slot, p_tool: action.id, p_generation: sandboxGeneration,
    })
    if (error || data !== true || !ready(true)) return 'denied'
    tools[action.id].run()
    requestCriticalCloudSave()
    return 'done'
  }
  if (slot !== 'default' || !isSandbox(action.slot)) return 'denied'
  const target = action.slot
  const replacing = action.kind === 'discard' || action.kind === 'recreate'
  if (replacing && (!action.revision || action.confirmation !== target)) return 'denied'

  const manage = async (): Promise<Result> => {
    if (!ready()) return 'busy'
    if (action.kind !== 'discard' && !await useCloudSaveStore.getState().pushLocalSave()) return 'busy'
    if (!ready()) return 'busy'
    const { data, error } = await client.rpc('manage_sandbox', {
      p_slot: target, p_action: action.kind === 'switch' ? 'create' : action.kind,
      p_revision: replacing ? action.revision : null,
    })
    if (error || tabLifetime.aborted || useCloudSaveStore.getState().user?.id !== userId) return 'failed'
    if (data === 'busy' || data === 'denied') return data
    if (data === 'changed' || data === 'empty') return 'changed'
    if (data === 'occupied' && action.kind !== 'switch') return 'occupied'
    if (data !== 'ok' && data !== 'occupied') return 'failed'
    if (data === 'ok') {
      const stale = storageFor(localStorage, { ...saveContext, slot: target })
      for (const key of stale.keys()) stale.removeItem(key)
    }
    if (replacing) return action.kind === 'discard' ? 'discarded' : 'recreated'
    selectSlot(target)
  }

  if (!navigator.locks?.request) return manage()
  return navigator.locks.request(`ii:save:${userId}:${target}`, { ifAvailable: true },
    lock => lock ? manage() : Promise.resolve<Result>('busy'))
}
