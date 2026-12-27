import { useEffect, useRef, useState } from 'react'
import { useHeroStore } from '../store/heroStore'
import { usePartyStore } from '../store/partyStore'
import { useSettingsStore } from '../store/settingsStore'
import { npcClassLabel, npcEffectiveAttributes, npcLevel, npcRaceLabel } from '../formulas/npcs'
import { getSpellById } from '../store/spellStore'
import { wordMeaning } from '../data/words'
import { ATTRIBUTE_KEYS } from '../modules/hero/attributes'
import { partySlotColor } from '../lib/partySlots'
import {
  Check, Compass, MapPin, PawPrint, Swords, UserPlus, UsersRound, X,
} from 'lucide-react'
import './PartyQuestPanels.css'
import PartyFormation from './PartyFormation'
import PartyNpcSprite from './icons/party/PartyNpcSprite'
import type { PartyNpc } from '../types/party'

const ATTR_LABEL_PT = { forca: 'FOR', vitalidade: 'VIT', agilidade: 'AGI', destreza: 'DES', inteligencia: 'INT', sabedoria: 'SAB', carisma: 'CAR' }
const ATTR_LABEL_EN = { forca: 'STR', vitalidade: 'VIT', agilidade: 'AGI', destreza: 'DEX', inteligencia: 'INT', sabedoria: 'WIS', carisma: 'CHA' }

function spellLabel(id: string, isEn: boolean) {
  const spell = getSpellById(id)
  if (!spell) return isEn ? 'Unknown spell' : 'Magia desconhecida'
  const words = [spell.word1Id, spell.word2Id].map(key => wordMeaning(key, isEn))
  return words.every(Boolean) ? spell.name + ' (' + words.join(' + ') + ')' : spell.name
}

function NpcPortrait({ npc, compact = false, color, isEn }: {
  npc: PartyNpc; compact?: boolean; color?: string; isEn: boolean
}) {
  return (
    <span aria-hidden className="party-portrait">
      <PartyNpcSprite
        seed={npc.id}
        accent={color ?? npc.color}
        size={compact ? 34 : 44}
        title={isEn ? npc.nameEn : npc.name}
      />
    </span>
  )
}

function NpcSummary({ npc, isEn }: { npc: PartyNpc; isEn: boolean }) {
  return (
    <>
      <NpcPortrait npc={npc} compact isEn={isEn} />
      <span>
        <strong>{isEn ? npc.nameEn : npc.name}</strong>
        <span>{npcRaceLabel(npc.race, isEn)} · {npcClassLabel(npc.class, isEn)}</span>
      </span>
    </>
  )
}

