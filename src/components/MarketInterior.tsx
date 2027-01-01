import { scaledLine } from '../modules/loot/consumableScale'
import { Coins, FlaskConical, Store } from 'lucide-react'
import art from '../assets/interiors/market.webp'
import { InteriorScene, rarityLabel } from './InteriorScene'
import { MarketFooter, Offer } from './InteriorMarket'
import { AccIcon, ChestIcon, FeetIcon, GlovesIcon, HeadIcon, LegsIcon, ShoulderIcon } from './icons/EquipIcons'
import { marketStock } from '../lib/visitMarket'
import { buyMarketProduct } from '../lib/marketPurchase'
import { useHeroStats } from '../lib/heroDerived'
import { useState } from 'react'
import { useMapStore, gridKey } from '../store/mapStore'
import { useInventoryStore } from '../store/inventoryStore'
import { useHeroStore } from '../store/heroStore'
import { useSettingsStore } from '../store/settingsStore'
import { useUIStore } from '../store/uiStore'
import { ATTR_LABEL_PT, ATTR_LABEL_EN, getItemDisplayName } from '../formulas/items'
import { MarketSpriteIcon } from './icons/ArcaneIcons'
import type { Item, Consumable, ItemStats, MarketOffer } from '../types/item'

const equipmentIcons = {
  head: HeadIcon, shoulder: ShoulderIcon, chest: ChestIcon, gloves: GlovesIcon,
  legs: LegsIcon, feet: FeetIcon, acc: AccIcon,
}

function consumableDesc(c: Consumable, isEn: boolean): string {
  switch (c.effect) {
    case 'stamina':
      return isEn
        ? `Restore ${Math.round(c.magnitude * 100)}% Stamina`
        : `Restaura ${Math.round(c.magnitude * 100)}% de Stamina`
    case 'mana':
      return isEn
        ? `Restore ${Math.round(c.magnitude * 100)}% Mana`
        : `Restaura ${Math.round(c.magnitude * 100)}% de Mana`
    case 'skip':
      return isEn
        ? `+${c.magnitude} Skip Charge${c.magnitude > 1 ? 's' : ''}`
        : `+${c.magnitude} carga${c.magnitude > 1 ? 's' : ''} de Pular`
    case 'xp':
      return `+${Math.round(c.magnitude)} XP`
    case 'resetAttrs':
      return isEn
        ? `+${Math.round(c.magnitude)} free attribute refund${Math.round(c.magnitude) !== 1 ? 's' : ''}`
        : `+${Math.round(c.magnitude)} ${Math.round(c.magnitude) === 1 ? 'recuperação' : 'recuperações'} de atributo grátis`
    case 'normalizeTile':
      return isEn ? 'Sets a map or deck tile to hero level' : 'Iguala uma peça do mapa ou deck ao nível do herói'
    case 'shield':
      return `${isEn ? 'Shield' : 'Escudo'} ${Math.round(c.magnitude)}`
    case 'statBuff':
      return formatConsumableBuff(c, isEn)
    case 'physicalDamage':
      return `${Math.round(c.magnitude)} ${isEn ? 'physical damage' : 'dano físico'}`
    case 'enemyDebuff':
      return `${isEn ? 'Weakens enemy' : 'Enfraquece inimigo'} (${c.durationTurns ?? 2} ${isEn ? 'turns' : 'turnos'})`
  }
}

const PERCENT_CONSUMABLE_STATS = new Set<keyof ItemStats>(['atkSpeed', 'moveSpeed', 'dropChance', 'goldMult', 'xpBonus'])

function formatConsumableStatValue(stat: keyof ItemStats | undefined, value: number): string {
  if (stat && PERCENT_CONSUMABLE_STATS.has(stat)) {
    return `+${(value * 100).toFixed(1).replace(/\.0$/, '')}%`
  }
  return `+${Math.round(value)}`
}

function formatConsumableBuff(c: Consumable, isEn: boolean): string {
  const labels: Partial<Record<keyof ItemStats, [string, string]>> = {
    atk: ['ATK', 'ATK'],
    def: ['DEF', 'DEF'],
    atkSpeed: ['Vel.Atk', 'AtkSpd'],
    magicDamage: ['Mágico', 'Magic'],
    dropChance: ['Drop', 'Drop'],
    xpBonus: ['Bônus XP', 'XP Bonus'],
  }
  const stat = c.stat
  const statLabel = stat ? labels[stat]?.[isEn ? 1 : 0] ?? stat : (isEn ? 'stat' : 'atributo')
  const duration = c.durationTurns ?? 1
  const durationUnit = c.durationUnit ?? (c.stat === 'xpBonus' ? 'turn' : 'battle')
  const unit = durationUnit === 'turn'
    ? (isEn ? `turn${duration === 1 ? '' : 's'}` : `turno${duration === 1 ? '' : 's'}`)
    : (isEn ? `battle${duration === 1 ? '' : 's'}` : `combate${duration === 1 ? '' : 's'}`)
  return `${formatConsumableStatValue(stat, c.magnitude)} ${statLabel} (${duration} ${unit})`
}

