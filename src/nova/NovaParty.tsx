import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { npcClassLabel, npcEffectiveAttributes, npcLevel, npcRaceLabel } from '../formulas/npcs'
import { SpellGlyph } from '../components/SpellGlyph'
import { wordMeaning } from '../data/words'
import { usePartyAttributeBonus } from '../lib/partyBonuses'
import { partySlotColor } from '../lib/partySlots'
import { ATTRIBUTE_KEYS } from '../modules/hero/attributes'
import { followerBonus } from '../modules/hero/stats'
import { canAssign, type Formation } from '../modules/party/roster'
import { useHeroStore } from '../store/heroStore'
import { usePartyStore } from '../store/partyStore'
import { useSettingsStore } from '../store/settingsStore'
import { getSpellById } from '../store/spellStore'
import type { PartyNpc, PartySlot } from '../types/party'
import { attributeName, level as levelText, number } from './gearText'
import Person from './Person'
import { useSheetDrag } from './useSheetDrag'
import './grimoire.css'
import './party.css'

const RECENT = 5
const ACCENTS: Record<string, string> = { Guardiao: 'Guardião', Clerigo: 'Clérigo', Lamina: 'Lâmina', Anao: 'Anão' }
const accent = (text: string) => text.replace(/Guardiao|Clerigo|Lamina|Anao/g, word => ACCENTS[word])
const fullName = (npc: PartyNpc, en: boolean) => en ? npc.nameEn : accent(npc.name)
const className = (npc: PartyNpc, en: boolean) => accent(npcClassLabel(npc.class, en))
const slotStyle = (id: string) => ({ '--r': partySlotColor(id) }) as CSSProperties

type Choice = { member: string } | { vacancy: string } | null
type History = { current: PartySlot[]; previous: Formation[] }

export default function NovaParty({ profileId, setProfileId }: { profileId: string | null; setProfileId(id: string | null): void }) {
  const en = useSettingsStore(s => s.lang === 'en')
  const heroLevel = useHeroStore(s => s.level)
  const slots = usePartyStore(s => s.slots)
  const npcs = usePartyStore(s => s.knownNpcs)
  const [history, setHistory] = useState<History>()
  const root = useRef<HTMLDivElement>(null)
  const scroll = useRef(0)
  const profile = npcs.find(npc => npc.id === profileId)

  // The profile takes the sheet, and going back returns to where it was opened.
  function show(id: string | null) {
    const sheet = root.current?.closest('.nv-sheet')
    if (id && sheet) scroll.current = sheet.scrollTop
    setProfileId(id)
  }
  useLayoutEffect(() => { root.current?.closest('.nv-sheet')?.scrollTo({ top: profileId ? 0 : scroll.current }) }, [profileId])

  return (
    <div className="ng np" ref={root}>
      {profile ? <Profile npc={profile} slots={slots} heroLevel={heroLevel} en={en} close={() => show(null)} />
        : <Camp en={en} heroLevel={heroLevel} slots={slots} npcs={npcs} history={history} setHistory={setHistory} openProfile={show} />}
    </div>
  )
}

