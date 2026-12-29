import { NOVA } from '../lib/nova'
import { effectPicture, pictureStyle } from '../nova/pictures'
import type { Consumable } from '../types/item'

export function ItemGlyph({ item }: { item: Consumable }) {
  if (__UI_NOVA__ && NOVA) return <i className="nv-item" style={pictureStyle(effectPicture(item.effect))} aria-hidden="true" />
  return item.icon
}
