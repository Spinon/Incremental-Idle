import { validScale } from '../modules/loot/consumableScale.ts'
import { entryVersion, SAVE_KEYS, SNAPSHOT_VERSION } from './saveSchema.ts'
import { sameSupply } from '../modules/loot/consumables.ts'
import type { Consumable } from '../types/item'
import { MAX_SKIP_CHARGES, PROGRESSION_VERSION, validAttribute, validLevel, validRandomState, validRates } from './progressionCursor.ts'
import { OFFLINE_MAX_MS } from './offlineTime.ts'
import { BIOMES, FLOOR_KEYS } from '../types/map.ts'
import { INTERRUPTION_IDS } from '../modules/world/interruptions.ts'
import { validAutoGap } from '../modules/world/exploration.ts'
import { CYCLE_VERSION, validCycle } from '../modules/progression/cycle.ts'
import { ACHIEVEMENT_VERSION } from '../modules/progression/achievements.ts'

export class SaveValidationError extends Error {
  readonly reason: 'invalid' | 'future'

  constructor(reason: 'invalid' | 'future') {
    super(reason === 'future' ? 'Unsupported future save version' : 'Invalid save data')
    this.name = 'SaveValidationError'
    this.reason = reason
  }
}

function invalid(): never {
  throw new SaveValidationError('invalid')
}

function assertVersion(version: unknown, maxVersion: number): void {
  if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 0
    || !Number.isSafeInteger(maxVersion) || maxVersion < 0) invalid()
  if (version > maxVersion) throw new SaveValidationError('future')
}

type Check = (value: unknown) => boolean
type Fields = Record<string, Check>

