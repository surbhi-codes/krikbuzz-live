import { useState } from 'react'
import { ChevronDown, ListOrdered, Rows3, Radio, MapPin, Share2, Check } from 'lucide-react'

function Flag({ india }) {
  return india ? (
    <svg className="flag" viewBox="0 0 42 28" aria-hidden="true">
      <rect width="42" height="28" fill="white" />
      <path fill="#ff913c" d="M0 0h42v9.33H0z" />
      <path fill="#14944c" d="M0 18.67h42V28H0z" />
      <circle cx="21" cy="14" r="3.9" fill="none" stroke="#1b3983" strokeWidth=".8" />
      {Array.from({ length: 12 }, (_, i) => (
        <path
          key={i}
          d="M21 10v8"
          stroke="#1b3983"
          strokeWidth=".33"
          transform={'rotate(' + i * 15 + ' 21 14)'}
        />
      ))}
    </svg>
  ) : (
    <svg className="flag" viewBox="0 0 42 28" aria-hidden="true">
      <rect width="42" height="28" fill="#073a98" />
      <path d="M0 0l21 13M0 13L21 0" stroke="#fff" strokeWidth="3" />
      <path d="M0 0l21 13M0 13L21 0" stroke="#f52d46" strokeWidth="1.3" />
      <path d="M10.5 0v13M0 6.5h21" stroke="white" strokeWidth="5" />
      <path d="M10.5 0v13M0 6.5h21" stroke="#f52d46" strokeWidth="2.8" />
      {[
        [10.5, 20, 1.9],
        [31, 5, 1],
        [25, 12, 1],
        [38, 10, 1],
        [34, 15, 0.6],
        [31, 22, 1]
      ].map(([x, y, s]) => (
        <path
          key={y}
          fill="white"
          transform={'translate(' + x + ' ' + y + ') scale(' + s + ')'}
          d="M0 -2.4L.55 -1.1 1.9 -1.5 1.1 -.25 2.3 .5 1 .75 1 2.2 0 1.25 -1 2.2 -1 .75 -2.3 .5 -1.1 -.25 -1.9 -1.5 -.55 -1.1Z"
        />
      ))}
    </svg>
  )
}
export function Chip({ value }) {
  return <span className={'chip c' + (value ?? 'empty')}>{value ?? ''}</span>
}
export function Score({ m, status }) {
  const [shared, setShared] = useState(false)
  const over = m.thisOver.length ? m.thisOver : m.lastOver || []
  const shown = [
    ...over,
    ...Array(Math.max(0, 6 - over.filter((v) => !['Nb', 'Wd'].includes(v)).length)).fill(null)
  ]
  const team = m.teams[m.innings - 1],
    other = m.teams[2 - m.innings]
  async function share() {
    try {
      if (navigator.share)
        return await navigator.share({ title: 'Krikbuzz Live', url: location.href })
      await navigator.clipboard.writeText(location.href)
      setShared(true)
      setTimeout(() => setShared(false), 1800)
    } catch (e) {
      if (e.name !== 'AbortError') prompt('Share match link', location.href)
    }
  }
  return (
    <section className="score" aria-label="Live scoreboard">
      <div className="stadium">
        <div className="meta row">
          <span className={'live ' + status}>
            <i />
            {status}
          </span>
          <b>T20</b>
          <span className="sep">•</span>
          <span>Demo match</span>
          <span className="venue">
            <MapPin size={14} />
            {m.venue}
          </span>
          <button className="icon share" aria-label="Share match" onClick={share}>
            {shared ? <Check /> : <Share2 />}
          </button>
        </div>
        <div aria-live="polite" aria-atomic="true">
          <div className="teams active">
            <Flag india={team.code === 'IND'} />
            <h1>{team.name}</h1>
            <strong>
              {m.runs}/{m.wickets}
            </strong>
            <span>({m.overs} ov)</span>
          </div>
          <div className="teams">
            <Flag india={other.code === 'IND'} />
            <h2>{other.name}</h2>
            {m.first ? (
              <>
                <b>
                  {m.first.runs}/{m.first.wickets}
                </b>
                <span>({m.first.overs} ov)</span>
              </>
            ) : (
              <span>Yet to bat</span>
            )}
          </div>
        </div>
        <div className="matchline">
          {m.result ||
            (m.ended
              ? 'Innings break · Australia need ' + (m.runs + 1) + ' to win'
              : m.target
                ? 'Australia need ' +
                  (m.target - m.runs) +
                  ' runs from ' +
                  (120 - m.legal) +
                  ' balls'
                : 'India won the toss and elected to bat')}
        </div>
      </div>
      <div className="strip row">
        <span>CRR</span>
        <b>{m.runRate.toFixed(2)}</b>
        <span className="overlabel">{m.thisOver.length ? 'This over' : 'Last over'}</span>
        <div className="chips">
          {shown.map((v, i) => (
            <Chip value={v} key={i} />
          ))}
        </div>
      </div>
    </section>
  )
}