function Camp({ en, heroLevel, slots, npcs, history, setHistory, openProfile }: {
  en: boolean; heroLevel: number; slots: PartySlot[]; npcs: PartyNpc[]
  history?: History; setHistory(history: History): void; openProfile(id: string): void
}) {
  const store = usePartyStore.getState
  const bonus = usePartyAttributeBonus(heroLevel)
  const [choice, setChoice] = useState<Choice>(null)
  const [message, setMessage] = useState('')
  const root = useRef<HTMLDivElement>(null)

  const previous = history?.current === slots ? history.previous : []
  const member = (id?: string | null) => npcs.find(npc => npc.id === id)
  const selected = choice && 'member' in choice ? member(choice.member) : undefined
  const vacancy = choice && 'vacancy' in choice ? choice.vacancy : undefined
  const reserve = npcs.filter(npc => !slots.some(slot => slot.memberId === npc.id))
  const first = (npc: PartyNpc) => fullName(npc, en).split(' ')[0]
  const slotName = (id: string) => `${en ? 'slot' : 'vaga'} ${slots.findIndex(slot => slot.id === id) + 1}`
  const capital = (text: string) => text[0].toUpperCase() + text.slice(1)
  const gain = (key: typeof ATTRIBUTE_KEYS[number], value: number) =>
    `${value > 0 ? '+' : ''}${value.toLocaleString(en ? 'en' : 'pt-BR', { maximumFractionDigits: 2 })} ${en ? '' : 'de '}${attributeName(key, en).toLowerCase()}`
  const moved = (npc: PartyNpc, slot?: string) => en
    ? `${first(npc)} moved to ${slot ? slotName(slot) : 'the reserve'}` : `${first(npc)} foi para a ${slot ? slotName(slot) : 'reserva'}`

  const cancel = useCallback(() => {
    setChoice(null)
    setMessage(en ? 'Selection cancelled' : 'Seleção cancelada')
  }, [en])

  // Escape or a tap outside every button ends the selection.
  useEffect(() => {
    if (!choice) return
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') cancel() }
    const outside = (event: PointerEvent) => { if (!root.current?.contains((event.target as Element).closest('button'))) cancel() }
    document.addEventListener('keydown', key)
    document.addEventListener('pointerdown', outside, true)
    return () => {
      document.removeEventListener('keydown', key)
      document.removeEventListener('pointerdown', outside, true)
    }
  }, [choice, cancel])

  function change(action: () => void, description: string) {
    action()
    const current = store().slots
    setChoice(null)
    if (current === slots) return setMessage(en ? 'Incompatible slot' : 'Vaga incompatível')
    setHistory({ current, previous: [...previous.slice(-19), slots.map(({ id, memberId, mode }) => ({ id, memberId, mode }))] })
    setMessage(description)
  }

  function undo() {
    store().undoFormation(previous[previous.length - 1])
    const current = store().slots
    setChoice(null)
    if (current === slots) return setMessage(en ? 'Cannot undo right now' : 'Não é possível desfazer agora')
    setHistory({ current, previous: previous.slice(0, -1) })
    setMessage(en ? 'Change undone' : 'Alteração desfeita')
  }

  function assign(id: string, target: string) {
    const npc = member(id), slot = slots.find(s => s.id === target)
    if (!npc || !slot || slot.memberId === id) return cancel()
    const source = slots.find(s => s.memberId === id), other = member(slot.memberId)
    change(() => store().assignToSlot(target, id), moved(npc, target) + (other ? `. ${moved(other, source?.id)}` : ''))
  }
  const remove = (slot: PartySlot, npc: PartyNpc) => change(() => store().removeFromSlot(slot.id), moved(npc))

  function choose(slot: PartySlot) {
    if (selected) return assign(selected.id, slot.id)
    if (slot.memberId) return setChoice({ member: slot.memberId })
    if (vacancy === slot.id) return cancel()
    if (!reserve.length) return setMessage(en ? 'Reserve is empty' : 'Reserva vazia')
    setChoice({ vacancy: slot.id })
    root.current?.querySelector('.np-pick')?.scrollIntoView({ block: 'nearest' })
  }

  function pick(npc: PartyNpc) {
    if (vacancy) return assign(npc.id, vacancy)
    if (selected === npc) return cancel()
    setChoice({ member: npc.id })
    root.current?.querySelector('.np-slots')?.scrollIntoView({ block: 'nearest' })
  }

  useSheetDrag(root, {
    targetsOf({ dataset: { id } }) {
      const inParty = slots.some(slot => slot.memberId === id)
      const places = slots.filter(slot => canAssign({ slots, knownNpcs: npcs }, slot.id, id!)).map(slot => `[data-slot=${slot.id}]`)
      return [...root.current!.querySelectorAll<HTMLElement>([...places, ...inParty ? ['.np-reserve'] : []].join() || 'none')]
    },
    drop({ dataset }, { dataset: { slot: target } }) {
      if (target) return assign(dataset.id!, target)
      const slot = slots.find(s => s.memberId === dataset.id), npc = member(dataset.id)
      if (slot && npc) remove(slot, npc)
    },
  })

  const profileButton = (npc: PartyNpc, button = false) => (
    <button type="button" className={button ? 'ng-button' : undefined} data-profile={npc.id} onClick={() => openProfile(npc.id)}
      aria-label={`${en ? 'Profile' : 'Ficha'}: ${fullName(npc, en)}`}>{en ? 'Profile' : 'Ficha'}</button>
  )
  const gains = ATTRIBUTE_KEYS.filter(key => bonus[key] !== 0)

  return (
    <div className="np-sheet" ref={root}>
      <header>
        <h2>{en ? 'Party' : 'Grupo'}</h2>
        <button type="button" className="ng-button" data-undo disabled={!previous.length} onClick={undo}
          title={en ? 'Undo formation change' : 'Desfazer alteração na formação'}>{en ? 'Undo' : 'Desfazer'}</button>
      </header>
      <Rescued en={en} heroLevel={heroLevel} />
      <p className="np-bonus"><b>{en ? 'Followers' : 'Seguidores'}</b>
        {gains.length ? gains.map(key => <span key={key}>{gain(key, bonus[key])}</span>) : <span>{en ? 'No bonus' : 'Sem bônus'}</span>}</p>
      <div>
        <div className="np-slots">
          {slots.map(slot => {
            const npc = member(slot.memberId), label = capital(slotName(slot.id))
            const picked = vacancy === slot.id || (!!npc && selected === npc)
            return (
              <article key={slot.id} data-slot={slot.id} style={slotStyle(slot.id)} data-picked={picked} aria-label={label}
                data-target={!!selected && canAssign({ slots, knownNpcs: npcs }, slot.id, selected.id)}>
                <button type="button" className="np-face" aria-pressed={picked} data-drag={npc && 'member'} data-id={npc?.id} onClick={() => choose(slot)}
                  aria-label={`${label}: ${npc ? `${fullName(npc, en)}, ${levelText(npcLevel(heroLevel, npc), en)}` : en ? 'empty' : 'vazia'}`}>
                  {npc ? <Person npc={npc} /> : <span className="np-open" />}
                  <b>{npc ? first(npc) : en ? 'Open slot' : 'Vaga livre'}</b>
                  <small>{npc ? `${en ? 'Level' : 'Nível'} ${npcLevel(heroLevel, npc)}` : en ? 'Choose' : 'Escolher'}</small>
                </button>
                {npc && <div className="np-more">
                  {profileButton(npc)}
                  <button type="button" data-remove onClick={() => remove(slot, npc)} title={en ? 'Remove' : 'Retirar'}
                    aria-label={`${en ? 'Remove' : 'Retirar'} ${fullName(npc, en)}`}>×</button>
                </div>}
                <div className="np-modes" role="group" aria-label={label}>
                  {(['follow', 'explore'] as const).map(mode => {
                    const name = mode === 'follow' ? (en ? 'Follow' : 'Seguir') : en ? 'Explore' : 'Explorar'
                    return <button key={mode} type="button" aria-pressed={slot.mode === mode} onClick={() => {
                      if (slot.mode !== mode) change(() => store().setSlotMode(slot.id, mode), `${label}: ${name.toLowerCase()}`)
                      else if (choice) cancel()
                    }}>{name}</button>
                  })}
                </div>
              </article>
            )
          })}
        </div>
        <div className="np-fire" aria-hidden="true" />
        <div className="np-status">
          <span role="status">{vacancy ? `${capital(slotName(vacancy))}: ${en ? 'choose who joins.' : 'escolha quem entra.'}`
            : selected ? `${fullName(selected, en)}: ${en ? 'choose a slot.' : 'escolha uma vaga.'}`
            : message || (en ? 'Tap or drag to swap places.' : 'Toque ou arraste para trocar de lugar.')}</span>
          {choice && <button type="button" className="ng-button" onClick={cancel}>{en ? 'Cancel' : 'Cancelar'}</button>}
        </div>
      </div>
      <section className="np-reserve" aria-label={en ? 'Reserve' : 'Reserva'}>
        <h3>{en ? 'Reserve' : 'Reserva'} <small>{reserve.length}</small></h3>
        {!reserve.length && <p>{en ? 'Nobody in the reserve.' : 'Ninguém na reserva.'}</p>}
        {reserve.map(npc => {
          const alone = followerBonus(heroLevel, [{ id: 'preview', mode: 'follow', memberId: npc.id }], [npc])
          const best = ATTRIBUTE_KEYS.reduce((a, b) => alone[b] > alone[a] ? b : a)
          return (
            <div key={npc.id} className="np-row" data-picked={selected === npc}>
              <button type="button" className="np-pick" aria-pressed={selected === npc} data-drag="member" data-id={npc.id} onClick={() => pick(npc)}>
                <span className="np-portrait"><Person npc={npc} /></span>
                <span><b>{fullName(npc, en)}</b>
                  <small>{className(npc, en)}, {levelText(npcLevel(heroLevel, npc), en)}</small>
                  <small data-gain>{gain(best, alone[best])} {en ? 'when following' : 'ao seguir'}</small></span>
              </button>
              {profileButton(npc, true)}
            </div>
          )
        })}
      </section>
      <Explorers en={en} slots={slots} npcs={npcs} />
      <section className="np-soon">
        <div>
          <h3>Pets <small>{en ? 'Soon' : 'Em breve'}</small></h3>
          <p>{en ? 'Pets will use the same party slots and have their own progression. They can follow you or gather resources for you.'
            : 'Pets vão ocupar as mesmas vagas do grupo e ter progressão própria. Poderão seguir você ou coletar recursos.'}</p>
        </div>
        <div>
          <h3>{en ? 'Friends' : 'Amigos'}</h3>
          <p>{en ? 'Friends will use these same party slots when Friend Codes become available.'
            : 'Amigos poderão ocupar as mesmas vagas do grupo quando o código de amigo estiver disponível.'}</p>
          <input disabled aria-label={en ? 'Friend Code' : 'Código de amigo'} placeholder={en ? 'Friend Code' : 'Código de amigo'} />
        </div>
      </section>
    </div>
  )
}

