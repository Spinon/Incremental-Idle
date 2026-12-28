export function qaPlan(args) {
  if (args.length && (args.length !== 1 || args[0] !== '--full')) {
    throw Error('Uso: npm run qa | npm run qa:full')
  }
  const stages = [
    ['unit', 'scripts/devtools.mjs', 'test'],
    ['types', 'node_modules/typescript/bin/tsc', '-b'],
    ['pages', 'scripts/qa-build.mjs'],
    ['ui', 'tests/ui-performance.mjs'],
    ['dialogs', 'tests/ux-dialogs.mjs'],
    ['inventory', 'tests/inventory-actions.mjs'],
    ['mini', 'tests/mini-dock-browser.mjs'],
    ['spells', 'tests/spellbook-browser.mjs'],
    ['formation', 'tests/party-formation-browser.mjs'],
    ['nova', 'tests/nova-browser.mjs'],
    ['sandbox', 'tests/sandbox.mjs'],
  ]
  if (args.length) stages.push(
    ['pglite', 'tests/db/run-pglite.mjs'],
    ['dungeon-24h', 'tests/offline-benchmark.mjs', 'dungeon', '24'],
    ['auto-24h', 'tests/offline-benchmark.mjs', 'full', '24'],
    ['balance', 'tests/balance.mjs'],
  )
  return stages
}

export function qaEnv(source) {
  const env = Object.fromEntries(Object.entries(source).filter(([key]) =>
    !/^(VITE_|SUPABASE_|II_QA_|PG(?:USER|PASSWORD|HOST|DATABASE|PORT)$|DATABASE_URL$)/i.test(key)))
  return { ...env, II_QA_BUILD: '1', II_QA_SEED: '431' }
}

// Stop on first failure. In particular, never test an old bundle after a failed build.
export function runPlan(stages, execute, report) {
  const results = stages.map(([id]) => ({ id, status: 'pending' }))
  report(results)
  for (const [index, [id, ...argv]] of stages.entries()) {
    const result = results[index]
    result.status = 'running'
    report(results)
    const start = performance.now()
    const child = execute(id, argv)
    result.durationMs = Math.round(performance.now() - start)
    result.code = child.status ?? 1
    result.status = result.code === 0 ? 'passed' : 'failed'
    if (result.code !== 0) {
      for (const skipped of results.slice(index + 1)) skipped.status = 'skipped'
      report(results)
      return result.code
    }
    report(results)
  }
  return 0
}
