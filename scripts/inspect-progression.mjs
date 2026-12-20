// Run with Node 24. No browser, local storage, credentials or real saves.
import { progression, readProgress } from '../src/modules/progression/simulation.ts'
import { offlineDuration } from '../src/core/offlineTime.ts'

const seed = Number(process.argv[2] ?? 20260617)
if (process.argv.length > 3 || !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
  throw Error('Usage: node scripts/inspect-progression.mjs [uint32 seed]')
}
const hour = 3600000
const untilMs = offlineDuration(4 * hour)
const initial = readProgress({
  schemaVersion: 2, entries: {
    'incremental-idle-hero': JSON.stringify({ version: 2, state: { level: 1, skipCharges: 2 } }),
  },
})
const commands = [
  { atMs: hour, value: { type: 'skip' } },
  { atMs: hour, value: { type: 'rates', rates: { level: 2, inteligencia: 0, sabedoria: 0 } } },
  { atMs: 2 * hour, value: { type: 'wordBit', source: 'purchase' } },
  { atMs: 3 * hour, value: { type: 'wordBit', source: 'reward' } },
]
const start = progression.start(initial, seed)
const { checkpoint, events } = progression.run(start, commands, untilMs)
console.log({ version: start.version, seed, untilMs })
console.table(events.map(({ atMs, value }) => ({ atMs, ...value })))
console.log(checkpoint.state)
