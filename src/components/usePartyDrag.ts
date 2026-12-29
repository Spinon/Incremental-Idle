import { useEffect, useRef, useState, type PointerEvent, type MouseEvent } from 'react'

type Press = { pointer: number; x: number; y: number; moving: boolean }
type Ghost = { id: string; x: number; y: number; slot?: string }

export function usePartyDrag(
  active: boolean,
  select: (id: string) => void,
  drop: (id: string, slot: string) => void,
  cancel: () => void,
) {
  const root = useRef<HTMLDivElement>(null)
  const press = useRef<Press | null>(null)
  const suppressClick = useRef(false)
  const [ghost, setGhost] = useState<Ghost | null>(null)

  useEffect(() => {
    function stop() {
      if (!active && !press.current) return
      if (press.current) suppressClick.current = true
      press.current = null
      setGhost(null)
      cancel()
    }
    function outside(event: globalThis.PointerEvent) {
      if (event.target instanceof Element && !root.current?.contains(event.target.closest('button'))) stop()
    }
    function key(event: KeyboardEvent) {
      if (event.key === 'Escape') stop()
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', key)
    window.addEventListener('blur', stop)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', key)
      window.removeEventListener('blur', stop)
    }
  }, [active, cancel])

  function destination(event: PointerEvent) {
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-party-slot]')
    return target && root.current?.contains(target) ? target.dataset.partySlot : undefined
  }

  function abort(event: PointerEvent) {
    if (press.current?.pointer !== event.pointerId) return
    if (press.current.moving) cancel()
    press.current = null
    setGhost(null)
  }

  function bind(id: string | null, click: () => void) {
    return {
      onClick(event: MouseEvent) {
        // Captured drags may end with a synthetic click on the original button.
        if (event.detail && suppressClick.current) return
        click()
      },
      onPointerDown(event: PointerEvent<HTMLButtonElement>) {
        if (!event.isPrimary || event.button !== 0) return
        suppressClick.current = false
        if (!id || (event.pointerType !== 'mouse' && !(event.target as Element).closest('[data-grab]'))) return
        press.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, moving: false }
        event.currentTarget.setPointerCapture(event.pointerId)
      },
      onPointerMove(event: PointerEvent) {
        const start = press.current
        if (!start || !id || start.pointer !== event.pointerId) return
        const { clientX: x, clientY: y } = event
        if (!start.moving) {
          if (Math.hypot(x - start.x, y - start.y) < 7) return
          start.moving = true
          suppressClick.current = true
          select(id)
        }
        setGhost({ id, x, y, slot: destination(event) })
      },
      onPointerUp(event: PointerEvent) {
        if (press.current?.pointer !== event.pointerId) return
        const { moving } = press.current
        press.current = null
        if (!moving || !id) return
        setGhost(null)
        const slot = destination(event)
        if (slot) drop(id, slot)
        else cancel()
      },
      onPointerCancel: abort,
      onLostPointerCapture: abort,
    }
  }

  return { root, ghost, bind }
}
