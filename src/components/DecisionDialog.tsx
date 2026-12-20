import { useLayoutEffect, useRef, type ReactNode } from 'react'

type Props = {
  titleId: string
  descriptionId?: string
  children: ReactNode
  onCancel?: () => void
  className?: string
  'data-testid'?: string
}

export default function DecisionDialog({ titleId, descriptionId, children, onCancel, className, ...props }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    // A keyboard shortcut must not implicitly choose a save.
    document.getElementById(titleId)?.focus()
    return () => element.close()
  }, [titleId])

  return (
    <dialog {...props} ref={dialog} aria-labelledby={titleId} aria-describedby={descriptionId}
      onCancel={event => { event.preventDefault(); onCancel?.() }}
      onKeyDown={event => {
        if (event.key === 'Escape' && !onCancel) event.preventDefault()
        if (event.key !== 'Tab') return
        // Actions can appear or become disabled while a request is pending.
        const controls = event.currentTarget.querySelectorAll<HTMLElement>('input:enabled, button:enabled')
        const first = controls[0]
        const last = controls[controls.length - 1]
        if (!first || event.target === (event.shiftKey ? first : last) || event.target === document.getElementById(titleId)) {
          event.preventDefault()
          ;(event.shiftKey ? last : first)?.focus()
        }
      }}
      className={className ?? 'm-auto max-h-[95dvh] max-w-[95vw] overflow-y-auto overscroll-contain bg-transparent p-0 backdrop:bg-slate-950/80 backdrop:backdrop-blur-sm'}>
      {children}
    </dialog>
  )
}
