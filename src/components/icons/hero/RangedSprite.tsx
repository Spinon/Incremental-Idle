import { ReactionSlot } from '../../battle/ReactionSlot'
import { useLayoutEffect, useRef } from 'react'
import { sampleProjectile } from '../../battle/projectile'
import { projectiles, shotTarget, rangedClips, chargePose, staffCharge } from '../../battle/shots'
import { drawProjectile, ProjectileSprite } from '../../battle/ProjectileSprite'
import { startSpriteClock, useSpriteClock } from '../../battle/spriteClock'
import { frameIndex } from '../monsterMotion'
import type { HeroMotion } from '../../battle/appearance'
import type { WeaponAttack } from '../../../types/weapon'
import { heroDye } from './HeroDyes'
import { heroSheets } from '../../battle/heroSheets'

export default function RangedSprite({ motion, size, attack }: {
  motion: HeroMotion; size: number; attack: Extract<WeaponAttack, { kind: 'ranged' }>
}) {
  const art = projectiles[attack.projectile]
  const { sheet, pages } = rangedClips[attack.animation]
  const body = useRef<HTMLCanvasElement>(null)
  const charge = useRef<HTMLSpanElement>(null)
  const projectile = useRef<HTMLSpanElement>(null)
  const clock = useSpriteClock()
  const { action, speed, encounter, target } = motion
  const attacking = action === 'swing' || action === 'recover' || action === 'finish'
  const clip = attacking ? sheet.attack : sheet.idle
  const zoom = size / 72

  useLayoutEffect(() => {
    const canvas = body.current!
    const fire = projectile.current!
    const host = canvas.parentElement!
    const ctx = canvas.getContext('2d')!
    const assets = heroSheets(attack.animation)
    assets.prepare()
    const origin = performance.now()
    const time = startSpriteClock(clock, { encounter, speed, attacking,
      hit: action === 'recover' || action === 'finish', finishing: action === 'finish' },
      sheet.idle.durationMs, origin, typeof art.frameMs === 'number' ? art.frameMs : art.frameMs[art.impactFrame])
    let raf = 0, last = -1, gap = sheet.reference.distance
    const arena = host.closest('.ii-arena, .mini-fight, .nv-ground')
    function schedule() {
      if (!raf) raf = requestAnimationFrame(draw)
    }
    function measure() {
      const enemy = arena?.querySelector('.ii-enemy .ii-unit, .mini-enemy, .nv-enemy .ii-unit')
      const a = host.getBoundingClientRect()
      if (!enemy || !a.width) return
      const b = enemy.getBoundingClientRect()
      gap = (b.left + b.width / 2 - a.left - a.width / 2) * 72 / a.width
    }
    function draw(now: number) {
      raf = 0
      const ms = time(now)
      const frame = frameIndex(clip.frameMs, ms)
      const { img: image, index } = assets.frame(attacking, frame)
      const ready = image && image.complete && image.naturalWidth > 0
      const { stand } = assets
      if (!ready && stand && last === -1) {
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(stand, 0, 0, canvas.width, canvas.height)
        canvas.dataset.pose = 'guard'
        last = -2
      }
      if (ready && frame !== last) {
        const { columns } = clip
        const { cell } = pages
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(image, index % columns * cell, Math.floor(index / columns) * cell,
          cell, cell, 0, 0, canvas.width, canvas.height)
        canvas.dataset.pose = attacking ? 'attack' : 'idle'
        canvas.dataset.frame = String(frame)
        last = frame
      }
      if (charge.current) drawProjectile(charge.current, staffCharge, attacking && ready ? chargePose(ms) : null)
      drawProjectile(fire, art, attacking
        ? sampleProjectile(sheet.initiator, shotTarget(attack.projectile, target, gap), art, ms) : null)
      if (speed > 0) schedule()
    }
    const unsubscribe = assets.listen(schedule)
    const observer = new ResizeObserver(() => { measure(); schedule() })
    if (attacking && arena) {
      observer.observe(arena)
      measure()
    }
    draw(origin)
    return () => {
      unsubscribe()
      observer.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [action, speed, encounter, target, art, sheet, pages, attack.animation, attack.projectile, attacking, clip, clock])

  const style = {
    position: 'absolute' as const, width: sheet.size * zoom, height: sheet.size * zoom,
    bottom: -(sheet.idle.cell - sheet.idle.pivot.y) * sheet.scale * zoom,
    left: size / 2 - sheet.idle.pivot.x * sheet.scale * zoom,
    filter: 'var(--ii-hero-dye, brightness(1)) drop-shadow(0 2px 8px rgba(0,0,0,0.55))',
  }
  return <span aria-label="Hero" data-ranged={attack.animation} style={{ ...heroDye(motion.appearance.dye), width: size, height: Math.round(size * 1.5),
    display: 'inline-flex', verticalAlign: 'bottom', position: 'relative', overflow: 'visible' }}>
    <canvas ref={body} data-main={motion.appearance.hands.mainHand} data-off={motion.appearance.hands.offHand} width={288} height={288} style={{
      ...style,
      bottom: -(clip.cell - clip.pivot.y) * sheet.scale * zoom,
      left: size / 2 - clip.pivot.x * sheet.scale * zoom,
    }} />
    {motion.reactions && <ReactionSlot hands={motion.appearance.hands} speed={speed} encounter={encounter} style={style} />}
    {attack.animation === 'casting' && <ProjectileSprite ref={charge} art={staffCharge} zoom={zoom} />}
    <ProjectileSprite ref={projectile} art={art} zoom={zoom} />
  </span>
}
