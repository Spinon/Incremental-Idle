const rarities = ['common', 'uncommon', 'rare', 'epic', 'unique']
const reserved = ['__proto__', 'constructor', 'prototype']
const buffStats = new Set([
  'atk', 'def', 'attackSpeed', 'dodgeChance', 'magicDamage', 'critChance', 'critDamage',
  'damageReduction', 'healBonus', 'staminaRegen', 'manaRegen', 'vision', 'moveSpeed',
  'dropChance', 'xpBonus',
])

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const isText = value => typeof value === 'string' && value.trim().length > 0
const positiveNumber = value => Number.isFinite(value) && value > 0
const positiveInteger = value => Number.isSafeInteger(value) && value > 0

function catalog(entries, kind, fields, problems) {
  const index = new Map()
  const rows = []
  if (!Array.isArray(entries)) {
    problems.push(`${kind}: esperada uma lista`)
    return { index, rows }
  }
  for (const [i, entry] of entries.entries()) {
    const path = `${kind}[${i}]`
    if (!isRecord(entry)) {
      problems.push(`${path}: esperado um objeto`)
      continue
    }
    const { id } = entry
    const label = isText(id) ? `${path} (${id})` : path
    // Keep checking a broken row without letting it replace a valid reference.
    rows.push({ entry, label })
    // Word ids are also serialized in fallback pairs with "|" and saved ids with "_".
    if (!isText(id) || id.trim() !== id || reserved.includes(id) ||
        (kind === 'words' && /[\s_|]/.test(id))) {
      problems.push(`${label}.id: use um ID não vazio, sem espaços nas pontas e não reservado` +
        (kind === 'words' ? '; evite espaços, "_" e "|"' : ''))
    } else if (index.has(id)) {
      problems.push(`${label}.id: ID duplicado em relação a ${index.get(id).label}`)
    } else {
      index.set(id, { entry, label })
    }
    for (const field of fields) {
      if (!isText(entry[field])) problems.push(`${label}.${field}: texto obrigatório`)
    }
    if (!rarities.includes(entry.rarity)) problems.push(`${label}.rarity: esperado ${rarities.join(', ')}`)
    if (kind === 'words' && !['element', 'form'].includes(entry.category)) {
      problems.push(`${label}.category: use element ou form`)
    }
  }
  return { index, rows }
}

const amountFields = ['base', 'scaling', 'scalingStat']
const multipliers = ['enemyAtkMult', 'enemyAtkSpeedMult']
const debuffFields = [...multipliers, 'debuffDuration']
const buffFields = ['statAdds', 'attackElement', 'elementalForm', 'duration']
const effectFields = {
  damage: [...amountFields, 'lifesteal', 'chaos', ...debuffFields],
  heal: [...amountFields, ...buffFields],
  buff: buffFields,
  debuff: debuffFields,
  utility: [...buffFields, 'tileAction', 'tileCount', 'mapAction', 'teleportRadius'],
  fizzle: [],
}

