import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { PixelWord, SpellGlyph } from '../components/SpellGlyph'
import {
  ELEMENT_LORE, ELEMENT_ORDER, maskedWordName, PRISM_RELATION, RARITY_LABEL, RARITY_LABEL_EN,
  SPELL_EFFECT_TYPES, SPELL_RARITIES, SPELLBOOK_TEXT, spellSearchText, spellVisualDescription,
} from '../components/spellText'
import type { PrismRelationKey, SpellEffectFilter, SpellRarityFilter } from '../components/spellText'
import { findSpell, SPELL_MAP } from '../data/spells'
import { ALL_WORDS, WORD_MAP, wordMeaning } from '../data/words'
import { useHeroStats } from '../lib/heroDerived'
import { spellCosts } from '../modules/hero/stats'
import { isWordCatalogComplete, WORD_BIT_MISS_LIMIT } from '../modules/magic/words'
import { useHeroStore } from '../store/heroStore'
import { useSettingsStore } from '../store/settingsStore'
import {
  getKnownWordIds, getPlayerSpells, getSpellCreationCost, getWordBitCost, getWordBitRequirement,
  getWordSandPerSecond, useSpellStore,
} from '../store/spellStore'
import { ELEMENT_PRISM } from '../types/element'
import type { ElementType } from '../types/element'
import type { Spell, SpellEffectType, SpellRarity, Word } from '../types/spell'
import { stopPlacing, usePlacing } from './placing'
import { spellLines, turns } from './spellLines'
import './grimoire.css'

type Tab = 'words' | 'spells' | 'elements'
const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
// Words and spells are feminine in Portuguese.
const rarityName = (rarity: SpellRarity, en: boolean) => en ? RARITY_LABEL_EN[rarity] : RARITY_LABEL[rarity].replace(/o$/, 'a')

const Sand = ({ bit, dim }: { bit?: boolean; dim?: boolean }) =>
  <i className="ng-sand" data-bit={bit} data-dim={dim} aria-hidden="true" />

/** Costs and effects of any spell, with the numbers of the hero right now. */
function useSpellFacts(en: boolean) {
  const { derived, weaponProfile } = useHeroStats()
  const firstSpell = useSpellStore(s => s.spellSlots[0])
  return useMemo(() => (spell: Spell) => {
    const costs = spellCosts(spell, weaponProfile, firstSpell, derived)
    return { ...costs, lines: spellLines(spell, derived, en, costs.cooldown) }
  }, [derived, weaponProfile, firstSpell, en])
}

function Kind({ spell, en }: { spell: Spell; en: boolean }) {
  return (
    <span className="ng-kind" data-rarity={spell.rarity}>
      <i aria-hidden="true" />{rarityName(spell.rarity, en)}, {SPELLBOOK_TEXT[en ? 'en' : 'pt'].effect[spell.effect.type].toLowerCase()}
    </span>
  )
}

const price = ({ mana, cooldown }: { mana: number; cooldown: number }, en: boolean) =>
  en ? `${mana} mana, ${cooldown}-turn cooldown` : `${mana} de mana, recarga de ${turns(cooldown, en)}`

