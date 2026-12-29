import type { Cycle, ProgressEvent } from '../modules/progression/cycle.ts'

type Label = { pt: string; en: string }
export const ACHIEVEMENT_CATEGORIES = ['combat', 'exploration', 'party', 'magic', 'treasure', 'tower'] as const
export type AchievementCategory = typeof ACHIEVEMENT_CATEGORIES[number]
export interface Achievement {
  id: string
  category: AchievementCategory
  name: Label
  description: Label
  scope: keyof Pick<Cycle, 'journey' | 'existence' | 'lifetime'>
  goals: readonly { event: ProgressEvent; target: number }[]
  points: number
  title?: Label
  secret?: boolean
}

const label = (pt: string, en: string) => ({ pt, en })

// IDs and point values are part of the save contract. Each tier pays separately.
export const ACHIEVEMENTS: readonly Achievement[] = [
  {
    id: 'first-victory', category: 'combat', name: label('Primeira vitória', 'First Victory'),
    description: label('Vença o primeiro combate com o herói.', 'Win your first battle with the hero.'),
    scope: 'lifetime', goals: [{ event: 'victories', target: 1 }], points: 10,
  },
  {
    id: 'hold-the-line', category: 'combat', name: label('Linha de frente', 'Hold the Line'),
    description: label('Vença 50 combates com o herói em uma jornada.', 'Win 50 hero battles in one journey.'),
    scope: 'journey', goals: [{ event: 'victories', target: 50 }], points: 25,
    title: label('Vanguarda', 'Vanguard'),
  },
  {
    id: 'thousand-victories', category: 'combat', name: label('Mil vitórias', 'A Thousand Victories'),
    description: label('Acumule 1.000 vitórias com o herói.', 'Win 1,000 battles with the hero across all journeys.'),
    scope: 'lifetime', goals: [{ event: 'victories', target: 1000 }], points: 50,
    title: label('Lenda do campo de batalha', 'Battlefield Legend'),
  },
  {
    id: 'second-wind', category: 'combat', name: label('Segundo fôlego', 'Second Wind'),
    description: label('Acumule 3 derrotas e 100 vitórias com o herói.', 'Record 3 defeats and 100 victories with the hero.'),
    scope: 'lifetime', goals: [{ event: 'defeats', target: 3 }, { event: 'victories', target: 100 }],
    points: 20, secret: true, title: label('Inabalável', 'Unshaken'),
  },
  {
    id: 'vanishing-act', category: 'magic', name: label('A saída era mágica', 'A Magical Exit'),
    description: label('Fuja de um combate por teleporte.', 'Escape a battle by teleporting.'),
    scope: 'lifetime', goals: [{ event: 'escapes', target: 1 }], points: 10, secret: true,
  },
  {
    id: 'first-road', category: 'exploration', name: label('Abrindo caminho', 'Breaking Ground'),
    description: label('Coloque 10 peças no mapa.', 'Place 10 tiles on the map.'),
    scope: 'lifetime', goals: [{ event: 'tilesPlaced', target: 10 }], points: 10,
  },
  {
    id: 'charted-territory', category: 'exploration', name: label('Além da névoa', 'Beyond the Fog'),
    description: label('Explore 50 casas em uma jornada.', 'Explore 50 tiles in one journey.'),
    scope: 'journey', goals: [{ event: 'tilesExplored', target: 50 }], points: 25,
    title: label('Guia da névoa', 'Mist Guide'),
  },
  {
    id: 'long-road', category: 'exploration', name: label('Estrada sem fim', 'The Endless Road'),
    description: label('Explore 500 casas em uma existência.', 'Explore 500 tiles in one existence.'),
    scope: 'existence', goals: [{ event: 'tilesExplored', target: 500 }], points: 50,
    title: label('Andarilho', 'Wayfarer'),
  },
  {
    id: 'first-contract', category: 'party', name: label('Palavra de honra', 'Word of Honor'),
    description: label('Conclua uma missão.', 'Complete a quest.'),
    scope: 'lifetime', goals: [{ event: 'questsCompleted', target: 1 }], points: 10,
  },
  {
    id: 'trusted-hand', category: 'party', name: label('Nome de confiança', 'A Trusted Name'),
    description: label('Conclua 25 missões.', 'Complete 25 quests.'),
    scope: 'lifetime', goals: [{ event: 'questsCompleted', target: 25 }], points: 40,
    title: label('Guardião da palavra', 'Oathkeeper'),
  },
  {
    id: 'two-fronts', category: 'party', name: label('Duas frentes', 'Two Fronts'),
    description: label('Em uma jornada, vença 25 combates com o herói e 25 com exploradores.',
      'Win 25 battles with the hero and 25 with explorers in one journey.'),
    scope: 'journey', goals: [{ event: 'victories', target: 25 }, { event: 'explorerVictories', target: 25 }],
    points: 30, title: label('Estrategista', 'Strategist'),
  },
  {
    id: 'first-spell', category: 'magic', name: label('Duas palavras', 'Two Words'),
    description: label('Crie uma magia.', 'Create a spell.'),
    scope: 'lifetime', goals: [{ event: 'spellsCreated', target: 1 }], points: 10,
  },
  {
    id: 'grimoire', category: 'magic', name: label('Páginas de poder', 'Pages of Power'),
    description: label('Crie 10 magias em uma existência.', 'Create 10 spells in one existence.'),
    scope: 'existence', goals: [{ event: 'spellsCreated', target: 10 }], points: 30,
    title: label('Escriba arcano', 'Arcane Scribe'),
  },
  {
    id: 'locksmith', category: 'treasure', name: label('Chave mestra', 'Master Key'),
    description: label('Abra 10 baús.', 'Open 10 chests.'),
    scope: 'lifetime', goals: [{ event: 'chestsOpened', target: 10 }], points: 15,
  },
  {
    id: 'treasury', category: 'treasure', name: label('Cofres cheios', 'Full Coffers'),
    description: label('Abra 100 baús e ganhe 100.000 de ouro.', 'Open 100 chests and earn 100,000 gold.'),
    scope: 'lifetime', goals: [{ event: 'chestsOpened', target: 100 }, { event: 'goldEarned', target: 100000 }],
    points: 40, title: label('Mestre do tesouro', 'Keeper of the Vault'),
  },
  {
    id: 'underground', category: 'tower', name: label('Sob a torre', 'Beneath the Tower'),
    description: label('Explore 10 casas de dungeon.', 'Explore 10 dungeon tiles.'),
    scope: 'lifetime', goals: [{ event: 'dungeonTilesExplored', target: 10 }], points: 15,
  },
  {
    id: 'red-tower', category: 'tower', name: label('A aura se foi', 'The Aura Fades'),
    description: label('Conquiste uma Torre Vermelha.', 'Conquer a Red Tower.'),
    scope: 'lifetime', goals: [{ event: 'redTowersCleared', target: 1 }], points: 30,
    title: label('Quebra-maldições', 'Cursebreaker'),
  },
  {
    id: 'scarlet-crown', category: 'tower', name: label('Coroa escarlate', 'Scarlet Crown'),
    description: label('Conquiste 3 Torres Vermelhas em uma jornada.', 'Conquer 3 Red Towers in one journey.'),
    scope: 'journey', goals: [{ event: 'redTowersCleared', target: 3 }], points: 60,
    secret: true, title: label('Soberano escarlate', 'Scarlet Sovereign'),
  },
]
