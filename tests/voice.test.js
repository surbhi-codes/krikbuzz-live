import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openStore } from '../server/store.js'
import { voiceHandler } from '../cloud/voice.js'

test('voice wraps a limited PCM clip as WAV and enforces per-device and daily budgets', async (t) => {
  const store = openStore(':memory:')
  t.after(() => store.db.close())
  let calls = 0
  const handler = voiceHandler(store.sql, {
    run: async (model, { audio }) => {
      calls++
      const wav = Buffer.from(audio, 'base64')
      assert.ok(model.includes('whisper'))
      assert.equal(wav.readUInt32LE(24), 16000)
      assert.equal(wav.readUInt32LE(40), 32000)
      assert.equal(wav.length, 32044)
      return { text: ' Who is the top scorer? ' }
    }
  })
  const record = (size, ip = 'one') =>
    handler(
      new Request('https://example.org/', {
        method: 'POST',
        headers: {
          'content-type': 'application/octet-stream',
          'content-length': String(size),
          'CF-Connecting-IP': ip
        },
        body: Buffer.alloc(size)
      })
    )
  assert.equal((await record(256002)).status, 400)
  assert.equal((await record(123)).status, 400)
  assert.equal((await (await record(32000)).json()).question, 'Who is the top scorer?')
  assert.equal((await record(32000)).status, 429)
  store.sql('UPDATE voice_usage SET requests=100').run()
  assert.equal((await record(32000, 'two')).status, 429)
  assert.equal(calls, 1)
})
