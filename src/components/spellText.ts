import { ALL_WORDS, wordMeaning as elementLabel } from '../data/words'
import { ELEMENT_PRISM } from '../types/element'
import type { ElementType } from '../types/element'
import type { DerivedStats } from '../types/hero'
import type { Spell, SpellRarity } from '../types/spell'

// What the spellbook says about words, spells and elements, for both interfaces.

export const RARITY_LABEL: Record<SpellRarity, string> = {
  common: 'Comum', uncommon: 'Incomum', rare: 'Raro', epic: 'Épico', unique: 'Único',
}
export const RARITY_LABEL_EN: Record<SpellRarity, string> = {
  common: 'Common', uncommon: 'Uncommon', rare: 'Rare', epic: 'Epic', unique: 'Unique',
}
export const SPELL_EFFECT_TYPES = ['damage', 'heal', 'buff', 'debuff', 'utility', 'fizzle'] as const
export const SPELL_RARITIES: SpellRarity[] = ['common', 'uncommon', 'rare', 'epic', 'unique']
export type SpellEffectFilter = 'all' | typeof SPELL_EFFECT_TYPES[number]
export type SpellRarityFilter = 'all' | SpellRarity

export const PERCENT_EFFECT_STATS = new Set([
  'attackSpeed', 'dodgeChance', 'critChance', 'critDamage', 'damageReduction',
  'healBonus', 'moveSpeed', 'dropChance', 'xpBonus',
])

const STAT_LABEL: Record<string, { pt: string; en: string }> = {
  atk: { pt: 'ATK', en: 'ATK' },
  def: { pt: 'DEF', en: 'DEF' },
  attackSpeed: { pt: 'Vel. Atk', en: 'Atk Speed' },
  dodgeChance: { pt: 'Esquiva', en: 'Dodge' },
  magicDamage: { pt: 'Dano mágico', en: 'Magic damage' },
  critChance: { pt: 'Crit', en: 'Crit' },
  critDamage: { pt: 'Dano Crit', en: 'Crit Dmg' },
  damageReduction: { pt: 'Reducao', en: 'Reduction' },
  healBonus: { pt: 'Cura', en: 'Heal' },
  staminaRegen: { pt: 'Stamina/s', en: 'Stamina/s' },
  manaRegen: { pt: 'Mana/s', en: 'Mana/s' },
  vision: { pt: 'Visao', en: 'Vision' },
  moveSpeed: { pt: 'Movimento', en: 'Move Spd' },
  dropChance: { pt: 'Drop', en: 'Drop' },
  xpBonus: { pt: 'XP', en: 'XP' },
  maxHp: { pt: 'HP Max', en: 'Max HP' },
}

export function fmtNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1).replace(/\.0$/, '')
}

export function fmtPercent(value: number): string {
  return `${(value * 100).toFixed(1).replace(/\.0$/, '')}%`
}

function statLabel(stat: string, isEn: boolean): string {
  return (isEn ? STAT_LABEL[stat]?.en : STAT_LABEL[stat]?.pt) ?? stat
}

function formatStatAdd(stat: string, value: number, isEn: boolean): string {
  const amount = PERCENT_EFFECT_STATS.has(stat) ? fmtPercent(value) : fmtNumber(value)
  return `+${amount} ${statLabel(stat, isEn)}`
}

function formatElementList(elements: string[], isEn: boolean): string {
  return elements.map(element => elementLabel(element, isEn)).join(', ')
}

function formatDebuffMult(mult: number): string {
  return `-${fmtPercent(1 - mult)}`
}

export function spellRawAmount(spell: Spell, derived: DerivedStats): number {
  const { base = 0, scaling = 0, scalingStat } = spell.effect
  const statValue = scalingStat ? (derived[scalingStat] as number) : 0
  return Math.max(1, base + scaling * statValue)
}

export function cappedDuration(duration: number | undefined, maxDuration?: number): number | undefined {
  if (duration === undefined) return undefined
  return Math.min(duration, maxDuration ?? duration)
}

