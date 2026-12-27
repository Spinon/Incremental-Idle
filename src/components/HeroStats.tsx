import { useState } from 'react'
import { Flame, FlaskConical, Heart, Map, Moon, Shield, ShieldPlus, Snowflake, Sparkles, Sprout, Sword, Swords } from 'lucide-react'
import { getBaseSpeed, getDerivedStats } from '../formulas/derived'
import type { useHeroStats } from '../lib/heroDerived'
import type { Attributes, DerivedStats } from '../types/hero'

const groups = {
  combat: [Swords, 'Combate', 'Combat', [
    ['atk', 'Ataque', 'Attack'],
    ['def', 'Defesa', 'Defense'],
    ['maxHp', 'Vida máxima', 'Max HP'],
    ['attackSpeed', 'Velocidade de ataque', 'Attack speed'],
    ['dodgeChance', 'Esquiva', 'Dodge'],
    ['accuracy', 'Precisão', 'Accuracy'],
    ['critChance', 'Chance crítica', 'Critical chance'],
    ['critDamage', 'Dano crítico', 'Critical damage'],
    ['damageReduction', 'Redução de dano', 'Damage reduction'],
  ]],
  magic: [Sparkles, 'Magia', 'Magic', [
    ['magicDamage', 'Dano mágico', 'Magic damage'],
    ['healBonus', 'Eficácia de cura', 'Healing bonus'],
    ['maxMana', 'Mana máxima', 'Max mana'],
    ['manaRegen', 'Regeneração de mana', 'Mana regeneration'],
    ['manaEfficiency', 'Eficiência de mana', 'Mana efficiency'],
  ]],
  explore: [Map, 'Exploração', 'Exploration', [
    ['maxStamina', 'Stamina máxima', 'Max stamina'],
    ['staminaRegen', 'Regeneração de stamina', 'Stamina regeneration'],
    ['staminaEfficiency', 'Eficiência de stamina', 'Stamina efficiency'],
    ['moveSpeed', 'Movimento', 'Movement speed'],
    ['maxSpeed', 'Vel. máx. sustentável', 'Max sustainable speed'],
    ['vision', 'Visão', 'Vision'],
  ]],
  economy: [FlaskConical, 'Economia', 'Economy', [
    ['dropChance', 'Chance de itens', 'Drop rate'],
    ['goldEfficiency', 'Desconto em compras', 'Purchase discount'],
    ['goldMultiplier', 'Bônus de ouro', 'Gold bonus'],
    ['xpBonus', 'Bônus de XP', 'XP bonus'],
  ]],
  resist: [ShieldPlus, 'Resistências', 'Resistances', [
    ['resIgnea', 'Ígnea', 'Fire', Flame],
    ['resGlacial', 'Glacial', 'Cold', Snowflake],
    ['resSombria', 'Sombria', 'Dark', Moon],
    ['resVital', 'Vital', 'Bio', Sprout],
  ]],
} as const

type Group = keyof typeof groups
type Stat = keyof DerivedStats | 'maxSpeed'
type Props = {
  stats: ReturnType<typeof useHeroStats>
  sources: string[]
  en: boolean
  level: number
  attributes: Attributes
  number: (value: number) => string
}

export default function HeroStats({ stats, sources, en, level, attributes, number }: Props) {
  const [group, setGroup] = useState<Group>('combat')
  const { baseDerived, withParty, equipped, armed, derived } = stats
  const initial = getDerivedStats(attributes)
  const percent = (value: number) => number(value * 100) + '%'
  function format(key: Stat, source: DerivedStats) {
    if (key === 'maxSpeed') return getBaseSpeed(source) + '×'
    const value = source[key]
    switch (key) {
      case 'attackSpeed':
      case 'critDamage':
      case 'healBonus':
      case 'staminaEfficiency':
      case 'manaEfficiency':
      case 'moveSpeed':
      case 'goldMultiplier':
      case 'xpBonus':
        return (value >= 1 ? '+' : '') + percent(value - 1)
      case 'goldEfficiency':
        return percent(1 - 1 / value)
      case 'dodgeChance':
      case 'accuracy':
      case 'critChance':
      case 'damageReduction':
      case 'dropChance':
      case 'resIgnea':
      case 'resGlacial':
      case 'resSombria':
      case 'resVital':
        return percent(value)
      default:
        return number(value)
    }
  }

  return (
    <section className="ih-stats">
      <div>
        <div className="ih-groups" role="group" aria-label={en ? 'Stats' : 'Estatísticas'}>
          {(Object.keys(groups) as Group[]).map(id => {
            const [Icon, ptLabel, enLabel] = groups[id]
            return (
              <button type="button" key={id} aria-pressed={id === group} onClick={() => setGroup(id)}>
                <Icon />{en ? enLabel : ptLabel}
              </button>
            )
          })}
        </div>
        <table aria-label={groups[group][en ? 2 : 1]}>
          <thead><tr><th>{en ? 'Stat' : 'Estatística'}</th><th>Base</th><th>Total</th></tr></thead>
          <tbody>
            {groups[group][3].map(([key, ptLabel, enLabel, Icon]) => {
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
