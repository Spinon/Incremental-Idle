import assert from 'node:assert/strict'
import { xpForLevel } from '../src/modules/hero/resources.ts'

const previousCost = level => Math.floor((level * 80 + level ** 2.4 * 22) * 1.05 ** Math.max(0, level - 50))

export async function compareXp(page, simulate, fixture, seeds) {
  for (const level of [60, 85, 100]) {
    for (const [curve, cost] of [['current', xpForLevel], ['previous', previousCost]]) {
      const costs = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [level + i, cost(level + i)]))
      for (const [profile, prestige] of [['base', 1], ['stack', 1], ['stack', 1.5], ['extreme', 1], ['extreme', 1.5]]) {
        const results = []
        for (const seed of seeds) {
          const input = { ...fixture, level, seed, study: { profile, prestige, costs } }
          const live = await page.evaluate(simulate, input)
          input.study.offline = true
          const offline = await page.evaluate(simulate, input)
          assert.deepEqual(offline, live, JSON.stringify(input.study) + ' seed ' + seed)
          assert.equal(live.elapsed, fixture.totalMs)
          assert.equal(live.deaths, 0)
          assert.equal(live.speed, 4)
          if (profile !== 'base') assert.ok(live.bothSpells > 0)
          assert.equal(live.tonics, 0)
          assert.ok(live.battles > 0 && live.credited > 0)
          assert.equal(live.xpToNext, cost(live.level))
          let earned = live.xp
          for (let i = level; i < live.level; i++) earned += cost(i)
          assert.equal(live.credited, earned)
          results.push(live)
        }
        const mean = key => results.reduce((sum, r) => sum + r[key], 0) / results.length
        console.log(JSON.stringify({ level, curve, profile, prestige, cost: cost(level),
          raw: mean('raw'), base: mean('startingBonus'), spells: mean('bothSpells'), tonic: mean('tonicGrants'),
          peak: mean('peak'), xp: mean('credited'), battles: mean('battles'),
          percent: 100 * mean('credited') / cost(level), firstMs: results.map(r => r.firstLevelMs) }))
      }
    }
  }
}