export function spellEffectSummary(spell: Spell, derived: DerivedStats, isEn: boolean, maxDuration?: number): {
  primary: string
  details: string[]
} {
  const e = spell.effect
  const details: string[] = []
  // Utility buffs are exempt from the cooldown clamp (see spellStore.castSpell)
  const duration = e.type === 'utility' ? e.duration : cappedDuration(e.duration, maxDuration)
  const debuffDuration = cappedDuration(e.debuffDuration, maxDuration)

  if (e.type === 'damage') {
    const raw = spellRawAmount(spell, derived)
    const valueText = e.chaos
      ? `${Math.max(1, Math.round(raw * 0.5))}-${Math.max(1, Math.round(raw * 1.5))}`
      : String(Math.round(raw))
    if (e.scalingStat) details.push(`${statLabel(e.scalingStat, isEn)} ${fmtNumber(derived[e.scalingStat] as number)}`)
    if (e.lifesteal) details.push(`${isEn ? 'Lifesteal' : 'Roubo de vida'} ${fmtPercent(e.lifesteal)}`)
    const attackPenalty = e.enemyAtkMult === undefined ? '' : `ATK ${formatDebuffMult(e.enemyAtkMult)}`
    if (e.enemyAtkSpeedMult !== undefined) {
      const amount = formatDebuffMult(e.enemyAtkSpeedMult)
      const speedPenalty = isEn ? `${amount} attack speed` : `${amount} de velocidade de ataque`
      const penalties = attackPenalty ? `${attackPenalty} + ${speedPenalty}` : speedPenalty
      const turnUnit = isEn ? (debuffDuration === 1 ? 'turn' : 'turns') : (debuffDuration === 1 ? 'turno' : 'turnos')
      details.push(debuffDuration ? `${penalties} ${isEn ? 'for' : 'por'} ${debuffDuration} ${turnUnit}` : penalties)
    } else {
      if (attackPenalty) details.push(attackPenalty)
      if (debuffDuration) details.push(`${debuffDuration}t`)
    }
    return {
      primary: `${isEn ? 'Damage' : 'Dano'}: Base ${fmtNumber(e.base ?? 0)} -> ${valueText}`,
      details,
    }
  }

  if (e.type === 'heal') {
    const raw = spellRawAmount(spell, derived)
    const effective = Math.max(1, Math.round(raw * derived.healBonus))
    if (e.scalingStat) details.push(`${statLabel(e.scalingStat, isEn)} ${fmtNumber(derived[e.scalingStat] as number)}`)
    if (derived.healBonus !== 1) details.push(`${isEn ? 'Heal bonus' : 'Bonus cura'} ${fmtPercent(derived.healBonus - 1)}`)
    if (e.statAdds) details.push(...Object.entries(e.statAdds).map(([k, v]) => formatStatAdd(k, v ?? 0, isEn)))
    if (duration) details.push(`${duration}t`)
    return {
      primary: `${isEn ? 'Heal' : 'Cura'}: Base ${fmtNumber(e.base ?? 0)} -> ${effective}`,
      details,
    }
  }

  if (e.type === 'buff' || e.type === 'utility') {
    if (e.statAdds) details.push(...Object.entries(e.statAdds).map(([k, v]) => formatStatAdd(k, v ?? 0, isEn)))
    if (e.attackElement) {
      details.push(`${isEn ? 'Attacks become' : 'Ataques viram'} ${elementLabel(e.attackElement, isEn)}`)
      details.push(isEn ? 'Uses elemental resistance' : 'Usa resistencia elemental')
    }
    if (e.elementalForm) {
      const prism = ELEMENT_PRISM[e.elementalForm]
      details.push(`${isEn ? 'Absorbs' : 'Absorve'} ${elementLabel(prism.absorb, isEn)}`)
      details.push(`${isEn ? 'Immune' : 'Imune'} ${formatElementList(prism.immuneTo, isEn)}`)
      details.push(`${isEn ? 'Resists' : 'Resiste'} ${formatElementList(prism.resistTo, isEn)}`)
      details.push(`${isEn ? 'Weak to' : 'Fraco contra'} ${formatElementList(prism.weakTo, isEn)}`)
    }
    if (e.tileAction) {
      const action = e.tileAction === 'create'
        ? (isEn ? 'Create tiles' : 'Cria tiles')
        : (isEn ? 'Refresh deck' : 'Renova deck')
      details.push(`${action} x${e.tileCount ?? (e.tileAction === 'create' ? 2 : 3)}`)
    }
    if (e.mapAction) {
      const radius = e.teleportRadius ?? 4
      if (e.mapAction === 'teleportBlueTower') {
        details.push(isEn ? `Teleport to blue tower (${radius})` : `Teleporte para torre azul (${radius})`)
      } else {
        details.push(isEn ? `Teleport to explored tile (${radius})` : `Teleporte para tile explorado (${radius})`)
      }
      details.push(isEn ? 'Flee combat without rewards' : 'Foge do combate sem recompensas')
    }
    if (duration) details.push(`${duration}t`)
    return {
      primary: e.statAdds
        ? `${isEn ? 'Effect' : 'Efeito'}: ${Object.entries(e.statAdds).map(([k, v]) => formatStatAdd(k, v ?? 0, isEn)).join(' + ')}`
        : e.attackElement
          ? `${isEn ? 'Effect' : 'Efeito'}: ${isEn ? 'Elemental attack' : 'Ataque elemental'} - ${elementLabel(e.attackElement, isEn)}`
        : e.elementalForm
          ? `${isEn ? 'Effect' : 'Efeito'}: ${isEn ? 'Elemental form' : 'Forma elemental'} - ${elementLabel(e.elementalForm, isEn)}`
        : `${isEn ? 'Effect' : 'Efeito'}: ${isEn ? 'Utility' : 'Utilidade'}`,
      details,
    }
  }

  if (e.type === 'debuff') {
    if (e.enemyAtkMult !== undefined) details.push(`ATK ${formatDebuffMult(e.enemyAtkMult)}`)
    if (e.enemyAtkSpeedMult !== undefined) details.push(`${isEn ? 'Speed' : 'Vel'} ${formatDebuffMult(e.enemyAtkSpeedMult)}`)
    if (debuffDuration) details.push(`${debuffDuration}t`)
    return {
      primary: `${isEn ? 'Debuff' : 'Debuff'}: ${details.join(' + ')}`,
      details,
    }
  }

  if (e.type === 'fizzle') {
    return {
      primary: isEn ? 'Fizzle: no practical effect' : 'Falha: sem efeito prático',
      details,
    }
  }

  return { primary: isEn ? 'No direct effect' : 'Sem efeito direto', details }
}

