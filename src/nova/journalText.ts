import type { AchievementCategory } from '../data/achievements'
import type { Cycle } from '../modules/progression/cycle'

type Pair = [pt: string, en: string]

export const CATEGORIES: Record<AchievementCategory, Pair> = {
  combat: ['Combate', 'Combat'], exploration: ['Exploração', 'Exploration'], party: ['Grupo', 'Party'],
  magic: ['Magia', 'Magic'], treasure: ['Tesouro', 'Treasure'], tower: ['Torres', 'Towers'],
}

const BATTLE = {
  victories: ['Vitórias do herói', 'Hero victories'], bossesDefeated: ['Chefes derrotados', 'Bosses defeated'],
  defeats: ['Derrotas', 'Defeats'], escapes: ['Fugas', 'Escapes'],
} satisfies Record<string, Pair>
const PROGRESS = {
  xpEarned: ['Experiência ganha', 'Experience earned'], levelsGained: ['Níveis ganhos', 'Levels gained'],
  goldEarned: ['Ouro recebido', 'Gold earned'], spellsCreated: ['Magias criadas', 'Spells created'],
  chestsOpened: ['Baús abertos', 'Chests opened'], questsCompleted: ['Missões concluídas', 'Quests completed'],
} satisfies Record<string, Pair>
const MAP = {
  tilesPlaced: ['Peças colocadas', 'Tiles placed'], tilesExplored: ['Casas exploradas', 'Tiles explored'],
  dungeonTilesPlaced: ['Peças em masmorras', 'Dungeon tiles placed'],
  dungeonTilesExplored: ['Casas exploradas em masmorras', 'Dungeon tiles explored'],
  redTowersCleared: ['Torres Vermelhas vencidas', 'Red Towers cleared'],
  redTowersBlocked: ['Torres Vermelhas sem encaixe', 'Red Towers blocked'],
} satisfies Record<string, Pair>
const EXPLORERS = {
  explorerVictories: ['Vitórias dos exploradores', 'Explorer victories'],
  explorerDefeats: ['Derrotas dos exploradores', 'Explorer defeats'],
} satisfies Record<string, Pair>
const JOURNEYS = {
  journeysEnded: ['Jornadas encerradas', 'Journeys ended'], manualResets: ['Reinícios manuais', 'Manual resets'],
  stuckResets: ['Reinícios sem encaixe', 'No-move resets'],
} satisfies Record<string, Pair>

export type Counter = keyof Cycle['lifetime']
/** Every counter of a cycle: the compiler complains when a new one is missing. */
export const COUNTERS: Record<Counter, Pair> = { ...BATTLE, ...PROGRESS, ...MAP, ...EXPLORERS, ...JOURNEYS }
export const COUNTER_GROUPS: { name: Pair; counters: Counter[] }[] = [
  { name: ['Luta', 'Battle'], counters: Object.keys(BATTLE) as Counter[] },
  { name: ['Progresso', 'Progress'], counters: Object.keys(PROGRESS) as Counter[] },
  { name: ['Mapa', 'Map'], counters: Object.keys(MAP) as Counter[] },
  { name: ['Exploradores', 'Explorers'], counters: Object.keys(EXPLORERS) as Counter[] },
  { name: ['Jornadas', 'Journeys'], counters: Object.keys(JOURNEYS) as Counter[] },
]
