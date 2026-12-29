import { useEffect, useRef } from 'react'
import type { Biome } from '../types/map'

const PIXEL = 3
const FRAME_MS = 48

/** Fireflies or falling leaves in the Forest, sand on the wind in the Desert. */
export default function NovaMotes({ biome, night, moving }: { biome: Biome; night: boolean; moving: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = canvas.current!
    const ctx = el.getContext('2d')
    if (!moving || !ctx) return
    const desert = biome === 'desert'
    let motes: { x: number; y: number; phase: number; pace: number }[] = []
    const seed = () => {
      el.width = Math.ceil(el.clientWidth / PIXEL)
      el.height = Math.ceil(el.clientHeight / PIXEL)
      motes = Array.from({ length: desert ? 46 : night ? 22 : 16 }, () => ({
        x: Math.random() * el.width, y: Math.random() * el.height * 0.86, phase: Math.random() * 6.3, pace: 0.4 + Math.random(),
      }))
    }
    const draw = () => {
      const now = performance.now()
      ctx.clearRect(0, 0, el.width, el.height)
      for (const mote of motes) {
        if (desert) {
          mote.x += mote.pace * 1.7
          if (mote.x > el.width) mote.x = -8
          ctx.fillStyle = night ? (mote.pace > 1 ? '#cfc4ea88' : '#8f86bb66') : mote.pace > 1 ? '#fff0c0' : '#f3c98299'
          ctx.fillRect(mote.x | 0, (mote.y + Math.sin(now / 700 + mote.phase) * 4) | 0, (2 + mote.pace * 4) | 0, 1)
          continue
        }
        if (!night) {
          mote.y += mote.pace * 0.5
          if (mote.y > el.height) mote.y = -4
          const x = (mote.x + Math.sin(now / 900 + mote.phase) * 9) | 0
          ctx.fillStyle = mote.pace > 0.9 ? '#e8f08a' : '#7fb04a'
          ctx.fillRect(x, mote.y | 0, 3, 2)
          ctx.fillStyle = '#4f7f2e'
          ctx.fillRect(x + 1, (mote.y | 0) + 1, 3, 1)
          continue
        }
        if (Math.sin(now / 900 * mote.pace + mote.phase) < 0) continue
        const x = (mote.x + Math.sin(now / 2600 + mote.phase) * 14) | 0
        const y = (mote.y + Math.cos(now / 3100 + mote.phase * 2) * 9) | 0
        ctx.fillStyle = '#c9e35a55'
        ctx.fillRect(x - 1, y - 1, 3, 3)
        ctx.fillStyle = '#f7ffb0'
        ctx.fillRect(x, y, 1, 1)
      }
    }
    const observer = new ResizeObserver(seed)
    observer.observe(el)
    const timer = window.setInterval(draw, FRAME_MS)
    return () => { observer.disconnect(); window.clearInterval(timer) }
  }, [biome, night, moving])
  return <canvas ref={canvas} className="nv-motes" aria-hidden="true" />
}
