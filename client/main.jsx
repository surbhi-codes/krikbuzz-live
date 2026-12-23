import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import {
  Radio,
  Trophy,
  Bell,
  BellRing,
  UserRound,
  MessagesSquare,
  Target,
  Sparkles
} from 'lucide-react'
import { Score, Feed } from './score.jsx'
import { Predictions, Chat, Ask, Auth, Board, Dialog } from './fans.jsx'
import { useLive, api } from './live.js'
import './style.css'
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {})
function App() {
  const { match: m, user, status, setUser } = useLive()
  const [modal, setModal] = useState(''),
    [tab, setTab] = useState('match')
  const [alerts, setAlerts] = useState(localStorage.getItem('alerts') === 'on')
  const close = () => setModal(''),
    signIn = () => setModal('auth')
  async function toggle() {
    if (
      !alerts &&
      (!globalThis.Notification ||
        !navigator.serviceWorker ||
        (await Notification.requestPermission()) !== 'granted')
    )
      return setModal('denied')
    localStorage.setItem('alerts', alerts ? 'off' : 'on')
    setAlerts(!alerts)
    close()
  }
  function go(v) {
    if (v === 'board') return setModal(v)
    setTab(v)
    window.scrollTo(0, 0)
  }
  const tabs = [
    ['match', Radio, 'Match centre'],
    ['predict', Target, 'Predict'],
    ['ask', Sparkles, 'Ask AI'],
    ['chat', MessagesSquare, 'Chat'],
    ['board', Trophy, 'Leaderboard']
  ]
  return (
    <>
      <header>
        <div className="wrap row">
          <a href="/" className="logo">
            <img src="/ball.svg" alt="" />
            Krikbuzz<span>Live</span>
          </a>
          <nav>
            {tabs.map(([value, Icon, label]) => (
              <button
                key={value}
                className={value}
                onClick={() => go(value)}
                aria-pressed={value === tab}
              >
                <Icon size={18} />
                {label}
              </button>
            ))}
          </nav>
          <button
            className="icon bell"
            aria-label="Wicket notifications"
            onClick={() => setModal('alerts')}
          >
            {alerts ? <BellRing /> : <Bell />}
          </button>
          <button className="primary login" onClick={user ? () => setModal('account') : signIn}>
            <UserRound size={17} />
            <span>{user?.name || 'Sign in'}</span>
          </button>
        </div>
      </header>
      {!m ? (
        <div className="empty" role="status">
          {status === 'Offline' ? 'Can’t reach the match. Retrying…' : 'Loading live match…'}
        </div>
      ) : (
        <>
          {status === 'Offline' && (
            <div className="offline" role="status">
              Offline · Last saved score at {new Date(m.last.ts).toLocaleTimeString()} ·
              Reconnecting…
            </div>
          )}
          <main className={'wrap show-' + tab}>
            <div className="left">
              <Score m={m} status={status} />
              <Feed m={m} />
            </div>
            <aside>
              <Predictions user={user} m={m} signIn={signIn} help={() => setModal('help')} />
              <Ask />
              <Chat user={user} m={m} signIn={signIn} />
            </aside>
          </main>
          {modal === 'board' && (
            <Dialog title="Leaderboard" close={close}>
              <Board m={m} user={user} />
            </Dialog>
          )}
        </>
      )}
      {modal === 'auth' && <Auth setUser={setUser} close={close} />}
      {modal === 'help' && (
        <Dialog title="How to play" close={close}>
          <p>
            Pick the total runs for the next over, including extras. You get one pick. It locks on
            the first delivery, even a wide.
          </p>
          <p>
            An exact range earns 10 points. A neighbouring range earns 3. Two ranges away earns 0.
            Your points carry over to the next demo match.
          </p>
        </Dialog>
      )}
      {modal === 'alerts' && (
        <Dialog title="Wicket alerts" close={close}>
          <p>Get a browser notification for each live wicket while this page is open.</p>
          <button className="primary wide" onClick={toggle}>
            {alerts ? 'Turn off' : 'Enable'} wicket alerts
          </button>
        </Dialog>
      )}
      {modal === 'denied' && (
        <Dialog title="Alerts unavailable" close={close}>
          <p>Check your browser’s notification permissions and try again in a supported browser.</p>
        </Dialog>
      )}
      {modal === 'account' && user && (
        <Dialog title={user.name} close={close}>
          <p>
            {user.email} · {user.role}
          </p>
          <button
            className="primary wide"
            onClick={async () => {
              try {
                await api('auth/logout', {})
              } catch {}
              sessionStorage.removeItem('token')
              setUser(null)
              close()
            }}
          >
            Sign out
          </button>
        </Dialog>
      )}
    </>
  )
}
createRoot(document.getElementById('root')).render(<App />)
