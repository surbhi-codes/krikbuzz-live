import express from 'express'
import { createServer } from 'node:http'
import { openStore } from './store.js'
import { nextPick, teams, buckets, recap } from './cricket.js'
import { auth, throttle, fail } from './auth.js'
import { hub, parseCursor } from './hub.js'
import { createAI } from './ai.js'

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
  let closed = false
  function tick(outcome) {
    const ball = store.tick(outcome)
    const finished = ball.inningsEnd ? store.state : null
    room.broadcast({ ...ball, state: store.state })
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
  app.get('/api/health', (req, res) => res.json({ status: 'ok' }))
  const required = await auth(app, sql, env)
  const match = () => ({
    id: 'demo',
    status: 'live',
    teams,
    format: 'T20',
    venue: 'Wankhede Stadium, Mumbai',
    ...store.state
  })
  app.get('/api/matches', (req, res) => res.json({ matches: [match()] }))
  const api = express.Router({ mergeParams: true })
  app.use(
    '/api/matches/:id',
    (req, res, next) => (req.params.id === 'demo' ? next() : fail(res, 404, 'Unknown match.')),
    api
  )
  api.get('/', (req, res) =>
    res.json({
      ...match(),
      balls: store.balls(Math.max(0, store.state.seq - 60)),
      chat: store.comments(),
      leaderboard: store.board(),
      ai: ai.status(),
      user: req.user || null
    })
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
  api.post('/simulate', required, (req, res) => {
    if (req.user.role !== 'admin') return fail(res, 403, 'Admin access required.')
    res.json(tick())
  })
  api.get('/predictions', required, (req, res) =>
    res.json({
      predictions: sql(
        "SELECT round,innings,over,bucket,points FROM predictions WHERE match='demo' AND userId=? ORDER BY round DESC,innings DESC,over DESC LIMIT 10"
      ).all(req.user.id)
    })
  )
  api.post('/predictions', required, (req, res) => {
    const { innings, over, bucket, round } = req.body || {}
    if (
      !buckets.includes(bucket) ||
      ![1, 2].includes(innings) ||
      !Number.isInteger(over) ||
      over < 1 ||
      over > 20
    )
      return fail(res, 400, 'Invalid prediction.')
    const pick = nextPick(store.state)
    if (
      pick.innings !== innings ||
      pick.over !== over ||
      (round !== undefined && round !== pick.round)
    )
      return fail(res, 409, 'Over locked. Predict the next open over.')
    const saved = sql("INSERT OR IGNORE INTO predictions VALUES(?,'demo',?,?,?,?,NULL)").run(
      req.user.id,
      pick.round,
      innings,
      over,
      bucket
    )
    if (!saved.changes) return fail(res, 409, 'You already predicted this over.')
    res.status(201).json({ ...pick, bucket, points: null })
  })
  api.get('/leaderboard', (req, res) => res.json({ leaderboard: store.board() }))
  api.get('/chat', (req, res) => res.json({ messages: store.comments() }))
  api.post('/chat', required, throttle(5, 10000), async (req, res) => {
    const text = req.body?.text
    if (typeof text !== 'string' || !text.trim() || text.length > 280)
      return fail(res, 400, 'Send 1–280 characters.')
    const result = await ai.moderate(text.trim())
    if (result === 'block') return fail(res, 422, 'Please keep the conversation respectful.')
    const ts = Date.now()
    const { lastInsertRowid: id } = sql(
      "INSERT INTO chat(match,userId,text,ts) VALUES('demo',?,?,?)"
    ).run(req.user.id, text.trim(), ts)
    const message = { id, name: req.user.name, text: text.trim(), ts }
    room.broadcast({ type: 'chat', message })
    res.status(201).json(message)
  })
  api.post('/ask', throttle(30, 60000), async (req, res) => {
    const question = req.body?.question
    if (typeof question !== 'string' || !question.trim() || question.length > 240)
      return fail(res, 400, 'Ask a question up to 240 characters.')
    res.json(await ai.ask(question, store.state))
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
