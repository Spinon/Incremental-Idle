import { deliverGoods, describeGoods } from '../modules/loot/delivery'
import { create } from 'zustand'
import { persist, immer } from './sessionStore'
import type { Quest } from '../types/quest'
import { advanceQuests, type QuestEvent } from '../modules/party/quests'
import { DIFFICULTY_LABEL_PT, DIFFICULTY_LABEL_EN } from '../formulas/quests'
import { useHeroStore } from './heroStore'
import { useMapStore } from './mapStore'
import { useNotifStore } from './notifStore'
import { useSpellStore } from './spellStore'
import { useInventoryStore } from './inventoryStore'
import { SAVE_KEYS, SAVE_SCHEMA_VERSION, gameStorage, mergeSave, migrateSave } from './gamePersistence'
import { requestCriticalCloudSave } from '../lib/cloudAutosave'

interface QuestStore {
  quests: Quest[]

  addQuest(quest: Quest): void
  failAllQuests(): void
  completeQuest(id: string): void

  applyEvent(event: QuestEvent): string[]

  // Reset on new run
  clearAll(): void
}

export const useQuestStore = create<QuestStore>()(
  persist(
    immer((set, get) => ({
      quests: [],

      addQuest: (quest) => set((st) => {
        if (!st.quests.some(q => q.id === quest.id)) st.quests.push(quest)
      }),

      failAllQuests: () => set((st) => {
        for (const q of st.quests) {
          if (q.status === 'active') q.status = 'failed'
        }
      }),

      completeQuest: (id) => {
        const quest = get().quests.find(q => q.id === id)
        if (!quest || quest.status !== 'active') return
        set((st) => {
          const q = st.quests.find(q => q.id === id)
          if (q) q.status = 'completed'
        })
        useMapStore.getState().recordProgress('questsCompleted')
        const r = quest.rewards
        const xp = useHeroStore.getState().gainXp(r.xp)
        useHeroStore.getState().earnGold(r.gold)
        if (r.wordSand) useSpellStore.getState().addWordSand(r.wordSand)
        if (r.wordBits) useSpellStore.getState().grantWordBitCredits(r.wordBits)
        const receipt = deliverGoods(r, useInventoryStore.getState())
        requestCriticalCloudSave()

        const parts: string[] = [`+${xp} XP`, `+${r.gold} ⬡`]
        const partsEn: string[] = [`+${xp} XP`, `+${r.gold} ⬡`]
        if (r.wordSand) { parts.push(`+${r.wordSand} AP`); partsEn.push(`+${r.wordSand} WS`) }
        if (r.wordBits) { parts.push(`+${r.wordBits} Pedaço${r.wordBits > 1 ? 's' : ''} de Palavra`); partsEn.push(`+${r.wordBits} Word Bit${r.wordBits > 1 ? 's' : ''}`) }
        parts.push(...describeGoods(receipt, false))
        partsEn.push(...describeGoods(receipt, true))

        useNotifStore.getState().push({
          title:   `✅ Missão Concluída!`,
          titleEn: `✅ Quest Complete!`,
          body:    `${quest.title} — ${parts.join(' · ')}  (${DIFFICULTY_LABEL_PT[quest.difficulty]})`,
          bodyEn:  `${quest.titleEn} — ${partsEn.join(' · ')}  (${DIFFICULTY_LABEL_EN[quest.difficulty]})`,
          scrollTo: 'equips',
          actions: [],
        })
      },

      applyEvent: (event) => {
        if (!get().quests.some(q => q.status === 'active')) return []
        let completed: string[] = []
        set(st => { completed = advanceQuests(st.quests, event, useMapStore.getState().biome) })
        completed.forEach(id => get().completeQuest(id))
        return completed
      },

      clearAll: () => set((st) => {
        st.quests = []
      }),
    })),
    {
      name: SAVE_KEYS.quests,
      version: SAVE_SCHEMA_VERSION,
      migrate: migrateSave,
      merge: mergeSave,
      storage: gameStorage,
    }
  )
)
