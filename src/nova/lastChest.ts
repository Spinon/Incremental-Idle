import { create } from 'zustand'
import type { ChestLoot } from '../formulas/chests'
import type { Consumable, Item } from '../types/item'

interface LastChest {
  loot: ChestLoot
  /** Ids of what found no room. */
  lost: string[]
}

/** What the last chest gave, until the page closes. */
export const useLastChest = create<{ last: LastChest | null }>()(() => ({ last: null }))

interface Inventory { addItem(item: Item): boolean; addConsumable(consumable: Consumable): boolean }

/** Hands the loot to the inventory and remembers what did not fit. */
export function watchChest(loot: ChestLoot, inventory: Inventory): Inventory {
  const lost: string[] = []
  useLastChest.setState({ last: { loot, lost } })
  const watch = <T extends { id: string }>(add: (goods: T) => boolean) => (goods: T) => {
    const kept = add(goods)
    if (!kept) lost.push(goods.id)
    return kept
  }
  return { addItem: watch(inventory.addItem), addConsumable: watch(inventory.addConsumable) }
}