function Rescued({ en, heroLevel }: { en: boolean; heroLevel: number }) {
  const offers = usePartyStore(s => s.recruitOffers)
  const accept = usePartyStore(s => s.acceptRecruit)
  const dismiss = usePartyStore(s => s.dismissRecruit)
  if (!offers.length) return null
  return (
    <section className="np-rescued">
      <h3>{en ? 'Rescued' : 'Resgatados'} <small>{offers.length}</small></h3>
      {offers.map(({ npc }) => (
        <div key={npc.id} className="np-row">
          <span className="np-portrait"><Person npc={npc} /></span>
          <div><b>{fullName(npc, en)}</b><small>{className(npc, en)}, {levelText(npcLevel(heroLevel, npc), en)}</small></div>
          <div className="np-answer">
            <button type="button" className="ng-button" data-strong onClick={() => accept(npc.id)}>{en ? 'Invite' : 'Chamar'}</button>
            <button type="button" className="ng-button" onClick={() => dismiss(npc.id)}>{en ? 'Skip' : 'Recusar'}</button>
          </div>
        </div>
      ))}
    </section>
  )
}

function rewardText(reward: string, en: boolean) {
  if (reward === 'patrulhando') return en ? 'Patrolling' : 'Patrulhando'
  if (reward === 'recuperando') return en ? 'Recovering' : 'Recuperando'
  const [, xp, gold] = reward.match(/^\+(\d+) XP \/ \+(\d+)g$/) ?? []
  return gold ? wonText(+xp, +gold, en) : reward
}
const wonText = (xp: number, gold: number, en: boolean) => `+${number(xp, en)} XP, +${number(gold, en)} ${en ? 'gold' : 'de ouro'}`

