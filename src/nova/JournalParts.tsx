import type { CSSProperties } from 'react'

// The order of art/diario.png
const NOTES = ['escort', 'delivery', 'extermination', 'bounty', 'collection', 'combat', 'exploration', 'party', 'magic', 'treasure', 'tower',
  'title', 'locked', 'point', 'done', 'failed'] as const

export function Note({ of }: { of: typeof NOTES[number] }) {
  return <i className="nj-note" style={{ '--i': NOTES.indexOf(of) } as CSSProperties} aria-hidden="true" />
}

export function Meter({ value, max, label }: { value: number; max: number; label: string }) {
  return (
    <span className="nv-meter" role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}>
      <i style={{ width: `${Math.min(100, value / max * 100)}%` }} />
    </span>
  )
}
