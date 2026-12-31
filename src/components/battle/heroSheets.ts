import { useLayoutEffect } from 'react'
import { WEAPON_ATTACKS } from '../../formulas/weapons'
import type { WeaponType } from '../../types/weapon'
import { prepareRangedRenderer } from '../icons/hero/HeroComposer'
import { rangedClips } from './shots'
import type { RangedAnimation } from './appearance'

const urls = import.meta.glob<string>('../../assets/hero/*/runtime/*.{png,webp}', {
  eager: true, import: 'default', query: '?url&no-inline',
})

function image(path: string) {
  const img = new Image()
  img.src = urls['../../assets/hero/' + path]
  return img
}

function sheets(id: RangedAnimation) {
  const { folder, guard, pages } = rangedClips[id]
  const load = (file: string) => image(folder + '/runtime/' + file)
  const first = load(guard)
  let stand: HTMLCanvasElement | undefined
  // Keep this cell resident even when the browser evicts decoded images.
  const ready = first.decode().then(() => {
    const cell = document.createElement('canvas')
    cell.width = cell.height = pages.cell
    cell.getContext('2d')!.drawImage(first, 0, 0)
    stand = cell
  })
  // The shot has to take priority over the long idle loop. The first page
  // includes the draw, release and impact. The recovery can follow later.
  const attack: HTMLImageElement[] = []
  let idle: HTMLImageElement | undefined
  let started = false
  const listeners = new Set<() => void>()
  const notify = () => listeners.forEach(draw => draw())
  void ready.then(notify, notify)
  async function prepare() {
    if (started) return
    started = true
    for (const [index, page] of pages.attack.entries()) {
      const img = load(page.file)
      attack[index] = img
      await img.decode()
      notify()
    }
    idle = load(pages.idle)
    await idle.decode()
    notify()
  }
  return {
    get stand() { return stand },
    prepare: () => { void prepare().catch(() => { started = false }) },
    listen(draw: () => void) { listeners.add(draw); return () => listeners.delete(draw) },
    frame(attacking: boolean, frame: number) {
      if (!attacking) return { img: idle, index: frame }
      let page = pages.attack.length - 1
      while (page > 0 && pages.attack[page].start > frame) page--
      return { img: attack[page], index: frame - pages.attack[page].start }
    },
  }
}

const cache = new Map<RangedAnimation, ReturnType<typeof sheets>>()
export function heroSheets(id: RangedAnimation) {
  const assets = cache.get(id) ?? sheets(id)
  cache.set(id, assets)
  return assets
}

// The inventory is opened before the forge. Only prefetch the small guards.
export function useWeaponGuards() {
  useLayoutEffect(() => {
    void prepareRangedRenderer().catch(() => { /* lazy import can retry on mount */ })
    for (const entry of Object.values(WEAPON_ATTACKS)) {
      if (entry.kind === 'ranged') heroSheets(entry.animation)
    }
  }, [])
}

export function useWeaponPreview(type: WeaponType) {
  useLayoutEffect(() => {
    const entry = WEAPON_ATTACKS[type]
    if (entry.kind === 'ranged') heroSheets(entry.animation).prepare()
  }, [type])
}
