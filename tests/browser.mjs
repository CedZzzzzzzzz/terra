// Exercise the built site. Keep browser tooling separate from the application.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { preview } from 'vite'

const { chromium } = createRequire(import.meta.url)(process.env.TERRA_PLAYWRIGHT || 'playwright-core')
const site = await preview({ preview: { host: '127.0.0.1', port: 4188 } })
const url = site.resolvedUrls.local[0]
const browser = await chromium.launch({ executablePath: process.env.TERRA_BROWSER, args: ['--enable-gpu'] })
const errors = []
async function open(reduced = true) {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 768 },
    reducedMotion: reduced ? 'reduce' : 'no-preference',
    hasTouch: true,
  })
  page.on('pageerror', error => errors.push(error.message))
  return page
}

async function startup() {
  const page = await open()
  let attempts = 0
  await page.route('**/atlas.json.gz', route => ++attempts <= 2 ? route.abort() : route.continue())
  await page.goto(url)
  for (let i = 0; i < 2; i++) {
    await page.waitForSelector('body.ready #retry')
    await page.click('#in')
    await page.click('#retry')
  }
  await page.waitForSelector('#find')
  assert.equal(attempts, 3)
  await page.click('#reset')
  await page.waitForSelector('#showcase')
  assert.equal(await page.isVisible('#amihan'), true)
  await page.close()

  const maps = await open()
  await maps.route('**/maps/day.webp', route => route.abort(), { times: 1 })
  await maps.goto(url)
  await maps.waitForSelector('#retry')
  assert.match(await maps.innerText('#status'), /maps/i)
  await maps.click('#retry')
  await maps.waitForSelector('#amihan')
  await maps.close()

  const denied = await open()
  await denied.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null })
  await denied.goto(url)
  await denied.waitForSelector('#retry')
  assert.match(await denied.innerText('#status'), /WebGL 2/)
  await denied.close()
}

async function retryIsland(cancelled, shared, success) {
  const page = await open()
  let requests = 0
  const first = Promise.withResolvers()
  await page.route('**/island/bark.webp', route => {
    if (++requests === 1) return first.resolve(route)
    if (!cancelled && requests === 2) return route.abort()
    return route.continue()
  })
  await page.goto(url)
  await page.click('#amihan')
  const bark = await first.promise
  if (cancelled) await page.click('#cancel')
  if (shared) await page.click('#visit')
  if (success) await bark.continue()
  else {
    const failed = page.waitForEvent('requestfailed', request => request.url().endsWith('/bark.webp'))
    await bark.abort()
    await failed
  }
  if (!cancelled) {
    for (let i = 0; i < 2; i++) {
      await page.getByText(/Island unavailable/).waitFor()
      await page.click('#cancel')
      await page.click('#visit')
    }
  } else if (!shared) await page.click('#visit')
  await page.waitForSelector('#walk')
  assert.equal(requests, success ? 1 : cancelled ? 2 : 3)
  if (!cancelled) {
    assert.equal(await page.evaluate(() => document.activeElement.id), 'leave')
    await page.keyboard.press('Space')
    await page.waitForSelector('#visit')
  }
  if (shared) {
    await page.route('**/walk-*.js', route => route.abort(), { times: 1 })
    await page.click('#walk')
    await page.getByText('Retry walking mode').click()
    await page.waitForSelector('#steps')
    await page.keyboard.press('p')
    await page.click('#aerial')
    assert.equal(await page.innerText('#walk'), 'Explore on Foot')
    assert.equal(await page.locator('#walk svg').count(), 1)
  }
  await page.close()
}

async function pausedResize() {
  const page = await open(false)
  await page.goto(url)
  await page.click('#showcase')
  await page.focus('#film-sound')
  await page.keyboard.press('Space')
  await page.waitForSelector('#film-sound[aria-pressed=true]')
  assert.equal(await page.innerText('#cinema-pause'), 'Pause')
  await page.click('#cinema-pause')
  await page.setViewportSize({ width: 1030, height: 620 })
  await page.waitForFunction(() => document.querySelector('canvas').width === 1030)
  // The centre of the canvas should contain the globe, even before Resume.
  const frame = await page.screenshot({ clip: { x: 525, y: 180, width: 270, height: 250 } })
  assert.ok(frame.length > 10000, 'Paused globe disappeared on resize')
  assert.equal(await page.innerText('#cinema-pause'), 'Resume')
  await page.close()
}

async function markers() {
  const page = await open()
  await page.goto(url)
  await page.waitForSelector('#find')
  for (const place of ['International Falls', 'Nicosia', 'Jerusalem', 'Suva', 'Manila',
    'Fiji', 'Antarctica', 'Lesotho', 'Singapore', 'Maldives', 'Laredo']) {
    await page.keyboard.press('/')
    await page.fill('#query', place)
    await page.keyboard.press('Enter')
    await page.waitForFunction(name => document.querySelector('#place').textContent === name, place)
    await page.waitForSelector('#marker')
    const before = await page.innerText('#location')
    const box = await page.locator('#marker').boundingBox()
    const x = box.x + box.width / 2, y = box.y + box.height / 2
    await page.mouse.click(x, y)
    await page.waitForSelector('#marker')
    assert.equal(await page.innerText('#location'), before, place)
    await page.touchscreen.tap(x + 14, y)
    await page.waitForSelector('#marker')
    assert.equal(await page.innerText('#location'), before, place)
    if (place === 'Laredo') {
      await page.mouse.click(x - 26, y)
      assert.equal(await page.innerText('#place'), 'Mexico')
    }
  }
  await page.close()
}

async function slowSubdirectory() {
  // Exercise browser decompression, in addition to the raw gzip files above.
  const prefix = '/portfolio/'
  const nested = await preview({
    base: prefix,
    preview: { host: '127.0.0.1', port: 4189 },
    plugins: [{
      name: 'gzip-responses',
      configurePreviewServer(server) {
        for (const file of ['atlas.json.gz', 'island/relief.bin.gz']) {
          server.middlewares.use(prefix + file, (_, response) => {
            response.setHeader('Content-Encoding', 'gzip')
            response.end(readFileSync('dist/' + file))
          })
        }
      },
    }],
  })
  try {
    const page = await open()
    const network = await page.context().newCDPSession(page)
    await network.send('Network.enable')
    await network.send('Network.emulateNetworkConditions', {
      offline: false, latency: 80, downloadThroughput: 1250000, uploadThroughput: 1250000,
    })
    const requests = []
    page.on('request', request => requests.push(new URL(request.url()).pathname))
    await page.goto(nested.resolvedUrls.local[0])
    await page.waitForSelector('#amihan')
    assert.ok(!requests.some(path => path.includes('/island/')))
    await page.click('#amihan')
    await page.waitForSelector('#walk')
    assert.ok(requests.every(path => path.startsWith(prefix)))
    assert.ok(!requests.some(path => path.endsWith('day-8k.jpg')))
    await page.click('#leave')
    await page.waitForRequest('**/day-8k.jpg')
    await page.close()
  } finally {
    await nested.close()
  }
}

try {
  await slowSubdirectory()
  await markers()
  await pausedResize()
  await startup()
  await retryIsland(true, false, false)
  await retryIsland(true, false, true)
  await retryIsland(true, true, true)
  await retryIsland(false, false, false)
  assert.deepEqual(errors, [])
  console.log('Browser regressions passed')
} finally {
  await browser.close()
  await site.close()
}
