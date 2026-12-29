export type MonsterRarity = 'normal' | 'uncommon' | 'rare' | 'epic' | 'unique'

export interface MonsterPreferences {
  forca:        number
  vitalidade:   number
  agilidade:    number
  destreza:     number
  inteligencia: number
  sabedoria:    number
}

import type { ElementType } from './element'
import type { Biome } from './map'

/** Fight behaviour of a species. The rules live in modules/fight/combat.ts. */
export type MonsterTrait = 'venom' | 'ambush' | 'bandages' | 'scavenger' | 'kindling'

export interface MonsterTemplate {
  id:             string
  namePt:         string
  nameEn:         string
  /** Backward-compatible default display name. Prefer namePt/nameEn in UI. */
  name:           string
  emoji:          string
  /** Attribute points distributed at level 0 */
  basePoints:     number
  /** Attribute points gained per level */
  pointsPerLevel: number
  /** Biomes where this monster can appear through normal tile generation. */
  biomes:         Biome[]
  preferences:    MonsterPreferences
  /** Physical attack element — applies elemental status on hits */
  element?:       ElementType
  /** Probability of applying the element's status per physical hit */
  statusChance?:  number
  trait?:         MonsterTrait
  /** Takes 1.5× damage from these elements */
  weakTo?:        ElementType[]
}
