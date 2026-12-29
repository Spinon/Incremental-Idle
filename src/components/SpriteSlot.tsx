import { createContext, useContext, useState, type ReactNode } from 'react'
import './SpriteSlot.css'

// Art dropped in this folder replaces its placeholder by file name, with no code change.
const FILES = import.meta.glob<string>('../assets/sprites/*.png', { eager: true, query: '?url&no-inline', import: 'default' })
const FRAME_MS = 120
// Keep optional sheets in the shell that owns them, including when preloading.
export const SpriteOverrides = createContext<Readonly<Record<string, string>>>({})
export function useSpriteUrl(name: string) {
  return useContext(SpriteOverrides)[name] ?? FILES[`../assets/sprites/${name}.png`]
}

interface Props {
  name: string
  size: number | string
  /** Play a single time in this duration. Otherwise the sheet loops. */
  onceMs?: number
  /** Placeholder shown while the file does not exist. */
  children: ReactNode
}

/** A box for a horizontal sheet of square frames. The image itself tells how many. */
export default function SpriteSlot({ name, size, onceMs, children }: Props) {
  const src = useSpriteUrl(name)
  const timedHit = name === 'white_guardian-attack' && src !== FILES['../assets/sprites/white_guardian-attack.png'] && onceMs !== undefined
  const [frames, setFrames] = useState(1)
  if (!src) return children
  return (
    <span className="sprite-slot" style={{ width: size, height: size }}>
      <img key={src} src={src} alt="" draggable={false}
        onLoad={({ currentTarget: image }) => setFrames(Math.max(1, Math.round(image.naturalWidth / image.naturalHeight)))}
        style={frames > 1 ? {
          animation: timedHit ? `vigia-hit ${onceMs}ms steps(10) both`
            : `sprite-slot ${onceMs ?? frames * FRAME_MS}ms steps(${frames}${onceMs ? ', jump-none' : ''}) ${onceMs ? 'both' : 'infinite'}`,
          ['--end' as string]: onceMs ? `${(1 / frames - 1) * 100}%` : '-100%',
        } : undefined} />
    </span>
  )
}
