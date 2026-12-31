import type { Guard } from '../battle/appearance'
import { ReactionSlot } from '../battle/ReactionSlot'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { startSpriteClock, useSpriteClock } from '../battle/spriteClock'
import type { MonsterRarity } from '../../types/monster'
import clips from '../../assets/monsters/clips.json'
import { frameIndex, monsterPose, rest } from './monsterMotion'

type Clip = typeof clips.wolf
export const MONSTER_PIXEL_SPRITES: Record<string, Clip> = clips
const urls = import.meta.glob<string>('../../assets/monsters/*.png', {
  eager: true, query: '?url&no-inline', import: 'default',
})

export interface EnemyMotion {
  guard?: Guard
  speed: number
  attacking: boolean
  hit: boolean
  finishing: boolean
  encounter: number
}

interface MonsterSpriteProps {
  monsterId: string
  rarity?: MonsterRarity
  enraged?: boolean
  variant?: 'golden' | 'predator' | 'boss'
  size: number
  motion?: EnemyMotion
}

// Each file has idle and attack rows. Request only the equipped layers.
// Both the arena and mini player can use the same decoded browser resources.
function layers(id: string, clip: Clip, rarity: MonsterRarity, variant?: string) {
  const tier = rarity !== 'normal' || id === 'bandit' ? rarity : undefined
  return ['body', ...(clip.tierOnTop ? [variant, tier] : [tier, variant])]
    .filter(Boolean).map(part => id + '-' + part)
}

function paint(canvas: HTMLCanvasElement, images: HTMLImageElement[], frame: number, attack: boolean) {
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, 128, 128)
  for (const image of images) {
    if (image.naturalWidth) ctx.drawImage(image, frame * 128, attack ? 128 : 0, 128, 128, 0, 0, 128, 128)
  }
  canvas.dataset.pose = attack ? 'attack' : 'idle'
  canvas.dataset.frame = String(frame)
}

export function MonsterSprite({ monsterId: id, rarity = 'normal', enraged, variant, size, motion }: MonsterSpriteProps) {
  const body = useRef<HTMLCanvasElement>(null)
  const flame = useRef<HTMLCanvasElement>(null)
  const clip = MONSTER_PIXEL_SPRITES[id]
  const skin = variant === 'golden' ? 'golden' : enraged ? 'enraged' : undefined
  const { guard, speed = 0, attacking = false, hit = false, finishing = false, encounter } = motion ?? {}
  const mini = size === 82
  const zoom = mini ? 54 / 72 : 1
  const images = useRef<Map<string, HTMLImageElement>>(new Map())
  const projectile = useRef<HTMLSpanElement>(null)
  const clock = useSpriteClock()
  const [casting, setCasting] = useState<typeof import('../battle/monsterShot')>()
  useEffect(() => {
    if (id !== 'fire_djinn' || casting) return
    let active = true
    import('../battle/monsterShot').then(mod => { if (active) setCasting(mod) })
    return () => { active = false }
  }, [id, casting])
  useLayoutEffect(() => {
    const actor = body.current, fire = flame.current
    if (!actor || !clip) return
    const host = actor.parentElement!
    let dirty = true, raf = 0, last = -1, separation = 212
    const files = images.current
    const keys = layers(id, clip, rarity, skin)
    const light = id + '-flame'
    const needed = fire ? [...keys, light] : keys
    for (const key of files.keys()) if (!needed.includes(key)) files.delete(key)
    for (const key of needed) {
      let image = files.get(key)
      if (!image) {
        image = new Image()
        image.src = urls['../../assets/monsters/' + key + '.png']
        files.set(key, image)
      }
      image.onload = () => { dirty = true; schedule() }
    }
    const parts = keys.map(key => files.get(key)!)
    const spark = fire ? [files.get(light)!] : []
    const arena = host.closest('.ii-arena, .mini-arena')
    function measure() {
      if (!arena) return
      const scale = host.getBoundingClientRect().width / size
      const hero = arena.querySelector('[aria-label="Hero"]')
      if (!scale || !hero) return
      const a = host.getBoundingClientRect(), b = hero.getBoundingClientRect()
      separation = (a.left + a.width / 2 - b.left - b.width / 2) / (scale * zoom)
      if (separation < 100) separation = 212
    }
    const observer = arena ? new ResizeObserver(() => { measure(); schedule() }) : null
    if (arena) observer?.observe(arena)
    const shot = projectile.current
    if (casting && shot && !attacking) casting.drawProjectile(shot, casting.fireball, null)

    const cycle = clip.idle.reduce((sum, t) => sum + t, 0)
    const origin = performance.now()
    const time = startSpriteClock(clock, { speed, attacking, hit, finishing, encounter }, cycle, origin)
    function schedule() {
      if (!raf) raf = requestAnimationFrame(draw)
    }
    const draw = (now: number) => {
      raf = 0
      const ms = time(now)
      const frame = frameIndex(attacking ? clip.attack : clip.idle, ms)
      if (dirty || frame !== last) {
        paint(actor, parts, frame, attacking)
        if (fire && attacking) paint(fire, spark, frame, true)
        dirty = false
        last = frame
      }
      if (attacking || !actor.style.transform) {
        const move = (node: HTMLElement, pose: typeof rest) => {
          node.style.transform = 'translate(' + pose.x * zoom + 'px,' + pose.y * zoom + 'px) scale(' + pose.scale + ')'
        }
        move(actor, attacking ? monsterPose(id, ms, separation + (guard?.inset?.[id] ?? 0)) : rest)
        if (fire && shot && casting && attacking) {
          const pose = casting.flamePose(ms, separation, guard)
          const flying = 'shot' in pose ? pose.shot : null
          casting.drawProjectile(shot, casting.fireball, flying)
          fire.style.visibility = flying ? 'hidden' : 'visible'
          if (!flying) move(fire, pose)
        }
      }
      if (speed > 0) schedule()
    }
    actor.style.transform = ''
    if (attacking) measure()
    draw(origin)
    return () => {
      observer?.disconnect()
      cancelAnimationFrame(raf)
      for (const image of files.values()) image.onload = null
    }
  }, [id, clip, skin, rarity, size, speed, encounter, attacking, hit, finishing, zoom, guard, clock, casting])

  if (!clip) return null
  const side = clip.size * zoom
  const style = {
    width: side, height: side, left: (size - side) / 2,
    bottom: clip.lift * zoom - side * (128 - clip.pivot) / 128,
    transformOrigin: '50% ' + clip.pivot / 128 * 100 + '%',
    position: 'absolute' as const, imageRendering: 'pixelated' as const, maxWidth: 'none',
  }
  const bodyStyle = { ...style, filter: variant === 'predator' ? 'drop-shadow(0 0 6px #a855f7)' : undefined }
  return (
    <span className="relative inline-flex align-bottom pointer-events-none" aria-label={id}
      data-skin={skin} data-rarity={rarity} style={{ width: size, height: size }}>
      <canvas ref={body} width={128} height={128} aria-hidden style={bodyStyle} />
      {motion && <ReactionSlot id={id} parts={layers(id, clip, rarity, skin)} speed={speed}
        encounter={motion.encounter} style={bodyStyle} />}
      {id === 'fire_djinn' && casting && <casting.ProjectileSprite art={casting.fireball} ref={projectile} zoom={zoom} lift={clip.lift} />}
      {id === 'fire_djinn' && <canvas ref={flame} hidden={!attacking} width={128} height={128} aria-hidden style={style} />}
    </span>
  )
}
