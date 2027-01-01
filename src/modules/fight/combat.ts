import type { MonsterRarity, MonsterTrait } from '../../types/monster.ts'
import type { SpecialVictoryScript } from '../../types/map.ts'
import type { ActiveStatus, ElementType } from '../../types/element.ts'
import type { WeaponCombatProfile, WeaponType } from '../../types/weapon.ts'
import { calcSpellDamage } from '../../formulas/spells.ts'
import { SPELL_ICONS, SPELL_MAP } from '../../data/spells.ts'
import { WEAPON_EFFECT_LABELS } from '../../formulas/weapons.ts'
import {
  STATUS_RULES, attackerMissChance, attackerCannotCrit, attackerAtkFromPrecision,
  defenderCannotDodge, damageTakenMult, damageReductionRemoval, attackSpeedMult,
  isTurnSkipper,
} from '../../formulas/statusEffects.ts'
import {
  elementalModifier,
  elementalPrismMultiplier,
  elementalPrismReaction,
  makeStatus,
  STATUS_ICONS,
  STATUS_LABEL_PT,
  STATUS_LABEL_EN,
} from '../../types/element.ts'

const BOSS_FIZZLE_CHANCE = 0.15

export type Speed = number
export type Phase = 'empty' | 'idle' | 'attacking' | 'over'
export type Side = 'player' | 'enemy'

export interface Unit {
  name: string
  namePt?: string
  nameEn?: string
  level: number
  hp: number
  maxHp: number
  atk: number
  def: number
  atkSpeed: number
  dodgeChance: number
  critChance: number
  critDamage: number
  accuracy: number
  damageReduction: number
  magicDamage: number            // powers the Fury elemental strike (monsters)
  fury: number                   // builds per hit dealt/taken; triggers strike at furyMax
  furyMax: number
  // Elemental properties
  element?:   ElementType        // physical attack element (monsters only)
  statusChance?: number          // probability to apply element status on hit
  weakTo:     ElementType[]      // takes 1.5× from these
  resIgnea:   number             // resistance 0–0.5
  resGlacial: number
  resSombria: number
  resVital:   number
  rarity?: MonsterRarity
  monsterType?: string
  trait?: MonsterTrait
  monsterVariant?: 'golden' | 'predator' | 'boss'
  bossSpellIds?: string[]
  bossSpellIndex?: number
  specialVictoryScript?: SpecialVictoryScript
  /** True for the first-encounter boss version of a monster tile
   *  (spawned at tile.level + random 1–5 above normal). */
  enraged: boolean
}

/** Display info for battle-log entries produced by consumables. */
export interface ConsumableLogLabel {
  name: string
  nameEn?: string
  icon: string
}

export interface SpellLogData {
  name: string
  nameEn?: string
  icon: string
  effectType: 'damage' | 'heal' | 'buff' | 'debuff' | 'utility' | 'fizzle'
  /** Damage dealt (damage spells) or HP restored (heal spells); 0 for buff/debuff/utility. */
  value: number
}

export interface LogEntry {
  attacker: string
  defender: string
  dmg: number
  /** true when the defender dodged the hit (dmg will be 0) */
  missed?: boolean
  /** true when this hit was a critical strike */
  isCrit?: boolean
  /** Present when this entry was produced by a spell cast, not a physical attack. */
  spell?: SpellLogData
  blocked?: boolean
  weaponEffect?: {
    type: WeaponType
    name: string
    nameEn: string
    icon: string
  }
}

export interface Fight {
  player: Unit
  enemy: Unit
  phase: Phase
  attacker: Side
  winner: Side | null
  log: LogEntry[]
  turn: number
  hitsLeft: number
  comboSize: number
  enemyStatuses: ActiveStatus[]
  heroStatuses: ActiveStatus[]
  enemyBleedPower: number
  heroShield: number
  hitLanded: boolean
}

export interface HitContext {
  weaponProfile: WeaponCombatProfile
  attackElement?: ElementType
  elementalForm?: ElementType
  random(): number
}

// ── Species traits ─────────────────────────────────────────────────────────
// None of them draws from the RNG: the same seed keeps the same hits.
//   venom      stings add up instead of keeping only the strongest poison
//   ambush     acts first and every hit of that opening turn is a critical
//   bandages   heals at the start of its early turns unless burning
//   scavenger  hits harder the more health the hero is missing
//   kindling   Fury fills twice as fast while the hero burns
export const VENOM_MAX_STINGS = 4
export const BANDAGE_HEAL = 0.04
export const BANDAGE_TURNS = 8
export const SCAVENGER_DAMAGE = 1.5

