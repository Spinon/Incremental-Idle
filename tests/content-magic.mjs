import assert from 'node:assert/strict'
import test from 'node:test'
import { validateMagic } from '../scripts/content-magic.mjs'
import { ALL_SPELLS, SPELL_MAP, findSpell, getAvailableSpells } from '../src/data/spells.ts'
import { ALL_WORDS, WORD_MAP } from '../src/data/words.ts'

const real = { words: ALL_WORDS, spells: ALL_SPELLS }
const spell = SPELL_MAP.get('ignis_sagitta')
const words = [WORD_MAP.get('ignis'), WORD_MAP.get('sagitta')]
const checkSpell = changes => validateMagic({ words, spells: [{ ...spell, ...changes }] })

test('real catalogs validate repeatedly without changing content, order or indexed objects', () => {
  const before = structuredClone(real)
  assert.deepEqual(validateMagic(real), [])
  assert.deepEqual(validateMagic(real), [])
  assert.deepEqual(real, before)
  for (const [entries, index] of [[ALL_WORDS, WORD_MAP], [ALL_SPELLS, SPELL_MAP]]) {
    assert.deepEqual([...index.keys()], entries.map(entry => entry.id))
    for (const entry of entries) assert.equal(index.get(entry.id), entry)
  }
})

test('both pair orders resolve to the same crafted spell or deterministic fallback', () => {
  const available = getAvailableSpells(ALL_WORDS.map(word => word.id))
  assert.equal(available.length, ALL_WORDS.length * (ALL_WORDS.length - 1) / 2)
  assert.deepEqual(validateMagic({ words: ALL_WORDS, spells: available }), [])
  for (const crafted of ALL_SPELLS) {
    assert.equal(findSpell(crafted.word1Id, crafted.word2Id), crafted)
    assert.equal(findSpell(crafted.word2Id, crafted.word1Id), crafted)
  }
  const fallback = available.filter(entry => !SPELL_MAP.has(entry.id))
  assert.equal(fallback.length, available.length - ALL_SPELLS.length)
  for (const entry of fallback) {
    assert.deepEqual(findSpell(entry.word2Id, entry.word1Id), entry)
    assert.equal(entry.effect.type, 'fizzle')
    assert.equal(entry.manaCost, 4)
    assert.equal(entry.cooldown, 1)
  }
})

test('ids cannot silently overwrite records or break saved pair decoding', () => {
  for (const id of [null, '', ' ignis', 'ignis ', '__proto__', 'constructor', 'prototype', 'a_b', 'a|b']) {
    const problems = validateMagic({ words: [{ ...words[0], id }], spells: [] })
    assert.match(problems.join('\n'), /words\[0\].*\.id/)
  }
  const problems = validateMagic({ words: [...words, words[0]], spells: [spell, spell] })
  assert.match(problems.join('\n'), /words\[2\].*ignis.*duplicado/)
  assert.match(problems.join('\n'), /spells\[1\].*ignis_sagitta.*duplicado/)
  assert.match(checkSpell({ id: 'other' }).join('\n'), /\.id:.*ignis_sagitta/)
})

test('references and unordered pair conflicts identify the records involved', () => {
  assert.match(checkSpell({ word1Id: 'missing' }).join('\n'), /word1Id:.*missing/)
  assert.match(checkSpell({ word2Id: null }).join('\n'), /word2Id:/)
  assert.match(checkSpell({ word2Id: 'ignis' }).join('\n'), /word2Id:.*distintas/)
  const reversed = { ...spell, id: 'sagitta_ignis', word1Id: 'sagitta', word2Id: 'ignis' }
  const problems = validateMagic({ words, spells: [spell, reversed] })
  assert.match(problems.join('\n'), /sagitta_ignis.*par.*ignis_sagitta/)
})

