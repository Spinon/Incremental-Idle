import type { PlacedTile } from '../types/map.ts'
import type {
  Quest, QuestType, QuestDifficulty, QuestRewards,
} from '../types/quest.ts'
import { FOREST_MONSTER_MAP, FOREST_MONSTERS, FOREST_RANDOM_MONSTERS, monsterName } from '../data/monsters.ts'
import type { MonsterRarity } from '../types/monster.ts'
import type { Item, Consumable } from '../types/item.ts'
import { generateItem, generateConsumable } from './items.ts'
import { xpForLevel } from '../modules/hero/resources.ts'

// ── Name tables ───────────────────────────────────────────────────────────────

const NPC_NAMES = [
  'Aldric', 'Morrigan', 'Bryn', 'Servius', 'Kael',
  'Elda', 'Vorn', 'Thira', 'Gareth', 'Lysa',
  'Davan', 'Seris', 'Oryn', 'Mira', 'Roth',
]

const NPC_TITLES_PT = [
  'o Traidor', 'o Desertor', 'a Vigarista', 'o Contrabandista',
  'o Fugitivo', 'o Mercenário Renegado', 'a Criminosa', 'o Explorador Corrupto',
  'o Impostor', 'a Saqueadora',
]

const NPC_TITLES_EN = [
  'the Traitor', 'the Deserter', 'the Swindler', 'the Smuggler',
  'the Fugitive', 'the Renegade Mercenary', 'the Criminal', 'the Corrupt Scout',
  'the Impostor', 'the Plunderer',
]

const MONSTER_EPITHETS_PT = [
  'Cruel', 'Sombrio', 'Maldito', 'Feroz', 'Ancião',
  'Chefe', 'Tirano', 'Furioso', 'Amaldiçoado', 'Implacável',
]

const MONSTER_EPITHETS_EN = [
  'Cruel', 'Shadowy', 'Cursed', 'Fierce', 'Elder',
  'Chief', 'Tyrant', 'Furious', 'Damned', 'Relentless',
]

const ESCORT_LOCATIONS_PT = [
  'Posto Avançado', 'Ponto de Observação', 'Acampamento Abandonado',
  'Ruínas Antigas', 'Clareira Misteriosa', 'Borda da Floresta',
]
const ESCORT_LOCATIONS_EN = [
  'Forward Post', 'Lookout Point', 'Abandoned Camp',
  'Ancient Ruins', 'Mysterious Clearing', 'Forest Edge',
]

const DELIVERY_TARGETS_PT = [
  'Suprimentos Urgentes', 'Correspondência Selada', 'Pacote Misterioso',
  'Ervas Medicinais', 'Mapa Secreto',
]
const DELIVERY_TARGETS_EN = [
  'Urgent Supplies', 'Sealed Letter', 'Mysterious Package',
  'Medicinal Herbs', 'Secret Map',
]

// ── Helpers ───────────────────────────────────────────────────────────────────

type Random = () => number

function pickRandom<T>(arr: T[], random: Random): T {
  return arr[Math.floor(random() * arr.length)]
}

function uid(random: Random): string {
  return [random(), random()].map(n => Math.floor(n * 0x100000000).toString(36)).join('_')
}

export function pickQuestDifficulty(random = Math.random): QuestDifficulty {
  const r = random()
  if (r < 0.50) return 'easy'
  if (r < 0.80) return 'medium'
  return 'hard'
}

const DIFFICULTY_MULT: Record<QuestDifficulty, number> = { easy: 1, medium: 2.5, hard: 5 }
const DISTANCE_BY_DIFFICULTY: Record<QuestDifficulty, { min: number; max: number }> = {
  easy:   { min: 5,  max: 7 },
  medium: { min: 8,  max: 10 },
  hard:   { min: 11, max: 16 },
}

export const DIFFICULTY_LABEL_PT: Record<QuestDifficulty, string> = { easy: 'Fácil', medium: 'Média', hard: 'Difícil' }
export const DIFFICULTY_LABEL_EN: Record<QuestDifficulty, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' }

export const DIFFICULTY_COLOR: Record<QuestDifficulty, string> = {
  easy:   'text-green-500',
  medium: 'text-amber-500',
  hard:   'text-red-500',
}

