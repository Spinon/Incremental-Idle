import { ChevronRight } from 'lucide-react'
import { TWO_HANDED_WEAPONS, WEAPON_LABELS } from '../formulas/weapons'
import type { EquipSlot } from '../types/item'
import type { EquippedWeapons, WeaponType } from '../types/weapon'

// Miniatures share a steel, enamel and gold palette at both slot and preview sizes.
const steel = '#9babd8'
const light = '#edf6ff'
const shade = '#445383'
const blue = '#2652ac'
const gold = '#ffbc41'
const leather = '#984c2a'
const gem = '#d5284a'

function Boot() {
  return <g fill={leather}>
    <path d="M6 8h10l-1 12 2 3v4H4v-4l4-4Z" />
    <path d="M6 10h10M7 15h8M5 25h11" stroke="#edac69" strokeWidth="2" />
    <path d="M8 14h4v3H8z" fill={gold}/>
  </g>
}

const art = {
  head: <>
    <path fill={gem} d="M12 9Q14-1 24 3Q32 7 29 18L25 14V17Q22 7 15 11Z"/>
    <path fill={steel} d="M4 17Q6 4 18 8Q25 10 24 22L20 28H8Z"/>
    <path fill={light} d="M5 16Q9 8 15 9L9 16Z"/>
    <path fill={shade} d="M5 17L20 14 17 26 9 29Z"/>
    <path stroke={light} d="M8 20l2 6m1-7 2 7m1-8 2 6"/>
    <path stroke={gold} strokeWidth="2" d="M4 17l16-3 3 7M14 8l-2 7"/>
    <circle cx="20" cy="15" r="2.5" fill={gold}/>
  </>,
  shoulder: <>
    <path fill={shade} d="M3 26Q6 4 17 4Q27 6 30 19L24 24Q14 19 3 26Z"/>
    <path fill={steel} d="M4 20Q13-7 28 14L22 19Q16 13 4 20Z"/>
    <path stroke={light} strokeWidth="2" d="M8 15Q14 5 20 8"/>
    <path stroke={gold} strokeWidth="2" d="M4 21Q14 13 22 19L28 14M4 26Q16 19 24 24"/>
  </>,
  chest: <>
    <path fill={blue} d="M3 6L10 3Q16 10 22 3L29 6 25 16 24 26 16 30 8 26 7 16Z"/>
    <path fill={steel} d="M5 8L10 6 16 11 22 6 27 8 24 17 16 21 8 17Z"/>
    <path fill={light} d="M9 9l5 3-6 2Zm14 0-5 3 6 2Z"/>
    <path stroke={gold} strokeWidth="2" d="M3 6l5 11 8 4 8-4 5-11M9 23l7 4 7-4M16 9v16"/>
    <path fill={gem} d="M16 10l3 4-3 4-3-4Z"/>
  </>,
  gloves: <g transform="rotate(40 16 16)">
    <path fill={steel} d="M9 3h14l-2 10 3 8-3 6H10L6 16l5-4Z"/>
    <path fill={blue} d="M10 8h12v5H10Z"/>
    <path stroke={gold} strokeWidth="2" d="M9 4h14M10 13h12M9 18h13m-11 2 1 6m3-6 1 6m3-6 1 6"/>
  </g>,
  legs: <>
    <path fill={steel} d="M6 5h20l3 22-10 1-3-13-3 13-10-1Z"/>
    <path fill={blue} d="M5 6h22l-1 5-10 5-10-5ZM4 20l10 1-1 4-10-1Zm14 1 10-1 1 4-10 1Z"/>
    <path stroke={gold} strokeWidth="2" d="M5 7h22M5 19l9 1m4 0 9-1"/>
    <path fill={gold} d="M13 5h6v5h-6Z"/>
  </>,
  feet: <><g transform="translate(10 -3)"><Boot/></g><Boot/></>,
  acc: <>
    <ellipse cx="16" cy="18" rx="10" ry="9" stroke="#995111" strokeWidth="5"/>
    <ellipse cx="16" cy="17" rx="10" ry="9" stroke={gold} strokeWidth="3"/>
    <path fill={gem} stroke={gold} strokeWidth="2" d="M10 7l6-5 6 5-2 6h-8Z"/>
    <path stroke={light} strokeWidth="2" d="M13 8l3-3M22 23l3-4"/>
  </>,
  sword: <>
    <path fill={steel} d="M8 20L24 4 30 2 28 9 12 24Z"/>
    <path fill={light} d="M8 20L24 4 30 2 10 22Z"/>
    <path stroke={leather} strokeWidth="3" d="M3 29l8-8"/>
    <path stroke={gold} strokeWidth="3" d="M5 17l10 10M2 27l3 3"/>
  </>,
  dagger: <>
    <path fill="#e2b18d" d="M11 18Q22 14 28 4L25 13 15 22Z"/>
    <path stroke="#2caa76" strokeWidth="3" d="M5 27l8-8"/>
    <path stroke={gold} strokeWidth="2" d="M8 15l9 9M4 26l2 2"/>
  </>,
  axe: <>
    <path stroke={gem} strokeWidth="3" d="M3 29L25 7"/>
    <path fill={steel} d="M3 17Q5 3 21 2Q15 9 23 10Q26 10 29 8Q31 24 15 28Q22 18 14 15Q8 10 3 17Z"/>
    <path stroke={light} strokeWidth="2" d="M5 13Q8 5 17 4M20 25Q27 21 28 13"/>
    <path fill={gem} stroke={gold} strokeWidth="2" d="M13 12l8-3-1 8-5 1Z"/>
    <path stroke={gold} strokeWidth="3" d="M2 27l3 3m5-12 5 5"/>
  </>,
  staff: <>
    <path stroke="#b36423" strokeWidth="3" d="M4 29L24 8"/>
    <path stroke={gold} strokeWidth="2" fill="#9651ed" d="M16 8L26 3 29 11 22 16 17 14ZM10 19l4 4"/>
    <path stroke={light} strokeWidth="2" d="M19 9l5-3"/>
  </>,
  bow: <>
    <path stroke={steel} d="M4 29L28 3"/>
    <path stroke="#9e4a1b" strokeWidth="4" d="M4 29Q1 2 28 3"/>
    <path stroke={gold} strokeWidth="2" d="M4 29Q1 2 28 3"/>
    <path stroke={leather} strokeWidth="4" d="M7 13l5-5"/>
  </>,
  shield: <>
    <path fill={blue} stroke={gold} strokeWidth="2.5" d="M4 7L16 2 28 7Q27 22 16 29Q5 22 4 7Z"/>
    <path fill={gold} d="M16 5l2 7 7 1-7 3-2 9-2-9-7-3 7-1Z"/>
    <path stroke={light} d="M6 8l10-4"/>
  </>,
}

export function GearIcon({ type }: { type: EquipSlot | WeaponType }) {
  return <svg className="gear-icon" aria-hidden="true" viewBox="0 0 32 32" fill="none"
    stroke="#171425" strokeWidth="1.2" strokeLinejoin="round">{art[type]}</svg>
}

export function Hands({ loadout, isEn, onSelect }: {
  loadout: EquippedWeapons
  isEn: boolean
  onSelect: (type: WeaponType) => void
}) {
  const both = TWO_HANDED_WEAPONS.has(loadout.mainHand)
  const labels = both ? [isEn ? 'Both hands' : 'Duas mãos']
    : isEn ? ['Main', 'Off-hand'] : ['Principal', 'Secundária']
  return <div className="gear-hands">
    {labels.map((label, i) => {
      const type = i ? loadout.offHand : loadout.mainHand
      return <button key={i} onClick={() => onSelect(type ?? loadout.mainHand)}>
        {type && <GearIcon type={type}/>}
        <span><small>{label}</small>{type ? WEAPON_LABELS[type][isEn ? 'en' : 'pt'] : isEn ? 'Empty' : 'Vazia'}</span>
        <ChevronRight size={15}/>
      </button>
    })}
  </div>
}