function formatLogTime(createdAt: number) {
  return new Date(createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function Profile({ npc, heroLevel, isEn, close }: {
  npc: PartyNpc; heroLevel: number; isEn: boolean; close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  const attrs = npcEffectiveAttributes(heroLevel, npc)
  const label = isEn ? 'Close profile' : 'Fechar ficha'
  return (
    <dialog ref={dialog} className="party-profile" aria-labelledby="party-profile-name" onClose={close}
      onClick={e => { if (e.target === e.currentTarget) dialog.current?.close() }}>
      <div>
        <div className="party-row">
          <NpcPortrait npc={npc} isEn={isEn} />
          <div>
            <h4 id="party-profile-name">{isEn ? npc.nameEn : npc.name}</h4>
            <p>{npcRaceLabel(npc.race, isEn)} · {npcClassLabel(npc.class, isEn)} · {isEn ? 'Lv.' : 'Nv.'} {npcLevel(heroLevel, npc)}</p>
          </div>
          <button type="button" title={label} aria-label={label} onClick={() => dialog.current?.close()}><X aria-hidden size={18} /></button>
        </div>
        <dl>
          {ATTRIBUTE_KEYS.map(key => (
            <div key={key}>
              <dt>{(isEn ? ATTR_LABEL_EN : ATTR_LABEL_PT)[key]}</dt>
              <dd>{Math.round(attrs[key])}</dd>
            </div>
          ))}
        </dl>
        <strong>{isEn ? 'Spells' : 'Magias'}</strong>
        {npc.spellIds.length ? npc.spellIds.map((id, i) => <p key={i}>{spellLabel(id, isEn)}</p>) : <p>{isEn ? 'None' : 'Nenhuma'}</p>}
        <Results npc={npc} isEn={isEn} />
      </div>
    </dialog>
  )
}

function Results({ npc, isEn }: { npc: PartyNpc; isEn: boolean }) {
  const reward = npc.lastRewardText
  return (
    <div className="party-results">
      {npc.explorerPos && (
        <span title={isEn ? 'Current map position' : 'Posição atual no mapa'}>
          <MapPin role="img" aria-label={isEn ? 'Position' : 'Posição'} size={14} />
          {npc.explorerPos.x},{npc.explorerPos.y}
        </span>
      )}
      <span className="party-win" title={isEn ? 'Wins' : 'Vitórias'}>
        <Check role="img" aria-label={isEn ? 'Wins' : 'Vitórias'} size={15} />{npc.explorerWins}
      </span>
      <span className="party-loss" title={isEn ? 'Losses' : 'Derrotas'}>
        <X role="img" aria-label={isEn ? 'Losses' : 'Derrotas'} size={15} />{npc.explorerLosses}
      </span>
      {reward && <span>{isEn && reward === 'patrulhando' ? 'Patrolling' : isEn && reward === 'recuperando' ? 'Recovering' : reward}</span>}
    </div>
  )
}

export default function PartyPanel() {
  const lang = useSettingsStore(s => s.lang)
  const isEn = lang === 'en'
  const heroLevel = useHeroStore(s => s.level)
  const knownNpcs = usePartyStore(s => s.knownNpcs)
  const slots = usePartyStore(s => s.slots)
  const fightLog = usePartyStore(s => s.fightLog)
  const recruitOffers = usePartyStore(s => s.recruitOffers)
  const acceptRecruit = usePartyStore(s => s.acceptRecruit)
  const dismissRecruit = usePartyStore(s => s.dismissRecruit)
  const [profileId, setProfileId] = useState<string | null>(null)
  const profile = knownNpcs.find(npc => npc.id === profileId)
  const explorers = slots.flatMap(slot => {
    const npc = knownNpcs.find(n => n.id === slot.memberId)
    return npc && slot.mode === 'explore' ? [{ slot, npc }] : []
  })

  return (
    <div className="ii-journal ii-party">
      <PartyFormation isEn={isEn} heroLevel={heroLevel} labels={isEn ? ATTR_LABEL_EN : ATTR_LABEL_PT} openProfile={setProfileId} />
      {profile && <Profile npc={profile} heroLevel={heroLevel} isEn={isEn} close={() => setProfileId(null)} />}
      {recruitOffers.length > 0 && (
        <section>
          <h3>
            <UserPlus aria-hidden size={18} />{isEn ? 'Rescued NPCs' : 'NPCs resgatados'}
            <span className="journal-count">{recruitOffers.length}</span>
          </h3>
          <div className="party-offers">
            {recruitOffers.map(({ npc }) => (
              <div key={npc.id} className="party-offer">
                <div className="party-row"><NpcSummary npc={npc} isEn={isEn} /></div>
                <div className="party-actions">
                  <button type="button" className="party-action" onClick={() => acceptRecruit(npc.id)}>
                    <Check aria-hidden size={16} />{isEn ? 'Invite' : 'Chamar'}
                  </button>
                  <button type="button" onClick={() => dismissRecruit(npc.id)}>
                    <X aria-hidden size={16} />{isEn ? 'Skip' : 'Recusar'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {explorers.length > 0 && (
        <section>
          <h3><Compass aria-hidden size={18} />{isEn ? 'Exploration' : 'Exploração'}</h3>
          {explorers.map(({ slot, npc }) => (
            <div className="party-row" key={slot.id}>
              <span className="party-dot" style={{ backgroundColor: partySlotColor(slot.id) }} />
              <strong>{isEn ? npc.nameEn : npc.name}</strong>
              <Results npc={npc} isEn={isEn} />
            </div>
          ))}
        </section>
      )}

      <section>
        <h3>
          <Swords aria-hidden size={18} />{isEn ? 'Explorer fight log' : 'Log de lutas dos exploradores'}
          <span className="journal-count">{fightLog.length}/40</span>
        </h3>
        {fightLog.length === 0 ? (
          <p>{isEn ? 'Explorer fights will appear here after player victories.' : 'As lutas dos exploradores aparecem aqui depois das suas vitórias.'}</p>
        ) : (
          <ol className="party-log">
            {fightLog.map(entry => (
              <li key={entry.id}>
                <span className="party-dot" style={{ backgroundColor: partySlotColor(entry.slotId) }} />
                <div>
                  <strong>
                    {isEn ? entry.npcNameEn : entry.npcName}{' '}
                    <span className={entry.won ? 'party-win' : 'party-loss'}>
                      {entry.won ? (isEn ? 'defeated' : 'venceu') : (isEn ? 'lost to' : 'perdeu para')}
                    </span>{' '}
                    {isEn ? entry.enemyNameEn : entry.enemyName} {isEn ? 'Lv.' : 'Nv.'} {entry.enemyLevel}
                  </strong>
                  <p>
                    {formatLogTime(entry.createdAt)} · {entry.x},{entry.y}
                    {entry.won && ` · +${entry.xp} XP / +${entry.gold}g${entry.itemFound ? ' / item' : ''}`}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <aside>
        <div>
          <h3><PawPrint aria-hidden size={18} />Pets <span className="journal-count">{isEn ? 'Soon' : 'Em breve'}</span></h3>
          <p>{isEn
            ? 'Pets will use the same party slots and have their own progression. They can follow you or gather resources for you.'
            : 'Pets vão ocupar os mesmos slots do grupo e ter progressão própria. Poderão seguir você ou coletar recursos.'}</p>
        </div>
        <div>
          <h3><UsersRound aria-hidden size={18} />{isEn ? 'Friends' : 'Amigos'}</h3>
          <p>{isEn
            ? 'Friends will use these same party slots when Friend Codes become available.'
            : 'Amigos poderão ocupar os mesmos slots do grupo quando o código de amigo estiver disponível.'}</p>
          <input disabled aria-label={isEn ? 'Friend Code' : 'Código de amigo'} placeholder={isEn ? 'Friend Code' : 'Código de amigo'} />
        </div>
      </aside>
    </div>
  )
}
