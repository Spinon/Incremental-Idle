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

// The first three checks gate all browser work. Each independent shard runs
// in order on the same runner. The two offline profiles share a Vite cache.
function shard(id) {
  if (['unit', 'types', 'pages'].includes(id)) return 'prepare'
  if (id === 'nova' || id === 'sandbox') return id
  return 'integration'
}

export async function runPlan(stages, execute, report) {
  const results = stages.map(([id]) => ({ id, shard: shard(id), status: 'pending' }))
  report(results)
  async function run(index) {
    const [id, ...argv] = stages[index]
    const result = results[index]
    result.status = 'running'
    report(results)
    const start = performance.now()
    try {
      const child = await execute(id, argv)
      result.code = child.signal ? 1 : (child.status ?? 1)
      if (child.signal) result.signal = child.signal
    } catch (error) {
      result.code = 1
      result.error = String(error)
    }
    result.durationMs = Math.round(performance.now() - start)
    result.status = result.code === 0 ? 'passed' : 'failed'
    report(results)
    return result.code
  }
  const groups = Map.groupBy(results.keys(), i => results[i].shard)
  for (const index of groups.get('prepare') ?? []) {
    const code = await run(index)
    if (code) {
      for (const row of results) if (row.status === 'pending') row.status = 'skipped'
      report(results)
      return code
    }
  }
  groups.delete('prepare')
  await Promise.all(Array.from(groups.values(), async indices => {
    for (const index of indices) await run(index)
  }))
  // Stable failure order even when several shards finish out of order.
  const failure = results.find(row => row.status !== 'passed')
  return failure ? (failure.code || 1) : 0
}
