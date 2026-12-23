import { WebSocketServer, WebSocket } from 'ws'
export function parseCursor(value) {
  if (value == null) return 0
  return typeof value === 'string' && /^\d+$/.test(value) && Number.isSafeInteger(+value)
    ? +value
    : null
}
export function hub(server, store) {
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 1024,
    perMessageDeflate: false
  })
  const live = new Set()
  wss.on('connection', (socket, req) => {
    socket.on('error', () => socket.terminate())
    socket.on('close', () => live.delete(socket))
    socket.alive = true
    socket.on('pong', () => {
      socket.alive = true
    })
    const params = new URL(req.url, 'http://localhost').searchParams
    let cursor = parseCursor(params.get('since'))
    if (params.get('matchId') !== 'demo' || cursor === null || cursor > store.state.seq)
      return socket.close(1008, 'Invalid match or cursor')
    // Yield between pages. The final read and live subscription run in one
    // JS turn, so no delivery can slip between those two operations.
    function replay() {
      if (socket.readyState !== WebSocket.OPEN) return
      if (socket.bufferedAmount > 512 * 1024) return setTimeout(replay, 25)
      for (const ball of store.balls(cursor, 128)) {
        socket.send(JSON.stringify(ball))
        cursor = ball.seq
      }
      if (cursor < store.state.seq) return setImmediate(replay)
      live.add(socket)
      socket.send(
        JSON.stringify({
          type: 'snapshot',
          state: store.state,
          chat: store.comments(),
          leaderboard: store.board()
        })
      )
    }
    replay()
  })
  const ping = setInterval(() => {
    for (const socket of wss.clients) {
      if (!socket.alive) {
        socket.terminate()
        continue
      }
      socket.alive = false
      socket.ping()
    }
  }, 15000)
  return {
    broadcast(event) {
      const message = JSON.stringify(event)
      for (const socket of live) {
        if (socket.bufferedAmount > 1024 * 1024) socket.terminate()
        else if (socket.readyState === WebSocket.OPEN) socket.send(message)
      }
    },
    close() {
      clearInterval(ping)
      for (const socket of wss.clients) socket.terminate()
      wss.close()
    }
  }
}
