import { addSupply, canStoreSupply, upgradeSupplySlots, normalizeSupplies, QUICKSLOT_COUNT, takeSupply } from '../modules/loot/consumables'
import { create } from 'zustand'
import { persist, immer } from './sessionStore'
import type { Item, EquipmentSlots, EquipmentKey, AutoConsumableConfig, Consumable, TreasureChest } from '../types/item'
import { useHeroStore } from './heroStore'
import type { EquippedWeapons, WeaponHand, WeaponMaterials, WeaponProgress, WeaponType } from '../types/weapon'
import {
  canEquipWeapon,
  createWeaponProgress,
  enforceWeaponLoadout,
  normalizeEquippedWeapons,
  normalizeWeaponProgress,
  WEAPON_TYPES,
} from '../formulas/weapons'
import { forgeWeapon, grantWeaponXp } from '../modules/loot/weapons'
import { stackChest } from '../formulas/chests'
import {
  getTargetEquipKey, isUpgrade, matchesAutoSell, optimizeLoadout, overflowSaleIndex, sellPrice, type AutoSellConfig,
} from '../modules/loot/equipment'
import { INVENTORY_VERSION } from '../core/saveSchema'
import { SAVE_KEYS, gameStorage, mergeSave, migrateSave } from './gamePersistence'
import { requestCriticalCloudSave } from '../lib/cloudAutosave'

const BASE_SLOTS      = 12
const EXPAND_SLOTS    = 6
const EXPAND_BASE     = 50
export const MAX_CONSUMABLES = 100

export { sellPrice, type AutoSellConfig }

const DEFAULT_AUTO_SELL: AutoSellConfig = {
  enabled:  false,
  overflow: false,
  rarities: ['common'],
  maxLevel: 0,
}

const DEFAULT_CONSUMABLE_AUTO: AutoConsumableConfig = {
  enabled: false,
  threshold: 0.35,
}

interface InventoryStore {
  inventory:    Item[]
  equipment:    EquipmentSlots
  maxSlots:     number
  expansions:   number
  autoSell:     AutoSellConfig
  consumables:  Consumable[]
  chests:       TreasureChest[]
  openingChest: TreasureChest | null
  chestProgressMs: number
  chestRng?: readonly number[]
  autoOpenNextChest: boolean
  /** IDs of consumables assigned to quickslots 0-3 (null = empty slot). */
  quickslots:   (string | null)[]
  consumableAutoSlots: AutoConsumableConfig[]
  weaponProgress: Record<WeaponType, WeaponProgress>
  equippedWeapons: EquippedWeapons
  weaponMaterials: WeaponMaterials

  /** Returns false if there is no room even with optional overflow auto-sell. */
  addItem(item: Item): boolean
  /** Equips an item from inventory into its natural slot (or first free acc slot). An accessory may name its slot. */
  equipItem(id: string, accessory?: EquipmentKey): void
  /** Moves an equipped item back to inventory. No-ops if inventory full. */
  unequipSlot(key: EquipmentKey): void
  /** Permanently removes an item from inventory. */
  dropItem(id: string): void
  /** Expands inventory size (caller must deduct gold first). */
  expandSlots(): void
  /** Cost of the next expansion in gold. */
  getExpandCost(): number
  /** Update auto-sell config (partial merge). */
  setAutoSell(patch: Partial<AutoSellConfig>): void
  /**
   * Sell inventory items matching the auto-sell rules.
   * Returns total gold earned — caller must credit it to hero store.
   */
  performAutoSell(): number
  /** Equip the best-scored item from inventory for each slot. */
  optimizeEquipment(): void

  // ── Consumables ───────────────────────────────────────────────────────────
  /** Returns true if added; false if consumable bag is full (MAX_CONSUMABLES). */
  addConsumable(c: Consumable): boolean
  /** Consume one dose. Only an empty stack releases its shortcut. */
  removeConsumable(id: string): Consumable | null
  /** Assigns or clears a quickslot. Moves any duplicate assignment first. */
  assignQuickslot(slot: number, id: string | null): void
  setConsumableAutoSlot(slot: number, config: AutoConsumableConfig): void
  addChest(chest: TreasureChest): void
  startOpeningChest(chestId: string): boolean
  startNextChest(): boolean
  setAutoOpenNextChest(enabled: boolean): void
  cancelOpeningChest(): void
  advanceOpeningChest(deltaMs: number): void
  clearOpenedChest(): void
  equipWeapon(hand: WeaponHand, type: WeaponType): void
  grantWeaponXp(amount: number): void
  addWeaponMaterial(tier: number, count?: number): void
  forgeWeapon(type: WeaponType): boolean

