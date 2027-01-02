import assert from 'node:assert/strict'
import test from 'node:test'
import { catalog, checkContent } from '../scripts/content.mjs'
import { validateWorld } from '../scripts/content-world.mjs'
import { MONSTER_MAP } from '../src/data/monsters.ts'

test('real content activates every fog rule without modifying its inputs or using ambient randomness', () => {
  const before = JSON.stringify(catalog)
  const random = Math.random
  try {
    Math.random = () => { throw Error('unseeded draw') }
    assert.deepEqual(checkContent(catalog), [])
    assert.deepEqual(checkContent(catalog), [])
  } finally {
    Math.random = random
  }
  assert.equal(JSON.stringify(catalog), before)
  assert.deepEqual([...MONSTER_MAP.values()], catalog.monsters)
})

test('unknown monsters in special encounters and empty regular pools are separate errors', () => {
  const errors = validateWorld({ ...catalog, monsters: [] }).join('\n')
  assert.match(errors, /biomes.forest/)
  assert.match(errors, /fog.blueTower.*demon/)
  assert.match(errors, /fog.treasure.*demon/)
})

test('duplicate ids, bad attributes, localization, biome, element and chance identify the monster', () => {
  const invalid = { ...catalog.monsters[0], nameEn: ' ', biomes: ['oops'], weakTo: ['manus'],
    basePoints: -1, preferences: { forca: 1 }, statusChance: 1.2 }
  const errors = validateWorld({ ...catalog, monsters: [...catalog.monsters, invalid] })
  assert.ok(errors.some(line => line.includes('duplicate')))
  for (const field of ['PT/EN', 'biomes', 'manus', 'basePoints', 'preferences', 'statusChance']) {
    assert.ok(errors.some(line => line.includes(invalid.id) && line.includes(field)), field)
  }
})

test('NPC spells resolve and a low-level boss can draw three different spells', () => {
  const errors = validateWorld({ ...catalog, spells: [] }).join('\n')
  assert.match(errors, /classes.guardian.*fortis_scutum/)
  assert.match(errors, /boss:/)
})

test('fog checks thresholds, exclusions, duplicate weights and actual activation', () => {
  const rules = [
    { type: 'monster', weight: -1, minTilesPlaced: 0.5 },
    { type: 'monster', weight: NaN, create: () => ({ type: 'quest' }) },
    { type: 'dungeonEvent', weight: 0 },
    { type: 'npcRescue', weight: 1, minTilesPlaced: 200 },
    { type: 'unknown', weight: 1, minTilesPlaced: 1 },
  ]
  const errors = validateWorld({ ...catalog, rules }).join('\n')
  for (const expected of ['minTilesPlaced', 'duplicada', 'weight', 'tipo criado', 'dungeonEvent',
    'sem NPC', 'entrada sem efeito', 'sem regra inicial']) assert.ok(errors.includes(expected), expected)
})

test('monster growth accepts tenths and keeps the base integral', () => {
  const errors = overrides => validateWorld({ ...catalog, monsters: catalog.monsters.map(
    (m, i) => i ? m : { ...m, ...overrides }) }).join('\n')
  assert.equal(errors({ pointsPerLevel: 3.6 }), '')
  assert.match(errors({ basePoints: 2.5 }), /basePoints/)
  for (const pointsPerLevel of [3.65, -0.1, null, '3.6', NaN, Infinity, 2 ** 53]) {
    assert.match(errors({ pointsPerLevel }), /pointsPerLevel/)
  }
})
