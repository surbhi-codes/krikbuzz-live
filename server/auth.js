import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto'
import { promisify } from 'node:util'
const derive = promisify(scrypt)
const random = () => randomBytes(32).toString('hex')
const digest = (token) => createHash('sha256').update(token).digest('hex')
async function hash(password, salt = random()) {
  const bytes = await derive(password, salt, 64, { N: 32768, maxmem: 64 * 1024 * 1024 })
  return salt + ':' + bytes.toString('hex')
}
export const fail = (res, status, error) => res.status(status).json({ error })
export function throttle(max, period) {
  const windows = new Map()
  return (req, res, next) => {
    const now = Date.now()
    const key = req.user?.id ?? req.ip
    const times = (windows.get(key) || []).filter((t) => now - t < period)
    if (times.length >= max) return fail(res, 429, 'Too many requests. Please wait a moment.')
    times.push(now)
    windows.set(key, times)
    if (windows.size > 1000)
      for (const [k, v] of windows) if (now - v.at(-1) >= period) windows.delete(k)
    return next()
  }
}
export async function auth(app, sql, env) {
  const find = sql('SELECT * FROM users WHERE email=?')
  const add = sql('INSERT OR IGNORE INTO users(email,name,hash,role) VALUES(?,?,?,?)')
  const admin = env.ADMIN_EMAIL?.trim().toLowerCase()
  if (admin && env.ADMIN_PASSWORD?.length >= 12 && !find.get(admin))
    add.run(admin, 'Match admin', await hash(env.ADMIN_PASSWORD), 'admin')
  const loginLimit = throttle(30, 60000)
  for (const action of ['signup', 'login'])
    app.post('/api/auth/' + action, loginLimit, async (req, res) => {
      const { email, password, name } = req.body || {}
      if (
        typeof email !== 'string' ||
        email.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
        typeof password !== 'string' ||
        password.length < 6 ||
        password.length > 128
      )
        return fail(res, 400, 'Use a valid email and a password of 6–128 characters.')
      const address = email.trim().toLowerCase()
      if (action === 'signup') {
        if (typeof name !== 'string' || !name.trim() || name.trim().length > 32)
          return fail(res, 400, 'Enter a display name up to 32 characters.')
        if (
          address === admin ||
          !add.run(address, name.trim(), await hash(password), 'fan').changes
        )
          return fail(res, 409, 'Email already registered.')
      }
      const row = find.get(address)
      if (action === 'login') {
        const attempt = await hash(password, row?.hash.split(':')[0])
        if (!row || !timingSafeEqual(Buffer.from(attempt), Buffer.from(row.hash)))
          return fail(res, 401, 'Incorrect email or password.')
      }
      const token = random()
      sql('DELETE FROM sessions WHERE expires<=?').run(Date.now())
      sql('INSERT INTO sessions VALUES(?,?,?)').run(
        digest(token),
        row.id,
        Date.now() + 7 * 86400000
      )
      const { id, role } = row
      res.json({ token, user: { id, role, email: address, name: row.name } })
    })
  function identify(req, res, next) {
    const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1]
    if (token) {
      req.digest = digest(token)
      req.user = sql(
        'SELECT users.id,name,role,email FROM users JOIN sessions ON users.id=userId WHERE digest=? AND expires>?'
      ).get(req.digest, Date.now())
    }
    return next()
  }
  function required(req, res, next) {
    if (!req.user) return fail(res, 401, 'Sign in to continue.')
    return next()
  }
  app.use('/api', identify)
  app.post('/api/auth/logout', required, (req, res) => {
    sql('DELETE FROM sessions WHERE digest=?').run(req.digest)
    res.sendStatus(204)
  })
  return required
}
