import type { CSSProperties } from 'react'
import type { ConsumableEffect } from '../types/item'

// The order of art/equipamento.png
const PICTURES = ['head', 'shoulder', 'chest', 'gloves', 'legs', 'feet', 'acc', 'sword', 'dagger', 'axe', 'staff', 'bow', 'shield',
  'stamina', 'mana', 'skip', 'xp', 'effect-shield', 'statBuff', 'physicalDamage', 'enemyDebuff', 'resetAttrs', 'normalizeTile', 'steel']

export const pictureStyle = (name: string) => ({ '--i': PICTURES.indexOf(name) }) as CSSProperties
export const effectPicture = (effect: ConsumableEffect) => effect === 'shield' ? 'effect-shield' : effect
