import { regularXpBonus } from '../modules/world/tier'
import { generateItem, getItemDisplayName } from '../formulas/items'
import { pickWeaponMaterialDrop } from '../formulas/weapons'
import { useBattleStore } from '../store/battleStore'
import { useHeroStore } from '../store/heroStore'
import { useInventoryStore } from '../store/inventoryStore'
import { useMapStore } from '../store/mapStore'
import { useNotifStore } from '../store/notifStore'
import { useQuestStore } from '../store/questStore'
import { useSpellStore } from '../store/spellStore'
import type { MonsterRarity } from '../types/monster'
import type { DerivedStats } from '../types/hero'
import type { SpecialVictoryScript } from '../types/map'

import { createMonsterXpGrant, rollArcaneReward, towerReward } from '../modules/loot/encounters'
import { usePartyStore } from '../store/partyStore'

const RARITY_LABEL_PT: Record<string, string> = {
  common: 'Comum', uncommon: 'Incomum', rare: 'Raro',
  epic: 'Epico', set: 'Conjunto', unique: 'Unico',
}
const RARITY_LABEL_EN: Record<string, string> = {
  common: 'Common', uncommon: 'Uncommon', rare: 'Rare',
  epic: 'Epic', set: 'Set', unique: 'Unique',
}

// One drop of each kind per victory. Use the pre-roll cursor, not wall time.
function rewardId(kind: 'item' | 'chest') {
  return kind + '_fight_' + useBattleStore.getState().combatRng.map(n => (n >>> 0).toString(36)).join('_')
}

type VictoryScriptHandler = (derived: DerivedStats, grantMonsterXp: ReturnType<typeof createMonsterXpGrant>) => boolean

const VICTORY_SCRIPT_HANDLERS: Record<SpecialVictoryScript, VictoryScriptHandler> = {
  redTowerDungeonSuccess: (derived, grantMonsterXp) => {
    const earnGold = useHeroStore.getState().earnGold
    const { enemy: defeatedEnemy, rollCombatRandom } = useBattleStore.getState()
    const level = Math.max(1, defeatedEnemy.level)
    const { gold, xp, wordSand, itemLevel } = towerReward(level, defeatedEnemy.maxHp, derived.goldMultiplier)
    const item = generateItem(itemLevel, false, rollCombatRandom, rewardId('item'))
    const material = pickWeaponMaterialDrop(level, rollCombatRandom)

    earnGold(gold)
    const actualXp = grantMonsterXp(xp, level)
    const itemReceived = useInventoryStore.getState().addItem(item)
    useInventoryStore.getState().addWeaponMaterial(material.tier, Math.max(1, material.count))
    useSpellStore.getState().addWordSand(wordSand)
    useMapStore.getState().completeRedTowerDungeon(true, {
      gold,
      xp: actualXp,
      wordSand,
      itemReceived,
      itemName: getItemDisplayName(item, false),
      itemNameEn: getItemDisplayName(item, true),
      itemRarity: item.rarity,
      materialTier: material.tier,
      materialCount: Math.max(1, material.count),
    })

    useNotifStore.getState().push({
      title: 'Boss derrotado!',
      titleEn: 'Boss defeated!',
      body: `+${gold} ouro, +${wordSand} AP, Aço de Forja T${material.tier}. ${itemReceived ? 'Equipamento recebido.' : 'Equipamento perdido: inventário cheio.'}`,
      bodyEn: `+${gold} gold, +${wordSand} WS, Forge Steel T${material.tier}. ${itemReceived ? 'Equipment received.' : 'Equipment lost: inventory full.'}`,
      rarity: item.rarity,
      scrollTo: 'equips',
      actions: [{ label: 'Ver Inventario', labelEn: 'View Inventory', kind: 'scroll', payload: 'equips' }],
    })
    return true
  },
}

/**
 * Everything the player earns when a battle ends in victory:
 * treasure-chest claim, quest kill hooks, tile/monster XP, weapon XP,
 * item drop and arcane word-resource rewards.
 */
