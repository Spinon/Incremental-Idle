import { useCloudSaveStore } from '../store/cloudSaveStore'
import {
  CLOUD_RESTORE_OFFLINE_PENDING_KEY,
  LOCAL_PLAY_KEY,
  markLocalSaveChanged,
} from '../store/save'

export type CloudSavePriority = 'regular' | 'critical'

interface CloudSaveTarget {
  user: unknown | null
  pendingRemote: unknown | null
  remoteChecked: boolean
  status: string
  pushLocalSave(force?: boolean): Promise<void>
}

interface SchedulerEnvironment {
  now(): number
  setTimer(callback: () => void, delayMs: number): number
  clearTimer(timer: number): void
  markLocalChanged(): void
  cloudDisabled(): boolean
  getTarget(): CloudSaveTarget
}

interface SchedulerTiming {
  regularDelayMs: number
  regularMaxWaitMs: number
  criticalDelayMs: number
  retryMs: number
}

const DEFAULT_TIMING: SchedulerTiming = {
  regularDelayMs: 20_000,
  regularMaxWaitMs: 30_000,
  criticalDelayMs: 2_500,
  retryMs: 1_500,
}

type Readiness = 'ready' | 'retry' | 'blocked'

/**
 * Coalesces frequent store mutations into one cloud write while guaranteeing a
 * maximum wait. The factory is exported so the timing and concurrency rules can
 * be tested without mounting React or contacting Supabase.
 */
export function createCloudSaveScheduler(
  environment: SchedulerEnvironment,
  timing: SchedulerTiming = DEFAULT_TIMING,
) {
  let dirtySince: number | null = null
  let regularDueAt: number | null = null
  let criticalDueAt: number | null = null
  let forceRequested = false
  let timer: number | null = null
  let timerDueAt: number | null = null
  let inFlight: Promise<void> | null = null
  let paused = false

  function clearTimer() {
    if (timer !== null) environment.clearTimer(timer)
    timer = null
    timerDueAt = null
  }

  function readiness(): Readiness {
    if (paused) return 'blocked'
    if (environment.cloudDisabled()) return 'blocked'

    const cloud = environment.getTarget()
    if (!cloud.user || cloud.pendingRemote || !cloud.remoteChecked) return 'blocked'
    if (cloud.status === 'idle' || cloud.status === 'loading' || cloud.status === 'syncing') {
      return 'retry'
    }
    return 'ready'
  }

  function armAt(dueAt: number) {
    if (timer !== null && timerDueAt === dueAt) return
    clearTimer()
    timerDueAt = dueAt
    timer = environment.setTimer(() => {
      timer = null
      timerDueAt = null
      void flush()
    }, Math.max(0, dueAt - environment.now()))
  }

  function armRetry() {
    armAt(environment.now() + timing.retryMs)
  }

  function armNext() {
    if (dirtySince === null || inFlight) return

    const hardDeadline = dirtySince + timing.regularMaxWaitMs
    const candidates = [regularDueAt, criticalDueAt, hardDeadline]
      .filter((value): value is number => value !== null)
    armAt(Math.min(...candidates))
  }

  function request(priority: CloudSavePriority = 'regular') {
    if (environment.cloudDisabled()) return

    const now = environment.now()
    if (dirtySince === null) {
      dirtySince = now
      environment.markLocalChanged()
    }

    if (priority === 'critical') {
      forceRequested = true
      // The first critical request owns the deadline. Later requests may join
      // the same save, but cannot postpone it.
      criticalDueAt ??= now + timing.criticalDelayMs
    } else {
      // Regular saves retain their quiet-period debounce, bounded by maxWait.
      regularDueAt = now + timing.regularDelayMs
    }

    if (inFlight) return
    const state = readiness()
    if (state === 'ready') armNext()
    else if (state === 'retry') armRetry()
  }

  async function flush(): Promise<void> {
    clearTimer()
    if (dirtySince === null) return
    if (inFlight) return inFlight

    const state = readiness()
    if (state === 'retry') {
      armRetry()
      return
    }
    if (state === 'blocked') return

    const batchStartedAt = dirtySince
    const batchWasForced = forceRequested
    dirtySince = null
    regularDueAt = null
    criticalDueAt = null
    forceRequested = false

    let failed = false
    const target = environment.getTarget()
    try {
      inFlight = Promise.resolve(target.pushLocalSave(batchWasForced)).catch(() => {
        failed = true
      })
      await inFlight
    } finally {
      inFlight = null

      if (failed) {
        // Restore the failed batch without replacing newer changes that may
        // have arrived while the request was running.
        dirtySince ??= batchStartedAt
        forceRequested ||= batchWasForced
      }

      if (dirtySince !== null) {
        const nextState = readiness()
        if (failed || nextState === 'retry') armRetry()
        else if (nextState === 'ready') armNext()
      }
    }
  }

  function cancel() {
    clearTimer()
    dirtySince = null
    regularDueAt = null
    criticalDueAt = null
    forceRequested = false
  }

  function setPaused(nextPaused: boolean) {
    if (paused === nextPaused) return
    paused = nextPaused
    if (paused) {
      clearTimer()
      return
    }

    const state = readiness()
    if (state === 'ready') armNext()
    else if (state === 'retry' && dirtySince !== null) armRetry()
  }

  return {
    request,
    flush,
    cancel,
    setPaused,
    hasPending: () => dirtySince !== null || inFlight !== null,
  }
}

const cloudSaveScheduler = createCloudSaveScheduler({
  now: () => Date.now(),
  setTimer: (callback, delayMs) => window.setTimeout(callback, delayMs),
  clearTimer: (timer) => window.clearTimeout(timer),
  markLocalChanged: () => {
    markLocalSaveChanged()
  },
  cloudDisabled: () => (
    localStorage.getItem(LOCAL_PLAY_KEY) === '1'
    || Boolean(localStorage.getItem(CLOUD_RESTORE_OFFLINE_PENDING_KEY))
  ),
  getTarget: () => useCloudSaveStore.getState(),
})

export function requestCloudSave(priority: CloudSavePriority = 'regular') {
  cloudSaveScheduler.request(priority)
}

export function flushPendingCloudSave(): Promise<void> {
  return cloudSaveScheduler.flush()
}

export function setCloudSaveSchedulerPaused(paused: boolean) {
  cloudSaveScheduler.setPaused(paused)
}
