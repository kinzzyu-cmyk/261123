import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'

const require = createRequire(import.meta.url)
const playwright = require(resolve(process.env.FIT_QA_PLAYWRIGHT ?? 'test-artifacts/qa-tools/node_modules/playwright'))
const url = new URL(process.argv[2] ?? 'http://127.0.0.1:4177/')
assert.equal(url.origin, 'http://127.0.0.1:' + url.port)
url.searchParams.set('demo', '1')
url.hash = 'brief'

let failures = 0
const supported = ['chromium', 'firefox', 'webkit']
const engines = process.argv.length > 3 ? process.argv.slice(3) : supported
assert.ok(engines.every(engine => supported.includes(engine)))
for (const engine of engines) {
  let browser
  try {
    browser = await playwright[engine].launch()
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
    await page.route('**/*', route => new URL(route.request().url()).origin === url.origin ? route.continue() : route.abort())
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(url.href)
    await page.locator('[data-action="select-scenario:interview"]').tap()
    assert.equal(await page.locator('[data-action="select-scenario:interview"]').getAttribute('aria-pressed'), 'true')
    const chip = page.locator('[data-multi-path="brief.impression"][value="단정함"] + span')
    await chip.tap()
    assert.equal(await page.locator('[data-multi-path="brief.impression"][value="단정함"]').isChecked(), true)
    await chip.tap()
    assert.equal(await page.locator('[data-multi-path="brief.impression"][value="단정함"]').isChecked(), false)
    await page.locator('#steps a[href="#first-fit"]').click()
    await page.locator('[data-action="save-first-fit"]').click()
    await page.locator('#steps a[href="#recommendation"]').click()
    await page.locator('[data-action="generate"]').click()
    assert.equal(await page.locator('.look-grid .look').count(), 3)
    for (const width of [320, 360, 375, 390, 414, 768, 834, 1024, 1440]) {
      await page.setViewportSize({ width, height: 844 })
      for (const step of ['home', 'brief', 'first-fit', 'recommendation', 'lab', 'studio', 'review', 'board']) {
        if (width <= 820) await page.locator('#menu').click()
        await page.locator('#navigation a[href="#' + step + '"]').click()
        await page.locator('main[data-route="' + step + '"]').waitFor()
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, engine + ' ' + width + ' ' + step)
      }
    }
    assert.deepEqual(errors, [])
    console.log('통과 · ' + engine + ' ' + browser.version() + ' · 터치 선택, 8단계, 320–1440px')
  } catch (error) {
    failures++
    console.error(engine + ' · ' + error.message)
  } finally {
    await browser?.close()
  }
}
if (failures) process.exitCode = 1
