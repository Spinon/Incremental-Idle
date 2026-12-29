import type { ReactNode } from 'react'
import { Check, Coins, Map } from 'lucide-react'
import { marketPrice } from '../modules/hero/stats'
import { useSettingsStore } from '../store/settingsStore'
import { ExitClock } from './InteriorScene'

interface OfferProps {
  title: string
  icon: ReactNode
  rarity?: string
  children: ReactNode
  gold: number
  base?: number
  efficiency: number
  bought: boolean
  onBuy(): void
}

export function Offer({ title, icon, rarity, children, gold, base, efficiency, bought, onBuy }: OfferProps) {
  const en = useSettingsStore(s => s.lang === 'en')
  const price = base ? marketPrice(base, efficiency) : null
  const format = (value: number) => value.toLocaleString(en ? 'en-US' : 'pt-BR')
  const missing = price === null ? 0 : price - gold
  return (
    <article className="ii-offer" data-rarity={rarity} aria-label={title}>
      <div className="ii-icon" aria-hidden="true">{icon}</div>
      <div className="ii-item">
        <h4>{title}</h4>
        {children}
      </div>
      <div className="ii-price">
        {price !== null && <strong>
          <Coins />{format(price)}
          {base && price < base && <del title={en ? 'Before Charisma discount' : 'Antes do desconto de Carisma'}>{format(base)}</del>}
        </strong>}
        <button type="button" disabled={bought || price === null || missing > 0}
          className={bought ? 'ii-bought' : 'ii-primary'} onClick={onBuy}>
          {bought ? <><Check />{en ? 'Bought' : 'Comprado'}</> : (en ? 'Buy' : 'Comprar')}
        </button>
        {!bought && missing > 0 && <small className="ii-error">
          {en ? `Need ${format(missing)} more` : `Faltam ${format(missing)}`}
        </small>}
      </div>
    </article>
  )
}

export function MarketFooter({ leave, sell }: { leave(): void; sell?(): void }) {
  const en = useSettingsStore(s => s.lang === 'en')
  return <div className="ii-footer">
    <ExitClock kind="market" />
    <div className="ii-actions">
      {sell && <button type="button" className="ii-outline" onClick={sell}>
        <Coins />{en ? 'Sell Items' : 'Vender itens'}
      </button>}
      <button type="button" onClick={leave}><Map />{en ? 'Return to Map' : 'Voltar ao mapa'}</button>
    </div>
  </div>
}
