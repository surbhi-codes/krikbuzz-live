# Krikbuzz Live architecture

## Cloudflare runtime

The static React bundle is served by Workers Assets. Requests to `/api/*` and `/ws` reach a single SQLite-backed Durable Object named `demo`. [cloud/worker.js](cloud/worker.js) runs the timer, broadcasts events and requests classification through the Workers AI binding. The object owns the match clock even when there are no spectators. A 12-second persistent alarm can restart the timer after eviction. Both paths check the last ball timestamp before advancing. Interruptions can delay a ball. The deployed clock targets 1.5 seconds. The local Node server below has its own 2.4-second clock.

The two runtimes share the cricket engine, authorization, routes, prediction settlement, question rules and response validation. [cloud/storage.js](cloud/storage.js) writes each delivery immediately into a page of up to 128 records and records the selected commentary variant. A synchronous transaction also settles predictions and saves a score checkpoint every 32 deliveries or at the end of an innings. On restart it reloads the last checkpoint and applies later events in order. Never rearrange persisted event fields or commentary variant IDs without a data migration.

The target clock creates at most 57,600 scheduled balls per day under normal operation. With 7,200 alarm schedules, 1,800 regular checkpoints, innings boundaries and commentary patches, expected simulator usage is roughly 68,000 SQL rows written per day before fan activity. This is an estimate. Check actual usage in the Cloudflare dashboard. Admin simulation, users, model errors and other applications on the same account consume additional quota. If the daily AI allowance runs out, fallback rules continue. Exhausting the database allowance can interrupt the service. WebSocket reconnect should always supply the last applied sequence. Replaying months of history from zero can be expensive even with grouped reads.

## Standalone Node design

```mermaid
flowchart TD
  R[React mobile and desktop] -->|REST + bearer| A[Express API]
  A -->|accounts, chat, picks, queries| D[(SQLite in WAL mode)]
  T[2.4 second timer or admin] --> C[Cricket engine]
  C -->|score + ball + points in one transaction| D
  D -->|committed delivery| H[ws match room]
  H -->|ordered events| R
  R -->|reconnect with since| H
  H -->|ordered replay pages| D
  A -->|moderation and intent| L[AI adapter]
  C -. after broadcast .-> L
  L -->|validated wording| D
  L -->|commentary and recap patches| H
  R --> O[Last public score in local storage]
  S[Service worker] -->|offline shell| R
```

One Node process serves the site, REST API and WebSocket endpoint from the same origin. The single match is `demo`. The timer runs without connected fans. A new database starts with 46 simulated deliveries, then the live generator picks weighted outcomes. One round contains a maximum of two 20-over innings. India bats first. The match ends at the target, 10 wickets or 120 legal balls in the chase. The next delivery starts a new round. The sequence never resets.

## Tables and invariants

| Table | Key and contents |
|---|---|
| users | Numeric ID, unique normalized email, public name, salted scrypt hash, role |
| sessions | Token digest, user reference and seven-day expiration |
| matches | ID and materialized score JSON with batters, bowlers, first innings, next open pick, latest recap |
| balls | Composite key (match, seq), immutable event JSON, updatable commentary and source |
| predictions | Unique (match, round, innings, over, userId), bucket, nullable points |
| chat | ID, match, user reference, message text, server timestamp. Indexed by match and ID |

SQLite stores both the event history and a precomputed current score. Duplicating the score saves a full replay on startup. A single synchronous transaction writes both, plus any over settlement. In-memory state advances after commit. A rollback leaves the previous state intact. Model patches have no permission to change score fields.

Cricket is simplified. Wides and no-balls add one extra, no runs off the bat and no legal ball. The demo has no byes, free hits, run-outs, rain adjustments or super overs. A wicket dismisses the striker. Singles rotate strike. A completed over rotates it again. The over number in the API starts at 1. Commentary 7.3 means the third legal slot in over 8. An illegal ball can repeat a slot. Only seq uniquely identifies a delivery.

## Ordering and recovery

