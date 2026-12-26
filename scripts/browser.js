import { chromium } from 'playwright'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { createApp } from '../server/app.js'
const app = await createApp({ seed: true })
app.server.listen(0, '127.0.0.1')
await once(app.server, 'listening')
const browser = await chromium.launch({
  channel: process.platform === 'win32' ? 'msedge' : undefined
})
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (err) => {
    console.error(err)
    errors.push(err.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text())
  })
  page.setDefaultTimeout(6000)
  await page.addInitScript(() => {
    window.SpeechRecognition = class {
      start() {
        setTimeout(() => {
          this.onresult({ results: [[{ transcript: 'Who is the top scorer?' }]] })
          this.onend()
        }, 30)
      }
      abort() {}
    }
  })
  await page.goto('http://127.0.0.1:' + app.server.address().port)
  await page.locator('.live.Live').waitFor()
  await page.evaluate(async () => {
    await document.fonts.ready
    await navigator.serviceWorker.ready
  })
  // Exercise the deployed service-worker handler without displaying a desktop notification.
  const [worker] = page.context().serviceWorkers()
  const notice = await worker.evaluate(async () => {
    const saved = self.registration.showNotification
    let received
    self.registration.showNotification = async (title, options) => {
      received = { title, tag: options.tag, body: options.body }
    }
    try {
      const event = new PushEvent('push', {
        data: JSON.stringify({ title: 'Wicket · IND 55/2', body: 'Bowled!', seq: 99 })
      })
      event.waitUntil = () => {}
      self.dispatchEvent(event)
      return received
    } finally {
      self.registration.showNotification = saved
    }
  })
  assert.deepEqual(notice, { title: 'Wicket · IND 55/2', body: 'Bowled!', tag: 'wicket-99' })
  const button = (name) => page.getByRole('button', { name, exact: true }).click()
  for (const width of [1440, 900, 390, 320]) {
    await page.setViewportSize({ width, height: width > 800 ? 950 : 844 })
    await page.screenshot({ path: '.cache/screen' + width + '.png' })
    assert.equal(await page.evaluate(() => document.body.scrollWidth), width)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await button('Predict')
  await page.locator('.choices button').nth(1).click()
  await button('Lock prediction')
  await button('New here? Create an account')
  await page.getByLabel('Display name').fill('A Fan')
  await page.getByLabel('Email').fill('viewer@example.com')
  await page.getByLabel('Password').fill('Test-only-demo')
  await button('Create account')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await button('Lock prediction')
  await page.getByText('Prediction locked').waitFor()
  await button('Chat')
  await page.getByLabel('Fan message').fill('Go India!')
  await button('Send message')
  await page.getByText('Go India!').waitFor()
  await button('Ask AI')
  await button('Voice question')
  await page.getByText(/You asked/).waitFor()
  await page.getByText(/Kohli leads/).waitFor()
  await button('Top scorer?')
  await page.getByText(/Kohli leads/).waitFor()
  await button('Match centre')
  app.tick('6')
  await page.getByText('India', { exact: true }).waitFor()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('score')).seq === 47)
  await page.context().setOffline(true)
  await page.reload()
  await page.locator('.live.Offline').waitFor()
  await button('Scorecard')
  assert.equal(await page.locator('table').count(), 2)
  app.tick('4')
  await page.context().setOffline(false)
  await page.locator('.live.Live').waitFor()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('score')).seq === 48)
  assert.deepEqual(errors, [])
  console.log('Browser flows passed, including offline scorecard and reconnection.')
} finally {
  await browser.close()
  await app.close()
}