export function openingSide(enemy: Unit): Side {
  return enemy.trait === 'ambush' ? 'enemy' : 'player'
}

export function liveFight(st: Pick<Fight, 'phase' | 'winner' | 'player' | 'enemy'>) {
  return (st.phase === 'idle' || st.phase === 'attacking')
    && !st.winner && st.player.hp > 0 && st.enemy.hp > 0
}

export function canTargetSpell(st: Parameters<typeof liveFight>[0], effect: string) {
  return liveFight(st) || (st.phase === 'empty' && effect === 'utility')
}

/**
 * Armor-ratio damage formula — replaces hybrid linear+percent model.
 *
 * Armor-ratio k=20 (pure percentage, no absolute subtraction):
 *   damage = atk × 20 / (def + 20)
 *   DEF  0 → 100 %    DEF 10 → 67 %    DEF 20 → 50 %    DEF 40 → 33 %
 *   Natural diminishing returns — no hard cap, no minimum floor.
 *
 * Then defensive efficiency (Destreza, capped 35 %) applied multiplicatively:
 *   damage ×= (1 − d.damageReduction)
 *
 * Then critical hit (Destreza critChance, Força critDamage):
 *   if rand < a.critChance → damage ×= a.critDamage
 *
 * Variance ±15 % last.
 */
function calcDmg(random: () => number, a: Unit, d: Unit, attackElement?: ElementType, defenderForm?: ElementType): {
  dmg: number
  isCrit: boolean
  absorbedHeal: number
} {
  const K = 20
  const resolvedElement = attackElement ?? a.element
  let base = 0

  if (attackElement) {
    base = Math.max(1, Math.round(a.atk))
  } else {
    const armor  = K / (d.def + K)
    const defEff = 1 - d.damageReduction
    base = Math.max(1, Math.round(a.atk * armor * defEff))
  }

  if (resolvedElement) {
    const mod = elementalModifier(resolvedElement, d.weakTo, d.resIgnea, d.resGlacial, d.resSombria, d.resVital)
    base = Math.max(1, Math.round(base * mod))
  }

  let isCrit = false
  if (a.critChance > 0 && random() < a.critChance) {
    base   = Math.round(base * a.critDamage)
    isCrit = true
  }

  const variance = 0.85 + random() * 0.3
  const varied = Math.max(1, Math.round(base * variance))

  if (resolvedElement && defenderForm) {
    const reaction = elementalPrismReaction(defenderForm, resolvedElement)
    if (reaction === 'absorb') return { dmg: 0, isCrit, absorbedHeal: varied }
    return { dmg: Math.max(0, Math.round(varied * elementalPrismMultiplier(reaction))), isCrit, absorbedHeal: 0 }
  }

  return { dmg: varied, isCrit, absorbedHeal: 0 }
}

/** Returns true when the defender dodges the hit. Attacker accuracy negates dodge. */
function checkDodge(random: () => number, attacker: Unit, defender: Unit): boolean {
  const effDodge = Math.max(0, defender.dodgeChance - attacker.accuracy)
  return random() < effDodge
}

export function calcHits(mySpeed: number, theirSpeed: number): number {
  return Math.max(1, Math.round(mySpeed / Math.max(0.1, theirSpeed)))
}

const WEAPON_LOG_ICON: Record<WeaponType, string> = {
  sword: 'x2',
  dagger: 'tox',
  axe: 'bleed',
  staff: 'arc',
  bow: 'mark',
  shield: 'blk',
}

function weaponLog(type: WeaponType): LogEntry['weaponEffect'] {
  const label = WEAPON_EFFECT_LABELS[type]
  return { type, name: label.pt, nameEn: label.en, icon: WEAPON_LOG_ICON[type] }
}

// One impact per swing. Recovery may run later, after a pause or a save.
// Return true only when the caller must resolve spells and end-of-round effects.
export function advanceCombatStage(st: Fight, hit: () => void, instant = false) {
  if (!instant && st.phase === 'idle') {
    st.phase = 'attacking'
    return false
  }
  if (!st.hitLanded) {
    hit()
    if (!instant) return false
  }
  return finishSwing(st)
}

