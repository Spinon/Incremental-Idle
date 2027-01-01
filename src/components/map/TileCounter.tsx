import { Layers, LockKeyhole } from 'lucide-react'
import { useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { tileScaling } from '../../modules/world/tileScaling'

interface Props {
  count: number
  scaling: ReturnType<typeof tileScaling>
  en: boolean
}

export default function TileCounter({ count, scaling, en }: Props) {
  const { capped, effective, limit, multiplier, next, nextMultiplier, maxEnraged, unlockedMultiplier } = scaling
  const [open, setOpen] = useState<'hover' | 'focus' | 'pinned' | null>(null)
  const anchor = useRef<HTMLButtonElement>(null)
  const tip = useRef<HTMLDivElement>(null)
  const id = useId()
  const title = en ? 'Tiles placed' : 'Peças colocadas'
  const locked = en ? 'Limit reached' : 'Limite atingido'
  const format = (m: number) => '×' + m.toFixed(2).replace('.', en ? '.' : ',')
  const Icon = capped ? LockKeyhole : Layers

  useLayoutEffect(() => {
    if (!open) return
    const button = anchor.current!
    const panel = tip.current!
    const position = () => {
      const b = button.getBoundingClientRect()
      if (!b.width) return setOpen(null)
      const below = innerHeight - b.bottom - 8
      const above = b.top - 8
      const width = panel.offsetWidth
      const height = panel.scrollHeight + 2
      const right = innerWidth - b.right - 8
      const side = height > Math.max(below, above) && width <= Math.max(right, b.left - 8)
      const down = height <= below || below >= above
      const clamp = (n: number, max: number) => Math.max(8, Math.min(n, max - 8))
      const x = side ? (right >= width ? b.right : b.left - width) : b.x + (b.width - width) / 2
      panel.style.maxHeight = (side ? innerHeight - 16 : Math.max(above, below)) + 'px'
      const y = side ? b.y + (b.height - height) / 2 : down ? b.bottom : b.top - panel.offsetHeight
      panel.style.left = clamp(x, innerWidth - width) + 'px'
      panel.style.top = clamp(y, innerHeight - panel.offsetHeight) + 'px'
    }
    const outside = (e: PointerEvent) => {
      if (!button.contains(e.target as Node) && !panel.contains(e.target as Node)) setOpen(null)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setOpen(null)
    }
    position()
    const size = new ResizeObserver(position)
    size.observe(panel)
    size.observe(button)
    window.addEventListener('pointerdown', outside, true)
    window.addEventListener('keydown', escape, true)
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position, true)
    return () => {
      size.disconnect()
      window.removeEventListener('pointerdown', outside, true)
      window.removeEventListener('keydown', escape, true)
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', position, true)
    }
  }, [open])

  return <span className="ii-tile-counter">
    <button ref={anchor} type="button" data-capped={capped} aria-expanded={!!open}
      aria-label={title + ' ' + count + (capped ? ', ' + locked : '')} aria-describedby={id}
      onPointerEnter={e => { if (e.pointerType === 'mouse' && !e.buttons && !open) setOpen('hover') }}
      onPointerLeave={e => { if (open === 'hover' && !(e.relatedTarget instanceof Node && tip.current?.contains(e.relatedTarget))) setOpen(null) }}
      onFocus={e => { if (e.currentTarget.matches(':focus-visible')) setOpen('focus') }}
      onBlur={() => setOpen(null)}
      onClick={() => setOpen(open === 'pinned' ? null : 'pinned')}>
      <Icon aria-hidden size={16} />{count}
    </button>
    {createPortal(<div ref={tip} role="tooltip" id={id} hidden={!open} className="ii-tile-tip"
      onPointerDown={e => e.preventDefault()}
      onPointerLeave={() => { if (open === 'hover') setOpen(null) }}>
      <strong>{title} <b>{count}</b></strong>
      {Number.isFinite(limit) && <div className="ii-tile-progress" data-capped={capped}>
        {capped ? locked : en ? 'White Tower' : 'Torre Branca'} · {effective}/{limit}
      </div>}
      <dl>
        <div><dt>{en ? 'Encounter bonus · gold and XP' : 'Bônus de encontro · ouro e XP'}</dt><dd>{format(multiplier)}</dd></div>
        <div><dt>{en ? 'Difficulty · enemy stat points' : 'Dificuldade · pontos do inimigo'}</dt><dd>{format(multiplier)}</dd></div>
        <div><dt>{en ? 'Enraged · extra levels' : 'Enfurecidos · níveis extras'}</dt><dd>+1 {en ? 'to' : 'a'} +{maxEnraged}</dd></div>
      </dl>
      {capped ? <>
        <p>{en ? 'Keep placing tiles. Defeat the White Tower Guardian to unlock the next tier.' :
          'Continue colocando peças. Vença o Guardião da Torre Branca para liberar o próximo patamar.'}</p>
        {unlockedMultiplier > multiplier && <b>{en ? 'After victory' : 'Após vencer'} · {format(unlockedMultiplier)}</b>}
      </> : <>
        <p>{en ? 'Next increase at' : 'Próximo aumento em'} {next} {en ? 'tiles' : 'peças'} · {format(nextMultiplier)}</p>
        {Number.isFinite(limit) && <p>{en ? 'Defeat the White Tower Guardian to scale past the limit.' :
          'Vença o Guardião da Torre Branca para superar o limite.'}</p>}
      </>}
    </div>, document.body)}
  </span>
}
