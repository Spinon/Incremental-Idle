import { killerOf } from '../components/defeat'
import type { LogEntry } from '../modules/fight/combat'
import { useBattleStore, type DefeatSnapshot } from '../store/battleStore'
import { useHeroStore } from '../store/heroStore'
import { useMapStore } from '../store/mapStore'
import { number } from './gearText'
import { Action, Actions, RoomHeader } from './RoomParts'

export default function RoomHome({ en }: { en: boolean }) {
  const { leaveScene, resetMap } = useMapStore.getState()
  const defeated = useMapStore(s => s.defeatPending)
  const stuck = useMapStore(s => s.stuckPending)
  const snapshot = useBattleStore(s => s.defeatSnapshot)
  const hero = useHeroStore(s => s.name)
  const over = defeated || stuck

  function startJourney() {
    useBattleStore.getState().reset()
    resetMap(useHeroStore.getState().level)
    leaveScene()
  }

  return <>
    {!over ? <>
      <RoomHeader title={en ? `Welcome home, ${hero}!` : `Bem-vindo, ${hero}!`} />
      <p className="nr-lead">{en ? 'Rest and plan your next journey.' : 'Descanse e planeje sua próxima jornada.'}</p>
      <Journey en={en} />
    </> : stuck ? <>
      <RoomHeader title={en ? 'Map blocked' : 'Mapa bloqueado'} />
      <p className="nr-lead">{en ? 'No space left to place new tiles.' : 'Não há espaço para novas peças no mapa.'}</p>
    </> : <Defeat snapshot={snapshot} hero={hero} en={en} />}
    <p>{en ? 'A new journey resets the map. You keep your inventory and equipment.'
      : 'Uma nova jornada reinicia o mapa. Você mantém o inventário e os equipamentos.'}</p>
    <Actions>
      {!over && <Action strong onClick={leaveScene}>{en ? 'Return to map' : 'Voltar ao mapa'}</Action>}
      <Action strong={over} onClick={startJourney}>{over ? (en ? 'Begin new journey' : 'Iniciar nova jornada') : en ? 'New journey' : 'Nova jornada'}</Action>
    </Actions>
  </>
}

function Journey({ en }: { en: boolean }) {
  const placed = useMapStore(s => s.dungeonRun ? null : Object.keys(s.grid).length)
  const { tilesExplored, victories } = useMapStore(s => s.cycle.journey)
  if (placed === null) return null
  return (
    <div className="nr-box nr-journey">
      <span>{en ? 'Tiles on map' : 'Peças no mapa'} <b>{number(placed, en)}</b></span>
      <span>{en ? 'Tiles explored' : 'Casas exploradas'} <b>{number(tilesExplored, en)}</b></span>
      <span>{en ? 'Victories' : 'Vitórias'} <b>{number(victories, en)}</b></span>
    </div>
  )
}

function Defeat({ snapshot, hero, en }: { snapshot: DefeatSnapshot | null; hero: string; en: boolean }) {
  const title = en ? 'Defeated' : 'Derrota'
  if (!snapshot) return <RoomHeader title={title} />
  const { enemy, rarity, label } = killerOf(snapshot, en), log = snapshot.log.slice(0, 12)
  return <>
    <RoomHeader title={title} />
    <p className="nr-lead">{en ? 'Defeated by' : 'Derrotado por'} <b className="nr-loss">{enemy}</b>
      {rarity !== 'normal' && <>, <b>{label}</b></>}, {en ? 'level' : 'nível'} {snapshot.killerLevel}</p>
    {log.length > 0 && (
      <section className="nr-box">
        <h3>{en ? 'Last battle' : 'Última batalha'}</h3>
        <ol>{log.map((entry, i) => <LogLine key={i} entry={entry} hero={hero} enemy={enemy} en={en} />)}</ol>
      </section>
    )}
  </>
}

function LogLine({ entry, hero, enemy, en }: { entry: LogEntry; hero: string; enemy: string; en: boolean }) {
  const { spell, weaponEffect } = entry
  const name = (value: string) => value === hero ? hero : enemy
  const amount = spell ? spell.value : entry.dmg
  const what = spell ? (en ? spell.nameEn ?? spell.name : spell.name) : null
  return (
    <li>
      <span>{name(entry.attacker)}{what && `, ${what}`}{!(spell && entry.attacker === entry.defender) && ` ${en ? 'on' : 'em'} ${name(entry.defender)}`}
        {weaponEffect && `, ${en ? weaponEffect.nameEn : weaponEffect.name}`}
        {entry.isCrit && <em> {en ? 'Critical' : 'Crítico'}</em>}
        {entry.blocked && !weaponEffect && <em> {en ? 'Blocked' : 'Bloqueado'}</em>}</span>
      <b className={!entry.missed && entry.defender === hero && spell?.effectType !== 'heal' ? 'nr-loss' : undefined}>
        {entry.missed ? (en ? 'Missed' : 'Errou') : amount > 0 ? `${spell?.effectType === 'heal' ? '+' : '−'}${number(amount, en)}` : ''}</b>
    </li>
  )
}
