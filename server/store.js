import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { initial, deliver, points, outcomes } from './cricket.js'
import { lines } from './ai.js'

export function openStore(file, seed) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE,name TEXT,hash TEXT,role TEXT);
    CREATE TABLE IF NOT EXISTS sessions(digest TEXT PRIMARY KEY,userId INTEGER REFERENCES users,expires INTEGER);
    CREATE TABLE IF NOT EXISTS matches(id TEXT PRIMARY KEY,state TEXT);
    CREATE TABLE IF NOT EXISTS balls(match TEXT,seq INTEGER,body TEXT,commentary TEXT,source TEXT,PRIMARY KEY(match,seq));
    CREATE TABLE IF NOT EXISTS predictions(
      userId INTEGER REFERENCES users,match TEXT,round INTEGER,innings INTEGER,over INTEGER,bucket TEXT,points INTEGER,
      PRIMARY KEY(match,round,innings,over,userId));
    CREATE TABLE IF NOT EXISTS chat(id INTEGER PRIMARY KEY,match TEXT,userId INTEGER REFERENCES users,text TEXT,ts INTEGER);
    CREATE INDEX IF NOT EXISTS by_match ON chat(match,id);
  `)
  const sql = (q) => db.prepare(q)
  let state =
    JSON.parse(sql("SELECT state FROM matches WHERE id='demo'").get()?.state || 'null') || initial()
  const board = () =>
    sql(`SELECT u.id,u.name,SUM(p.points) AS points,count(p.points) AS played,
    SUM(CASE WHEN points=10 THEN 1 ELSE 0 END) AS hits FROM predictions p JOIN users u ON u.id=p.userId
    WHERE match='demo' AND points IS NOT NULL GROUP BY u.id ORDER BY points DESC,hits DESC,u.id LIMIT 100`).all()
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
      if (ball.overComplete || ball.inningsEnd) {
        const args = [ball.round, ball.innings, ball.over]
        const where = " WHERE match='demo' AND round=? AND innings=? AND over=? AND points IS NULL"
        const update = sql('UPDATE predictions SET points=?' + where + ' AND userId=?')
        for (const row of sql('SELECT userId,bucket FROM predictions' + where).all(...args))
          update.run(points(row.bucket, ball.overRuns), ...args, row.userId)
        if (ball.inningsEnd)
          sql(
            "DELETE FROM predictions WHERE match='demo' AND round=? AND innings=? AND points IS NULL"
          ).run(ball.round, ball.innings)
      }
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
  function comments() {
    return sql(
      "SELECT chat.id,users.name,text,ts FROM chat JOIN users ON userId=users.id WHERE match='demo' ORDER BY chat.id DESC LIMIT 50"
    )
      .all()
      .reverse()
  }
  function saveRecap(summary) {
    if (state.recap?.seq !== summary.seq) return false
    const next = { ...state, recap: summary }
    sql("UPDATE matches SET state=? WHERE id='demo'").run(JSON.stringify(next))
    state = next
    return true
  }
  if (!state.seq && seed) {
    const opening =
      '1 0 4 2 1 0 0 1 6 0 1 1 Wd 2 0 1 4 1 W 0 4 1 1 0 2 1 1 4 0 0 1 6 0 4 1 1 2 0 1 0 4 W 1 2 0 6'.split(
        ' '
      )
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
