import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { sampleProjectile } from '../src/components/battle/projectile.ts'
import { guards } from '../src/components/battle/appearance.ts'
import { amethyst, chargePose, staffCharge, rangedClips, shotTarget, arrow, flamePose, monsterTarget, fireball, hand, fireTarget } from '../src/components/battle/shots.ts'
import { frameIndex } from '../src/components/icons/monsterMotion.ts'
import { ATTACK_MS, CONTACT_MS } from '../src/modules/fight/clock.ts'
import bow from '../src/assets/hero/bow/arco.json' with { type: 'json' }
import fire from '../src/assets/zafir/projectile.json' with { type: 'json' }
import clips from '../src/assets/monsters/clips.json' with { type: 'json' }

test('amethyst v3 stays on the staff until the swing, then makes one contact', () => {
  const { sheet } = rangedClips.casting
  const actor = sheet.attack.frameMs
  const target = shotTarget('amethyst', 'demon', 212)
  assert.deepEqual(target, { x: 181, y: -69 })
  assert.equal(frameIndex(actor, amethyst.releaseMs), 20)
  assert.equal(frameIndex(actor, CONTACT_MS), 28)
  assert.equal(amethyst.releaseMs, 720)
  assert.equal(staffCharge.startMs, 340)
  for (const layer of [...staffCharge.layers, ...amethyst.layers]) {
    const data = readFileSync(new URL('../src/assets/hero/staff/' + layer, import.meta.url))
    assert.equal(data.readUInt32BE(16), 3072)
    assert.equal(data.readUInt32BE(20), 192)
  }
  for (let t = 0; t < ATTACK_MS; t++) {
    const charge = chargePose(t)
    const pose = sampleProjectile(sheet.initiator, target, amethyst, t)
    assert.equal(!!charge, t >= 340 && t < 720)
    assert.equal(!!pose, t >= 720 && t < 1120)
    if (charge) assert.equal(charge.frame, frameIndex(staffCharge.frameMs, t - 340))
    if (pose) {
      assert.equal(pose.impact, t >= CONTACT_MS)
      assert.equal(pose.frame, frameIndex(amethyst.frameMs, t - 720))
      if (t === 720) assert.deepEqual({ x: pose.x, y: pose.y }, sheet.initiator)
      if (pose.impact) assert.deepEqual({ x: pose.x, y: pose.y }, target)
    }
  }
})

const release = bow.initiator

test('bow and arrow sheets, frame boundaries and single handoff', () => {
  const check = (name, w, h) => {
    const bytes = readFileSync(new URL('../src/assets/hero/bow/' + name, import.meta.url))
    if (name.endsWith('.webp')) {
      assert.equal(bytes.toString('ascii', 12, 16), 'VP8L')
      const size = bytes.readUInt32LE(21)
      assert.equal((size & 16383) + 1, w)
      assert.equal(((size >>> 14) & 16383) + 1, h)
      return
    }
    assert.equal(bytes.readUInt32BE(16), w)
    assert.equal(bytes.readUInt32BE(20), h)
  }
  assert.deepEqual(bow.idle.frameMs, Array(40).fill(55))
  assert.equal(bow.attack.frameMs.length, 48)
  assert.equal(bow.attack.durationMs, ATTACK_MS)
  for (const clip of [bow.idle, bow.attack]) {
    check(clip.file, clip.columns * clip.cell, clip.rows * clip.cell)
    assert.equal(clip.frameMs.reduce((a, b) => a + b), clip.durationMs)
  }
  assert.equal(arrow.frames, 10)
  assert.equal(arrow.layers.length, 3)
  for (const name of arrow.layers) check(name, arrow.cell * arrow.frames, arrow.cell)
  assert.equal(frameIndex(bow.attack.frameMs, arrow.releaseMs), 20)
  assert.equal(frameIndex(bow.attack.frameMs, CONTACT_MS), 28)
  assert.deepEqual(monsterTarget('demon', 212), bow.reference.target)
  for (let ms = 0; ms < ATTACK_MS; ms++) {
    const frame = bow.attack.frames[frameIndex(bow.attack.frameMs, ms)]
    const pose = sampleProjectile(release, bow.reference.target, arrow, ms)
    assert.equal(frame.attached, ms >= 50 && ms < 600)
    assert.equal(!!pose, ms >= 600 && ms < 1060)
    if (pose) {
      assert.ok(!frame.attached && !pose.flip)
      assert.equal(pose.impact, ms >= CONTACT_MS)
      assert.equal(pose.frame, frameIndex(bow.shot.frameMs, ms - 600))
    }
  }
})

test('eleven targets at three distances, reserved contact and reversed path', () => {
  for (const id of Object.keys(clips)) for (const gap of [175, 212, 400]) {
    const target = monsterTarget(id, gap)
    assert.ok(target.x > release.x && target.x < gap)
    const sample = ms => sampleProjectile(release, target, arrow, ms)
    assert.ok(sample(799.99).x < target.x - 7)
    assert.equal(sample(800).frame, 5)
    assert.deepEqual([sample(800).x, sample(800).y], [target.x, target.y])
    assert.ok(sampleProjectile(target, release, arrow, 700).flip)
  }
})

test('Zafir follows the original path in both loadouts and keeps all four layers', () => {
  assert.equal(fireball.layers.length, 4)
  for (const { ms, i, anchorOffset } of fire.clips.shot.frames) {
    const pose = sampleProjectile(hand, fireTarget(212), fireball, ms)
    assert.equal(pose.frame, i)
    assert.ok(Math.hypot(pose.x - anchorOffset[0], pose.y - anchorOffset[1]) < 1e-8)
  }
  for (const guard of [guards.archery, undefined]) for (const gap of [175, 212, 400]) {
    const pose = ms => flamePose(ms, gap, guard).shot
    assert.equal(pose(599), undefined)
    assert.equal(pose(600).frame, 0)
    assert.equal(pose(799).impact, false)
    assert.equal(pose(800).frame, 4)
    assert.equal(pose(800).x, fireTarget(gap, guard).x)
    assert.equal(pose(1100), undefined)
  }
})

test('independent flight speed, frame rate, single impact and expiry', () => {
  const { travelMs, ...rest } = arrow
  assert.equal(travelMs, 200)
  const art = { ...rest, frames: 4, frameMs: 40, impactFrame: 2, playbackRate: 2,
    releaseMs: 0, arc: 0, contactStep: 0, speedPxPerSec: 500 }
  const a = { x: 0, y: 0 }, b = { x: 150, y: 200 }
  const sample = ms => sampleProjectile(a, b, art, ms)
  assert.equal(sample(19).frame, 0)
  assert.equal(sample(20).frame, 1)
  assert.deepEqual([sample(250).x, sample(250).y], [75, 100])
  assert.equal(sample(499).impact, false)
  assert.equal(sample(500).frame, 2)
  assert.equal(sample(539).frame, 3)
  assert.equal(sample(540), null)
  assert.equal(sampleProjectile(a, a, art, 0).impact, true)
})