function record(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

const text: Check = value => typeof value === 'string'
const bool: Check = value => typeof value === 'boolean'
const num: Check = Number.isFinite
const nullable = (check: Check): Check => value => value === null || check(value)
const list = (check: Check): Check => value => Array.isArray(value) && value.every(check)
const dictionary = (check: Check): Check => value => record(value) && Object.values(value).every(check)
const choice = (...options: string[]): Check => value => typeof value === 'string' && options.includes(value)

// Nested data evolves independently of the store. Check known fields when present.
function partial(fields: Fields): Check {
  const keys = Object.keys(fields)
  return value => record(value) && keys.every(key => !(key in value) || fields[key](value[key]))
}

const numbers = dictionary(num)
const rateAttributes = partial({ inteligencia: validAttribute, sabedoria: validAttribute })
const strings = list(text)
const objects = list(record)
function validSupplies(value: unknown) {
  if (!Array.isArray(value)) return false
  let total = 0
  for (const item of value) {
    if (!record(item) || !validScale(item)) return false
    const qty = item.qty === undefined ? 1 : item.qty
    if (typeof qty !== 'number' || !Number.isSafeInteger(qty) || qty < 1) return false
    total += qty
    if (!Number.isSafeInteger(total)) return false
    if (item.reserve === undefined) continue
    if (!Array.isArray(item.reserve)) return false
    let remaining = qty
    for (const batch of item.reserve) {
      if (!record(batch) || !validScale(batch) || batch.reserve !== undefined || typeof batch.qty !== 'number' ||
        !Number.isSafeInteger(batch.qty) || batch.qty < 1 || batch.qty >= remaining ||
        !sameSupply(item as unknown as Consumable, batch as unknown as Consumable)) return false
      remaining -= batch.qty
    }
  }
  return true
}
const slots = list(nullable(text))
const point: Check = value => record(value) && num(value.x) && num(value.y)
  && (!('automatic' in value) || bool(value.automatic))
const knownInterruption = choice(...INTERRUPTION_IDS)
const interruption: Check = value => record(value) && knownInterruption(value.id)
  && (value.paused === undefined || bool(value.paused))
  && (value.focus === undefined || (record(value.focus)
    && Number.isSafeInteger(value.focus.x) && Number.isSafeInteger(value.focus.y)))
const item = partial({ id: text, level: num, slot: text, rarity: text, stats: numbers, attrBonus: numbers })
const chest = partial({ id: text, level: num, qty: num, rarity: text })
const npc = partial({ id: text, attributes: numbers, spellIds: strings, explorerPos: point })
const tile = partial({
  id: text, x: num, y: num, level: num, explored: bool, retryEncounter: bool, connections: strings,
  content: partial({ type: text, monsterLevel: num, xpAmount: num }),
})
const mapSnapshot = {
  grid: dictionary(tile), playerPos: point, destination: nullable(point), scene: text,
  sightedCells: dictionary(record), blueTowerBossPending: dictionary(bool),
  blueTowerAutoTarget: nullable(point), blueTowerEntryFrom: nullable(point),
  interiorEntryFrom: nullable(point), stuckPending: bool, marketOffers: dictionary(record),
  tileMarketOffers: dictionary(record), bountyTiles: dictionary(record),
}
const mapFloor = {
  ...mapSnapshot, deck: list(tile), deckAccum: num, tilesPlaced: num, easyTilesRemaining: num,
  worldRng: validRandomState, biome: choice(...BIOMES),
  fogSeed: (value: unknown) => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 0xffffffff,
}
const monsterXp = partial({ xp: num, monsterLevel: num })
const monsterXpList = list(monsterXp)
const unit = partial({
  name: text, level: num, hp: num, maxHp: num, atk: num, def: num, atkSpeed: num,
  weakTo: strings, bossSpellIds: strings, enraged: bool,
})
const side = choice('player', 'enemy')

function progressionCursor(value: unknown): boolean {
  if (!record(value) || typeof value.version !== 'string') return false
  if (value.version !== PROGRESSION_VERSION) {
    if (/^progression\/[1-9]\d*$/.test(value.version)) throw new SaveValidationError('future')
    return false
  }
  const { seed, nowMs, rng, base } = value
  return Object.keys(value).length === 5 && validRandomState(rng)
    && typeof seed === 'number' && Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff
    && typeof nowMs === 'number' && Number.isSafeInteger(nowMs) && nowMs >= 0
    && nowMs <= Number.MAX_SAFE_INTEGER - OFFLINE_MAX_MS
    && record(base) && Object.keys(base).length === 6
    && typeof base.atMs === 'number' && Number.isSafeInteger(base.atMs) && base.atMs >= 0 && base.atMs <= nowMs
    && num(base.sand) && typeof base.skips === 'number' && base.skips >= 0 && base.skips <= MAX_SKIP_CHARGES
    && validRates(base)
}

// mergeSave overlays state on live actions. Only persisted data keys may enter
// that namespace; omitted stores and fields still get their normal defaults.
const stores: Record<string, Fields> = {
  'incremental-idle-hero': {
    name: text, level: validLevel, xp: num, xpToNext: num, freePoints: num, attributeRefundCredits: num,
    paidRefunds: validAttribute,
    attributes: value => numbers(value) && rateAttributes(value), stamina: num, mana: num,
    skipCharges: value => typeof value === 'number' && Number.isFinite(value) && value >= 0, maxSkipCharges: num, gold: num,
    lastXpGain: num, lastXpGainAt: num, xpGainVersion: num, lastGoldGain: num, lastGoldGainAt: num,
    goldGainVersion: num, heroConfig: numbers,
  },
  'incremental-idle-inventory': {
    inventory: list(item), equipment: dictionary(nullable(item)), maxSlots: num, expansions: num,
    autoSell: partial({ enabled: bool, overflow: bool, rarities: strings, maxLevel: num }), consumables: validSupplies,
    chests: list(chest), openingChest: nullable(chest), chestProgressMs: num, chestRng: validRandomState, autoOpenNextChest: bool,
    quickslots: slots, consumableAutoSlots: list(partial({ enabled: bool, threshold: num, singleDose: bool })),
    weaponProgress: dictionary(partial({ level: num, xp: num, tier: num })),
    equippedWeapons: partial({ mainHand: text, offHand: nullable(text) }), weaponMaterials: numbers,
    sellMode: bool, selectedForSale: strings,
  },
  'incremental-idle-map': {
    cycle: value => {
      if (record(value)) assertVersion(value.version, CYCLE_VERSION)
      if (record(value) && record(value.achievements)) assertVersion(value.achievements.version, ACHIEVEMENT_VERSION)
      return validCycle(value)
    },
    ...mapFloor, interruptions: list(interruption), pendingXp: num, pendingGold: num, guardianDefeated: bool,
    // Stored under its own biome, and complete: it replaces the whole open map.
    floors: value => record(value) && Object.entries(value).every(([biome, floor]) => partial(mapFloor)(floor)
      && (floor as Record<string, unknown>).biome === biome
      && FLOOR_KEYS.every(key => key in (floor as object))),
    pendingWeaponMaterials: objects, pendingChests: list(chest), pendingNpcRecruit: nullable(npc),
    // Older maps predate the queue and the three-state exploration mode.
    pendingMonsterXp: nullable(value => monsterXp(value) || monsterXpList(value)),
    pendingBattle: nullable(record), autoExplore: choice('manual', 'move', 'full'),
    dungeonRun: nullable(partial({
      active: bool, origin: point, originKey: text, bossKey: text, bossLevel: num,
      bossMonsterType: text, bossSpellIds: strings, snapshot: partial(mapSnapshot),
    })),
    redTowerVictoryRewards: nullable(record), defeatPending: bool,
    levelOffset: num, riskMode: bool, autoLevelGap: validAutoGap,
  },
  'incremental-idle-battle': {
    timeline: value => record(value) && text(value.stage) && text(value.interior) && bool(value.held)
      && [value.remaining, value.autoUseMs, value.elapsedMs].every(n => typeof n === 'number' && n >= 0 && n <= 10000),
    trial: nullable(value => record(value) && list(bool)(value.broken) && (value.broken as unknown[]).length > 0
      && num(value.remaining) && bool(value.running) && bool(value.ended)),
    trialsDone: num,
    player: unit, enemy: unit, enemyBase: unit, phase: choice('empty', 'idle', 'attacking', 'over'),
    attacker: side, speed: num, skipAnim: bool, winner: nullable(side),
    hitLanded: bool, combatRng: validRandomState, skipSpent: bool,
    encounterOrigin: nullable(point),
    rewardsClaimed: bool,
    encounterReward: nullable(value => record(value) && validLevel(value.monsterLevel)
      && validAttribute(value.gold) && validAttribute(value.xp)),
    log: list(value => text(value) || record(value)), turn: num, nextEnemyLevel: num,
    nextEnemyBaseLevel: num, nextEnemyType: text, nextEnemyRarity: text, nextEnemyVariant: nullable(text),
    nextTilesPlaced: num, nextEnemyEnraged: bool, nextEnemyQuestId: nullable(text),
    activeEnemyQuestId: nullable(text), nextEnemyQuestName: nullable(text),
    nextEnemyQuestNameEn: nullable(text), nextEnemyQuestNpc: bool, hitsLeft: num, comboSize: num,
    defeatSnapshot: nullable(record), deathHistory: objects, enemyStatuses: objects,
    heroStatuses: objects, enemyBleedPower: num, heroShield: num,
    // Legacy mid-fight fields were persisted before the full units.
    _savedEnemyHpRatio: num, _savedPlayerHp: num, _savedEnemyStatuses: objects, _savedHeroStatuses: objects,
  },
  'incremental-idle-spells': {
    progression: progressionCursor,
    earnedWordIds: strings, wordBits: numbers, wordSand: num, wordBitCredits: num,
    wordBitMisses: value => typeof value === 'number' && validAttribute(value) && value <= 5,
    craftedSpellIds: strings, spellSlots: slots, cooldowns: numbers, activeBuffs: objects,
    activeDebuff: nullable(record), autoSlots: list(partial({ enabled: bool, hpThreshold: num })),
  },
  'incremental-idle-quests': {
    quests: list(partial({ id: text, status: text, biome: choice(...BIOMES), objective: record, rewards: record })),
  },
  'incremental-idle-party': {
    partyRng: validRandomState,
    knownNpcs: list(npc), slots: list(partial({
      id: text, memberId: nullable(text), mode: text, allowedKinds: list(choice('npc', 'pet')),
    })),
    fightLog: objects, recruitOffers: list(partial({ npc, rescuedAt: num })),
  },
  'incremental-idle-settings': { theme: choice('dark', 'light'), lang: choice('pt', 'en') },
  'incremental-idle-notifs': { enabled: bool },
}

function unsafeKey(key: string): boolean {
  return key === '__proto__' || key === 'constructor' || key === 'prototype'
}

// Only called on JSON.parse output. Check opaque fields too, and keep recursive
// merges bounded without paying the JSON reviver cost for every map cell.
function checkTree(value: unknown, depth = 0): void {
  if (typeof value === 'number' && !Number.isFinite(value)) invalid()
  if (value === null || typeof value !== 'object') return
  if (depth > 64) invalid()
  if (Array.isArray(value)) {
    for (const item of value) checkTree(item, depth + 1)
    return
  }
  for (const key in value) {
    if (unsafeKey(key)) invalid()
    checkTree((value as Record<string, unknown>)[key], depth + 1)
  }
}

export function parseSaveEntry(key: string, raw: string, maxVersion: number) {
  if (typeof key !== 'string' || !Object.prototype.hasOwnProperty.call(stores, key) || typeof raw !== 'string') invalid()
  let envelope: unknown
  try {
    envelope = JSON.parse(raw)
  } catch {
    invalid()
  }
  if (!record(envelope)) invalid()
  const version = envelope.version === undefined ? 0 : envelope.version
  assertVersion(version, maxVersion)
  if (!record(envelope.state)) invalid()
  checkTree(envelope)
  const fields = stores[key]
  for (const [name, value] of Object.entries(envelope.state)) {
    if (key === 'incremental-idle-map' && name === 'autoExplore' && version === 0 && bool(value)) continue
    if (!Object.prototype.hasOwnProperty.call(fields, name) || !fields[name](value)) invalid()
  }
  return envelope
}

export function assertSaveEntry(key: string, raw: string, maxVersion: number): void {
  const envelope = parseSaveEntry(key, raw, maxVersion)
  // A portable snapshot cannot depend on a second key in browser storage.
  if (key === 'incremental-idle-map' && Object.prototype.hasOwnProperty.call(envelope, 'localMapId')) invalid()
}

// Remote JSON has only enumerable data properties. Do not validate a different
// set of keys than the one that can later be read by applyLocalSaveSnapshot.
function snapshotRecord(value: unknown): value is Record<string, unknown> {
  return record(value) && Reflect.ownKeys(value).every(key => {
    const property = Object.getOwnPropertyDescriptor(value, key)
    return typeof key === 'string' && !unsafeKey(key) && property?.enumerable && 'value' in property
  })
}

export function assertSaveSnapshot(value: unknown, allowed: readonly string[], maxVersion: number): void {
  if (!snapshotRecord(value)) invalid()
  assertVersion(value.schemaVersion, maxVersion)
  const { entries, appVersion, localSaveId, capturedAt, lastActiveAt } = value
  if (!snapshotRecord(entries)) invalid()
  if (appVersion !== undefined && (typeof appVersion !== 'string' || !appVersion.trim())) invalid()
  if (localSaveId !== undefined && (typeof localSaveId !== 'string' || !localSaveId.trim())) invalid()
  // captureLocalSaveSnapshot({ markChanged: false }) can have no timestamp yet.
  if (capturedAt !== undefined && capturedAt !== ''
    && (typeof capturedAt !== 'string' || !Number.isFinite(Date.parse(capturedAt)))) invalid()
  if (lastActiveAt !== undefined && (typeof lastActiveAt !== 'number' || lastActiveAt <= 0
    || !Number.isFinite(new Date(lastActiveAt).getTime()))) invalid()
  for (const [key, raw] of Object.entries(entries)) {
    if (!allowed.includes(key) || typeof raw !== 'string') invalid()
    const limit = Math.min(maxVersion, entryVersion(key))
    assertSaveEntry(key, raw, limit)
    if (key === SAVE_KEYS.inventory && maxVersion >= SNAPSHOT_VERSION &&
        (value.schemaVersion === SNAPSHOT_VERSION) !== (JSON.parse(raw).version === entryVersion(key))) invalid()
  }
}
