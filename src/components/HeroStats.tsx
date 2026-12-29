import { useState } from 'react'
import { Heart, Shield, Sword } from 'lucide-react'
import { getDerivedStats } from '../formulas/derived'
import type { useHeroStats } from '../lib/heroDerived'
import type { Attributes, DerivedStats } from '../types/hero'
import { STAT_GROUPS, formatStat, type StatGroup } from './heroStatList'

type Props = {
  stats: ReturnType<typeof useHeroStats>
  sources: string[]
  en: boolean
  level: number
  attributes: Attributes
  number: (value: number) => string
}

export default function HeroStats({ stats, sources, en, level, attributes, number }: Props) {
  const [group, setGroup] = useState<StatGroup>('combat')
  const { baseDerived, withParty, equipped, armed, derived } = stats
  const initial = getDerivedStats(attributes)
  const format = (key: Parameters<typeof formatStat>[0], source: DerivedStats) => formatStat(key, source, number)

  return (
    <section className="ih-stats">
      <div>
        <div className="ih-groups" role="group" aria-label={en ? 'Stats' : 'Estatísticas'}>
          {(Object.keys(STAT_GROUPS) as StatGroup[]).map(id => {
            const [Icon, ptLabel, enLabel] = STAT_GROUPS[id]
            return (
              <button type="button" key={id} aria-pressed={id === group} onClick={() => setGroup(id)}>
                <Icon />{en ? enLabel : ptLabel}
              </button>
            )
          })}
        </div>
        <table aria-label={STAT_GROUPS[group][en ? 2 : 1]}>
          <thead><tr><th>{en ? 'Stat' : 'Estatística'}</th><th>Base</th><th>Total</th></tr></thead>
          <tbody>
            {STAT_GROUPS[group][3].map(([key, ptLabel, enLabel, Icon]) => {
              const values = [baseDerived, withParty, equipped, armed, derived].map(source => format(key, source))
              const title = values.map((value, index) => sources[index] + ': ' + value).join('\n')
              return (
                <tr key={key} title={title}>
                  <th scope="row">{Icon && <Icon className={'ih-' + key} />}{en ? enLabel : ptLabel}
                    {Icon && key !== 'maxSpeed' && (
                      <span className={'ih-meter ih-' + key} aria-hidden="true">
                        <span style={{ width: derived[key] * 200 + '%' }} />
                        <i style={{ left: baseDerived[key] * 200 + '%' }} />
                      </span>
                    )}
                  </th>
                  <td>{values[0]}</td>
                  <td className={values[0] !== values[4] ? 'ih-modified' : undefined}>{values[4]}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="ih-notes">
        <p>{group === 'resist'
          ? (en ? 'Each resistance caps at 50%. The marker shows the base value.' : 'Cada resistência tem limite de 50%. O traço vertical indica o valor de base.')
          : (en ? 'Totals include equipment, party and active effects.' : 'O total inclui equipamentos, grupo e efeitos ativos.')}</p>
        <div className="ih-bonus">
          <h4>{en ? `Level ${level} bonuses` : `Bônus do nível ${level}`}</h4>
          {([['atk', Sword, en ? 'ATK' : 'ATQ'], ['def', Shield, 'DEF'], ['maxHp', Heart, en ? 'HP' : 'Vida']] as const)
            .map(([key, Icon, label]) => (
              <span key={key}><Icon />{label} <strong>+{number(baseDerived[key] - initial[key])}</strong></span>
            ))}
        </div>
      </div>
    </section>
  )
}
