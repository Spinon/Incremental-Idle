import assert from 'node:assert/strict'
import test from 'node:test'
import { collectionTarget, generateQuest } from '../src/formulas/quests.ts'

test('collection names use the catalogue without exposing IDs or appending a plural suffix', () => {
  const grid = { '0,0': { content: { type: 'monster', monsterType: 'giant_spider' } } }
  const quest = generateQuest(60, grid, { x: 0, y: 0 }, () => 0.99)
  assert.equal(quest.objective.monsterType, 'giant_spider')
  assert.equal(collectionTarget('giant_spider', false), 'Aranha Gigante')
  assert.equal(collectionTarget('giant_spider', true), 'Giant Spider')
  assert.equal(collectionTarget('unknown_id', false), 'Criatura')
  assert.equal(collectionTarget(null, true), 'Creature')
  assert.match(quest.description, /15 inimigos/)
  assert.match(quest.descriptionEn, /15 enemies/)
})

test('collection and bounty XP follow the tile level curve at neutral variance', () => {
  const pos = { x: 0, y: 0 }
  for (const [level, cost] of [[60, 1439376], [61, 1546362], [85, 6523866], [100, 13562232]]) {
    const grid = { '6,0': { x: 6, y: 0, level, explored: false, content: { type: 'monster', monsterType: 'goblin' } } }
    for (const [difficulty, roll, regular, bounty] of [
      ['easy', 0.2, 0.10, 0.18], ['medium', 0.6, 0.25, 0.40], ['hard', 0.9, 0.50, 0.75],
    ]) {
      for (const [type, typeRoll, fraction] of [['collection', 0.99, regular], ['bounty_monster', 0.65, bounty]]) {
        const draws = [roll, typeRoll]
        const quest = generateQuest(level, grid, pos, () => draws.shift() ?? 0.5)
        assert.equal(quest.type, type)
        assert.equal(quest.difficulty, difficulty)
        assert.equal(quest.rewards.xp, Math.round(cost * fraction))
      }
    }
  }
})
