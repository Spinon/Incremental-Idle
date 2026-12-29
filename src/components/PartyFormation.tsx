import { useCallback, useState } from 'react'
import { createPortal } from 'react-dom'
import { Compass, ContactRound, Footprints, GripVertical, Undo2, UserPlus, Users, X } from 'lucide-react'
import { npcClassLabel, npcLevel } from '../formulas/npcs'
import { usePartyAttributeBonus } from '../lib/partyBonuses'
import { partySlotColor } from '../lib/partySlots'
import { ATTRIBUTE_KEYS } from '../modules/hero/attributes'
import { followerBonus } from '../modules/hero/stats'
import { canAssign, type Formation } from '../modules/party/roster'
import { usePartyStore } from '../store/partyStore'
import type { Attributes } from '../types/hero'
import type { PartyNpc, PartySlot } from '../types/party'
import PartyNpcSprite from './icons/party/PartyNpcSprite'
import { usePartyDrag } from './usePartyDrag'
import './PartyFormation.css'

interface Props {
  isEn: boolean
  heroLevel: number
  labels: Record<keyof Attributes, string>
  openProfile: (id: string) => void
}

type Choice = { member: string; vacancy?: never } | { vacancy: string; member?: never }
type History = { current: PartySlot[]; previous: Formation[] }

function Portrait({ npc }: { npc: PartyNpc }) {
  return (
    <span data-grab="" aria-hidden className="party-face-art">
      <PartyNpcSprite seed={npc.id} accent={npc.color} size={52} />
    </span>
  )
}

