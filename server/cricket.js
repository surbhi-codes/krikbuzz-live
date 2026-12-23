export const teams = [
  {
    code: 'IND',
    name: 'India',
    players: [
      'R. Sharma',
      'S. Gill',
      'V. Kohli',
      'S. Yadav',
      'R. Pant',
      'H. Pandya',
      'R. Jadeja',
      'A. Patel',
      'K. Yadav',
      'J. Bumrah',
      'A. Singh'
    ]
  },
  {
    code: 'AUS',
    name: 'Australia',
    players: [
      'T. Head',
      'M. Marsh',
      'J. Inglis',
      'G. Maxwell',
      'T. David',
      'M. Stoinis',
      'P. Cummins',
      'M. Starc',
      'A. Zampa',
      'J. Hazlewood',
      'N. Ellis'
    ]
  }
]
export const buckets = ['0-5', '6-10', '11+']
export function points(predicted, runs) {
  const actual = runs < 6 ? 0 : runs <= 10 ? 1 : 2
  return [10, 3, 0][Math.abs(buckets.indexOf(predicted) - actual)]
}
export const overs = (n) => Math.floor(n / 6) + '.' + (n % 6)
export const rate = (runs, legal) => (legal ? +((6 * runs) / legal).toFixed(2) : 0)
export const outcomes = [
  '0',
  '0',
  '0',
  '0',
  '0',
  '0',
  '1',
  '1',
  '1',
  '1',
  '1',
  '1',
  '1',
  '1',
  '2',
  '2',
  '2',
  '4',
  '4',
  '4',
  '6',
  '6',
  'W',
  'Wd',
  'Nb'
]
export function recap(s, focus = 'batting') {
  const star = [...s.batters].sort((a, b) => b.runs - a.runs)[0]
  const bowler = [...s.bowlers].sort((a, b) => b.wickets - a.wickets || b.legal - a.legal)[0]
  const facts = {
    batting: star.runs
      ? star.name + ' scored ' + star.runs + ' off ' + star.balls + ' balls.'
      : 'No runs came off the bat.',
    bowling: bowler.name + ' took ' + bowler.wickets + ' for ' + bowler.runs + '.',
    boundaries:
      'The batters hit ' +
      s.batters.reduce((n, b) => n + b.fours, 0) +
      ' fours and ' +
      s.batters.reduce((n, b) => n + b.sixes, 0) +
      ' sixes.',
    pace: 'The run rate was ' + s.runRate.toFixed(2) + ' per over.'
  }
  const order = [focus, ...Object.keys(facts).filter((k) => k !== focus)]
  return {
    seq: s.seq,
    title:
      s.batting +
      ' finished on ' +
      s.runs +
      '/' +
      s.wickets +
      ' in ' +
      s.overs +
      ' overs. ' +
      (s.result || 'Australia need ' + (s.runs + 1) + ' to win.'),
    highlights: order.slice(0, 3).map((k) => facts[k])
  }
}
export function initial(round = 1, seq = 0, first = null) {
  const innings = first ? 2 : 1
  return {
    round,
    seq,
    innings,
    first,
    target: first ? first.runs + 1 : null,
    batting: teams[innings - 1].code,
    runs: 0,
    wickets: 0,
    legal: 0,
    overs: '0.0',
    runRate: 0,
    overRuns: 0,
    extras: 0,
    striker: 0,
    partner: 1,
    thisOver: [],
    ended: false,
    result: null,
    batters: teams[innings - 1].players.map((name) => ({
      name,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      out: false
    })),
    bowlers: teams[2 - innings].players
      .slice(6)
      .map((name) => ({ name, runs: 0, legal: 0, wickets: 0 }))
  }
}
export function nextPick(s) {
  if (s.ended)
    return { round: s.round + (s.innings === 2 ? 1 : 0), innings: 3 - s.innings, over: 1 }
  const over = Math.floor(s.legal / 6) + 1 + (s.thisOver.length ? 1 : 0)
  if (over > 20)
    return { round: s.round + (s.innings === 2 ? 1 : 0), innings: 3 - s.innings, over: 1 }
  return { round: s.round, innings: s.innings, over }
}
// A delivery is applied to a new state so a failed commit never changes the live score.
export function deliver(prev, outcome, ts = Date.now()) {
  if (!outcomes.includes(outcome)) throw Error('Unknown delivery')
  const s = prev.ended
    ? prev.innings === 1
      ? initial(prev.round, prev.seq, prev)
      : initial(prev.round + 1, prev.seq)
    : structuredClone(prev)
  const over = Math.floor(s.legal / 6) + 1
  const position = (s.legal % 6) + 1
  const legal = outcome !== 'Wd' && outcome !== 'Nb'
  const wicket = outcome === 'W'
  const runs = legal ? (wicket ? 0 : Number(outcome)) : 1
  const batter = s.batters[s.striker],
    bowler = s.bowlers[(over - 1) % 5]
  const swap = () => {
    ;[s.striker, s.partner] = [s.partner, s.striker]
  }
  s.seq++
  s.runs += runs
  s.overRuns += runs
  s.thisOver.push(outcome)
  bowler.runs += runs
  if (legal) {
    s.legal++
    bowler.legal++
    batter.balls++
    batter.runs += runs
    if (runs === 4) batter.fours++
    if (runs === 6) batter.sixes++
    if (wicket) {
      batter.out = true
      bowler.wickets++
      s.wickets++
      if (s.wickets < 10) s.striker = s.wickets + 1
    } else if (runs % 2) swap()
  } else s.extras++
  s.overs = overs(s.legal)
  s.runRate = rate(s.runs, s.legal)
  const overComplete = legal && position === 6
  s.ended = s.legal === 120 || s.wickets === 10 || (s.target !== null && s.runs >= s.target)
  if (s.ended && s.target) {
    s.result =
      s.runs >= s.target
        ? 'Australia won by ' + (10 - s.wickets) + ' wkts'
        : s.runs === s.target - 1
          ? 'Match tied'
          : 'India won by ' + (s.target - 1 - s.runs) + ' runs'
  }
  const ball = {
    type: 'ball',
    matchId: 'demo',
    seq: s.seq,
    round: s.round,
    innings: s.innings,
    over,
    ball: position,
    label: over - 1 + '.' + position,
    batting: s.batting,
    batter: batter.name,
    bowler: bowler.name,
    outcome,
    legal,
    wicket,
    runs,
    overRuns: s.overRuns,
    overComplete,
    inningsEnd: s.ended,
    ts,
    score: {
      runs: s.runs,
      wickets: s.wickets,
      overs: s.overs,
      legalBalls: s.legal,
      runRate: s.runRate
    }
  }
  if (overComplete) {
    swap()
    s.lastOver = s.thisOver
    s.thisOver = []
    s.overRuns = 0
  }
  s.pick = nextPick(s)
  s.last = ball
  s.recap = s.ended ? recap(s) : prev.recap
  return { state: s, ball }
}
