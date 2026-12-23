// Run manually when editing the offline commentary library. Never trust raw
// output on the live feed. Check the claims in each draft before including it.
import { writeFileSync, mkdirSync } from 'node:fs'
mkdirSync('.cache', { recursive: true })
const drafts = {}
for (const [event, meaning] of Object.entries({
  0: 'a dot ball',
  1: 'one run',
  2: 'two runs',
  4: 'four runs',
  6: 'six runs',
  W: 'a wicket, the batter is out',
  Wd: 'a wide (one extra)',
  Nb: 'a no-ball (one extra)'
})) {
  const response = await fetch('http://127.0.0.1:11434/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'gemma3:4b',
      max_tokens: 105,
      temperature: 0.55,
      messages: [
        {
          role: 'user',
          content:
            'Write 3 different short live cricket commentary lines for ' +
            meaning +
            '. Each one must mention the outcome. Use BATTER and BOWLER as literal names. No shot direction or dismissal method, no previous history, no claims beyond that one ball. One sentence per line. No numbering. No explanation.'
        }
      ]
    })
  })
  drafts[event] = (await response.json()).choices[0].message.content
  console.log(event, drafts[event])
  writeFileSync('.cache/drafts.json', JSON.stringify(drafts, null, 2))
}
