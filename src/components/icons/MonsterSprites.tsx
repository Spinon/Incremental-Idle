import { useLayoutEffect, useRef } from 'react'
import { useBattleStore } from '../../store/battleStore'
import { ATTACK_MS, CONTACT_MS, VICTORY_MS } from '../../modules/fight/clock'
import type { MonsterRarity } from '../../types/monster'
import clips from '../../assets/monsters/clips.json'
import { flamePose, frameIndex, monsterPose, rest } from './monsterMotion'

type Clip = typeof clips.wolf
export const MONSTER_PIXEL_SPRITES: Record<string, Clip> = clips
const urls = import.meta.glob<string>('../../assets/monsters/*.png', {
  eager: true, query: '?url&no-inline', import: 'default',
})

export interface EnemyMotion {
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
  const { speed = 0, attacking = false, hit = false, finishing = false, encounter } = motion ?? {}
  const mini = size === 82
  const zoom = mini ? 54 / 72 : 1
  const images = useRef<Map<string, HTMLImageElement>>(new Map())
  const idle = useRef(0)
  const sample = useRef({ encounter, hit, remaining: -1, ms: 0 })
  const previous = useRef({ encounter, attacking, hit })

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
      schedule()
    }
    const observer = arena ? new ResizeObserver(measure) : null
    if (arena) observer?.observe(arena)

    const cycle = clip.idle.reduce((sum, t) => sum + t, 0)
    const stage = finishing ? 'over:hit' : hit ? 'attacking:hit' : 'attacking'
    const end = hit ? ATTACK_MS : CONTACT_MS
    const start = hit ? CONTACT_MS : 0
    // Lethal blows go straight into the victory hold, bypassing recovery.
    const boundary = finishing ? CONTACT_MS + VICTORY_MS : end
    let remaining = -1, origin = performance.now(), base = start, priorTime = origin
    const prev = previous.current
    // A fast tick can consume the first recovery frames. Always show the
    // impact pose when the live fight lands a hit, even at 3x.
    const impact = hit && prev.attacking && !prev.hit && prev.encounter === encounter
    previous.current = { encounter, attacking, hit }
    const contactUntil = impact ? origin + 50 / Math.max(speed, 1) : 0
    function schedule() {
      if (!raf) raf = requestAnimationFrame(draw)
    }
    const draw = (now: number) => {
      raf = 0
      let ms: number
      if (attacking) {
        const clock = useBattleStore.getState().timeline
        if (clock.stage === stage && remaining !== clock.remaining) {
          remaining = clock.remaining
          const saved = sample.current
          const sameTick = saved.encounter === encounter && saved.hit === hit && saved.remaining === remaining
          base = sameTick ? saved.ms : Math.max(start, boundary - remaining)
          origin = now
        }
        ms = now < contactUntil ? CONTACT_MS : Math.min(end - .001, base + Math.max(0, now - origin) * speed)
        sample.current = { encounter, hit, remaining, ms }
      } else {
        sample.current.remaining = -1
        idle.current = (idle.current + Math.max(0, now - priorTime) * speed) % cycle
        ms = idle.current
      }
      priorTime = now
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
        move(actor, attacking ? monsterPose(id, ms, separation) : rest)
        if (fire && attacking) move(fire, flamePose(ms, separation))
      }
      if (speed > 0) schedule()
    }
    actor.style.transform = ''
    draw(origin)
    return () => {
      observer?.disconnect()
      cancelAnimationFrame(raf)
      for (const image of files.values()) image.onload = null
    }
  }, [id, clip, skin, rarity, size, speed, encounter, attacking, hit, finishing, zoom])

  if (!clip) return null
  const side = clip.size * zoom
  const style = {
    width: side, height: side, left: (size - side) / 2,
    bottom: clip.lift * zoom - side * (128 - clip.pivot) / 128,
    transformOrigin: '50% ' + clip.pivot / 128 * 100 + '%',
    position: 'absolute' as const, imageRendering: 'pixelated' as const, maxWidth: 'none',
  }
  return (
    <span className="relative inline-flex align-bottom pointer-events-none" aria-label={id}
      data-skin={skin} data-rarity={rarity} style={{ width: size, height: size }}>
      <canvas ref={body} width={128} height={128} aria-hidden style={{ ...style,
        filter: variant === 'predator' ? 'drop-shadow(0 0 6px #a855f7)' : undefined }} />
      {id === 'fire_djinn' && <canvas ref={flame} hidden={!attacking} width={128} height={128} aria-hidden style={style} />}
    </span>
  )
}
