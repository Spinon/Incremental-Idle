import { CONTACT_MS } from '../../../modules/fight/clock'
import { FRAME_SCALE, sheets } from './batedora'
import { monsterTarget } from '../../battle/target'
import type { WeaponType } from '../../../types/weapon'

// Sample the layout, not the animated transform. The classic arena and the
// mini player use percentage anchors. The scrolling stage has separate sides.
export function meleeReach(canvas: HTMLCanvasElement, target: string, weapon: WeaponType, zoom: number) {
  const field = canvas.closest('.nv-ground, .ii-arena, .mini-fight')
  const unit = canvas.closest('.ii-unit, .mini-hero')
  const enemy = field?.querySelector('.nv-enemy .ii-unit, .ii-enemy .ii-unit, .mini-enemy')
  if (!unit || !enemy) return 0
  const mini = unit.classList.contains('mini-hero')
  const scale = parseFloat(getComputedStyle(unit).scale) || 1
  const left = (el: Element) => parseFloat(getComputedStyle(el).left)
  const gap = field?.classList.contains('nv-ground')
    ? left(enemy.parentElement!) - left(unit.parentElement!)
    : left(enemy) - left(unit)
  if (!(gap > 0)) return 0

  // Effective reach from foot pivot 224 at frame 28, including the dagger's
  // short cutting arc. Aim a little inside the silhouette as the torso moves.
  const edge = monsterTarget(target, 0).x
  const tip = weapon === 'dagger' ? 475 : weapon === 'axe' ? 485 : 498
  const reach = (tip - sheets.attack.pivot) * FRAME_SCALE * zoom
  const destination = gap / scale + edge * .7 * zoom
  // attack-right already translates 88px and scales 1.08 at impact.
  // The mini player has no CSS lunge.
  return Math.max(0, mini ? destination - reach : (destination - 88) / 1.08 - reach)
}

export function reachWeight(ms: number) {
  const phase = ms / CONTACT_MS
  const t = Math.min(1, Math.max(0, phase <= 1 ? (phase - .45) / .55 : 2 - phase))
  return t * t * (3 - 2 * t)
}
