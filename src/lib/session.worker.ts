import { offlineDuration } from '../core/offlineTime'
import { useHeroStore } from '../store/heroStore'
import { usePartyStore } from '../store/partyStore'
import { useNotifStore } from '../store/notifStore'
import { captureSession, loadSession, type OfflineRequest, type OfflineMessage } from './sessionSnapshot'
import { createSession, ensureCurrentTileEncounter, type SessionEvent } from './session'

function send(message: OfflineMessage) {
  self.postMessage(message)
}

self.onmessage = ({ data }: MessageEvent<OfflineRequest>) => {
  try {
    const { session, totalMs } = data
    if (!totalMs || offlineDuration(totalMs) !== totalMs) throw new Error('Invalid duration')
    loadSession(session)
    useNotifStore.getState().setPaused(true)
    usePartyStore.getState().ensureStarterNpcs(useHeroStore.getState().level)
    ensureCurrentTileEncounter()
    const events: SessionEvent[] | undefined = data.trace ? [] : undefined
    const simulation = createSession(true, events ? event => events.push(event) : undefined)
    let last = performance.now()
    let processedMs = 0
    while (processedMs < totalMs) {
      processedMs += simulation.advance(totalMs - processedMs)
      if (performance.now() - last >= 150) {
        last = performance.now()
        send({ type: 'progress', processedMs })
      }
    }
    send({ type: 'ready', session: captureSession(), events, ...simulation.counters() })
  } catch (error) {
    send({ type: 'error', message: error instanceof Error ? error.message : 'Simulation failed' })
  }
}
