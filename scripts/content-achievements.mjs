import { indexContent } from '../src/core/content.ts'
import { ACHIEVEMENT_CATEGORIES } from '../src/data/achievements.ts'
import { createCycle } from '../src/modules/progression/cycle.ts'

const positive = value => Number.isSafeInteger(value) && value > 0
const translated = label => ['pt', 'en'].every(lang => typeof label?.[lang] === 'string' && label[lang].trim())

export function validateAchievements({ achievements }) {
  if (!Array.isArray(achievements) || !achievements.length) return ['achievements: catálogo vazio']
  const errors = []
  try {
    indexContent(achievements)
  } catch (error) {
    errors.push('achievements: ' + error.message)
  }
  const { journeysEnded, manualResets, stuckResets, ...events } = createCycle().lifetime
  let total = 0
  for (const entry of achievements) {
    const path = 'achievements.' + entry?.id
    if (!entry || !/^[a-z][a-z0-9-]*$/.test(entry.id)) {
      errors.push(path + ': ID inválido')
      continue
    }
    if (!ACHIEVEMENT_CATEGORIES.includes(entry.category)) errors.push(path + ': categoria inválida')
    if (!['journey', 'existence', 'lifetime'].includes(entry.scope)) errors.push(path + ': período inválido')
    if (entry.secret !== undefined && typeof entry.secret !== 'boolean') errors.push(path + ': segredo inválido')
    if (!translated(entry.name) || !translated(entry.description) || (entry.title !== undefined && !translated(entry.title))) {
      errors.push(path + ': tradução PT/EN incompleta')
    }
    if (!positive(entry.points)) errors.push(path + ': pontos inválidos')
    else total += entry.points
    const seen = new Set()
    if (!Array.isArray(entry.goals) || !entry.goals.length) {
      errors.push(path + ': sem metas')
      continue
    }
    for (const goal of entry.goals) {
      if (!goal || !Object.hasOwn(events, goal.event) || seen.has(goal.event) || !positive(goal.target)) {
        errors.push(path + ': meta inválida ou repetida')
      } else seen.add(goal.event)
    }
  }
  if (!Number.isSafeInteger(total)) errors.push('achievements: total de pontos fora do limite')
  return errors
}