export const SPELLBOOK_TEXT = {
  pt: {
    words: 'Palavras',
    spells: 'Magias',
    elements: 'Elementos',
    mana: 'Mana',
    effect: {
      damage: 'Dano',
      heal: 'Cura',
      buff: 'Bônus',
      debuff: 'Debuff',
      utility: 'Útil',
      fizzle: 'Falha',
    },
    category: {
      element: 'Elemento',
      form: 'Forma',
    },
    assignTitle: 'Atribuir a slot de magia',
    levelSlots: 'Slots de nível',
    nextLevel: 'próx. Nv.',
    obtainedWord: 'palavra obtida',
    obtainedWords: 'palavras obtidas',
    noWords: 'Nenhuma palavra conhecida ainda.',
    combination: 'Combinação',
    rareHint: 'Palavras raras+ podem ser obtidas por drops ou compradas na loja.',
    slots: 'Slots:',
    removeSlot: 'clique para remover',
    emptySlot: 'vazio',
    chooseSlot: '← escolha um slot',
    auto: 'Auto',
    autoTitle: 'Configurar auto-uso',
    autoCast: 'Auto-uso de Magias',
    always: 'sempre',
    search: 'Buscar magia',
    searchPlaceholder: 'nome, palavra, efeito...',
    filterAll: 'Todos',
    filterEffect: 'Efeito',
    filterRarity: 'Raridade',
    clearFilters: 'limpar',
    noFilteredSpells: 'Nenhuma magia encontrada com esses filtros.',
    noSpells: 'Aprenda pelo menos 2 palavras para desbloquear magias.',
  },
  en: {
    words: 'Words',
    spells: 'Spells',
    elements: 'Elements',
    mana: 'Mana',
    effect: {
      damage: 'Damage',
      heal: 'Heal',
      buff: 'Buff',
      debuff: 'Debuff',
      utility: 'Util',
      fizzle: 'Fizzle',
    },
    category: {
      element: 'Element',
      form: 'Form',
    },
    assignTitle: 'Assign to spell slot',
    levelSlots: 'Level slots',
    nextLevel: 'next Lv.',
    obtainedWord: 'word obtained',
    obtainedWords: 'words obtained',
    noWords: 'No known words yet.',
    combination: 'Combination',
    rareHint: 'Rare+ words can be obtained from drops or bought at the shop.',
    slots: 'Slots:',
    removeSlot: 'click to remove',
    emptySlot: 'empty',
    chooseSlot: '← choose a slot',
    auto: 'Auto',
    autoTitle: 'Configure auto-cast',
    autoCast: 'Spell Auto-cast',
    always: 'always',
    search: 'Search spell',
    searchPlaceholder: 'name, word, effect...',
    filterAll: 'All',
    filterEffect: 'Effect',
    filterRarity: 'Rarity',
    clearFilters: 'clear',
    noFilteredSpells: 'No spells match these filters.',
    noSpells: 'Learn at least 2 words to unlock spells.',
  },
} as const

