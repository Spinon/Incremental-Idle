import { tileMultiplier } from '../world/tileScaling.ts'
import type { MonsterRarity } from '../../types/monster.ts'

export interface EncounterReward {
  gold: number
  xp: number
  monsterLevel: number
}

// Capture the level once: base XP or tile XP can level the hero before the encounter bonus.
export function createMonsterXpGrant(heroLevel: number, xpBonus: number, gainXp: (xp: number, bonus: number) => number) {
  return (xp: number, monsterLevel: number) => {
    const gap = heroLevel - monsterLevel
    if (gap >= 10) return 0
    // Leave rounding to gainXp, after the hero bonus.
    return gainXp(gap <= 5 ? xp : xp * (10 - gap) / 5, xpBonus)
  }
}

// Roll at the original point of entry, but only the winning encounter can redeem it.
export function rollEncounterReward(kind: 'monster' | 'blueTower', level: number, tilesPlaced: number,
  random = Math.random): EncounterReward {
  const mult = tileMultiplier(tilesPlaced)
  const roll = (base: number) => Math.round(base * mult * (0.8 + random() * 0.4))
  const tower = kind === 'blueTower'
  return {
    gold: roll(tower ? 25 + level * 10 : 15 + level * 8),
    xp: roll(tower ? 18 + level * 5 : 10 + level * 4),
    monsterLevel: level,
  }
}

export function towerReward(level: number, maxHp: number, goldMultiplier: number) {
  return {
    gold: Math.round((220 + level * 55) * goldMultiplier),
    xp: Math.round(maxHp * 1.4 + level * 35),
    wordSand: Math.round(160 + level * 16),
    itemLevel: level + 8,
  }
}

const arcane: Partial<Record<MonsterRarity, { chance: number; credits: number }>> = {
  rare: { chance: 0.08, credits: 0 },
  epic: { chance: 0.16, credits: 1 },
  unique: { chance: 0.32, credits: 3 },
}

export function rollArcaneReward(rarity: MonsterRarity | undefined, level: number, random = Math.random) {
  const rule = rarity && arcane[rarity]
  if (!rule || random() >= rule.chance) return null
  return rule.credits
    ? { kind: 'credits' as const, amount: rule.credits }
    : { kind: 'sand' as const, amount: Math.round(18 + level * 3) }
}
