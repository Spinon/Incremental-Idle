import type { SaveContext } from '../core/saveContext'

export class SaveTabBusyError extends Error {}

// A restored document must bootstrap again, never resume its old stores.
const lifetime = new AbortController()
let beforeRelease: (() => void) | undefined
export function beforeSaveTabRelease(flush: () => void) {
  beforeRelease = flush
}
window.addEventListener('pagehide', () => {
  // Window pagehide listeners may run in registration order, even in capture.
  try { beforeRelease?.() } finally { lifetime.abort() }
}, { once: true })
export const tabLifetime = lifetime.signal

export async function acquireSaveTab({ userId, slot }: SaveContext) {
  const name = userId ? `ii:save:${userId}:${slot}` : 'ii:save:guest'
  tabLifetime.throwIfAborted()
  if (!navigator.locks?.request) return checkOtherTabs(name)

  // Resolve the gate now, but keep the Web Locks callback pending until pagehide.
  return new Promise<void>((resolve, reject) => {
    void navigator.locks.request(name, { ifAvailable: true }, lock => {
      tabLifetime.throwIfAborted()
      if (!lock) throw new SaveTabBusyError()
      resolve()
      return new Promise<void>(release => {
        tabLifetime.addEventListener('abort', () => release(), { once: true })
      })
    }).catch(reject)
  })
}

// Best effort for browsers without Web Locks. cloudSessionLease also generates
// a new ID on non-reloads, even when sessionStorage was copied by the browser.
async function checkOtherTabs(name: string) {
  if (typeof BroadcastChannel === 'undefined') return
  const channel = new BroadcastChannel(name)
  tabLifetime.addEventListener('abort', () => channel.close(), { once: true })
  let busy = false
  channel.onmessage = ({ data }) => {
    if (data === 'probe') channel.postMessage('occupied')
    if (data === 'occupied') busy = true
  }
  channel.postMessage('probe')
  await new Promise(resolve => setTimeout(resolve, 150))
  tabLifetime.throwIfAborted()
  if (busy) {
    channel.close()
    throw new SaveTabBusyError()
  }
}
