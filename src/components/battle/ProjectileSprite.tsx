import { useBattleStore } from '../../store/battleStore'
import type { Ref } from 'react'
import type { sampleProjectile, Projectile } from './projectile'

type Effect = Pick<Projectile, 'cell' | 'size' | 'frames' | 'pivot' | 'layers'> & Partial<Pick<Projectile, 'facing'>>

const urls = import.meta.glob<string>([
  '../../assets/hero/*/*.png', '../../assets/zafir/zafir-shot-*.png', '../../assets/projectiles/*/*.png',
],
  { eager: true, import: 'default', query: '?url&no-inline' })
const sheets = new Map(Object.entries(urls).map(([key, url]) => [key.split('/').pop(), url]))

// The parent is positioned at the attacker's anchor. Its scale covers both
// the trajectory and the art, so the mini player needs no second correction.
export function ProjectileSprite({ art, ref, zoom, lift = 0 }: {
  art: Effect; ref: Ref<HTMLSpanElement>; zoom: number; lift?: number
}) {
  const scale = art.size / art.cell
  return <span aria-hidden style={{ position: 'absolute', pointerEvents: 'none',
    left: '50%', bottom: lift * zoom, width: 0, height: 0, scale: zoom }}>
    <span ref={ref} data-projectile={art.facing} data-charge={art.facing ? undefined : 'gem'} style={{
      position: 'absolute', left: -art.pivot.x * scale, top: -art.pivot.y * scale,
      width: art.size, height: art.size, imageRendering: 'pixelated',
      transformOrigin: `${art.pivot.x * scale}px ${art.pivot.y * scale}px`,
      visibility: 'hidden',
    }}>
      {art.layers.map(url => <span key={url} style={{
        position: 'absolute', inset: 0, backgroundImage: `url("${sheets.get(url) ?? url}")`,
        backgroundSize: `${art.frames * 100}% 100%`, backgroundPositionX: 'var(--shot-x)',
      }} />)}
    </span>
  </span>
}

export function drawProjectile(el: HTMLElement, art: Effect, pose: ReturnType<typeof sampleProjectile>) {
  if (pose?.impact && useBattleStore.getState().directHit?.result === 'miss') pose = null
  el.toggleAttribute(art.facing ? 'data-flying' : 'data-charging', !!pose)
  el.style.visibility = pose ? 'visible' : 'hidden'
  if (pose) {
    el.style.transform = `translate(${pose.x}px, ${pose.y}px) rotate(${pose.angle}rad) scaleX(${pose.flip ? -1 : 1})`
    el.style.setProperty('--shot-x', `${-pose.frame * art.size}px`)
    el.dataset.frame = String(pose.frame)
  }
}
