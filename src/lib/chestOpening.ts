import { initialRandomState, resumeRandom } from '../core/simulation'
import { NOVA } from './nova'
import { watchChest } from '../nova/lastChest'
import { useMapStore } from '../store/mapStore'
import { deliverGoods, describeGoods } from '../modules/loot/delivery'
import { chestOpenSeconds, rollChestLoot } from '../formulas/chests'
import { useHeroStore } from '../store/heroStore'
import { useInventoryStore } from '../store/inventoryStore'
import { useNotifStore } from '../store/notifStore'
import { useSpellStore } from '../store/spellStore'
import type { DerivedStats } from '../types/hero'

/**
 * Advances the currently opening chest and resolves its loot when done.
 *
 * Lives in the game loop — this used to run inside InventoryPanel's
 * useEffect, so chests only opened while the Equipment tab was mounted
 * (switching tabs froze the timer).
 */
export function tickChestOpening(deltaMs: number, derived: DerivedStats): void {
  const inv = useInventoryStore.getState()
  const chest = inv.openingChest
  if (!chest) return

  inv.advanceOpeningChest(deltaMs)

  const seconds = chestOpenSeconds(chest, derived.goldEfficiency, derived.dropChance)
  if (useInventoryStore.getState().chestProgressMs < seconds * 1000) return

  const seed = inv.chestRng ?? initialRandomState((useMapStore.getState().fogSeed ^ 0x7b20e964) >>> 0)
  const rng = resumeRandom(seed)
  const loot = rollChestLoot(chest, rng.random, 'chest_' + seed.join('_'))
  useInventoryStore.setState({ chestRng: rng.snapshot() })
  useInventoryStore.getState().clearOpenedChest()
  useMapStore.getState().recordProgress('chestsOpened')
  if (useInventoryStore.getState().autoOpenNextChest) {
    useInventoryStore.getState().startNextChest()
  }

  if (loot.gold > 0) useHeroStore.getState().earnGold(loot.gold)
  if (loot.wordSand > 0) useSpellStore.getState().addWordSand(loot.wordSand)
  const receipt = deliverGoods(loot, __UI_NOVA__ && NOVA ? watchChest(loot, inv) : inv)
  for (const material of loot.materials) useInventoryStore.getState().addWeaponMaterial(material.tier, material.count)

  const parts: string[] = []
  const partsEn: string[] = []
  if (loot.gold > 0) { parts.push(`⬡ ${loot.gold}`); partsEn.push(`⬡ ${loot.gold}`) }
  if (loot.wordSand > 0) { parts.push(`${loot.wordSand} AP`); partsEn.push(`${loot.wordSand} WS`) }
  parts.push(...describeGoods(receipt, false))
  partsEn.push(...describeGoods(receipt, true))
  if (loot.materials.length > 0) {
    const tiers = loot.materials.map(m => `⚒ T${m.tier}${m.count > 1 ? ` ×${m.count}` : ''}`).join(' ')
    parts.push(`Aço de Forja ${tiers}`)
    partsEn.push(`Forge Steel ${tiers}`)
  }

  useNotifStore.getState().push({
    title:    '🎁 Baú aberto!',
    titleEn:  '🎁 Chest opened!',
    body:     parts.join(' · '),
    bodyEn:   partsEn.join(' · '),
    rarity:   chest.rarity,
    scrollTo: 'inventory',
    actions:  [{ label: 'Ver Inventário', labelEn: 'View Inventory', kind: 'scroll', payload: 'inventory' }],
  })
}
