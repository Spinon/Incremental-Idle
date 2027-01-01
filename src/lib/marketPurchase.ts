import { canStoreSupply } from '../modules/loot/consumables'
import { quotePurchase } from '../modules/loot/market'
import { useHeroStore } from '../store/heroStore'
import { MAX_CONSUMABLES, useInventoryStore } from '../store/inventoryStore'
import { gridKey, useMapStore } from '../store/mapStore'
import { useSpellStore } from '../store/spellStore'
import { requestCriticalCloudSave } from './cloudAutosave'
import { getHeroDerived } from './heroDerived'

// Only accept an ID from the saved offer at the current location, never a price
// or a product from an earlier render. Both markets use the same checkout.
export function buyMarketProduct(key: string, id: string) {
  const map = useMapStore.getState()
  const hero = useHeroStore.getState()
  const bag = useInventoryStore.getState()
  if (key !== gridKey(map.playerPos.x, map.playerPos.y)) return 'unavailable'
  const offer = map.scene === 'market' ? map.marketOffers[key]
    : map.scene === 'tileMarket' ? map.tileMarketOffers[key] : null
  if (!offer) return 'unavailable'
  const quote = quotePurchase(offer, id, hero.gold, getHeroDerived().goldEfficiency)
  if (!quote) return 'unavailable'
  const { product, price, boughtIds } = quote
  if (product.kind === 'equipment' && bag.inventory.length >= bag.maxSlots) return 'full'
  if (product.kind === 'consumable' && !canStoreSupply(bag.consumables, product.consumable, MAX_CONSUMABLES)) return 'full'

  if (!hero.spendGold(price)) return 'unavailable'
  if ('tiles' in offer) map.saveTileMarketOffer(key, { ...offer, boughtIds })
  else map.saveMarketOffer(key, { ...offer, boughtIds })
  switch (product.kind) {
    case 'equipment': bag.addItem(product.item); break
    case 'consumable': bag.addConsumable(product.consumable); break
    case 'sand': useSpellStore.getState().addWordSand(product.amount); break
    case 'credits': useSpellStore.getState().grantWordBitCredits(product.amount); break
    case 'tile': map.addDeckTile(product.tile); break
  }
  requestCriticalCloudSave()
  return 'purchased'
}