// ─── Equipment stat summary (brief) ──────────────────────────────────────────

const PERCENT_ITEM_STATS = new Set([
  'atkSpeed', 'moveSpeed', 'dropChance', 'goldMult', 'xpBonus',
  'critChance', 'accuracy', 'resIgnea', 'resGlacial', 'resSombria', 'resVital',
])

function formatMarketStat(key: string, value: number): string {
  if (PERCENT_ITEM_STATS.has(key)) {
    return `+${(value * 100).toFixed(1).replace(/\.0$/, '')}%`
  }
  return `+${Math.round(value)}`
}

function itemStatLine(item: Item, isEn: boolean): string {
  const LABELS: Record<string, [string, string]> = {
    atk: ['ATK', 'ATK'], def: ['DEF', 'DEF'], hp: ['HP', 'HP'],
    atkSpeed: ['Vel.Atk', 'AtkSpd'], magicDamage: ['Mágico', 'Magic'],
    vision: ['Visão', 'Vision'], moveSpeed: ['Mov', 'Move'],
    dropChance: ['Drop', 'Drop'], goldMult: ['Ouro', 'Gold'], xpBonus: ['XP+', 'XP+'],
    critChance: ['Crít', 'Crit'], accuracy: ['Prec', 'Acc'],
    resIgnea: ['R.Íg', 'F.Res'], resGlacial: ['R.Gl', 'I.Res'],
    resSombria: ['R.So', 'S.Res'], resVital: ['R.Vi', 'V.Res'],
  }
  const parts = Object.entries(item.stats).map(([k, v]) => {
    const lbl = LABELS[k]?.[isEn ? 1 : 0] ?? k
    const val = typeof v === 'number'
      ? formatMarketStat(k, v)
      : String(v)
    return `${lbl} ${val}`
  })
  // Set bonus suffix
  if (item.setBonus) {
    const lbl = LABELS[item.setBonus.stat]?.[isEn ? 1 : 0] ?? item.setBonus.stat
    const val = formatMarketStat(item.setBonus.stat, item.setBonus.value)
    parts.push(`◆${lbl} ${val}/${isEn ? 'set' : 'conj'}`)
  }
  // Attr bonus suffix
  if (item.attrBonus) {
    for (const [k, v] of Object.entries(item.attrBonus)) {
      const lbl = isEn ? ATTR_LABEL_EN[k as keyof typeof ATTR_LABEL_EN] : ATTR_LABEL_PT[k as keyof typeof ATTR_LABEL_PT]
      parts.push(`★${lbl} +${v}`)
    }
  }
  return parts.join('  ')
}

const SLOT_NAME_PT: Record<string, string> = {
  head: 'Cabeça', shoulder: 'Ombro', chest: 'Peitoral',
  gloves: 'Luvas', legs: 'Pernas', feet: 'Pés', acc: 'Acessório',
}
const SLOT_NAME_EN: Record<string, string> = {
  head: 'Head', shoulder: 'Shoulder', chest: 'Chest',
  gloves: 'Gloves', legs: 'Legs', feet: 'Feet', acc: 'Accessory',
}