export function grantVictoryRewards(derived: DerivedStats): boolean {
  const battle = useBattleStore.getState()
  if (battle.phase !== 'over' || battle.winner !== 'player' || battle.rewardsClaimed) return false
  // Mark before any reward, quest hook or notification can re-enter settlement.
  useBattleStore.setState({ rewardsClaimed: true, encounterReward: null })
  const defeatedEnemy = battle.enemy
  const { level, gainXp, earnGold } = useHeroStore.getState()
  const map = useMapStore.getState()
  const { x, y } = battle.encounterOrigin ?? map.playerPos
  // The Blue Tower uses a regular demon with a pending boss marker.
  const boss = defeatedEnemy.monsterVariant === 'boss' || defeatedEnemy.specialVictoryScript
    || map.blueTowerBossPending[x + ',' + y]
  const regular = regularXpBonus(map.biome, level, derived.xpBonus)
  const grantMonsterXp = createMonsterXpGrant(level, boss ? derived.xpBonus : regular, gainXp)
  map.recordProgress('victories')
  if (defeatedEnemy.monsterVariant === 'boss') map.recordProgress('bossesDefeated')
  const rescuedNpc = map.drainNpcRecruit()
  if (rescuedNpc) usePartyStore.getState().addRecruitOffer({
    ...rescuedNpc, discoveredAt: rescuedNpc.discoveredAt || Date.now(),
  })

  // v2 saves from before LOOT may already have drained the gold but not the XP.
  const legacy = map.drainLegacyEncounter()
  const gold = battle.encounterReward?.gold ?? legacy.gold
  if (gold > 0) earnGold(gold)

  const script = defeatedEnemy.specialVictoryScript
  if (script && VICTORY_SCRIPT_HANDLERS[script]?.(derived, grantMonsterXp)) return true

  if (defeatedEnemy.monsterVariant === 'golden') {
    map.claimTreasureAt(x, y, battle.rollCombatRandom, rewardId('chest'))
  }

  const doom = battle.enemyStatuses.some(s => s.type === 'doom')
  grantMonsterXp(Math.round(defeatedEnemy.maxHp * (doom ? 2 : 1)), defeatedEnemy.level)

  const tileXp = useMapStore.getState().drainXp()
  if (tileXp > 0) gainXp(tileXp, regular)

  const monsterRewards = battle.encounterReward ? [battle.encounterReward] : legacy.rewards
  for (const reward of monsterRewards) grantMonsterXp(reward.xp, reward.monsterLevel)

  // A quest level-up must not move this kill outside the XP eligibility window.
  const completed = useQuestStore.getState().applyEvent({
    type: 'kill', x, y, monsterType: defeatedEnemy.monsterType ?? '',
    bountyId: battle.activeEnemyQuestId, inDungeon: !!map.dungeonRun,
  })
  if (!map.dungeonRun && completed.length) map.releaseBounty(x, y, completed)

  useInventoryStore.getState().grantWeaponXp(
    Math.max(5, Math.round(defeatedEnemy.maxHp * 0.25 + defeatedEnemy.level * 8)),
  )

  if (battle.rollCombatRandom() < derived.dropChance) {
    const item = generateItem(Math.max(1, defeatedEnemy.level), false, battle.rollCombatRandom, rewardId('item'))
    const added = useInventoryStore.getState().addItem(item)

    if (added) {
      const isUpgrade = useInventoryStore.getState().isItemUpgrade(item)
      const rarityPt = RARITY_LABEL_PT[item.rarity] ?? item.rarity
      const rarityEn = RARITY_LABEL_EN[item.rarity] ?? item.rarity

      useNotifStore.getState().push({
        title: 'Item encontrado!',
        titleEn: 'Item found!',
        body: `${rarityPt} - ${getItemDisplayName(item, false)}${isUpgrade ? ' * Upgrade!' : ''}`,
        bodyEn: `${rarityEn} - ${getItemDisplayName(item, true)}${isUpgrade ? ' * Upgrade!' : ''}`,
        rarity: item.rarity,
        scrollTo: 'equips',
        actions: isUpgrade ? [
          { label: 'Equipar', labelEn: 'Equip', kind: 'equip', payload: item.id },
          { label: 'Ver Inventario', labelEn: 'View Inventory', kind: 'scroll', payload: 'equips' },
        ] : [
          { label: 'Ver Inventario', labelEn: 'View Inventory', kind: 'scroll', payload: 'equips' },
        ],
      })
    }
  }

  const monsterRarity = defeatedEnemy.rarity as MonsterRarity | undefined
  const arcane = rollArcaneReward(monsterRarity, defeatedEnemy.level, battle.rollCombatRandom)
  if (arcane) {
    const credits = arcane.kind === 'credits'
    if (credits) useSpellStore.getState().grantWordBitCredits(arcane.amount)
    else useSpellStore.getState().addWordSand(arcane.amount)
    useNotifStore.getState().push({
      title: credits ? 'Créditos de Pedaço de Palavra' : 'Areia de Palavra',
      titleEn: credits ? 'Word Bit credits' : 'Word Sand',
      body: `+${arcane.amount} ${credits ? 'PB' : 'AP'}`,
      bodyEn: `+${arcane.amount} ${credits ? 'WB' : 'WS'}`,
      rarity: monsterRarity === 'unique' || monsterRarity === 'epic' ? monsterRarity : 'rare',
      scrollTo: 'spells',
      actions: [{ label: 'Ver Grimório', labelEn: 'View Spellbook', kind: 'scroll', payload: 'spells' }],
    })
  }
  return true
}
