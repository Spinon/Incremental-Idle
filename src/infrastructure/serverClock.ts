import { supabase } from '../lib/supabase'

const MAX_AGE_MS = 5_000

interface Reading {
  userId: string
  startedAt: number
  result: Promise<{ epoch: number, receivedAt: number }>
}

let current: Reading | undefined
let generation = 0
let lastReturned = 0

function invalidate() {
  generation++
  current = undefined
}

// Some platforms pause performance.now() during sleep, even for an in-flight RPC.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', invalidate)
  document.addEventListener('freeze', invalidate)
  document.addEventListener('resume', invalidate)
  window.addEventListener('pagehide', invalidate)
  window.addEventListener('pageshow', event => { if (event.persisted) invalidate() })
  window.addEventListener('focus', invalidate)
}

async function readClock(client: NonNullable<typeof supabase>) {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Server clock timed out.')), MAX_AGE_MS)
  })
  try {
    const { data, error } = await Promise.race([client.rpc('cloud_session_clock'), timeout])
    if (error) throw error
    // Reject seconds, microseconds and coercible values, not just null.
    if (!Number.isSafeInteger(data) || data < 1_000_000_000_000 || data >= 10_000_000_000_000) {
      throw new Error('Invalid server clock response.')
    }
    return { epoch: data as number, receivedAt: performance.now() }
  } finally {
    clearTimeout(timer)
  }
}

/** Unix milliseconds for session leases. A failed refresh must stop the write. */
export async function serverNow(): Promise<number> {
  if (!supabase) throw new Error('Supabase is not configured.')
  const beforeSession = generation
  const { data, error } = await supabase.auth.getSession()
  if (beforeSession !== generation) throw new Error('Server clock invalidated.')
  const userId = data.session?.user.id
  if (error || !userId) {
    invalidate()
    throw error ?? new Error('Server clock requires a session.')
  }

  const now = performance.now()
  if (!current || current.userId !== userId || now < current.startedAt || now - current.startedAt >= MAX_AGE_MS) {
    current = { userId, startedAt: now, result: readClock(supabase) }
  }
  const reading = current
  try {
    const { epoch, receivedAt } = await reading.result
    const end = performance.now()
    // Count latency against the TTL, but never add it to a lock's age.
    const estimate = epoch + Math.floor(end - receivedAt)
    if (current !== reading || receivedAt < reading.startedAt || end < receivedAt
      || end - reading.startedAt >= MAX_AGE_MS || !Number.isSafeInteger(estimate) || estimate < lastReturned) {
      throw new Error('Stale server clock.')
    }
    lastReturned = estimate
    return estimate
  } catch (error) {
    if (current === reading) current = undefined
    throw error
  }
}