// Resolution advances the attack even on a miss. Only a direct contact
// may trigger a defender impact, including a fully absorbed blow.
export function applyHit(st: Fight, context: HitContext): 'miss' | 'contact' | undefined {
  if (!liveFight(st) || st.hitLanded || st.hitsLeft <= 0) return
  st.phase = 'attacking'
  st.hitLanded = true
  const { weaponProfile, random, attackElement, elementalForm } = context
  const atkUnit = st.attacker === 'player' ? st.player : st.enemy
  const defUnit = st.attacker === 'player' ? st.enemy  : st.player
  // Statuses active on the attacker and defender
  const atkSt = st.attacker === 'player' ? st.heroStatuses  : st.enemyStatuses
  const defSt = st.attacker === 'player' ? st.enemyStatuses : st.heroStatuses

  // ── Attacker miss chance from statuses (blind) ─────────────────────────
  const missChance = attackerMissChance(atkSt)
  if (missChance > 0 && random() < missChance) {
    st.log.unshift({ attacker: atkUnit.name, defender: defUnit.name, dmg: 0, missed: true })
    st.hitsLeft -= 1
    return 'miss'
  }

  // ── Dodge, unless a status pins the defender (shock) ──────────────────
  if (!defenderCannotDodge(defSt) && checkDodge(random, atkUnit, defUnit)) {
    st.log.unshift({ attacker: atkUnit.name, defender: defUnit.name, dmg: 0, missed: true })
    st.hitsLeft -= 1
    return 'miss'
  }

  // ── Build effective copies with status modifiers ──────────────────────
  const effAtk = { ...atkUnit }
  const effDef = { ...defUnit }

  // Traits exist only on monsters, so the attacker here is the enemy.
  if (atkUnit.trait === 'ambush' && st.turn === 0) effAtk.critChance = 1
  if (atkUnit.trait === 'scavenger') effAtk.atk *= 1 + SCAVENGER_DAMAGE * (1 - defUnit.hp / defUnit.maxHp)
  if (attackerCannotCrit(atkSt)) effAtk.critChance = 0

  // Distortion → attacker's ATK swapped with its precision (destreza-equivalent):
  //   forca-dominant monsters (high ATK, low dex) become very weak
  //   destreza-dominant monsters (spider) are barely affected
  if (attackerAtkFromPrecision(atkSt)) {
    effAtk.atk = Math.max(1, Math.round((atkUnit.critChance + atkUnit.accuracy) * 100))
  }

  // Curse → defender loses power×100% of its damage reduction.
  // Legacy saves carry integer powers ≥ 1 — clamped to full removal.
  const drRemoval = damageReductionRemoval(defSt)
  if (drRemoval > 0) effDef.damageReduction *= (1 - drRemoval)

  // ── Compute base damage ───────────────────────────────────────────────
  const activeAttackElement = st.attacker === 'player' ? attackElement : undefined
  const activeDefenderForm = st.attacker === 'enemy' ? elementalForm : undefined
  const { dmg: rawDmg, isCrit, absorbedHeal } = calcDmg(random, effAtk, effDef, activeAttackElement, activeDefenderForm)

  // Marked ×1.5, blessed ×0.5 — aggregated from the registry
  const takenMult = damageTakenMult(defSt)
  let dmg = Math.max(1, Math.round(rawDmg * takenMult))

  let blocked = false
  let weaponEffect: LogEntry['weaponEffect'] | undefined
  if (st.attacker === 'enemy' && weaponProfile.shieldBlockChance > 0 && random() < weaponProfile.shieldBlockChance) {
    blocked = true
    weaponEffect = weaponLog('shield')
    const perfect = random() < weaponProfile.shieldPerfectBlockChance
    dmg = perfect ? 0 : Math.max(1, Math.round(dmg * (1 - weaponProfile.shieldBlockReduction)))
  }
  if (st.attacker === 'enemy' && st.heroShield > 0 && dmg > 0) {
    const absorbed = Math.min(st.heroShield, dmg)
    st.heroShield -= absorbed
    dmg -= absorbed
    blocked = true
  }

  const newHp = absorbedHeal > 0
    ? Math.min(defUnit.maxHp, defUnit.hp + absorbedHeal)
    : Math.max(0, defUnit.hp - dmg)
  if (st.attacker === 'player') st.enemy.hp  = newHp
  else                          st.player.hp = newHp

  st.log.unshift({ attacker: atkUnit.name, defender: defUnit.name, dmg, isCrit, blocked,
    ...(weaponEffect && { weaponEffect }) })
  if (absorbedHeal > 0) {
    st.log.unshift({
      attacker: defUnit.name,
      defender: defUnit.name,
      dmg: 0,
      spell: { name: 'Absorção', nameEn: 'Absorb', icon: '✚', effectType: 'heal', value: absorbedHeal },
    })
  }
  if (st.attacker === 'player' && newHp > 0) {
    if (weaponProfile.swordExtraHitChance > 0 && random() < weaponProfile.swordExtraHitChance) {
      const { dmg: extraRaw, isCrit: extraCrit } = calcDmg(random, effAtk, st.enemy, activeAttackElement)
      const extraDmg = Math.max(1, Math.round(extraRaw * takenMult))
      const hpAfterExtra = Math.max(0, st.enemy.hp - extraDmg)
      st.enemy.hp = hpAfterExtra
      st.log.unshift({ attacker: atkUnit.name, defender: defUnit.name, dmg: extraDmg, isCrit: extraCrit, weaponEffect: weaponLog('sword') })
      if (hpAfterExtra === 0) { st.winner = 'player'; st.phase = 'over' }
    }

    if (st.phase !== 'over' && weaponProfile.daggerPoisonChance > 0 && random() < weaponProfile.daggerPoisonChance) {
      const idx = st.enemyStatuses.findIndex(s => s.type === 'poison')
      const status: ActiveStatus = { element: 'toxicum', type: 'poison', power: weaponProfile.daggerPoisonPower, turnsLeft: 4 }
      if (idx >= 0) {
        st.enemyStatuses[idx].power += status.power
        st.enemyStatuses[idx].turnsLeft = Math.max(st.enemyStatuses[idx].turnsLeft, status.turnsLeft)
      } else {
        st.enemyStatuses.push(status)
      }
      st.log.unshift({ attacker: atkUnit.name, defender: defUnit.name, dmg: 0, weaponEffect: weaponLog('dagger') })
    }

    if (st.phase !== 'over' && weaponProfile.axeBleedChance > 0 && random() < weaponProfile.axeBleedChance) {
      st.enemyBleedPower += weaponProfile.axeBleedPower
      st.log.unshift({ attacker: atkUnit.name, defender: defUnit.name, dmg: 0, weaponEffect: weaponLog('axe') })
    }

    if (st.phase !== 'over' && weaponProfile.bowMarkChance > 0 && random() < weaponProfile.bowMarkChance) {
      const idx = st.enemyStatuses.findIndex(s => s.type === 'marked')
      const status: ActiveStatus = { element: 'eternum', type: 'marked', power: 1, turnsLeft: weaponProfile.bowMarkTurns }
      if (idx >= 0) st.enemyStatuses[idx].turnsLeft = Math.max(st.enemyStatuses[idx].turnsLeft, status.turnsLeft)
      else st.enemyStatuses.push(status)
      st.log.unshift({ attacker: atkUnit.name, defender: defUnit.name, dmg: 0, weaponEffect: weaponLog('bow') })
    }
  }
  st.hitsLeft -= 1
  if (newHp === 0) { st.winner = st.attacker; st.phase = 'over' }

  // ── Elemental status from physical attack (e.g. venomous monster) ─────
  if (atkUnit.element && atkUnit.statusChance && random() < atkUnit.statusChance) {
    const status = makeStatus(atkUnit.element, 0, atkUnit.level)
    const arr = st.attacker === 'player' ? st.enemyStatuses : st.heroStatuses
    const idx = arr.findIndex(s => s.element === status.element)
    if (idx >= 0 && atkUnit.trait === 'venom') {
      // Growth per tick may already exceed the cap; a new sting never weakens it.
      const power = Math.min(arr[idx].power + status.power, status.power * VENOM_MAX_STINGS)
      arr[idx] = { ...status, power: Math.max(arr[idx].power, power) }
    } else if (idx >= 0) { if (status.power >= arr[idx].power) arr[idx] = { ...status } }
    else arr.push({ ...status })
  }

  // ── FÚRIA do monstro ───────────────────────────────────────────────────
  // Sobe +1 por hit resolvido (dado OU tomado). Só monstros com magicDamage
  // (ou seja, com Inteligência) acumulam — early game intocado.
  // Ao encher: golpe extra ELEMENTAL no herói, mitigado pelas resistências.
  if (st.phase !== 'over' && st.enemy.hp > 0 && st.enemy.magicDamage > 0) {
    st.enemy.fury += st.enemy.trait === 'kindling' && st.heroStatuses.some(s => s.type === 'burn') ? 2 : 1
    if (st.enemy.fury >= st.enemy.furyMax) {
      st.enemy.fury = 0
      const bossSpellId = st.enemy.monsterVariant === 'boss' && st.enemy.bossSpellIds?.length
        ? st.enemy.bossSpellIds[st.enemy.bossSpellIndex ?? 0]
        : undefined
      const bossSpell = bossSpellId ? SPELL_MAP.get(bossSpellId) : undefined
      if (bossSpell && st.enemy.bossSpellIds) {
        st.enemy.bossSpellIndex = ((st.enemy.bossSpellIndex ?? 0) + 1) % st.enemy.bossSpellIds.length
        // Contact and Fury have already settled. Spend one combat draw per attempt.
        if (random() < BOSS_FIZZLE_CHANCE) {
          st.log.unshift({
            attacker: st.enemy.name, defender: st.player.name, dmg: 0,
            spell: { name: 'Falha', nameEn: 'Fizzle', icon: '×', effectType: 'fizzle', value: 0 },
          })
          return 'contact'
        }
      }
      const el  = st.enemy.element ?? 'umbra'
      const mod = elementalModifier(
        el, st.player.weakTo,
        st.player.resIgnea, st.player.resGlacial, st.player.resSombria, st.player.resVital,
      )
      const spellBase = bossSpell?.effect.type === 'damage'
        ? calcSpellDamage(bossSpell, st.enemy, random)
        : st.enemy.magicDamage * 2.2
      const furyDmg = Math.max(1, Math.round(spellBase * mod))
      const pHp = Math.max(0, st.player.hp - furyDmg)
      st.player.hp = pHp
      st.log.unshift({
        attacker: st.enemy.name, defender: st.player.name, dmg: furyDmg,
        spell: { name: bossSpell?.name ?? 'Furia', nameEn: bossSpell?.name ?? 'Fury', icon: bossSpell ? (SPELL_ICONS[bossSpell.id] ?? '*') : '*', effectType: 'damage', value: furyDmg },
      })
      if (pHp === 0) { st.winner = 'enemy'; st.phase = 'over' }
    }
  }
  return 'contact'
}

