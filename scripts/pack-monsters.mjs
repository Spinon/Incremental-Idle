// Run offline against the approved, extracted Editor 2D projects (see docs/fila/BIOME-01.md).
// node scripts/pack-monsters.mjs <parent of the base and props folders>
// pngjs comes from the art workspace. There are no new game dependencies.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'

const root = resolve(process.argv[2])
const { PNG } = createRequire(join(root, 'Gume-props-v2/montar.cjs'))('pngjs')
const output = 'src/assets/monsters'
mkdirSync(output, { recursive: true })
const projects = [
  ['Bruma', 1, 'Lobo-da-Floresta-v2', 103 * 1.14],
  ['Brasa', 1, 'Demon-da-Floresta-v2', 103 * 1.18],
  ['Rubra', 1, 'Aranha-Gigante-v1', 103 * 1.04],
  ['Seiva', 3, 'Slime-da-Floresta-v1', 103 * 1.18, 0, true],
  ['Trinca', 2, 'Goblin-da-Floresta-v3', 103 * 1.18],
  ['Gume', 2, 'Bandido-da-Floresta-v2', 103 * 1.16, 0, true],
  ['Ambar', 1, 'Escorpiao-do-Deserto-v1', 78, 18],
  ['Seda', 1, 'Serpente-das-Areias-v1', 80, 18, true],
  ['Linho', 1, 'Mumia-do-Deserto-v1', 83, 18, true],
  ['Siroco', 2, 'Abutre-do-Deserto-v1', 83, 53, true],
  ['Zafir', 1, 'Djinn-de-Fogo-v1', 78, 18, true],
]

function overlay(target, source, block) {
  for (let i = 0; i < source.length; i += 4) {
    if (!source[i + 3] || block?.[i + 3]) continue
    assert.equal(source[i + 3], 255)
    target.writeUInt32BE(source.readUInt32BE(i), i)
  }
}

const metadata = {}
for (const [name, revision, folder, size, lift = 0, tierOnTop = false] of projects) {
  const base = join(root, folder)
  const props = join(root, name + '-props-v' + revision)
  const { clips, cell, pivot, tiers, variants, contactMs } = JSON.parse(readFileSync(join(props, 'props.json')))
  const id = clips.idle.base.split('-')[0]
  assert.deepEqual(cell, [128, 128])
  assert.equal(pivot[0], 64)
  assert.equal(contactMs, 800)
  const sheets = new Map()
  const width = clips.attack.frames * 128
  const entry = { size: +size.toFixed(2), lift, pivot: pivot[1], tierOnTop }
  for (const [mode, clip] of Object.entries(clips)) {
    const times = Array.isArray(clip.ms) ? clip.ms : Array(clip.frames).fill(clip.ms)
    assert.equal(times.length, clip.frames)
    if (mode === 'attack') assert.equal(times.reduce((a, b) => a + b), 2000)
    entry[mode] = times
    const read = (file, dir = props) => {
      const png = PNG.sync.read(readFileSync(join(dir, file)))
      assert.equal(png.width, clip.frames * 128)
      assert.equal(png.height, 128)
      return png.data
    }
    const save = (part, pixels) => {
      if (!sheets.has(part)) sheets.set(part, new PNG({ width, height: 256 }))
      const image = sheets.get(part)
      const stride = clip.frames * 128 * 4
      for (let y = 0; y < 128; y++) {
        const row = mode === 'idle' ? y : y + 128
        pixels.copy(image.data, row * width * 4, y * stride, (y + 1) * stride)
      }
    }
    const body = read(clip.base, base)
    const part = key => read(clip.layers[key].file)
    const combined = keys => {
      const result = Buffer.alloc(body.length)
      for (const key of keys) overlay(result, part(key))
      return result
    }
    if (id === 'bandit') {
      // Restore the coat once, then bake finger / glove occlusion into each pair.
      const { erase, restore, block05, block11 } = clip.masks
      const cut = read(erase), patch = read(restore), rear = read(block05), front = read(block11)
      for (let i = 0; i < body.length; i += 4) {
        if (cut[i + 3]) body.writeUInt32BE(patch.readUInt32BE(i), i)
      }
      for (const tier of tiers) {
        const pair = Buffer.alloc(body.length)
        overlay(pair, part(tier + '-05'), rear)
        overlay(pair, part(tier + '-11'), front)
        save(tier, pair)
      }
    } else {
      for (const tier of tiers.slice(1)) {
        save(tier, combined(id === 'vulture' && tier === 'unique' ? [tier, 'ruff'] : [tier]))
      }
    }
    save('body', body)
    for (const v of ['golden', 'enraged']) save(v, combined(variants[v]))
    if (id === 'fire_djinn' && mode === 'attack') save('flame', read('fire_djinn-flame.png', base))
  }
  for (const [part, sheet] of sheets) {
    writeFileSync(join(output, id + '-' + part + '.png'), PNG.sync.write(sheet, { filterType: 0, deflateStrategy: 0, deflateLevel: 9 }))
  }
  metadata[id] = entry
}
const records = Object.entries(metadata).map(([id, entry]) => '  "' + id + '": ' + JSON.stringify(entry))
writeFileSync(join(output, 'clips.json'), '{\n' + records.join(',\n') + '\n}\n')