type VisualText = { pt: string; en: string }

const WORD_VISUAL: Record<string, VisualText> = {
  ignis: { pt: 'chamas vivas', en: 'living flame' },
  glacies: { pt: 'cristais de gelo', en: 'ice crystals' },
  vitae: { pt: 'luz verdejante', en: 'verdant light' },
  fulgur: { pt: 'arcos elétricos', en: 'crackling lightning' },
  umbra: { pt: 'sombras líquidas', en: 'liquid shadow' },
  lux: { pt: 'luz pura', en: 'pure light' },
  toxicum: { pt: 'névoa venenosa', en: 'venomous mist' },
  tempus: { pt: 'ecos temporais', en: 'temporal echoes' },
  mortis: { pt: 'cinzas frias', en: 'cold ash' },
  caelum: { pt: 'brilho celeste', en: 'celestial radiance' },
  abyssus: { pt: 'escuridão abissal', en: 'abyssal darkness' },
  eternum: { pt: 'luz eterna', en: 'eternal light' },
  sagitta: { pt: 'uma flecha precisa', en: 'a precise arrow' },
  manus: { pt: 'uma mão espectral', en: 'a spectral hand' },
  scutum: { pt: 'um escudo circular', en: 'a round shield' },
  unda: { pt: 'uma onda ampla', en: 'a sweeping wave' },
  aura: { pt: 'uma aura pulsante', en: 'a pulsing aura' },
  pluvia: { pt: 'uma chuva fina', en: 'a fine rain' },
  vortex: { pt: 'um vórtice giratório', en: 'a spinning vortex' },
  arcanum: { pt: 'sigilos arcanos', en: 'arcane sigils' },
  fortis: { pt: 'pressão condensada', en: 'condensed force' },
  reformare: { pt: 'um corpo refeito', en: 'a remade body' },
  chaos: { pt: 'fragmentos instáveis', en: 'unstable fragments' },
  mutare: { pt: 'um selo mutável', en: 'a shifting seal' },
}