// Returns true only when a full player turn hands control to the enemy.
export function finishSwing(st: Fight) {
  if (!liveFight(st) || !st.hitLanded) return false
  st.hitLanded = false
  st.phase = 'idle'
  if (st.hitsLeft > 0) return false
  const candidate = st.attacker === 'player' ? 'enemy' : 'player'
  st.turn += 1

  // Turn-skip statuses (gravity): enemy loses their entire turn
  if (candidate === 'enemy') {
    const gIdx = st.enemyStatuses.findIndex(s => isTurnSkipper(s.type))
    if (gIdx >= 0) {
      // Consume one skipped turn and hand the turn back to the player
      st.enemyStatuses[gIdx].turnsLeft -= 1
      if (st.enemyStatuses[gIdx].turnsLeft <= 0) {
        st.enemyStatuses.splice(gIdx, 1)
      }
      st.attacker = 'player'
    } else {
      st.attacker = 'enemy'
    }
  } else {
    st.attacker = 'player'
  }

  const next = st.attacker === 'player' ? st.player : st.enemy
  const opp  = st.attacker === 'player' ? st.enemy  : st.player
  // Freeze: attacker's atkSpeed reduced while frozen — fast enemies lose
  // their combo advantage (e.g. goblin 2→1 hits/turn)
  const nextSt = st.attacker === 'player' ? st.heroStatuses : st.enemyStatuses
  const effSpeed = Math.max(0.1, next.atkSpeed * attackSpeedMult(nextSt))
  st.hitsLeft  = calcHits(effSpeed, opp.atkSpeed)
  st.comboSize = st.hitsLeft
  return st.attacker === 'enemy'
}