export default function NovaGrimoire() {
  const en = useSettingsStore(s => s.lang === 'en')
  const tx = SPELLBOOK_TEXT[en ? 'en' : 'pt']
  const earned = useSpellStore(s => s.earnedWordIds)
  const bits = useSpellStore(s => s.wordBits)
  const crafted = useSpellStore(s => s.craftedSpellIds)
  const known = useMemo(() => getKnownWordIds(earned, bits), [earned, bits])
  const spells = useMemo(() => getPlayerSpells(known, crafted), [known, crafted])
  const slot = usePlacing(s => s.slot)
  const [tab, setTab] = useState<Tab>(() => spells.length || slot !== null ? 'spells' : 'words')
  const [pair, setPair] = useState<string[]>([])
  const [target, setTarget] = useState<string | null>(null)
  const root = useRef<HTMLDivElement>(null)

  // An empty slot of the belt asks for a spell.
  useEffect(() => { if (slot !== null) setTab('spells') }, [slot])

  function open(next: Tab, spellId: string | null = null) {
    if (next !== 'spells') stopPlacing()
    setTab(next)
    setTarget(spellId)
    root.current?.closest('.nv-sheet')?.scrollTo({ top: 0 })
  }

  return (
    <div className="ng" ref={root}>
      <header>
        <h2>{en ? 'Grimoire' : 'Grimório'}</h2>
        <button type="button" className="ng-button" aria-haspopup="dialog"
          onClick={() => document.querySelector<HTMLButtonElement>('.nv-belt .ii-auto-open')?.click()}>
          {en ? 'Auto-use' : 'Uso automático'}
        </button>
      </header>
      <div className="ng-tabs" role="group" aria-label={en ? 'Grimoire' : 'Grimório'}>
        {(['words', 'spells', 'elements'] as const).map(id => (
          <button key={id} type="button" data-tab={id} aria-pressed={tab === id} onClick={() => open(id)}>
            {tx[id]} {id !== 'elements' && <small>{id === 'words' ? `${known.length}/${ALL_WORDS.length}` : spells.length}</small>}
          </button>
        ))}
      </div>
      {tab === 'spells' && <Spells spells={spells} target={target} en={en}
        onWords={spell => { setPair([spell.word1Id, spell.word2Id]); open('words') }} />}
      {tab === 'words' && <Words known={known} pair={pair} setPair={setPair} en={en} onSpells={id => open('spells', id)} />}
      {tab === 'elements' && <Elements en={en} />}
    </div>
  )
}

