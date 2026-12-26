import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, createECDH, randomBytes } from 'node:crypto'
import { openStore } from '../server/store.js'
import { createPush } from '../server/push.js'

function fixture(t, send) {
  const store = openStore(':memory:')
  t.after(() => store.db.close())
  const key = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({
    format: 'jwk'
  })
  const push = createPush(store.sql, { VAPID_PRIVATE_KEY: JSON.stringify(key) }, send)
  const sub = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/example',
    keys: {
      p256dh: createECDH('prime256v1').generateKeys().toString('base64url'),
      auth: randomBytes(16).toString('base64url')
    }
  }
  return { push, sub, store }
}
test('deliver an encrypted wicket once per device and drop stale subscriptions', async (t) => {
  const requests = []
  const { push, sub, store } = fixture(t, async (url, options) => {
    requests.push({ url, ...options })
    return new Response(null, { status: 410 })
  })
  assert.equal(push.publicKey.length, 87)
  for (let i = 0; i < 2; i++) assert.ok((await push.update(sub, true)).expires > Date.now())
  await push.notify(store.tick('4'))
  assert.equal(requests.length, 0)
  await push.notify(store.tick('W'))
  await push.notify(store.tick('W'))
  assert.equal(requests.length, 1)
  const req = requests[0]
  assert.equal(req.url, sub.endpoint)
  assert.equal(req.redirect, 'manual')
  assert.equal(req.headers.get('content-encoding'), 'aes128gcm')
  assert.match(req.headers.get('authorization'), /^vapid /i)
  assert.ok(Buffer.from(req.body).length > 100)
  assert.ok(!Buffer.from(req.body).includes('Wicket'))
})
test('reject off-provider endpoints and malformed keys, honour unsubscribe and expiry', async (t) => {
  let sent = 0
  const { push, sub, store } = fixture(t, async () => {
    sent++
    return new Response()
  })
  for (const endpoint of [
    'http://fcm.googleapis.com/test',
    'https://fcm.googleapis.com.evil.test/x',
    'https://127.0.0.1/test',
    'https://web.push.apple.com:8080/test'
  ]) {
    assert.equal((await push.update({ ...sub, endpoint }, true)).status, 400)
  }
  assert.equal((await push.update({ ...sub, keys: {} }, true)).status, 400)
  await push.update(sub, true)
  await push.update(sub, false)
  await push.notify(store.tick('W'))
  await push.update(sub, true)
  store.sql('UPDATE push_subscriptions SET expires=1').run()
  await push.notify(store.tick('W'))
  assert.equal(sent, 0)
})
