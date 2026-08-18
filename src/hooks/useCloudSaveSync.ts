import { useEffect, useRef } from 'react'
import { useBattleStore } from '../store/battleStore'
import { useCloudSaveStore } from '../store/cloudSaveStore'
import { useHeroStore } from '../store/heroStore'
import { useInventoryStore } from '../store/inventoryStore'
import {
  flushPendingCloudSave,
  requestCloudSave,
  setCloudSaveSchedulerPaused,
} from '../lib/cloudSaveScheduler'
import { useMapStore } from '../store/mapStore'
import { useQuestStore } from '../store/questStore'
import { useSpellStore } from '../store/spellStore'
import { usePartyStore } from '../store/partyStore'

export function useCloudSaveSync(paused = false) {
  const pausedRef = useRef(paused)

  useEffect(() => {
    useCloudSaveStore.getState().init()
  }, [])

  useEffect(() => {
    pausedRef.current = paused
    setCloudSaveSchedulerPaused(paused)
  }, [paused])

  useEffect(() => {
    function schedule() {
      if (pausedRef.current) return
      requestCloudSave('regular')
    }

    function flushWhenLeaving() {
      if (!pausedRef.current) void flushPendingCloudSave()
    }

    function flushWhenHidden() {
      if (document.visibilityState === 'hidden') flushWhenLeaving()
    }

    const unsubs = [
      useHeroStore.subscribe(schedule),
      useInventoryStore.subscribe(schedule),
      useMapStore.subscribe(schedule),
      useBattleStore.subscribe(schedule),
      useSpellStore.subscribe(schedule),
      useQuestStore.subscribe(schedule),
      usePartyStore.subscribe(schedule),
    ]
    document.addEventListener('visibilitychange', flushWhenHidden)
    // Capture phase starts the best-effort flush before the lock-release
    // pagehide handler registered by the cloud store.
    window.addEventListener('pagehide', flushWhenLeaving, { capture: true })

    return () => {
      document.removeEventListener('visibilitychange', flushWhenHidden)
      window.removeEventListener('pagehide', flushWhenLeaving, { capture: true })
      unsubs.forEach((unsubscribe) => unsubscribe())
    }
  }, [])
}
