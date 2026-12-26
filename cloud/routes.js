import { installRoutes } from '../server/routes.js'

export function cursorOf(url) {
  const value = url.searchParams.get('since') ?? '0'
  return /^\d+$/.test(value) && Number.isSafeInteger(+value) ? +value : null
}
const json = (value, status = 200) =>
  Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } })
const fail = (error, status) => json({ error }, status)

function history(store, url) {
  let cursor = cursorOf(url)
  if (cursor === null) return fail('Invalid sequence number.', 400)
  const end = store.state.seq,
    encoder = new TextEncoder()
  let prefix = '{"balls":['
  return new Response(
    new ReadableStream({
      pull(controller) {
        const rows = store.balls(cursor, Math.min(128, Math.max(0, end - cursor)))
        const page = rows.map((b) => JSON.stringify(b)).join(',')
        if (rows.length) cursor = rows.at(-1).seq
        const done = cursor >= end
        controller.enqueue(encoder.encode(prefix + page + (done ? ']}' : '')))
        if (done) controller.close()
        prefix = ','
      }
    }),
    { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } }
  )
}

// The shared handlers use only these response methods and next() middleware.
export async function makeRouter(runtime) {
  const routes = new Map(),
    common = []
  function router(prefix) {
    const register =
      (method) =>
      (path, ...handlers) => {
        routes.set(method + ' ' + prefix + (path === '/' ? '' : path), [...common, ...handlers])
      }
    return {
      get: register('GET'),
      post: register('POST'),
      use: (_path, handler) => common.push(handler)
    }
  }
  await installRoutes({ ...runtime, app: router(''), api: router('/api/matches/demo') })
  return async (request, url) => {
    if (request.method === 'GET' && url.pathname === '/api/health') {
      const response = json({ status: 'ok' })
      response.headers.set('X-Match-Time', String(Date.now()))
      return response
    }
    if (request.method === 'GET' && url.pathname === '/api/matches/demo/balls')
      return history(runtime.store, url)
    const route = routes.get(request.method + ' ' + url.pathname.replace(/\/$/, ''))
    if (!route) return fail('Unknown endpoint.', 404)
    const req = {
      ip: request.headers.get('CF-Connecting-IP') || 'local',
      headers: {
        authorization: request.headers.get('Authorization'),
        'content-type': request.headers.get('Content-Type')
      }
    }
    if (request.method === 'POST') {
      if (+request.headers.get('content-length') > 8192) return fail('Body too large.', 413)
      let text = ''
      if (request.body) {
        const reader = request.body.getReader(),
          decoder = new TextDecoder()
        let size = 0
        while (true) {
          const part = await reader.read()
          if (part.done) break
          size += part.value.length
          if (size > 8192) {
            await reader.cancel()
            return fail('Body too large.', 413)
          }
          text += decoder.decode(part.value, { stream: true })
        }
        text += decoder.decode()
      }
      try {
        req.body = JSON.parse(text || '{}')
      } catch {
        return fail('Invalid JSON.', 400)
      }
    }
    let result,
      status = 200,
      index = 0
    const res = {
      status(n) {
        status = n
        return res
      },
      json(value) {
        result = json(value, status)
        return result
      },
      sendStatus(n) {
        result = new Response(null, { status: n })
        return result
      }
    }
    const next = () => route[index++](req, res, next)
    await next()
    return result || fail('No response.', 500)
  }
}
