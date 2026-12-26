import test from 'node:test'
import assert from 'node:assert/strict'
import { initial, deliver, points, nextPick } from '../server/cricket.js'
import { ballIntervalMs, seedOpening } from '../server/simulator.js'
const play = (...xs) => xs.reduce((s, x) => deliver(s, x).state, initial())
test('demo clock spaces deliveries by 2.5 seconds and gives a normal over 15 seconds', () => {
  const now = 1_800_000_000_000
  const times = []
  seedOpening((_, ts) => times.push(ts), now)
  assert.equal(ballIntervalMs, 2500)
  assert.equal(times.at(-1), now)
  for (let i = 1; i < times.length; i++) assert.equal(times[i] - times[i - 1], 2500)
  assert.equal(times[6] - times[0], 15000)
})
test('extras are sequenced and close betting even before a legal ball', () => {
  const s = play('Wd', 'Nb')
  assert.deepEqual([s.seq, s.runs, s.overs, s.runRate, nextPick(s).over], [2, 2, '0.0', 0, 2])
  const end = play('Wd', 'Nb', '1', '2', '0', '4', '0', 'W')
  assert.deepEqual(
    [end.runs, end.wickets, end.overs, end.runRate, end.last.overRuns],
    [9, 1, '1.0', 9, 9]
  )
  assert.equal(end.batters[1].out, true)
  assert.equal(end.striker, 0)
  assert.equal(end.pick.over, 2)
})
test('innings and rounds roll without resetting sequence numbers', () => {
  const a = play(...Array(10).fill('W'))
  const b = deliver(a, 'Wd').state
  assert.equal(b.result, 'Australia won by 10 wkts')
  assert.equal(b.first.wickets, 10)
  assert.equal(b.recap.highlights.length, 3)
  assert.match(b.recap.title, /Australia won/)
  const c = deliver(b, '6').state
  assert.deepEqual([c.round, c.innings, c.seq, c.runs], [2, 1, 12, 6])
  assert.equal(play(...Array(120).fill('0')).ended, true)
})
test('bucket edges, neighbours and misses', () => {
  assert.deepEqual(
    [5, 6, 10, 11].map((r) => points('0-5', r)),
    [10, 3, 3, 0]
  )
  assert.deepEqual(
    [5, 6, 10, 11].map((r) => points('11+', r)),
    [0, 3, 3, 10]
  )
})
