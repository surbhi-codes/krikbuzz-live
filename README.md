# Krikbuzz Live

[Open the live match](https://krikbuzz-live.matchdesk-42156e.workers.dev/) · [Check API health](https://krikbuzz-live.matchdesk-42156e.workers.dev/api/health)

Follow a simulated India–Australia T20, predict the next over, chat and ask questions about the scorecard. The `demo` match targets one ball every 2.5 seconds on Cloudflare and local Node. Six deliveries take about 15 seconds. Wides and no-balls can extend an over. It loops across rounds and retains the delivery sequence, fans and rankings.

[Architecture and trade-offs](ARCHITECTURE.md) · [Learn and rehearse](INTERVIEW.md) · [Deployment and submission](DEPLOY.md)

## Run on Windows

Install Node 24.10 or later and npm. From this project folder in PowerShell run the following commands. Use `npm` in place of `npm.cmd` on macOS or Linux.

```powershell
npm.cmd ci
npm.cmd run dev
```

Open http://localhost:3000. Press Ctrl+C to stop. After frontend edits, run the dev command again to rebuild. For server-only edits restart with `npm.cmd start`. SQLite creates `data/krikbuzz.sqlite` automatically. The database, dependencies, secrets and build output stay out of Git.

### Cloudflare version

Run `npm.cmd run cloud:dev` to test the Worker at http://127.0.0.1:8787 with a separate local SQLite database and rules-only AI. Run `npm.cmd run cloud:check` to validate the production bundle without publishing it. The cloud configuration connects to IBM Granite 4.0 H Micro using the built-in Workers AI binding. There is no API key in the browser or repository. Each delivery type reuses its model-selected wording for 15 minutes. Names, runs and wickets come from the actual event.

The deployed app sends fan questions, chat messages and match facts to Workers AI. Voice questions also send a short microphone recording when you choose the mic. The app stores public chat and does not save recordings. Avoid posting personal information. Standalone accounts and private local data do not migrate to the hosted match.

### Test logins

- Guest viewing, history, leaderboard and Ask work without signing in.
- For a fan, select **Sign in → New here? Create an account**. On a fresh local database try `fan@example.test`, display name `Demo Fan` and a new password you choose. Then sign out and sign back in. There is no shared privileged login.
- To test admin access locally, copy `.env.example` to `.env` if you have not created it. Set a fresh `ADMIN_EMAIL` and unique `ADMIN_PASSWORD` of at least 12 characters, then restart. Log in with those values. This seeds an account once. It cannot promote an existing fan or rotate a password. Use a disposable test database for role tests. Never publish admin credentials.
- The automated tests create their own isolated fan and admin accounts. No test credentials are needed to run them.

### AI configuration

Local development defaults to Ollama on `http://127.0.0.1:11434/v1` with `gemma3:4b`. Run `ollama list` to check the model. Start Ollama if needed. If you prefer a hosted service, put its OpenAI-compatible base URL ending before `/chat/completions`, its model ID and server-side API key in `.env`. The server appends `/chat/completions`. See [.env.example](.env.example) for variable names. The production image needs explicit AI settings. An empty `AI_BASE_URL` disables live model calls.

The model chooses among fact-checked commentary options, classifies questions and moderates fan text. Local Ollama caches one choice per outcome. The Cloudflare runtime refreshes these choices every 15 minutes, and the optional standalone remote API adapter selects per delivery. Model requests can fail or be skipped under load. Every delivery immediately has safe commentary. A patch can replace it later. Look at `ai.lastSuccess`, `ai.lastError` on the match snapshot and `source` on stored balls to distinguish model use from fallback. Questions are answered from current-innings data. Example prompts include “Who is the top scorer?”, “How many sixes?” and “What is the run rate?” Try “Who will win?” to see a refusal.

### Verification

| Command | What it checks |
|---|---|
| `npm.cmd test` | Cricket rules, persistence, auth, replay, chat, predictions, AI guardrails and slow inference |
| `npm.cmd run check:history` | Scan staged files and reachable commits for common private paths and credential patterns. Review the diff separately |
| `npm.cmd run browser` | Builds and exercises an isolated browser at four widths. Uses Edge on Windows, Playwright Chromium elsewhere |
| `npm.cmd run load` | Creates a temporary local server. Checks ordered catch-up, the gaps between five shared live balls and delivery delay across 50 clients |
| `npm.cmd run load -- https://YOUR-HOST` | Same test against your own live host. Use synchronized clocks and no trailing slash |

Browser tests save screenshots under `.cache/`. For non-Windows browser testing, install the Playwright Chromium binary with `npx playwright install chromium`. Offline mode needs one successful online load on localhost or HTTPS. Leave the server running during a demo.

The load test reports raw client time minus event time. A difference between device clocks can make that value misleading. The script also brackets clock offset using six requests to the same server before and after the test. It subtracts the lowest plausible clock offset from the worst raw measurement, giving a conservative delay estimate if both clocks are stable. It still requires all 250 ordered messages and an estimated maximum under one second.

## API

Send JSON. For authenticated calls use `Authorization: Bearer <token>`. All match routes below use `id=demo`.

| Method and path | Behaviour |
|---|---|
| GET /api/health | `{"status":"ok"}` |
| POST /api/auth/signup | email, password, name → token and fan user |
| POST /api/auth/login | email, password → token and user |
| POST /api/auth/logout | Revokes current bearer token |
| GET /api/matches | Object with a matches array |
| GET /api/matches/:id | Snapshot with seq, latest 60 deliveries, open pick, standings and chat |
| GET /api/matches/:id/balls?since=42 | Object with all balls after 42 in ascending order |
| WS /ws?matchId=demo&since=42 | Replayed balls, snapshot, live events. Only messages of type ball advance the cursor |
| POST /api/matches/:id/predictions | Fan. Send numeric innings and over from pick plus bucket 0-5, 6-10 or 11+. Optional round guards against stale requests |
| GET /api/matches/:id/predictions | Signed-in fan’s last ten entries |
| GET /api/matches/:id/leaderboard | Top 100 scored fans |
| POST /api/matches/:id/chat | Fan. Send text up to 280 characters. 422 for abuse and 429 on sixth request inside ten seconds |
| GET /api/matches/:id/chat | Recent messages |
| POST /api/matches/:id/ask | Send question up to 240 characters. Returns answer, source and seq |
| POST /api/matches/:id/simulate | Admin only. Generates one additional delivery |
| GET /api/matches/demo/push | Public application key for browser subscriptions |
| POST /api/matches/demo/push/subscribe or /push/unsubscribe | Browser PushSubscription JSON. Returns expiry in milliseconds or zero on removal |
| POST /api/matches/demo/voice | Hosted app only. Mono 16 kHz signed PCM16 with application/octet-stream. Returns a question for the regular Ask route |

## Feature status

M1–M7 are implemented with the limitations in [the architecture notes](ARCHITECTURE.md). G2 adds three highlights after an innings. G1 (two instances with Redis) is out of scope. The simulation simplifies cricket rules. The UI shows recent deliveries and REST provides complete history.

### Try the three bonus features

1. **Offline scorecard.** Open the match online once. Wait for Live, disconnect, reload and open Scorecard. Both tables show the last saved public score with its timestamp. Reconnect to resume.
2. **Voice Ask.** In Ask AI tap the microphone, allow it, say “Who is the top scorer?” and tap stop. The hosted app uses Whisper on Workers AI for up to eight seconds. Check the displayed transcript and answer. Cancel discards the clip before sending if still recording. Local Node uses browser speech recognition where supported. Typed questions work without the microphone.
3. **Wicket push.** Tap the bell and enable notifications. Check the displayed mode. Background mode works with the match tab closed. Leave the browser running and wait for a simulated wicket. Tap the bell again to disable. Alerts expire after ten minutes because the demo loops continuously. If the browser cannot subscribe, the dialog explains that alerts need an open tab. For local Node, run `npm.cmd run push:keys` once and restart. Keep the generated `.env.push` private.

## AI usage log

- Codex helped implement Web Push, offline caching, voice controls and regression tests. Cloudflare Whisper transcribes audio. The regular scorecard question handler supplies the answer.

- Codex helped design and implement the server, React interface, tests, build and documentation. It also ran local checks. Review the code and record your own changes and test results before submission.
- Image generation created the fictional night stadium background. It is not an actual photo from the venue.
- Local Gemma 3 drafted candidate lines via [draft-lines.js](scripts/draft-lines.js). The draft step is optional and separate from the build. Several suggestions confused a six with a single or invented dismissal details. Those were rejected. The runtime only accepts checked choices and renders stored facts.
- Initial continuous local inference timed out. The revised adapter groups requests by outcome. A simulated slow-provider test verifies that scoring proceeds before commentary finishes.
- The public build uses Cloudflare Workers AI and IBM Granite 4.0 H Micro. The cloud model classified a top-scorer question and selected live commentary. Invalid or missing output never becomes a numeric fact. Free-plan limits and ongoing operational checks are documented in DEPLOY.md.
