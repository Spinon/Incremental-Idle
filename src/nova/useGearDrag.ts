import { useEffect, useRef, type RefObject } from 'react'

const START_PX = 6
const HOLD_MS = 380
/** The picture stays above the finger. */
const LIFT_PX = 40

export type DragKind = 'item' | 'worn' | 'supply' | 'chest'

/** Where each thing can be dropped. */
function targetsOf(kind: DragKind, slot: string | undefined) {
  const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]
  if (kind === 'item') return all('.ne-body [data-slot]').filter(el => el.dataset.kind === slot)
  if (kind === 'worn') return all('.ne-bag')
  if (kind === 'supply') return all('.nv-belt .ii-items button')
  return all('.ne-opening')
}

/**
 * Drags whatever carries data-drag inside the gear sheet. The mouse drags at once; a finger
 * holds first, so the sheet still scrolls. Nothing here changes React state until the drop.
 */
export function useGearDrag(root: RefObject<HTMLElement | null>, drop: (kind: DragKind, id: string, target: HTMLElement) => void) {
  const onDrop = useRef(drop)
  useEffect(() => { onDrop.current = drop })

  useEffect(() => {
    const sheet = root.current?.closest<HTMLElement>('.nv-sheet')
    if (!sheet) return
    let held: { el: HTMLElement; kind: DragKind; id: string; pointer: number; x: number; y: number; lift: number; ready: boolean; timer: number } | null = null
    let ghost: HTMLElement | null = null
    let targets: HTMLElement[] = []
    let over: HTMLElement | undefined
    let frame = 0

    function place() {
      if (!held || !ghost) return
      const y = held.y - held.lift
      ghost.style.transform = `translate(${held.x}px, ${y}px)`
      const under = document.elementFromPoint(held.x, y)
      over = targets.find(target => target.contains(under))
      for (const target of targets) target.toggleAttribute('data-over', target === over)
    }
    // Near an edge the sheet scrolls towards the place the thing is going to.
    function scroll() {
      if (!held || !ghost) return
      const { top, bottom } = sheet!.getBoundingClientRect(), y = held.y - held.lift
      const step = held.kind === 'supply' || over ? 0 : y < top + 56 ? -9 : y > bottom - 40 && y < bottom + 40 ? 9 : 0
      if (step) {
        sheet!.scrollTop += step
        place()
      }
      frame = requestAnimationFrame(scroll)
    }
    function begin() {
      const { el, kind } = held!
      const picture = el.querySelector('.nv-item, .nv-icon')
      ghost = document.createElement('div')
      ghost.className = 'ne-ghost'
      if (picture) ghost.append(picture.cloneNode())
      document.body.append(ghost)
      el.toggleAttribute('data-taken', true)
      targets = targetsOf(kind, el.dataset.fits)
      for (const target of targets) target.toggleAttribute('data-drop', true)
      scroll()
    }
    function end(dropped: boolean) {
      if (!held) return
      const { el, kind, id, timer } = held, target = over, moved = !!ghost
      window.clearTimeout(timer)
      cancelAnimationFrame(frame)
      ghost?.remove()
      el.removeAttribute('data-taken')
      for (const other of targets) {
        other.removeAttribute('data-drop')
        other.removeAttribute('data-over')
      }
      held = ghost = null
      over = undefined
      targets = []
      if (!moved) return
      // The click that follows a drag is not a click on what is under the pointer.
      const swallow = (event: Event) => { event.stopPropagation(); event.preventDefault() }
      window.addEventListener('click', swallow, { capture: true, once: true })
      window.setTimeout(() => window.removeEventListener('click', swallow, true), 50)
      if (dropped && target) onDrop.current(kind, id, target)
    }

    function down(event: PointerEvent) {
      const el = (event.target as Element).closest<HTMLElement>('[data-drag]')
      if (!el || held || event.button) return
      const touch = event.pointerType !== 'mouse'
      const now = held = { el, kind: el.dataset.drag as DragKind, id: el.dataset.id!, pointer: event.pointerId,
        x: event.clientX, y: event.clientY, lift: touch ? LIFT_PX : 0, ready: !touch, timer: 0 }
      if (touch) now.timer = window.setTimeout(() => { now.ready = true }, HOLD_MS)
    }
    function move(event: PointerEvent) {
      if (!held || event.pointerId !== held.pointer) return
      if (!ghost) {
        if (Math.hypot(event.clientX - held.x, event.clientY - held.y) < START_PX) return
        if (!held.ready) return end(false)
        begin()
      }
      held.x = event.clientX
      held.y = event.clientY
      place()
    }
    const up = (event: PointerEvent) => { if (event.pointerId === held?.pointer) end(true) }
    const cancel = (event: PointerEvent) => { if (event.pointerId === held?.pointer) end(false) }
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') end(false) }
    // Once the finger holds the thing, the sheet must not take the gesture for a scroll.
    const touch = (event: TouchEvent) => { if (held?.ready && event.cancelable) event.preventDefault() }
    const menu = (event: Event) => { if (held) event.preventDefault() }

    sheet.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', key)
    document.addEventListener('touchmove', touch, { passive: false })
    document.addEventListener('contextmenu', menu)
    return () => {
      end(false)
      sheet.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('keydown', key)
      document.removeEventListener('touchmove', touch)
      document.removeEventListener('contextmenu', menu)
    }
  }, [root])
}
