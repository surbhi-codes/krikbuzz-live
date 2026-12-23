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
try {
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
  latencies.sort((a, b) => a - b)
  console.log({
    base,
    clients: 50,
    deliveries: latencies.length,
    p95_ms: latencies[237],
    max_ms: latencies.at(-1)
  })
  assert.equal(latencies.length, 250)
  assert.ok(latencies[0] >= 0 && latencies.at(-1) < 1000, 'Check latency and clock sync')
} finally {
  for (const socket of sockets) socket.terminate()
  await app?.close()
}
