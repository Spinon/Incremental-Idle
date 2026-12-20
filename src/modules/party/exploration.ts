import { FOREST_MONSTER_MAP, FOREST_RANDOM_MONSTERS } from '../../data/monsters.ts'
import { buildMonster, estimateMonster } from '../../formulas/monsters.ts'
import { npcEffectiveAttributes, npcLevel } from '../../formulas/npcs.ts'
import type { PlacedTile } from '../../types/map.ts'
import type { MonsterRarity } from '../../types/monster.ts'
import type { PartyNpc } from '../../types/party.ts'
import { stableMonsterForTile } from '../world/encounters.ts'
import { connectedExits, DIR_DELTA, DIRS, gridKey, samePoint, type Point } from '../world/grid.ts'

const MAX_STEPS = 3
const MIN_WIN_CHANCE = 0.55

interface Context {
  grid: Record<string, PlacedTile>
  playerPos: Point
  heroLevel: number
  tilesPlaced: number
}

interface Route {
  point: Point
  steps: number
  previous: Route | null
}

function key(point: Point) {
  return gridKey(point.x, point.y)
}

function canStand(grid: Context['grid'], point: Point) {
  const tile = grid[key(point)]
  return tile?.explored && tile.content.type !== 'dungeonObstacle'
}

function neighbors(grid: Context['grid'], from: Point) {
  // Party ties and patrol rolls use N/S/E/W, not the order printed on the tile.
  const exits = connectedExits(grid, from).filter(point => grid[key(point)].explored)
  const order = (point: Point) => DIRS.findIndex(dir => {
    const { dx, dy } = DIR_DELTA[dir]
    return point.x === from.x + dx && point.y === from.y + dy
  })
  return exits.sort((a, b) => order(a) - order(b))
}

function* routes(grid: Context['grid'], start: Point) {
  const queue: Route[] = [{ point: start, steps: 0, previous: null }]
  const seen = new Set([key(start)])
  for (let i = 0; i < queue.length; i++) {
    const route = queue[i]
    yield route
    for (const point of neighbors(grid, route.point)) {
      const id = key(point)
      if (seen.has(id)) continue
      seen.add(id)
      queue.push({ point, steps: route.steps + 1, previous: route })
    }
  }
}

function startingPoint({ grid, playerPos }: Context, saved: Point): Point {
  const anchor = canStand(grid, playerPos) ? playerPos : { x: 0, y: 0 }
  if (saved && canStand(grid, saved) && canStand(grid, anchor)) {
    for (const { point } of routes(grid, anchor)) {
      if (samePoint(point, saved)) return point
    }
  }
  return { ...anchor }
}

function isTarget(tile: PlacedTile, level: number, playerPos: Point) {
  const { content } = tile
  return !samePoint(tile, playerPos) && tile.level <= level && content.type === 'monster'
    && !content.specialEncounter && !content.bountyQuestId && !content.bountyIsNpc
    && !content.dungeonBossSpellIds && !content.dungeonOriginKey && !content.rescueNpc
    && content.monsterType !== 'demon'
}

function monsterArgs(tile: PlacedTile, tilesPlaced: number) {
  const { monsterType, monsterLevel, monsterRarity } = tile.content
  const template = monsterType
    ? FOREST_MONSTER_MAP.get(monsterType) ?? FOREST_RANDOM_MONSTERS[0]
    : stableMonsterForTile(tile)
  return [template, Math.max(1, monsterLevel ?? tile.level), (monsterRarity ?? 'normal') as MonsterRarity, tilesPlaced] as const
}

function explorerPower(npc: PartyNpc, heroLevel: number, level: number) {
  const attributes = npcEffectiveAttributes(heroLevel, npc)
  return level * 12
    + attributes.forca * 3
    + attributes.vitalidade * 2.2
    + attributes.agilidade * 2
    + attributes.destreza * 2
    + attributes.inteligencia * 2.4
    + attributes.sabedoria * 1.8
    + npc.spellIds.length * 8
}

function battleChance(power: number, enemy: ReturnType<typeof estimateMonster>) {
  const enemyPower = enemy.level * 14 + enemy.atk * 2 + enemy.def * 2 + enemy.maxHp * 0.35 + enemy.magicDamage * 2
  return Math.max(0.2, Math.min(0.92, 0.5 + (power - enemyPower) / Math.max(80, enemyPower * 2)))
}

function rewards(level: number) {
  return {
    xp: Math.max(1, Math.round(10 + level * 4)),
    gold: Math.max(1, Math.round(15 + level * 8)),
  }
}

interface Candidate {
  route: Route
  chance: number
  reward: number
}

function preferred(a: Candidate, b: Candidate) {
  // Below threshold prefer safety. BFS already breaks equal scores by distance and direction.
  if (a.chance >= MIN_WIN_CHANCE && b.chance >= MIN_WIN_CHANCE) {
    return a.reward > b.reward || (a.reward === b.reward && a.chance > b.chance)
  }
  return a.chance > b.chance || (a.chance === b.chance && a.reward > b.reward)
}

function targetStep(start: Point, { grid, playerPos, tilesPlaced }: Context, level: number, power: number) {
  let best: Candidate | null = null
  for (const route of routes(grid, start)) {
    const tile = grid[key(route.point)]
    if (!isTarget(tile, level, playerPos)) continue
    if (!route.steps) return start
    const enemy = estimateMonster(...monsterArgs(tile, tilesPlaced))
    const { xp, gold } = rewards(enemy.level)
    const candidate = { route, chance: battleChance(power, enemy), reward: xp + gold }
    if (!best || preferred(candidate, best)) best = candidate
  }
  if (!best) return null

  // Stop at the first eligible encounter along the winning path, even before the chosen target.
  let stop = best.route.point
  for (let route: Route | null = best.route; route; route = route.previous) {
    if (route.steps === MAX_STEPS || (route.steps < MAX_STEPS && isTarget(grid[key(route.point)], level, playerPos))) {
      stop = route.point
    }
  }
  return stop
}

function fight(tile: PlacedTile, tilesPlaced: number, power: number, random: () => number) {
  const enemy = buildMonster(...monsterArgs(tile, tilesPlaced), random)
  const won = random() < battleChance(power, enemy)
  return {
    won,
    enemyName: enemy.namePt ?? enemy.name,
    enemyNameEn: enemy.nameEn ?? enemy.name,
    enemyLevel: enemy.level,
    ...(won ? rewards(enemy.level) : { xp: 0, gold: 0 }),
    weaponXp: won ? Math.max(3, Math.round(enemy.maxHp * 0.12 + enemy.level * 4)) : 0,
    itemLevel: won && random() < 0.12 ? Math.max(1, enemy.level) : null,
  }
}

export function simulateExplorer(npc: PartyNpc, context: Context, random: () => number) {
  const { grid, playerPos, heroLevel, tilesPlaced } = context
  const start = startingPoint(context, npc.explorerPos)
  if (!canStand(grid, start)) return { position: start, fight: null }
  const level = npcLevel(heroLevel, npc)
  const power = explorerPower(npc, heroLevel, level)
  const position = targetStep(start, context, level, power)
  if (!position) {
    const patrol = neighbors(grid, start).filter(point => !samePoint(point, playerPos))
    return { position: patrol.length ? patrol[Math.floor(random() * patrol.length)] : start, fight: null }
  }
  const tile = grid[key(position)]
  return { position, fight: isTarget(tile, level, playerPos) ? fight(tile, tilesPlaced, power, random) : null }
}
