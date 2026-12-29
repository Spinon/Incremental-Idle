import assert from 'node:assert/strict'

export const matrix = [false, true].flatMap(mobile => ['pt', 'en'].map(lang => ({
  mobile, lang, en: lang === 'en',
  options: {
    viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 850 },
    locale: lang === 'en' ? 'en-US' : 'pt-BR',
    reducedMotion: mobile ? 'reduce' : 'no-preference', serviceWorkers: 'block',
    isMobile: mobile, hasTouch: mobile,
  },
})))

export async function focused(locator) {
  assert.ok(await locator.evaluate(el => el === document.activeElement), 'Expected focus: ' + locator)
}

export async function checkDialog(page, name) {
  const modal = page.getByRole('dialog', { name, exact: true })
  await modal.waitFor()
  assert.ok(await modal.evaluate(el => {
    const rect = el.getBoundingClientRect()
    return el.matches(':modal') && el.contains(document.activeElement)
      && document.getElementById(el.getAttribute('aria-describedby'))?.textContent.trim()
      && el.scrollWidth <= el.clientWidth && rect.left >= 0 && rect.right <= innerWidth
      && rect.top >= 0 && rect.bottom <= innerHeight
  }), name)
  return modal
}

export async function cycle(page, first, last) {
  await focused(first)
  await page.keyboard.press('Shift+Tab')
  await focused(last)
  await page.keyboard.press('Tab')
  await focused(first)
}
