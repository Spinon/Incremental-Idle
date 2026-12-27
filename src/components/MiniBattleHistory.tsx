import { useState } from 'react'
import { ChartColumn, ChevronDown, List, Skull } from 'lucide-react'
import { FOREST_MONSTER_MAP, monsterName } from '../data/monsters'
import { useBattleStore, type LogEntry, type Unit } from '../store/battleStore'

type View = 'combat' | 'deaths' | 'stats'

export default function MiniBattleHistory({ en, log, player, enemy }: {
  en: boolean; log: LogEntry[]; player: Unit; enemy: Unit
}) {
  const [view, setView] = useState<View | null>('combat')
  const deaths = useBattleStore(s => s.deathHistory)
  const level = en ? 'Lv.' : 'Nv.'
  const number = new Intl.NumberFormat(en ? 'en-US' : 'pt-BR', { maximumFractionDigits: 2 })
  const unitName = (name: string) => {
    if (name === player.name) return name === 'Hero' ? (en ? 'Adventurer' : 'Aventureiro') : name
    if (name === enemy.name) return (en ? enemy.nameEn : enemy.namePt) ?? name
    return name
  }
  const tabs = [
    ['combat', List, en ? 'Combat' : 'Combate'],
    ['deaths', Skull, en ? 'Deaths' : 'Mortes'],
    ['stats', ChartColumn, en ? 'Stats' : 'Estatísticas'],
  ] as const
  const values = [
    [en ? 'Attack' : 'Ataque', number.format(enemy.atk)],
    [en ? 'Defense' : 'Defesa', number.format(enemy.def)],
    [en ? 'Max HP' : 'Vida máxima', number.format(enemy.maxHp)],
    [en ? 'Attack speed' : 'Velocidade de ataque', `${number.format(enemy.atkSpeed)}×`],
  ]

  return (
    <section className="mini-history" aria-label={en ? 'Battle history' : 'Histórico de batalha'}>
      <div className="mini-history-bar">
        {tabs.map(([id, Icon, label]) => (
          <button key={id} type="button" aria-expanded={view === id} aria-controls="ii-mini-history-content"
            onClick={() => setView(view === id ? null : id)}>
            <Icon size={14} />{label}{id === 'deaths' && deaths.length > 0 && <b>{deaths.length}</b>}
          </button>
        ))}
        <button type="button" aria-expanded={view !== null} aria-controls="ii-mini-history-content"
          aria-label={view ? (en ? 'Collapse history' : 'Recolher histórico') : (en ? 'Expand history' : 'Expandir histórico')}
          onClick={() => setView(view ? null : 'combat')}><ChevronDown size={15} /></button>
      </div>
      <div id="ii-mini-history-content" className="mini-history-body" hidden={!view} tabIndex={0}
        role="region" aria-label={tabs.find(([id]) => id === view)?.[2]}>
        {view === 'combat' && (log.length ? (
          <ul>{log.map(({ attacker, defender, dmg, missed, blocked, spell, weaponEffect, isCrit }, i) => {
            const detail = spell ? (en ? spell.nameEn ?? spell.name : spell.name) : undefined
            const value = spell ? spell.value : dmg
            const result = missed ? (en ? 'Miss' : 'Esquivou')
              : blocked && !value ? (en ? 'Blocked' : 'Bloqueado')
              : value > 0 ? `${spell?.effectType === 'heal' ? '+' : '−'}${number.format(value)}` : ''
            return (
              <li key={i} title={`${unitName(attacker)} → ${unitName(defender)}`}>
                {spell && <span aria-hidden="true">{spell.icon}</span>}
                <span>{detail ?? unitName(attacker)} → {unitName(defender)}</span>
                {result && <strong data-kind={spell?.effectType === 'heal' ? 'heal' : defender === player.name ? 'hurt' : 'hit'}>
                  {isCrit && <span aria-label={en ? 'Critical' : 'Crítico'}>!</span>}{weaponEffect?.icon} {result}
                </strong>}
              </li>
            )
          })}</ul>
        ) : <p>{en ? 'Waiting for combat events.' : 'Aguardando eventos de combate.'}</p>)}
        {view === 'deaths' && (deaths.length ? (
          <ul>{deaths.map(death => {
            const template = FOREST_MONSTER_MAP.get(death.monsterType)
            const name = template ? monsterName(template, en) : death.monsterName
            return <li key={death.id}><span>{name} · {level} {death.monsterLevel}</span>
              <strong>{death.monsterHpRemaining}/{death.monsterMaxHp} HP</strong></li>
          })}</ul>
        ) : <p>{en ? 'No deaths recorded yet.' : 'Nenhuma morte registrada ainda.'}</p>)}
        {view === 'stats' && (enemy.monsterType ? (
          <dl aria-label={en ? 'Enemy attributes' : 'Atributos do inimigo'}>
            {values.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
        ) : <p>{en ? 'No opponent.' : 'Sem oponente.'}</p>)}
      </div>
    </section>
  )
}
