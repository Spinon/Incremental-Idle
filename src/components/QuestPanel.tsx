import {
  Backpack, CircleCheck, CircleX, Coins, Crosshair, Flag, FlaskConical, Hourglass,
  MapPinned, Package, ScrollText, Shield, Star, Sword, Swords, Target, Ticket,
} from 'lucide-react'
import { BIOME_INFO } from '../data/biomes'
import { useMapStore } from '../store/mapStore'
import { useQuestStore } from '../store/questStore'
import { useSettingsStore } from '../store/settingsStore'
import { collectionDescription, collectionTarget, DIFFICULTY_LABEL_PT, DIFFICULTY_LABEL_EN } from '../formulas/quests'
import type { Quest, QuestObjective } from '../types/quest'
import './PartyQuestPanels.css'

const questIcons = {
  escort: Shield,
  delivery: Package,
  extermination: Swords,
  bounty: Crosshair,
  collection: Backpack,
}

function objectiveText(obj: QuestObjective, isEn: boolean): string {
  switch (obj.type) {
    case 'escort':
      return isEn
        ? `Reach (${obj.targetX},${obj.targetY})`
        : `Chegar em (${obj.targetX},${obj.targetY})`
    case 'delivery':
      return isEn
        ? `Deliver to (${obj.targetX},${obj.targetY})`
        : `Entregar em (${obj.targetX},${obj.targetY})`
    case 'extermination':
      return isEn
        ? `Kill ${obj.killed}/${obj.required} near (${obj.centerX},${obj.centerY})`
        : `Matar ${obj.killed}/${obj.required} perto de (${obj.centerX},${obj.centerY})`
    case 'bounty':
      return isEn
        ? `Defeat ${obj.targetNameEn} at (${obj.targetX},${obj.targetY})`
        : `Derrotar ${obj.targetName} em (${obj.targetX},${obj.targetY})`
    case 'collection':
      return `${collectionTarget(obj.monsterType, isEn)}: ${obj.collected}/${obj.required}`
  }
}

function objectiveProgress(obj: QuestObjective): { value: number; max: number } | null {
  if (obj.type === 'extermination') return { value: obj.killed, max: obj.required }
  if (obj.type === 'collection')    return { value: obj.collected, max: obj.required }
  return null
}

function QuestCard({ quest, isEn }: { quest: Quest; isEn: boolean }) {
  const difficulty = isEn ? DIFFICULTY_LABEL_EN : DIFFICULTY_LABEL_PT
  const progress = objectiveProgress(quest.objective)
  const { rewards, status } = quest
  const away = useMapStore(s => s.biome !== (quest.biome ?? 'forest'))
  const Icon = questIcons[quest.objective.type]
  const StateIcon = status === 'completed' ? CircleCheck : status === 'failed' ? CircleX : Target
  const objective = status === 'completed' ? (isEn ? 'Completed' : 'Concluída')
    : status === 'failed' ? (isEn ? 'Failed' : 'Falhou')
    : objectiveText(quest.objective, isEn)
      + (away && quest.objective.type !== 'collection' ? ` · ${BIOME_INFO[quest.biome ?? 'forest'].arena[isEn ? 'en' : 'pt']}` : '')

  return (
    <article className="quest-entry" data-kind={quest.objective.type}>
      <div className="quest-heading">
        <span className="quest-emblem"><Icon aria-hidden size={21} /></span>
        <h4>{isEn ? quest.titleEn : quest.title}</h4>
        <div className="quest-rating">
          <strong data-difficulty={quest.difficulty}>{difficulty[quest.difficulty]}</strong>
          <span>{isEn ? 'Lv.' : 'Nv.'} {quest.tileLevel}</span>
        </div>
        <p>{quest.objective.type === 'collection'
          ? collectionDescription(quest.objective.monsterType, quest.objective.required, isEn)
          : isEn ? quest.descriptionEn : quest.description}</p>
      </div>

      <div className="quest-objective">
        <StateIcon aria-hidden size={16} />
        {objective}
      </div>
      {progress && status === 'active' && (
        <progress aria-label={objective} value={progress.value} max={progress.max} />
      )}

      <div className="quest-rewards">
        <span>{isEn ? 'Rewards' : 'Recompensas'}</span>
        <span><Star aria-hidden />+{rewards.xp} XP</span>
        <span><Coins role="img" aria-label={isEn ? 'Gold' : 'Ouro'} />+{rewards.gold}</span>
        {!!rewards.wordSand && (
          <span title={isEn ? 'Word Sand' : 'Areia de Palavra'}>
            <Hourglass aria-hidden />+{rewards.wordSand} {isEn ? 'WS' : 'AP'}
          </span>
        )}
        {!!rewards.wordBits && (
          <span title={isEn ? 'Word Bits' : 'Pedaços de Palavra'}>
            <Ticket aria-hidden />+{rewards.wordBits} {isEn ? 'Bits' : 'Pedaços'}
          </span>
        )}
        {!!rewards.items?.length && (
          <span><Sword role="img" aria-label={isEn ? 'Equipment' : 'Equipamentos'} />{rewards.items.length}</span>
        )}
        {!!rewards.consumables?.length && (
          <span><FlaskConical role="img" aria-label={isEn ? 'Consumables' : 'Consumíveis'} />{rewards.consumables.length}</span>
        )}
      </div>
    </article>
  )
}

export default function QuestPanel() {
  const quests = useQuestStore(s => s.quests)
  const isEn = useSettingsStore(s => s.lang === 'en')
  const active = quests.filter(q => q.status === 'active')
  const groups = [
    { status: 'active', label: isEn ? 'Active' : 'Em andamento', entries: active, Icon: Flag },
    { status: 'completed', label: isEn ? 'Completed' : 'Concluídas', entries: quests.filter(q => q.status === 'completed'), Icon: CircleCheck },
    { status: 'failed', label: isEn ? 'Failed' : 'Falhas', entries: quests.filter(q => q.status === 'failed'), Icon: CircleX },
  ]

  return (
    <div className="ii-journal ii-quests">
      <h2>
        <ScrollText aria-hidden size={20} />
        {isEn ? 'Quests' : 'Missões'}
        {active.length > 0 && (
          <span className="journal-count">
            {active.length} {isEn ? 'active' : active.length === 1 ? 'ativa' : 'ativas'}
          </span>
        )}
      </h2>

      {quests.length === 0 && (
        <div className="quest-empty">
          <MapPinned aria-hidden size={32} />
          <p>{isEn
            ? 'No quests yet. Find quest boards on the map to get started.'
            : 'Nenhuma missão ainda. Encontre murais de missão no mapa para começar.'}</p>
        </div>
      )}

      {groups.map(({ status, label, entries, Icon }) => entries.length > 0 && (
        <section key={status} data-status={status}>
          <h3>
            <Icon aria-hidden size={17} />
            {label}{status !== 'active' && ` (${entries.length})`}
          </h3>
          <div className="quest-list">
            {entries.map(q => <QuestCard key={q.id} quest={q} isEn={isEn} />)}
          </div>
        </section>
      ))}
    </div>
  )
}