export default function PartyFormation({ isEn, heroLevel, labels, openProfile }: Props) {
  const slots = usePartyStore(s => s.slots)
  const knownNpcs = usePartyStore(s => s.knownNpcs)
  const bonus = usePartyAttributeBonus(heroLevel)
  const [choice, setChoice] = useState<Choice | null>(null)
  const [history, setHistory] = useState<History>()
  const [message, setMessage] = useState('')
  const previous = history?.current === slots ? history.previous : []
  const reserve = knownNpcs.filter(n => !slots.some(slot => slot.memberId === n.id))
  const member = (id?: string | null) => knownNpcs.find(n => n.id === id)
  const name = (npc: PartyNpc) => isEn ? npc.nameEn : npc.name
  const level = (npc: PartyNpc) => (isEn ? 'Lv. ' : 'Nv. ') + npcLevel(heroLevel, npc)
  const slotName = (id: string) => (isEn ? 'Slot ' : 'Vaga ') + (slots.findIndex(slot => slot.id === id) + 1)
  const amount = (key: keyof Attributes, value: number) =>
    (value > 0 ? '+' : '') + Number(value.toFixed(2)).toLocaleString(isEn ? 'en' : 'pt-BR') + ' ' + labels[key]
  const selected = member(choice?.member)
  const invalid = isEn ? 'Incompatible slot' : 'Vaga incompatível'
  const cancel = useCallback(() => {
    setChoice(null)
    setMessage(isEn ? 'Selection cancelled' : 'Seleção cancelada')
  }, [isEn])
  const { root, ghost, bind } = usePartyDrag(!!choice, id => setChoice({ member: id }), assign, cancel)
  const over = slots.find(s => s.id === ghost?.slot)
  const dragged = member(ghost?.id)

  function change(action: () => void, description: string) {
    action()
    const current = usePartyStore.getState().slots
    setChoice(null)
    if (current === slots) {
      setMessage(invalid)
      return
    }
    const snapshot = slots.map(({ id, memberId, mode }) => ({ id, memberId, mode }))
    setHistory({ current, previous: [...previous.slice(-19), snapshot] })
    setMessage(description)
  }

  function undo() {
    if (!previous.length) return
    usePartyStore.getState().undoFormation(previous[previous.length - 1])
    const current = usePartyStore.getState().slots
    setChoice(null)
    if (current === slots) {
      setMessage(isEn ? 'Cannot undo right now' : 'Não é possível desfazer agora')
      return
    }
    setHistory({ current, previous: previous.slice(0, -1) })
    setMessage(isEn ? 'Change undone' : 'Alteração desfeita')
  }

  function focusSlot(slot: PartySlot) {
    root.current?.querySelectorAll<HTMLButtonElement>('.party-face')[slots.indexOf(slot)]?.focus()
  }

  function revealReserve(button: HTMLElement) {
    // Native focus scrolling cannot see the sticky formation above a reserve row.
    const board = root.current?.querySelector('.party-board')
    const tab = root.current?.closest('.ii-tab-content')
    if (!board || !tab) return
    const face = board.getBoundingClientRect()
    const row = button.getBoundingClientRect()
    if (row.left >= face.right) return
    if (row.top < face.bottom) tab.scrollBy(0, row.top - face.bottom - 3)
    else if (row.bottom > tab.getBoundingClientRect().bottom) button.scrollIntoView({ block: 'end' })
  }

  function assign(id: string, target: string) {
    const npc = member(id)
    const slot = slots.find(s => s.id === target)
    if (!npc || !slot || slot.memberId === id) return cancel()
    const source = slots.find(s => s.memberId === id)
    const other = member(slot.memberId)
    const result = name(npc) + ' → ' + slotName(target) + (other
      ? ' · ' + name(other) + ' → ' + (source ? slotName(source.id) : isEn ? 'Reserve' : 'Reserva') : '')
    change(() => usePartyStore.getState().assignToSlot(target, id), result)
    focusSlot(slot)
  }

  function choose(slot: PartySlot) {
    if (selected) return assign(selected.id, slot.id)
    if (slot.memberId) return setChoice({ member: slot.memberId })
    if (choice?.vacancy === slot.id) return cancel()
    if (!reserve.length) {
      setMessage(isEn ? 'Reserve is empty' : 'Reserva vazia')
      return
    }
    setChoice({ vacancy: slot.id })
    const first = root.current?.querySelector<HTMLButtonElement>('.party-bench')
    first?.focus({ preventScroll: true })
    if (first) revealReserve(first)
  }

  function pick(npc: PartyNpc) {
    if (choice?.vacancy) return assign(npc.id, choice.vacancy)
    if (selected === npc) return cancel()
    setChoice({ member: npc.id })
  }

  function status() {
    if (choice?.vacancy) return slotName(choice.vacancy) + (isEn ? ' · Choose a recruit' : ' · Escolha quem entra')
    if (!selected) return message || (isEn ? 'No member selected' : 'Nenhum membro selecionado')
    if (!over) return name(selected) + (isEn ? ' · Choose a slot' : ' · Escolha uma vaga')
    const other = member(over.memberId)
    if (selected === other) return name(selected)
    if (!canAssign({ slots, knownNpcs }, over.id, selected.id)) return invalid
    if (!other) return name(selected) + ' → ' + slotName(over.id)
    return reserve.includes(selected)
      ? name(other) + (isEn ? ' goes to reserve' : ' vai para a reserva')
      : (isEn ? 'Swap with ' : 'Trocar com ') + name(other)
  }

  function profile(npc: PartyNpc) {
    const label = (isEn ? 'Profile: ' : 'Ficha: ') + name(npc)
    return (
      <button type="button" className="party-info" title={label} aria-label={label}
        onClick={() => { setChoice(null); setMessage(''); openProfile(npc.id) }}>
        <ContactRound aria-hidden size={17} />
      </button>
    )
  }

  const undoLabel = isEn ? 'Undo formation change' : 'Desfazer alteração na formação'
  const cancelLabel = isEn ? 'Cancel selection' : 'Cancelar seleção'
  const gains = ATTRIBUTE_KEYS.filter(key => bonus[key] !== 0)
  return (
    <div ref={root} className="party-editor">
      <header>
        <h2><Users aria-hidden size={21} />{isEn ? 'Party' : 'Grupo'}</h2>
        <div className="party-bonus">
          <strong>{isEn ? 'Followers' : 'Seguidores'}:</strong>
          {gains.length ? gains.map(key => <span key={key}>{amount(key, bonus[key])}</span>)
            : isEn ? 'No bonus' : 'Sem bônus'}
        </div>
        <button type="button" className="party-undo" disabled={!previous.length} title={undoLabel} aria-label={undoLabel} onClick={undo}>
          <Undo2 aria-hidden size={19} />
        </button>
      </header>
      <section className="party-board" aria-labelledby="party-formation-title">
        <h3 id="party-formation-title">{isEn ? 'Formation' : 'Formação'}
          <span className="journal-count">{slots.filter(s => s.memberId).length}/{slots.length}</span>
        </h3>
        <div className="party-slots">
          {slots.map((slot, i) => {
            const npc = member(slot.memberId)
            const label = slotName(slot.id)
            const remove = npc && (isEn ? 'Remove ' : 'Retirar ') + name(npc)
            const picked = !!(npc && selected === npc) || choice?.vacancy === slot.id
            return (
              <article key={slot.id} className="party-slot" aria-label={label} data-party-slot={slot.id}
                data-empty={!npc} data-picked={picked} data-over={over === slot}
                data-target={!!selected && canAssign({ slots, knownNpcs }, slot.id, selected.id)}
                style={{ borderTopColor: partySlotColor(slot.id) }}>
                <button type="button" className="party-face" aria-pressed={picked}
                  aria-label={label + ': ' + (npc ? name(npc) + ', ' + level(npc) : isEn ? 'Empty' : 'Vazia')}
                  {...bind(slot.memberId, () => choose(slot))}>
                  {npc ? <Portrait npc={npc} /> : <span className="party-vacant"><UserPlus aria-hidden size={26} /></span>}
                  <strong>{npc ? name(npc).split(' ')[0] : isEn ? 'Open slot' : 'Vaga livre'}</strong>
                  <small>{npc ? level(npc) : isEn ? 'Choose' : 'Escolher'}</small>
                </button>
                <span className="party-number" aria-hidden>0{i + 1}</span>
                {npc && profile(npc)}
                {npc && <button type="button" className="party-remove" title={remove} aria-label={remove}
                  onClick={() => {
                    change(() => usePartyStore.getState().removeFromSlot(slot.id), name(npc) + (isEn ? ' → Reserve' : ' → Reserva'))
                    focusSlot(slot)
                  }}><X aria-hidden size={17} /></button>}
                <div className="party-modes" role="group" aria-label={label}>
                  {(['follow', 'explore'] as const).map(mode => {
                    const modeName = mode === 'follow' ? (isEn ? 'Follow' : 'Seguir') : (isEn ? 'Explore' : 'Explorar')
                    const Icon = mode === 'follow' ? Footprints : Compass
                    return (
                      <button type="button" key={mode} aria-pressed={slot.mode === mode} title={modeName}
                        aria-label={modeName + ', ' + label} onClick={() => {
                          if (slot.mode !== mode) change(() => usePartyStore.getState().setSlotMode(slot.id, mode), label + ' · ' + modeName)
                          else if (choice) cancel()
                        }}>
                        <Icon aria-hidden size={17} /><span>{modeName}</span>
                      </button>
                    )
                  })}
                </div>
              </article>
            )
          })}
        </div>
        <div className="party-status">
          <output aria-live="polite">{status()}</output>
          {choice && <button type="button" aria-label={cancelLabel} title={cancelLabel} onClick={cancel}><X aria-hidden size={16} /></button>}
        </div>
      </section>
      <section className="party-reserve" aria-labelledby="party-reserve-title">
        <h3 id="party-reserve-title">{isEn ? 'Reserve' : 'Reserva'}<span className="journal-count">{reserve.length}</span></h3>
        {!reserve.length && <p>{isEn ? 'No members in reserve' : 'Nenhum membro na reserva'}</p>}
        <div className="party-roster" onFocus={event => {
          if (event.target.matches(':focus-visible')) revealReserve(event.target)
        }}>
          {reserve.map(npc => {
            const gain = followerBonus(heroLevel, [{ id: 'preview', mode: 'follow', memberId: npc.id }], [npc])
            const best = ATTRIBUTE_KEYS.reduce((a, b) => gain[b] > gain[a] ? b : a)
            return (
              <div key={npc.id} className="party-card" data-picked={selected === npc}>
                <button className="party-bench" type="button" aria-pressed={selected === npc} {...bind(npc.id, () => pick(npc))}>
                  <Portrait npc={npc} />
                  <span>
                    <strong>{name(npc)}</strong>
                    <small>{npcClassLabel(npc.class, isEn)} · {level(npc)}</small>
                    <small className="party-win">{amount(best, gain[best])}{isEn ? ' when following' : ' ao seguir'}</small>
                  </span>
                  <span data-grab=""><GripVertical aria-hidden size={18} /></span>
                </button>
                {profile(npc)}
              </div>
            )
          })}
        </div>
      </section>
      {ghost && dragged && createPortal(
        <div className="party-ghost" style={{ left: ghost.x, top: ghost.y }}><Portrait npc={dragged} /></div>,
        document.body,
      )}
    </div>
  )
}
