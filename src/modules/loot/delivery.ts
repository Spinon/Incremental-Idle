import type { Consumable, Item } from '../../types/item.ts'

interface Goods {
  items?: Item[]
  consumables?: Consumable[]
}

interface Inventory {
  addItem(item: Item): boolean
  addConsumable(consumable: Consumable): boolean
}

export function deliverGoods({ items = [], consumables = [] }: Goods, inventory: Inventory) {
  const equipment = items.filter(item => inventory.addItem(item)).length
  const supplies = consumables.filter(item => inventory.addConsumable(item)).length
  return { equipment, supplies, lostEquipment: items.length - equipment, lostSupplies: consumables.length - supplies }
}

export function describeGoods(receipt: ReturnType<typeof deliverGoods>, english: boolean) {
  const { equipment, supplies, lostEquipment, lostSupplies } = receipt
  const parts: string[] = []
  const items = (n: number) => n + ' ' + (n === 1 ? 'item' : english ? 'items' : 'itens')
  const consumables = (n: number) => n + ' ' + (english
    ? (n === 1 ? 'consumable' : 'consumables')
    : (n === 1 ? 'consumível' : 'consumíveis'))
  if (equipment) parts.push(items(equipment))
  if (supplies) parts.push(consumables(supplies))
  if (lostEquipment) parts.push((english ? 'Lost (inventory full): ' : 'Perda (inventário cheio): ') + items(lostEquipment))
  if (lostSupplies) parts.push((english ? 'Lost (bag full): ' : 'Perda (bolsa cheia): ') + consumables(lostSupplies))
  return parts
}
