import type { CSSProperties } from 'react'
import {
  BicepsFlexed, CircleDashed, CloudRain, Diamond, Hand, MoveUpRight, Orbit,
  Shield, Shuffle, Sparkles, Tornado, Waves, type LucideIcon,
} from 'lucide-react'
import { WORD_MAP } from '../data/words'
import { cn } from '../lib/utils'
import type { Spell, Word } from '../types/spell'
import type { ElementType } from '../types/element'
import elementBadges from '../assets/elements_spritesheet.png'
import { NOVA } from '../lib/nova'
import './SpellGlyph.css'

export const ELEMENT_TONE: Record<ElementType, { text: string; border: string; bg: string; line: string }> = {
  ignis:   { text: 'text-orange-500', border: 'border-orange-500/60', bg: 'bg-orange-500/10', line: '#f97316' },
  glacies: { text: 'text-sky-400',    border: 'border-sky-400/60',    bg: 'bg-sky-400/10',    line: '#38bdf8' },
  fulgur:  { text: 'text-amber-400',  border: 'border-amber-400/60',  bg: 'bg-amber-400/10',  line: '#fbbf24' },
  umbra:   { text: 'text-violet-400', border: 'border-violet-400/60', bg: 'bg-violet-400/10', line: '#a78bfa' },
  lux:     { text: 'text-yellow-300', border: 'border-yellow-300/60', bg: 'bg-yellow-300/10', line: '#fde047' },
  toxicum: { text: 'text-lime-400',   border: 'border-lime-400/60',   bg: 'bg-lime-400/10',   line: '#a3e635' },
  mortis:  { text: 'text-fuchsia-400', border: 'border-fuchsia-400/60', bg: 'bg-fuchsia-400/10', line: '#e879f9' },
  vitae:   { text: 'text-emerald-400', border: 'border-emerald-400/60', bg: 'bg-emerald-400/10', line: '#34d399' },
  caelum:  { text: 'text-purple-400', border: 'border-purple-400/60', bg: 'bg-purple-400/10', line: '#c084fc' },
  abyssus: { text: 'text-cyan-500',   border: 'border-cyan-500/60',   bg: 'bg-cyan-500/10',   line: '#06b6d4' },
  eternum: { text: 'text-amber-500',  border: 'border-amber-500/60',  bg: 'bg-amber-500/10',  line: '#f59e0b' },
  tempus:  { text: 'text-blue-400',   border: 'border-blue-400/60',   bg: 'bg-blue-400/10',   line: '#60a5fa' },
}

const ELEMENT_BADGE_INDEX: Record<ElementType, number> = {
  ignis: 0,
  glacies: 1,
  fulgur: 2,
  umbra: 3,
  lux: 4,
  toxicum: 5,
  mortis: 6,
  caelum: 7,
  vitae: 8,
  abyssus: 9,
  eternum: 10,
  tempus: 11,
}

export function elementBadgeStyle(element: ElementType): CSSProperties {
  const index = ELEMENT_BADGE_INDEX[element]
  return {
    backgroundImage: `url(${elementBadges})`,
    backgroundSize: '1200% 100%',
    backgroundPosition: `${(index / 11) * 100}% 0%`,
  }
}

export function ElementBadge({ element, size = 24, className }: {
  element: ElementType
  size?: number | string
  className?: string
}) {
  return (
    <span
      aria-hidden="true"
      className={cn('inline-block shrink-0 rounded-full bg-black/40 align-middle shadow-sm', className)}
      style={{ width: size, height: size, ...elementBadgeStyle(element) }}
    />
  )
}

const FORM_GLYPHS: Record<string, LucideIcon> = {
  sagitta: MoveUpRight, manus: Hand, scutum: Shield, unda: Waves, aura: Orbit,
  pluvia: CloudRain, vortex: Tornado, arcanum: Diamond, fortis: BicepsFlexed,
  reformare: CircleDashed, chaos: Shuffle, mutare: Sparkles,
}

// The order of nova/art/formas.png
const PIXEL_FORMS = ['sagitta', 'manus', 'scutum', 'unda', 'aura', 'pluvia', 'vortex', 'arcanum', 'fortis', 'reformare', 'chaos', 'mutare']

export function PixelWord({ id }: { id: string }) {
  const form = PIXEL_FORMS.indexOf(id)
  return form < 0
    ? <span className="nv-disc" style={elementBadgeStyle(id as ElementType)} aria-hidden="true" />
    : <span className="nv-form" style={{ '--i': form } as CSSProperties} aria-hidden="true" />
}

/** The element behind and the other word in the corner, so spells of one element differ. */
function PixelSpell({ spell }: { spell: Spell }) {
  const pair = [spell.word1Id, spell.word2Id]
  if (PIXEL_FORMS.includes(pair[0]) && !PIXEL_FORMS.includes(pair[1])) pair.reverse()
  return <span className="nv-figure" aria-hidden="true"><PixelWord id={pair[0]} /><i><PixelWord id={pair[1]} /></i></span>
}

export function WordGlyph({ word }: { word: Word }) {
  if (word.category === 'element') return <ElementBadge element={word.id as ElementType} size={26} />
  const Icon = FORM_GLYPHS[word.id] ?? Diamond
  return <span aria-hidden="true" className="sb-form"><Icon size={16} /></span>
}

export function SpellGlyph({ spell }: { spell: Spell }) {
  if (__UI_NOVA__ && NOVA) return <PixelSpell spell={spell} />
  const pair = [spell.word1Id, spell.word2Id]
  const elements = pair.filter(id => WORD_MAP.get(id)?.category === 'element') as ElementType[]
  const forms = pair.filter(id => WORD_MAP.get(id)?.category === 'form')
  const Shape = FORM_GLYPHS[forms[0]]
  const Accent = FORM_GLYPHS[forms[1]]
  const tone = elements.length ? ELEMENT_TONE[elements[0]].line : '#adafff'
  return (
    <span className="sb-spell-icon" style={{ color: tone }} aria-hidden="true">
      {Shape ? <Shape /> : <ElementBadge element={elements[0]} size="100%" />}
      {Accent ? <Accent /> : <ElementBadge element={elements[elements.length - 1]} size="46%" />}
    </span>
  )
}
