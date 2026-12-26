import { auth, throttle, fail } from './auth.js'
import { nextPick, teams, buckets } from './cricket.js'

// Route handlers are shared by Express and the Cloudflare match object.
export async function installRoutes({ app, api, env, store, ai, tick, room, push }) {
  const { sql } = store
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
  api.get('/push', (req, res) => res.json({ publicKey: push.publicKey }))
  for (const action of ['subscribe', 'unsubscribe']) {
    api.post('/push/' + action, throttle(10, 60000), async (req, res) => {
      if (!/^application\/json(?:;|$)/i.test(req.headers['content-type']))
        return fail(res, 415, 'Send JSON.')
      const result = await push.update(req.body, action === 'subscribe')
      if (result.error) return fail(res, result.status, result.error)
      res.json(result)
    })
  }
  api.get('/', (req, res) =>
    res.json({
      ...match(),
      balls: store.balls(Math.max(0, store.state.seq - 60)),
      chat: store.comments(),
      leaderboard: store.board(),
      ai: ai.status(),
      cloudVoice: Boolean(env.AI?.run),
      user: req.user || null
    })
  )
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
}
