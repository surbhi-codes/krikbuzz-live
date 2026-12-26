import { WebSocket } from 'ws'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createApp } from '../server/app.js'

const app = process.argv[2] ? null : await createApp({ interval: 2400, seed: true })
if (app) {
  app.server.listen(0, '127.0.0.1')
  await once(app.server, 'listening')
}
const base = process.argv[2] || 'http://127.0.0.1:' + app.server.address().port
const sockets = [],
  latencies = []
// At the instant the server stamped the response, our local time lay between
// the start and end of the request. Use a conservative bound, not half the RTT.
async function sampleClock() {
  let low = -Infinity,
    high = Infinity
  for (let i = 0; i < 6; i++) {
    const start = Date.now()
    const response = await fetch(base + '/api/health', { cache: 'no-store' })
    const end = Date.now()
    assert.deepEqual(await response.json(), { status: 'ok' })
    const stamp = Number(response.headers.get('X-Match-Time'))
    assert.ok(stamp > 0, 'Missing clock measurement')
    low = Math.max(low, start - stamp)
    high = Math.min(high, end - stamp)
  }
  assert.ok(low <= high, 'Unstable clock during calibration')
  return { low, high }
}
try {
  const before = await sampleClock()
  const { seq } = await fetch(base + '/api/matches/demo').then((r) => r.json())
  const clients = Array.from(
    { length: 50 },
    () =>
      new Promise((resolve, reject) => {
        const socket = new WebSocket(base.replace(/^http/, 'ws') + '/ws?matchId=demo&since=' + seq)
        sockets.push(socket)
        let last = seq
        const timeout = setTimeout(() => reject(Error('Client timed out')), 30000)
        socket.on('error', reject)
        socket.on('message', (data) => {
          const b = JSON.parse(data)
          if (b.type !== 'ball' || last >= seq + 5) return
          if (b.seq !== last + 1) return reject(Error('Sequence gap'))
          last = b.seq
          latencies.push(Date.now() - b.ts)
          if (last === seq + 5) {
            clearTimeout(timeout)
            resolve()
          }
        })
      })
  )
  await Promise.all(clients)
  const after = await sampleClock()
  const lower = Math.min(before.low, after.low),
    upper = Math.max(before.high, after.high)
  latencies.sort((a, b) => a - b)
  console.log({
    base,
    clients: 50,
    deliveries: latencies.length,
    raw_p95_ms: latencies[237],
    raw_max_ms: latencies.at(-1),
    clock_offset_range_ms: [lower, upper],
    max_delay_upper_bound_ms: latencies.at(-1) - lower
  })
  assert.equal(latencies.length, 250)
  assert.ok(
    latencies[0] >= lower && latencies.at(-1) - lower < 1000,
    'Check network latency and clock sync'
  )
} finally {
  for (const socket of sockets) socket.terminate()
  await app?.close()
}