function Record({ npc, en }: { npc: PartyNpc; en: boolean }) {
  const { explorerWins: won, explorerLosses: lost, explorerPos: at, lastRewardText: reward } = npc
  return (
    <span className="np-record">
      <span>{won} {en ? `win${won === 1 ? '' : 's'}` : `vitória${won === 1 ? '' : 's'}`}</span>
      <span>{lost} {en ? `loss${lost === 1 ? '' : 'es'}` : `derrota${lost === 1 ? '' : 's'}`}</span>
      {at && <span>{en ? 'At' : 'Em'} ({at.x}, {at.y})</span>}
      {reward && <span>{rewardText(reward, en)}</span>}
    </span>
  )
}

function Explorers({ en, slots, npcs }: { en: boolean; slots: PartySlot[]; npcs: PartyNpc[] }) {
  const log = usePartyStore(s => s.fightLog)
  const [all, setAll] = useState(false)
  const out = slots.flatMap(slot => {
    const npc = slot.mode === 'explore' && npcs.find(n => n.id === slot.memberId)
    return npc ? [{ slot, npc }] : []
  })
  return <>
    {out.length > 0 && <section>
      <h3>{en ? 'Exploring' : 'Em exploração'}</h3>
      {out.map(({ slot, npc }) => (
        <div key={slot.id} className="np-line" style={slotStyle(slot.id)}><i aria-hidden="true" /><div><b>{fullName(npc, en)}</b><Record npc={npc} en={en} /></div></div>
      ))}
    </section>}
    <section>
      <h3>{en ? 'Explorer battles' : 'Lutas dos exploradores'} <small>{log.length}/40</small></h3>
      {!log.length && <p>{en ? 'Explorer battles will appear here after your victories.' : 'As lutas dos exploradores aparecem aqui depois das suas vitórias.'}</p>}
      <ol>
        {(all ? log : log.slice(0, RECENT)).map(entry => (
          <li key={entry.id} className="np-line" style={slotStyle(entry.slotId)}><i aria-hidden="true" />
            <div>
              <b>{en ? entry.npcNameEn : accent(entry.npcName)} {entry.won ? (en ? 'defeated' : 'venceu') : en ? 'lost to' : 'perdeu para'}{' '}
                {en ? entry.enemyNameEn : entry.enemyName} {levelText(entry.enemyLevel, en)}</b>
              <span>{new Date(entry.createdAt).toLocaleTimeString(en ? 'en' : 'pt-BR', { hour: '2-digit', minute: '2-digit' })}, {en ? 'at' : 'em'} ({entry.x}, {entry.y})
                {entry.won && `. ${wonText(entry.xp, entry.gold, en)}${entry.itemFound ? (en ? ' and an item' : ' e um item') : ''}`}</span>
            </div>
          </li>
        ))}
      </ol>
      {log.length > RECENT && <button type="button" className="ng-button" onClick={() => setAll(!all)}>
        {all ? (en ? 'Show less' : 'Mostrar menos') : en ? `Show all ${log.length}` : `Ver as ${log.length}`}
      </button>}
    </section>
  </>
}

