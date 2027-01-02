import { indexContent } from '../src/core/content.ts'
import { ELEMENT_STATUS } from '../src/types/element.ts'
import { BIOMES } from '../src/types/map.ts'
import { ATTRIBUTE_KEYS } from '../src/modules/hero/attributes.ts'
import { createJourney } from '../src/modules/world/deck.ts'
import { processTileEntry } from '../src/modules/world/encounters.ts'

const stats = ATTRIBUTE_KEYS.filter(key => key !== 'carisma')
const text = value => typeof value === 'string' && value.trim().length > 0

// Run the actual entry handler on throwaway state. A valid roll must lead
// somewhere, not merely have a type that the renderer can display.
function checkEntry(rule, biome, ids, errors) {
  const path = 'fog.' + rule.type + '.' + biome
  const tilesPlaced = rule.minTilesPlaced ?? 0
  const context = { tilesPlaced, biome, level: 10, random: () => 0.5, npcId: 'sample' }
  const content = rule.create ? rule.create(context) : { type: rule.type }
  if (content?.type !== rule.type) return errors.push(path + ': tipo criado incorreto')
  if (content.monsterType !== undefined && !ids.has(content.monsterType)) {
    errors.push(path + ': monsterType desconhecido: ' + content.monsterType)
  }
  const state = { ...createJourney(42), tilesPlaced, scene: 'map', dungeonRun: null,
    blueTowerBossPending: {}, bountyTiles: {}, pendingXp: 0, pendingNpcRecruit: null }
  const tile = { ...state.deck[0], x: 1, y: 0, level: context.level, biome, content, explored: false }
  const { enemy, questTileLevel } = processTileEntry(state, tile)
  if (!enemy && !questTileLevel && state.scene === 'map') errors.push(path + ': entrada sem efeito')
  if (enemy && !ids.has(enemy.type)) errors.push(path + ': inimigo desconhecido: ' + enemy.type)
  if (rule.type === 'npcRescue' && !state.pendingNpcRecruit) errors.push(path + ': resgate sem NPC')
}

export function validateWorld({ monsters, rules, classes, words, spells }) {
  const errors = []
  const ids = new Set(monsters.map(m => m.id))
  const spellIds = new Set(spells.map(s => s?.id))
  const elements = new Set(words.filter(w => w?.category === 'element').map(w => w.id))
  for (const id of elements) {
    if (!Object.hasOwn(ELEMENT_STATUS, id)) errors.push('words.' + id + ': elemento sem status')
  }
  try {
    indexContent(monsters)
  } catch (error) {
    errors.push('monsters: ' + error.message)
  }
  for (const [id, npc] of Object.entries(classes)) {
    if (!text(npc.pt) || !text(npc.en)) errors.push('classes.' + id + ': nome PT/EN')
    if (!Array.isArray(npc.spells)) {
      errors.push('classes.' + id + ': lista de magias inválida')
      continue
    }
    for (const spell of npc.spells) {
      if (!spellIds.has(spell)) errors.push('classes.' + id + ': magia desconhecida: ' + spell)
    }
  }
  if (new Set(spells.filter(s => s?.rarity === 'common' && s.effect?.type === 'damage').map(s => s.id)).size < 3) {
    errors.push('boss: faltam três magias de dano comuns distintas para a primeira faixa')
  }
  for (const m of monsters) {
    const fail = message => errors.push('monsters.' + m.id + ': ' + message)
    if (!text(m.namePt) || !text(m.nameEn)) fail('nome PT/EN')
    if (!Number.isSafeInteger(m.basePoints) || m.basePoints < 0) fail('basePoints')
    // Growth may use tenths. Round only once, after scaling the full budget.
    const growth = m.pointsPerLevel
    if (!Number.isFinite(growth) || growth < 0 ||
      !(Number.isSafeInteger(growth) || Number.isSafeInteger(growth * 10))) fail('pointsPerLevel')
    if (!Array.isArray(m.biomes) || m.biomes.some(b => !BIOMES.includes(b))
      || new Set(m.biomes).size !== m.biomes.length) fail('biomes inválidos')
    const p = m.preferences
    if (!p || Object.keys(p).length !== stats.length || !stats.some(k => p[k] > 0)
      || stats.some(k => !Number.isFinite(p[k]) || p[k] < 0)) fail('preferences inválidas')
    if (m.weakTo !== undefined && !Array.isArray(m.weakTo)) fail('weakTo inválido')
    for (const key of [m.element, ...(Array.isArray(m.weakTo) ? m.weakTo : [])]) {
      if (key !== undefined && (!elements.has(key) || !Object.hasOwn(ELEMENT_STATUS, key))) fail('elemento desconhecido: ' + key)
    }
    if (m.trait !== undefined && !['venom', 'ambush', 'bandages', 'scavenger', 'kindling'].includes(m.trait)) fail('trait inválido')
    if (m.statusChance !== undefined && (!m.element || !Number.isFinite(m.statusChance)
      || m.statusChance < 0 || m.statusChance > 1)) fail('statusChance inválida')
  }
  for (const biome of BIOMES) {
    if (!monsters.some(m => Array.isArray(m.biomes) && m.biomes.includes(biome))) errors.push('biomes.' + biome + ': sem monstros')
  }

  const seen = new Set()
  for (const rule of rules) {
    const path = 'fog.' + rule.type
    if (!text(rule.type) || ['empty', 'dungeonEvent', 'dungeonObstacle'].includes(rule.type)) {
      errors.push(path + ': tipo inválido no mapa externo')
      continue
    }
    if (seen.has(rule.type)) errors.push(path + ': regra duplicada')
    seen.add(rule.type)
    if (!Number.isFinite(rule.weight) || rule.weight <= 0) errors.push(path + ': weight inválido')
    if (rule.minTilesPlaced !== undefined && (!Number.isSafeInteger(rule.minTilesPlaced) || rule.minTilesPlaced < 0)) {
      errors.push(path + ': minTilesPlaced inválido')
      continue
    }
    for (const biome of BIOMES) {
      try {
        checkEntry(rule, biome, ids, errors)
      } catch (error) {
        errors.push(path + ': ' + error.message)
      }
    }
  }
  if (!rules.some(rule => (rule.minTilesPlaced ?? 0) === 0 && rule.weight > 0)) errors.push('fog: sem regra inicial')
  return errors
}
