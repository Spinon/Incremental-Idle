import { Fragment, useState, type ReactNode } from 'react'
import { ATTRIBUTE_HINTS } from '../components/heroAttributeList'
import { STAT_GROUPS, formatStat, type StatGroup } from '../components/heroStatList'
import { ACHIEVEMENTS } from '../data/achievements'
import { getDerivedStats } from '../formulas/derived'
import { useT } from '../i18n/useT'
import { useHeroStats } from '../lib/heroDerived'
import { ATTRIBUTE_KEYS, attributeRefundCost } from '../modules/hero/attributes'
import { useHeroStore } from '../store/heroStore'
import { useMapStore } from '../store/mapStore'
import { useUIStore } from '../store/uiStore'
import type { Attributes } from '../types/hero'
import './grimoire.css'
import './hero.css'

const MAIN = [['atk', 'Ataque', 'Attack'], ['def', 'Defesa', 'Defense'], ['attackSpeed', 'Velocidade', 'Speed']] as const
const GUIDE = [['combat', 'Combatente', 'Fighter'], ['explorer', 'Explorador', 'Explorer'], ['mage', 'Mago', 'Mage'], ['even', 'Equilibrado', 'Balanced']] as const

function openTitles() {
  const ui = useUIStore.getState()
  ui.setActiveTab('achievements')
  ui.setAchievementView('titles')
}

/** Where a number comes from, opened by a tap instead of only by the mouse. */
function Sources({ parts, children }: { parts: [name: string, value: string | number][]; children?: ReactNode }) {
  return <p className="nh-sources">{children}{parts.map(([name, value]) => <span key={name}>{name} <b>{value}</b></span>)}</p>
}

