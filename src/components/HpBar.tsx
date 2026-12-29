import { useLayoutEffect, useRef } from 'react'
import { CircleSlash, Droplet, Flame, Heart, TriangleAlert } from 'lucide-react'

interface MeterProps {
  current: number
  max: number
  label: string
  kind: 'health' | 'mana' | 'fury'
  regen?: number
}

export function MeterChange({ percent }: { percent: number }) {
  const previous = useRef(percent)
  const stripe = useRef<HTMLSpanElement>(null)

  // Keep the last changed interval until it fades, even on unrelated battle ticks.
  useLayoutEffect(() => {
    const from = previous.current
    previous.current = percent
    const band = stripe.current
    if (!band || from === percent || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    band.style.insetInlineStart = Math.min(from, percent) + '%'
    band.style.width = Math.abs(from - percent) + '%'
    band.style.setProperty('--stripe-angle', percent > from ? '-55deg' : '55deg')
    band.getAnimations().forEach(animation => animation.cancel())
    band.animate({ opacity: [1, 1, 0] }, { duration: 550 })
  }, [percent])

  return <span className="ii-combat-stripe" ref={stripe} aria-hidden />
}

export function ResourceBar({ current, max, label, kind, regen }: MeterProps) {
  const value = Math.max(0, Math.floor(current))
  const percent = max > 0 ? Math.min(100, value / max * 100) : 0
  const Icon = kind === 'health' ? Heart : kind === 'mana' ? Droplet : Flame
  const low = kind === 'health' && percent <= 25 && value > 0
  const numbers = `${value}/${Math.round(max)}`
  const title = `${label}: ${numbers}${regen === undefined ? '' : ` +${regen.toFixed(1)}/s`}`

  return (
    <div className="ii-combat-meter" data-kind={kind} data-empty={!value} title={title}
      role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={Math.max(1, max)}
      aria-valuenow={Math.min(value, Math.max(1, max))} aria-valuetext={title}>
      <div className="ii-combat-track">
        <span className={low ? 'ii-combat-fill anim-hp-pulse' : 'ii-combat-fill'} style={{ width: percent + '%' }} />
        <MeterChange percent={percent} />
      </div>
      <span className="ii-combat-gem"><Icon size={13} fill="currentColor" /></span>
      <strong data-long={numbers.length > 11}>{numbers}</strong>
      {!value ? <CircleSlash size={13} /> : low && <TriangleAlert size={14} />}
    </div>
  )
}

interface Props {
  name: string
  level: number
  levelLabel: string
  current: number
  max: number
  label: string
  modifierText?: string
  modifierColor?: string
}

export default function HpBar({ name, level, levelLabel, current, max, label, modifierText, modifierColor }: Props) {
  return (
    <>
      <div className="ii-combatant" title={[name, modifierText].filter(Boolean).join(' · ')}>
        <b>{name}</b>
        {modifierText && <small className={modifierColor}>{modifierText}</small>}
        <span>{levelLabel} {level}</span>
      </div>
      <ResourceBar current={current} max={max} kind="health" label={`${name}: ${label}`} />
    </>
  )
}
