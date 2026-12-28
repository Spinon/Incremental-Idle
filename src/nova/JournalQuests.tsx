import { useState, type CSSProperties, type ReactNode } from 'react'
import { BIOME_INFO } from '../data/biomes'
import { collectionDescription, collectionTarget, DIFFICULTY_LABEL_EN, DIFFICULTY_LABEL_PT } from '../formulas/quests'
import { useMapStore } from '../store/mapStore'
import { useQuestStore } from '../store/questStore'
import { useUIStore } from '../store/uiStore'
import type { Quest, QuestObjective, QuestRewards } from '../types/quest'
import { level, number } from './gearText'
import { Meter, Note } from './JournalParts'
import { mapTarget } from './mapTarget'
import { pictureStyle } from './pictures'

const placeOf = (goal: QuestObjective) => goal.type === 'collection' ? null
  : goal.type === 'extermination' ? { x: goal.centerX, y: goal.centerY } : { x: goal.targetX, y: goal.targetY }

function goalText(goal: QuestObjective, en: boolean) {
  const at = placeOf(goal), where = at && `(${at.x}, ${at.y})`
  switch (goal.type) {
    case 'escort': return en ? `Reach ${where}` : `Chegar em ${where}`
    case 'delivery': return en ? `Deliver to ${where}` : `Entregar em ${where}`
    case 'extermination': return en ? `Kill enemies near ${where}` : `Matar inimigos perto de ${where}`
    case 'bounty': return en ? `Defeat ${goal.targetNameEn} at ${where}` : `Derrotar ${goal.targetName} em ${where}`
    case 'collection': return collectionTarget(goal.monsterType, en)
  }
}
const countOf = (goal: QuestObjective) => goal.type === 'extermination' ? [goal.killed, goal.required]
  : goal.type === 'collection' ? [goal.collected, goal.required] : null

function Rewards({ rewards, en }: { rewards: QuestRewards; en: boolean }) {
  const { xp, gold, wordSand, wordBits, items, consumables } = rewards
  const reward = (picture: ReactNode, text: string, name: string) => (
    <span title={name}>{picture}<span className="sr-only">{name}: </span>{text}</span>
  )
  const item = (name: string) => <i className="nv-item" style={pictureStyle(name)} aria-hidden="true" />
  return (
    <div className="nj-rewards" role="group" aria-label={en ? 'Rewards' : 'Recompensas'}>
      {reward(item('xp'), `+${number(xp, en)} XP`, en ? 'Experience' : 'Experiência')}
      {reward(<i className="nv-icon" style={{ '--i': 16 } as CSSProperties} aria-hidden="true" />, `+${number(gold, en)}`, en ? 'Gold' : 'Ouro')}
      {!!wordSand && reward(<i className="ng-sand" aria-hidden="true" />, `+${number(wordSand, en)}`, en ? 'Word Sand' : 'Areia de Palavra')}
      {!!wordBits && reward(<i className="ng-sand" data-bit aria-hidden="true" />, `+${wordBits}`, en ? 'Word Bits' : 'Pedaços de Palavra')}
      {!!items?.length && reward(item('chest'), `${items.length}`, en ? 'Equipment' : 'Equipamentos')}
      {!!consumables?.length && reward(item('stamina'), `${consumables.length}`, en ? 'Consumables' : 'Consumíveis')}
    </div>
  )
}

function QuestEntry({ quest, en }: { quest: Quest; en: boolean }) {
  const { objective: goal, status, difficulty } = quest
  const biome = quest.biome ?? 'forest'
  const away = useMapStore(s => s.biome !== biome)
  const inDungeon = useMapStore(s => !!s.dungeonRun)
  const [refused, setRefused] = useState(false)
  const active = status === 'active', at = placeOf(goal), count = active && countOf(goal)
  const place = BIOME_INFO[biome].arena[en ? 'en' : 'pt']

  function showOnMap() {
    if (away || inDungeon) return setRefused(true)
    mapTarget.at = at
    useUIStore.getState().setActiveTab('map')
  }

  return (
    <article className="nj-entry" data-old={!active}>
      <Note of={goal.type} />
      <div>
        <b>{en ? quest.titleEn : quest.title}</b>
        <p className="nj-facts">
          <em data-difficulty={difficulty}>{(en ? DIFFICULTY_LABEL_EN : DIFFICULTY_LABEL_PT)[difficulty]}</em>
          <span>{level(quest.tileLevel, en)}</span>
          {active && away && at && <span>{place}</span>}
        </p>
      </div>
      {active ? at && <button type="button" className="ng-button" onClick={showOnMap}>{en ? 'Show on map' : 'Ver no mapa'}</button>
        : <Note of={status === 'completed' ? 'done' : 'failed'} />}
      {refused && (away || inDungeon) && <p role="status">{!away ? (en ? 'Leave the dungeon to see it on the map.' : 'Saia da masmorra para ver no mapa.')
        : en ? `This quest is in ${place}: go there to see it on the map.` : `Esta missão fica em ${place}: vá até lá para ver no mapa.`}</p>}
      <p className="nj-soft">{goal.type === 'collection' ? collectionDescription(goal.monsterType, goal.required, en)
        : en ? quest.descriptionEn : quest.description}</p>
      <p className="nj-goal">{active ? goalText(goal, en) : status === 'completed' ? (en ? 'Completed' : 'Concluída') : en ? 'Failed' : 'Falhou'}
        {count && <b>{count[0]}/{count[1]}</b>}</p>
      {count && <Meter value={count[0]} max={count[1]} label={goalText(goal, en)} />}
      <Rewards rewards={quest.rewards} en={en} />
    </article>
  )
}

export default function JournalQuests({ en }: { en: boolean }) {
  const quests = useQuestStore(s => s.quests)
  if (!quests.length) return <p className="ng-empty">{en ? 'No quests yet. Find quest boards on the map to get started.'
    : 'Nenhuma missão ainda. Encontre murais de missão no mapa para começar.'}</p>
  const groups = { active: ['Em andamento', 'Active'], completed: ['Concluídas', 'Completed'], failed: ['Falhas', 'Failed'] } as const
  return Object.entries(groups).map(([status, name]) => {
    const entries = quests.filter(quest => quest.status === status)
    return entries.length > 0 && (
      <section key={status} data-status={status}>
        <h3>{name[en ? 1 : 0]} <small>{entries.length}</small></h3>
        {entries.map(quest => <QuestEntry key={quest.id} quest={quest} en={en} />)}
      </section>
    )
  })
}
