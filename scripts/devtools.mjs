import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

// Only local fixtures and deterministic inspectors. No save files, credentials or deploy commands.
const inspectors = new Map([
  ['hero', '[nível] [recuperações pagas]'],
  ['progression', '[seed]'],
  ['world', '[seed] [peças inseridas] [nível]'],
  ['dungeon', '[all|boss|success|failure] [seed] [nível da torre] [nível do herói]'],
  ['party', '[explore|patrol] [seed] [vitórias] [nível do herói]'],
])

function help() {
  console.log('Uso: npm run devtools -- <comando> [argumentos]\n')
  for (const [name, usage] of inspectors) console.log('  ' + name.padEnd(14) + usage)
  console.log('  content       [words|spells|monsters|rules|classes|achievements] [id]')
  console.log('  content pair  <palavra> <outra palavra>')
  console.log('  test          Validar conteúdo e executar os testes unitários locais')
  console.log('QA: npm run qa | npm run qa:full (inclui PGlite e simulações)')
}

async function run([name, ...args]) {
  if (!name || name === 'help' || name === '--help') return help()
  if (name === 'content' || (name === 'test' && args.length === 0)) {
    const { contentCommand } = await import('./content.mjs')
    contentCommand(args)
    if (name === 'content') return
  } else if (!inspectors.has(name)) {
    help()
    throw Error('Comando ou argumentos inválidos: ' + name)
  }

  // Keep the original scripts usable on their own, including their input checks.
  const command = name === 'test'
    ? ['--test',
      'tests/achievements.mjs',
      'tests/biomes.mjs', 'tests/floors.mjs', 'tests/trial.mjs',
      'tests/cloud-save-scheduler.mjs',
      'tests/content-magic.mjs',
      'tests/content-world.mjs',
      'tests/cycle.mjs',
      'tests/devtools.mjs',
      'tests/fight.mjs',
      'tests/batedora.mjs', 'tests/monster-skins.mjs',
      'tests/appearance.mjs', 'tests/projectile.mjs',
      'tests/hero-resources.mjs',
      'tests/hero.mjs',
      'tests/loot-weapons.mjs',
      'tests/loot.mjs',
      'tests/quests.mjs',
      'tests/party-exploration.mjs',
      'tests/party.mjs',
      'tests/progression.mjs',
      'tests/qa.mjs',
      'tests/save-journal.mjs',
      'tests/save-validation.mjs',
      'tests/scene-dungeon.mjs',
      'tests/scene-interiors.mjs',
      'tests/server-clock.mjs',
      'tests/world-grid.mjs',
      'tests/world.mjs']
    : ['scripts/inspect-' + name + '.mjs', ...args]
  const result = spawnSync(process.execPath, command, {
    cwd: fileURLToPath(new URL('../', import.meta.url)), stdio: 'inherit',
  })
  if (result.error) throw result.error
  process.exitCode = result.status ?? 1
}

try {
  await run(process.argv.slice(2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
