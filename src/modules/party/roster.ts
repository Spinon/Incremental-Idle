import { companionKind, type PartyMemberMode, type PartyNpc, type PartySlot } from '../../types/party.ts'
import { findNextStep, gridKey, samePoint, type Point } from '../world/grid.ts'
import type { PlacedTile } from '../../types/map.ts'

export const STARTER_NPCS = ['npc_mira_guardian', 'npc_kael_ranger', 'npc_iria_arcanist']

export function starterSlots(): PartySlot[] {
  return Array.from({ length: 3 }, (_, index) => ({
    id: `slot_${index + 1}`,
    memberId: null,
    mode: index === 0 ? 'follow' : 'explore',
  }))
}

type Roster = { slots: PartySlot[]; knownNpcs: PartyNpc[] }

function accepts(slot: PartySlot, npc: PartyNpc) {
  return (slot.allowedKinds ?? ['npc']).includes(companionKind(npc))
}

function anchor(npc: PartyNpc, position: Point) {
  npc.explorerPos = { ...position }
  npc.lastRewardText = null
}

export type Formation = Pick<PartySlot, 'id' | 'memberId' | 'mode'>[]

// History owns only the occupants and modes, never NPCs or slot restrictions.
export function restoreFormation(roster: Roster, formation: Formation, grid: Record<string, PlacedTile>, playerPos: Point) {
  if (formation.length !== roster.slots.length) return false
  const used = new Set<string>()
  for (const [index, { id, memberId, mode }] of formation.entries()) {
    const slot = roster.slots[index]
    if (slot.id !== id || (mode !== 'follow' && mode !== 'explore')) return false
    if (memberId === null) continue
    const npc = roster.knownNpcs.find(n => n.id === memberId)
    if (!npc || used.has(memberId) || !accepts(slot, npc)) return false
    used.add(memberId)
  }
  const canStand = (point: Point) => {
    const tile = grid[gridKey(point.x, point.y)]
    return tile?.explored && tile.content.type !== 'dungeonObstacle'
  }
  const start = canStand(playerPos) ? playerPos : { x: 0, y: 0 }
  if (!canStand(start) && formation.some(slot => slot.mode === 'explore' && slot.memberId)) return false
  formation.forEach(({ memberId, mode }, index) => {
    roster.slots[index].memberId = memberId
    roster.slots[index].mode = mode
    if (mode !== 'explore' || !memberId) return
    const npc = roster.knownNpcs.find(n => n.id === memberId)!
    const pos = npc.explorerPos
    // The map can change while a member is benched. Only traverse explored tiles.
    if (!pos || !canStand(pos) || (!samePoint(start, pos) && !findNextStep(grid, start, pos, -1))) {
      npc.explorerPos = { ...start }
    }
  })
  return true
}

function transfer(roster: Roster, slotId: string, id: string) {
  const slot = roster.slots.find(s => s.id === slotId)
  if (!slot || slot.memberId === id) return
  const npc = roster.knownNpcs.find(n => n.id === id)
  if (!npc || !accepts(slot, npc)) return
  const source = roster.slots.find(s => s.memberId === id)
  const other = roster.knownNpcs.find(n => n.id === slot.memberId)
  if (source && slot.memberId !== null && (!other || !accepts(source, other))) return
  return { slot, source, npc, other }
}

export function canAssign(roster: Roster, slotId: string, id: string) {
  return !!transfer(roster, slotId, id)
}

export function assignMember(roster: Roster, slotId: string, id: string | null, position: Point) {
  if (id === null) {
    const slot = roster.slots.find(s => s.id === slotId)
    if (slot) slot.memberId = null
    return
  }
  const move = transfer(roster, slotId, id)
  if (!move) return
  const { slot, source, npc, other } = move
  if (source) source.memberId = slot.memberId
  slot.memberId = id
  // Only a new explorer starts at the hero. Swapping two patrols keeps both routes.
  if (slot.mode === 'explore' && source?.mode !== 'explore') anchor(npc, position)
  if (source?.mode === 'explore' && slot.mode !== 'explore' && other) anchor(other, position)
}

export function changeMode(roster: Roster, slotId: string, mode: PartyMemberMode, position: Point) {
  const slot = roster.slots.find(s => s.id === slotId)
  if (!slot || slot.mode === mode || (mode !== 'follow' && mode !== 'explore')) return
  slot.mode = mode
  const npc = roster.knownNpcs.find(n => n.id === slot.memberId)
  if (npc && mode === 'explore') anchor(npc, position)
}

export function anchorExplorers(roster: Roster, position: Point) {
  for (const slot of roster.slots) {
    if (slot.mode !== 'explore' || !slot.memberId) continue
    const npc = roster.knownNpcs.find(n => n.id === slot.memberId)
    if (npc) anchor(npc, position)
  }
}

export function restoreRoster(roster: Roster, position: Point, onMap: (pos: Point) => boolean) {
  if (!roster.slots.length) roster.slots = starterSlots()
  const used = new Set<string>()
  for (const npc of roster.knownNpcs) {
    npc.explorerWins ??= 0
    npc.explorerLosses ??= 0
    npc.spellIds ??= []
    if (!npc.explorerPos) anchor(npc, position)
  }
  for (const slot of roster.slots) {
    if (slot.mode !== 'explore' && slot.mode !== 'follow') slot.mode = 'follow'
    const npc = roster.knownNpcs.find(n => n.id === slot.memberId)
    if (!npc || used.has(npc.id) || !accepts(slot, npc)) slot.memberId = null
    else {
      used.add(npc.id)
      if (slot.mode === 'explore' && !onMap(npc.explorerPos)) anchor(npc, position)
    }
  }
}