// ── Reward tuning ───────────────────────────────────────────────────────────
// Quest XP is anchored to the hero level curve (xpForLevel) so it stays
// meaningful as the curve changes: an easy quest ≈ 10 % of a level at its
// tile level, a hard bounty ≈ 75 %. Gold, Word Sand, Word Bits, equipment and
// consumables are layered on so completing quests is worth the detour.
const XP_FRACTION:        Record<QuestDifficulty, number> = { easy: 0.10, medium: 0.25, hard: 0.50 }
const BOUNTY_XP_FRACTION: Record<QuestDifficulty, number> = { easy: 0.18, medium: 0.40, hard: 0.75 }
const SAND_MULT:          Record<QuestDifficulty, number> = { easy: 1,    medium: 2,    hard: 3.5  }
const WORD_BITS:          Record<QuestDifficulty, number> = { easy: 0,    medium: 1,    hard: 2    }
const ITEM_CHANCE:        Record<QuestDifficulty, number> = { easy: 0.25, medium: 0.60, hard: 1    }
const CONSUMABLE_CHANCE:  Record<QuestDifficulty, number> = { easy: 0.35, medium: 0.70, hard: 1    }

/** ±15 % variance applied to every numeric reward. */
function rewardVariance(random: Random): number {
  return 0.85 + random() * 0.3
}

function rollQuestRewards(tileLevel: number, difficulty: QuestDifficulty, random: Random, bounty = false): QuestRewards {
  const lvl = Math.max(1, tileLevel)

  const xpFrac = (bounty ? BOUNTY_XP_FRACTION : XP_FRACTION)[difficulty]
  const xp = Math.max(1, Math.round(xpForLevel(lvl) * xpFrac * rewardVariance(random)))

  const goldMult = DIFFICULTY_MULT[difficulty] * (bounty ? 1.6 : 1)
  const gold = Math.round((30 + lvl * 14) * goldMult * rewardVariance(random))

  const rewards: QuestRewards = { xp, gold }

  // Areia de Palavra — always granted.
  const sandMult = SAND_MULT[difficulty] * (bounty ? 1.5 : 1)
  rewards.wordSand = Math.max(1, Math.round((11 + lvl * 3) * sandMult * rewardVariance(random)))

  // Pedaços de Palavra — medium quests and up.
  const bits = WORD_BITS[difficulty] + (bounty ? 1 : 0)
  if (bits > 0) rewards.wordBits = bits

  // Loot is rolled one or two tile levels above the quest for a slight premium.
  const lootLevel = lvl + (difficulty === 'hard' ? 2 : difficulty === 'medium' ? 1 : 0) + (bounty ? 1 : 0)

  const items: Item[] = []
  if (random() < ITEM_CHANCE[difficulty] + (bounty ? 0.25 : 0)) items.push(generateItem(lootLevel, false, random, 'item_quest_' + uid(random)))
  if (bounty && difficulty === 'hard' && random() < 0.5) items.push(generateItem(lootLevel, false, random, 'item_quest_' + uid(random)))
  if (items.length > 0) rewards.items = items

  const consumables: Consumable[] = []
  if (random() < CONSUMABLE_CHANCE[difficulty]) consumables.push(generateConsumable(lootLevel, random, 'con_quest_' + uid(random)))
  if (difficulty === 'hard' && random() < 0.4) consumables.push(generateConsumable(lootLevel, random, 'con_quest_' + uid(random)))
  if (consumables.length > 0) rewards.consumables = consumables

  return rewards
}

function tileDistance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))
}

interface QuestTarget {
  x: number
  y: number
  level: number
  tile?: PlacedTile
  monsterType?: string
  monsterRarity?: MonsterRarity
  future: boolean
}

function placedTargets(
  grid: Record<string, PlacedTile>,
  playerPos: { x: number; y: number },
  difficulty: QuestDifficulty,
  predicate: (tile: PlacedTile) => boolean,
): QuestTarget[] {
  const range = DISTANCE_BY_DIFFICULTY[difficulty]
  return Object.values(grid)
    .filter(t => !(t.x === playerPos.x && t.y === playerPos.y) && predicate(t))
    .map(t => ({ x: t.x, y: t.y, level: t.level, tile: t, future: false }))
    .filter(t => {
      const d = tileDistance(t, playerPos)
      return d >= range.min && d <= range.max
    })
}

function fallbackPlacedTargets(
  grid: Record<string, PlacedTile>,
  playerPos: { x: number; y: number },
  predicate: (tile: PlacedTile) => boolean,
): QuestTarget[] {
  return Object.values(grid)
    .filter(t => !(t.x === playerPos.x && t.y === playerPos.y) && predicate(t))
    .map(t => ({ x: t.x, y: t.y, level: t.level, tile: t, future: false }))
    .sort((a, b) => tileDistance(a, playerPos) - tileDistance(b, playerPos))
}

