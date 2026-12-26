import { opening, schema, sharedStore } from '../server/shared-store.js'
import { deliver, initial, outcomes } from '../server/cricket.js'
import { lines } from '../server/ai.js'

// Each page holds 128 consecutive deliveries. Pages keep history replays affordable.
const pageSize = 128
const pageOf = (seq) => Math.floor((seq - 1) / pageSize)
const fields = [
  'round',
  'innings',
  'over',
  'ball',
  'label',
  'batting',
  'batter',
  'bowler',
  'outcome',
  'legal',
  'wicket',
  'runs',
  'overRuns',
  'overComplete',
  'inningsEnd',
  'ts',
  'score'
]
function expand(seq, values) {
  const ball = { type: 'ball', matchId: 'demo', seq }
  fields.forEach((field, i) => {
    ball[field] = values[i]
  })
  const variant = values[fields.length]
  return {
    ...ball,
    commentary: lines(ball)[variant ?? seq % 3],
    source: variant === null ? 'rules' : 'model'
  }
}

export function cloudStore(storage) {
  const exec = (q, ...args) => storage.sql.exec(q, ...args)
  exec(schema + `CREATE TABLE IF NOT EXISTS pages(id INTEGER PRIMARY KEY,body TEXT);`)
  function append(seq, values) {
    const packed = JSON.stringify(values)
    if ((seq - 1) % pageSize === 0)
      exec('INSERT INTO pages VALUES(?,?)', pageOf(seq), '[' + packed + ']')
    else {
      const result = exec(
        "UPDATE pages SET body=json_insert(body,'$[#]',json(?)) WHERE id=?",
        packed,
        pageOf(seq)
      )
      if (!result.rowsWritten) throw Error('Missing history page')
    }
  }
  // Upgrade an earlier local emulator database without losing its recorded deliveries.
  if (
    !exec('SELECT id FROM pages LIMIT 1').toArray().length &&
    exec("SELECT name FROM sqlite_master WHERE type='table' AND name='events'").toArray().length
  ) {
    storage.transactionSync(() => {
      for (const row of exec('SELECT * FROM events ORDER BY seq').toArray())
        append(row.seq, [...JSON.parse(row.body), row.variant])
    })
  }
  const sql = (q) => ({
    get: (...args) => exec(q, ...args).toArray()[0],
    all: (...args) => exec(q, ...args).toArray(),
    run: (...args) => {
      const result = exec(q, ...args)
      return {
        changes: result.rowsWritten,
        lastInsertRowid: exec('SELECT last_insert_rowid() AS id').one().id
      }
    }
  })
  const { board, comments, settle } = sharedStore(sql)
  function balls(cursor, limit = 128) {
    if (limit <= 0) return []
    const rows = exec(
      'SELECT id,body FROM pages WHERE id BETWEEN ? AND ? ORDER BY id',
      pageOf(cursor + 1),
      pageOf(cursor + limit)
    ).toArray()
    const result = []
    for (const row of rows) {
      const values = JSON.parse(row.body)
      const offset = row.id * pageSize
      for (let i = Math.max(0, cursor - offset); i < values.length && result.length < limit; i++)
        result.push(expand(offset + i + 1, values[i]))
    }
    return result
  }
  // Replay the small tail after the most recent checkpoint after a deploy or eviction.
  let state =
    JSON.parse(sql("SELECT state FROM matches WHERE id='demo'").get()?.state || 'null') || initial()
  for (const b of balls(state.seq)) {
    if (b.seq !== state.seq + 1) throw Error('Missing delivery')
    state = deliver(state, b.outcome, b.ts).state
  }
  const save = (next) =>
    exec(
      "INSERT INTO matches VALUES('demo',?) ON CONFLICT(id) DO UPDATE SET state=excluded.state",
      JSON.stringify(next)
    )
  function tick(
    outcome = outcomes[Math.floor(Math.random() * outcomes.length)],
    ts = Date.now(),
    variantFor = () => null
  ) {
    const { state: next, ball } = deliver(state, outcome, ts)
    const variant = variantFor(ball)
    const values = [...fields.map((k) => ball[k]), variant]
    storage.transactionSync(() => {
      append(ball.seq, values)
      settle(ball)
      if (ball.seq % 32 === 0 || ball.inningsEnd) save(next)
    })
    state = next
    return expand(ball.seq, values)
  }
  if (!state.seq) {
    const start = Date.now() - opening.length * 2400
    opening.forEach((outcome, i) => tick(outcome, start + i * 2400))
  }
  return {
    sql,
    board,
    comments,
    balls,
    tick,
    get state() {
      return state
    },
    patch: (seq, variant) =>
      exec(
        'UPDATE pages SET body=json_set(body,?,?) WHERE id=?',
        '$[' + ((seq - 1) % pageSize) + '][' + fields.length + ']',
        variant,
        pageOf(seq)
      ),
    saveRecap(summary) {
      if (state.recap?.seq !== summary.seq) return false
      const next = { ...state, recap: summary }
      save(next)
      state = next
      return true
    }
  }
}
