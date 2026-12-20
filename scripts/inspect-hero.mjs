import { INITIAL_ATTRS, attributeRefundCost } from '../src/modules/hero/attributes.ts'
import { inspectLevel, staminaRate } from '../src/modules/hero/resources.ts'
import { resolveHero } from '../src/modules/hero/stats.ts'
import { getBaseSpeed, getMaxDeck } from '../src/formulas/derived.ts'
import { normalizeWeaponProgress } from '../src/formulas/weapons.ts'
import { getWordSandPerSecond } from '../src/modules/magic/words.ts'

const [level = 10, paid = 0] = process.argv.slice(2).map(Number)
if (process.argv.length > 4 || !Number.isSafeInteger(level) || level < 1 || !Number.isSafeInteger(paid) || paid < 0) {
  throw Error('Usage: node scripts/inspect-hero.mjs [level >= 1] [paid refunds >= 0]')
}
const { derived } = resolveHero({
  level, attributes: INITIAL_ATTRS, party: INITIAL_ATTRS, equipment: {},
  weaponProgress: normalizeWeaponProgress(), equippedWeapons: { mainHand: 'sword', offHand: 'shield' },
  activeBuffs: [],
})
const speed = getBaseSpeed(derived)
console.log({
  ...inspectLevel(level), paidRefunds: paid, nextGoldCost: attributeRefundCost(paid, level),
  build: 'Unallocated, starter weapons, no followers, equipment or buffs',
  hp: derived.maxHp, stamina: derived.maxStamina, mana: derived.maxMana,
  baseSpeed: speed, staminaPerSecond: staminaRate(speed, derived),
  manaPerSecond: derived.manaRegen * speed, wordSandPerSecond: getWordSandPerSecond(level, 0, 0),
  deck: getMaxDeck(derived.vision),
})
