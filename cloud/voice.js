import { Buffer } from 'node:buffer'

// The browser sends raw mono PCM only. Construct a fixed-rate header here so
// an untrusted recording cannot claim an arbitrarily long duration.
export function wave(pcm) {
  const header = Buffer.alloc(44)
  header.write('RIFF')
  header.writeUInt32LE(36 + pcm.length, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(16000, 24)
  header.writeUInt32LE(32000, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([header, pcm])
}

export function voiceHandler(sql, ai) {
  const recent = new Map()
  const reply = (body, status = 200) =>
    Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
  const fail = (error, status) => reply({ error }, status)
  sql('CREATE TABLE IF NOT EXISTS voice_usage(day TEXT PRIMARY KEY,requests INTEGER)').run()
  return async (request) => {
    if (!ai) return fail('Voice service unavailable. Please type your question.', 503)
    if (request.headers.get('content-type') !== 'application/octet-stream')
      return fail('Expected microphone audio.', 415)
    const size = Number(request.headers.get('content-length'))
    if (size < 8000 || size > 256000 || size % 2 || !Number.isInteger(size) || !request.body)
      return fail('Record between a quarter second and eight seconds.', 400)
    const ip = request.headers.get('CF-Connecting-IP') || 'local'
    const now = Date.now()
    for (const [address, time] of recent) if (now - time >= 10000) recent.delete(address)
    if (recent.has(ip)) return fail('Wait a few seconds before recording again.', 429)
    const pcm = Buffer.alloc(size)
    let n = 0
    for await (const chunk of request.body) {
      if (n + chunk.length > size) return fail('Recording too long.', 413)
      pcm.set(chunk, n)
      n += chunk.length
    }
    if (n !== size) return fail('Incomplete recording.', 400)
    recent.set(ip, Date.now())
    const day = new Date().toISOString().slice(0, 10)
    const usage = sql(
      'INSERT INTO voice_usage VALUES(?,1) ON CONFLICT(day) DO UPDATE SET requests=requests+1 WHERE requests<100 RETURNING requests'
    ).get(day)
    if (!usage) return fail('Daily voice limit reached. Please type your question.', 429)
    try {
      const result = await ai.run('@cf/openai/whisper-large-v3-turbo', {
        audio: wave(pcm).toString('base64'),
        language: 'en',
        task: 'transcribe',
        vad_filter: true
      })
      const question = result.text?.trim()
      if (!question || question.length > 240)
        return fail('Try a short, clear cricket question.', 422)
      return reply({ question })
    } catch {
      return fail('Voice service unavailable. Please type your question.', 503)
    }
  }
}
