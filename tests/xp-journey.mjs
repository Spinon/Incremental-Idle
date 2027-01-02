// node tests/xp-journey.mjs [coefficient] [seeds] [hours]
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const k = Number(process.argv[2] ?? 12)
const count = Number(process.argv[3] ?? 12)
const hours = Number(process.argv[4] ?? 24)
assert.ok([0, 6, 12, 18].includes(k) && Number.isInteger(count) && count > 0)
assert.ok(Number.isInteger(hours) && hours > 0 && hours <= 24)
const server = await createServer({
  envFile: false, configLoader: 'runner', cacheDir: '.qa/journey-' + k, logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, hmr: false, ws: false, watch: null },
  plugins: [{ name: 'curve-experiment', enforce: 'pre', transform(code, id) {
    if (!id.replaceAll('\\', '/').endsWith('/src/modules/hero/resources.ts')) return
    const field = 'const XP_GROWTH = 12'
    assert.ok(code.includes(field))
    return code.replace(field, 'const XP_GROWTH = ' + k)
  } }],
})
const browser = await chromium.launch()
try {
  await server.listen()
  const url = server.resolvedUrls.local[0]
  const page = await browser.newPage()
  await page.route('**/*', r => r.request().url().startsWith(url) ? r.continue() : r.abort())
  await page.route(url + 'fixture', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
  await page.goto(url + 'fixture')
  for (let seed = 1; seed <= count; seed++) {
    const run = () => page.evaluate(data => new Promise((resolve, reject) => {
      const worker = new Worker('/tests/xp-journey-worker.mjs?worker_file&type=module', { type: 'module' })
      worker.onerror = e => reject(Error(e.message))
      worker.onmessage = ({ data }) => {
        worker.terminate()
        if (data.error) reject(Error(data.error))
        else resolve(data)
      }
      worker.postMessage(data)
    }), { seed, hours })
    const result = await run()
    assert.equal(result.elapsed, hours * 3600000)
    assert.equal(result.followers, 3)
    if (seed === 1) assert.deepEqual(await run(), result)
    console.log(JSON.stringify({ k, ...result }))
  }
} finally { await browser.close(); await server.close() }