function Card({ m }) {
  const [first, setFirst] = useState(false)
  const s = first && m.first ? m.first : m
  return (
    <div className="cardtables">
      {m.recap && (
        <details>
          <summary>Last innings · {m.recap.title}</summary>
          <ul>
            {m.recap.highlights.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </details>
      )}
      {m.first && (
        <button className="link" onClick={() => setFirst(!first)}>
          Show {first ? 'Australia' : 'India'} innings <ChevronDown size={15} />
        </button>
      )}
      <h3>
        {s.batting} · {s.runs}/{s.wickets} ({s.overs} ov)
      </h3>
      <table>
        <thead>
          <tr>
            {['Batting', 'R', 'B', '4s', '6s', 'SR'].map((v) => (
              <th key={v}>{v}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {s.batters.map(
            (b, i) =>
              (b.out || [s.striker, s.partner].includes(i)) && (
                <tr key={i}>
                  <td>
                    {b.name}
                    {!b.out && (
                      <span className="accent">{s.striker === i && !s.ended ? ' *' : '  •'}</span>
                    )}
                  </td>
                  <td>
                    <b>{b.runs}</b>
                  </td>
                  <td>{b.balls}</td>
                  <td>{b.fours}</td>
                  <td>{b.sixes}</td>
                  <td>{b.balls ? ((100 * b.runs) / b.balls).toFixed(1) : '–'}</td>
                </tr>
              )
          )}
        </tbody>
      </table>
      <p>
        Extras · {s.extras} &nbsp; / &nbsp; Run rate · {s.runRate.toFixed(2)}
      </p>
      <table>
        <thead>
          <tr>
            {['Bowling', 'O', 'R', 'W', 'Econ'].map((v) => (
              <th key={v}>{v}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {s.bowlers
            .filter((b) => b.legal || b.runs)
            .map((b) => (
              <tr key={b.name}>
                <td>{b.name}</td>
                <td>
                  {Math.floor(b.legal / 6)}.{b.legal % 6}
                </td>
                <td>{b.runs}</td>
                <td>
                  <b>{b.wickets}</b>
                </td>
                <td>{b.legal ? ((b.runs * 6) / b.legal).toFixed(2) : '–'}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  )
}
function Overs({ balls }) {
  const groups = Object.values(
    Object.groupBy(balls, (b) => b.round + '-' + b.innings + '-' + b.over)
  ).reverse()
  return (
    <div>
      {groups.map((group) => {
        const b = group.at(-1)
        return (
          <div className="overrow row" key={b.seq}>
            <b>
              {b.batting} · Over {b.over}
            </b>
            <div className="chips">
              {group.map((b) => (
                <Chip value={b.outcome} key={b.seq} />
              ))}
            </div>
            <b>{b.overRuns} runs</b>
          </div>
        )
      })}
    </div>
  )
}
export function Feed({ m }) {
  const [tab, setTab] = useState(0)
  const [filter, setFilter] = useState('All balls')
  const [pause, setPause] = useState(null)
  const balls = (pause || m.balls)
    .filter(
      (b) => filter === 'All balls' || (filter === 'Wickets' ? b.wicket : [4, 6].includes(b.runs))
    )
    .slice()
    .reverse()
  return (
    <section className="box feed">
      <div className="tabs">
        {[
          ['Commentary', Radio],
          ['Scorecard', Rows3],
          ['Overs', ListOrdered]
        ].map(([name, Icon], i) => (
          <button key={name} aria-pressed={i === tab} onClick={() => setTab(i)}>
            <Icon size={18} />
            {name}
          </button>
        ))}
      </div>
      {tab === 1 ? (
        <Card m={m} />
      ) : tab === 2 ? (
        <Overs balls={m.balls} />
      ) : (
        <>
          <div className="tools row">
            <label>
              <select
                aria-label="Filter deliveries"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                {['All balls', 'Boundaries', 'Wickets'].map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
              <ChevronDown size={15} />
            </label>
            <button
              role="switch"
              aria-checked={!pause}
              onClick={() => setPause(pause ? null : m.balls)}
            >
              Auto-update <span className="switch" />
            </button>
          </div>
          {!balls.length && (
            <p className="empty">No {filter.toLowerCase()} in the last 60 deliveries.</p>
          )}
          {balls.map((b, i) => (
            <div key={b.seq}>
              {b.overComplete && (
                <div className="overend row">
                  <b>End of over {b.over}</b>
                  <span>{b.overRuns} runs</span>
                  <b>
                    {b.batting} {b.score.runs}/{b.score.wickets}
                  </b>
                </div>
              )}
              <div className="delivery">
                <b className="num">{b.label}</b>
                <Chip value={b.outcome} />
                <div>
                  <b>
                    {b.bowler} to {b.batter}
                  </b>
                  <p>{b.commentary}</p>
                </div>
                {i === 0 && !pause && filter === 'All balls' && <span className="new">Latest</span>}
              </div>
            </div>
          ))}
        </>
      )}
    </section>
  )
}
