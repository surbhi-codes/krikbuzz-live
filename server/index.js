import { createApp } from './app.js'
import { ballIntervalMs } from './simulator.js'
const env = process.env
const local = env.NODE_ENV !== 'production'
if (local && env.AI_BASE_URL === undefined) {
  env.AI_BASE_URL = 'http://127.0.0.1:11434/v1'
  env.AI_MODEL = 'gemma3:4b'
}
const { server, close } = await createApp({
  env,
  file: env.DB_PATH || 'data/krikbuzz.sqlite',
  interval: ballIntervalMs,
  seed: true
})
const port = Number(env.PORT || 3000)
server.listen(port, env.HOST || (local ? '127.0.0.1' : '0.0.0.0'), () =>
  console.log('Krikbuzz Live on port ' + port)
)
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, async () => {
    await close()
    process.exit(0)
  })
