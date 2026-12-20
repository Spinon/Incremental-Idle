import { useEffect, useLayoutEffect } from 'react'
import { useBattleStore } from '../store/battleStore'
import { requestCloudSave, setCloudSavePaused, useCloudSaveStore } from '../store/cloudSaveStore'
import { useHeroStore } from '../store/heroStore'
import { useInventoryStore } from '../store/inventoryStore'
import { useMapStore } from '../store/mapStore'
import { useQuestStore } from '../store/questStore'
import { useSpellStore } from '../store/spellStore'
import { usePartyStore } from '../store/partyStore'

export function useCloudSaveSync(paused = false) {
  useLayoutEffect(() => {
    setCloudSavePaused(paused)
    return () => setCloudSavePaused(true)
  }, [paused])

  useEffect(() => {
    useCloudSaveStore.getState().init()
  }, [])

  useEffect(() => {
    function schedule() {
      requestCloudSave()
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

    return () => {
      unsubs.forEach((unsubscribe) => unsubscribe())
    }
  }, [])
}
