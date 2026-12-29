import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { qaEnv, qaPlan, runPlan } from './qa-plan.mjs'

const stages = qaPlan(process.argv.slice(2))
const root = fileURLToPath(new URL('../', import.meta.url))
const env = qaEnv(process.env)
const directory = join(root, '.qa')
mkdirSync(directory, { recursive: true })
const report = {
  profile: process.argv.includes('--full') ? 'full' : 'standard',
  startedAt: new Date().toISOString(), node: process.version, platform: process.platform,
}

function execute(id, argv) {
  console.log('\n[QA] ' + id + ': node ' + argv.join(' '))
  const child = spawnSync(process.execPath, argv, {
    cwd: root, stdio: 'inherit',
    env: id === 'pglite' ? { ...env, PGLITE_DEPS: env.PGLITE_DEPS || join(tmpdir(), 'ii-db-auth-pglite') } : env,
  })
  if (child.error || child.signal) console.error(child.error ?? child.signal)
  return child
}

process.exitCode = runPlan(stages, execute, results => {
  report.stages = results
  writeFileSync(join(directory, 'report.json'), JSON.stringify(report, null, 2) + '\n')
})
console.table(report.stages)
console.log('[QA] .qa/report.json')