function Spells({ spells, target, en, onWords }: {
  spells: Spell[]; target: string | null; en: boolean; onWords(spell: Spell): void
}) {
  const tx = SPELLBOOK_TEXT[en ? 'en' : 'pt']
  const { derived } = useHeroStats()
  const maxMana = Math.round(derived.maxMana)
  const facts = useSpellFacts(en)
  const mana = useHeroStore(s => Math.floor(s.mana))
  const slots = useSpellStore(s => s.spellSlots)
  const setSlot = useSpellStore(s => s.setSpellSlot)
  const { spellId, slot } = usePlacing()
  const [query, setQuery] = useState('')
  const [effect, setEffect] = useState<SpellEffectFilter>('all')
  const [rarity, setRarity] = useState<SpellRarityFilter>('all')
  const [open, setOpen] = useState(false)
  const list = useRef<HTMLDivElement>(null)

  const texts = useMemo(() => new Map(spells.map(spell =>
    [spell.id, fold([spellSearchText(spell, en, derived), ...facts(spell).lines].join(' '))])), [spells, en, derived, facts])
  const needle = fold(useDeferredValue(query).trim())
  const found = useMemo(() => spells.filter(spell => texts.get(spell.id)!.includes(needle)), [spells, texts, needle])
  const byEffect = (spell: Spell) => effect === 'all' || spell.effect.type === effect
  const byRarity = (spell: Spell) => rarity === 'all' || spell.rarity === rarity
  const shown = found.filter(spell => byEffect(spell) && byRarity(spell))
  const filters = Number(effect !== 'all') + Number(rarity !== 'all')
  const placing = spellId ? SPELL_MAP.get(spellId) : null
  const slotsOf = (id: string) => slots.flatMap((other, i) => other === id ? [i] : [])

  useEffect(() => {
    if (target) list.current?.querySelector(`[data-spell=${target}]`)?.scrollIntoView({ block: 'center' })
  }, [target])

  function assign(spell: Spell) {
    if (spellId === spell.id) return stopPlacing()
    if (slot === null) return usePlacing.setState({ spellId: spell.id })
    setSlot(slot, spell.id)
    stopPlacing()
  }

  if (!spells.length) return <p className="ng-empty">{en
    ? 'No spells yet. Join two learned words in the Words tab to create the first one.'
    : 'Nenhuma magia ainda. Junte duas palavras aprendidas na aba Palavras para criar a primeira.'}</p>

  return <>
    {(placing || slot !== null) && (
      <div className="ng-placing" role="status">
        {placing && <SpellGlyph spell={placing} />}
        <div>
          <b>{placing ? placing.name : en ? `Spell slot ${slot! + 1}` : `Espaço ${slot! + 1} do cinto`}</b>
          <span>{placing ? (en ? 'Tap a slot on the belt.' : 'Toque em um espaço do cinto.')
            : en ? 'Choose a spell from the list.' : 'Escolha uma magia da lista.'}</span>
        </div>
        <div className="ng-stack">
          {placing && slotsOf(placing.id).length > 0 && (
            <button type="button" className="ng-button" onClick={() => {
              slotsOf(placing.id).forEach(i => setSlot(i, null))
              stopPlacing()
            }}>{en ? 'Take off the belt' : 'Tirar do cinto'}</button>
          )}
          <button type="button" className="ng-button" onClick={stopPlacing}>{en ? 'Cancel' : 'Cancelar'}</button>
        </div>
      </div>
    )}
    <div className="ng-search">
      <input type="search" value={query} onChange={event => setQuery(event.target.value)} autoComplete="off"
        placeholder={en ? 'Name, word, effect...' : 'Nome, palavra, efeito...'} aria-label={tx.search} />
      <button type="button" className="ng-button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {en ? 'Filters' : 'Filtros'}{filters > 0 && ` (${filters})`}
      </button>
    </div>
    <div className="ng-filters" data-open={open}>
      <Chips<SpellEffectType> label={tx.filterEffect} all={en ? 'All' : 'Todos'} value={effect} onChange={setEffect} spells={found.filter(byRarity)}
        options={SPELL_EFFECT_TYPES.map(id => [id, tx.effect[id]])} read={spell => spell.effect.type} />
      <Chips<SpellRarity> label={tx.filterRarity} all={en ? 'All' : 'Todas'} value={rarity} onChange={setRarity} spells={found.filter(byEffect)}
        options={SPELL_RARITIES.map(id => [id, rarityName(id, en)])} read={spell => spell.rarity} rarity />
    </div>
    <div className="ng-count">
      {query.trim() || filters ? <>
        <span role="status">{en ? `${shown.length} of ${spells.length} spells` : `${shown.length} de ${spells.length} magias`}</span>
        <button type="button" className="ng-button" onClick={() => { setQuery(''); setEffect('all'); setRarity('all') }}>
          {en ? 'Clear' : 'Limpar'}
        </button>
      </> : <>
        <span>{en ? `${spells.length} unlocked spell${spells.length === 1 ? '' : 's'}`
          : spells.length === 1 ? '1 magia liberada' : `${spells.length} magias liberadas`}</span>
        <span>{en ? `Mana ${mana} of ${maxMana}` : `Mana ${mana} de ${maxMana}`}</span>
      </>}
    </div>
    {shown.length === 0 && <p className="ng-empty">{tx.noFilteredSpells}</p>}
    <div className="ng-list" ref={list}>
      {shown.map(spell => {
        const { lines: [headline, ...rest], ...costs } = facts(spell)
        const on = slotsOf(spell.id), active = spellId === spell.id
        const words = [spell.word1Id, spell.word2Id].map(id => wordMeaning(id, en)).join(en ? ' and ' : ' e ')
        return (
          <article key={spell.id} className="ng-spell" data-spell={spell.id} data-active={active}>
            <button type="button" className="ng-look" onClick={() => onWords(spell)}
              aria-label={en ? `${spell.name}: see its words` : `${spell.name}: ver as palavras`}
              title={`${spell.name}\n${words}\n${spellVisualDescription(spell, en)}`}>
              <SpellGlyph spell={spell} />
            </button>
            <div>
              <h3>{spell.name}</h3>
              <Kind spell={spell} en={en} />
              <span className="ng-price">{price(costs, en)}</span>
              <p><strong>{headline}.</strong> {rest.map(line => line + '. ').join('')}</p>
            </div>
            <button type="button" className="ng-button" data-strong={!on.length && !active} aria-pressed={active} onClick={() => assign(spell)}>
              {active ? (en ? 'Cancel' : 'Cancelar')
                : slot !== null ? (en ? 'Put here' : 'Colocar')
                : on.length ? `${en ? 'On belt' : 'No cinto'}: ${on.map(i => i + 1).join(', ')}` : en ? 'Assign' : 'Atribuir'}
            </button>
          </article>
        )
      })}
    </div>
  </>
}

