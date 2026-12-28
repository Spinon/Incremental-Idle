import type { CSSProperties } from 'react'
import type { NpcClass, PartyNpc } from '../types/party'

// Figures of art/companheiros.png: where the body starts in the frame, and its width. The arcanist still borrows the cleric.
const FIGURES = [[30, 80], [28, 71], [32, 64], [27, 70]]
const FIGURE: Record<NpcClass, number> = { ranger: 0, guardian: 1, arcanist: 2, cleric: 2, rogue: 3 }

export default function Person({ npc, title }: { npc: PartyNpc; title?: string }) {
  const i = FIGURE[npc.class], [x, w] = FIGURES[i]
  return <span className="nv-person" style={{ '--i': i, '--x': x, '--w': w } as CSSProperties} title={title}
    role={title ? 'img' : undefined} aria-label={title} aria-hidden={!title} />
}
