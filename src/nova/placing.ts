import { create } from 'zustand'

/** Something on its way to the belt: the spell or item can come first, or the empty slot can. */
interface Placing {
  spellId: string | null
  slot: number | null
  itemId: string | null
  itemSlot: number | null
}
const NOTHING: Placing = { spellId: null, slot: null, itemId: null, itemSlot: null }

export const usePlacing = create<Placing>()(() => NOTHING)

export const stopPlacing = () => usePlacing.setState(NOTHING)