function Chips<T extends string>({ label, all, value, onChange, options, spells, read, rarity }: {
  label: string; all: string; value: T | 'all'; onChange(value: T | 'all'): void
  options: [T, string][]; spells: Spell[]; read(spell: Spell): string; rarity?: boolean
}) {
  return (
    <div className="ng-chips" role="group" aria-label={label}>
      <span>{label}</span>
      {([['all', all], ...options] as [T | 'all', string][]).map(([id, name]) => {
        const count = id === 'all' ? spells.length : spells.filter(spell => read(spell) === id).length
        return (
          <button key={id} type="button" aria-pressed={value === id} data-none={count === 0}
            data-rarity={rarity && id !== 'all' ? id : undefined} onClick={() => onChange(id)}>
            {name} <small>{count}</small>
          </button>
        )
      })}
    </div>
  )
}

function Words({ known, pair, setPair, en, onSpells }: {
  known: string[]; pair: string[]; setPair(pair: string[]): void; en: boolean; onSpells(id: string): void
}) {
  const tx = SPELLBOOK_TEXT[en ? 'en' : 'pt']
  const level = useHeroStore(s => s.level)
  const wisdom = useHeroStore(s => s.attributes.sabedoria)
  const intellect = useHeroStore(s => s.attributes.inteligencia)
  const bits = useSpellStore(s => s.wordBits)
  const sand = useSpellStore(s => Math.floor(s.wordSand))
  const credits = useSpellStore(s => s.wordBitCredits)
  const misses = useSpellStore(s => s.wordBitMisses)
  const generate = useSpellStore(s => s.generateWordBit)
  const [last, setLast] = useState<{ id: string; repeated: boolean } | null>(null)
  const catalog = useRef<HTMLDivElement>(null)
  const format = useMemo(() => new Intl.NumberFormat(en ? 'en-US' : 'pt-BR').format, [en])
  const complete = isWordCatalogComplete(known)
  const bitCost = getWordBitCost(known.length)
  const rate = getWordSandPerSecond(level, intellect, wisdom)

  useEffect(() => {
    if (!last) return
    const id = window.setTimeout(() => setLast(null), 2200)
    return () => window.clearTimeout(id)
  }, [last])

  const names = en ? ['Learned', 'In progress', 'Unknown'] : ['Aprendidas', 'Em descoberta', 'Desconhecidas']
  const groups: Word[][] = [[], [], []]
  for (const word of ALL_WORDS) groups[known.includes(word.id) ? 0 : bits[word.id] > 0 ? 1 : 2].push(word)

  const toggle = (id: string) => setPair(pair.includes(id) ? pair.filter(other => other !== id) : [...pair.slice(-1), id])

  const lastWord = last && WORD_MAP.get(last.id)
  const news = complete ? (en ? 'All words known.' : 'Todas as palavras conhecidas.')
    : !lastWord ? (en ? 'Gives a bit of a random word.' : 'Dá um fragmento de uma palavra ao acaso.')
      : last.repeated ? (en ? `You already knew ${lastWord.nameEn}.` : `${lastWord.nameEn} você já conhecia.`)
        : known.includes(lastWord.id) ? (en ? `${lastWord.nameEn} learned!` : `${lastWord.nameEn} aprendida!`)
          : `+1 ${en ? 'of' : 'de'} ${maskedWordName(lastWord.nameEn, bits[lastWord.id], getWordBitRequirement(lastWord.id))}.`

  return <>
    <div className="ng-sandbar">
      <Sand />
      <div><b>{format(sand)}</b><span>{en ? 'Word Sand' : 'Areia de Palavra'}, +{format(Number(rate.toFixed(2)))}/s</span></div>
      <button type="button" className="ng-button" disabled={complete || (credits === 0 && sand < bitCost)} onClick={() => {
        const id = generate()
        if (id) setLast({ id, repeated: known.includes(id) })
      }}>
        <Sand bit />
        {complete ? (en ? 'Complete' : 'Completo')
          : credits > 0 ? (en ? `Generate, free (${credits})` : `Gerar, grátis (${credits})`)
            : en ? `Generate for ${format(bitCost)}` : `Gerar por ${format(bitCost)}`}
      </button>
      <p role="status">{news}{!complete && misses >= WORD_BIT_MISS_LIMIT && (en
        ? ' The next bit is guaranteed for an incomplete word.'
        : ' O próximo fragmento é garantido para uma palavra incompleta.')}</p>
    </div>
    <div className="ng-chips">
      {groups.map((words, i) => (
        <button key={i} type="button" disabled={!words.length}
          onClick={() => catalog.current?.querySelector(`[data-group="${i}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' })}>
          {names[i]} <small>{words.length}</small>
        </button>
      ))}
    </div>
    <div className="ng-workshop">
      <div className="ng-catalog" ref={catalog}>
        {groups.map((words, i) => words.length > 0 && (
          <section key={i} data-group={i} aria-label={names[i]}>
            <h3>{names[i]}</h3>
            <div className="ng-words">
              {words.map(word => {
                const have = bits[word.id] ?? 0, need = getWordBitRequirement(word.id)
                const place = pair.indexOf(word.id) + 1
                if (i > 0) return (
                  <button key={word.id} type="button" disabled data-new={word.id === last?.id}>
                    <Sand bit dim={i === 2} />
                    <span><b>{maskedWordName(word.nameEn, have, need)}</b><small>{have}/{need} {en ? 'bits' : 'fragmentos'}</small></span>
                    {i === 1 && <i style={{ width: `${100 * have / need}%` }} />}
                  </button>
                )
                const kind = `${tx.category[word.category]}, ${rarityName(word.rarity, en).toLowerCase()}`
                return (
                  <button key={word.id} type="button" aria-pressed={place > 0} data-rarity={word.rarity} data-new={word.id === last?.id}
                    title={`${word.nameEn}\n${wordMeaning(word.id, en)}. ${kind}`} onClick={() => toggle(word.id)}>
                    <PixelWord id={word.id} />
                    <span><b>{word.nameEn}</b><small>{wordMeaning(word.id, en)}</small></span>
                    <span className="sr-only">{kind}</span>
                    {place > 0 && <em>{place}</em>}
                  </button>
                )
              })}
            </div>
          </section>
        ))}
        <p>{tx.rareHint}</p>
      </div>
      <Mix pair={pair} toggle={toggle} sand={sand} en={en} format={format} onSpells={onSpells} />
    </div>
  </>
}

function Mix({ pair, toggle, sand, en, format, onSpells }: {
  pair: string[]; toggle(id: string): void; sand: number; en: boolean; format(value: number): string; onSpells(id: string): void
}) {
  const tx = SPELLBOOK_TEXT[en ? 'en' : 'pt']
  const crafted = useSpellStore(s => s.craftedSpellIds)
  const create = useSpellStore(s => s.createSpellFromWords)
  const facts = useSpellFacts(en)
  const spell = pair.length === 2 ? findSpell(pair[0], pair[1]) : null
  const done = !!spell && crafted.includes(spell.id)
  const cost = spell && !done ? getSpellCreationCost(spell, crafted.length) : 0
  const missing = Math.max(0, cost - sand)
  const about = spell && facts(spell)

  return (
    <section className="ng-mix" data-ready={!!spell} aria-label={tx.combination}>
      <div className="ng-pair">
        {[0, 1].map(i => {
          const word = WORD_MAP.get(pair[i])
          return word
            ? <button key={i} type="button" onClick={() => toggle(word.id)}
                aria-label={`${en ? 'Remove' : 'Tirar'} ${word.nameEn}`}><PixelWord id={word.id} /><span>{word.nameEn}</span></button>
            : <span key={i}>{en ? 'Word' : 'Palavra'} {i + 1}</span>
        })}
      </div>
      {spell && about ? <>
        <div className="ng-outcome" aria-live="polite">
          <SpellGlyph spell={spell} />
          <div><b>{spell.name}</b><Kind spell={spell} en={en} /><span className="ng-price">{price(about, en)}</span></div>
        </div>
        <p>{done ? about.lines.join('. ') + '.' : spellVisualDescription(spell, en)}</p>
        <div className="ng-close">
          {done ? <>
            <span className="ng-done">{en ? 'Spell created' : 'Magia criada'}</span>
            <button type="button" className="ng-button" data-strong onClick={() => onSpells(spell.id)}>{en ? 'View spells' : 'Ver magias'}</button>
          </> : <>
            <span><Sand />{format(cost)}{missing > 0 && <small>{en ? `${format(missing)} more needed` : `Faltam ${format(missing)}`}</small>}</span>
            <button type="button" className="ng-button" data-strong disabled={missing > 0}
              onClick={() => create(spell.word1Id, spell.word2Id)}>{en ? 'Create spell' : 'Criar magia'}</button>
          </>}
        </div>
      </> : <p>{en ? 'Choose two learned words to form a spell.' : 'Escolha duas palavras aprendidas para formar uma magia.'}</p>}
    </section>
  )
}

const DASHES: Partial<Record<PrismRelationKey, string>> = { immune: '3 2', resist: '1 1.6' }
const POWER: Record<PrismRelationKey, [string, string]> = { absorb: ['cura', 'heals'], immune: ['0%', '0%'], resist: ['50%', '50%'], weak: ['150%', '150%'] }

function Elements({ en }: { en: boolean }) {
  const [chosen, setChosen] = useState<ElementType>('ignis')
  const relationsOf = (id: ElementType): [PrismRelationKey, ElementType[]][] => {
    const prism = ELEMENT_PRISM[id]
    return [['absorb', [prism.absorb]], ['immune', prism.immuneTo], ['resist', prism.resistTo], ['weak', prism.weakTo]]
  }
  const relations = relationsOf(chosen)
  const relationTo = new Map(relations.slice(1).flatMap(([kind, ids]) => ids.map(id => [id, kind] as const)))
  const ring = ELEMENT_ORDER.filter(id => id !== chosen).map((id, i, all) => {
    const angle = -Math.PI / 2 + i / all.length * Math.PI * 2
    return { id, x: 50 + Math.cos(angle) * 40, y: 50 + Math.sin(angle) * 40, kind: relationTo.get(id) }
  })
  const label = (kind: PrismRelationKey) => PRISM_RELATION[kind][en ? 'en' : 'pt']
  const heading = (kind: PrismRelationKey) => kind === 'weak' ? (en ? 'Weak to' : 'Fraco contra') : label(kind)

  return <>
    <div className="ng-prism">
      <div className="ng-wheel" role="group" aria-label={en ? 'Elemental prism' : 'Prisma elemental'}>
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="40" />
          {ring.map(({ id, x, y, kind }) => kind && (
            <path key={id} stroke={PRISM_RELATION[kind].color} strokeDasharray={DASHES[kind]}
              d={`M${x + (50 - x) * 0.24} ${y + (50 - y) * 0.24}L${x + (50 - x) * 0.68} ${y + (50 - y) * 0.68}`} />
          ))}
        </svg>
        <button type="button" aria-pressed="true" style={{ left: '50%', top: '50%' }}>
          <PixelWord id={chosen} /><span>{wordMeaning(chosen, en)}</span>
        </button>
        {ring.map(({ id, x, y, kind }) => (
          <button key={id} type="button" data-kind={kind} onClick={() => setChosen(id)}
            aria-label={wordMeaning(id, en) + (kind ? `, ${label(kind).toLowerCase()}` : '')}
            style={{ left: `${x}%`, top: `${y}%`, '--c': kind && PRISM_RELATION[kind].color } as CSSProperties}>
            <PixelWord id={id} /><span>{wordMeaning(id, en)}</span>
          </button>
        ))}
      </div>
      <div className="ng-relations">
        <p>{ELEMENT_LORE[chosen][en ? 'en' : 'pt']}</p>
        {relations.map(([kind, ids]) => (
          <div key={kind} style={{ '--c': PRISM_RELATION[kind].color } as CSSProperties}>
            <b>{heading(kind)}</b><em>{POWER[kind][en ? 1 : 0]}</em>
            <span>{ids.map(id => (
              <button key={id} type="button" onClick={() => setChosen(id)}><PixelWord id={id} />{wordMeaning(id, en)}</button>
            ))}</span>
          </div>
        ))}
      </div>
    </div>
    <h3>{en ? 'Prism table' : 'Tabela do prisma'}</h3>
    <table className="ng-table">
      <thead><tr><th>{en ? 'Element' : 'Elemento'}</th>{relations.map(([kind]) => <th key={kind}>{label(kind)}</th>)}</tr></thead>
      <tbody>
        {ELEMENT_ORDER.map(id => (
          <tr key={id} data-active={id === chosen}>
            <th scope="row"><button type="button" onClick={() => setChosen(id)}><PixelWord id={id} />{wordMeaning(id, en)}</button></th>
            {relationsOf(id).map(([kind, ids]) => <td key={kind}>{ids.map(other => wordMeaning(other, en)).join(', ')}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  </>
}
