import { create } from 'zustand'
import { persist, immer } from './sessionStore'
import { initialRandomState, resumeRandom } from '../core/simulation'
import { generateNpc } from '../formulas/npcs'
import { anchorExplorers, assignMember, changeMode, restoreFormation, restoreRoster, starterSlots, STARTER_NPCS, type Formation } from '../modules/party/roster'
import { simulateExplorer } from '../modules/party/exploration'
import { generateItem } from '../formulas/items'
import { getHeroDerived } from '../lib/heroDerived'
import { useHeroStore } from './heroStore'
import { useInventoryStore } from './inventoryStore'
import { regularXpBonus } from '../modules/world/tier'
import { encounterTiles } from '../modules/world/tileScaling'
import { useMapStore, gridKey } from './mapStore'
import { SAVE_KEYS, SAVE_SCHEMA_VERSION, gameStorage, mergeSave, migrateSave } from './gamePersistence'
import type { PartyFightLog, PartyMemberMode, PartyNpc, PartyRecruitOffer, PartySlot } from '../types/party'

interface PartyStore {
  partyRng: readonly number[]
  knownNpcs: PartyNpc[]
  slots: PartySlot[]
  fightLog: PartyFightLog[]
  recruitOffers: PartyRecruitOffer[]
  addKnownNpc(npc: PartyNpc): void
  addRecruitOffer(npc: PartyNpc): void
  acceptRecruit(npcId: string): void
  dismissRecruit(npcId: string): void
  assignToSlot(slotId: string, memberId: string | null): void
  setSlotMode(slotId: string, mode: PartyMemberMode): void
  removeFromSlot(slotId: string): void
  undoFormation(formation: Formation): void
  ensureStarterNpcs(playerLevel: number): void
  resetExplorerPositions(pos?: { x: number; y: number }): void
  getActiveFollowers(): PartyNpc[]
  simulateExplorersAfterPlayerVictory(): void
}