function validateEffect(effect, label, words, problems) {
  const issue = (field, message) => problems.push(`${label}.effect.${field}: ${message}`)
  if (!isRecord(effect) || !isText(effect.type) || !Object.hasOwn(effectFields, effect.type)) {
    issue('type', `esperado ${Object.keys(effectFields).join(', ')}`)
    return
  }
  const { type, statAdds, tileAction, mapAction } = effect
  for (const field of Object.keys(effect)) {
    if (field !== 'type' && !effectFields[type].includes(field)) issue(field, `campo incompatível com ${type}`)
  }

  if (type === 'damage' || type === 'heal') {
    for (const field of ['base', 'scaling']) {
      const value = effect[field]
      if (value !== undefined && (!Number.isFinite(value) || value < 0)) issue(field, 'use um número finito >= 0')
    }
    if (!positiveNumber(effect.base) && !positiveNumber(effect.scaling)) issue('base', 'base ou scaling deve ser positivo')
    if (effect.scaling !== undefined || effect.scalingStat !== undefined) {
      if (!positiveNumber(effect.scaling)) issue('scaling', 'use um valor positivo com scalingStat')
      if (!['magicDamage', 'maxHp'].includes(effect.scalingStat)) issue('scalingStat', 'use magicDamage ou maxHp')
    }
    if (effect.chaos !== undefined && typeof effect.chaos !== 'boolean') issue('chaos', 'use true ou false')
    if (effect.lifesteal !== undefined &&
        (!Number.isFinite(effect.lifesteal) || effect.lifesteal < 0 || effect.lifesteal > 1)) {
      issue('lifesteal', 'use uma fração entre 0 e 1')
    }
  }

  if (type === 'debuff' || debuffFields.some(field => effect[field] !== undefined)) {
    if (!multipliers.some(field => effect[field] !== undefined)) {
      issue('enemyAtkMult', 'informe enemyAtkMult ou enemyAtkSpeedMult')
    }
    for (const field of multipliers) {
      const value = effect[field]
      if (value !== undefined && (!Number.isFinite(value) || value <= 0 || value > 1)) {
        issue(field, 'use um multiplicador em (0, 1]')
      }
    }
  }

  const hasBuff = statAdds !== undefined || effect.attackElement !== undefined || effect.elementalForm !== undefined
  if (hasBuff && effect.duration === undefined) issue('duration', 'duração obrigatória para bônus')
  if (!hasBuff && (type === 'buff' || effect.duration !== undefined)) {
    issue('statAdds', 'informe statAdds, attackElement ou elementalForm')
  }
  for (const field of ['attackElement', 'elementalForm']) {
    const id = effect[field]
    if (id !== undefined && words.get(id)?.entry.category !== 'element') issue(field, 'informe o ID de uma palavra da categoria element')
  }
  if (statAdds !== undefined) {
    if (!isRecord(statAdds) || !Object.keys(statAdds).length) {
      issue('statAdds', 'informe um objeto com pelo menos um atributo')
    } else {
      for (const [stat, value] of Object.entries(statAdds)) {
        if (!buffStats.has(stat)) issue(`statAdds.${stat}`, 'atributo de bônus desconhecido')
        else if (!Number.isFinite(value)) issue(`statAdds.${stat}`, 'use um número finito')
      }
    }
  }

  // spellStore supplies defaults for omitted tile count, radius and debuff duration.
  for (const field of ['duration', 'debuffDuration', 'tileCount', 'teleportRadius']) {
    if (effect[field] !== undefined && !positiveInteger(effect[field])) issue(field, 'use um inteiro positivo')
  }
  if (type === 'utility' && !hasBuff && tileAction === undefined && mapAction === undefined) {
    issue('type', 'utility exige um bônus, tileAction ou mapAction')
  }
  if ((tileAction !== undefined || effect.tileCount !== undefined) && !['create', 'refresh'].includes(tileAction)) {
    issue('tileAction', 'use create ou refresh')
  }
  if ((mapAction !== undefined || effect.teleportRadius !== undefined) &&
      !['teleportExplored', 'teleportBlueTower'].includes(mapAction)) {
    issue('mapAction', 'use teleportExplored ou teleportBlueTower')
  }
}

export function validateMagic({ words, spells } = {}) {
  const problems = []
  const { index: byWord } = catalog(words, 'words', ['namePt', 'nameEn', 'description'], problems)
  const { rows } = catalog(spells, 'spells', ['name', 'description'], problems)
  const pairs = new Map()
  for (const { entry: spell, label } of rows) {
    const { word1Id, word2Id, rarity, manaCost, cooldown } = spell
    for (const field of ['word1Id', 'word2Id']) {
      const id = spell[field]
      if (!byWord.has(id)) problems.push(`${label}.${field}: palavra desconhecida: ${isText(id) ? id : '(ID ausente)'}`)
    }
    if (byWord.has(word1Id) && byWord.has(word2Id)) {
      if (word1Id === word2Id) problems.push(`${label}.word2Id: use duas palavras distintas`)
      const pair = [word1Id, word2Id].sort().join('|')
      if (pairs.has(pair)) problems.push(`${label}: par ${pair} em conflito com ${pairs.get(pair)}`)
      else pairs.set(pair, label)

      const expectedId = `${word1Id}_${word2Id}`
      if (spell.id !== expectedId) problems.push(`${label}.id: esperado ${expectedId} na ordem declarada das palavras`)
      const rank = Math.max(...[word1Id, word2Id].map(id => rarities.indexOf(byWord.get(id).entry.rarity)))
      if (rank >= 0 && rarity !== rarities[rank]) problems.push(`${label}.rarity: esperado ${rarities[rank]} para ${pair}`)
    }
    if (!positiveNumber(manaCost)) problems.push(`${label}.manaCost: use um custo positivo e finito`)
    if (!positiveInteger(cooldown)) problems.push(`${label}.cooldown: use um número inteiro positivo de turnos`)
    validateEffect(spell.effect, label, byWord, problems)
  }
  return problems
}