function futureTargets(
  grid: Record<string, PlacedTile>,
  playerPos: { x: number; y: number },
  difficulty: QuestDifficulty,
  tileLevel: number,
): QuestTarget[] {
  const range = DISTANCE_BY_DIFFICULTY[difficulty]
  const occupied = new Set(Object.values(grid).map(t => `${t.x},${t.y}`))
  const candidates: QuestTarget[] = []

  for (let y = playerPos.y - range.max; y <= playerPos.y + range.max; y++) {
    for (let x = playerPos.x - range.max; x <= playerPos.x + range.max; x++) {
      const d = tileDistance({ x, y }, playerPos)
      if (d < range.min || d > range.max) continue
      if (occupied.has(`${x},${y}`)) continue
      candidates.push({ x, y, level: Math.max(1, tileLevel + (difficulty === 'hard' ? 2 : 1)), future: true })
    }
  }
  return candidates
}

function pickQuestTarget(
  tileLevel: number,
  difficulty: QuestDifficulty,
  grid: Record<string, PlacedTile>,
  playerPos: { x: number; y: number },
  predicate: (tile: PlacedTile) => boolean,
  random: Random,
  allowFuture = false,
  reserved?: ReadonlySet<string>,
): QuestTarget | null {
  const eligible = (tile: PlacedTile) => !reserved?.has(`${tile.x},${tile.y}`) && predicate(tile)
  const placed = placedTargets(grid, playerPos, difficulty, eligible)
  const future = allowFuture ? futureTargets(grid, playerPos, difficulty, tileLevel)
    .filter(t => !reserved?.has(`${t.x},${t.y}`)) : []

  if (difficulty === 'hard' && future.length > 0 && (placed.length === 0 || random() < 0.70)) {
    return pickRandom(future, random)
  }
  if (difficulty === 'medium' && future.length > 0 && random() < 0.25) {
    return pickRandom(future, random)
  }
  if (placed.length > 0) return pickRandom(placed, random)
  if (future.length > 0) return pickRandom(future, random)

  const fallback = fallbackPlacedTargets(grid, playerPos, eligible)
  return fallback[0] ?? null
}

function pickQuestType(grid: Record<string, PlacedTile>, playerPos: { x: number; y: number }, difficulty: QuestDifficulty, random: Random, reserved: ReadonlySet<string>): QuestType {
  const tiles = Object.values(grid)
  const hasUnexplored = tiles.some(t => !t.explored && !(t.x === playerPos.x && t.y === playerPos.y))
  const hasExplored   = tiles.some(t => t.explored  && !(t.x === playerPos.x && t.y === playerPos.y))
  const hasMonster    = tiles.some(t => !t.explored && t.content.type === 'monster')
  const canHunt = tiles.some(t => !t.explored && t.content.type === 'monster' && !t.content.specialEncounter
    && !t.content.bountyQuestId && !reserved.has(`${t.x},${t.y}`) && tileDistance(t, playerPos) > 0)
  const canUseFuture  = difficulty !== 'easy'

  const weights: [QuestType, number][] = [
    ['escort',         hasUnexplored || canUseFuture ? 22 : 0],
    ['delivery',       hasExplored   || canUseFuture ? 20 : 0],
    ['extermination',  hasMonster    || canUseFuture ? 20 : 0],
    ['bounty_monster', canHunt    || canUseFuture ? 15 : 0],
    ['bounty_npc',     canHunt    || canUseFuture ? 10 : 0],
    ['collection',     18],
  ]
  const valid = weights.filter(([, w]) => w > 0)
  if (valid.length === 0) return 'collection'

  const total = valid.reduce((s, [, w]) => s + w, 0)
  let r = random() * total
  for (const [type, weight] of valid) {
    r -= weight
    if (r <= 0) return type
  }
  return valid[valid.length - 1][0]
}

function pickBountyRarity(tileLevel: number, random: Random): MonsterRarity {
  if (tileLevel >= 20 && random() < 0.15) return 'epic'
  if (tileLevel >= 10 && random() < 0.30) return 'rare'
  if (tileLevel >= 5  && random() < 0.50) return 'uncommon'
  return 'normal'
}

// ── Quest generators ──────────────────────────────────────────────────────────

