export type CloudSavePriority = 'regular' | 'critical'

interface SchedulerEnvironment {
  now(): number
  setTimer(callback: () => void, delayMs: number): number
  clearTimer(id: number): void
  markLocalChanged(): void
  canPush(): boolean
  push(): Promise<boolean>
}

interface Batch {
  dueAt: number
  changed: boolean
  waiters: Array<(saved: boolean) => void>
  cancelled?: boolean
}

function settle(batch: Batch, saved: boolean) {
  for (const resolve of batch.waiters) resolve(saved)
  batch.waiters = []
}

export function createCloudSaveScheduler(env: SchedulerEnvironment) {
  let pending: Batch | null = null
  let active: Batch | null = null
  let timer: number | null = null
  let paused = false
  let awaitingRetry = false

  function clearTimer() {
    if (timer !== null) env.clearTimer(timer)
    timer = null
  }

  function enqueue(dueAt: number): Batch {
    pending ??= { dueAt, changed: false, waiters: [] }
    pending.dueAt = Math.min(pending.dueAt, dueAt)
    return pending
  }

  async function send(batch: Batch) {
    // Detach before calling push: even synchronous mutations belong to the next batch.
    active = batch
    pending = null
    let saved = false
    try {
      saved = await env.push()
    } catch {
      // A rejection and an error handled inside push both leave the save pending.
    }
    active = null
    settle(batch, saved)

    if (!saved && !batch.cancelled) {
      const next = enqueue(batch.dueAt)
      next.changed ||= batch.changed
      awaitingRetry = true
    }
    schedule()
  }

  function schedule() {
    clearTimer()
    if (!pending) return
    // Our own push sets the store to "syncing". Check readiness for the
    // next batch only after that push finishes, unless explicitly paused.
    if (active && !paused) return
    if (paused || awaitingRetry || !env.canPush()) {
      settle(pending, false)
      return
    }

    const delay = pending.dueAt - env.now()
    if (delay <= 0) void send(pending)
    else timer = env.setTimer(schedule, delay)
  }

  function request(priority: CloudSavePriority = 'regular') {
    const dueAt = env.now() + (priority === 'critical' ? 2_500 : 20_000)
    if (pending?.changed && pending.dueAt <= dueAt) return

    const batch = enqueue(dueAt)
    if (!batch.changed) {
      batch.changed = true
      env.markLocalChanged()
    }
    schedule()
  }

  function pushNow(): Promise<boolean> {
    awaitingRetry = false
    const batch = enqueue(env.now())
    return new Promise<boolean>((resolve) => {
      batch.waiters.push(resolve)
      schedule()
    })
  }

  function resume() {
    awaitingRetry = false
    schedule()
  }

  function setPaused(value: boolean) {
    paused = value
    if (paused) schedule()
    else resume()
  }

  function cancel() {
    clearTimer()
    awaitingRetry = false
    if (pending) settle(pending, false)
    pending = null
    // Keep the serialization barrier until the actual push finishes.
    if (active) active.cancelled = true
  }

  return {
    request,
    pushNow,
    setPaused,
    resume,
    cancel,
    hasPending: () => pending !== null || active !== null,
  }
}
