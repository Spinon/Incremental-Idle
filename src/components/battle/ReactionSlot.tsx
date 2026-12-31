import { lazy, Suspense, useEffect, useState, type CSSProperties } from 'react'
import type { EquippedWeapons } from '../../types/weapon'

export type ReactionProps = {
  speed: number
  encounter: number
  style: CSSProperties
} & ({ hands: EquippedWeapons } | { id: string; parts: string[] })

// No animation chunk for portraits or a stationary first paint. Once mounted,
// keep it across pauses. The normal actor stays visible if art cannot load.
const Layer = lazy(() => import('./ReactionLayer').catch(() => ({ default: () => <></> })))
export function ReactionSlot(props: ReactionProps) {
  const [started, setStarted] = useState(!!props.speed)
  useEffect(() => { if (props.speed) setStarted(true) }, [props.speed])
  if (!started && !props.speed) return null
  return <Suspense fallback={null}><Layer {...props} /></Suspense>
}
