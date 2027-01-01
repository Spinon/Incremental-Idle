// The route has already changed. Await the actual lazy module before advancing
// Suspense's reveal timer, keeping the same simulated time on slow CI runners.
export async function revealWithPausedClock(page, locator, component, ms = 500) {
  await page.evaluate(async path => { await import(path) }, '/src/components/' + component + '.tsx')
  await page.clock.runFor(ms)
  await locator.waitFor()
}