export const ELEMENT_ORDER: ElementType[] = [
  'ignis', 'glacies', 'fulgur', 'umbra', 'lux', 'toxicum',
  'mortis', 'vitae', 'caelum', 'abyssus', 'eternum', 'tempus',
]

export const ELEMENT_LORE: Record<ElementType, VisualText> = {
  ignis: {
    pt: 'Chamas que respiram como feras pequenas, famintas por forma, calor e ruptura.',
    en: 'Flames that breathe like small beasts, hungry for shape, heat, and rupture.',
  },
  glacies: {
    pt: 'Frio cristalino que silencia o ar e guarda movimento dentro de facetas azuis.',
    en: 'Crystal cold that silences the air and traps motion inside blue facets.',
  },
  fulgur: {
    pt: 'Relâmpagos presos em nervos de luz, sempre procurando o caminho mais curto até o impacto.',
    en: 'Lightning caught in nerves of light, always seeking the shortest path to impact.',
  },
  umbra: {
    pt: 'Sombra líquida que escorre entre as certezas e apaga bordas antes do golpe chegar.',
    en: 'Liquid shadow slipping between certainties, erasing edges before the blow arrives.',
  },
  lux: {
    pt: 'Luz pura em lâminas suaves, revelando fissuras que a escuridão tentou esconder.',
    en: 'Pure light in gentle blades, revealing fractures darkness tried to hide.',
  },
  toxicum: {
    pt: 'Névoa viva e paciente, verde no pulso, transformando resistência em febre.',
    en: 'Living, patient mist, green at the pulse, turning resistance into fever.',
  },
  mortis: {
    pt: 'Cinza fria de tudo que terminou, pesada como sino distante sobre a pele.',
    en: 'Cold ash of everything ended, heavy as a distant bell against the skin.',
  },
  vitae: {
    pt: 'Seiva luminosa que costura carne, folha e vontade com a mesma paciência.',
    en: 'Luminous sap stitching flesh, leaf, and will with the same patience.',
  },
  caelum: {
    pt: 'Brilho das alturas, amplo e vertical, como uma promessa caindo do céu.',
    en: 'Radiance from above, wide and vertical, like a promise falling from the sky.',
  },
  abyssus: {
    pt: 'Escuridão profunda que puxa o peso do mundo para dentro de um ponto sem fundo.',
    en: 'Deep darkness pulling the weight of the world into a bottomless point.',
  },
  eternum: {
    pt: 'Luz sem idade, parada no instante entre a memória e aquilo que ainda não nasceu.',
    en: 'Ageless light, still in the instant between memory and what has not yet been born.',
  },
  tempus: {
    pt: 'Ecos do tempo dobrando passos, atrasos e futuros em anéis quase invisíveis.',
    en: 'Echoes of time folding steps, delays, and futures into nearly invisible rings.',
  },
}

export const PRISM_RELATION = {
  absorb: { icon: '♥', pt: 'Absorve', en: 'Absorbs', color: '#84cc16', text: 'text-lime-400', border: 'border-lime-400/40', bg: 'bg-lime-400/10' },
  immune: { icon: '▣', pt: 'Imune', en: 'Immune', color: '#38bdf8', text: 'text-sky-400', border: 'border-sky-400/40', bg: 'bg-sky-400/10' },
  resist: { icon: '⬟', pt: 'Resiste', en: 'Resists', color: '#facc15', text: 'text-yellow-300', border: 'border-yellow-300/40', bg: 'bg-yellow-300/10' },
  weak:   { icon: '✦', pt: 'Fraco', en: 'Weak', color: '#fb4b35', text: 'text-red-400', border: 'border-red-400/40', bg: 'bg-red-400/10' },
} as const

export type PrismRelationKey = keyof typeof PRISM_RELATION