export default function NovaHero({ en }: { en: boolean }) {
  const t = useT()
  const [showStats, setShowStats] = useState(false)
  const [group, setGroup] = useState<StatGroup>('combat')
  const [open, setOpen] = useState<string | null>(null)
  const storedName = useHeroStore(s => s.name)
  const level = useHeroStore(s => s.level)
  const gold = useHeroStore(s => s.gold)
  const free = useHeroStore(s => s.freePoints)
  const credits = useHeroStore(s => s.attributeRefundCredits)
  const paid = useHeroStore(s => s.paidRefunds)
  const attributes = useHeroStore(s => s.attributes)
  const { spendPoint, refundPoint, applyPreset, optimizePoints } = useHeroStore.getState()
  const titleId = useMapStore(s => s.cycle.cosmetics.title)
  const title = ACHIEVEMENTS.find(a => a.id === titleId)?.title?.[en ? 'en' : 'pt']
  const stats = useHeroStats()
  const { baseDerived, derived, partyAttributes, totalAttributes } = stats
  const layers = [baseDerived, stats.withParty, stats.equipped, stats.armed, derived]
  const names = en ? ['Base', 'Party', 'Equipment', 'Weapons', 'Effects'] : ['Base', 'Grupo', 'Equipamento', 'Armas', 'Efeitos']

  const number = (value: number) => value.toLocaleString(en ? 'en-US' : 'pt-BR', { maximumFractionDigits: 2 })
  const cost = attributeRefundCost(paid, level)
  const canPay = credits > 0 || gold >= cost
  const toggle = (id: string) => ({ 'aria-expanded': open === id, onClick: () => setOpen(open === id ? null : id) })

  function refundTitle(key: keyof Attributes) {
    const label = t.attrNames[key]
    if (!attributes[key]) return en ? `No points in ${label}` : `Sem pontos em ${label}`
    if (credits > 0) return en ? `Refund ${label} using a free credit` : `Recuperar ponto de ${label} usando um crédito`
    return en ? `Refund ${label} for ${number(cost)} gold` : `Recuperar ponto de ${label} por ${number(cost)} de ouro`
  }
  const points = !free ? (en ? 'No free points' : 'Sem pontos livres')
    : en ? `${free} free point${free === 1 ? '' : 's'}` : `${free} ponto${free === 1 ? ' livre' : 's livres'}`
  const price = credits > 0
    ? (en ? `free, ${credits} credit${credits === 1 ? '' : 's'}` : `grátis, ${credits} crédito${credits === 1 ? '' : 's'}`)
    : (en ? `${number(cost)} gold` : `${number(cost)} de ouro`)

  const initial = getDerivedStats(attributes)
  const bonus = (key: 'atk' | 'def' | 'maxHp') => `+${number(baseDerived[key] - initial[key])}`

  return (
    <section className="ng nh">
      <header>
        <h2>{storedName === 'Hero' ? (en ? 'Adventurer' : 'Aventureiro') : storedName}</h2>
        <button type="button" className="nh-title" title={en ? 'Open titles in the Journal' : 'Abrir os títulos no Diário'} onClick={openTitles}>
          {title ?? (en ? 'No title' : 'Sem título')}, {t.level.toLowerCase()} {level}</button>
      </header>

      <div className="nh-main">
        {MAIN.map(([key, pt, english]) => (
          <button key={key} type="button" {...toggle(key)}>{en ? english : pt} <b>{number(derived[key])}</b></button>
        ))}
      </div>
      {MAIN.map(([key]) => open === key && <Sources key={key} parts={layers.map((layer, i) => [names[i], number(layer[key])])} />)}

      <div className="ng-tabs" role="group" aria-label={en ? 'Hero sheet' : 'Ficha do herói'}>
        <button type="button" aria-pressed={!showStats} onClick={() => setShowStats(false)}>{t.attributes}</button>
        <button type="button" aria-pressed={showStats} onClick={() => setShowStats(true)}>{en ? 'Stats' : 'Estatísticas'}</button>
      </div>

      {!showStats ? <>
        <p className="nh-points"><b role="status">{points}</b><span>{en ? 'Refund 1 point' : 'Recuperar 1 ponto'}: {price}</span></p>
        <div className="nh-attributes">
          {ATTRIBUTE_KEYS.map(key => {
            const name = t.attrNames[key], extra = totalAttributes[key] - attributes[key]
            const [Icon, pt, english] = ATTRIBUTE_HINTS[key]
            return (
              <Fragment key={key}>
                <div className="nh-attribute" data-attribute={key}>
                  <button type="button" className="nh-what" {...toggle(key)}>
                    <Icon size={18} aria-hidden="true" /><b>{name}</b><small>{en ? english : pt}</small></button>
                  <button type="button" className="ng-button" disabled={!attributes[key] || !canPay}
                    title={refundTitle(key)} aria-label={refundTitle(key)} onClick={() => refundPoint(key)}>−</button>
                  <strong>{attributes[key]}{extra > 0.005 && <i>+{number(extra)}</i>}</strong>
                  <button type="button" className="ng-button" disabled={!free}
                    title={free ? t.addPoint(name) : t.noPoints} aria-label={t.addPoint(name)} onClick={() => spendPoint(key)}>+</button>
                </div>
                {open === key && <Sources parts={[
                  [names[0], attributes[key]], [names[1], `+${number(partyAttributes[key] - attributes[key])}`],
                  [names[2], `+${number(totalAttributes[key] - partyAttributes[key])}`], ['Total', number(totalAttributes[key])],
                ]}><em>{[...t.attrSmalls[key], ...t.attrBigs[key]].join(', ')}</em></Sources>}
              </Fragment>
            )
          })}
        </div>
        <div className="nh-guide" role="group" aria-label={en ? 'Spend all points' : 'Distribuir todos os pontos'}>
          <span>{en ? 'Spend all' : 'Distribuir'}</span>
          {GUIDE.map(([id, pt, english]) => (
            <button key={id} type="button" className="ng-button" disabled={!free}
              onClick={() => id === 'even' ? optimizePoints() : applyPreset(id)}>{en ? english : pt}</button>
          ))}
        </div>
      </> : <>
        <div className="nh-groups" role="group" aria-label={en ? 'Stats' : 'Estatísticas'}>
          {(Object.keys(STAT_GROUPS) as StatGroup[]).map(id => (
            <button key={id} type="button" aria-pressed={id === group} onClick={() => setGroup(id)}>{STAT_GROUPS[id][en ? 2 : 1]}</button>
          ))}
        </div>
        <table className="nh-table" aria-label={STAT_GROUPS[group][en ? 2 : 1]}>
          <thead><tr><th>{en ? 'Stat' : 'Estatística'}</th><th>Base</th><th>Total</th></tr></thead>
          <tbody>
            {STAT_GROUPS[group][3].map(([key, pt, english]) => {
              const values = layers.map(layer => formatStat(key, layer, number)), id = `stat-${key}`
              return (
                <Fragment key={key}>
                  <tr data-changed={values[0] !== values[4]}>
                    <th scope="row"><button type="button" {...toggle(id)}>{en ? english : pt}</button></th><td>{values[0]}</td><td>{values[4]}</td>
                  </tr>
                  {open === id && <tr><td colSpan={3}><Sources parts={values.map((value, i) => [names[i], value])} /></td></tr>}
                </Fragment>
              )
            })}
          </tbody>
        </table>
        <p>{group === 'resist'
          ? (en ? 'Each resistance is capped at 50%.' : 'Cada resistência tem limite de 50%.')
          : (en ? 'The total includes equipment, party and active effects.' : 'O total inclui equipamentos, grupo e efeitos ativos.')}{' '}
          {en ? `Level ${level} bonus: ${bonus('atk')} attack, ${bonus('def')} defense and ${bonus('maxHp')} HP.`
            : `Bônus do nível ${level}: ${bonus('atk')} de ataque, ${bonus('def')} de defesa e ${bonus('maxHp')} de vida.`}</p>
      </>}
    </section>
  )
}
