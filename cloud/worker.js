import { DurableObject } from 'cloudflare:workers'
import { createAI, lines } from '../server/ai.js'
import { recap } from '../server/cricket.js'
import { cloudStore } from './storage.js'
import { createPush } from '../server/push.js'
import { voiceHandler } from './voice.js'
import { cursorOf, makeRouter } from './routes.js'

// Leave scheduling headroom under the three-second delivery requirement.
const period = 1500
export default {
  fetch(request, env) {
    const url = new URL(request.url)
    if (url.protocol === 'http:' && url.hostname.endsWith('.workers.dev')) {
      url.protocol = 'https:'
      return Response.redirect(url.href, 308)
    }
    const { pathname } = url
    if (!pathname.startsWith('/api/') && pathname !== '/ws') return env.ASSETS.fetch(request)
    const id = env.MATCH.idFromName('demo')
    return env.MATCH.get(id).fetch(request)
  }
}

export class Match extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    this.live = new Set()
    this.choices = new Map()
    this.ai = createAI(null, env.AI_MODEL, null, 5000, env.AI)
    this.store = cloudStore(ctx.storage)
    this.push = createPush(this.store.sql, env)
    this.voice = voiceHandler(this.store.sql, env.AI)
    ctx.blockConcurrencyWhile(async () => {
      this.handle = await makeRouter({
        env,
        ai: this.ai,
        push: this.push,
        store: this.store,
        tick: () => this.tick(),
        room: this
      })
      if ((await ctx.storage.getAlarm()) === null) await ctx.storage.setAlarm(Date.now() + 12000)
      this.schedule()
    })
  }

  schedule() {
    clearTimeout(this.timer)
    const remaining = this.store.state.last.ts + period - Date.now()
    this.timer = setTimeout(() => this.advance(), Math.max(1, remaining))
  }

  advance() {
    // Timer and alarm may wake together. Only advance a delivery once.
    if (Date.now() - this.store.state.last.ts >= period) this.tick()
    this.schedule()
  }

  async alarm() {
    // Restore the timer after eviction without writing a new alarm every delivery.
    await this.ctx.storage.setAlarm(Date.now() + 12000)
    this.advance()
  }

  tick() {
    const now = Date.now()
    const b = this.store.tick(undefined, now, (ball) => {
      const cached = this.choices.get(ball.outcome)
      return cached?.expires > now ? cached.index : null
    })
    const s = this.store.state
    this.broadcast({ ...b, state: s })
    if (b.wicket)
      this.ctx.waitUntil(this.push.notify(b).catch(() => console.warn('Push unavailable')))
    if (b.overComplete || b.inningsEnd)
      this.broadcast({ type: 'leaderboard', leaderboard: this.store.board() })
    if (this.ai.status().configured) {
      if (b.source === 'rules' && !(this.choices.get(b.outcome)?.retry > now)) {
        this.choices.set(b.outcome, { retry: now + 60000 })
        this.ctx.waitUntil(this.selectLine(b))
      }
      if (b.inningsEnd) this.ctx.waitUntil(this.summarize(s))
    }
    return b
  }

  async selectLine(ball) {
    const commentary = await this.ai.comment(ball)
    if (!commentary) return
    const index = lines(ball).indexOf(commentary)
    if (index < 0) return
    // Cache a vetted template index, never a previous player's name or score.
    this.choices.set(ball.outcome, { index, expires: Date.now() + 15 * 60000 })
    this.store.patch(ball.seq, index)
    this.broadcast({ type: 'commentary', seq: ball.seq, commentary, source: 'model' })
  }

  async summarize(state) {
    const focus = await this.ai.summary(state)
    if (!focus) return
    const summary = { ...recap(state, focus), source: 'model' }
    if (this.store.saveRecap(summary)) this.broadcast({ type: 'recap', recap: summary })
  }

  broadcast(event) {
    const data = JSON.stringify(event)
    for (const socket of this.live) {
      try {
        socket.send(data)
      } catch {
        this.live.delete(socket)
      }
    }
  }

  async replay(socket, cursor) {
    while (socket.readyState === 1) {
      for (const ball of this.store.balls(cursor, 128)) {
        socket.send(JSON.stringify(ball))
        cursor = ball.seq
      }
      if (cursor === this.store.state.seq) {
        this.live.add(socket)
        socket.send(
          JSON.stringify({
            type: 'snapshot',
            state: this.store.state,
            chat: this.store.comments(),
            leaderboard: this.store.board()
          })
        )
        return
      }
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
  }

  connect(request, url) {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
      return new Response('Upgrade required', { status: 426 })
    const cursor = cursorOf(url)
    const [client, socket] = Object.values(new WebSocketPair())
    socket.accept()
    socket.addEventListener('close', () => this.live.delete(socket))
    socket.addEventListener('error', () => this.live.delete(socket))
    socket.addEventListener('message', () => socket.close(1008, 'Read-only channel'))
    if (
      url.searchParams.get('matchId') !== 'demo' ||
      cursor === null ||
      cursor > this.store.state.seq
    )
      socket.close(1008, 'Invalid match or cursor')
    else
      this.ctx.waitUntil(
        this.replay(socket, cursor).catch(() => {
          this.live.delete(socket)
          socket.close(1011, 'Reconnect')
        })
      )
    return new Response(null, { status: 101, webSocket: client })
  }

  async fetch(request) {
    const url = new URL(request.url)
    try {
      if (url.pathname === '/ws') return this.connect(request, url)
      if (url.pathname === '/api/matches/demo/voice' && request.method === 'POST')
        return await this.voice(request)
      return await this.handle(request, url)
    } catch (e) {
      console.error('Match request failed', e.message)
      return Response.json({ error: 'Match request failed.' }, { status: 500 })
    }
  }
}
