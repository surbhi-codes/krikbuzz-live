import { Buffer } from 'node:buffer'
import { buildPushPayload } from '@block65/webcrypto-web-push'

// Push endpoints are capabilities. Never log them, list them publicly or follow redirects.
const providers =
  /^(?:fcm\.googleapis\.com|(?:[a-z0-9-]+\.)*push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)*push\.apple\.com|(?:[a-z0-9-]+\.)+notify\.(?:windows|microsoft)\.com)$/
async function valid({ endpoint, keys } = {}) {
  try {
    if (typeof endpoint !== 'string' || endpoint.length > 2048) return false
    const url = new URL(endpoint)
    if (
      url.protocol !== 'https:' ||
      url.port ||
      url.username ||
      url.password ||
      url.hash ||
      !providers.test(url.hostname) ||
      url.pathname === '/'
    )
      return false
    if (
      typeof keys?.auth !== 'string' ||
      typeof keys.p256dh !== 'string' ||
      !/^[\w-]{22}$/.test(keys.auth) ||
      !/^B[\w-]{86}$/.test(keys.p256dh)
    )
      return false
    await crypto.subtle.importKey(
      'raw',
      Buffer.from(keys.p256dh, 'base64url'),
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      []
    )
    return true
  } catch {
    return false
  }
}
export function createPush(sql, env, send = fetch) {
  const key = env.VAPID_PRIVATE_KEY ? JSON.parse(env.VAPID_PRIVATE_KEY) : null
  const publicKey = key
    ? Buffer.concat([
        Buffer.from([4]),
        Buffer.from(key.x, 'base64url'),
        Buffer.from(key.y, 'base64url')
      ]).toString('base64url')
    : null
  const adminContact = env.VAPID_CONTACT || 'https://krikbuzz-live.matchdesk-42156e.workers.dev/'
  const remove = (endpoint, auth) =>
    sql('DELETE FROM push_subscriptions WHERE endpoint=? AND auth=?').run(endpoint, auth)
  const cleanup = () => sql('DELETE FROM push_subscriptions WHERE expires<=?').run(Date.now())
  async function update(sub, enable) {
    if (!sub || !(await valid(sub))) return { status: 400, error: 'Invalid push subscription.' }
    const {
      endpoint,
      keys: { auth, p256dh }
    } = sub
    if (!enable) {
      remove(endpoint, auth)
      return { expires: 0 }
    }
    if (!key) return { status: 503, error: 'Background alerts unavailable.' }
    cleanup()
    // Leave room for other outbound requests on the free deployment.
    if (sql('SELECT count(*) AS n FROM push_subscriptions WHERE endpoint<>?').get(endpoint).n >= 40)
      return { status: 429, error: 'Background alerts are full. Try again later.' }
    const expires = Date.now() + 600000
    sql(
      'INSERT INTO push_subscriptions VALUES(?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET expires=excluded.expires WHERE auth=excluded.auth AND p256dh=excluded.p256dh'
    ).run(endpoint, auth, p256dh, expires)
    return { expires }
  }
  async function notify(ball) {
    if (!key || !ball.wicket) return
    cleanup()
    const pending = sql('SELECT * FROM push_subscriptions').all()
    const payload = {
      title: 'Wicket · ' + ball.batting + ' ' + ball.score.runs + '/' + ball.score.wickets,
      body: ball.commentary,
      seq: ball.seq
    }
    async function deliver() {
      while (pending.length) {
        const { endpoint, p256dh, auth } = pending.pop()
        try {
          const request = await buildPushPayload(
            { data: JSON.stringify(payload), options: { ttl: 45 } },
            { endpoint, keys: { p256dh, auth } },
            { subject: adminContact, publicKey, privateKey: key.d }
          )
          const headers = new Headers(request.headers)
          headers.set('TTL', '45')
          headers.set('Urgency', 'high')
          const response = await send(endpoint, {
            method: 'POST',
            headers,
            body: request.body,
            // Workers supports manual on this compatibility date. Treat 3xx as a failed send.
            redirect: 'manual',
            signal: AbortSignal.timeout(5000)
          })
          if ([404, 410].includes(response.status)) remove(endpoint, auth)
          else if (!response.ok) console.warn('Push provider status', response.status)
          await response.body?.cancel()
        } catch {
          console.warn('Wicket push failed')
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, pending.length) }, deliver))
  }
  return { publicKey, update, notify }
}
