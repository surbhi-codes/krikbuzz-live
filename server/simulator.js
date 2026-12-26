// One clock for the hosted match, local server, seeded history and load tests.
export const ballIntervalMs = 2500

const opening =
  '1 0 4 2 1 0 0 1 6 0 1 1 Wd 2 0 1 4 1 W 0 4 1 1 0 2 1 1 4 0 0 1 6 0 4 1 1 2 0 1 0 4 W 1 2 0 6'.split(
    ' '
  )

export function seedOpening(tick, now = Date.now()) {
  // End the seed at startup so the first scheduled ball follows one interval later.
  const start = now - (opening.length - 1) * ballIntervalMs
  opening.forEach((outcome, i) => tick(outcome, start + i * ballIntervalMs))
}
