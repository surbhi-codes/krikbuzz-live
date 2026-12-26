import { useState, useRef, useEffect } from 'react'
import {
  Target,
  LockKeyhole,
  Check,
  SendHorizontal,
  Sparkles,
  MessagesSquare,
  Mic,
  Square,
  Trophy,
  X,
  ArrowRight,
  Info
} from 'lucide-react'
import { api } from './live.js'
import { Speech, canRecord, startVoice } from './voice.js'
export function Predictions({ user, signIn, m, help }) {
  const pick = m.pick
  const id = [pick.round, pick.innings, pick.over].join('/')
  const [choice, setChoice] = useState(null),
    [history, setHistory] = useState([])
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  useEffect(() => {
    let active = true
    if (user)
      api('/predictions')
        .then((r) => {
          if (active) setHistory(r.predictions)
        })
        .catch((e) => setError(e.message))
    else setHistory([])
    return () => {
      active = false
    }
  }, [user, id, m.last.overComplete])
  useEffect(() => {
    setChoice(null)
    setError('')
  }, [id])
  const saved = history.find((v) => [v.round, v.innings, v.over].join('/') === id)
  const recent = history.find((v) => v.points !== null)
  async function submit() {
    if (!user) return signIn()
    if (!choice) return setError('Select a range first.')
    setBusy(true)
    try {
      const entry = await api('/predictions', { ...pick, bucket: choice })
      setHistory((h) => [entry, ...h])
      setError('')
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="box side predict">
      <div className="row">
        <h2>
          <Target />
          Predict the over
        </h2>
        <button aria-label="How predictions work" className="icon info" onClick={help}>
          <Info size={18} />
        </button>
      </div>
      <p>
        How many runs in{' '}
        <b>
          {pick.innings !== m.innings ? (pick.innings === 2 ? 'Australia’s' : 'India’s') + ' ' : ''}
          over {pick.over}
        </b>
        ?
      </p>
      <div className="choices">
        {['0-5', '6-10', '11+'].map((v) => (
          <button
            key={v}
            disabled={!!saved || busy}
            aria-pressed={(saved?.bucket || choice) === v}
            onClick={() => {
              setChoice(v)
              setError('')
            }}
          >
            {v.replace('-', '–')}
            <small>runs</small>
          </button>
        ))}
      </div>
      <button className="primary wide" disabled={busy || !!saved} onClick={submit}>
        {saved ? (
          <>
            <Check size={18} />
            Prediction locked
          </>
        ) : busy ? (
          'Saving…'
        ) : (
          <>
            <LockKeyhole size={16} />
            Lock prediction
          </>
        )}
      </button>
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        <div className="note">
          {recent ? (
            'Over ' + recent.over + ' · +' + recent.points + ' points'
          ) : (
            <>
              <Trophy size={15} />
              Earn up to 10 points per over
            </>
          )}
        </div>
      )}
    </section>
  )
}
export function Ask({ cloudVoice }) {
  const cloud = cloudVoice && canRecord
  const recording = useRef()
  useEffect(() => () => recording.current?.cancel(), [])
  const [value, setValue] = useState(''),
    [reply, setReply] = useState(''),
    [busy, setBusy] = useState(false),
    [mic, setMic] = useState(''),
    [heard, setHeard] = useState('')
  const input = useRef()
  async function ask(question, spoken = false) {
    if (!question.trim() || busy) return
    setHeard(spoken ? question : '')
    setBusy(true)
    try {
      const result = await api('/ask', { question })
      setReply(result.answer)
      setValue('')
    } catch (e) {
      setReply(e.message)
    } finally {
      setBusy(false)
    }
  }
  function listen() {
    if (mic) return recording.current?.finish()
    setReply('')
    setHeard('')
    setMic('Starting microphone…')
    recording.current = startVoice(
      cloud,
      setMic,
      (question) => {
        setMic('')
        setValue(question)
        ask(question, true)
      },
      (error) => {
        setMic('')
        setReply(error)
      }
    )
  }
  return (
    <section className="box side ask">
      <h2>
        <Sparkles />
        Ask the match <span className="ai">AI</span>
      </h2>
      <div className="suggest">
        {['Top scorer?', 'Run rate?', 'How many sixes?'].map((q) => (
          <button key={q} disabled={busy || !!mic} onClick={() => ask(q)}>
            {q}
          </button>
        ))}
      </div>
      {heard && <p>You asked “{heard}”</p>}
      {(mic || busy || reply) && (
        <p role="status">{mic || (busy ? 'Checking the scorecard…' : reply)}</p>
      )}
      <form
        className="entry"
        onSubmit={(e) => {
          e.preventDefault()
          if (!mic) ask(value)
        }}
      >
        <input
          ref={input}
          aria-label="Ask the match"
          disabled={!!mic}
          placeholder={mic ? 'Listening…' : 'Ask about this match…'}
          maxLength={240}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        {(cloud || Speech) && (
          <button
            className="icon"
            type="button"
            disabled={busy || (!!mic && !mic.startsWith('Listening'))}
            onClick={listen}
            aria-label={mic ? 'Stop recording' : 'Voice question'}
          >
            {mic ? <Square size={16} fill="currentColor" /> : <Mic size={18} />}
          </button>
        )}
        <button className="send" disabled={busy || !!mic} aria-label="Ask question">
          <ArrowRight size={19} />
        </button>
      </form>
      {cloud && (
        <small>Voice sends up to 8 seconds of audio to Cloudflare for transcription.</small>
      )}
      {mic && (
        <button
          type="button"
          className="link"
          onClick={() => {
            recording.current?.cancel()
            setMic('')
          }}
        >
          Cancel recording
        </button>
      )}
    </section>
  )
}
export function Chat({ m, user, signIn }) {
  const [value, setValue] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const log = useRef()
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [m.chat])
  async function send(e) {
    e.preventDefault()
    if (!user) return signIn()
    if (!value.trim()) return
    setBusy(true)
    try {
      await api('/chat', { text: value })
      setError('')
      setValue('')
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="box side chat">
      <div className="row">
        <h2>
          <MessagesSquare />
          Fan chat
        </h2>
        <span className="moderated">Moderated</span>
      </div>
      <div className="log" role="log" ref={log}>
        {!m.chat.length && <p>Be the first to cheer for your team.</p>}
        {m.chat.map((c) => (
          <div key={c.id} className="comment">
            <span className="avatar">{c.name[0].toUpperCase()}</span>
            <div>
              <b>{c.name}</b>{' '}
              <time>
                {new Date(c.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </time>
              <p>{c.text}</p>
            </div>
          </div>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      <form className="entry" onSubmit={send}>
        <input
          aria-label="Fan message"
          disabled={busy}
          maxLength={280}
          placeholder={busy ? 'Checking message…' : 'Send a message…'}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <button disabled={busy} className="send" aria-label="Send message">
          <SendHorizontal size={17} />
        </button>
      </form>
    </section>
  )
}
export function Dialog({ title, close, children }) {
  const ref = useRef()
  useEffect(() => {
    ref.current.showModal()
  }, [])
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialog">
        <div className="row">
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Auth({ setUser, close }) {
  const [signup, setSignup] = useState(false),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    try {
      const result = await api(
        'auth/' + (signup ? 'signup' : 'login'),
        Object.fromEntries(new FormData(e.target))
      )
      sessionStorage.setItem('token', result.token)
      setUser(result.user)
      close()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog title={signup ? 'Create your account' : 'Sign in to Krikbuzz'} close={close}>
      <p>Join the chat, predict each over and climb the leaderboard.</p>
      <form className="auth" onSubmit={submit}>
        {signup && (
          <label>
            Display name
            <input name="name" required maxLength={32} autoComplete="nickname" />
          </label>
        )}
        <label>
          Email
          <input type="email" name="email" required autoComplete="email" />
        </label>
        <label>
          Password
          <input
            type="password"
            required
            name="password"
            minLength={6}
            maxLength={128}
            autoComplete={signup ? 'new-password' : 'current-password'}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="primary wide" disabled={busy}>
          {busy ? 'Please wait…' : signup ? 'Create account' : 'Sign in'}
        </button>
      </form>
      <button
        className="link"
        onClick={() => {
          setSignup(!signup)
          setError('')
        }}
      >
        {signup ? 'Already registered? Sign in' : 'New here? Create an account'}
      </button>
    </Dialog>
  )
}
export function Board({ m, user }) {
  return m.leaderboard.length ? (
    <table>
      <thead>
        <tr>
          <th>Fan</th>
          <th>Played</th>
          <th>Exact</th>
          <th>Pts</th>
        </tr>
      </thead>
      <tbody>
        {m.leaderboard.map((v, i) => (
          <tr key={v.id}>
            <td>
              {i + 1}. {v.name}
              {user?.id === v.id ? ' (you)' : ''}
            </td>
            <td>{v.played}</td>
            <td>{v.hits}</td>
            <td>
              <b>{v.points}</b>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  ) : (
    <p>
      Standings appear when the first predicted over ends. Make a prediction to get on the board.
    </p>
  )
}
