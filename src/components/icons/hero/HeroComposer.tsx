import { ReactionSlot } from '../../battle/ReactionSlot'
import { lazy, Suspense, useLayoutEffect, useMemo, useRef } from 'react'
import type { HeroConfig } from '../../../types/hero'
import { DEFAULT_HERO_CONFIG } from '../../../types/hero'
import { ATTACK_MS, CONTACT_MS, VICTORY_MS } from '../../../modules/fight/clock'
import { useBattleStore } from '../../../store/battleStore'
import { FRAME_SCALE, FRAME_SIZE, heroPose, sheets, type Sheet } from './batedora'
import type { HeroMotion } from '../../battle/appearance'
import { meleeReach, reachWeight } from './meleeReach'
import { heroDye } from './HeroDyes'
import { useInventoryStore } from '../../../store/inventoryStore'
import type { EquippedWeapons } from '../../../types/weapon'
import { guardSlots, weaponLayers, weaponPages } from './weaponLayers'
import guards from '../../../assets/hero/forge/guards.webp'
import caster from '../../../assets/hero/staff/runtime/guard.png'
import archer from '../../../assets/hero/bow/runtime/ranged-guard-0.png'

export type { HeroConfig }
export { DEFAULT_HERO_CONFIG }

let warmed: typeof import('./RangedSprite').default | undefined
export async function prepareRangedRenderer() {
  const renderer = await import('./RangedSprite')
  warmed = renderer.default
  return renderer
}
const LazyRanged = lazy(prepareRangedRenderer)
const urls = import.meta.glob<string>('../../../assets/hero/forge/*-*.webp', {
  eager: true, query: '?url&no-inline', import: 'default',
})

function load(src: string) {
  const image = new Image()
  image.src = src
  return image
}

// Keep only the equipped pages reachable. Static portraits and previews
// need just the small guard atlas, never a complete animation.
function loadPages(hands: EquippedWeapons) {
  const layers = weaponLayers(hands)
  const guard = load(layers.length ? guards : hands.mainHand === 'staff' ? caster : archer)
  const clips: Partial<Record<Sheet, HTMLImageElement[]>> = {}
  function pages(sheet: Sheet) {
    return clips[sheet] ??= weaponPages(layers, sheet).map(layer =>
      load(urls['../../../assets/hero/forge/' + sheet + '-' + layer + '.webp']))
  }
  return { layers, guard, pages }
}

interface HeroSpriteProps {
  config?: HeroConfig
  preview?: EquippedWeapons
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
      <RangedSprite key={attack.animation} motion={motion} size={props.size ?? 40} attack={attack} />
    </Suspense>
  }
  return <EquippedSprite {...props} />
}

