// One synthetic run per worker. Keep the original offline handler and store actions.
import '../src/lib/session.worker.ts'
import { createSession, ensureCurrentTileEncounter } from '../src/lib/session.ts'
import { loadSession } from '../src/lib/sessionSnapshot.ts'
import { getHeroDerived } from '../src/lib/heroDerived.ts'
import { resolveHero, followerBonus } from '../src/modules/hero/stats.ts'
import { generateConsumable, generateItem } from '../src/formulas/items.ts'
import { generateNpc } from '../src/formulas/npcs.ts'
import { STARTER_NPCS } from '../src/modules/party/roster.ts'
import { useHeroStore } from '../src/store/heroStore.ts'
import { useSpellStore } from '../src/store/spellStore.ts'
import { useMapStore } from '../src/store/mapStore.ts'
import { usePartyStore } from '../src/store/partyStore.ts'
import { useInventoryStore } from '../src/store/inventoryStore.ts'
import { useBattleStore } from '../src/store/battleStore.ts'
import { resumeProgress, saveCursor } from '../src/modules/progression/simulation.ts'

const offlineHandler = self.onmessage

function stackBonuses({ hero, party, inventory, spells }, profile) {
  const { level } = hero
  const charisma = Math.floor(level / 4)
  hero.attributes.forca -= charisma
  hero.attributes.carisma += charisma
  party.knownNpcs = STARTER_NPCS.map(id => generateNpc(id, level, undefined, undefined, 1))
  party.slots.forEach((slot, i) => Object.assign(slot, { memberId: STARTER_NPCS[i], mode: 'follow' }))
  const extreme = profile === 'extreme'
  for (const id of extreme ? ['acc1', 'acc2', 'acc3'] : ['acc1']) {
    // Accessory, rarity, then keep gold/XP/drop at the head of the stat pool.
    const rolls = [0.99, extreme ? 0.08 : 0.25]
    const item = generateItem(level, false, () => rolls.shift() ?? 0.99, id)
    if (!item.stats.xpBonus || item.rarity !== (extreme ? 'epic' : 'rare')) throw Error('Unexpected accessory')
    inventory.equipment[id] = item
  }
  spells.earnedWordIds = ['caelum', 'pluvia', 'eternum', 'lux']
  spells.craftedSpellIds = ['caelum_pluvia', 'eternum_lux']
  spells.craftedSpellIds.forEach((id, i) => {
    spells.spellSlots[i] = id
    spells.autoSlots[i].enabled = true
  })
  const seed = spells.progression.seed
  spells.progression = saveCursor(resumeProgress(hero, { ...spells, progression: null }, () => seed).checkpoint, seed)
  const rolls = [0.08, 0.55, 0.99]
  const tonic = generateConsumable(level, () => rolls.shift(), 'tonic-xp')
  if (tonic.stat !== 'xpBonus' || tonic.rarity !== 'epic') throw Error('Unexpected tonic')
  inventory.consumables.push({ ...tonic, qty: inventory.quickslots.length })
  inventory.quickslots[0] = tonic.id
  inventory.consumableAutoSlots[0].enabled = true
}

self.onmessage = event => {
  try {
    const { session, totalMs, study } = event.data
    const { profile, prestige, offline, costs } = study
    if (profile !== 'base') stackBonuses(session, profile)
    session.hero.xpToNext = costs[session.hero.level]
    let credited = 0
    let raw = 0
    let bothSpells = 0
    let tonicGrants = 0
    const { level: start, attributes } = session.hero
    const { slots, knownNpcs } = session.party
    const startingBonus = resolveHero({ ...session.inventory, level: start, attributes,
      party: followerBonus(start, slots, knownNpcs), activeBuffs: [] }).derived.xpBonus
    const tonicBonus = session.inventory.consumables[0]?.magnitude
    let battles = 0
    let firstLevelMs = null
    let peak = 0
    let deaths = 0
    useMapStore.subscribe((state, prev) => {
      if (state.scene === 'home' && prev.scene !== 'home') deaths++
    })
    // Price only the next level. A single grant must never cross multiple levels.
    const { gainXp } = useHeroStore.getState()
    useHeroStore.setState({
      gainXp(amount, bonus = getHeroDerived().xpBonus) {
        const before = useHeroStore.getState().level
        raw += amount
        // The reward uses the start-of-tick multiplier, not the buffs left after settlement.
        if (before === session.hero.level) {
          // This study farms ordinary floor-one monsters at levels 60+. The
          // quarter rate applies after buffs. Undo it only for identifying buffs.
          const extra = bonus / 0.25 - startingBonus
          const withTonic = [0, 0.35, 0.5, 0.85].some(value => Math.abs(extra - value - tonicBonus) < 1e-6)
          if (withTonic) tonicGrants++
          if (Math.abs(extra - (withTonic ? tonicBonus : 0) - 0.85) < 1e-6) bothSpells++
        }
        peak = Math.max(peak, bonus)
        const actual = gainXp(amount, bonus * prestige)
        credited += actual
        const after = useHeroStore.getState().level
        if (after !== before) {
          if (after !== before + 1 || !costs[after]) throw Error('XP study outside pricing range')
          firstLevelMs ??= useSpellStore.getState().progression.nowMs
          useHeroStore.setState({ xpToNext: costs[after] })
        }
        return actual
      },
    })
    if (offline) {
      offlineHandler(event)
    } else {
      loadSession(session)
      usePartyStore.getState().ensureStarterNpcs(session.hero.level)
      ensureCurrentTileEncounter()
      const sim = createSession(false)
      for (let elapsed = 0; elapsed < totalMs;) elapsed += sim.advance()
      battles = sim.counters().battles
    }
    const { level, xp, xpToNext } = useHeroStore.getState()
    const elapsed = useSpellStore.getState().progression.nowMs
    const tonics = useInventoryStore.getState().consumables.filter(c => c.id.startsWith('tonic-')).reduce((sum, c) => sum + (c.qty ?? 1), 0)
    const { combatRng, speed } = useBattleStore.getState()
    const { cooldowns, activeBuffs } = useSpellStore.getState()
    self.postMessage({ type: 'study', result: { level, xp, xpToNext, elapsed, raw, credited,
      firstLevelMs, startingBonus, peak, bothSpells, tonicGrants, deaths, tonics, battles,
      combatRng, speed, cooldowns, activeBuffs } })
  } catch (error) {
    self.postMessage({ type: 'error', message: error.stack })
  }
}
