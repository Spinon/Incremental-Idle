import { MONSTER_MAP, monsterName } from '../data/monsters'
import { MONSTER_RARITY_LABEL, MONSTER_RARITY_LABEL_EN } from '../formulas/monsters'
import type { DefeatSnapshot } from '../store/battleStore'
import type { MonsterRarity } from '../types/monster'

/** Who won the last fight, from the name and type kept with it. */
export function killerOf(snapshot: DefeatSnapshot, en: boolean) {
  const template = MONSTER_MAP.get(snapshot.killerMonsterType)
  const enemy = template ? monsterName(template, en) : snapshot.killerName.replace(/^\[[^\]]+\]\s*/, '')
  const rarity = (Object.keys(MONSTER_RARITY_LABEL) as MonsterRarity[]).find(key =>
    key !== 'normal' && [MONSTER_RARITY_LABEL[key], MONSTER_RARITY_LABEL_EN[key]]
      .some(label => snapshot.killerName.startsWith('[' + label))) ?? 'normal'
  return { enemy, rarity, label: (en ? MONSTER_RARITY_LABEL_EN : MONSTER_RARITY_LABEL)[rarity] }
}
