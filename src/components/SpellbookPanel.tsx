import { useHeroStats } from '../lib/heroDerived'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  getKnownWordIds,
  getPlayerSpells,
  getSpellCreationCost,
  getWordBitCost,
  getWordBitRequirement,
  getWordSandPerSecond,
  useSpellStore,
} from '../store/spellStore'
import { useHeroStore } from '../store/heroStore'
import { ALL_WORDS, WORD_MAP, wordMeaning as elementLabel } from '../data/words'
import { isWordCatalogComplete, WORD_BIT_MISS_LIMIT } from '../modules/magic/words'
import { findSpell } from '../data/spells'
import { spellCosts } from '../modules/hero/stats'
import { cn } from '../lib/utils'
import { MarketSpriteIcon } from './icons/ArcaneIcons'
import {
  BookOpenText, Check, ChevronRight, CircleSlash, Droplet, Hourglass, LockKeyhole,
  Plus, Settings, Sparkles, Star, X,
} from 'lucide-react'
import './SpellbookPanel.css'
import type { Word, Spell, SpellRarity, AutoCastConfig } from '../types/spell'
import { ELEMENT_PRISM } from '../types/element'
import type { ElementType } from '../types/element'
import type { DerivedStats } from '../types/hero'
import { useSettingsStore } from '../store/settingsStore'
import { ELEMENT_TONE, ElementBadge, elementBadgeStyle, SpellGlyph, WordGlyph } from './SpellGlyph'

// ─── Rarity styling ───────────────────────────────────────────────────────────
const RARITY_BORDER: Record<SpellRarity, string> = {
  common:   'border-slate-400  dark:border-slate-600',
  uncommon: 'border-green-500  dark:border-green-600',
  rare:     'border-blue-500   dark:border-blue-600',
  epic:     'border-purple-500 dark:border-purple-600',
  unique:   'border-orange-500 dark:border-orange-400',
}
const RARITY_BG: Record<SpellRarity, string> = {
  common:   'bg-slate-50    dark:bg-slate-800/80',
  uncommon: 'bg-green-50    dark:bg-green-900/20',
  rare:     'bg-blue-50     dark:bg-blue-900/20',
  epic:     'bg-purple-50   dark:bg-purple-900/20',
  unique:   'bg-orange-50   dark:bg-orange-900/15',
}
const RARITY_TEXT: Record<SpellRarity, string> = {
  common:   'text-slate-600  dark:text-slate-400',
  uncommon: 'text-green-700  dark:text-green-400',
  rare:     'text-blue-600   dark:text-blue-400',
  epic:     'text-purple-600 dark:text-purple-400',
  unique:   'text-orange-600 dark:text-orange-400',
}
const RARITY_LABEL: Record<SpellRarity, string> = {
  common: 'Comum', uncommon: 'Incomum', rare: 'Raro', epic: 'Épico', unique: 'Único',
}
const RARITY_LABEL_EN: Record<SpellRarity, string> = {
  common: 'Common', uncommon: 'Uncommon', rare: 'Rare', epic: 'Epic', unique: 'Unique',
}

const SPELL_EFFECT_TYPES = ['damage', 'heal', 'buff', 'debuff', 'utility', 'fizzle'] as const
const SPELL_RARITIES: SpellRarity[] = ['common', 'uncommon', 'rare', 'epic', 'unique']
type SpellEffectFilter = 'all' | typeof SPELL_EFFECT_TYPES[number]
type SpellRarityFilter = 'all' | SpellRarity

const PERCENT_EFFECT_STATS = new Set([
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

function fmtNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1).replace(/\.0$/, '')
}

