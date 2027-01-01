import { useState, type ReactNode } from 'react'
import { ArrowUp } from 'lucide-react'
import { TileLevel, TileTerrain } from '../components/map/TileArt'
import { getMaxDeck } from '../formulas/derived'
import { getItemDisplayName } from '../formulas/items'
import { useHeroStats } from '../lib/heroDerived'
import { buyMarketProduct } from '../lib/marketPurchase'
import { marketStock, tileStock } from '../lib/visitMarket'
import { marketPrice } from '../modules/hero/stats'
import { tileMarketPrice } from '../modules/loot/market'
import { useHeroStore } from '../store/heroStore'
import { useInventoryStore } from '../store/inventoryStore'
import { gridKey, useMapStore } from '../store/mapStore'
import { useUIStore } from '../store/uiStore'
import type { EquipmentKey, Item, ItemRarity, ItemStats } from '../types/item'
import type { Direction } from '../types/map'
import { Kind, Picture } from './GearBag'
import { consumableLine, consumableName, itemExtras, level, number, slotName, statName, statPlus } from './gearText'
import { effectPicture } from './pictures'
import { Action, Actions, RoomHeader } from './RoomParts'

/** The stock of the market the hero is in, kept for the whole journey. */
function useMarket() {
  const key = useMapStore(s => gridKey(s.playerPos.x, s.playerPos.y))
  const tileLevel = useMapStore(s => s.grid[key]?.level ?? 1)
  const { derived } = useHeroStats()
  const gold = useHeroStore(s => s.gold)
  const [full, setFull] = useState<string | null>(null)
  function buy(id: string) {
    useUIStore.getState().pauseSceneAuto()
    setFull(buyMarketProduct(key, id) === 'full' ? id : null)
  }
  return { key, tileLevel, derived, gold, full, buy }
}
type Market = ReturnType<typeof useMarket>

function Offer({ en, market, id, base, bought, name, picture, rarity, facts, warning, children }: {
  en: boolean; market: Market; id: string; base?: number; bought: boolean; name: string; picture: ReactNode
  rarity?: ItemRarity; facts: ReactNode; warning?: string; children?: ReactNode
}) {
  const price = base ? marketPrice(base, market.derived.goldEfficiency) : null
  const missing = price === null ? 0 : price - market.gold
  const cost = price === null ? '' : en ? `${number(price, en)} gold` : `${number(price, en)} de ouro`
  return (
    <article className="nr-offer" data-rarity={rarity} aria-label={name}>
      {picture}
      <div><b>{name}</b>{facts}</div>
      {children}
      <footer>
        <button type="button" className="ng-button" disabled={bought || price === null || missing > 0} onClick={() => market.buy(id)}
          aria-label={bought ? undefined : en ? `Buy ${name} for ${cost}` : `Comprar ${name} por ${cost}`}>
          {bought ? (en ? 'Bought' : 'Comprado') : <>
            {base && price !== null && price < base && <><s title={en ? 'Before Charisma discount' : 'Antes do desconto de Carisma'}>{number(base, en)}</s> </>}{cost}</>}
        </button>
        {!bought && missing > 0 && <small className="nr-loss">{en ? `Need ${number(missing, en)} more` : `Faltam ${number(missing, en)}`}</small>}
        {!bought && warning && market.full === id && <small className="nr-loss" role="alert">{warning}</small>}
      </footer>
    </article>
  )
}

const itemLine = (item: Item, en: boolean) => [
  ...Object.entries(item.stats).map(([stat, value]) => `${statName(stat as keyof ItemStats, en)} ${statPlus(stat as keyof ItemStats, value, en)}`),
  ...itemExtras(item, en),
].join(', ')
const slotLabel = (item: Item, en: boolean) => item.slot === 'acc' ? (en ? 'Accessory' : 'Acessório') : slotName(item.slot as EquipmentKey, en)

function Sold({ en }: { en: boolean }) {
  const gold = useUIStore(s => s.autoSoldGold)
  return gold > 0 ? <p className="nr-sold" role="status">{en ? `Auto-sell: +${number(gold, en)} gold` : `Venda automática: +${number(gold, en)} de ouro`}</p> : null
}

