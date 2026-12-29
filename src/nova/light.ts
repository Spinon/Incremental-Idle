import { useEffect } from 'react'
import { create } from 'zustand'
import { useMapStore } from '../store/mapStore'
import { useSettingsStore } from '../store/settingsStore'

/** Each biome in the light it was drawn for: the Forest at night, the Desert by day. */
const LIGHT = { forest: 'dark', desert: 'light' } as const
export type Light = 'biome' | 'light' | 'dark'

/** On this device only: the save keeps the theme in use, light or dark. */
const KEY = 'incremental-idle-nova-light'
function followsAtFirst() {
  try {
    const kept = localStorage.getItem(KEY)
    // Dark is what every save starts with, so only a light theme counts as a choice.
    return kept ? kept === 'biome' : useSettingsStore.getState().theme === 'dark'
  } catch { return true }
}
const useFollows = create(followsAtFirst)

export function useLight() {
  const theme = useSettingsStore(s => s.theme)
  const light: Light = useFollows() ? 'biome' : theme
  const setLight = (next: Light) => {
    try { localStorage.setItem(KEY, next) } catch { /* The choice lasts until the page closes. */ }
    useFollows.setState(next === 'biome', true)
    if (next !== 'biome') useSettingsStore.getState().setTheme(next)
  }
  return [light, setLight] as const
}

export function useBiomeLight(paused: boolean) {
  const follows = useFollows()
  const biome = useMapStore(s => s.biome)
  const theme = useSettingsStore(s => s.theme)
  useEffect(() => {
    if (follows && !paused && theme !== LIGHT[biome]) useSettingsStore.getState().setTheme(LIGHT[biome])
  }, [follows, paused, biome, theme])
}
