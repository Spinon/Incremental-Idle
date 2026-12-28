import { lazy, Suspense, useRef, useState } from 'react'
import { ChevronRight, Coins, Footprints, Shield, Sword, Ticket, X } from 'lucide-react'
import { useT } from '../i18n/useT'
import { useHeroStats } from '../lib/heroDerived'
import { attributeRefundCost } from '../modules/hero/attributes'
import { useHeroStore } from '../store/heroStore'
import { useMapStore } from '../store/mapStore'
import { ACHIEVEMENTS } from '../data/achievements'
import { useSettingsStore } from '../store/settingsStore'
import { useUIStore } from '../store/uiStore'
import { NOVA } from '../lib/nova'
import type { Attributes } from '../types/hero'
import HeroAttributes, { HeroPresets } from './HeroAttributes'
import './HeroPanel.css'

const HeroStats = lazy(() => import('./HeroStats'))

type Attribute = keyof Attributes

export default function HeroPanel({ sheet = false }: { sheet?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  const [showStats, setShowStats] = useState(false)
  const t = useT()
  const en = useSettingsStore(s => s.lang) === 'en'
  const storedName = useHeroStore(s => s.name)
  const titleId = useMapStore(s => s.cycle.cosmetics.title)
  const title = ACHIEVEMENTS.find(a => a.id === titleId)?.title?.[en ? 'en' : 'pt']
  const name = storedName === 'Hero' ? (en ? 'Adventurer' : 'Aventureiro') : storedName
  const level = useHeroStore(s => s.level)
  const gold = useHeroStore(s => s.gold)
  const free = useHeroStore(s => s.freePoints)
  const credits = useHeroStore(s => s.attributeRefundCredits)
  const paid = useHeroStore(s => s.paidRefunds)
  const attributes = useHeroStore(s => s.attributes)
  const stats = useHeroStats()
  const { baseDerived, withParty, equipped, armed, derived } = stats
  const locale = en ? 'en-US' : 'pt-BR'
  const number = (value: number) => value.toLocaleString(locale, { maximumFractionDigits: 2 })
  const cost = attributeRefundCost(paid, level)
  const canPay = credits > 0 || gold >= cost
  const points = en ? `${free} free point${free === 1 ? '' : 's'}` : `${free} ponto${free === 1 ? ' livre' : 's livres'}`
  const refundLabel = en ? 'Refund 1 point' : 'Recuperar 1 ponto'
  const price = credits > 0
    ? <><Ticket />{credits} {en ? (credits === 1 ? 'credit' : 'credits') : (credits === 1 ? 'crédito' : 'créditos')}</>
    : <><Coins />{number(cost)} {en ? 'gold' : 'ouro'}</>

  function refundTitle(key: Attribute) {
    const label = t.attrNames[key]
    if (!attributes[key]) return en ? `No points in ${label}` : `Sem pontos em ${label}`
    if (credits > 0) return en ? `Refund ${label} using a free credit` : `Recuperar ponto de ${label} usando um crédito`
    return en ? `Refund ${label} for ${cost} gold` : `Recuperar ponto de ${label} por ${cost} de ouro`
  }

  function openTitles() {
    const ui = useUIStore.getState()
    ui.setActiveTab('achievements')
    ui.setAchievementView('titles')
  }

  const identity = (
    <div className="ih-identity">
      <span className="ih-portrait" aria-hidden="true" />
      <div>
        <h2 title={name}>{name}</h2>
        {__UI_NOVA__ && NOVA
          ? <button type="button" className="ih-title" onClick={openTitles}>{title ?? (en ? 'No title' : 'Sem título')}</button>
          : title && <strong className="ih-title" title={title}>{title}</strong>}
        <span>{t.level} {level}</span>
        <span className="ih-gold"><Coins />{number(gold)}</span>
      </div>
    </div>
  )
  const sources = en ? ['Base', 'Party', 'Equipment', 'Weapons', 'Buffs'] : ['Base', 'Grupo', 'Equipamento', 'Armas', 'Efeitos']
  const summary = (
    <div className="ih-summary">
      {([
        ['atk', en ? 'ATK' : 'ATQ', Sword],
        ['def', 'DEF', Shield],
        ['attackSpeed', en ? 'SPD' : 'VEL', Footprints],
      ] as const).map(([key, label, Icon]) => (
        <div key={key} title={[baseDerived, withParty, equipped, armed, derived].map((s, i) =>
          sources[i] + ': ' + number(s[key])).join('\n')}>
          <Icon /><span>{label}<strong>{number(derived[key])}</strong></span>
        </div>
      ))}
    </div>
  )
  const allocation = { stats, attributes, free, en, sources }
  const sheetLabel = en ? 'Full profile' : 'Ficha completa'
  const refundCost = <div className="ih-cost">{refundLabel}<strong>
    {credits > 0 && (en ? 'Free · ' : 'Grátis · ')}{price}
  </strong></div>

  const profile = <>
    <div className="ih-banner">
      {identity}
      {summary}
      {!sheet && <button type="button" aria-label={en ? 'Close' : 'Fechar'} onClick={() => dialog.current?.close()}><X /></button>}
    </div>
    <div className="ih-switch" role="group" aria-label={sheetLabel}>
      <button type="button" aria-pressed={!showStats} onClick={() => setShowStats(false)}>{t.attributes}</button>
      <button type="button" aria-pressed={showStats} onClick={() => setShowStats(true)}>{en ? 'Stats' : 'Estatísticas'}</button>
    </div>
    {(open || sheet) && (
      <div className="ih-body" data-stats={showStats}>
        <section className="ih-allocation">
          <div className="ih-head"><h3>{t.attributes}</h3><strong role="status">{points}</strong></div>
          {refundCost}
          <div className="ih-rows"><HeroAttributes {...allocation} recovery={{ canPay, title: refundTitle }} /></div>
          <HeroPresets free={free} />
        </section>
        <Suspense fallback={<span role="status">{en ? 'Loading…' : 'Carregando…'}</span>}>
          <HeroStats stats={stats} sources={sources} en={en} level={level} attributes={attributes} number={number} />
        </Suspense>
      </div>
    )}
  </>
  if (sheet) return <div id="hero-panel" className="ih-sheet" tabIndex={-1}>{profile}</div>

  return (
    <div id="hero-panel" tabIndex={-1}>
      <div className="ih-compact">
        {identity}
        {summary}
        <div className="ih-quick">
          <div className="ih-head"><h3>{t.attributes}</h3><strong>{points}</strong></div>
          <HeroAttributes {...allocation} />
        </div>
        {refundCost}
        <button id="ii-open-hero" type="button" aria-haspopup="dialog" aria-controls="ii-hero-sheet"
          onClick={() => { setShowStats(false); setOpen(true); dialog.current?.showModal() }}>
          <span>{sheetLabel}</span><span>{t.attributes} +{free}</span><ChevronRight />
        </button>
      </div>

      <dialog id="ii-hero-sheet" ref={dialog} aria-label={sheetLabel} onClose={() => setOpen(false)}>
        {profile}
      </dialog>
    </div>
  )
}