export function RoomMarket({ en }: { en: boolean }) {
  const xpToNext = useHeroStore(s => s.xpToNext)
  const market = useMarket()
  const [initial] = useState(marketStock)
  const offer = useMapStore(s => s.marketOffers[market.key]) ?? initial
  const { exitMarket } = useMapStore.getState(), { setSellMode } = useInventoryStore.getState()
  const common = (product: { id: string; price?: number }) => ({ en, market, id: product.id, base: product.price, bought: !!offer.boughtIds?.includes(product.id) })
  const { wordSand = [], wordBits = [] } = offer

  return <>
    <RoomHeader title={en ? 'Market' : 'Mercado'} badge={`${en ? 'Lv.' : 'Nv.'} ${market.tileLevel}`} />
    <Sold en={en} />
    <section>
      <h3>{en ? 'Consumables' : 'Consumíveis'}</h3>
      <div className="nr-offers">{offer.consumables.map(c => (
        <Offer key={c.id} {...common(c)} name={consumableName(c, en)} picture={<Picture name={effectPicture(c.effect)} />} rarity={c.rarity}
          facts={<Kind rarity={c.rarity} en={en} />} warning={en ? 'Consumable bag full!' : 'Bolsa de consumíveis cheia!'}>
          <p>{consumableLine(c, en, market.derived, xpToNext)}</p>
        </Offer>
      ))}</div>
    </section>
    <section>
      <h3>{en ? 'Equipment' : 'Equipamentos'}</h3>
      <div className="nr-offers">{offer.equipment.map(item => (
        <Offer key={item.id} {...common(item)} name={getItemDisplayName(item, en)} picture={<Picture name={item.slot} />} rarity={item.rarity}
          facts={<><Kind rarity={item.rarity} value={item.level} en={en} /><span>{slotLabel(item, en)}</span></>} warning={en ? 'Inventory full!' : 'Inventário cheio!'}>
          <p>{itemLine(item, en)}</p>
        </Offer>
      ))}</div>
    </section>
    {wordSand.length + wordBits.length > 0 && <section>
      <h3>{en ? 'Arcane resources' : 'Recursos arcanos'}</h3>
      <div className="nr-offers">
        {wordSand.map(bundle => <Offer key={bundle.id} {...common(bundle)} name={`${en ? 'Word Sand' : 'Areia de Palavra'} ×${number(bundle.amount, en)}`}
          picture={<i className="ng-sand" aria-hidden="true" />} facts={<span>{en ? 'Generates Word Bits and crafts spells' : 'Gera fragmentos e cria magias'}</span>} />)}
        {wordBits.map(bundle => <Offer key={bundle.id} {...common(bundle)} name={`${en ? 'Credits' : 'Créditos'} ×${bundle.amount}`}
          picture={<i className="ng-sand" data-bit aria-hidden="true" />} facts={<span>{en ? 'Generate Word Bits without Word Sand' : 'Geram fragmentos sem gastar areia'}</span>} />)}
      </div>
    </section>}
    <Actions>
      <Action onClick={() => {
        useUIStore.getState().pauseSceneAuto()
        setSellMode(true)
        useUIStore.getState().setActiveTab('equips')
      }}>{en ? 'Sell items' : 'Vender itens'}</Action>
      <Action strong onClick={() => { setSellMode(false); exitMarket() }}>{en ? 'Return to map' : 'Voltar ao mapa'}</Action>
    </Actions>
  </>
}

const TURN: Record<Direction, number> = { N: 0, E: 90, S: 180, W: 270 }
const CARDINAL_PT: Record<Direction, string> = { N: 'N', E: 'L', S: 'S', W: 'O' }

function shapeName(exits: Direction[], en: boolean) {
  if (exits.length === 4) return en ? 'Crossroads' : 'Cruzamento'
  if (exits.length === 3) return en ? 'T-junction' : 'Junção em T'
  if (exits.length === 1) return en ? 'Dead end' : 'Ponta'
  return Math.abs(TURN[exits[0]] - TURN[exits[1]]) === 180 ? (en ? 'Straight' : 'Reta') : en ? 'Bend' : 'Curva'
}

export function RoomTileMarket({ en }: { en: boolean }) {
  const market = useMarket()
  const deck = useMapStore(s => s.deck.length)
  const [initial] = useState(tileStock)
  const offer = useMapStore(s => s.tileMarketOffers[market.key]) ?? initial
  return <>
    <RoomHeader title={en ? 'Tile market' : 'Mercado de peças'} badge={`${en ? 'Lv.' : 'Nv.'} ${market.tileLevel}`} />
    <Sold en={en} />
    <div className="nr-deck"><b>Deck {deck}/{getMaxDeck(market.derived.vision)}</b>
      <span>{en ? 'Purchases can exceed the limit.' : 'Compras podem ultrapassar o limite.'}</span></div>
    <div className="nr-offers">{offer.tiles.map(tile => {
      const exits = tile.connections, count = exits.length
      return (
        <Offer key={tile.id} en={en} market={market} id={tile.id} base={tileMarketPrice(tile)} bought={!!offer.boughtIds?.includes(tile.id)}
          name={shapeName(exits, en)}
          picture={<div className="nr-tile" aria-hidden="true"><TileTerrain tile={tile} dungeon={false} decorate /><div className="ii-map-symbols"><TileLevel level={tile.level} /></div></div>}
          facts={<><span>{level(tile.level, en)}</span><span>{count} {en ? `exit${count === 1 ? '' : 's'}` : `saída${count === 1 ? '' : 's'}`}</span></>}>
          <p className="nr-exits">{exits.map(exit => <span key={exit}><ArrowUp size={16} style={{ rotate: `${TURN[exit]}deg` }} aria-hidden="true" />{en ? exit : CARDINAL_PT[exit]}</span>)}</p>
        </Offer>
      )
    })}</div>
    <Actions><Action strong onClick={useMapStore.getState().exitMarket}>{en ? 'Return to map' : 'Voltar ao mapa'}</Action></Actions>
  </>
}