export function tickStatuses(st: Fight) {
  if (!liveFight(st)) return
  if (st.enemyBleedPower > 0) {
    const dmg = Math.max(1, Math.round(st.enemyBleedPower))
    const newHp = Math.max(0, st.enemy.hp - dmg)
    st.enemy.hp = newHp
    st.log.unshift({
      attacker: 'Sangramento',
      defender: st.enemy.name,
      dmg,
      spell: {
        name: 'Sangramento',
        nameEn: 'Bleeding',
        icon: '*',
        effectType: 'damage',
        value: dmg,
      },
    })
    if (newHp === 0) { st.winner = 'player'; st.phase = 'over'; return }
  }

  // ── DoTs on enemy ─────────────────────────────────────────────────────
  for (const s of st.enemyStatuses) {
    const rules = STATUS_RULES[s.type]
    if (rules?.dot) {
      const dmg   = Math.max(1, Math.round(s.power))
      const newHp = Math.max(0, st.enemy.hp - dmg)
      st.enemy.hp = newHp
      st.log.unshift({
        attacker: STATUS_ICONS[s.type] + ' ' + STATUS_LABEL_PT[s.type],
        defender: st.enemy.name,
        dmg,
        spell: {
          name: STATUS_LABEL_PT[s.type],
          nameEn: STATUS_LABEL_EN[s.type],
          icon: STATUS_ICONS[s.type],
          effectType: 'damage',
          value: dmg,
        },
      })
      if (newHp === 0) { st.winner = 'player'; st.phase = 'over'; return }
      if (rules.dot.growthPerTick) s.power = Math.round(s.power * rules.dot.growthPerTick)
    }
  }

  if (st.enemy.trait === 'bandages' && st.turn <= BANDAGE_TURNS && st.enemy.hp < st.enemy.maxHp
    && !st.enemyStatuses.some(s => s.type === 'burn')) {
    const value = Math.min(st.enemy.maxHp - st.enemy.hp, Math.max(1, Math.round(st.enemy.maxHp * BANDAGE_HEAL)))
    st.enemy.hp += value
    st.log.unshift({
      attacker: st.enemy.name, defender: st.enemy.name, dmg: 0,
      spell: { name: 'Bandagens', nameEn: 'Bandages', icon: '✚', effectType: 'heal', value },
    })
  }

  // ── DoTs + Regen on hero ───────────────────────────────────────────────
  for (const s of st.heroStatuses) {
    const rules = STATUS_RULES[s.type]
    if (rules?.dot) {
      const dmg   = Math.max(1, Math.round(s.power))
      const newHp = Math.max(0, st.player.hp - dmg)
      st.player.hp = newHp
      st.log.unshift({
        attacker: STATUS_ICONS[s.type] + ' ' + STATUS_LABEL_PT[s.type],
        defender: st.player.name,
        dmg,
        spell: {
          name: STATUS_LABEL_PT[s.type],
          nameEn: STATUS_LABEL_EN[s.type],
          icon: STATUS_ICONS[s.type],
          effectType: 'damage',
          value: dmg,
        },
      })
      if (newHp === 0) { st.winner = 'enemy'; st.phase = 'over'; return }
      if (rules.dot.growthPerTick) s.power = Math.round(s.power * rules.dot.growthPerTick)
    }
    if (rules?.hot) {
      const healed = Math.max(1, Math.round(s.power))
      st.player.hp = Math.min(st.player.maxHp, st.player.hp + healed)
      st.log.unshift({
        attacker: STATUS_ICONS[s.type] + ' ' + STATUS_LABEL_PT[s.type],
        defender: st.player.name,
        dmg: 0,
        spell: {
          name: STATUS_LABEL_PT[s.type],
          nameEn: STATUS_LABEL_EN[s.type],
          icon: STATUS_ICONS[s.type],
          effectType: 'heal',
          value: healed,
        },
      })
    }
  }

  // ── Decrement all statuses, remove expired ─────────────────────────────
  // Turn-skippers (gravity) are consumed in finishSwing — decrementing
  // them here too would halve their advertised duration.
  st.enemyStatuses = st.enemyStatuses
    .map(s => isTurnSkipper(s.type) ? s : { ...s, turnsLeft: s.turnsLeft - 1 })
    .filter(s => s.turnsLeft > 0)
  st.heroStatuses = st.heroStatuses
    .map(s => isTurnSkipper(s.type) ? s : { ...s, turnsLeft: s.turnsLeft - 1 })
    .filter(s => s.turnsLeft > 0)
}
