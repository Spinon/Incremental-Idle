// Wire keys are independent of the signed-in account and physical storage.
// Most stores keep their v2 envelopes. Only the inventory needs conversion,
// avoiding a rewrite of the map, its separate clock and unrelated stores.
export const SAVE_SCHEMA_VERSION = 2
export const INVENTORY_VERSION = 3
export const SNAPSHOT_VERSION = 3
export const entryVersion = (key: string) => key === SAVE_KEYS.inventory ? INVENTORY_VERSION : SAVE_SCHEMA_VERSION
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
