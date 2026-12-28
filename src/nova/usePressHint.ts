import { useEffect, useRef, useState } from 'react'

const HOLD_MS = 450
const SHOW_MS = 4000

/** A long press shows what the mouse shows on hover: the closest title. */
export function usePressHint() {
  const [text, setText] = useState('')
  const timer = useRef(0)
  const shown = useRef(false)
  const start = useRef({ x: 0, y: 0 })
  useEffect(() => () => window.clearTimeout(timer.current), [])

  function cancel() {
    if (!shown.current) window.clearTimeout(timer.current)
  }
  const events = {
    onPointerDownCapture(e: React.PointerEvent) {
      start.current = { x: e.clientX, y: e.clientY }
      window.clearTimeout(timer.current)
      shown.current = false
      setText('')
      if (e.pointerType === 'mouse') return
      const title = (e.target as Element).closest('[title]')?.getAttribute('title')
      if (!title) return
      timer.current = window.setTimeout(() => {
        shown.current = true
        setText(title)
        timer.current = window.setTimeout(() => setText(''), SHOW_MS)
      }, HOLD_MS)
    },
    // A drag is not a long press.
    onPointerMoveCapture(e: React.PointerEvent) {
      if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 8) cancel()
    },
    onPointerUpCapture: cancel,
    onPointerCancelCapture: cancel,
    // Reading about a button must not press it.
    onClickCapture(e: React.MouseEvent) {
      if (!shown.current) return
      shown.current = false
      e.preventDefault()
      e.stopPropagation()
    },
  }
  return { text, events }
}
