import { weaponLayers, weaponPages, guardSlots } from '../src/components/icons/hero/weaponLayers.ts'
import { existsSync } from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { HERO_SKINS } from '../src/data/skins.ts'
import { WEAPON_ATTACKS, WEAPON_TYPES, enforceWeaponLoadout, canEquipWeapon } from '../src/formulas/weapons.ts'
import { battleAppearance } from '../src/components/battle/appearance.ts'
import { projectiles, rangedClips } from '../src/components/battle/shots.ts'
import { CONTACT_MS, ATTACK_MS } from '../src/modules/fight/clock.ts'

test('every skin and legal hand pairing resolve independently, without changing the loadout', () => {
  for (const skin of [null, ...HERO_SKINS.map(s => s.id)]) {
    for (const mainHand of WEAPON_TYPES) {
      if (!canEquipWeapon('mainHand',mainHand,{})) continue
      for (const offHand of [null, ...WEAPON_TYPES]) {
        const hands = Object.freeze(enforceWeaponLoadout({mainHand,offHand}))
        if (hands.offHand !== offHand) continue
        const {dye, attack} = battleAppearance(skin,hands)
        assert.equal(dye,skin)
        assert.equal(attack,WEAPON_ATTACKS[mainHand])
        if (mainHand === 'bow') assert.deepEqual(attack,{kind:'ranged',animation:'archery',projectile:'arrow'})
        else if (mainHand === 'staff') assert.deepEqual(attack,{kind:'ranged',animation:'casting',projectile:'amethyst'})
        else assert.deepEqual(attack,{kind:'melee',animation:'swing'})
      }
    }
  }
  assert.equal(battleAppearance('unknown',{mainHand:'bow'}).dye,null)
})

test('each ranged presentation has a complete clip and a projectile that meets the combat clock', () => {
  for (const entry of Object.values(WEAPON_ATTACKS)) {
    if (entry.kind !== 'ranged') continue
    const {sheet} = rangedClips[entry.animation]
    const art = projectiles[entry.projectile]
    assert.equal(art.releaseMs + art.travelMs, CONTACT_MS)
    assert.equal(sheet.attack.durationMs, ATTACK_MS)
    assert.ok(art.layers.length && art.impactFrame < art.frames)
    assert.equal(sheet.idle.pivot.y, sheet.attack.pivot.y)
    for (const clip of [sheet.idle, sheet.attack]) {
      assert.equal(clip.frameMs.reduce((a,b) => a+b), clip.durationMs)
      assert(clip.pivot.x > 0 && clip.pivot.x < clip.cell)
    }
  }
})

test('the forge composes independent hands or one two-handed rig across all melee clips', () => {
  for (const mainHand of ['dagger', 'sword']) {
    for (const [offHand, layer] of [[null,'empty'], ['shield','shield'], ['sword','offSword'], ['dagger','offDagger']]) {
      const guard = weaponLayers({ mainHand, offHand })
      assert.deepEqual(guard, ['rear', 'body', layer, mainHand])
      const dual = offHand === 'sword' || offHand === 'dagger'
      for (const clip of ['attack', 'bridge', 'idle', 'walk']) {
        const slash = dual && (clip === 'attack' || clip === 'bridge')
        assert.deepEqual(weaponPages(guard, clip), [slash ? 'dual' : 'rear', 'body', layer, mainHand])
      }
    }
  }
  assert.deepEqual(weaponLayers({mainHand:'staff', offHand:'staff'}), [])
  assert.deepEqual(weaponLayers({mainHand: 'axe', offHand: 'shield'}), ['support', 'body', 'axe'])
  assert.deepEqual(weaponLayers({mainHand:'bow', offHand:'bow'}), [])
  const folder = new URL('../src/assets/hero/forge/', import.meta.url)
  assert(existsSync(new URL('guards.webp', folder)))
  for (const clip of ['idle', 'attack', 'walk', 'bridge']) {
    if (clip === 'attack' || clip === 'bridge') assert(existsSync(new URL(clip + '-dual.webp', folder)))
    for (const layer of Object.keys(guardSlots)) {
      const file = clip + '-' + layer + '.webp'
      assert(existsSync(new URL(file, folder)), file)
    }
  }
})
