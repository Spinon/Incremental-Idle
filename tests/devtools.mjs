import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { ALL_WORDS } from '../src/data/words.ts'
import { getAvailableSpells, SPELL_MAP } from '../src/data/spells.ts'

function run(...args) {
  const result = spawnSync(process.execPath, [fileURLToPath(new URL('../scripts/devtools.mjs', import.meta.url)), ...args], {
    encoding: 'utf8', timeout: 15000,
  })
  if (result.error) throw result.error
  return result
}

function output(...args) {
  const { status, stdout, stderr } = run(...args)
  assert.equal(status, 0, stderr)
  return stdout
}

test('local inspectors expose hero, progression, world, party and reproducible boss routes', () => {
  assert.match(output(), /content pair/)
  assert.match(output('hero', '10', '3'), /nextGoldCost/)
  assert.match(output('progression', '42'), /wordSand/)
  assert.doesNotMatch(output('world', '42', '199'), /npcRescue/)
  assert.match(output('world', '42', '200'), /npcRescue/)
  assert.equal(JSON.parse(output('party', 'patrol', '42', '3')).steps.length, 3)
  const boss = output('dungeon', 'boss', '42')
  assert.equal(boss, output('dungeon', 'boss', '42'))
  assert.equal(JSON.parse(boss).boss.enemy.bossSpellIds.length, 3)
})

test('catalog inspection resolves reverse references and distinguishes fallback pairs', () => {
  const inspect = (...args) => JSON.parse(output('content', ...args))
  assert.ok(inspect('words', 'ignis').spells.includes('ignis_sagitta'))
  assert.ok(inspect('spells', 'fortis_scutum').classes.includes('guardian'))
  assert.equal(inspect('rules', 'npcRescue').minTilesPlaced, 200)
  assert.equal(inspect('achievements', 'first-victory').points, 10)
  const fire = inspect('pair', 'sagitta', 'ignis')
  assert.equal(fire.source, 'catalog')
  assert.equal(fire.spell.id, 'ignis_sagitta')
  const fallback = getAvailableSpells(ALL_WORDS.map(w => w.id)).find(s => !SPELL_MAP.has(s.id))
  if (fallback) assert.equal(inspect('pair', fallback.word1Id, fallback.word2Id).source, 'fallback')
})

test('invalid names, ids and arguments fail without falling back to a different command', () => {
  for (const args of [['../unknown'], ['test', 'extra'], ['content', '__proto__'], ['content', 'words', 'unknown'],
    ['content', 'pair', 'manus', 'manus'], ['hero', '1', '2', '3'], ['world', '-1'], ['progression', '42', 'extra']]) {
    const result = run(...args)
    assert.equal(result.status, 1, args.join(' '))
    assert.ok(result.stderr)
  }
})
