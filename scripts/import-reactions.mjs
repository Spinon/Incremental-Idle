// Run from repo root with the approved Editor 2D exports and their npm dependencies.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

const root = resolve(process.argv[2])
const read = file => JSON.parse(readFileSync(file))
const png = createRequire(join(root, 'Vigia-Reacao-v1/package.json'))('pngjs').PNG.sync
const dest = 'src/assets/reactions'
const catalogue = {}
mkdirSync(dest, { recursive: true })
const clips = read('src/assets/monsters/clips.json')
const hash = file => createHash('sha256').update(readFileSync(file)).digest('hex')
const fix = resolve(process.argv[3])
for (const { file, before, after } of read(join(fix, 'diagnostico.json'))) {
  if (file === 'guards.webp') {
    assert.equal(hash('src/assets/hero/forge/guards.webp'), before)
    continue
  }
  assert.match(file, /^(idle|attack|bridge|walk)-support\.webp$/)
  const target = 'src/assets/hero/forge/' + file
  assert([before, after].includes(hash(target)))
  assert.equal(hash(join(fix, file)), after)
  writeFileSync(target, readFileSync(join(fix, file)))
}

// Preserve independently selectable body, rarity and variant. Only bake effects
// that always accompany the same piece. Cinders pass above every djinn tier.
for (const name of ['Bruma','Brasa','Rubra','Seiva','Trinca','Gume','Ambar','Seda','Linho','Siroco','Zafir','Vigia']) {
  const dir = join(root, name + '-Reacao-v1')
  const m = read(join(dir, 'manifesto.json'))
  const id = m.id.split('-')[0]
  const clip = clips[id] ?? { size: 103, pivot: 128, lift: 0 }
  assert.deepEqual([m.cell, m.displaySize, m.pivot.x, m.pivot.y, m.lift ?? 0], [128, clip.size, 64, clip.pivot, clip.lift])
  assert.equal(m.frameMs.reduce((a,b) => a+b), m.durationMs)
  const layers = {}
  for (const [key, file] of Object.entries(m.files)) {
    layers[key] = png.read(readFileSync(join(dir, file)))
    assert.equal(layers[key].width, m.frames * 128)
    assert.equal(layers[key].height, 128)
  }
  function merge(parts) {
    const data = Buffer.alloc(128 * 128 * m.frames * 4)
    for (const part of parts) {
      const source = layers[part].data
      for (let i = 0; i < source.length; i += 4) if (source[i+3]) {
        assert.equal(source[i+3], 255)
        data.writeUInt32BE(source.readUInt32BE(i), i)
      }
    }
    return data
  }
  function emit(part, keys) {
    const data = merge(keys)
    writeFileSync(dest + '/' + id + '-' + part + '.png', png.write({ width: m.frames*128, height:128, data }))
    layers['out-'+part] = { data }
  }
  catalogue[id] = { lead: 0, times: m.frameMs }
  if (id === 'white_guardian') {
    emit('body', m.order)
    assert(merge(['out-body']).equals(layers.completo.data))
    continue
  }
  emit('body', ['body'])
  const top = m.files.cinders ? ['cinders'] : []
  if (top.length) emit('cinders', top)
  for (const variant of ['golden','enraged']) emit(variant, m.variants[variant])
  for (const tier of m.tiers) {
    const pieces = m.files[tier] ? [tier, ...m.extras?.[tier] ?? []] : []
    if (pieces.length) emit(tier, pieces)
    for (const [v, effects] of Object.entries(m.variants)) {
      const variant = effects.length ? [v] : []
      const order = (a,b) => clip.tierOnTop ? [...b,...a] : [...a,...b]
      const output = ['body', ...order(pieces.slice(0,1), variant), ...top]
      const source = ['body', ...order(pieces, effects), ...top]
      assert(merge(output.map(k => 'out-'+k)).equals(merge(source)))
    }
  }
}

const hero = {
  Machado: { axe:'Reacao' }, Cajado: { staff:'Reacao' }, Arco: { bow:'Reacao' },
  Espada: { sword:'Livre', 'sword-sword':'Reacao', 'sword-dagger':'AdagaE' },
  Adaga: { dagger:'Livre', 'dagger-dagger':'Reacao', 'dagger-sword':'EspadaE' },
  Escudo: { 'sword-shield':'Reacao', 'dagger-shield':'Adaga' },
}
for (const [weapon, choices] of Object.entries(hero)) {
  const dir = join(root, 'Batedora-' + weapon + '-Reacao-v2')
  const m = read(join(dir, 'manifesto.json'))
  assert.deepEqual([m.grid.columns, m.grid.rows, m.runtime.cell, m.pivot.x, m.pivot.y], [6,4,288,256,477])
  const lead = m.eventOffsetMs
  assert.equal(m.frameMs.slice(0, m.contactFrameIndex ?? m.contactFrameZeroBased).reduce((a,b)=>a+b), lead)
  for (const [name, file] of Object.entries(choices)) {
    writeFileSync(dest + '/' + name + '.webp', readFileSync(join(dir,file+'.webp')))
    catalogue[name] = { lead, times:m.frameMs }
  }
}
writeFileSync(dest + '/clips.json', JSON.stringify(catalogue,null,2).replace(/\[\s+([\d,\s]+)\]/g, (_, a) => '['+a.replace(/\s/g,'')+']')+'\n')
