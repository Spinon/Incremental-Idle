import { companionKind, type PartyMemberMode, type PartyNpc, type PartySlot } from '../../types/party.ts'
import type { Point } from '../world/grid.ts'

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

export function assignMember(roster: Roster, slotId: string, id: string | null, position: Point) {
  const slot = roster.slots.find(s => s.id === slotId)
  if (!slot || slot.memberId === id) return
  if (id === null) {
    slot.memberId = null
    return
  }
  const npc = roster.knownNpcs.find(n => n.id === id)
  if (!npc || !accepts(slot, npc)) return
  for (const other of roster.slots) if (other.memberId === id) other.memberId = null
  slot.memberId = id
  if (slot.mode === 'explore') anchor(npc, position)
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
