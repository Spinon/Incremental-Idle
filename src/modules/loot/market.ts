import type { MapTile, TileMarketOffer } from '../../types/map.ts'
import type { MarketOffer } from '../../types/item.ts'
import { marketPrice } from '../hero/stats.ts'

export function tileMarketPrice(tile: Pick<MapTile, 'level' | 'connections'>): number {
  const exits = Math.max(1, tile.connections.length)
  const exitMult = exits === 1 ? 1 : exits === 2 ? 2.2 : exits === 3 ? 4.8 : 9.5
  const level = Math.max(1, tile.level)
  const base = 250 + level * (85 + Math.min(level, 20) * 8)
  return Math.max(250, Math.round(base * exitMult))
}

export function marketProduct(offer: MarketOffer | TileMarketOffer, id: string) {
  if (offer.boughtIds?.includes(id)) return null
  if ('tiles' in offer) {
    const tile = offer.tiles.find(t => t.id === id)
    return tile && { kind: 'tile' as const, tile, price: tileMarketPrice(tile) }
  }
  const item = offer.equipment.find(t => t.id === id)
  if (item) return { kind: 'equipment' as const, item, price: item.price }
  const consumable = offer.consumables.find(t => t.id === id)
  if (consumable) return { kind: 'consumable' as const, consumable, price: consumable.price }
  const sand = offer.wordSand?.find(t => t.id === id)
  if (sand) return { ...sand, kind: 'sand' as const }
  const credits = offer.wordBits?.find(t => t.id === id)
  if (credits) return { ...credits, kind: 'credits' as const }
  return null
}

export function quotePurchase(offer: MarketOffer | TileMarketOffer, id: string, gold: number, efficiency: number) {
  const product = marketProduct(offer, id)
  if (!product?.price || !Number.isFinite(product.price) || product.price < 0) return null
  if ('amount' in product && (!Number.isSafeInteger(product.amount) || product.amount <= 0)) return null
  const price = marketPrice(product.price, efficiency)
  if (!Number.isSafeInteger(price) || !(gold >= price)) return null
  return { product, price, boughtIds: [...(offer.boughtIds ?? []), id] }
}