  // ── Manual sell mode ──────────────────────────────────────────────────────
  sellMode: boolean
  selectedForSale: string[]    // item IDs selected for manual sale
  setSellMode(v: boolean): void
  toggleSellSelection(id: string): void
  /** Sells all selectedForSale items; returns gold earned. Clears sellMode. */
  confirmSale(): number

  // ── Upgrade detection ─────────────────────────────────────────────────────
  /**
   * Returns true if `item` scores higher than whatever is currently equipped
   * in its natural slot. Always true if the slot is empty.
   */
  isItemUpgrade(item: Item): boolean
}

function reconcileSale(st: Pick<InventoryStore, 'inventory' | 'selectedForSale'>) {
  if (!st.selectedForSale.length) return
  const available = new Set(st.inventory.map(item => item.id))
  st.selectedForSale = st.selectedForSale.filter(id => available.delete(id))
}

export const useInventoryStore = create<InventoryStore>()(
  persist(
    immer((set, get) => ({
      inventory:       [],
      equipment:       {},
      maxSlots:        BASE_SLOTS,
      expansions:      0,
      autoSell:        { ...DEFAULT_AUTO_SELL },
      consumables:     [],
      chests:          [],
      openingChest:    null,
      chestProgressMs: 0,
      chestRng: undefined,
      autoOpenNextChest: false,
      quickslots:      Array(QUICKSLOT_COUNT).fill(null) as (string | null)[],
      consumableAutoSlots: Array.from({ length: QUICKSLOT_COUNT }, () => ({ ...DEFAULT_CONSUMABLE_AUTO })),
      weaponProgress:  Object.fromEntries(WEAPON_TYPES.map(t => [t, createWeaponProgress(t)])) as Record<WeaponType, WeaponProgress>,
      equippedWeapons: { mainHand: 'sword', offHand: 'shield' },
      weaponMaterials: {},
      sellMode:        false,
      selectedForSale: [],

      getExpandCost() {
        return Math.round(EXPAND_BASE * Math.pow(1.8, get().expansions))
      },

      addItem: (item) => {
        const { inventory, maxSlots, equipment, selectedForSale, autoSell } = get()
        let index = -1
        let gold = 0
        if (inventory.length >= maxSlots) {
          // One sale cannot free a slot in an over-cap legacy bag.
          if (inventory.length !== maxSlots) return false
          index = overflowSaleIndex(inventory, equipment, selectedForSale, autoSell)
          if (index < 0) return false
          gold = sellPrice(inventory[index])
          if (!Number.isSafeInteger(gold)) return false
        }
        set((st) => {
          if (index >= 0) st.inventory.splice(index, 1)
          st.inventory.push(item)
        })
        if (gold > 0) useHeroStore.getState().earnGold(gold)
        requestCriticalCloudSave()
        return true
      },

      equipItem: (id, accessory) => set((st) => {
        const idx = st.inventory.findIndex(i => i.id === id)
        if (idx === -1) return
        const item = st.inventory[idx]

        const key = item.slot === 'acc' && accessory?.startsWith('acc') ? accessory : getTargetEquipKey(item, st.equipment)
        const displaced = st.equipment[key]
        st.inventory.splice(idx, 1)
        if (displaced) st.inventory.push(displaced)
        st.equipment[key] = item
        reconcileSale(st)
      }),

      unequipSlot: (key) => set((st) => {
        const item = st.equipment[key]
        if (!item) return
        if (st.inventory.length >= st.maxSlots) return
        st.inventory.push(item)
        delete st.equipment[key]
      }),

      dropItem: (id) => set((st) => {
        st.inventory = st.inventory.filter(i => i.id !== id)
        reconcileSale(st)
      }),

      expandSlots: () => set((st) => {
        st.maxSlots   += EXPAND_SLOTS
        st.expansions += 1
      }),

      setAutoSell: (patch) => set((st) => {
        Object.assign(st.autoSell, patch)
      }),

      performAutoSell: () => {
        const { autoSell, inventory } = get()
        if (!autoSell.enabled || (autoSell.rarities.length === 0)) return 0

        let gold = 0
        const toKeep: Item[] = []

        for (const item of inventory) {
          if (matchesAutoSell(item, autoSell)) {
            gold += sellPrice(item)
          } else {
            toKeep.push(item)
          }
        }

        if (gold > 0) {
          set((st) => {
            st.inventory = toKeep
            reconcileSale(st)
          })
        }
        return gold
      },

      // ── Consumables ─────────────────────────────────────────────────────────

      addConsumable: (c) => {
        if (!canStoreSupply(get().consumables, c, MAX_CONSUMABLES)) return false
        set(st => { addSupply(st.consumables, c) })
        return true
      },

      removeConsumable: (id) => {
        // Read outside Immer so the used dose is never a revoked proxy.
        const bag = get().consumables
        const index = bag.findIndex(c => c.id === id)
        if (index < 0) return null
        const { dose, next } = takeSupply(bag[index])
        set(st => {
          const slot = st.quickslots.indexOf(id)
          const rule = st.consumableAutoSlots[slot]
          if (rule?.enabled && (!next || rule.singleDose)) {
            rule.enabled = false
            delete rule.singleDose
          }
          if (next) st.consumables[index] = next
          else {
            st.consumables.splice(index, 1)
            st.quickslots = st.quickslots.map(qid => qid === id ? null : qid)
          }
        })
        return dose
      },

      assignQuickslot: (slot, id) => set((st) => {
        if (!Number.isInteger(slot) || slot < 0 || slot >= QUICKSLOT_COUNT) return
        if (id !== null && (!id || !st.consumables.some(c => c.id === id))) return
        // Moving or replacing a dose must not arm a different kind of item.
        st.quickslots.forEach((old, i) => {
          if (i === slot ? old === id : !id || old !== id) return
          const rule = st.consumableAutoSlots[i]
          if (rule?.enabled) {
            rule.enabled = false
            delete rule.singleDose
          }
        })
        // If this id is already in another slot, clear it
        if (id !== null) {
          st.quickslots = st.quickslots.map((qid, i) => (i !== slot && qid === id) ? null : qid)
        }
        st.quickslots[slot] = id
      }),

      setConsumableAutoSlot: (slot, config) => set((st) => {
        const current = st.consumableAutoSlots[slot]
        st.consumableAutoSlots[slot] = {
          ...(current?.singleDose && config.enabled && { singleDose: true }),
          enabled: config.enabled,
          threshold: Math.min(1, Math.max(0.05, config.threshold)),
        }
      }),

      // ── Manual sell mode ────────────────────────────────────────────────────

      addChest: (chest) => {
        set((st) => {
          stackChest(st.chests, chest)
          if (st.autoOpenNextChest && !st.openingChest && st.chests.length > 0) {
            const nextChest = st.chests[0]
            st.openingChest = { ...nextChest, id: `${nextChest.id}_open_${nextChest.qty}`, qty: 1 }
            st.chestProgressMs = 0
            nextChest.qty -= 1
            if (nextChest.qty <= 0) st.chests.shift()
          }
        })
        requestCriticalCloudSave()
      },

      startOpeningChest: (chestId) => {
        let started = false
        set((st) => {
          if (st.openingChest) return
          const idx = st.chests.findIndex(c => c.id === chestId)
          if (idx === -1) return
          const chest = st.chests[idx]
          st.openingChest = { ...chest, id: `${chest.id}_open_${chest.qty}`, qty: 1 }
          st.chestProgressMs = 0
          chest.qty -= 1
          if (chest.qty <= 0) st.chests.splice(idx, 1)
          started = true
        })
        if (started) requestCriticalCloudSave()
        return started
      },

      startNextChest: () => {
        let started = false
        set((st) => {
          if (st.openingChest || st.chests.length === 0) return
          const chest = st.chests[0]
          st.openingChest = { ...chest, id: `${chest.id}_open_${chest.qty}`, qty: 1 }
          st.chestProgressMs = 0
          chest.qty -= 1
          if (chest.qty <= 0) st.chests.shift()
          started = true
        })
        if (started) requestCriticalCloudSave()
        return started
      },

      setAutoOpenNextChest: (enabled) => {
        let shouldStart = false
        set((st) => {
          st.autoOpenNextChest = enabled
          shouldStart = enabled && !st.openingChest && st.chests.length > 0
        })
        requestCriticalCloudSave()
        if (shouldStart) get().startNextChest()
      },

      cancelOpeningChest: () => {
        let cancelled: TreasureChest | null = null
        set((st) => {
          if (!st.openingChest) return
          cancelled = st.openingChest
          st.openingChest = null
          st.chestProgressMs = 0
          stackChest(st.chests, { ...cancelled!, id: `chest_${Date.now()}`, qty: 1 })
        })
        if (cancelled) requestCriticalCloudSave()
      },

      advanceOpeningChest: (deltaMs) => set((st) => {
        if (!st.openingChest) return
        st.chestProgressMs += Math.max(0, deltaMs)
      }),

      clearOpenedChest: () => set((st) => {
        st.openingChest = null
        st.chestProgressMs = 0
      }),

      equipWeapon: (hand, type) => set((st) => {
        st.weaponProgress = normalizeWeaponProgress(st.weaponProgress)
        st.equippedWeapons = normalizeEquippedWeapons(st.equippedWeapons)
        if (!canEquipWeapon(hand, type, st.equippedWeapons)) return

        if (hand === 'mainHand') {
          st.equippedWeapons.mainHand = type
        } else {
          st.equippedWeapons.offHand = type
        }
        st.equippedWeapons = enforceWeaponLoadout(st.equippedWeapons)
      }),

      grantWeaponXp: (amount) => {
        const result = grantWeaponXp(get(), amount)
        if (!result) return
        const { leveledUp, ...next } = result
        set(next)
        if (leveledUp) requestCriticalCloudSave()
      },

      addWeaponMaterial: (tier, count = 1) => {
        set((st) => {
          const key = Math.max(1, Math.round(tier))
          st.weaponMaterials[key] = (st.weaponMaterials[key] ?? 0) + Math.max(1, Math.round(count))
        })
        requestCriticalCloudSave()
      },

      forgeWeapon: (type) => {
        const next = forgeWeapon(get(), type)
        if (!next) return false
        set(next)
        requestCriticalCloudSave()
        return true
      },

      setSellMode: (v) => set((st) => {
        st.sellMode        = v
        st.selectedForSale = []
      }),

      toggleSellSelection: (id) => set((st) => {
        if (!st.sellMode || !st.inventory.some(item => item.id === id)) return
        const idx = st.selectedForSale.indexOf(id)
        if (idx === -1) st.selectedForSale.push(id)
        else st.selectedForSale.splice(idx, 1)
      }),

      confirmSale: () => {
        let gold = 0
        set((st) => {
          if (!st.sellMode) return
          reconcileSale(st)
          if (!st.selectedForSale.length) return
          const ids = new Set(st.selectedForSale)
          for (const item of st.inventory) {
            if (ids.has(item.id)) gold += sellPrice(item)
          }
          st.inventory       = st.inventory.filter(i => !ids.has(i.id))
          st.selectedForSale = []
          st.sellMode        = false
        })
        return gold
      },

      isItemUpgrade: item => isUpgrade(item, get().equipment),
      optimizeEquipment: () => set(st => {
        Object.assign(st, optimizeLoadout(st.inventory, st.equipment))
        reconcileSale(st)
      }),
    })),
    {
      name: SAVE_KEYS.inventory,
      version: INVENTORY_VERSION,
      storage: gameStorage,
      migrate: persisted => {
        const state = migrateSave<Partial<InventoryStore>>(persisted)
        return { ...state, ...upgradeSupplySlots(state) }
      },
      // mergeSave + chest-stack normalization: older saves stacked chests per
      // exact level and can exceed the MAX_CHEST_STACKS window cap.
      merge: (persisted, current) => {
        const merged = { ...mergeSave(persisted, current) }
        // Keep the first valid binding in place without shifting per-slot auto settings.
        Object.assign(merged, normalizeSupplies(merged.consumables, merged.quickslots))
        reconcileSale(merged)
        if (Array.isArray(merged.chests) && merged.chests.length > 0) {
          const restacked: TreasureChest[] = []
          for (const chest of merged.chests) stackChest(restacked, chest)
          merged.chests = restacked
        }
        return merged
      },
    }
  )
)
