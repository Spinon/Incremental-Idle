// Synthetic buying power only: no credits, gifts, casting costs or persisted saves.
import assert from 'node:assert/strict'
import { initialRandomState, resumeRandom } from '../src/core/simulation.ts'
import { ALL_WORDS } from '../src/data/words.ts'
import { getWordBitCost, rollWordBit, WORD_BIT_MISS_LIMIT } from '../src/modules/magic/words.ts'

const milestones = ALL_WORDS.map(() => [])
for (let seed = 1; seed <= 1000; seed++) {
  const { random } = resumeRandom(initialRandomState(seed))
  const state = { earnedWordIds: [], wordBits: {}, wordSand: 1e8, wordBitCredits: 0, wordBitMisses: 0 }
  let misses = 0
  for (let rolls = 1; state.earnedWordIds.length < ALL_WORDS.length; rolls++) {
    const result = rollWordBit(state, random, 'purchase')
    assert.ok(result, 'Synthetic budget exhausted')
    misses = !result.unlocked && state.earnedWordIds.includes(result.id) ? misses + 1 : 0
    assert.ok(misses <= 5, `Sixth draw failed to advance at seed ${seed}, roll ${rolls}`)
    assert.equal(state.wordBitMisses, misses)
    if (result.unlocked) milestones[state.earnedWordIds.length - 1].push({ rolls, cost: 1e8 - state.wordSand })
  }
}

function percentile(samples, key, fraction) {
  return samples.map(s => s[key]).sort((a, b) => a - b)[Math.ceil(samples.length * fraction) - 1]
}

for (const [known, samples] of milestones.entries()) {
  assert.equal(samples.length, 1000)
  // From a fresh streak, pay for draw n+1 only if the first n were duplicates.
  const missChance = known / ALL_WORDS.length
  const expectedRolls = (1 - missChance ** (WORD_BIT_MISS_LIMIT + 1)) / (1 - missChance)
  console.log(JSON.stringify({ known, nextWord: known + 1,
    expectedCostPerUsefulBit: getWordBitCost(known) * expectedRolls,
    cumulativeRollsP50: percentile(samples, 'rolls', 0.5),
    cumulativeCostP50: percentile(samples, 'cost', 0.5),
    cumulativeCostP90: percentile(samples, 'cost', 0.9) }))
}
