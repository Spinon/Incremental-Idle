import { ALL_WORDS, WORD_MAP } from '../../data/words.ts'
import type { SpellRarity } from '../../types/spell.ts'

export interface WordProgress {
  earnedWordIds: string[]
  wordBits: Record<string, number>
  wordSand: number
  wordBitCredits: number
  wordBitMisses: number
}

export const WORD_BIT_MISS_LIMIT = 5
export const WORD_BIT_BASE_COST = 180
export const WORD_BIT_REQUIREMENTS: Record<SpellRarity, number> = {
  common: 2, uncommon: 4, rare: 6, epic: 10, unique: 20,
}

export function getWordBitRequirement(wordId: string): number {
  return WORD_BIT_REQUIREMENTS[WORD_MAP.get(wordId)?.rarity ?? 'common']
}

export function getWordBitCost(knownWordCount: number): number {
  return Math.round(WORD_BIT_BASE_COST + Math.pow(Math.max(0, knownWordCount), 1.45) * 55)
}

export function getWordSandPerSecond(level: number, inteligencia: number, sabedoria: number): number {
  return 0.06 + Math.max(1, level) * 0.013 + Math.max(0, inteligencia) * 0.02 + Math.max(0, sabedoria) * 0.028
}

export function knownWords(earned: string[], bits: Record<string, number>) {
  const fromBits = ALL_WORDS.filter(w => (bits[w.id] ?? 0) >= getWordBitRequirement(w.id))
  return [...new Set([...earned, ...fromBits.map(w => w.id)])]
}

export function isWordCatalogComplete(known: string[]) {
  return ALL_WORDS.every(word => known.includes(word.id))
}

// Rewards and purchases share the streak. Even a guaranteed bit uses exactly one draw.
export function rollWordBit(state: WordProgress, random: () => number, source: 'reward' | 'purchase') {
  const known = knownWords(state.earnedWordIds, state.wordBits)
  if (isWordCatalogComplete(known)) return null
  const paid = source === 'purchase'
  const credit = paid && state.wordBitCredits > 0
  const cost = paid && !credit ? getWordBitCost(known.length) : 0
  if (cost > 0 && state.wordSand < cost) return null
  const misses = state.wordBitMisses ?? 0
  const pool = misses >= WORD_BIT_MISS_LIMIT ? ALL_WORDS.filter(w => !known.includes(w.id)) : ALL_WORDS
  const { id } = pool[Math.floor(random() * pool.length)]
  if (credit) state.wordBitCredits--
  if (cost) state.wordSand -= cost
  if (known.includes(id)) {
    state.wordBitMisses = misses + 1
    return { id, bits: state.wordBits[id] ?? 0, unlocked: false, cost, credit }
  }
  state.wordBitMisses = 0
  const required = getWordBitRequirement(id)
  const bits = Math.min(required, (state.wordBits[id] ?? 0) + 1)
  state.wordBits[id] = bits
  const unlocked = bits >= required
  if (unlocked) state.earnedWordIds.push(id)
  return { id, bits, unlocked, cost, credit }
}
