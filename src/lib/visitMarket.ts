import { initialRandomState, resumeRandom } from '../core/simulation'
import { cellSeed } from '../modules/world/fog'
import { generateMarketOffer, marketBundles } from '../formulas/items'
import { generateTileMarketOffer, gridKey, useMapStore } from '../store/mapStore'
import { useInventoryStore } from '../store/inventoryStore'
import { useHeroStore } from '../store/heroStore'

function shop() {
  const map = useMapStore.getState()
  const { x, y } = map.playerPos
  const key = gridKey(x, y)
  const seed = cellSeed(map.fogSeed ^ 0x63db3f89, x, y)
  const { random } = resumeRandom(initialRandomState(seed))
  return { map, key, level: map.grid[key]?.level ?? 1, seed, random }
}

export function marketStock() {
  const { map, key, level, seed, random } = shop()
  const offer = map.marketOffers[key]
  if (!offer) return generateMarketOffer(level, map.tilesPlaced, key, random, 'market_' + seed)
  const bundles = marketBundles(level, map.tilesPlaced, key)
  return { ...offer, wordSand: offer.wordSand ?? bundles.wordSand, wordBits: offer.wordBits ?? bundles.wordBits }
}

export function tileStock() {
  const { map, key, level, random } = shop()
  return map.tileMarketOffers[key] ?? generateTileMarketOffer(level, 4, random, map.biome)
}

export function visitMarket() {
  const map = useMapStore.getState()
  const key = gridKey(map.playerPos.x, map.playerPos.y)
  if (map.scene === 'tileMarket' && !map.tileMarketOffers[key]) map.saveTileMarketOffer(key, tileStock())
  if (map.scene !== 'market') return 0
  const offer = map.marketOffers[key]
  if (!offer?.wordSand || !offer.wordBits) map.saveMarketOffer(key, marketStock())
  const gold = useInventoryStore.getState().performAutoSell()
  if (gold > 0) useHeroStore.getState().earnGold(gold)
  return gold
}
