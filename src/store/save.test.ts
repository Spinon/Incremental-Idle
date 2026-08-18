import { beforeEach, describe, expect, it } from 'vitest'
import {
  CLOUD_SAVE_LOCAL_OWNER_KEY,
  LOCAL_PLAY_KEY,
  SAVE_KEYS,
  activateLocalSaveAccount,
} from './save'

describe('local save account isolation', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('lets the first authenticated account adopt a legacy unowned save', () => {
    localStorage.setItem(SAVE_KEYS.hero, 'legacy-hero')

    const activation = activateLocalSaveAccount('user-a')

    expect(activation).toEqual({
      adoptedLegacySave: true,
      restoredArchive: false,
      switchedAccount: false,
    })
    expect(localStorage.getItem(CLOUD_SAVE_LOCAL_OWNER_KEY)).toBe('user-a')
    expect(localStorage.getItem(SAVE_KEYS.hero)).toBe('legacy-hero')
  })

  it('opens a fresh slot instead of exposing another account save', () => {
    localStorage.setItem(CLOUD_SAVE_LOCAL_OWNER_KEY, 'user-a')
    localStorage.setItem(SAVE_KEYS.hero, 'hero-a')
    localStorage.setItem('incremental-idle-offline-sync-snapshot', 'offline-a')
    localStorage.setItem(LOCAL_PLAY_KEY, 'global-mode')

    const activation = activateLocalSaveAccount('user-b')

    expect(activation.switchedAccount).toBe(true)
    expect(activation.restoredArchive).toBe(false)
    expect(localStorage.getItem(CLOUD_SAVE_LOCAL_OWNER_KEY)).toBe('user-b')
    expect(localStorage.getItem(SAVE_KEYS.hero)).toBeNull()
    expect(localStorage.getItem('incremental-idle-offline-sync-snapshot')).toBeNull()
    expect(localStorage.getItem(LOCAL_PLAY_KEY)).toBe('global-mode')
  })

  it('restores each account without mixing its progress with the other', () => {
    localStorage.setItem(CLOUD_SAVE_LOCAL_OWNER_KEY, 'user-a')
    localStorage.setItem(SAVE_KEYS.hero, 'hero-a')
    localStorage.setItem(SAVE_KEYS.map, 'map-a')

    activateLocalSaveAccount('user-b')
    localStorage.setItem(SAVE_KEYS.hero, 'hero-b')
    localStorage.setItem(SAVE_KEYS.inventory, 'inventory-b')

    const restoredA = activateLocalSaveAccount('user-a')
    expect(restoredA.restoredArchive).toBe(true)
    expect(localStorage.getItem(SAVE_KEYS.hero)).toBe('hero-a')
    expect(localStorage.getItem(SAVE_KEYS.map)).toBe('map-a')
    expect(localStorage.getItem(SAVE_KEYS.inventory)).toBeNull()

    const restoredB = activateLocalSaveAccount('user-b')
    expect(restoredB.restoredArchive).toBe(true)
    expect(localStorage.getItem(SAVE_KEYS.hero)).toBe('hero-b')
    expect(localStorage.getItem(SAVE_KEYS.inventory)).toBe('inventory-b')
    expect(localStorage.getItem(SAVE_KEYS.map)).toBeNull()
  })
})
