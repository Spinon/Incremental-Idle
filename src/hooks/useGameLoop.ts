import { useCallback, useEffect, useRef, useState } from 'react'
import { useHeroStore } from '../store/heroStore'
import { useNotifStore } from '../store/notifStore'
import {
  CLOUD_ACCEPTED_REMOTE_UPDATED_AT_KEY,
  CLOUD_RESTORE_OFFLINE_PENDING_KEY,
  batchPassiveSave,
  OFFLINE_LAST_ACTIVE_KEY,
  beginOfflinePreview,
  recordActivity,
  finishOfflinePreview,
  blockSave,
  isSaveBlocked,
  saveStorage,
} from '../store/save'
import { useCloudSaveStore } from '../store/cloudSaveStore'
import { requestCriticalCloudSave } from '../lib/cloudAutosave'
import { createSession, ensureCurrentTileEncounter } from '../lib/session'
import { captureSession, loadSession, type OfflineMessage } from '../lib/sessionSnapshot'
import { usePartyStore } from '../store/partyStore'
import { tabLifetime } from '../infrastructure/saveTabLock'
import { saveContext, sandboxGeneration } from '../infrastructure/saveSession'
import { offlineDuration, STEP_MS } from '../core/offlineTime'

const SYNC_PROMPT_MS = 30 * 1000
type OfflineSyncStatus = 'idle' | 'running' | 'ready' | 'error' | 'stale'

export interface OfflineSyncState {
  status: OfflineSyncStatus
  elapsedMs: number
  processedMs: number
}

function ownsSession(generation: string | null) {
  const cloud = useCloudSaveStore.getState()
  if (tabLifetime.aborted || isSaveBlocked() || generation !== sandboxGeneration) return false
  if ((cloud.user?.id ?? null) !== saveContext.userId || cloud.pendingRemote || cloud.reviewingImport) return false
  return !saveContext.userId || (cloud.status === 'signed-in' && cloud.remoteChecked)
}

function readLastActiveAt(): number | null {
  const raw = saveStorage.getItem(OFFLINE_LAST_ACTIVE_KEY)
  if (!raw) return null
  const value = Number(raw)
  return Number.isFinite(value) && value > 0 ? value : null
}

