// Wire keys are independent of the signed-in account and physical storage.
export const SAVE_SCHEMA_VERSION = 2
export const SAVE_KEYS = {
  hero:      'incremental-idle-hero',
  inventory: 'incremental-idle-inventory',
  map:       'incremental-idle-map',
  battle:    'incremental-idle-battle',
  spells:    'incremental-idle-spells',
  quests:    'incremental-idle-quests',
  party:     'incremental-idle-party',
  settings:  'incremental-idle-settings',
  notifs:    'incremental-idle-notifs',
} as const

export type SaveKey = typeof SAVE_KEYS[keyof typeof SAVE_KEYS]