export default function MarketInterior() {
  const exitMarket   = useMapStore(s => s.exitMarket)
  const setSellMode  = useInventoryStore(s => s.setSellMode)
  const lang       = useSettingsStore(s => s.lang)
  const isEn       = lang === 'en'
  const pauseSceneAuto = useUIStore(s => s.pauseSceneAuto)
  const setActiveTab = useUIStore(s => s.setActiveTab)

  function leaveMarket() {
    setSellMode(false)
    exitMarket()
  }

  // Tile level and position — shop is generated at the tile's level
  const marketPos = useMapStore(s => s.playerPos)
  const marketKey = gridKey(marketPos.x, marketPos.y)
  const tileLevel = useMapStore(s =>
    s.grid[marketKey]?.level ?? 1
  )

  const gold      = useHeroStore(s => s.gold)
  const savedOffer    = useMapStore(s => s.marketOffers[marketKey])

  // Carisma-based market discount: prices divided by goldEfficiency
  const xpToNext = useHeroStore(s => s.xpToNext)
  const { derived } = useHeroStats()

  // Use the saved offer for this tile, or generate one on first visit.
  // This prevents refresh-to-reroll exploits — the same shop persists
  // until the player starts a new journey.
  const [initial] = useState<MarketOffer>(marketStock)
  const offer = savedOffer ?? initial
  const wordSandOffers = offer.wordSand ?? []
  const wordBitOffers = offer.wordBits ?? []
  const bought = new Set(offer.boughtIds)
  const soldGold = useUIStore(s => s.autoSoldGold)

  // Feedback for failed buys (inventory full)
  const [failId, setFailId]    = useState<string | null>(null)

  function showFail(id: string) {
    setFailId(id)
    setTimeout(() => setFailId(f => f === id ? null : f), 1400)
  }

  function buy(id: string) {
    pauseSceneAuto()
    if (buyMarketProduct(marketKey, id) === 'full') showFail(id)
  }

  const level = isEn ? 'Lv.' : 'Nv.'
  const purchase = ({ id, price }: { id: string; price?: number }) => ({
    gold, base: price, bought: bought.has(id), efficiency: derived.goldEfficiency, onBuy: () => buy(id),
  })

  return (
    <InteriorScene id="market-panel" art={art} variant="ii-market" timed
      badge={<><Store />{isEn ? 'Market' : 'Mercado'} · {level} {tileLevel}</>}>
      {soldGold > 0 && <strong className="ii-notice" role="status">
        <Coins />{isEn ? 'Auto-sell' : 'Venda automática'}: +{soldGold.toLocaleString(isEn ? 'en-US' : 'pt-BR')}
      </strong>}
      <div className="ii-stock" tabIndex={0} role="region" aria-label={isEn ? 'Offers' : 'Ofertas'}>
        <h3>{isEn ? 'Consumables' : 'Consumíveis'}</h3>
        {offer.consumables.map(c =>
          <Offer key={c.id} title={isEn ? c.nameEn : c.name} icon={<FlaskConical fill="currentColor" fillOpacity={.3} />} rarity={c.rarity} {...purchase(c)}>
            <strong>{rarityLabel(c.rarity, isEn)}</strong>
            <p>{scaledLine(c, isEn, derived, xpToNext) ?? consumableDesc(c, isEn)}</p>
            {failId === c.id && <b className="ii-error" role="alert">
              {isEn ? 'Consumable bag full!' : 'Bolsa de consumíveis cheia!'}
            </b>}
          </Offer>)}
        <h3>{isEn ? 'Equipment' : 'Equipamentos'}</h3>
        {offer.equipment.map(item => {
          const Icon = equipmentIcons[item.slot]
          return <Offer key={item.id} title={getItemDisplayName(item, isEn)} icon={<Icon size={30} />}
            rarity={item.rarity} {...purchase(item)}>
            <strong>{rarityLabel(item.rarity, isEn)} · {isEn ? SLOT_NAME_EN[item.slot] : SLOT_NAME_PT[item.slot]} · {level} {item.level}</strong>
            <p>{itemStatLine(item, isEn)}</p>
            {failId === item.id && <b className="ii-error" role="alert">
              {isEn ? 'Inventory full!' : 'Inventário cheio!'}
            </b>}
          </Offer>
        })}
        {(wordSandOffers.length > 0 || wordBitOffers.length > 0) &&
          <h3>{isEn ? 'Arcane Resources' : 'Recursos arcanos'}</h3>}
        {wordSandOffers.map(bundle =>
          <Offer key={bundle.id} {...purchase(bundle)} title={`${isEn ? 'Word Sand' : 'Areia de Palavra'} ×${bundle.amount}`}
            icon={<MarketSpriteIcon name="wordSand" />} rarity="sand">
            <strong>{isEn ? 'Arcane resource' : 'Recurso arcano'}</strong>
            <p>{isEn ? 'Generate Word Bits and craft spells' : 'Gera fragmentos e cria magias'}</p>
          </Offer>)}
        {wordBitOffers.map(bundle =>
          <Offer key={bundle.id} {...purchase(bundle)} title={`${isEn ? 'Credits' : 'Créditos'} ×${bundle.amount}`}
            icon={<MarketSpriteIcon name="wordBit" />} rarity="credits">
            <strong>{isEn ? 'Word Bit generation' : 'Geração de fragmentos'}</strong>
            <p>{isEn ? 'Generate Word Bits without Word Sand' : 'Gere fragmentos sem gastar areia'}</p>
          </Offer>)}
      </div>
      <MarketFooter leave={leaveMarket} sell={() => { pauseSceneAuto(); setSellMode(true); setActiveTab('equips') }} />
    </InteriorScene>
  )
}
