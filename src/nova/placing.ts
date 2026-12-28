import { create } from 'zustand'

/** A spell on its way from the grimoire to the belt: the spell or the slot can come first. */
export const usePlacing = create<{ spellId: string | null; slot: number | null }>()(() => ({ spellId: null, slot: null }))

export const stopPlacing = () => usePlacing.setState({ spellId: null, slot: null })