export const usePartyStore = create<PartyStore>()(
  persist(
    immer((set, get) => ({
      partyRng: initialRandomState(Math.floor(Math.random() * 0x100000000)),
      knownNpcs: [],
      slots: starterSlots(),
      fightLog: [],
      recruitOffers: [],

      addKnownNpc: (npc) => set((st) => {
        if (!st.knownNpcs.some(existing => existing.id === npc.id)) st.knownNpcs.push(npc)
      }),

      addRecruitOffer: (npc) => set((st) => {
        if (st.knownNpcs.some(existing => existing.id === npc.id)) return
        if (st.recruitOffers.some(offer => offer.npc.id === npc.id)) return
        st.recruitOffers.unshift({ npc, rescuedAt: Date.now() })
        st.recruitOffers = st.recruitOffers.slice(0, 8)
      }),

      acceptRecruit: (npcId) => set((st) => {
        const idx = st.recruitOffers.findIndex(offer => offer.npc.id === npcId)
        if (idx < 0) return
        const [offer] = st.recruitOffers.splice(idx, 1)
        if (!st.knownNpcs.some(existing => existing.id === offer.npc.id)) st.knownNpcs.push(offer.npc)
      }),

      dismissRecruit: (npcId) => set((st) => {
        st.recruitOffers = st.recruitOffers.filter(offer => offer.npc.id !== npcId)
      }),

      assignToSlot: (slotId, memberId) => set(st => {
        assignMember(st, slotId, memberId, useMapStore.getState().playerPos)
      }),

      setSlotMode: (slotId, mode) => set(st => {
        changeMode(st, slotId, mode, useMapStore.getState().playerPos)
      }),

      removeFromSlot: (slotId) => get().assignToSlot(slotId, null),

      undoFormation: formation => set(st => {
        const { grid, playerPos } = useMapStore.getState()
        restoreFormation(st, formation, grid, playerPos)
      }),

      ensureStarterNpcs: (playerLevel) => set((st) => {
        for (const id of STARTER_NPCS) {
          if (!st.knownNpcs.some(npc => npc.id === id)) st.knownNpcs.push(generateNpc(id, playerLevel))
        }
        const { grid, playerPos } = useMapStore.getState()
        restoreRoster(st, playerPos, p => {
          const tile = grid[gridKey(p.x, p.y)]
          return !!tile && tile.content.type !== 'dungeonObstacle'
        })
      }),

      resetExplorerPositions: (pos) => set(st => {
        anchorExplorers(st, pos ?? useMapStore.getState().playerPos)
      }),

      getActiveFollowers: () => {
        const state = get()
        return state.slots
          .filter(slot => slot.mode === 'follow' && slot.memberId)
          .map(slot => state.knownNpcs.find(npc => npc.id === slot.memberId!))
          .filter((npc): npc is PartyNpc => !!npc)
      },

      simulateExplorersAfterPlayerVictory: () => {
        const map = useMapStore.getState()
        const { knownNpcs, slots, partyRng } = get()
        if (map.scene !== 'map' || !slots.some(slot => slot.mode === 'explore' && slot.memberId)) return

        const hero = useHeroStore.getState()
        const context = { grid: map.grid, playerPos: map.playerPos, tilesPlaced: encounterTiles(map), heroLevel: hero.level }
        const rng = resumeRandom(partyRng)
        // Resolve the entire group at the same hero level before crediting any XP.
        const outcomes = knownNpcs.flatMap(npc => {
          const slot = slots.find(s => s.memberId === npc.id && s.mode === 'explore')
          if (!slot) return []
          const { position, fight } = simulateExplorer(npc, context, rng.random)
          const id = `party-log-${npc.id}-${rng.snapshot().join('_')}`
          return [{ npc, slot, position, fight, id }]
        })
        const logs: PartyFightLog[] = []
        const xpBonus = outcomes.some(o => o.fight?.won)
          ? regularXpBonus(map.biome, hero.level, getHeroDerived().xpBonus) : 0
        const inventory = useInventoryStore.getState()
        for (const { npc, slot, position, fight, id } of outcomes) {
          if (!fight) continue
          const { won, enemyName, enemyNameEn, enemyLevel, gold, itemLevel } = fight
          map.recordProgress(won ? 'explorerVictories' : 'explorerDefeats')
          let xp = 0
          let itemFound = false
          if (won) {
            xp = hero.gainXp(fight.xp, xpBonus)
            hero.earnGold(gold)
            inventory.grantWeaponXp(fight.weaponXp)
            if (itemLevel !== null) itemFound = inventory.addItem(generateItem(itemLevel, false, rng.random, 'item_' + id))
          }
          logs.unshift({
            id, createdAt: Date.now(), npcId: npc.id, npcName: npc.name, npcNameEn: npc.nameEn,
            slotId: slot.id, won, enemyName, enemyNameEn, enemyLevel, ...position, xp, gold, itemFound,
          })
        }
        set(st => {
          st.partyRng = [...rng.snapshot()]
          for (const { npc, position } of outcomes) {
            const member = st.knownNpcs.find(n => n.id === npc.id)!
            member.explorerPos = position
            const log = logs.find(entry => entry.npcId === npc.id)
            if (log?.won) member.explorerWins++
            else if (log) member.explorerLosses++
            member.lastRewardText = !log ? 'patrulhando' : log.won ? `+${log.xp} XP / +${log.gold}g` : 'recuperando'
          }
          if (logs.length) st.fightLog = [...logs, ...st.fightLog].slice(0, 40)
        })
      },
    })),
    {
      name: SAVE_KEYS.party,
      version: SAVE_SCHEMA_VERSION,
      storage: gameStorage,
      migrate: migrateSave,
      merge: mergeSave,
      partialize: (s) => ({
        partyRng: s.partyRng,
        knownNpcs: s.knownNpcs,
        slots: s.slots,
        fightLog: s.fightLog,
        recruitOffers: s.recruitOffers,
      }),
    },
  ),
)
