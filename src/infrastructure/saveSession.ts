import { resolveContext, storageFor, type GameRole, type SaveSlot } from '../core/saveContext'
import { supabase } from '../lib/supabase'
import { acquireSaveTab, tabLifetime } from './saveTabLock'

export const LOCAL_PLAY_KEY = 'incremental-idle-local-play'
const selectionKey = (userId: string) => `ii:selection:${userId}`

export function clearSlotSelection(userId: string) {
  sessionStorage.removeItem(selectionKey(userId))
}

export async function readRole(userId: string): Promise<GameRole> {
  if (!supabase) return 'player'
  try {
    const { data, error } = await supabase.from('game_roles')
      .select('role').eq('user_id', userId).maybeSingle()
    if (!error && (data?.role === 'tester' || data?.role === 'admin')) return data.role
  } catch {
    // A deployment without the role table still supports ordinary saves.
  }
  return 'player'
}

export let sandboxGeneration: string | null = null

// Loaded before App (and therefore before any persisted Zustand store).
async function bootstrap() {
  if (!supabase || localStorage.getItem(LOCAL_PLAY_KEY) === '1') {
    const context = resolveContext(null, null, null)
    await acquireSaveTab(context)
    return context
  }
  const { data, error } = await supabase.auth.getSession()
  if (error) throw error
  const userId = data.session?.user.id
  if (!userId) return resolveContext(null, null, null)
  const role = await readRole(userId)
  let context = resolveContext(userId, role, sessionStorage.getItem(selectionKey(userId)))
  if (context.slot !== 'default') {
    const remote = await supabase.from('cloud_saves').select('sandbox_generation')
      .eq('user_id', userId).eq('slot_key', context.slot).maybeSingle()
    tabLifetime.throwIfAborted()
    if (remote.error) throw remote.error
    if (!remote.data) context = resolveContext(userId, role, 'default')
    else sandboxGeneration = remote.data.sandbox_generation ?? null
  }
  await acquireSaveTab(context)
  if (context.slot === 'default') clearSlotSelection(userId)
  return context
}

export const saveContext = await bootstrap()
// A signed-out login screen does not own the guest's local progress.
const inactive = !!supabase && !saveContext.userId && localStorage.getItem(LOCAL_PLAY_KEY) !== '1'
const storage = storageFor(localStorage, saveContext, sandboxGeneration)

// An async operation can outlive pagehide and resume before the bfcache reload.
export const saveStorage: typeof storage = {
  getItem: key => inactive || tabLifetime.aborted ? null : storage.getItem(key),
  setItem(key, value) {
    if (!inactive && !tabLifetime.aborted) storage.setItem(key, value)
  },
  removeItem(key) {
    if (!inactive && !tabLifetime.aborted) storage.removeItem(key)
  },
  keys: () => inactive || tabLifetime.aborted ? [] : storage.keys(),
}

export function selectSlot(slot: SaveSlot) {
  const { userId, role } = saveContext
  if (tabLifetime.aborted || !userId || resolveContext(userId, role, slot).slot !== slot) return
  sessionStorage.setItem(selectionKey(userId), slot)
  window.location.reload()
}
