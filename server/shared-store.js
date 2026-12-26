import { points } from './cricket.js'
export const schema = `    CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE,name TEXT,hash TEXT,role TEXT);
    CREATE TABLE IF NOT EXISTS sessions(digest TEXT PRIMARY KEY,userId INTEGER REFERENCES users,expires INTEGER);
    CREATE TABLE IF NOT EXISTS matches(id TEXT PRIMARY KEY,state TEXT);
    CREATE TABLE IF NOT EXISTS predictions(
      userId INTEGER REFERENCES users,match TEXT,round INTEGER,innings INTEGER,over INTEGER,bucket TEXT,points INTEGER,
      PRIMARY KEY(match,round,innings,over,userId));
    CREATE TABLE IF NOT EXISTS chat(id INTEGER PRIMARY KEY,match TEXT,userId INTEGER REFERENCES users,text TEXT,ts INTEGER);
    CREATE INDEX IF NOT EXISTS by_match ON chat(match,id);
    CREATE TABLE IF NOT EXISTS push_subscriptions(endpoint TEXT PRIMARY KEY,auth TEXT,p256dh TEXT,expires INTEGER);
`
export const opening =
  '1 0 4 2 1 0 0 1 6 0 1 1 Wd 2 0 1 4 1 W 0 4 1 1 0 2 1 1 4 0 0 1 6 0 4 1 1 2 0 1 0 4 W 1 2 0 6'.split(
    ' '
  )
export function sharedStore(sql) {
  const board = () =>
    sql(`SELECT u.id,u.name,SUM(p.points) AS points,count(p.points) AS played,
    SUM(CASE WHEN points=10 THEN 1 ELSE 0 END) AS hits FROM predictions p JOIN users u ON u.id=p.userId
    WHERE match='demo' AND points IS NOT NULL GROUP BY u.id ORDER BY points DESC,hits DESC,u.id LIMIT 100`).all()
  function comments() {
    return sql(
      "SELECT chat.id,users.name,text,ts FROM chat JOIN users ON userId=users.id WHERE match='demo' ORDER BY chat.id DESC LIMIT 50"
    )
      .all()
      .reverse()
  }
  function settle(ball) {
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
  }
  return { board, comments, settle }
}
