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
    assert.deepEqual(sheet.idle.pivot, sheet.attack.pivot)
  }
})
