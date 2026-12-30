import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { flamePose } from '../src/components/battle/shots.ts'
import { frameIndex, monsterPose } from '../src/components/icons/monsterMotion.ts'
import { ATTACK_MS, CONTACT_MS } from '../src/modules/fight/clock.ts'

const root = new URL('../src/assets/monsters/', import.meta.url)
const clips = JSON.parse(readFileSync(new URL('clips.json', root)))
const reaches = {
  wolf: 126, demon: 119, giant_spider: 130.5, slime: 129.5, goblin: 118, bandit: 120,
  scorpion: 140, sand_serpent: 138, mummy: 136, vulture: 136, fire_djinn: 10,
}

test('all eleven families have compatible two-row layers and exact contact keys', () => {
  assert.deepEqual(Object.keys(clips).sort(), Object.keys(reaches).sort())
  for (const [id, clip] of Object.entries(clips)) {
    const parts = ['body', 'uncommon', 'rare', 'epic', 'unique', 'golden', 'enraged']
    if (id === 'bandit') parts.push('normal') // even the plain daggers are separate
    if (id === 'fire_djinn') parts.push('flame')
    for (const part of parts) {
      const png = readFileSync(new URL(id + '-' + part + '.png', root))
      assert.equal(png.readUInt32BE(16), clip.attack.length * 128)
      assert.equal(png.readUInt32BE(20), 256)
      assert.equal(png[25], 6) // RGBA
    }
    assert(clip.idle.length <= clip.attack.length)
    assert.equal(clip.attack.reduce((sum, t) => sum + t), ATTACK_MS)
    const frame = frameIndex(clip.attack, CONTACT_MS)
    assert.equal(frame, clip.attack.length === 24 ? 10 : 8)
    assert.equal(frameIndex(clip.attack, CONTACT_MS - .01), frame - 1)
    assert.equal(monsterPose(id, CONTACT_MS).x, -reaches[id])
    assert.equal(monsterPose(id, ATTACK_MS).x, 0)
  }
})

test('a wider stage changes travel only, with no second lunge for the caster', () => {
  for (const id of Object.keys(clips)) {
    for (const gap of [175, 212, 400]) {
      const x = monsterPose(id, CONTACT_MS, gap).x
      if (id === 'fire_djinn') assert.equal(x, -10)
      else assert(Math.abs(gap + x - (212 - reaches[id])) < .001)
      assert.equal(gap + flamePose(CONTACT_MS, gap).x, 70)
    }
  }
  assert.deepEqual(flamePose(599), monsterPose('fire_djinn', 599))
  assert.equal(flamePose(600).x, -9)
  assert(flamePose(799).x > -136)
  assert.deepEqual(flamePose(1100), monsterPose('fire_djinn', 1100))
})