function EquippedSprite({ size = 40, className, motion, onTravel, preview }: HeroSpriteProps) {
  const equipped = useInventoryStore(s => s.equippedWeapons)
  const { mainHand, offHand } = preview ?? motion?.appearance.hands ?? equipped
  const hands = useMemo(() => ({ mainHand, offHand }), [mainHand, offHand])
  const assets = useRef<ReturnType<typeof loadPages> | null>(null)
  useLayoutEffect(() => {
    assets.current = loadPages(hands)
    return () => { assets.current = null }
  }, [hands])
  const canvas = useRef<HTMLCanvasElement>(null)
  const { speed, encounter } = motion ?? {}
  // The classic arena and the mini player have no scrolling scenery.
  const action = motion?.action
  const target = motion?.target
  const zoom = size / 72
  const extent = FRAME_SIZE * zoom
  useLayoutEffect(() => {
    const el = canvas.current
    const art = assets.current
    if (!el || !art) return
    const context = el.getContext('2d')
    if (!context) return
    const { guard, layers, pages } = art
    let active = true
    const paint = (image: HTMLImageElement, columns: number, frame: number) => {
      const cell = image.naturalWidth / columns
      context.drawImage(image, frame % columns * cell, Math.floor(frame / columns) * cell,
        cell, cell, 0, 0, 288, 288)
    }
    // Never show partial limbs, or a previous weapon while a new set loads.
    if (!el.dataset.pose || el.dataset.main !== mainHand || el.dataset.off !== (offHand ?? 'empty') || !speed) {
      context.clearRect(0, 0, el.width, el.height)
      el.dataset.main = mainHand
      el.dataset.off = offHand ?? 'empty'
      delete el.dataset.pose
      delete el.dataset.frame
      const stand = () => {
        if (!active || el.dataset.pose) return
        if (!layers.length) paint(guard, 1, 0)
        else for (const layer of layers) paint(guard, 4, guardSlots[layer])
        el.style.left = (size - extent) / 2 + 'px'
        el.dataset.pose = 'guard'
      }
      if (guard.naturalWidth) stand()
      else guard.onload = stand
    }
    if (!action || !speed || encounter === undefined) return () => { active = false }
    pages('idle')
    pages('attack')

    // Start at the fraction already consumed by the combat tick. Interpolate
    // between ticks without subscribing React to the persisted clock.
    const clock = useBattleStore.getState().timeline
    const victory = action === 'finish' || action === 'walk'
    const clip = victory && !onTravel ? (action === 'finish' ? 'recover' : 'idle') : action
    const duration = victory ? VICTORY_MS : action === 'swing' ? CONTACT_MS : ATTACK_MS - CONTACT_MS
    const elapsed = action === 'idle' || !clock.remaining ? 0 : Math.max(0, duration - clock.remaining)
    const reach = clip === 'idle' || clip === 'walk' ? 0 : meleeReach(el, target ?? '', mainHand, zoom)
    const start = performance.now()
    let raf = 0
    let last = ''
    const draw = (now: number) => {
      const ms = elapsed + Math.max(0, now - start) * speed
      const { sheet, frame, offset, scale, travel } = heroPose(clip, ms)
      if (reach) {
        const phase = action === 'swing' ? ms : CONTACT_MS + ms
        el.style.translate = reach * reachWeight(phase) + 'px'
      }
      if (victory && onTravel) {
        el.style.transform = `translateX(${offset}px) scale(${scale})`
        onTravel(encounter, travel)
      }
      const images = pages(sheet)
      if (last !== sheet + frame && images.every(img => img.complete && img.naturalWidth)) {
        const { pivot, columns } = sheets[sheet]
        context.clearRect(0, 0, el.width, el.height)
        for (const image of images) paint(image, columns, frame)
        el.style.left = `${size / 2 - pivot * FRAME_SCALE * zoom}px`
        el.style.transformOrigin = `${pivot / 512 * 100}% ${477 / 512 * 100}%`
        el.dataset.frame = String(frame)
        el.dataset.pose = sheet
        last = sheet + frame
      }
      if (action === 'idle' || ms < duration) raf = requestAnimationFrame(draw)
    }
    if (onTravel && (victory || action === 'swing')) {
      pages('bridge')
      pages('walk')
    }
    draw(start)
    return () => {
      active = false
      cancelAnimationFrame(raf)
      el.style.transform = ''
      el.style.translate = ''
    }
  }, [action, target, encounter, speed, size, zoom, onTravel, hands, mainHand, offHand, extent])

  const style = {
    width: extent, height: extent, position: 'absolute' as const,
    bottom: -35 * FRAME_SCALE * zoom, left: (size - extent) / 2,
    filter: 'var(--ii-hero-dye, brightness(1)) drop-shadow(0 2px 8px rgba(0,0,0,0.55))',
  }
  return (
    <span className={className} aria-label="Hero" style={{
      ...(motion && heroDye(motion.appearance.dye)),
      width: size, height: Math.round(size * 1.5), display: 'inline-flex',
      verticalAlign: 'bottom', position: 'relative', overflow: 'visible',
    }}>
      <canvas ref={canvas} width={288} height={288} style={style} />
      {motion?.reactions && <ReactionSlot hands={motion.appearance.hands} speed={motion.speed}
        encounter={motion.encounter} style={style} />}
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
