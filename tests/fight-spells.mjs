import assert from 'node:assert/strict'

export async function testFightSpells(page, url) {
  await page.addInitScript(() => {
    localStorage['incremental-idle-local-play'] = '1'
    localStorage['incremental-idle-battle'] = JSON.stringify({ version: 2, state: { speed: 0 } })
  })
  await page.goto(url)
  await page.locator('#hero-panel').waitFor({ state: 'attached' })
  const result = await page.evaluate(async () => {
    const { useBattleStore: battle } = await import('/src/store/battleStore.ts')
    const { useHeroStore: hero } = await import('/src/store/heroStore.ts')
    const { useInventoryStore: inventory } = await import('/src/store/inventoryStore.ts')
    const { useSpellStore: spells, getSpellById } = await import('/src/store/spellStore.ts')
    const { getWeaponCombatProfile } = await import('/src/formulas/weapons.ts')
    const { spellCosts } = await import('/src/modules/hero/stats.ts')
    const { getHeroDerived } = await import('/src/lib/heroDerived.ts')
    hero.setState({ attributes: { ...hero.getState().attributes, inteligencia: 10 } })

    inventory.setState({ equippedWeapons: { mainHand: 'staff', offHand: 'staff' } })
    const { weaponProgress, equippedWeapons } = inventory.getState()
    const profile = getWeaponCombatProfile(weaponProgress, equippedWeapons)
    const ice = 'glacies_sagitta', heal = 'vitae_manus', drain = 'umbra_manus'
    const slow = 'glacies_manus', weaken = 'umbra_unda'
    const cost = (id, first) => spellCosts(getSpellById(id), profile, first, getHeroDerived())
    const { player, enemy, rollCombatRandom } = battle.getState()
    let rolls = 0
    function setup(ids, overrides = {}) {
      rolls = 0
      battle.setState({
        phase: 'attacking', winner: null, attacker: 'player', log: [],
        player: { ...player, hp: 65, maxHp: 100 },
        enemy: { ...enemy, hp: 10000, maxHp: 10000, atk: 100, atkSpeed: 2 },
        enemyStatuses: [], heroStatuses: [],
        rollCombatRandom: () => { rolls++; return 0 },
        ...overrides,
      })
      hero.setState({ mana: 100 })
      spells.setState({
        craftedSpellIds: ids, spellSlots: ids,
        autoSlots: ids.map(() => ({ enabled: true, hpThreshold: 0.7 })),
        cooldowns: {}, activeDebuff: null, activeBuffs: [],
      })
    }
    const turn = () => spells.getState().onBattleTurn()
    const cast = id => spells.getState().castSpell(id)
    function snapshot() {
      const { log, enemyStatuses, winner } = battle.getState()
      const { cooldowns, activeDebuff } = spells.getState()
      return { mana: hero.getState().mana, casts: log.length, cooldowns, winner,
        debuff: activeDebuff?.spellId ?? null, statuses: enemyStatuses.length, rolls }
    }
    function stats() {
      const { atk, atkSpeed } = battle.getState().enemy
      return [atk, atkSpeed, spells.getState().activeDebuff?.spellId ?? null]
    }

    setup([ice, heal, weaken, drain], { enemy: { ...enemy, hp: 1 } })
    turn()
    cast(heal)
    const lethal = snapshot()

    const stopped = [
      { phase: 'over', winner: 'player' }, { phase: 'over', winner: 'enemy' },
      { phase: 'empty' }, { winner: 'player' },
      { player: { ...player, hp: 0 } }, { enemy: { ...enemy, hp: 0 } },
    ].map(state => {
      setup([heal, ice], state)
      spells.setState({ cooldowns: { [ice]: 1, consumable_cd_test: 2 } })
      turn()
      cast(ice)
      return snapshot()
    })

    setup([heal, 'lux_unda'])
    turn()
    const healed = snapshot()

    setup([drain])
    const first = cost(drain, drain), second = cost(drain, ice)
    hero.setState({ mana: first.mana - 1 })
    turn()
    const denied = snapshot()
    hero.setState({ mana: first.mana })
    turn()
    const discounted = snapshot()
    setup([drain, heal])
    const affordable = cost(heal, drain)
    hero.setState({ mana: affordable.mana })
    turn()
    const fallback = snapshot()
    setup([ice, drain])
    hero.setState({ mana: second.mana })
    cast(drain)
    const full = snapshot()

    setup([slow, weaken])
    spells.setState({ autoSlots: [] })
    cast(slow)
    const slowed = stats()
    cast(weaken)
    const replaced = stats()
    const duration = spells.getState().activeDebuff.remaining
    for (let i = 0; i < duration; i++) turn()
    const expired = stats()
    cast(slow)
    const beforeSwap = stats()
    battle.setState({ enemy: { ...enemy, atk: 37, atkSpeed: 3 } })
    spells.getState().clearEnemyDebuff()
    turn()
    const swapped = stats()
    battle.setState({ rollCombatRandom })
    return { lethal, stopped, healed, denied, discounted, fallback, full, slowed, replaced, expired, beforeSwap, swapped,
      costs: { ice: cost(ice, ice), heal: cost(heal, heal), first, second, affordable } }
  })

  const { ice, heal, first, second, affordable } = result.costs
  const idle = { mana: 100, casts: 0, cooldowns: {}, winner: null, debuff: null, statuses: 0, rolls: 0 }
  assert.deepEqual(result.lethal, { ...idle, mana: 100 - ice.mana, casts: 1,
    cooldowns: { glacies_sagitta: ice.cooldown }, winner: 'player' })
  for (const [i, winner] of ['player', 'enemy', null, 'player', null, null].entries()) {
    assert.deepEqual(result.stopped[i], { ...idle, winner, cooldowns: { consumable_cd_test: 1 } })
  }
  assert.deepEqual(result.healed, { ...idle, mana: 100 - heal.mana, casts: 1,
    cooldowns: { vitae_manus: heal.cooldown }, rolls: 1 })
  assert.ok(first.mana < second.mana)
  assert.deepEqual(result.denied, { ...idle, mana: first.mana - 1 })
  assert.deepEqual(result.fallback, { ...idle, mana: 0, casts: 1,
    cooldowns: { vitae_manus: affordable.cooldown }, rolls: 1 })
  for (const [actual, cost] of [[result.discounted, first], [result.full, second]]) {
    assert.deepEqual(actual, { ...idle, mana: 0, casts: 1,
      cooldowns: { umbra_manus: cost.cooldown }, statuses: 1, rolls: 1 })
  }
  assert.deepEqual(result.slowed, [100, 1.44, 'glacies_manus'])
  assert.deepEqual(result.replaced, [72, 2, 'umbra_unda'])
  assert.deepEqual(result.expired, [100, 2, null])
  assert.deepEqual(result.beforeSwap, result.slowed)
  assert.deepEqual(result.swapped, [37, 3, null])
  console.log('PASS: spell costs, combat rolls, auto-cast stops, turn cooldowns and enemy debuff isolation')
}
