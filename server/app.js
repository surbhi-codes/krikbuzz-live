import express from 'express'
import { createServer } from 'node:http'
import { openStore } from './store.js'
import { recap } from './cricket.js'
import { installRoutes } from './routes.js'
import { fail } from './auth.js'
import { hub, parseCursor } from './hub.js'
import { createAI } from './ai.js'
import { createPush } from './push.js'

export async function createApp({
  env = {},
  file = ':memory:',
  interval = 0,
  seed = false,
  ai
} = {}) {
  const store = openStore(file, seed)
  const { sql } = store
  ai ??= createAI(env.AI_BASE_URL, env.AI_MODEL, env.AI_API_KEY, Number(env.AI_TIMEOUT_MS) || 6500)
  const app = express()
  const server = createServer(app)
  const room = hub(server, store)
  const push = createPush(sql, env)
  let closed = false
  function tick(outcome) {
    const ball = store.tick(outcome)
    const finished = ball.inningsEnd ? store.state : null
    room.broadcast({ ...ball, state: store.state })
    if (ball.wicket) push.notify(ball).catch(() => console.warn('Push unavailable'))
    if (ball.overComplete || ball.inningsEnd)
      room.broadcast({ type: 'leaderboard', leaderboard: store.board() })
    // The event has already been sent. A later patch only changes the line of text.
    if (ai.status().configured)
      setImmediate(async () => {
        if (closed) return
        const commentary = await ai.comment(ball)
        if (commentary && !closed) {
          sql("UPDATE balls SET commentary=?,source='model' WHERE match='demo' AND seq=?").run(
            commentary,
            ball.seq
          )
          room.broadcast({ type: 'commentary', seq: ball.seq, commentary, source: 'model' })
        }
        if (finished && !closed) {
          const focus = await ai.summary(finished)
          if (focus && !closed) {
            const summary = { ...recap(finished, focus), source: 'model' }
            if (store.saveRecap(summary)) room.broadcast({ type: 'recap', recap: summary })
          }
        }
      })
    return ball
  }
  app.disable('x-powered-by')
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff')
    res.set(
      'Content-Security-Policy',
      "default-src 'self'; connect-src 'self' ws: wss:; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'"
    )
    if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store')
    next()
  })
  app.use(express.json({ limit: '8kb' }))
  app.get('/api/health', (req, res) =>
    res.set('X-Match-Time', String(Date.now())).json({ status: 'ok' })
  )
  const api = express.Router({ mergeParams: true })
  await installRoutes({ app, api, env, store, ai, tick, room, push })
  app.use(
    '/api/matches/:id',
    (req, res, next) => (req.params.id === 'demo' ? next() : fail(res, 404, 'Unknown match.')),
    api
  )
  api.get('/balls', (req, res) => {
    const since = parseCursor(req.query.since)
    if (since === null) return fail(res, 400, 'Invalid sequence number.')
    // Stream long histories in pages up to a fixed watermark.
    const end = store.state.seq
    let cursor = since
    res.type('json').write('{"balls":[')
    function page() {
      if (res.destroyed) return
      if (cursor >= end) return res.end(']}')
      const rows = store.balls(cursor, Math.min(256, end - cursor))
      const chunk = (cursor === since ? '' : ',') + rows.map((b) => JSON.stringify(b)).join(',')
      cursor = rows.at(-1).seq
      if (res.write(chunk)) setImmediate(page)
      else res.once('drain', page)
    }
    page()
  })
  app.use('/api', (req, res) => fail(res, 404, 'Unknown endpoint.'))
  app.use(express.static('dist'))
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err)
    if (err.status && err.status < 500) return fail(res, err.status, 'Invalid request.')
    console.error(err.message)
    fail(res, 500, 'Something went wrong. Try again.')
  })
  const clock = interval ? setInterval(() => tick(), interval) : null
  return {
    server,
    tick,
    store,
    close: () =>
      new Promise((resolve) => {
        closed = true
        ai.stop?.()
        clearInterval(clock)
        room.close()
        server.close(() => {
          store.db.close()
          resolve()
        })
      })
  }
}