export function useGameLoop(paused = false) {
  const preview = useRef<{ worker?: Worker; ready: boolean; generation: string | null } | null>(null)
  const syncActive    = useRef(false)
  const notifPausedForOffline = useRef(false)
  // Ref (not effect-local) so StrictMode's dev remount doesn't re-run the
  // startup check and mistake the transaction the first mount just began for
  // an interrupted one from a previous page load.
  const startupOfflineChecked = useRef(false)
  const syncActions   = useRef({ accept: () => {}, discard: () => {} })
  const pausedRef     = useRef(paused)
  const [offlineSync, setOfflineSync] = useState<OfflineSyncState>({
    status: 'idle',
    elapsedMs: 0,
    processedMs: 0,
  })
  const [foreground, setForeground] = useState(() => !document.hidden)
  const [startupReady, setStartupReady] = useState(false)

  useEffect(() => {
    pausedRef.current = paused
  }, [paused])

  useEffect(() => {
    const session = createSession(false)
    let lastTickAt = performance.now()
    let lastActiveWriteAt = performance.now()
    let lagMs = 0

    function pauseNotifsForOffline() {
      if (notifPausedForOffline.current) return
      notifPausedForOffline.current = true
      useNotifStore.getState().setPaused(true)
    }

    function resumeNotifsAfterOffline() {
      if (!notifPausedForOffline.current) return
      notifPausedForOffline.current = false
      useNotifStore.getState().setPaused(false)
    }

    function checkOwner(generation: string | null) {
      if (ownsSession(generation)) return true
      preview.current?.worker?.terminate()
      preview.current = null
      setOfflineSync(state => ({ ...state, status: 'stale' }))
      return false
    }

    function startOfflineSync(elapsedMs: number) {
      if (syncActive.current || elapsedMs < STEP_MS) return

      const totalMs = offlineDuration(elapsedMs)
      if (totalMs <= 0) return

      try { beginOfflinePreview() } catch (error) {
        blockSave(error)
        return
      }
      syncActive.current = true
      pauseNotifsForOffline()
      lagMs = 0

      setOfflineSync({ status: 'running', elapsedMs: totalMs, processedMs: 0 })
      const job = { ready: false, generation: sandboxGeneration, worker: undefined as Worker | undefined }
      preview.current = job
      const stop = () => {
        job.worker?.terminate()
        job.worker = undefined
        tabLifetime.removeEventListener('abort', stop)
      }
      const fail = (error: unknown) => {
        stop()
        if (preview.current !== job || tabLifetime.aborted) return
        console.error('Offline simulation failed', error)
        setOfflineSync({ status: 'error', elapsedMs: totalMs, processedMs: 0 })
      }
      try {
        const worker = new Worker(new URL('../lib/session.worker.ts', import.meta.url), { type: 'module' })
        job.worker = worker
        tabLifetime.addEventListener('abort', stop, { once: true })
        worker.onerror = event => { event.preventDefault(); fail(event.message) }
        worker.onmessageerror = () => fail('Invalid worker response')
        worker.onmessage = ({ data }: MessageEvent<OfflineMessage>) => {
          if (preview.current !== job || job.worker !== worker) return
          if (!checkOwner(job.generation)) return stop()
          if (data.type === 'error') return fail(data.message)
          if (data.type === 'progress') {
            setOfflineSync({ status: 'running', elapsedMs: totalMs, processedMs: data.processedMs })
            return
          }
          stop()
          try {
            // Populate the transaction once. SAVE holds these writes in memory
            // and blocks cloud uploads until the player commits the preview.
            loadSession(data.session)
            job.ready = true
            setOfflineSync({ status: 'ready', elapsedMs: totalMs, processedMs: totalMs })
          } catch (error) { fail(error) }
        }
        worker.postMessage({ session: captureSession(), totalMs })
      } catch (error) { fail(error) }
    }

    function checkStartupOffline() {
      if (startupOfflineChecked.current || pausedRef.current) return
      startupOfflineChecked.current = true

      const savedAt = readLastActiveAt()
      const startupElapsedMs = savedAt ? Date.now() - savedAt : 0
      if (startupElapsedMs >= SYNC_PROMPT_MS) {
        startOfflineSync(startupElapsedMs)
      } else {
        recordActivity(true)
        setStartupReady(true)
      }
      if (!syncActive.current && !isSaveBlocked()) usePartyStore.getState().ensureStarterNpcs(useHeroStore.getState().level)

      lastTickAt = performance.now()
      lastActiveWriteAt = lastTickAt
    }

    syncActions.current = {
      accept: () => {
        const job = preview.current
        if (!job?.ready || !checkOwner(job.generation)) return
        preview.current = null
        const restoreRemoteUpdatedAt = saveStorage.getItem(CLOUD_RESTORE_OFFLINE_PENDING_KEY)
        const acceptedRemoteUpdatedAt = saveStorage.getItem(CLOUD_ACCEPTED_REMOTE_UPDATED_AT_KEY)
        resumeNotifsAfterOffline()
        if (!finishOfflinePreview(true)) return
        syncActive.current = false
        lagMs = 0
        lastTickAt = performance.now()
        ensureCurrentTileEncounter()
        if (restoreRemoteUpdatedAt && restoreRemoteUpdatedAt === acceptedRemoteUpdatedAt) {
          void useCloudSaveStore.getState().pushLocalSave(true)
        } else {
          requestCriticalCloudSave()
        }
        setStartupReady(true)
        setOfflineSync({ status: 'idle', elapsedMs: 0, processedMs: 0 })
      },
      discard: () => {
        const job = preview.current
        if (!job || !checkOwner(job.generation)) return
        preview.current = null
        job.worker?.terminate()
        resumeNotifsAfterOffline()
        if (finishOfflinePreview(false)) window.location.reload()
      },
    }

    function pump() {
      if (syncActive.current || isSaveBlocked()) return
      if (document.hidden) return

      const now = performance.now()
      if (pausedRef.current) {
        lastTickAt = now
        lagMs = 0
        return
      }
      checkStartupOffline()
      if (syncActive.current || !startupOfflineChecked.current) return
      const elapsedMs = now - lastTickAt
      lastTickAt = now

      if (elapsedMs >= SYNC_PROMPT_MS) {
        startOfflineSync(elapsedMs)
        return
      }

      lagMs += Math.max(0, elapsedMs)

      while (lagMs >= STEP_MS) {
        batchPassiveSave(() => session.advance())
        lagMs -= STEP_MS
      }

      if (now - lastActiveWriteAt >= 5000) {
        recordActivity()
        lastActiveWriteAt = now
      }
    }

    function pumpOnResume() {
      // Check for offline progress before allowing queued events back on screen.
      pump()
      setForeground(!document.hidden)
    }

    const id = setInterval(pump, STEP_MS)
    checkStartupOffline()

    window.addEventListener('focus', pumpOnResume)
    document.addEventListener('visibilitychange', pumpOnResume)

    return () => {
      clearInterval(id)
      window.removeEventListener('focus', pumpOnResume)
      document.removeEventListener('visibilitychange', pumpOnResume)
    }
  }, [])

  // StrictMode reattaches synchronously. Only a real unmount cancels the job.
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      queueMicrotask(() => {
        if (mounted.current) return
        preview.current?.worker?.terminate()
        preview.current = null
      })
    }
  }, [])

  const acceptOfflineProgress = useCallback(() => {
    syncActions.current.accept()
  }, [])

  const discardOfflineProgress = useCallback(() => {
    syncActions.current.discard()
  }, [])

  return { offlineSync, foreground, startupReady, acceptOfflineProgress, discardOfflineProgress }
}