function fmtPercent(value: number): string {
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

function spellRawAmount(spell: Spell, derived: DerivedStats): number {
  const { base = 0, scaling = 0, scalingStat } = spell.effect
  const statValue = scalingStat ? (derived[scalingStat] as number) : 0
  return Math.max(1, base + scaling * statValue)
}

function cappedDuration(duration: number | undefined, maxDuration?: number): number | undefined {
  if (duration === undefined) return undefined
  return Math.min(duration, maxDuration ?? duration)
}

function spellEffectSummary(spell: Spell, derived: DerivedStats, isEn: boolean, maxDuration?: number): {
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

const SPELLBOOK_TEXT = {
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
      utility: 'Util',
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

const ELEMENT_ORDER: ElementType[] = [
  'ignis', 'glacies', 'fulgur', 'umbra', 'lux', 'toxicum',
  'mortis', 'vitae', 'caelum', 'abyssus', 'eternum', 'tempus',
]

const ELEMENT_BADGE_VISUAL_OFFSET: Partial<Record<ElementType, { x: number; y: number }>> = {
  glacies: { x: 0, y: 1.35 },
}

const ELEMENT_LORE: Record<ElementType, VisualText> = {
  ignis: {
    pt: 'Chamas que respiram como feras pequenas, famintas por forma, calor e ruptura.',
    en: 'Flames that breathe like small beasts, hungry for shape, heat, and rupture.',
  },
  glacies: {
    pt: 'Frio cristalino que silencia o ar e guarda movimento dentro de facetas azuis.',
    en: 'Crystal cold that silences the air and traps motion inside blue facets.',
  },
  fulgur: {
    pt: 'Relampagos presos em nervos de luz, sempre procurando o caminho mais curto ate o impacto.',
    en: 'Lightning caught in nerves of light, always seeking the shortest path to impact.',
  },
  umbra: {
    pt: 'Sombra liquida que escorre entre as certezas e apaga bordas antes do golpe chegar.',
    en: 'Liquid shadow slipping between certainties, erasing edges before the blow arrives.',
  },
  lux: {
    pt: 'Luz pura em laminas suaves, revelando fissuras que a escuridao tentou esconder.',
    en: 'Pure light in gentle blades, revealing fractures darkness tried to hide.',
  },
  toxicum: {
    pt: 'Nevoa viva e paciente, verde no pulso, transformando resistencia em febre.',
    en: 'Living, patient mist, green at the pulse, turning resistance into fever.',
  },
  mortis: {
    pt: 'Cinza fria de tudo que terminou, pesada como sino distante sobre a pele.',
    en: 'Cold ash of everything ended, heavy as a distant bell against the skin.',
  },
  vitae: {
    pt: 'Seiva luminosa que costura carne, folha e vontade com a mesma paciencia.',
    en: 'Luminous sap stitching flesh, leaf, and will with the same patience.',
  },
  caelum: {
    pt: 'Brilho das alturas, amplo e vertical, como uma promessa caindo do ceu.',
    en: 'Radiance from above, wide and vertical, like a promise falling from the sky.',
  },
  abyssus: {
    pt: 'Escuridao profunda que puxa o peso do mundo para dentro de um ponto sem fundo.',
    en: 'Deep darkness pulling the weight of the world into a bottomless point.',
  },
  eternum: {
    pt: 'Luz sem idade, parada no instante entre a memoria e aquilo que ainda nao nasceu.',
    en: 'Ageless light, still in the instant between memory and what has not yet been born.',
  },
  tempus: {
    pt: 'Ecos do tempo dobrando passos, atrasos e futuros em aneis quase invisiveis.',
    en: 'Echoes of time folding steps, delays, and futures into nearly invisible rings.',
  },
}

const PRISM_RELATION = {
  absorb: { icon: '♥', pt: 'Absorve', en: 'Absorbs', color: '#84cc16', text: 'text-lime-400', border: 'border-lime-400/40', bg: 'bg-lime-400/10' },
  immune: { icon: '▣', pt: 'Imune', en: 'Immune', color: '#38bdf8', text: 'text-sky-400', border: 'border-sky-400/40', bg: 'bg-sky-400/10' },
  resist: { icon: '⬟', pt: 'Resiste', en: 'Resists', color: '#facc15', text: 'text-yellow-300', border: 'border-yellow-300/40', bg: 'bg-yellow-300/10' },
  weak:   { icon: '✦', pt: 'Fraco', en: 'Weak', color: '#fb4b35', text: 'text-red-400', border: 'border-red-400/40', bg: 'bg-red-400/10' },
} as const

type PrismRelationKey = keyof typeof PRISM_RELATION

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

function spellVisualDescription(spell: Spell, isEn: boolean): string {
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

function spellSearchText(spell: Spell, isEn: boolean, derived: DerivedStats): string {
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

function spellMatchesFilters(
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

// ─── Word card ────────────────────────────────────────────────────────────────
export function WordCard({ word, isSelected, onClick }: {
  word: Word
  isSelected: boolean
  onClick: () => void
}) {
  const isEn = useSettingsStore(s => s.lang === 'en')
  const tx = SPELLBOOK_TEXT[isEn ? 'en' : 'pt']
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex flex-col items-center justify-center rounded-xl border-2 px-2 py-2.5 transition-all w-[72px] shrink-0',
        RARITY_BORDER[word.rarity],
        RARITY_BG[word.rarity],
        isSelected && 'ring-2 ring-offset-1 ring-white dark:ring-slate-300 shadow-lg scale-105',
      )}
      title={isEn || word.namePt === word.nameEn ? word.nameEn : `${word.nameEn} — ${word.namePt}`}
    >
      <span className={cn('text-[11px] font-black tracking-wide', RARITY_TEXT[word.rarity])}>
        {word.nameEn}
      </span>
      {!isEn && word.namePt !== word.nameEn && (
        <span className="text-[8px] text-slate-400 dark:text-slate-500 mt-0.5">
          {word.namePt}
        </span>
      )}
      <span className={cn('text-[7px] uppercase tracking-widest mt-1 font-semibold opacity-60', RARITY_TEXT[word.rarity])}>
        {word.category === 'element' ? tx.category.element : tx.category.form}
      </span>
    </button>
  )
}

const STATUS_ICONS = [Check, CircleSlash, LockKeyhole]
const RARITY_MARK = { common: '•', uncommon: '▲', rare: '◆', epic: '✦', unique: '★' }

function WordList({ known, bits, selected, lastBit, onToggle, isEn }: {
  known: string[]
  bits: Record<string, number>
  selected: string[]
  lastBit: string | null
  onToggle: (id: string) => void
  isEn: boolean
}) {
  const list = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(0)
  const labels = isEn ? ['Learned', 'In progress', 'Unknown'] : ['Aprendidas', 'Em descoberta', 'Desconhecidas']
  const groups: Word[][] = [[], [], []]
  for (const word of ALL_WORDS) {
    groups[known.includes(word.id) ? 0 : bits[word.id] > 0 ? 1 : 2].push(word)
  }

  function jump(index: number) {
    const root = list.current!
    const target = root.children[index] as HTMLElement
    root.scrollTop = target.offsetTop
    target.focus({ preventScroll: true })
    setActive(index)
  }

  function syncSection(root: HTMLDivElement) {
    const sections = Array.from(root.children) as HTMLElement[]
    const atEnd = root.scrollTop > 0 && root.scrollTop + root.clientHeight >= root.scrollHeight - 1
    const index = sections.reduce((current, section, i) =>
      groups[i].length && (atEnd || section.offsetTop <= root.scrollTop + 2) ? i : current, 0)
    setActive(index)
  }

  return (
    <div className="sb-catalog">
      <div className="sb-jumps">
        {groups.map((words, i) => (
          <button type="button" key={i} disabled={!words.length} onClick={() => jump(i)}
            aria-current={(groups[active].length ? active : groups.findIndex(g => g.length)) === i ? 'location' : undefined}>
            {labels[i]} <b>{words.length}</b>
          </button>
        ))}
      </div>
      <div className="sb-scroll" ref={list} onScroll={event => syncSection(event.currentTarget)}>
        {groups.map((words, i) => {
          const Icon = STATUS_ICONS[i]
          return (
            <section key={i} tabIndex={-1} aria-label={labels[i]} hidden={!words.length}>
              <h3><Icon size={14} />{labels[i]}</h3>
              <div className="sb-grid">
                {words.map(word => {
                  const count = bits[word.id] ?? 0
                  const required = getWordBitRequirement(word.id)
                  const slot = selected.indexOf(word.id) + 1
                  const learned = i === 0
                  const rarity = (isEn ? RARITY_LABEL_EN : RARITY_LABEL)[word.rarity]
                  const category = SPELLBOOK_TEXT[isEn ? 'en' : 'pt'].category[word.category]
                  return (
                    <button key={word.id} type="button" className="sb-word" disabled={!learned}
                      aria-pressed={learned ? !!slot : undefined} data-recent={word.id === lastBit || undefined}
                      title={learned ? `${category} · ${rarity}` : undefined} onClick={() => onToggle(word.id)}>
                      {learned ? <WordGlyph word={word} /> : i === 1 ? <MarketSpriteIcon name="wordBit" size={23} /> : <LockKeyhole size={16} />}
                      <span>
                        {learned ? word.nameEn : maskedWordName(word.nameEn, count, required)}
                        <small>{learned ? elementLabel(word.id, isEn) : `${count} / ${required} ${isEn ? 'bits' : 'fragmentos'}`}</small>
                      </span>
                      {learned && <>
                        <span className="sr-only">{category}, {rarity}</span>
                        {slot ? <b>{slot}</b> : <i aria-hidden="true" className={RARITY_TEXT[word.rarity]}>{RARITY_MARK[word.rarity]}</i>}
                      </>}
                      {i === 1 && <span className="sb-progress"><span style={{ width: `${100 * count / required}%` }} /></span>}
                    </button>
                  )
                })}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}

type Costs = ReturnType<typeof spellCosts>

function SpellStats({ spell, costs, isEn }: { spell: Spell; costs: Costs; isEn: boolean }) {
  const tx = SPELLBOOK_TEXT[isEn ? 'en' : 'pt']
  return (
    <div className="sb-stats">
      <small>{(isEn ? RARITY_LABEL_EN : RARITY_LABEL)[spell.rarity]} · {tx.effect[spell.effect.type]}</small>
      <strong>{spell.name}</strong>
      <div>
        <span><Droplet size={14} fill="#309cee" />{costs.mana} {tx.mana}</span>
        <span title={isEn ? 'Cooldown' : 'Recarga'}>
          <Hourglass size={13} />{costs.cooldown} {isEn ? (costs.cooldown === 1 ? 'turn' : 'turns') : (costs.cooldown === 1 ? 'turno' : 'turnos')}
        </span>
      </div>
    </div>
  )
}

function SpellDetails({ spell, derived, costs, isEn }: {
  spell: Spell; derived: DerivedStats; costs: Costs; isEn: boolean
}) {
  const { primary, details } = spellEffectSummary(spell, derived, isEn, costs.cooldown)
  const extra = spell.effect.type === 'debuff' ? [] : details.filter(detail => !primary.includes(detail))
  return (
    <p className="sb-details">
      <strong>{primary}</strong>{extra.length > 0 && ' · ' + extra.join(' · ')}
    </p>
  )
}

function SpellCard({ spell, costs, derived, onAssign, isAssigning, slots }: {
  spell: Spell
  costs: Costs
  derived: DerivedStats
  onAssign: () => void
  isAssigning: boolean
  slots: number[]
}) {
  const isEn = useSettingsStore(s => s.lang === 'en')
  const tx = SPELLBOOK_TEXT[isEn ? 'en' : 'pt']
  const slotLabel = slots.length === 1 ? (isEn ? 'Slot' : 'Atalho') : (isEn ? 'Slots' : 'Atalhos')
  return (
    <div className="sb-entry">
      <SpellGlyph spell={spell} />
      <SpellStats spell={spell} costs={costs} isEn={isEn} />
      <button type="button" onClick={onAssign} aria-pressed={isAssigning}
        className={slots.length || isAssigning ? 'sb-assigned' : 'sb-gold'} title={tx.assignTitle}>
        {isAssigning ? (isEn ? 'Cancel' : 'Cancelar') : slots.length
          ? <>{slotLabel} <span>{slots.join(', ')}</span></>
          : (isEn ? 'Assign' : 'Atribuir')}
      </button>
      <SpellDetails spell={spell} derived={derived} costs={costs} isEn={isEn} />
    </div>
  )
}

// ─── Main SpellbookPanel ──────────────────────────────────────────────────────
function ElementPrismPanel({ selected, onSelect }: {
  selected: ElementType
  onSelect: (element: ElementType) => void
}) {
  const isEn = useSettingsStore(s => s.lang === 'en')
  const selectedPrism = ELEMENT_PRISM[selected]
  const center = { x: 180, y: 180 }
  const radius = 136
  const ringElements = ELEMENT_ORDER.filter(element => element !== selected)
  const positions = {
    [selected]: center,
    ...Object.fromEntries(ringElements.map((element, index) => {
      const angle = -Math.PI / 2 + (index / ringElements.length) * Math.PI * 2
      return [element, { x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius }]
    })),
  } as Record<ElementType, { x: number; y: number }>
  const relations: { to: ElementType; kind: PrismRelationKey }[] = [
    { to: selectedPrism.absorb, kind: 'absorb' },
    ...selectedPrism.immuneTo.map(to => ({ to, kind: 'immune' as const })),
    ...selectedPrism.resistTo.map(to => ({ to, kind: 'resist' as const })),
    ...selectedPrism.weakTo.map(to => ({ to, kind: 'weak' as const })),
  ]
  const visibleRelations = relations.filter(rel => rel.kind !== 'absorb')
  const relationByTarget = new Map(relations.map(rel => [rel.to, rel.kind]))
  const relationLabel = (kind: PrismRelationKey) => isEn ? PRISM_RELATION[kind].en : PRISM_RELATION[kind].pt
  const relationList = (elements: ElementType[]) => elements.map(element => elementLabel(element, isEn)).join(', ')

  return (
    <div className="space-y-3">
      <div className="grid gap-3">
        <div className="overflow-hidden rounded-xl border border-indigo-300/30 bg-slate-950 text-slate-100 shadow-inner">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3 py-2">
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-indigo-300">
                {isEn ? 'Elemental Prism' : 'Prisma Elemental'}
              </p>
              <p className="mt-0.5 text-[10px] font-semibold text-slate-400">
                {isEn ? 'Select a form to inspect its reactions.' : 'Selecione uma forma para inspecionar as reacoes.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-1">
              {(Object.keys(PRISM_RELATION) as PrismRelationKey[]).map(kind => {
                const rel = PRISM_RELATION[kind]
                return (
                  <span key={kind} className={cn('rounded border px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wide', rel.border, rel.bg, rel.text)}>
                    {rel.icon} {relationLabel(kind)}
                  </span>
                )
              })}
            </div>
          </div>

          <div className="grid gap-3 p-3 lg:grid-cols-[minmax(0,1fr)_220px]">
            <div className="relative min-h-[320px]">
              <svg viewBox="-44 -14 448 392" className="h-full min-h-[320px] w-full">
                <defs>
                  <radialGradient id="prism-core" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="rgba(165,180,252,0.24)" />
                    <stop offset="60%" stopColor="rgba(99,102,241,0.08)" />
                    <stop offset="100%" stopColor="rgba(15,23,42,0)" />
                  </radialGradient>
                  <filter id="prism-soft-glow" x="-40%" y="-40%" width="180%" height="180%">
                    <feGaussianBlur stdDeviation="1.45" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                  <filter id="prism-label-shadow" x="-25%" y="-80%" width="150%" height="240%">
                    <feDropShadow dx="0" dy="1" stdDeviation="0.7" floodColor="#020617" floodOpacity="0.92" />
                    <feDropShadow dx="0" dy="0" stdDeviation="0.45" floodColor="#ffffff" floodOpacity="0.18" />
                  </filter>
                  <pattern id="prism-letter-grain" patternUnits="userSpaceOnUse" width="6" height="6">
                    <path d="M0 1.5 H6 M1 5 H5" stroke="rgba(255,255,255,0.48)" strokeWidth="0.45" />
                    <path d="M4 0 L6 2 M0 4 L2 6" stroke="rgba(2,6,23,0.5)" strokeWidth="0.35" />
                  </pattern>
                  {(Object.keys(PRISM_RELATION) as PrismRelationKey[]).map(kind => (
                    <marker key={kind} id={`prism-arrow-${kind}`} markerWidth="5.4" markerHeight="5.4" refX="5" refY="2.7" orient="auto">
                      <path d="M0,0.35 L5.4,2.7 L0,5.05 Z" fill={PRISM_RELATION[kind].color} opacity="0.82" />
                    </marker>
                  ))}
                </defs>
                <circle cx={center.x} cy={center.y} r="118" fill="url(#prism-core)" />
                <circle cx={center.x} cy={center.y} r={radius} fill="none" stroke="rgba(148,163,184,0.18)" strokeWidth="2" />
                <circle cx={center.x} cy={center.y} r={radius - 26} fill="none" stroke="rgba(99,102,241,0.10)" strokeWidth="1" strokeDasharray="3 9" />
                <circle cx={center.x} cy={center.y} r="9" fill="rgba(129,140,248,0.28)" stroke="rgba(199,210,254,0.58)" filter="url(#prism-soft-glow)" />
                {ringElements.map(element => {
                  const target = positions[element]
                  return (
                    <line
                      key={`guide-${selected}-${element}`}
                      x1={center.x}
                      y1={center.y}
                      x2={target.x}
                      y2={target.y}
                      stroke="rgba(148,163,184,0.07)"
                      strokeWidth="1"
                      strokeLinecap="round"
                    />
                  )
                })}
                {visibleRelations.map(({ to, kind }) => {
                  const from = kind === 'weak' ? positions[selected] : positions[to]
                  const target = kind === 'weak' ? positions[to] : positions[selected]
                  const dx = target.x - from.x, dy = target.y - from.y
                  const len = Math.max(1, Math.sqrt(dx * dx + dy * dy))
                  const startPad = kind === 'weak' ? 27 : 22
                  const endPad = kind === 'weak' ? 22 : 27
                  const start = { x: from.x + (dx / len) * startPad, y: from.y + (dy / len) * startPad }
                  const end = { x: target.x - (dx / len) * endPad, y: target.y - (dy / len) * endPad }
                  const curve = kind === 'immune' ? 10 : kind === 'resist' ? -8 : 14
                  const mx = (start.x + end.x) / 2 - (dy / len) * curve
                  const my = (start.y + end.y) / 2 + (dx / len) * curve
                  return (
                    <path
                      key={`${selected}-${kind}-${to}`}
                      d={`M ${start.x} ${start.y} Q ${mx} ${my} ${end.x} ${end.y}`}
                      fill="none"
                      stroke={PRISM_RELATION[kind].color}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={kind === 'absorb' ? 2.4 : 1.55}
                      strokeDasharray={kind === 'immune' ? '6 5' : kind === 'resist' ? '3 5' : undefined}
                      opacity={kind === 'absorb' ? 0.8 : 0.72}
                      filter={kind === 'absorb' ? 'url(#prism-soft-glow)' : undefined}
                      markerEnd={`url(#prism-arrow-${kind})`}
                    />
                  )
                })}
                {[selected, ...ringElements].map(element => {
                  const pos = positions[element]
                  const isSelected = element === selected
                  const relation = relationByTarget.get(element)
                  const tone = ELEMENT_TONE[element]
                  const stroke = relation ? PRISM_RELATION[relation].color : tone.line
                  const label = elementLabel(element, isEn).toUpperCase()
                  const labelDx = isSelected ? 0 : pos.x - center.x
                  const labelDy = isSelected ? 1 : pos.y - center.y
                  const labelLen = Math.max(1, Math.sqrt(labelDx * labelDx + labelDy * labelDy))
                  const labelDistance = isSelected ? 47 : 31
                  const labelX = pos.x + (labelDx / labelLen) * labelDistance
                  const labelY = pos.y + (labelDy / labelLen) * labelDistance + 4
                  const labelAnchor = isSelected ? 'middle' : labelDx > 45 ? 'start' : labelDx < -45 ? 'end' : 'middle'
                  const badgeSize = isSelected ? 44 : 36
                  const badgeOffset = ELEMENT_BADGE_VISUAL_OFFSET[element] ?? { x: 0, y: 0 }
                  const badgeCenter = {
                    x: pos.x + badgeOffset.x,
                    y: pos.y - (isSelected ? 0.5 : 0.35) + badgeOffset.y,
                  }
                  const badgeHalf = badgeSize / 2
                  return (
                    <g key={element} role="button" tabIndex={0} aria-label={label} aria-pressed={isSelected}
                      onClick={() => onSelect(element)} onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          onSelect(element)
                        }
                      }} className="cursor-pointer">
                      {isSelected && (
                        <circle cx={badgeCenter.x} cy={badgeCenter.y} r="27" fill="none" stroke={PRISM_RELATION.absorb.color} strokeWidth="1.15" strokeDasharray="3 6" opacity="0.5" />
                      )}
                      <circle cx={badgeCenter.x} cy={badgeCenter.y} r={isSelected ? 25 : relation ? 20 : 19} fill={isSelected ? `${stroke}1c` : 'rgba(15,23,42,0.62)'} stroke={stroke} strokeWidth={isSelected ? 1.65 : relation ? 1.25 : 1.05} opacity={isSelected || relation ? 0.82 : 0.9} filter={isSelected || relation ? 'url(#prism-soft-glow)' : undefined} />
                      <circle cx={badgeCenter.x} cy={badgeCenter.y} r={isSelected ? 23 : 18.2} fill="rgba(2,6,23,0.72)" stroke="rgba(255,255,255,0.08)" strokeWidth="0.9" />
                      <foreignObject x={badgeCenter.x - badgeHalf} y={badgeCenter.y - badgeHalf} width={badgeSize} height={badgeSize}>
                        <div
                          className={cn('rounded-full drop-shadow-[0_2px_8px_rgba(0,0,0,0.45)]', isSelected ? 'h-11 w-11' : 'h-9 w-9')}
                          style={elementBadgeStyle(element)}
                        />
                      </foreignObject>
                      <g opacity={isSelected ? 0.98 : 0.9} filter="url(#prism-label-shadow)">
                        <text x={labelX} y={labelY} textAnchor={labelAnchor} fontSize={isSelected ? '11' : '10'} fontWeight="900" fill="rgba(2,6,23,0.88)" stroke="rgba(2,6,23,0.88)" strokeWidth="2.1" strokeLinejoin="round">{label}</text>
                        <text x={labelX} y={labelY} textAnchor={labelAnchor} fontSize={isSelected ? '11' : '10'} fontWeight="900" fill={isSelected ? '#e0e7ff' : tone.line}>{label}</text>
                        <text x={labelX} y={labelY} textAnchor={labelAnchor} fontSize={isSelected ? '11' : '10'} fontWeight="900" fill="url(#prism-letter-grain)" opacity={isSelected ? 0.52 : 0.46}>{label}</text>
                        <text x={labelX - 0.35} y={labelY - 0.35} textAnchor={labelAnchor} fontSize={isSelected ? '11' : '10'} fontWeight="900" fill="rgba(255,255,255,0.2)">{label}</text>
                      </g>
                      {isSelected && <text x={badgeCenter.x + 34} y={badgeCenter.y - 32} textAnchor="middle" fontSize="13" fill={PRISM_RELATION.absorb.color}>{PRISM_RELATION.absorb.icon}</text>}
                      {relation && element !== selected && <text x={badgeCenter.x + 18} y={badgeCenter.y - 17} textAnchor="middle" fontSize="12" fill={PRISM_RELATION[relation].color}>{PRISM_RELATION[relation].icon}</text>}
                    </g>
                  )
                })}
              </svg>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
              <div className={cn('rounded-lg border px-3 py-2', ELEMENT_TONE[selected].border, ELEMENT_TONE[selected].bg)}>
                <p className={cn('text-[11px] font-black uppercase tracking-widest', ELEMENT_TONE[selected].text)}>{elementLabel(selected, isEn)}</p>
                <p className="mt-1 text-[10px] font-semibold leading-snug text-slate-300">
                  {isEn ? ELEMENT_LORE[selected].en : ELEMENT_LORE[selected].pt}
                </p>
              </div>
              <div className="mt-3 space-y-2">
                {([
                  ['absorb', [selectedPrism.absorb]],
                  ['immune', selectedPrism.immuneTo],
                  ['resist', selectedPrism.resistTo],
                  ['weak', selectedPrism.weakTo],
                ] as [PrismRelationKey, ElementType[]][]).map(([kind, elements]) => {
                  const rel = PRISM_RELATION[kind]
                  return (
                    <div key={kind} className={cn('rounded-lg border px-2.5 py-2', rel.border, rel.bg)}>
                      <div className="flex items-center justify-between gap-2">
                        <span className={cn('text-[9px] font-black uppercase tracking-widest', rel.text)}>{rel.icon} {relationLabel(kind)}</span>
                        <span className="text-[9px] font-bold text-slate-400">{kind === 'absorb' ? (isEn ? 'heals' : 'cura') : kind === 'immune' ? '0%' : kind === 'resist' ? '50%' : '150%'}</span>
                      </div>
                      <p className="mt-1 text-[11px] font-bold text-slate-100">{relationList(elements)}</p>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900/50">
          <div className="border-b border-slate-200 px-3 py-2 dark:border-slate-800">
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">{isEn ? 'Prism Table' : 'Tabela do Prisma'}</p>
          </div>
          <div className="max-h-[520px] overflow-auto">
            <table className="w-full text-left text-[10px]">
              <thead className="sticky top-0 bg-slate-100 text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                <tr>
                  <th className="px-2 py-2 font-black uppercase">{isEn ? 'Form' : 'Forma'}</th>
                  <th className="px-2 py-2 font-black uppercase">{relationLabel('absorb')}</th>
                  <th className="px-2 py-2 font-black uppercase">{relationLabel('immune')}</th>
                  <th className="px-2 py-2 font-black uppercase">{relationLabel('resist')}</th>
                  <th className="px-2 py-2 font-black uppercase">{isEn ? 'Weak To' : 'Fraco'}</th>
                </tr>
              </thead>
              <tbody>
                {ELEMENT_ORDER.map(element => {
                  const prism = ELEMENT_PRISM[element]
                  const active = selected === element
                  return (
                    <tr key={element} onClick={() => onSelect(element)} className={cn('cursor-pointer border-t border-slate-200/80 transition-colors dark:border-slate-800', active ? 'bg-indigo-50 dark:bg-indigo-950/35' : 'hover:bg-white dark:hover:bg-slate-800/70')}>
                      <td className="px-2 py-2"><span className={cn('inline-flex items-center gap-1.5 font-black', ELEMENT_TONE[element].text)}><ElementBadge element={element} size={22} />{elementLabel(element, isEn)}</span></td>
                      <td className="px-2 py-2 font-semibold text-lime-600 dark:text-lime-400">{elementLabel(prism.absorb, isEn)}</td>
                      <td className="px-2 py-2 font-semibold text-sky-600 dark:text-sky-400">{relationList(prism.immuneTo)}</td>
                      <td className="px-2 py-2 font-semibold text-yellow-700 dark:text-yellow-300">{relationList(prism.resistTo)}</td>
                      <td className="px-2 py-2 font-semibold text-red-600 dark:text-red-400">{relationList(prism.weakTo)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  )
}

function maskedWordName(name: string, bits: number, required: number): string {
  if (bits >= required) return name
  if (bits <= 0) return '?'.repeat(name.length)
  const chars = Array.from({ length: name.length }, () => '?')
  const revealCount = Math.max(1, Math.min(name.length, Math.ceil((bits / required) * name.length)))
  const positions = [0, name.length - 1]
  for (let i = 1; positions.length < revealCount && i < name.length - 1; i += 2) positions.push(i)
  for (const pos of positions.slice(0, revealCount)) chars[pos] = name[pos]
  return chars.join('')
}

export default function SpellbookPanel() {
  const lang       = useSettingsStore(s => s.lang)
  const isEn       = lang === 'en'
  const tx         = SPELLBOOK_TEXT[isEn ? 'en' : 'pt']
  const level      = useHeroStore(s => s.level)
  const attrs      = useHeroStore(s => s.attributes)
  const mana       = useHeroStore(s => s.mana)

  const earnedWordIds = useSpellStore(s => s.earnedWordIds)
  const wordBits     = useSpellStore(s => s.wordBits)
  const wordSand     = useSpellStore(s => s.wordSand)
  const wordBitCredits = useSpellStore(s => s.wordBitCredits)
  const misses = useSpellStore(s => s.wordBitMisses)
  const craftedSpellIds = useSpellStore(s => s.craftedSpellIds)
  const generateWordBit = useSpellStore(s => s.generateWordBit)
  const createSpellFromWords = useSpellStore(s => s.createSpellFromWords)
  const spellSlots    = useSpellStore(s => s.spellSlots)
  const cooldowns     = useSpellStore(s => s.cooldowns)
  const setSpellSlot  = useSpellStore(s => s.setSpellSlot)
  const spellAutoSlots = useSpellStore(s => s.autoSlots)
  const setAutoSlot    = useSpellStore(s => s.setAutoSlot)

  const { derived: spellDerived, weaponProfile } = useHeroStats()
  const knownWordIds = useMemo(() => getKnownWordIds(earnedWordIds, wordBits), [earnedWordIds, wordBits])
  const availableSpells = useMemo(() => getPlayerSpells(knownWordIds, craftedSpellIds), [knownWordIds, craftedSpellIds])

  const wordSandRate = getWordSandPerSecond(level, attrs.inteligencia, attrs.sabedoria)

  const [tab, setTab]           = useState<'words' | 'spells' | 'elements'>('words')
  const [selectedWords, setSelectedWords] = useState<string[]>([])
  const [selectedElement, setSelectedElement] = useState<ElementType>('ignis')
  const [assigningSpell, setAssigningSpell] = useState<string | null>(null)
  const [showAutoConfig, setShowAutoConfig] = useState(false)
  const [spellQuery, setSpellQuery] = useState('')
  const [effectFilter, setEffectFilter] = useState<SpellEffectFilter>('all')
  const [rarityFilter, setRarityFilter] = useState<SpellRarityFilter>('all')
  const [lastBit, setLastBit] = useState<{ id: string; duplicate: boolean } | null>(null)
  const autoConfigRef = useRef<HTMLDivElement>(null)
  const autoTriggerRef = useRef<HTMLButtonElement>(null)
  const autoPanelRef = useRef<HTMLDivElement>(null)
  const wordBitCost = getWordBitCost(knownWordIds.length)
  const complete = isWordCatalogComplete(knownWordIds)
  const wordSandLabel = isEn ? 'Word Sand' : 'Areia de Palavra'
  const format = useMemo(() => new Intl.NumberFormat(isEn ? 'en-US' : 'pt-BR').format, [isEn])

  function handleGenerateWordBit() {
    const wordId = generateWordBit()
    if (!wordId) return
    setLastBit({ id: wordId, duplicate: knownWordIds.includes(wordId) })
  }

  // ── Word selection for preview combo ──
  function toggleWord(id: string) {
    if (!knownWordIds.includes(id)) return
    setSelectedWords(prev => {
      if (prev.includes(id)) return prev.filter(x => x !== id)
      if (prev.length >= 2)  return [prev[1], id]
      return [...prev, id]
    })
  }

  const previewSpell = selectedWords.length === 2
    ? findSpell(selectedWords[0], selectedWords[1])
    : null

  const crafted = previewSpell && craftedSpellIds.includes(previewSpell.id)
  const costs = crafted ? spellCosts(previewSpell, weaponProfile, spellSlots[0], spellDerived) : null
  const price = previewSpell && !crafted ? getSpellCreationCost(previewSpell, craftedSpellIds.length) : 0
  const shortfall = Math.max(0, price - Math.floor(wordSand))
  function handleAssignSlot(slotIndex: number) {
    if (!assigningSpell) return
    setSpellSlot(slotIndex, assigningSpell)
    setAssigningSpell(null)
  }

  useLayoutEffect(() => {
    const bar = autoConfigRef.current
    const panel = autoPanelRef.current
    if (!bar) return
    if (!showAutoConfig || !panel) {
      // Closing the inline panel moves the already focused filter up by its height.
      const filter = bar.nextElementSibling?.querySelector(':focus')
      if (filter) {
        const covered = filter.getBoundingClientRect().top < bar.getBoundingClientRect().bottom
        filter.scrollIntoView({ block: covered ? 'end' : 'nearest' })
      }
      return
    }
    const content = bar.closest<HTMLElement>('.ii-tab-content')
    const fitPanel = () => {
      // With a bottom dock the tab itself scrolls. In a short tab let it scroll
      // the entire bar and panel together instead of nesting a tiny scroll area.
      const scroller = content && getComputedStyle(content).overflowY === 'auto' ? content : null
      bar.toggleAttribute('data-inline-auto', !!scroller && scroller.clientHeight < 300)
      const bottom = scroller ? `${scroller.getBoundingClientRect().bottom}px` : '100dvh - var(--ii-nav-height, 0px)'
      panel.style.setProperty('--sb-space', `calc(${bottom} - ${bar.getBoundingClientRect().bottom}px)`)
    }
    fitPanel()
    panel.focus({ preventScroll: true })
    if (getComputedStyle(panel).position === 'static') panel.scrollIntoView({ block: 'start' })
    const observer = new ResizeObserver(fitPanel)
    if (content) observer.observe(content)
    observer.observe(bar)
    window.addEventListener('resize', fitPanel)
    window.addEventListener('scroll', fitPanel, true)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', fitPanel)
      window.removeEventListener('scroll', fitPanel, true)
      bar.removeAttribute('data-inline-auto')
    }
  }, [showAutoConfig])

  useEffect(() => {
    if (!showAutoConfig) return
    function closeOutside(e: Event) {
      if (!autoConfigRef.current?.contains(e.target as Node)) setShowAutoConfig(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('focusin', closeOutside)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('focusin', closeOutside)
    }
  }, [showAutoConfig])

  useEffect(() => {
    if (!lastBit) return
    const id = window.setTimeout(() => setLastBit(null), 2200)
    return () => window.clearTimeout(id)
  }, [lastBit])

  const recentWord = lastBit && WORD_MAP.get(lastBit.id)

  const filteredSpells = useMemo(
    () => availableSpells.filter(spell => spellMatchesFilters(spell, isEn, spellDerived, spellQuery, effectFilter, rarityFilter)),
    [availableSpells, effectFilter, isEn, rarityFilter, spellDerived, spellQuery],
  )
  const hasSpellFilters = spellQuery.trim() !== '' || effectFilter !== 'all' || rarityFilter !== 'all'

  return (
    <div className="ii-spellbook">
      <div className="sb-tabs">
        {(['words', 'spells', 'elements'] as const).map(t => {
          const Icon = { words: BookOpenText, spells: Sparkles, elements: Star }[t]
          const count = t === 'words' ? `${knownWordIds.length}/${ALL_WORDS.length}` : t === 'spells' ? availableSpells.length : null
          return (
            <button type="button" key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
              <Icon size={18} />{tx[t]}{count !== null && <> <b>({count})</b></>}
            </button>
          )
        })}
      </div>

      <div hidden={tab !== 'words'}>
        <div className="sb-resources">
          <MarketSpriteIcon name="wordSand" size={36} />
          <div>
            <small>{wordSandLabel}</small>
            <strong>{format(Math.floor(wordSand))}</strong> <b>+{format(Number(wordSandRate.toFixed(2)))}/s</b>
          </div>
          <MarketSpriteIcon name="wordBit" size={34} />
          <button type="button" onClick={handleGenerateWordBit}
            disabled={complete || (wordBitCredits === 0 && wordSand < wordBitCost)}>
            <small aria-live="polite">
              {complete ? (isEn ? 'All words known' : 'Todas as palavras conhecidas')
                : recentWord && lastBit
                  ? lastBit.duplicate ? (isEn ? 'Already known' : 'Já aprendida')
                    : knownWordIds.includes(recentWord.id) ? recentWord.nameEn
                      : '+1 ' + maskedWordName(recentWord.nameEn, wordBits[recentWord.id], getWordBitRequirement(recentWord.id))
                  : (isEn ? 'Random word bit' : 'Pedaço aleatório')}
            </small>
            <span>
              {complete ? (isEn ? 'Complete' : 'Completo') : isEn ? 'Generate' : 'Gerar'}
              {!complete && (wordBitCredits > 0
                ? <b>{isEn ? 'Free' : 'Grátis'} ({wordBitCredits})</b>
                : <><MarketSpriteIcon name="wordSand" size={19} />{format(wordBitCost)}</>)}
            </span>
          </button>
        </div>
        {!complete && misses >= WORD_BIT_MISS_LIMIT && (
          <p role="status" className="sb-guarantee">
            {isEn ? 'Next Word Bit guaranteed for an incomplete word.' : 'Próximo fragmento garantido para uma palavra incompleta.'}
          </p>
        )}

        <div className="sb-workspace">
          <WordList known={knownWordIds} bits={wordBits} selected={selectedWords} lastBit={lastBit?.id ?? null} onToggle={toggleWord} isEn={isEn} />
          <section className="sb-combo" aria-label={tx.combination}>
            <h2>{tx.combination}<small>{selectedWords.length} / 2</small></h2>
            <div className="sb-pair">
              {[0, 1].map(slot => {
                const word = WORD_MAP.get(selectedWords[slot])
                return (
                  <button key={slot} type="button" disabled={!word} onClick={() => word && toggleWord(word.id)}
                    title={word ? `${isEn ? 'Remove' : 'Remover'} ${word.nameEn}` : undefined}>
                    {word ? <>
                      <WordGlyph word={word} />
                      <span><small>{tx.category[word.category]}</small>{word.nameEn}</span>
                      <X size={14} />
                    </> : <><Plus size={15} />{isEn ? 'Word' : 'Palavra'} {slot + 1}</>}
                  </button>
                )
              })}
              <Plus size={15} />
            </div>
            <div className="sb-result" aria-live="polite">
              <div className="sb-scene">
                <div className="sb-seal" aria-hidden="true">
                  {previewSpell && costs ? <SpellGlyph spell={previewSpell} /> : <><BookOpenText /><b>?</b></>}
                </div>
                {previewSpell && costs ? (
                  <SpellStats spell={previewSpell} costs={costs} isEn={isEn} />
                ) : (
                  <div>
                    <strong>{previewSpell?.name ?? tx.combination}</strong>
                    <p>{previewSpell ? spellVisualDescription(previewSpell, isEn)
                      : isEn ? 'Two learned words form a spell.' : 'Duas palavras aprendidas formam uma magia.'}</p>
                  </div>
                )}
              </div>
              {previewSpell && costs && <SpellDetails spell={previewSpell} derived={spellDerived} costs={costs} isEn={isEn} />}
            </div>
            <div className="sb-actions">
              {costs ? <>
                <b><Check size={16} />{isEn ? 'Spell created' : 'Magia criada'}</b>
                <button type="button" className="sb-gold" onClick={() => setTab('spells')}>
                  {isEn ? 'View spells' : 'Ver magias'}<ChevronRight size={16} />
                </button>
              </> : <>
                <div>
                  <small>{isEn ? 'Creation cost' : 'Custo de criação'}</small>
                  <strong><MarketSpriteIcon name="wordSand" size={20} />{price ? format(price) : '-'}</strong>
                  {shortfall > 0 && <small className="sb-short">{isEn ? `Need ${format(shortfall)} more` : `Falta areia: ${format(shortfall)}`}</small>}
                </div>
                <button type="button" className="sb-gold" disabled={!previewSpell || shortfall > 0}
                  onClick={() => previewSpell && createSpellFromWords(previewSpell.word1Id, previewSpell.word2Id)}>
                  {isEn ? 'Create spell' : 'Criar magia'}
                </button>
              </>}
            </div>
          </section>
        </div>
      </div>

      {/* ── SPELLS TAB ───────────────────────────────────────────────────── */}
      {tab === 'elements' && (
        <ElementPrismPanel selected={selectedElement} onSelect={setSelectedElement} />
      )}

      {tab === 'spells' && (
        <div className="sb-spells">
          <div ref={autoConfigRef} className="sb-bar" onKeyDown={e => {
            if (showAutoConfig && e.key === 'Escape') {
              e.stopPropagation()
              setShowAutoConfig(false)
              autoTriggerRef.current?.focus()
            }
          }}>
            <h2>{isEn ? 'Shortcuts' : 'Atalhos'}
              <span><Droplet size={16} fill="#309cee" /> {Math.floor(mana)} / {spellDerived.maxMana}</span>
            </h2>
            <div className="sb-slots">
              {spellSlots.map((sid, i) => {
                const spell = sid ? availableSpells.find(s => s.id === sid) : null
                const cd = sid ? (cooldowns[sid] ?? 0) : 0
                const isAuto = spellAutoSlots[i]?.enabled ?? false
                const cost = spell && spellCosts(spell, weaponProfile, spellSlots[0], spellDerived).mana
                const label = assigningSpell ? `${tx.assignTitle} ${i + 1}` : spell
                  ? `Slot ${i + 1}: ${spell.name} (${tx.removeSlot})` : `Slot ${i + 1} (${tx.emptySlot})`
                return (
                  <button key={i} type="button" onClick={() => {
                    if (assigningSpell) handleAssignSlot(i)
                    else if (spell) setSpellSlot(i, null)
                  }}
                    data-assigning={!!assigningSpell} data-empty={!spell}
                    aria-label={label} title={label}>
                    {spell && cost ? <>
                      <SpellGlyph spell={spell} />
                      <span className={mana < cost ? 'sb-short' : undefined}><Droplet size={10} fill="currentColor" />{cost}</span>
                      {cd > 0 && <b>{cd}t</b>}
                      {isAuto && <small aria-label={tx.auto}>A</small>}
                    </> : i + 1}
                  </button>
                )
              })}
              <button ref={autoTriggerRef} type="button" onClick={() => setShowAutoConfig(v => !v)}
                aria-expanded={showAutoConfig} aria-controls={showAutoConfig ? 'sb-auto' : undefined} title={tx.autoTitle}>
                <Settings size={21} />
              </button>
            </div>
            {assigningSpell && <p role="status">{tx.chooseSlot}</p>}

            {showAutoConfig && (
              <div ref={autoPanelRef} id="sb-auto" className="sb-auto" tabIndex={-1} role="group" aria-label={tx.autoCast}>
                <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-2">
                  {tx.autoCast}
                </p>
                {spellSlots.map((sid, i) => {
                  const spell = sid ? availableSpells.find(s => s.id === sid) : null
                  const cfg: AutoCastConfig = spellAutoSlots[i] ?? { enabled: false, hpThreshold: 0.7 }
                  const isHeal = spell?.effect.type === 'heal'
                  return (
                    <div key={i} className="flex items-center gap-2 py-1.5 border-b border-slate-100 dark:border-slate-700/60 last:border-0">
                      <span className="text-[10px] font-bold text-slate-400 w-3 shrink-0">{i + 1}</span>
                      {spell ? (
                        <>
                          <SpellGlyph spell={spell} />
                          <span className="text-xs text-slate-700 dark:text-slate-200 flex-1 truncate min-w-0">
                            {spell.name}
                          </span>
                          {isHeal && cfg.enabled && (
                            <select
                              className="text-[10px] bg-slate-100 dark:bg-slate-700 rounded px-1 py-0.5 text-slate-600 dark:text-slate-300 border-0 shrink-0"
                              aria-label={`${i + 1}: ${spell.name} HP`} value={cfg.hpThreshold}
                              onChange={e => setAutoSlot(i, { ...cfg, hpThreshold: Number(e.target.value) })}
                              onClick={e => e.stopPropagation()}
                            >
                              <option value={0.5}>HP &lt; 50%</option>
                              <option value={0.6}>HP &lt; 60%</option>
                              <option value={0.7}>HP &lt; 70%</option>
                              <option value={0.8}>HP &lt; 80%</option>
                              <option value={0.9}>HP &lt; 90%</option>
                              <option value={1.0}>{tx.always}</option>
                            </select>
                          )}
                          <button
                            type="button"
                            aria-label={`${i + 1}: ${tx.auto} ${spell.name}`} aria-pressed={cfg.enabled}
                            onClick={() => setAutoSlot(i, { ...cfg, enabled: !cfg.enabled })}
                            className={cn(
                              'text-[10px] font-bold px-2 py-0.5 rounded-full transition-colors shrink-0',
                              cfg.enabled
                                ? 'bg-indigo-500 text-white'
                                : 'bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-300 dark:hover:bg-slate-600',
                            )}
                          >
                            {cfg.enabled ? 'AUTO' : 'OFF'}
                          </button>
                        </>
                      ) : (
                        <span className="text-xs text-slate-400 dark:text-slate-600 italic">
                          {tx.emptySlot}
                        </span>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <div className="sb-filters">
            <input type="search" aria-label={tx.search} value={spellQuery}
              onChange={e => setSpellQuery(e.target.value)} placeholder={tx.search} />
            <select value={effectFilter} title={tx.filterEffect}
              onChange={e => setEffectFilter(e.target.value as SpellEffectFilter)}>
              <option value="all">{tx.filterEffect}</option>
              {SPELL_EFFECT_TYPES.map(type => <option key={type} value={type}>{tx.effect[type]}</option>)}
            </select>
            <select value={rarityFilter} title={tx.filterRarity}
              onChange={e => setRarityFilter(e.target.value as SpellRarityFilter)}>
              <option value="all">{tx.filterRarity}</option>
              {SPELL_RARITIES.map(rarity => (
                <option key={rarity} value={rarity}>{(isEn ? RARITY_LABEL_EN : RARITY_LABEL)[rarity]}</option>
              ))}
            </select>
            {hasSpellFilters && (
              <button type="button" onClick={() => {
                setSpellQuery('')
                setEffectFilter('all')
                setRarityFilter('all')
              }}>
                {filteredSpells.length}/{availableSpells.length} · {tx.clearFilters} <X size={14} />
              </button>
            )}
          </div>

          {/* Spell list */}
          {availableSpells.length === 0 ? (
            <p className="text-[10px] text-slate-400 dark:text-slate-600 italic text-center py-3">
              {tx.noSpells}
            </p>
          ) : filteredSpells.length === 0 ? (
            <p className="text-[10px] text-slate-400 dark:text-slate-600 italic text-center py-3">
              {tx.noFilteredSpells}
            </p>
          ) : (
            <div className="flex flex-col gap-1.5">
              {filteredSpells.map(spell => (
                <SpellCard
                  key={spell.id}
                  spell={spell}
                  costs={spellCosts(spell, weaponProfile, spellSlots[0], spellDerived)}
                  derived={spellDerived}
                  onAssign={() => setAssigningSpell(a => a === spell.id ? null : spell.id)}
                  isAssigning={assigningSpell === spell.id}
                  slots={spellSlots.flatMap((id, i) => id === spell.id ? [i + 1] : [])}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