function makeEscort({ tileLevel, difficulty, grid, random, playerPos }: QuestRoll): Quest | null {
  const target = pickQuestTarget(tileLevel, difficulty, grid, playerPos, t => !t.explored, random, difficulty !== 'easy')
  if (!target) return null
  const index = Math.floor(random() * ESCORT_LOCATIONS_PT.length)
  const loc_pt = ESCORT_LOCATIONS_PT[index]
  const loc_en = ESCORT_LOCATIONS_EN[index]
  return {
    id: uid(random), type: 'escort', difficulty, status: 'active', tileLevel,
    title:       `Escolta: ${loc_pt}`,
    titleEn:     `Escort: ${loc_en}`,
    description: `Chegue ao tile (${target.x},${target.y}) sem morrer.`,
    descriptionEn: `Reach tile (${target.x},${target.y}) without dying.`,
    objective:   { type: 'escort', targetX: target.x, targetY: target.y, reached: false },
    rewards:     rollQuestRewards(tileLevel, difficulty, random),
  }
}

function makeDelivery({ tileLevel, difficulty, grid, random, playerPos }: QuestRoll): Quest | null {
  const target = pickQuestTarget(tileLevel, difficulty, grid, playerPos, t => t.explored, random, difficulty !== 'easy')
  if (!target) return null
  const index = Math.floor(random() * DELIVERY_TARGETS_PT.length)
  const item_pt = DELIVERY_TARGETS_PT[index]
  const item_en = DELIVERY_TARGETS_EN[index]
  return {
    id: uid(random), type: 'delivery', difficulty, status: 'active', tileLevel,
    title:       `Entrega: ${item_pt}`,
    titleEn:     `Delivery: ${item_en}`,
    description: `Leve os itens até (${target.x},${target.y}).`,
    descriptionEn: `Bring the items to (${target.x},${target.y}).`,
    objective:   { type: 'delivery', targetX: target.x, targetY: target.y, reached: false },
    rewards:     rollQuestRewards(tileLevel, difficulty, random),
  }
}

function makeExtermination({ tileLevel, difficulty, grid, random, playerPos }: QuestRoll): Quest | null {
  const center = pickQuestTarget(tileLevel, difficulty, grid, playerPos, t => !t.explored && t.content.type === 'monster', random, difficulty !== 'easy')
  if (!center) return null
  const radius = difficulty === 'easy' ? 2 : difficulty === 'medium' ? 3 : 4
  const required = difficulty === 'easy' ? 3 : difficulty === 'medium' ? 6 : 10
  return {
    id: uid(random), type: 'extermination', difficulty, status: 'active', tileLevel,
    title:       'Limpar a Área',
    titleEn:     'Clear the Area',
    description: `Derrote ${required} criaturas em raio ${radius} de (${center.x},${center.y}).`,
    descriptionEn: `Defeat ${required} creatures within radius ${radius} of (${center.x},${center.y}).`,
    objective: {
      type: 'extermination',
      centerX: center.x, centerY: center.y,
      radius, required, killed: 0,
    },
    rewards: rollQuestRewards(tileLevel, difficulty, random),
  }
}

function makeBountyMonster({ tileLevel, difficulty, grid, random, playerPos, reserved }: QuestRoll): Quest | null {
  const target = pickQuestTarget(tileLevel, difficulty, grid, playerPos,
    t => !t.explored && t.content.type === 'monster' && !t.content.specialEncounter && !t.content.bountyQuestId,
    random, difficulty !== 'easy', reserved)
  if (!target) return null
  const template = target.tile
    ? (FOREST_MONSTERS.find(m => m.id === target.tile!.content.monsterType) ?? FOREST_MONSTERS[0])
    : pickRandom(FOREST_RANDOM_MONSTERS, random)
  const index = Math.floor(random() * MONSTER_EPITHETS_PT.length)
  const epithetPt = MONSTER_EPITHETS_PT[index]
  const epithetEn = MONSTER_EPITHETS_EN[index]
  const namePt = `${template.namePt} ${epithetPt}`
  const nameEn = `${epithetEn} ${template.nameEn}`
  const rarity = pickBountyRarity(tileLevel, random)
  return {
    id: uid(random), type: 'bounty_monster', difficulty, status: 'active', tileLevel,
    title:       `Caçada: ${namePt}`,
    titleEn:     `Hunt: ${nameEn}`,
    description: `Procurado em (${target.x},${target.y}).`,
    descriptionEn: `Wanted at (${target.x},${target.y}).`,
    objective: {
      type: 'bounty',
      targetX: target.x, targetY: target.y,
      targetName: namePt, targetNameEn: nameEn,
      monsterType: template.id,
      targetLevel: tileLevel + (difficulty === 'hard' ? 4 : difficulty === 'medium' ? 2 : 1),
      targetRarity: rarity,
      isNpc: false, defeated: false,
    },
    rewards: rollQuestRewards(tileLevel, difficulty, random, true),
  }
}

