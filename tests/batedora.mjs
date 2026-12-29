import test from 'node:test'
import assert from 'node:assert/strict'
import { heroPose } from '../src/components/icons/hero/batedora.ts'
import { CONTACT_MS, VICTORY_MS } from '../src/modules/fight/clock.ts'

test('the sword contacts once and stays extended across a lethal hit', () => {
  const hit = heroPose('finish', 0)
  assert.equal(heroPose('swing', CONTACT_MS).frame, 27)
  assert.equal(hit.frame, 28)
  assert.equal(hit.frame, heroPose('recover', 0).frame)
  assert.equal(hit.offset, 88)
  assert.equal(hit.scale, 1.08)
  assert.equal(heroPose('recover', 1200).frame, 55)
  assert.deepEqual(heroPose('idle', 2200), heroPose('idle', 0))
})

test('both transitions fit inside the victory hold without rewinding the camera', () => {
  for (const [t, sheet, frame] of [[180, 'bridge', 0], [479, 'bridge', 9], [480, 'walk', 6],
    [1519, 'walk', 1], [1520, 'bridge', 10], [VICTORY_MS, 'bridge', 19]]) {
    const pose = heroPose('finish', t)
    assert.deepEqual([pose.sheet, pose.frame], [sheet, frame])
  }
  for (const action of ['finish', 'walk']) {
    let last = 0
    for (let ms = 0; ms <= VICTORY_MS; ms++) {
      const pose = heroPose(action, ms)
      assert.ok(pose.travel >= last)
      if (action === 'walk') {
        assert.notEqual(pose.sheet, 'attack')
        assert.equal(pose.offset, 0)
      }
      last = pose.travel
    }
    assert.equal(heroPose(action, VICTORY_MS).offset, 0)
    assert.deepEqual(heroPose(action, VICTORY_MS + 400), heroPose(action, VICTORY_MS))
  }
})