1. The initial HTTP snapshot carries the score and the last 60 deliveries. The client opens a socket using that exact sequence.
2. The server pages through rows after the cursor in ascending order, up to 128 at a time. A reconnecting socket is kept out of the live set during replay. It can yield between pages so other fans still get deliveries.
3. Once caught up, the last cursor check and room insertion run synchronously. There is no await in that section. A final snapshot refreshes score, leaderboard and recent chat.
4. Live deliveries include state. Replay events are compact. The client advances its cursor in order, skips duplicates and closes on gaps to trigger retry. A full reload refreshes the current snapshot. Historical deliveries remain available over HTTP.
5. Heartbeats terminate dead sockets. Live clients with more than 1 MiB of queued data are disconnected so they can replay later. REST history streams in pages up to the sequence observed at request start.

Delivery is recoverable with a cursor and duplicate checks. There is no promise of exactly-once network transport. Chat and ranking updates refresh from snapshots. Only ball events have the strict replay contract.

## Prediction rules

The current open over is available as `pick` in match state. A pick closes on the first delivery including extras. Before the first ball of a new over, that over remains open. When it starts, the following over opens. The round advances when the final innings ends. A shortened final over is scored on actual runs. Pending entries for an over that never happens are voided. The top 100 are ordered by cumulative points, exact hits, then user ID. An exact bucket earns 10, adjacent earns 3, otherwise 0.

## AI trust boundary

The provider speaks an OpenAI-compatible chat completions protocol. The server restricts outputs to an allowlist. It never executes model text or uses it to set statistics. Commentary uses reviewed templates, some drafted with Gemma, and model selection. The localhost adapter serializes and caches one choice per outcome to protect slow CPUs. The remote adapter chooses per event. Each delivery ships immediately with safe text and can receive a patch keyed by seq. A completed innings gets a three-item recap. The model can prioritize one of four facts. A saved fallback is ready even when the model is unavailable.

Questions are restricted to a small English vocabulary and supported intents for the current innings. Model classification is checked against the supported patterns. The scorecard supplies every number. Unsupported questions receive a refusal. Narrow rules can reject a valid paraphrase or misinterpret a question. The chat filter runs before model classification and publication. If the model fails, only the local filter remains. This is a demo availability trade-off. Moderation can miss disguised abuse. In production add review, multilingual evaluation and stronger fail-closed handling.

The model receives chat text, questions or cricket facts. Opt-in voice input also sends audio for transcription. Never send credentials in questions or chat. Auth uses server-side sessions, random tokens and role lookups. The client keeps its bearer token in session storage. Only public score data goes to the offline cache.

## Three bonus paths

- **Offline.** The service worker caches a fixed list of interface files. The page saves the latest public match state separately, removing chat, leaderboard and user data. API responses never enter the shell cache. Offline status includes the last ball time.
- **Voice.** The hosted page samples mono audio at 16 kHz. The Worker accepts up to 256,000 bytes of PCM16 and constructs the WAV header itself. Whisper supplies only a transcript. The normal Ask handler still validates intent and reads the score. SQLite stores daily request counts, capped at 100 per UTC day. An in-memory cooldown limits repeated requests from the same address. The app does not persist the audio.
- **Web Push.** A device opts in with a browser subscription. SQLite keeps the endpoint, subscriber keys and expiry for ten minutes. The service checks the push provider host and rejects redirects. On a wicket it broadcasts the ball first, then signs and encrypts separate requests in the background with up to four concurrent sends. A 404 or 410 removes a stale subscription. Each wicket also clears expired rows. The service worker displays notifications and handles clicks without an open match tab. This demo caps background subscriptions at 40 to limit outbound work. Fans beyond capacity can still use open-tab alerts. Push delivery is best effort and replay never triggers past wickets.

## What changes at 100,000 fans

First measure connection count, outgoing bytes, event-loop lag, backlog, reconnect bursts and database time. The room currently serializes each broadcast once but performs one send per socket. Repeated full score snapshots and fan chat multiply bandwidth. SQLite and synchronous queries compete with the clock. A hot match can overwhelm one process.

For multiple instances use a single elected writer, a shared transactional store with a unique match sequence and an outbox, durable replay, Redis pub/sub for live delivery, and distributed rate limits. Subscribe before reading history and buffer live messages while replaying. Use smaller deltas, cached standings and bounded per-socket queues. Put static assets behind a CDN and test regional latency, provider limits and failover. These are planned changes. The submitted implementation target is one always-on process with persistent disk.
