import { createContext, useContext } from 'react'
import type { Interruption } from '../modules/world/interruptions'

// A queued event can belong to an unconfirmed offline preview.
export const ActiveInterruption = createContext<Interruption | undefined>(undefined)
export const useActiveInterruption = () => useContext(ActiveInterruption)
