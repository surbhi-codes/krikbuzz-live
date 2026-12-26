import { useEffect, useState } from 'react'
export const api = async (path, body) => {
  const token = sessionStorage.getItem('token')
  const res = await fetch('/api/' + (path.startsWith('auth/') ? '' : 'matches/demo') + path, {
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {})
    },
    ...(body ? { method: 'POST', body: JSON.stringify(body) } : {})
  })
  if (res.status === 204) return null
  const data = await res.json()
  if (!res.ok) throw Error(data.error || 'Could not reach the match.')
  return data
}
function readLast() {
  try {
    return JSON.parse(localStorage.getItem('score'))
  } catch {
    return null
  }
}
export function useLive() {
  const [match, setMatch] = useState(readLast)
  const [status, setStatus] = useState('Connecting')
  const [user, setUser] = useState(null)
  useEffect(() => {
    let stopped = false,
      ws,
      retry,
      attempts = 0,
      latest = readLast(),
      cursor = latest?.seq ?? 0
    function render(data) {
      latest = data
      setMatch(data)
      const { chat, leaderboard, user, ...publicScore } = data
      try {
        localStorage.setItem('score', JSON.stringify({ ...publicScore, chat: [], leaderboard: [] }))
      } catch {}
    }
    function reconnect() {
      if (stopped) return
      setStatus('Offline')
      clearTimeout(retry)
      retry = setTimeout(start, Math.min(8000, 500 * 2 ** attempts++))
    }
    async function start() {
      clearTimeout(retry)
      if (stopped || ws?.readyState === 1 || ws?.readyState === 0) return
      try {
        if (!latest || !attempts) {
          const { user, ...data } = await api('')
          if (stopped) return
          setUser(user)
          cursor = data.seq
          render(data)
        }
        ws = new WebSocket(
          (location.protocol === 'https:' ? 'wss://' : 'ws://') +
            location.host +
            '/ws?matchId=demo&since=' +
            cursor
        )
        ws.onclose = (e) => {
          if (e.code === 1008) latest = null
          reconnect()
        }
        ws.onmessage = ({ data }) => {
          const m = JSON.parse(data)
          if (m.type === 'snapshot') {
            attempts = 0
            setStatus('Live')
            render({ ...latest, ...m.state, chat: m.chat, leaderboard: m.leaderboard })
          }
          if (m.type === 'ball') {
            if (m.seq <= cursor) return
            if (m.seq !== cursor + 1) {
              ws.close()
              return
            }
            cursor = m.seq
            const { state, ...ball } = m
            const balls = [...latest.balls.slice(-59), ball]
            if (!state) {
              latest = { ...latest, balls }
              return
            }
            render({ ...latest, ...state, balls })
            if (
              ball.wicket &&
              Number(localStorage.getItem('tabUntil')) > Date.now() &&
              globalThis.Notification?.permission === 'granted'
            )
              navigator.serviceWorker?.ready.then((reg) =>
                reg.showNotification(
                  'Wicket · ' + ball.batting + ' ' + ball.score.runs + '/' + ball.score.wickets,
                  { body: ball.commentary, icon: '/icon-192.png', tag: 'wicket-' + ball.seq }
                )
              )
          }
          if (m.type === 'commentary')
            render({
              ...latest,
              balls: latest.balls.map((b) =>
                b.seq === m.seq ? { ...b, commentary: m.commentary, source: m.source } : b
              )
            })
          if (m.type === 'chat') render({ ...latest, chat: [...latest.chat.slice(-49), m.message] })
          if (m.type === 'leaderboard') render({ ...latest, leaderboard: m.leaderboard })
          if (m.type === 'recap') render({ ...latest, recap: m.recap })
        }
      } catch {
        reconnect()
      }
    }
    start()
    addEventListener('online', start)
    return () => {
      stopped = true
      clearTimeout(retry)
      ws?.close()
      removeEventListener('online', start)
    }
  }, [])
  return { match, status, user, setUser }
}
