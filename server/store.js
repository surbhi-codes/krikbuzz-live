import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { initial, deliver, outcomes } from './cricket.js'
import { schema, opening, sharedStore } from './shared-store.js'
import { lines } from './ai.js'

export function openStore(file, seed) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA foreign_keys=ON;
    ${schema}
    CREATE TABLE IF NOT EXISTS balls(match TEXT,seq INTEGER,body TEXT,commentary TEXT,source TEXT,PRIMARY KEY(match,seq));
  `)
  const sql = (q) => db.prepare(q)
  let state =
    JSON.parse(sql("SELECT state FROM matches WHERE id='demo'").get()?.state || 'null') || initial()
  const { board, comments, settle } = sharedStore(sql)
  function tick(outcome = outcomes[Math.floor(Math.random() * outcomes.length)], ts) {
    const { state: next, ball } = deliver(state, outcome, ts)
    const commentary = lines(ball)[ball.seq % 3]
    db.exec('BEGIN IMMEDIATE')
    try {
      sql("INSERT INTO balls VALUES ('demo',?,?,?,'rules')").run(
        ball.seq,
        JSON.stringify(ball),
        commentary
      )
      sql("INSERT OR REPLACE INTO matches VALUES ('demo',?)").run(JSON.stringify(next))
      settle(ball)
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
    state = next
    return { ...ball, commentary, source: 'rules' }
  }
  function balls(since, limit = -1) {
    return sql("SELECT * FROM balls WHERE match='demo' AND seq>? ORDER BY seq LIMIT ?")
      .all(since, limit)
      .map((row) => ({ ...JSON.parse(row.body), commentary: row.commentary, source: row.source }))
  }
  function saveRecap(summary) {
    if (state.recap?.seq !== summary.seq) return false
    const next = { ...state, recap: summary }
    sql("UPDATE matches SET state=? WHERE id='demo'").run(JSON.stringify(next))
    state = next
    return true
  }
  if (!state.seq && seed) {
    opening.forEach((x, i) => tick(x, Date.now() - (opening.length - i) * 2400))
  }
  return {
    db,
    sql,
    get state() {
      return state
    },
    tick,
    balls,
    comments,
    board,
    saveRecap
  }
}
