import type { Biome } from '../types/map'

/** Text for each biome. Tile and arena colours are keyed by the same ID in CSS. */
export const BIOME_INFO: Record<Biome, {
  arena: { pt: string; en: string }
  /** Escort destinations, same order in both languages. */
  places: { pt: string[]; en: string[] }
}> = {
  forest: {
    arena: { pt: 'Floresta Antiga', en: 'Ancient Forest' },
    places: {
      pt: ['Posto Avançado', 'Ponto de Observação', 'Acampamento Abandonado', 'Ruínas Antigas', 'Clareira Misteriosa', 'Borda da Floresta'],
      en: ['Forward Post', 'Lookout Point', 'Abandoned Camp', 'Ancient Ruins', 'Mysterious Clearing', 'Forest Edge'],
    },
  },
  desert: {
    arena: { pt: 'Deserto', en: 'Desert' },
    places: {
      pt: ['Posto Avançado', 'Ponto de Observação', 'Acampamento Abandonado', 'Templo Soterrado', 'Oásis Escondido', 'Borda das Dunas'],
      en: ['Forward Post', 'Lookout Point', 'Abandoned Camp', 'Buried Temple', 'Hidden Oasis', 'Edge of the Dunes'],
    },
  },
}
