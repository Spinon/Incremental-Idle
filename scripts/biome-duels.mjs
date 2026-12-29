// Compares how hard each species is, trait included, without a browser.
// node scripts/biome-duels.mjs [levels above the hero, default 0]
import { BIOMES } from '../src/types/map.ts'
import { monstersForBiome } from '../src/data/monsters.ts'
import { getDerivedStats } from '../src/formulas/derived.ts'
import { buildMonster } from '../src/formulas/monsters.ts'
import { initialRandomState, resumeRandom } from '../src/core/simulation.ts'
import { advanceCombatStage, applyHit, calcHits, openingSide, tickStatuses } from '../src/modules/fight/combat.ts'

const FIGHTS = 400
const gap = Number(process.argv[2] ?? 0)
if (!Number.isInteger(gap) || gap < 0) throw Error('Diferença de nível inválida')

/** Bare hero: no equipment, spells or party, three points per level spread over combat attributes. */
function hero(level) {
  const points = 7 + 3 * (level - 1)
  const stats = getDerivedStats({
    forca: points * 0.35, vitalidade: points * 0.3, agilidade: points * 0.2, destreza: points * 0.15,
    inteligencia: 0, sabedoria: 0, carisma: 0,
  }, undefined, level)
  return {
    ...stats, name: 'Hero', level, hp: stats.maxHp, atkSpeed: stats.attackSpeed, weakTo: [],
    resIgnea: 0.1, resGlacial: 0.1, resSombria: 0.1, resVital: 0.1, fury: 0, furyMax: 6, enraged: false,
  }
}

function duel(template, level, random) {
  const player = hero(level)
  const enemy = buildMonster(template, level + gap, 'normal', 0, random)
  const attacker = openingSide(enemy)
  const hitsLeft = attacker === 'player'
    ? calcHits(player.atkSpeed, enemy.atkSpeed) : calcHits(enemy.atkSpeed, player.atkSpeed)
  const st = {
    player, enemy, attacker, hitsLeft, comboSize: hitsLeft, phase: 'idle', winner: null, turn: 0, hitLanded: false,
    log: [], enemyStatuses: [], heroStatuses: [], enemyBleedPower: 0, heroShield: 0,
  }
  const strike = () => applyHit(st, { weaponProfile: {}, random })
  for (let i = 0; i < 2000 && !st.winner; i++) if (advanceCombatStage(st, strike, true)) tickStatuses(st)
  return { win: Number(st.winner === 'player'), hp: st.player.hp / player.maxHp, turns: st.turn }
}

const mean = (rows, key) => rows.reduce((sum, row) => sum + row[key], 0) / rows.length
const summary = rows => ({
  'vitórias %': +(mean(rows, 'win') * 100).toFixed(1),
  'vida restante %': +(mean(rows, 'hp') * 100).toFixed(1),
  turnos: +mean(rows, 'turns').toFixed(1),
})

const table = {}
for (const level of [10, 25, 50]) {
  for (const biome of BIOMES) {
    const all = []
    for (const template of monstersForBiome(biome)) {
      const { random } = resumeRandom(initialRandomState(7))
      const rows = Array.from({ length: FIGHTS }, () => duel(template, level, random))
      table[`${level} ${template.id}`] = summary(rows)
      all.push(...rows)
    }
    table[`${level} ${biome} (média)`] = summary(all)
  }
}
console.log(`Herói sem equipamento, inimigo ${gap} níveis acima, ${FIGHTS} lutas por espécie.`)
console.table(table)
