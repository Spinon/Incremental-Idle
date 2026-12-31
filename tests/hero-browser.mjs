import assert from 'node:assert/strict'

// Measure the actual painted pixels, not the transparent sprite boxes.
async function checkGround(page, mini = false) {
  // The arena mounts before the two async atlases have painted. A pose
  // label alone can still refer to an empty canvas on a cold cache.
  const panel = page.locator(mini ? '.mini-arena' : '.ii-arena')
  await panel.locator('[aria-label="Hero"] canvas[data-main=staff][data-pose]').waitFor()
  await page.waitForFunction(mini => {
    const arena = document.querySelector(mini ? '.mini-arena' : '.ii-arena')
    return ['[aria-label="Hero"] canvas', mini ? '.mini-enemy canvas' : '.ii-enemy .ii-unit canvas'].every(selector => {
      const canvas = arena?.querySelector(selector)
      return canvas?.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
        .some((value, i) => i % 4 === 3 && value > 120)
    })
  }, mini)
  const errors = await page.evaluate(async mini => {
    const arena = document.querySelector(mini ? '.mini-arena' : '.ii-arena')
    const bounds = arena.getBoundingClientRect()
    const floor = bounds.top + arena.clientTop + arena.clientHeight * 220 / 256
    const hero = arena.querySelector('[aria-label="Hero"] > :first-child')
    const enemy = arena.querySelector(mini ? '.mini-enemy [aria-label] > :first-child'
      : '.ii-enemy .ii-unit [aria-label] > :first-child')
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 128
    const ctx = canvas.getContext('2d')
    const errors = []
    for (const sprite of [hero, enemy]) {
      const style = getComputedStyle(sprite)
      ctx.clearRect(0, 0, 128, 128)
      if (sprite instanceof HTMLCanvasElement && sprite.dataset.pose) {
        ctx.drawImage(sprite, 0, 0, 128, 128)
      } else {
        const image = new Image()
        image.src = sprite.src || style.backgroundImage.slice(5, -2)
        await image.decode()
        const cell = sprite === hero ? image.width : 128
        const row = Math.round((image.height - cell) * parseFloat(style.backgroundPositionY) / 100)
        ctx.drawImage(image, 0, row, cell, cell, 0, 0, 128, 128)
      }
      const pixels = ctx.getImageData(0, 0, 128, 128).data
      const r = sprite.getBoundingClientRect()
      for (let y = 127; y >= 0; y--) {
        let solid = 0
        for (let x = 0; x < 128; x++) if (pixels[(128 * y + x) * 4 + 3] > 120) solid++
        if (solid < 2) continue
        errors.push(Math.abs(floor - (r.top + (y + 1) * r.height / 128)))
        break
      }
    }
    return errors
  }, mini)
  assert.equal(errors.length, 2)
  assert.ok(Math.max(...errors) <= 1.5, 'sprites off the grass by ' + errors.join(', ') + ' px')
}

