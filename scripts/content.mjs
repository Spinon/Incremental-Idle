import { ALL_WORDS as words } from '../src/data/words.ts'
import { ALL_SPELLS as spells, findSpell } from '../src/data/spells.ts'
import { getWordBitRequirement } from '../src/modules/magic/words.ts'
import { FOREST_MONSTERS as monsters } from '../src/data/monsters.ts'
import { CLASS_LABELS as classes } from '../src/formulas/npcs.ts'
import { SPECIAL_GRID_SPACE_RULES as rules } from '../src/modules/world/fog.ts'
import { validateMagic } from './content-magic.mjs'
import { validateWorld } from './content-world.mjs'
import { ACHIEVEMENTS as achievements } from '../src/data/achievements.ts'
import { validateAchievements } from './content-achievements.mjs'

export const catalog = { words, spells, monsters, rules, classes, achievements }

export function checkContent(data) {
  return [...validateMagic(data), ...validateWorld(data), ...validateAchievements(data)]
}

function inspect(group, id) {
  const entries = catalog[group]
  const index = Array.isArray(entries)
    ? new Map(entries.map(entry => [entry.id ?? entry.type, entry]))
    : new Map(Object.entries(entries))
  if (id === undefined) return [...index.keys()]
  if (!index.has(id)) throw Error('ID desconhecido: ' + group + '.' + id)
  const record = index.get(id)
  if (group === 'words') {
    return { record, requiredBits: getWordBitRequirement(id),
      spells: spells.filter(s => s.word1Id === id || s.word2Id === id).map(s => s.id),
      monsters: monsters.filter(m => m.element === id || m.weakTo?.includes(id)).map(m => m.id) }
  }
  if (group === 'spells') {
    return { record, classes: Object.keys(classes).filter(key => classes[key].spells.includes(id)) }
  }
  return record
}

export function contentCommand(args) {
  const [group, id, second] = args
  if (group === 'pair') {
    if (args.length !== 3 || id === second || ![id, second].every(key => words.some(w => w.id === key))) {
      throw Error('Uso: npm run content -- pair <palavra> <outra palavra> (IDs distintos do catálogo)')
    }
  } else if (args.length > 2 || (group !== undefined && !Object.hasOwn(catalog, group))) {
    throw Error('Uso: npm run content -- [' + Object.keys(catalog).join('|') + '] [id]')
  }
  const errors = checkContent(catalog)
  if (errors.length) throw Error(errors.join('\n'))
  if (group === 'pair') {
    const spell = findSpell(id, second)
    console.log(JSON.stringify({ source: spells.includes(spell) ? 'catalog' : 'fallback', spell }, null, 2))
  } else if (group) {
    console.log(JSON.stringify(inspect(group, id), null, 2))
  } else {
    console.log('CONTENT OK:', Object.entries(catalog).map(([key, entries]) =>
      key + '=' + Object.keys(entries).length).join(' '))
  }
}