function Profile({ npc, slots, heroLevel, en, close }: {
  npc: PartyNpc; slots: PartySlot[]; heroLevel: number; en: boolean; close(): void
}) {
  const attributes = npcEffectiveAttributes(heroLevel, npc)
  const index = slots.findIndex(slot => slot.memberId === npc.id)
  const back = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    back.current?.focus({ preventScroll: true })
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') close() }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  return <>
    <header>
      <h2>{fullName(npc, en).split(' ')[0]}</h2>
      <button type="button" className="ng-button" ref={back} onClick={close}>{en ? 'Back' : 'Voltar'}</button>
    </header>
    <div className="np-who">
      <Person npc={npc} />
      <div>
        <b>{fullName(npc, en)}</b>
        <p>{accent(npcRaceLabel(npc.race, en))}, {className(npc, en).toLowerCase()}, {en ? 'level' : 'nível'} {npcLevel(heroLevel, npc)}</p>
        <p>{index < 0 ? (en ? 'In the reserve' : 'Na reserva')
          : `${en ? 'Slot' : 'Vaga'} ${index + 1}, ${slots[index].mode === 'follow' ? (en ? 'follows you' : 'segue você') : en ? 'explores' : 'explora'}`}</p>
      </div>
    </div>
    <section>
      <h3>{en ? 'Attributes' : 'Atributos'}</h3>
      <dl>{ATTRIBUTE_KEYS.map(key => <div key={key}><dt>{attributeName(key, en)}</dt><dd>{Math.round(attributes[key])}</dd></div>)}</dl>
      <p className="np-soft">{en ? 'Followers add 5% of each attribute to yours.' : 'Quem segue você soma 5% de cada atributo aos seus.'}</p>
    </section>
    <section>
      <h3>{en ? 'Spells' : 'Magias'}</h3>
      {!npc.spellIds.length && <p>{en ? 'None.' : 'Nenhuma.'}</p>}
      {npc.spellIds.map((id, i) => {
        const spell = getSpellById(id)
        if (!spell) return <p key={i}>{en ? 'Unknown spell' : 'Magia desconhecida'}</p>
        return <div key={i} className="np-row np-spell"><SpellGlyph spell={spell} />
          <div><b>{spell.name}</b><small>{[spell.word1Id, spell.word2Id].map(word => wordMeaning(word, en)).join(en ? ' and ' : ' e ')}</small></div></div>
      })}
    </section>
    <section><h3>{en ? 'Exploration' : 'Exploração'}</h3><Record npc={npc} en={en} /></section>
  </>
}