export async function testHero(page, url) {
  await page.addInitScript(() => {
    if (localStorage['incremental-idle-local-play']) return
    localStorage['incremental-idle-local-play'] = '1'
    const seed = (name, state) => {
      localStorage['incremental-idle-' + name] = JSON.stringify({ version: 2, state })
    }
    seed('hero', {
      level: 10, xp: 0, xpToNext: 6326, gold: 1111, freePoints: 0, attributes: { forca: 4 },
      stamina: 180, mana: 200, attributeRefundCredits: 1,
    })
    seed('battle', { speed: 0 })
    seed('inventory', {
      equipment: { head: { id: 'fixture', rarity: 'unique', stats: {}, attrBonus: { sabedoria: 4, vitalidade: 5 } } },
      equippedWeapons: { mainHand: 'staff', offHand: 'staff' },
    })
    seed('spells', {
      earnedWordIds: ['ignis', 'sagitta'], craftedSpellIds: ['ignis_sagitta'],
      spellSlots: ['ignis_sagitta', null, null, null, null, null],
    })
  })
  const hero = () => page.evaluate(() => JSON.parse(localStorage['incremental-idle-hero']).state)
  const refund = price => page.getByTitle('Recuperar ponto de Força por ' + price + ' de ouro', { exact: true })
  const openSheet = async () => {
    await page.locator('#ii-open-hero').click()
    await page.locator('#ii-hero-sheet:modal').waitFor()
    assert.equal(await page.locator('.ih-compact button[title^="Recuperar ponto"]').count(), 0)
  }
  await page.goto(url)
  await page.locator('.ii-arena').waitFor()
  await checkGround(page)
  await openSheet()
  await page.getByTitle('Recuperar ponto de Força usando um crédito').click()
  await refund(290).click()
  const first = await hero()
  assert.equal(first.paidRefunds, 1)
  assert.equal(first.attributeRefundCredits, 0)
  assert.equal(first.gold, 821)
  assert.equal(first.mana, 200)
  assert.equal(first.stamina, 180)
  await page.evaluate(async () => {
    const { useHeroStore } = await import('/src/store/heroStore.ts')
    useHeroStore.getState().applyPreset('explorer')
  })
  await page.reload()
  await openSheet()
  await refund(363).click()
  await refund(458).click()
  const batch = await hero()
  assert.equal(batch.gold, 0)
  assert.equal(batch.paidRefunds, 3)
  assert.equal(batch.attributes.forca, 0)
  await page.evaluate(async () => {
    const { useHeroStore } = await import('/src/store/heroStore.ts')
    useHeroStore.getState().gainXp(6326, 1)
    useHeroStore.getState().spendPoint('forca')
  })
  await refund(315).waitFor()
  assert.equal(await refund(315).isDisabled(), true)
  assert.equal((await hero()).paidRefunds, 0)
  assert.equal((await hero()).level, 11)
  await page.reload()
  await openSheet()
  await refund(315).waitFor()
  await page.keyboard.press('Escape')
  assert.equal((await hero()).paidRefunds, 0)
  await page.evaluate(async () => {
    const { useHeroStore } = await import('/src/store/heroStore.ts')
    useHeroStore.setState({ mana: 12 })
  })
  const cast = page.locator('button[title^="[5] "][title*="12 mana"]')
  await cast.first().waitFor()
  const glyph = await cast.first().locator('.sb-spell-icon').evaluate(el => el.outerHTML)
  assert.equal(await cast.first().isEnabled(), true)
  await page.evaluate(async () => {
    const { useHeroStore: hero } = await import('/src/store/heroStore.ts')
    hero.setState({ attributes: { ...hero.getState().attributes, inteligencia: 25 }, mana: 6 })
  })
  const efficient = page.locator('button[title^="[5] "][title*="6 mana"]')
  await efficient.first().waitFor()
  assert.equal(await efficient.first().isEnabled(), true)
  await page.evaluate(async () => {
    const { useUIStore } = await import('/src/store/uiStore.ts')
    useUIStore.getState().setActiveTab('spells')
  })
  await page.getByRole('button', { name: 'Magias (1)', exact: true }).click()
  await page.getByText('6 Mana', { exact: true }).waitFor()
  await page.evaluate(async () => {
    const { useUIStore } = await import('/src/store/uiStore.ts')
    useUIStore.getState().setActiveTab('party')
  })
  await page.getByTitle('Fechar mini player', { exact: true }).first().waitFor()
  await page.locator('button').filter({ hasText: /^Magias$/ }).filter({ visible: true }).last().click()
  assert.equal(await page.locator('#battle-panel').count(), 0)
  const miniSpell = page.locator('#mini-battle-player').locator(efficient)
  await miniSpell.waitFor()
  await checkGround(page, true)
  assert.equal(await miniSpell.locator('.sb-spell-icon').evaluate(el => el.outerHTML), glyph)
  assert.equal(await miniSpell.isEnabled(), true)
  await miniSpell.click()
  assert.equal((await hero()).mana, 0)
  assert.equal(await miniSpell.isDisabled(), true)
  assert.match(await miniSpell.getAttribute('title'), /3 rest\./)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(async () => {
    const { useUIStore } = await import('/src/store/uiStore.ts')
    const { useSettingsStore } = await import('/src/store/settingsStore.ts')
    useSettingsStore.setState({ lang: 'en' })
    useUIStore.getState().setActiveTab('battle')
  })
  await openSheet()
  await page.getByTitle('Refund Strength for 315 gold', { exact: true }).waitFor()
  await page.keyboard.press('Escape')
  const arenaSpell = page.locator('#battle-panel').locator(efficient)
  await checkGround(page)
  assert.equal(await arenaSpell.isDisabled(), true)
  assert.match(await arenaSpell.getAttribute('title'), /3 left/)
  await page.locator('#hero-panel [title*="Party:"][title*="Weapons:"]').first().waitFor()
  assert.ok(await page.locator('#hero-panel').evaluate(el => el.scrollWidth <= el.clientWidth))
  await page.evaluate(async () => {
    const { useUIStore } = await import('/src/store/uiStore.ts')
    useUIStore.getState().setActiveTab('spells')
  })
  await page.getByRole('button', { name: 'Spells (1)', exact: true }).click()
  const manaLabel = page.getByText('6 Mana', { exact: true })
  await manaLabel.waitFor()
  assert.ok(await manaLabel.evaluate(el => el.getBoundingClientRect().right <= innerWidth))
  console.log('PASS: legacy refund, credits, paid progression across reload, level reset, caps and staff in both players')
}