function makeBountyNpc({ tileLevel, difficulty, grid, random, playerPos, reserved }: QuestRoll): Quest | null {
  const target = pickQuestTarget(tileLevel, difficulty, grid, playerPos,
    t => !t.explored && t.content.type === 'monster' && !t.content.specialEncounter && !t.content.bountyQuestId,
    random, difficulty !== 'easy', reserved)
  if (!target) return null
  const firstName  = pickRandom(NPC_NAMES, random)
  const titleIdx   = Math.floor(random() * NPC_TITLES_PT.length)
  const namePt     = `${firstName} ${NPC_TITLES_PT[titleIdx]}`
  const nameEn     = `${firstName} ${NPC_TITLES_EN[titleIdx]}`
  const rarity     = pickBountyRarity(tileLevel, random)
  return {
    id: uid(random), type: 'bounty_npc', difficulty, status: 'active', tileLevel,
    title:       `Fugitivo: ${namePt}`,
    titleEn:     `Fugitive: ${nameEn}`,
    description: `Capturar em (${target.x},${target.y}).`,
    descriptionEn: `Capture at (${target.x},${target.y}).`,
    objective: {
      type: 'bounty',
      targetX: target.x, targetY: target.y,
      targetName: namePt, targetNameEn: nameEn,
      monsterType: 'bandit',
      targetLevel: tileLevel + (difficulty === 'hard' ? 4 : difficulty === 'medium' ? 2 : 1),
      targetRarity: rarity,
      isNpc: true, defeated: false,
    },
    rewards: rollQuestRewards(tileLevel, difficulty, random, true),
  }
}

export function collectionTarget(monsterType: string | null, en: boolean) {
  const monster = monsterType && FOREST_MONSTER_MAP.get(monsterType)
  return monster ? monsterName(monster, en) : en ? 'Creature' : 'Criatura'
}

export function collectionDescription(monsterType: string | null, required: number, en: boolean) {
  if (!monsterType) return en ? `Defeat ${required} creatures.` : `Derrote ${required} criaturas.`
  return en ? `Defeat ${required} enemies of this type.` : `Derrote ${required} inimigos deste tipo.`
}

function makeCollection({ tileLevel, difficulty, grid, random }: QuestRoll): Quest {
  const monsterTiles = Object.values(grid).filter(t => t.content.type === 'monster')
  const types = [...new Set(monsterTiles.map(t => t.content.monsterType).filter(Boolean))] as string[]
  const monsterType = types.length > 0 ? pickRandom(types, random) : null
  const required = difficulty === 'easy' ? 3 : difficulty === 'medium' ? 7 : 15

  const namePt = collectionTarget(monsterType, false)
  const nameEn = collectionTarget(monsterType, true)
  return {
    id: uid(random), type: 'collection', difficulty, status: 'active', tileLevel,
    title:       `Coleta: ${required}× ${namePt}`,
    titleEn:     `Hunt: ${required}× ${nameEn}`,
    description: collectionDescription(monsterType, required, false),
    descriptionEn: collectionDescription(monsterType, required, true),
    objective: { type: 'collection', monsterType, required, collected: 0 },
    rewards: rollQuestRewards(tileLevel, difficulty, random),
  }
}

// ── Public API ────────────────────────────────────────────────────────────────

interface QuestRoll {
  tileLevel: number
  difficulty: QuestDifficulty
  grid: Record<string, PlacedTile>
  playerPos: { x: number; y: number }
  random: Random
  reserved: ReadonlySet<string>
}

export function generateQuest(
  tileLevel: number,
  grid: Record<string, PlacedTile>,
  playerPos: { x: number; y: number },
  random: Random = Math.random,
  reserved: ReadonlySet<string> = new Set(),
): Quest | null {
  const difficulty = pickQuestDifficulty(random)
  const type = pickQuestType(grid, playerPos, difficulty, random, reserved)
  const roll = { tileLevel, difficulty, grid, playerPos, random, reserved }

  switch (type) {
    case 'escort':         return makeEscort(roll)
    case 'delivery':       return makeDelivery(roll)
    case 'extermination':  return makeExtermination(roll)
    case 'bounty_monster': return makeBountyMonster(roll)
    case 'bounty_npc':     return makeBountyNpc(roll)
    case 'collection':     return makeCollection(roll)
  }
}

export interface BountyTileEntry {
  questId: string
  targetName: string
  targetNameEn: string
  monsterType: string
  targetLevel: number
  targetRarity: MonsterRarity
  isNpc: boolean
}
