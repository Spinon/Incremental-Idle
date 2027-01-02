import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { createInterface } from 'node:readline'
import { qaEnv, qaPlan, runPlan } from './qa-plan.mjs'

const stages = qaPlan(process.argv.slice(2))
const root = fileURLToPath(new URL('../', import.meta.url))
const env = qaEnv(process.env)
const directory = join(root, '.qa')
mkdirSync(directory, { recursive: true })
function revision() {
  if (env.GITHUB_SHA) return env.GITHUB_SHA
  try { return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() }
  catch { return null }
}
const start = performance.now()
const report = {
  profile: process.argv.includes('--full') ? 'full' : 'standard',
  startedAt: new Date().toISOString(), node: process.version, platform: process.platform,
  revision: revision(), version: JSON.parse(readFileSync(join(root, 'package.json'))).version,
  status: 'running',
}

function record(results) {
  report.stages = results
  report.durationMs = Math.round(performance.now() - start)
  const path = join(directory, 'report.json')
  writeFileSync(path + '.tmp', JSON.stringify(report, null, 2) + '\n')
  renameSync(path + '.tmp', path)
}

async function execute(id, argv) {
  console.log('\n[QA] ' + id + ': node ' + argv.join(' '))
  const child = spawn(process.execPath, argv, {
    cwd: root, stdio: ['ignore', 'pipe', 'pipe'],
    env: id === 'pglite' ? { ...env, PGLITE_DEPS: env.PGLITE_DEPS || join(tmpdir(), 'ii-db-auth-pglite') } : env,
  })
  for (const [input, out] of [[child.stdout, process.stdout], [child.stderr, process.stderr]]) {
    createInterface({ input }).on('line', line => out.write('[' + id + '] ' + line + '\n'))
  }
  const result = await new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('close', (status, signal) => resolve({ status, signal }))
  })
  if (id === 'pages' && result.status === 0) {
    report.pagesIndexSha256 = createHash('sha256').update(readFileSync(join(directory, 'pages/index.html'))).digest('hex')
  }
  return result
}

process.exitCode = await runPlan(stages, execute, record)
report.status = process.exitCode === 0 ? 'passed' : 'failed'
record(report.stages)
console.table(report.stages)
console.log('[QA] .qa/report.json', report.status, report.durationMs + 'ms')