function visualPhrase(wordId: string, isEn: boolean): string {
  const text = WORD_VISUAL[wordId]
  if (text) return isEn ? text.en : text.pt
  const word = ALL_WORDS.find(w => w.id === wordId)
  return isEn ? (word?.nameEn ?? wordId) : (word?.namePt ?? wordId)
}

function spellVisualVariant(spell: Spell, count: number): number {
  const seed = `${spell.word1Id}:${spell.word2Id}`
  return Array.from(seed).reduce((sum, char) => sum + char.charCodeAt(0), 0) % count
}

export function spellVisualDescription(spell: Spell, isEn: boolean): string {
  if (spell.id === 'ignis_sagitta') return isEn
    ? 'An ember stretches into an arrow, trailing a thread of light.'
    : 'Uma brasa se alonga em flecha e deixa um fio de luz no ar.'

  const first = visualPhrase(spell.word1Id, isEn)
  const second = visualPhrase(spell.word2Id, isEn)
  const templates = isEn
    ? [
        `Threads of light weave ${first} and ${second} into a single sigil.`,
        `A shimmer rises between ${first} and ${second}, then fades into the air.`,
        `A circle of light encloses ${first} and ${second} before breaking into sparks.`,
      ]
    : [
        `Fios de luz unem ${first} e ${second} em um único sigilo.`,
        `Um brilho surge entre ${first} e ${second} e se desfaz no ar.`,
        `Um círculo de luz envolve ${first} e ${second} antes de se romper em faíscas.`,
      ]
  return templates[spellVisualVariant(spell, templates.length)]
}

export function spellSearchText(spell: Spell, isEn: boolean, derived: DerivedStats): string {
  const w1 = ALL_WORDS.find(w => w.id === spell.word1Id)
  const w2 = ALL_WORDS.find(w => w.id === spell.word2Id)
  const effectLabel = SPELLBOOK_TEXT[isEn ? 'en' : 'pt'].effect[spell.effect.type]
  const alternateEffectLabel = SPELLBOOK_TEXT[isEn ? 'pt' : 'en'].effect[spell.effect.type]
  const rarityLabel = (isEn ? RARITY_LABEL_EN : RARITY_LABEL)[spell.rarity]
  const summary = spellEffectSummary(spell, derived, isEn)
  const alternateSummary = spellEffectSummary(spell, derived, !isEn)
  return [
    spell.id,
    spell.name,
    spell.description,
    spellVisualDescription(spell, isEn),
    spellVisualDescription(spell, !isEn),
    summary.primary,
    ...summary.details,
    alternateSummary.primary,
    ...alternateSummary.details,
    spell.word1Id,
    spell.word2Id,
    w1?.nameEn,
    w1?.namePt,
    w2?.nameEn,
    w2?.namePt,
    effectLabel,
    alternateEffectLabel,
    spell.effect.type,
    rarityLabel,
    spell.rarity,
  ].filter(Boolean).join(' ').toLowerCase()
}

export function spellMatchesFilters(
  spell: Spell,
  isEn: boolean,
  derived: DerivedStats,
  query: string,
  effectFilter: SpellEffectFilter,
  rarityFilter: SpellRarityFilter,
): boolean {
  if (effectFilter !== 'all' && spell.effect.type !== effectFilter) return false
  if (rarityFilter !== 'all' && spell.rarity !== rarityFilter) return false

  const q = query.trim().toLowerCase()
  if (!q) return true
  return spellSearchText(spell, isEn, derived).includes(q)
}

export function maskedWordName(name: string, bits: number, required: number): string {
  if (bits >= required) return name
  if (bits <= 0) return '?'.repeat(name.length)
  const chars = Array.from({ length: name.length }, () => '?')
  const revealCount = Math.max(1, Math.min(name.length, Math.ceil((bits / required) * name.length)))
  const positions = [0, name.length - 1]
  for (let i = 1; positions.length < revealCount && i < name.length - 1; i += 2) positions.push(i)
  for (const pos of positions.slice(0, revealCount)) chars[pos] = name[pos]
  return chars.join('')
}
