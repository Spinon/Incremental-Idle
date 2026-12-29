import { DIFFICULTY_LABEL_EN, DIFFICULTY_LABEL_PT } from '../formulas/quests'
import { useMapStore } from '../store/mapStore'
import { useQuestStore } from '../store/questStore'

/** A cell with no tile yet: what was seen there, and the quests that go through it. */
export default function FarPlace({ pos, name, note, en }: { pos: { x: number; y: number }; name: string | null; note: string; en: boolean }) {
  const biome = useMapStore(s => s.biome)
  const inDungeon = useMapStore(s => !!s.dungeonRun)
  const quests = useQuestStore(s => s.quests)
  const here = inDungeon ? [] : quests.filter(({ status, biome: floor = 'forest', objective: goal }) => {
    if (status !== 'active' || floor !== biome || goal.type === 'collection') return false
    return goal.type === 'extermination' ? Math.max(Math.abs(goal.centerX - pos.x), Math.abs(goal.centerY - pos.y)) <= goal.radius
      : goal.targetX === pos.x && goal.targetY === pos.y
  })
  const known = name || here.length > 0
  return (
    <div className="nv-far">
      <b>{name ?? (here.length ? (en ? 'Quest location' : 'Lugar de missão') : en ? 'Unknown place' : 'Lugar desconhecido')}</b>
      <span>{known ? (en ? 'Seen from afar' : 'Avistado ao longe') : en ? 'Not seen yet' : 'Ainda não avistado'} ({pos.x}, {pos.y})</span>
      {here.map(quest => <span key={quest.id}>{en ? quest.titleEn : quest.title}, {(en ? DIFFICULTY_LABEL_EN : DIFFICULTY_LABEL_PT)[quest.difficulty].toLowerCase()}</span>)}
      <p>{note} {en ? 'Extend the trail here to reach this place.' : 'Leve a trilha até aqui para alcançar este lugar.'}</p>
    </div>
  )
}
