import { ArrowUp, Layers, Map } from 'lucide-react'
import art from '../assets/interiors/tiles.webp'
import { getMaxDeck } from '../formulas/derived'
import { useUIStore } from '../store/uiStore'
import { InteriorScene } from './InteriorScene'
import { MarketFooter, Offer } from './InteriorMarket'
import { tileStock } from '../lib/visitMarket'
import { buyMarketProduct } from '../lib/marketPurchase'
import { tileMarketPrice } from '../modules/loot/market'
import { useHeroStats } from '../lib/heroDerived'
import { useState } from 'react'
import { useMapStore, gridKey } from '../store/mapStore'
import { useHeroStore } from '../store/heroStore'
import { useSettingsStore } from '../store/settingsStore'
import type { Direction, MapTile, TileMarketOffer } from '../types/map'

const rotation = { N: 0, E: 90, S: 180, W: 270 }
const cardinalPT = { N: 'N', E: 'L', S: 'S', W: 'O' }

function shape(dirs: Direction[], en: boolean) {
  if (dirs.length === 4) return en ? 'Crossroads' : 'Cruzamento'
  if (dirs.length === 3) return en ? 'T-junction' : 'Junção em T'
  if (dirs.length === 1) return en ? 'Dead end' : 'Ponta'
  return Math.abs(rotation[dirs[0]] - rotation[dirs[1]]) === 180
    ? (en ? 'Straight' : 'Reta') : (en ? 'Bend' : 'Curva')
}

function TilePreview({ connections }: MapTile) {
  return <svg viewBox="0 0 52 52" shapeRendering="crispEdges" aria-hidden="true">
    <rect width="52" height="52" fill="#35583e" />
    <path fill="#25432e" d="M2 3h7v2H2zM39 39h9v6h-9zM8 40h5v2H8zM36 10h4v2h-4zM12 14h3v2h-3z" />
    <path fill="#628349" d="M4 7h3v2H4zM42 7h4v2h-4zM6 45h2v2H6zM36 36h3v2h-3z" />
    <path fill="#172f26" d="M7 3h2v4h2v3h2v4H3v-4h2V7h2z" />
    <path fill="#4d9360" d="M7 5h2v3h1v2H6V8h1zM5 11h6v2H5z" />
    <rect x="20" y="20" width="12" height="12" fill="#dba868" />
    {connections.map(dir => <g key={dir} transform={`rotate(${rotation[dir]} 26 26)`}>
      <rect x="20" width="12" height="20" fill="#dba868" />
      <path fill="#ffdb9d" d="M22 3h2v1h-2zM28 7h1v2h-1zM25 13h2v1h-2zM29 17h2v1h-2z" />
      <path fill="#ac774b" d="M20 0h1v20h-1zM31 0h1v20h-1zM23 9h1v1h-1z" />
    </g>)}
  </svg>
}

export default function TileMarketInterior() {
  const exitMarket = useMapStore(s => s.exitMarket)
  const marketPos = useMapStore(s => s.playerPos)
  const marketKey = gridKey(marketPos.x, marketPos.y)
  const tileLevel = useMapStore(s => s.grid[marketKey]?.level ?? 1)
  const savedOffer = useMapStore(s => s.tileMarketOffers[marketKey])

  const gold = useHeroStore(s => s.gold)
  const deckSize = useMapStore(s => s.deck.length)
  const lang = useSettingsStore(s => s.lang)
  const isEn = lang === 'en'

  const pauseSceneAuto = useUIStore(s => s.pauseSceneAuto)

  const { derived } = useHeroStats()

  const [initial] = useState<TileMarketOffer>(tileStock)
  const offer = savedOffer ?? initial
  const bought = new Set(offer.boughtIds)

  function buyTile(tile: MapTile) {
    pauseSceneAuto()
    buyMarketProduct(marketKey, tile.id)
  }

  return (
    <InteriorScene id="tile-market-panel" variant="ii-market ii-tiles" timed art={art}
      badge={<><Map />{isEn ? 'Tile Market' : 'Mercado de peças'} · {isEn ? 'Lv.' : 'Nv.'} {tileLevel}</>}>
      <div className="ii-deck">
        <strong><Layers />Deck {deckSize}/{getMaxDeck(derived.vision)}</strong>
        <span>{isEn ? 'Purchases can exceed the limit.' : 'Compras podem ultrapassar o limite.'}</span>
      </div>
      <div className="ii-stock" tabIndex={0} role="region" aria-label={isEn ? 'Tiles' : 'Peças'}>
        {offer.tiles.map(tile => {
          const n = tile.connections.length
          return <Offer key={tile.id} title={shape(tile.connections, isEn)} icon={<TilePreview {...tile} />}
            gold={gold} efficiency={derived.goldEfficiency} base={tileMarketPrice(tile)}
            bought={bought.has(tile.id)} onBuy={() => buyTile(tile)}>
            <p>{isEn ? 'Lv.' : 'Nv.'} {tile.level} · {n} {isEn ? 'exit' : 'saída'}{n !== 1 && 's'}</p>
            <div className="ii-directions">
              {tile.connections.map(dir => <b key={dir}>
                <ArrowUp style={{ transform: `rotate(${rotation[dir]}deg)` }} />
                {isEn ? dir : cardinalPT[dir]}
              </b>)}
            </div>
          </Offer>
        })}
      </div>
      <MarketFooter leave={exitMarket} />
    </InteriorScene>
  )
}
