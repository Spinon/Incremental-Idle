import type { MonsterTemplate } from '../types/monster'
import type { Biome } from '../types/map'
import { indexContent } from '../core/content.ts'

export const MONSTERS: MonsterTemplate[] = [
  {
    id: 'goblin',
    namePt: 'Goblin',
    nameEn: 'Goblin',
    name: 'Goblin',
    emoji: '👺',
    basePoints: 5,
    pointsPerLevel: 4,
    // Fast and aggressive but fragile
    biomes: ['forest'],
    preferences: { forca: 4, vitalidade: 3, agilidade: 5, destreza: 3, inteligencia: 1, sabedoria: 1 },
    // Goblins are creatures of shadow — weak to divine light
    weakTo: ['lux'],
  },
  {
    id: 'wolf',
    namePt: 'Lobo',
    nameEn: 'Wolf',
    name: 'Lobo',
    emoji: '🐺',
    basePoints: 5,
    pointsPerLevel: 4,
    // Very fast, decent attack, low HP
    biomes: ['forest'],
    preferences: { forca: 4, vitalidade: 2, agilidade: 8, destreza: 5, inteligencia: 1, sabedoria: 1 },
    // Natural creature — weak to fire, resistant to cold (fur)
    weakTo: ['ignis'],
  },
  {
    id: 'slime',
    namePt: 'Slime',
    nameEn: 'Slime',
    name: 'Slime',
    emoji: '🫧',
    basePoints: 7,
    pointsPerLevel: 4,
    // Tanky but slippery — less raw HP, gains some speed, dodge and DR
    biomes: ['forest'],
    preferences: { forca: 2, vitalidade: 7, agilidade: 3, destreza: 2, inteligencia: 1, sabedoria: 1 },
    // Acidic gel — attacks poison; weak to lightning (electrolyte), immune to own venom
    element: 'toxicum',
    statusChance: 0.25,
    weakTo: ['fulgur'],
  },
  {
    id: 'bandit',
    namePt: 'Bandido',
    nameEn: 'Bandit',
    name: 'Bandido',
    emoji: '🗡️',
    basePoints: 5,
    pointsPerLevel: 4,
    // Hard-hitting, evasive, balanced
    biomes: ['forest'],
    preferences: { forca: 5, vitalidade: 3, agilidade: 3, destreza: 5, inteligencia: 1, sabedoria: 1 },
    // Creature of the underworld — weak to celestial/divine energy
    weakTo: ['caelum', 'lux'],
  },
  {
    id: 'giant_spider',
    namePt: 'Aranha Gigante',
    nameEn: 'Giant Spider',
    name: 'Aranha Gigante',
    emoji: '🕷️',
    basePoints: 5,
    pointsPerLevel: 4,
    // Fast and evasive, fragile — high dodge makes it annoying
    biomes: ['forest'],
    preferences: { forca: 2, vitalidade: 2, agilidade: 7, destreza: 7, inteligencia: 1, sabedoria: 1 },
    // Venomous bite — attacks poison; spiders hate fire
    element: 'toxicum',
    statusChance: 0.35,
    weakTo: ['ignis'],
  },
  {
    id: 'demon',
    namePt: 'Demon',
    nameEn: 'Demon',
    name: 'Demon',
    emoji: 'D',
    basePoints: 8,
    pointsPerLevel: 5,
    // Boss-type monster: brutal, sturdy and slightly magical, but not very evasive.
    biomes: [],
    preferences: { forca: 7, vitalidade: 6, agilidade: 2, destreza: 3, inteligencia: 4, sabedoria: 2 },
    element: 'ignis',
    statusChance: 0.22,
    weakTo: ['lux', 'caelum'],
  },
  // Desert. Same point budget as the forest; sprites are placeholders (emoji).
  {
    id: 'scorpion',
    namePt: 'Escorpião',
    nameEn: 'Scorpion',
    name: 'Escorpião',
    emoji: '🦂',
    basePoints: 5,
    pointsPerLevel: 4,
    // Armoured and precise, with a venomous sting
    biomes: ['desert'],
    preferences: { forca: 3, vitalidade: 4, agilidade: 3, destreza: 6, inteligencia: 1, sabedoria: 1 },
    element: 'toxicum',
    statusChance: 0.3,
    trait: 'venom',
    weakTo: ['glacies'],
  },
  {
    id: 'sand_serpent',
    namePt: 'Serpente das Areias',
    nameEn: 'Sand Serpent',
    name: 'Serpente das Areias',
    emoji: '🐍',
    basePoints: 5,
    pointsPerLevel: 4,
    // Strikes hard and fast, but cannot take much
    biomes: ['desert'],
    preferences: { forca: 5, vitalidade: 2, agilidade: 7, destreza: 4, inteligencia: 1, sabedoria: 1 },
    trait: 'ambush',
    weakTo: ['glacies', 'fulgur'],
  },
  {
    id: 'mummy',
    namePt: 'Múmia',
    nameEn: 'Mummy',
    name: 'Múmia',
    emoji: '🧟',
    basePoints: 7,
    pointsPerLevel: 4,
    // Slow and sturdy; its curse weakens the hero's damage reduction
    biomes: ['desert'],
    preferences: { forca: 4, vitalidade: 7, agilidade: 1, destreza: 2, inteligencia: 2, sabedoria: 1 },
    element: 'umbra',
    statusChance: 0.2,
    trait: 'bandages',
    weakTo: ['ignis', 'lux'],
  },
  {
    id: 'vulture',
    namePt: 'Abutre',
    nameEn: 'Vulture',
    name: 'Abutre',
    emoji: '🦅',
    basePoints: 5,
    pointsPerLevel: 4,
    // The most evasive of the desert, light hits
    biomes: ['desert'],
    preferences: { forca: 3, vitalidade: 2, agilidade: 8, destreza: 5, inteligencia: 1, sabedoria: 1 },
    trait: 'scavenger',
    weakTo: ['fulgur'],
  },
  {
    id: 'fire_djinn',
    namePt: 'Djinn de Fogo',
    nameEn: 'Fire Djinn',
    name: 'Djinn de Fogo',
    emoji: '🔥',
    basePoints: 5,
    pointsPerLevel: 4,
    // The caster: burns on hit and hits harder with Fury
    biomes: ['desert'],
    preferences: { forca: 4, vitalidade: 3, agilidade: 3, destreza: 2, inteligencia: 5, sabedoria: 2 },
    element: 'ignis',
    statusChance: 0.25,
    trait: 'kindling',
    weakTo: ['glacies', 'abyssus'],
  },
  {
    id: 'white_guardian',
    namePt: 'Guardião',
    nameEn: 'Guardian',
    name: 'Guardião',
    emoji: '🗿',
    // Always rare (+12). The new budget starts at 14 and grows by 3.6 per level.
    basePoints: 2,
    pointsPerLevel: 3.6,
    // Guards the way to the next floor, never found on the map
    biomes: [],
    preferences: { forca: 4, vitalidade: 5, agilidade: 2, destreza: 3, inteligencia: 3, sabedoria: 2 },
    element: 'lux',
    statusChance: 0.2,
    weakTo: ['umbra', 'abyssus'],
  },
]

export function monstersForBiome(biome: Biome): MonsterTemplate[] {
  return MONSTERS.filter(m => m.biomes.includes(biome))
}

export const FOREST_RANDOM_MONSTERS = monstersForBiome('forest')
export const MONSTER_MAP = indexContent(MONSTERS)

export function monsterName(template: MonsterTemplate, isEn: boolean): string {
  return isEn ? template.nameEn : template.namePt
}

export function pickForestMonster(): MonsterTemplate {
  return FOREST_RANDOM_MONSTERS[Math.floor(Math.random() * FOREST_RANDOM_MONSTERS.length)]
}

export function pickMonsterForBiome(biome: Biome, random = Math.random): MonsterTemplate {
  const candidates = monstersForBiome(biome)
  const pool = candidates.length > 0 ? candidates : FOREST_RANDOM_MONSTERS
  return pool[Math.floor(random() * pool.length)]
}
