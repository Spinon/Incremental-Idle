export const HERO_SKINS: readonly {
  id: string; name: { pt: string; en: string }; cost: number; dye: [number, number, number]
}[] = [
  { id: 'ember', name: { pt: 'Brasa', en: 'Ember' }, cost: 30, dye: [1.65, .54, .48] },
  { id: 'jade', name: { pt: 'Jade', en: 'Jade' }, cost: 60, dye: [.37, 1.24, 1.06] },
  { id: 'frost', name: { pt: 'Geada', en: 'Frost' }, cost: 90, dye: [.59, 1.15, 1.76] },
  { id: 'amethyst', name: { pt: 'Ametista', en: 'Amethyst' }, cost: 120, dye: [1.18, .64, 1.72] },
]
