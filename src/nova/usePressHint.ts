import { useEffect, useRef, useState } from 'react'

const HOLD_MS = 450
const SHOW_MS = 4000

/** A long press shows what the mouse shows on hover: the closest title. */
export function usePressHint() {
  const [text, setText] = useState('')
  const timer = useRef(0)
  const shown = useRef(false)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  function cancel() {
    if (!shown.current) window.clearTimeout(timer.current)
  }
  const events = {
    onPointerDown(e: React.PointerEvent) {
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
    onPointerUp: cancel,
    onPointerCancel: cancel,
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
