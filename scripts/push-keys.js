import { generateKeyPairSync } from 'node:crypto'
import { writeFileSync, existsSync } from 'node:fs'

const path = '.env.push'
if (existsSync(path)) {
  console.log('Keeping existing .env.push. Rotating this key would invalidate subscriptions.')
} else {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  const jwk = privateKey.export({ format: 'jwk' })
  writeFileSync(path, "VAPID_PRIVATE_KEY='" + JSON.stringify(jwk) + "'\n", {
    flag: 'wx',
    mode: 0o600
  })
  console.log('Created private .env.push. Keep it out of Git and back it up securely.')
}
