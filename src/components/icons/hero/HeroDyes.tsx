import { HERO_SKINS } from '../../../data/skins'

export function heroDye(id: string | null) {
  return { '--ii-hero-dye': id ? 'url("#dye-' + id + '")' : 'brightness(1)' } as React.CSSProperties
}

// Dye the darker leather and metal, preserving highlights, face and hair.
export default function HeroDyes() {
  return <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }}>
    <defs>{HERO_SKINS.map(({ id, dye: [r, g, b] }) => {
      return <filter key={id} id={'dye-' + id} colorInterpolationFilters="sRGB">
        <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 -4 0 0 1.88" result="mask" />
        <feColorMatrix in="SourceGraphic" values={`${r} 0 0 0 0  ${g} 0 0 0 0  ${b} 0 0 0 0  0 0 0 1 0`} />
        <feComposite in2="mask" operator="in" />
        <feComposite in2="SourceGraphic" operator="atop" />
      </filter>
    })}</defs>
  </svg>
}
