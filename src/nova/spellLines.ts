import { cappedDuration, fmtNumber, fmtPercent, PERCENT_EFFECT_STATS, spellRawAmount } from '../components/spellText'
import { wordMeaning } from '../data/words'
import { ELEMENT_PRISM } from '../types/element'
import type { DerivedStats } from '../types/hero'
import type { Spell } from '../types/spell'

const STATS: Record<string, [string, string]> = {
  atk: ['ataque', 'attack'], def: ['defesa', 'defense'], attackSpeed: ['velocidade de ataque', 'attack speed'],
  dodgeChance: ['esquiva', 'dodge'], magicDamage: ['dano mágico', 'magic damage'], critChance: ['chance crítica', 'critical chance'],
  critDamage: ['dano crítico', 'critical damage'], damageReduction: ['redução de dano', 'damage reduction'],
  healBonus: ['cura', 'healing'], staminaRegen: ['stamina por segundo', 'stamina per second'],
  manaRegen: ['mana por segundo', 'mana per second'], vision: ['visão', 'vision'], moveSpeed: ['movimento', 'movement'],
  dropChance: ['chance de itens', 'item chance'], xpBonus: ['XP', 'XP'], maxHp: ['vida máxima', 'maximum health'],
}

export const turns = (n: number, en: boolean) => en ? `${n} turn${n === 1 ? '' : 's'}` : `${n} turno${n === 1 ? '' : 's'}`

/** The facts of spellEffectSummary in plain sentences. The first one is the headline. */
export function spellLines(spell: Spell, derived: DerivedStats, en: boolean, cooldown: number): string[] {
  const e = spell.effect
  const say = (pt: string, english: string) => en ? english : pt
  const number = (value: number) => en ? fmtNumber(value) : fmtNumber(value).replace('.', ',')
  const percent = (value: number) => en ? fmtPercent(value) : fmtPercent(value).replace('.', ',')
  const stat = (key: string) => STATS[key]?.[en ? 1 : 0] ?? key
  const names = (ids: string[]) => ids.map(id => wordMeaning(id, en)).join(say(' e ', ' and '))
  const adds = Object.entries(e.statAdds ?? {}).map(([key, value]) =>
    `+${PERCENT_EFFECT_STATS.has(key) ? percent(value ?? 0) : number(value ?? 0)} ${say('de ', '')}${stat(key)}`).join(', ')
  // Utility effects outlast the cooldown; the others are capped by it (see spellStore.castSpell).
  const lasts = e.type === 'utility' ? e.duration : cappedDuration(e.duration, cooldown)
  const weakens = cappedDuration(e.debuffDuration, cooldown)
  const during = (n?: number) => n ? ` ${say('por', 'for')} ${turns(n, en)}` : ''
  const penalties = [
    e.enemyAtkMult !== undefined && `-${percent(1 - e.enemyAtkMult)} ${say('de ataque', 'attack')}`,
    e.enemyAtkSpeedMult !== undefined && `-${percent(1 - e.enemyAtkSpeedMult)} ${say('de velocidade de ataque', 'attack speed')}`,
  ].filter(Boolean).join(say(' e ', ' and '))
  const weak = penalties && `${say('Inimigo com', 'Enemy has')} ${penalties}${during(weakens)}`
  const uses = e.scalingStat && `${say('Usa', 'Uses')} ${stat(e.scalingStat)} ${number(derived[e.scalingStat])}`
  const base = `(base ${number(e.base ?? 0)})`
  const raw = spellRawAmount(spell, derived)
  const clean = (lines: (string | false | undefined)[]) => lines.filter((line): line is string => !!line)

  if (e.type === 'damage') {
    const amount = e.chaos
      ? `${Math.max(1, Math.round(raw * 0.5))} ${say('a', 'to')} ${Math.max(1, Math.round(raw * 1.5))}` : Math.round(raw)
    return clean([`${say('Dano', 'Damage')} ${amount} ${base}`, uses,
      e.lifesteal ? `${say('Roubo de vida', 'Lifesteal')} ${percent(e.lifesteal)}` : '', weak])
  }
  if (e.type === 'heal') return clean([
    `${say('Cura', 'Heals')} ${Math.max(1, Math.round(raw * derived.healBonus))} ${base}`, uses,
    derived.healBonus !== 1 && `${say('Bônus de cura', 'Healing bonus')} ${percent(derived.healBonus - 1)}`,
    adds && adds + during(lasts),
  ])
  if (e.type === 'debuff') return [weak || say('Sem efeito direto', 'No direct effect')]
  if (e.type === 'fizzle') return [say('Falha, sem efeito prático', 'Fizzles, no practical effect')]

  const lines: (string | false | undefined)[] = [adds]
  if (e.attackElement) lines.push(
    `${say('Seus ataques viram', 'Your attacks become')} ${wordMeaning(e.attackElement, en)}`,
    say('Usa a resistência elemental do inimigo', "Uses the enemy's elemental resistance"))
  if (e.elementalForm) {
    const prism = ELEMENT_PRISM[e.elementalForm]
    lines.push(`${say('Você vira', 'You become')} ${wordMeaning(e.elementalForm, en)}`,
      `${say('Absorve', 'Absorbs')} ${wordMeaning(prism.absorb, en)}`,
      `${say('Imune a', 'Immune to')} ${names(prism.immuneTo)}`,
      `${say('Resiste a', 'Resists')} ${names(prism.resistTo)}`,
      `${say('Fraco contra', 'Weak to')} ${names(prism.weakTo)}`)
  }
  if (e.tileAction === 'create') lines.push(say(`Cria ${e.tileCount ?? 2} peças de mapa`, `Creates ${e.tileCount ?? 2} map tiles`))
  if (e.tileAction === 'refresh') lines.push(say(`Troca ${e.tileCount ?? 3} peças do deck`, `Replaces ${e.tileCount ?? 3} deck tiles`))
  if (e.mapAction) {
    const reach = e.teleportRadius ?? 4
    lines.push(e.mapAction === 'teleportBlueTower'
      ? say(`Teleporte para uma Torre Azul, até ${reach} passos`, `Teleports to a Blue Tower, up to ${reach} steps away`)
      : say(`Teleporte para um caminho explorado, até ${reach} passos`, `Teleports to an explored tile, up to ${reach} steps away`),
    say('Foge da luta sem recompensa', 'Leaves the fight without rewards'))
  }
  if (lasts) lines.push(say(`Dura ${turns(lasts, en)}`, `Lasts ${turns(lasts, en)}`))
  const all = clean(lines)
  return all.length ? all : [say('Sem efeito direto', 'No direct effect')]
}