test('a duplicate id does not hide independent failures or change the input', () => {
  const input = { words, spells: [spell, { ...spell, manaCost: NaN, effect: null }, null] }
  const before = structuredClone(input)
  const problems = validateMagic(input)
  assert.deepEqual(input, before)
  assert.deepEqual(validateMagic(input), problems)
  assert.ok(problems.every(message => typeof message === 'string'))
  for (const field of ['id', 'manaCost', 'effect.type']) {
    assert.ok(problems.some(message => message.startsWith(`spells[1] (ignis_sagitta).${field}:`)))
  }
  assert.match(problems.join('\n'), /spells\[2\]: esperado um objeto/)
})

test('translations, categories, rarities and costs report individual field paths', () => {
  const badWord = { ...words[0], namePt: '', nameEn: ' ', description: null, category: 'other', rarity: 'bad' }
  const errors = validateMagic({ words: [badWord], spells: [] })
  for (const field of ['namePt', 'nameEn', 'description', 'category', 'rarity']) {
    assert.ok(errors.some(message => message.includes(`(ignis).${field}:`)))
  }
  for (const [field, values] of Object.entries({
    name: [' '], description: [''], rarity: ['epic', 'unknown'],
    manaCost: [0, -1, NaN, Infinity, '10'], cooldown: [0, -1, 1.5, Infinity, null],
  })) {
    for (const value of values) {
      assert.ok(checkSpell({ [field]: value }).some(message => message.includes(`(ignis_sagitta).${field}:`)))
    }
  }
})

test('invalid effect fields, missing payloads and incompatible combinations are actionable', () => {
  const damage = spell.effect
  for (const [effect, field] of [
    [null, 'type'], [{ type: 'other' }, 'type'], [{ type: 'damage' }, 'base'],
    [{ ...damage, base: NaN }, 'base'], [{ ...damage, scaling: -1 }, 'scaling'],
    [{ ...damage, scalingStat: 'atk' }, 'scalingStat'], [{ ...damage, chaos: 1 }, 'chaos'],
    [{ ...damage, lifesteal: 1.2 }, 'lifesteal'], [{ ...damage, enemyAtkMult: -1 }, 'enemyAtkMult'],
    [{ type: 'heal', base: 1, statAdds: { def: 1 } }, 'duration'],
    [{ type: 'buff', duration: 4 }, 'statAdds'],
    [{ type: 'buff', duration: 4, statAdds: { typo: 1 } }, 'statAdds.typo'],
    [{ type: 'buff', duration: 4, statAdds: { atk: Infinity } }, 'statAdds.atk'],
    [{ type: 'buff', duration: 2, attackElement: 'sagitta' }, 'attackElement'],
    [{ type: 'buff', duration: 2, elementalForm: 'unknown' }, 'elementalForm'],
    [{ type: 'debuff', debuffDuration: 3 }, 'enemyAtkMult'],
    [{ type: 'debuff', enemyAtkSpeedMult: 0.8, debuffDuration: 0 }, 'debuffDuration'],
    [{ type: 'utility' }, 'type'], [{ type: 'utility', tileCount: 2 }, 'tileAction'],
    [{ type: 'utility', tileAction: 'refresh', tileCount: 1.5 }, 'tileCount'],
    [{ type: 'utility', mapAction: 'unknown' }, 'mapAction'],
    [{ type: 'utility', mapAction: 'teleportExplored', teleportRadius: -1 }, 'teleportRadius'],
    [{ type: 'fizzle', base: 2 }, 'base'],
  ]) {
    const problems = checkSpell({ effect })
    assert.ok(problems.some(message => message.includes(`(ignis_sagitta).effect.${field}:`)), problems.join('\n') || field)
  }
})

test('optional defaults accepted by the game do not require explicit data', () => {
  for (const effect of [
    { type: 'utility', tileAction: 'create' },
    { type: 'utility', mapAction: 'teleportBlueTower' },
    { type: 'damage', base: 2, enemyAtkMult: 0.75 },
    { type: 'heal', scaling: 0.1, scalingStat: 'maxHp' },
  ]) assert.deepEqual(checkSpell({ effect }), [])
})
