import { lazy, Suspense, useLayoutEffect, useRef } from 'react'
import type { HeroConfig } from '../../../types/hero'
import { DEFAULT_HERO_CONFIG } from '../../../types/hero'
import { ATTACK_MS, CONTACT_MS, VICTORY_MS } from '../../../modules/fight/clock'
import { useBattleStore } from '../../../store/battleStore'
import { FRAME_SCALE, FRAME_SIZE, heroPose, sheets, type Sheet } from './batedora'
import type { HeroMotion } from '../../battle/appearance'
import { heroDye } from './HeroDyes'
import guard from '../../../assets/hero/batedora/guard.webp'
import idle from '../../../assets/hero/batedora/idle.webp'
import attack from '../../../assets/hero/batedora/attack.webp'
import walk from '../../../assets/hero/batedora/walk.webp'
import bridge from '../../../assets/hero/batedora/bridge.webp'

export type { HeroConfig }
export { DEFAULT_HERO_CONFIG }

let warmed: typeof import('./RangedSprite').default | undefined
export async function prepareRangedRenderer() {
  const renderer = await import('./RangedSprite')
  warmed = renderer.default
  return renderer
}
const LazyRanged = lazy(prepareRangedRenderer)
const urls = { idle, attack, walk, bridge }
const images: Partial<Record<Sheet, HTMLImageElement>> = {}
function load(sheet: Sheet) {
  const image = new Image()
  image.src = urls[sheet]
  images[sheet] = image
}

interface HeroSpriteProps {
  config?: HeroConfig
  size?: number
  className?: string
  motion?: HeroMotion
  onTravel?: (encounter: number, distance: number) => void
}

export function HeroSprite(props: HeroSpriteProps) {
  const { motion } = props
  const attack = motion?.appearance.attack
  if (motion && attack?.kind === 'ranged') {
    const RangedSprite = warmed ?? LazyRanged
    return <Suspense fallback={null}>
      <RangedSprite motion={motion} size={props.size ?? 40} attack={attack} />
    </Suspense>
  }
  return <SwordSprite {...props} />
}

function SwordSprite({ size = 40, className, motion, onTravel }: HeroSpriteProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const { speed, encounter } = motion ?? {}
  // The classic arena and the mini player have no scrolling scenery.
  const action = motion?.action
  const zoom = size / 72
  const extent = FRAME_SIZE * zoom
  useLayoutEffect(() => {
    const el = canvas.current
    if (!el || !action || !speed || encounter === undefined) return
    const context = el.getContext('2d')
    if (!context) return
    if (!images.idle) load('idle')
    if (!images.attack) load('attack')
    if (onTravel && !images.walk) { load('walk'); load('bridge') }

    // Start at the fraction already consumed by the combat tick. Interpolate
    // between ticks without subscribing React to the persisted clock.
    const clock = useBattleStore.getState().timeline
    const victory = action === 'finish' || action === 'walk'
    const clip = victory && !onTravel ? (action === 'finish' ? 'recover' : 'idle') : action
    const duration = victory ? VICTORY_MS : action === 'swing' ? CONTACT_MS : ATTACK_MS - CONTACT_MS
    const elapsed = action === 'idle' || !clock.remaining ? 0 : Math.max(0, duration - clock.remaining)
    const start = performance.now()
    let raf = 0
    let last = ''
    const draw = (now: number) => {
      const ms = elapsed + Math.max(0, now - start) * speed
      const { sheet, frame, offset, scale, travel } = heroPose(clip, ms)
      if (victory && onTravel) {
        el.style.transform = `translateX(${offset}px) scale(${scale})`
        onTravel(encounter, travel)
      }
      const image = images[sheet]
      if (image?.naturalWidth && last !== sheet + frame) {
        const { pivot, columns } = sheets[sheet]
        const cell = image.naturalWidth / columns
        context.clearRect(0, 0, el.width, el.height)
        context.drawImage(image, frame % columns * cell, Math.floor(frame / columns) * cell, cell, cell,
          0, 0, el.width, el.height)
        el.style.left = `${size / 2 - pivot * FRAME_SCALE * zoom}px`
        el.style.transformOrigin = `${pivot / 512 * 100}% ${477 / 512 * 100}%`
        el.style.backgroundImage = 'none'
        el.dataset.pose = sheet
        last = sheet + frame
      }
      if (action === 'idle' || ms < duration) raf = requestAnimationFrame(draw)
    }
    draw(start)
    return () => { cancelAnimationFrame(raf); el.style.transform = '' }
  }, [action, encounter, speed, size, zoom, onTravel])

  const style = {
    width: extent, height: extent, position: 'absolute' as const,
    bottom: -35 * FRAME_SCALE * zoom, left: (size - extent) / 2,
    backgroundImage: `url(${guard})`, backgroundSize: 'contain',
    filter: 'var(--ii-hero-dye, brightness(1)) drop-shadow(0 2px 8px rgba(0,0,0,0.55))',
  }
  return (
    <span className={className} aria-label="Hero" style={{
      ...(motion && heroDye(motion.appearance.dye)),
      width: size, height: Math.round(size * 1.5), display: 'inline-flex',
      verticalAlign: 'bottom', position: 'relative', overflow: 'visible',
    }}>
      {motion ? <canvas ref={canvas} width={288} height={288} style={style} /> : <span style={style} />}
    </span>
  )
}

function rand<T extends number>(max: T): T {
  return (Math.floor(Math.random() * max) + 1) as T
}

export function randomHeroConfig(): HeroConfig {
  return {
    head: rand(3),
    hair: rand(4),
    body: rand(3),
    weapon: Math.floor(Math.random() * 4) as 0 | 1 | 2 | 3,
    legs: rand(3),
  }
}
