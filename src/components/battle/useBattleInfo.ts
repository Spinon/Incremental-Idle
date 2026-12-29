import { useCallback, useEffect, useState } from 'react'
import { saveStorage } from '../../store/save'
import { useBattleStore } from '../../store/battleStore'
import { usePartyStore } from '../../store/partyStore'
import { MONSTER_MAP } from '../../data/monsters'
import { MONSTER_RARITY_LABEL, MONSTER_RARITY_LABEL_EN } from '../../formulas/monsters'
import type { BattleView } from '../../hooks/useBattleView'

const SEEN_DEATH_KEY = 'incremental_idle_seen_death_id'

export function battleNames(store: BattleView, isEn: boolean) {
  const currentEnemyTemplate = MONSTER_MAP.get(store.enemy.monsterType ?? '')
  const enemyDisplayName = isEn
    ? (store.enemy.monsterVariant === 'golden' ? (store.enemy.nameEn ?? store.enemy.name) : (currentEnemyTemplate?.nameEn ?? store.enemy.nameEn ?? store.enemy.name))
    : (store.enemy.monsterVariant === 'golden' ? (store.enemy.namePt ?? store.enemy.name) : (currentEnemyTemplate?.namePt ?? store.enemy.namePt ?? store.enemy.name))
  const enemyRarityLabel = store.enemy.rarity && store.enemy.rarity !== 'normal'
    ? (isEn ? MONSTER_RARITY_LABEL_EN[store.enemy.rarity] : MONSTER_RARITY_LABEL[store.enemy.rarity])
    : null
  const enemyModifierText = [
    enemyRarityLabel,
    store.enemy.monsterVariant === 'golden' ? (isEn ? 'Golden' : 'Dourado') : null,
    store.enemy.monsterVariant === 'predator' ? (isEn ? 'Predator' : 'Predador') : null,
    store.enemy.monsterVariant === 'boss' ? 'BOSS' : null,
    store.enemy.enraged ? (isEn ? 'Enraged' : 'Furioso') : null,
  ].filter(Boolean).join(' · ')
  const heroName = store.player.name === 'Hero' ? (isEn ? 'Adventurer' : 'Aventureiro') : store.player.name
  return { enemyDisplayName, enemyModifierText, heroName }
}

/** Death history and whether the latest one was already shown. */
export function useDeathLog(showDeathLog: boolean) {
  const deathHistory = useBattleStore(s => s.deathHistory)
  const [seenDeathId, setSeenDeathId] = useState(() => {
    if (typeof window === 'undefined') return ''
    return saveStorage.getItem(SEEN_DEATH_KEY) ?? ''
  })
  const latestDeathId = deathHistory[0]?.id ?? ''
  const hasUnseenDeath = latestDeathId !== '' && latestDeathId !== seenDeathId

  const markDeathsSeen = useCallback(() => {
    if (!latestDeathId) return
    setSeenDeathId(latestDeathId)
    saveStorage.setItem(SEEN_DEATH_KEY, latestDeathId)
  }, [latestDeathId])

  useEffect(() => {
    if (showDeathLog) markDeathsSeen()
  }, [showDeathLog, markDeathsSeen])
  return { deathHistory, hasUnseenDeath }
}

export function usePartyFollowers() {
  const partySlots = usePartyStore(s => s.slots)
  const knownPartyNpcs = usePartyStore(s => s.knownNpcs)
  return partySlots
    .filter(slot => slot.mode === 'follow' && slot.memberId)
    .flatMap(slot => {
      const npc = knownPartyNpcs.find(n => n.id === slot.memberId)
      return npc ? [{ npc, slotId: slot.id }] : []
    })
}
