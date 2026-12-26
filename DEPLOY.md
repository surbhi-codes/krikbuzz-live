# Deployment checklist

The hosted demo is [Krikbuzz Live](https://krikbuzz-live.matchdesk-42156e.workers.dev/). It has its own database. The service remains deployed when the laptop is off. No scheduled shutdown is configured. The public URL has already been created. Use the deployment steps only for a new setup or a reviewed update.

### Competition checks on December 26, 2026

| Requirement | Evidence and remaining checks |
| --- | --- |
| M1 · Authorization | Tested signup with an attempted admin role, login, 403 for fan simulation, logout and 401 for the revoked session on HTTPS. Admin simulation succeeds in isolated tests. No shared production admin credentials. |
| M2 · Scoring | Recomputed the first 283 public deliveries. Scores, legal counts, overs, run rates, batters, bowlers and next pick matched after two completed innings. |
| M3 · Realtime | Tested secure WebSocket replay against the HTTP history. Validate with `npm.cmd run load -- https://krikbuzz-live.matchdesk-42156e.workers.dev`. Keep both raw latency and clock offset in any report. |
| M4 · Predictions | Duplicate rejection, live standings and settling points verified in tests. Checked the public leaderboard and invalid input without adding artificial scores. |
| M5 · Chat | Local cloud emulator verified five allowed attempts in ten seconds and 429 on the sixth, plus 422 for abuse. The hosted AI classified synthetic cheering and abuse correctly in a separate check. No public chat messages were posted during validation. |
| M6 · AI | The hosted answer to "Who is the top scorer?" used the model and scorecard. A future result was refused. The first 237 post-seed events had model-selected lines when checked. Reusing a verified template choice is distinct from issuing 237 inference requests. |
| M7 · UX | Fresh mobile browser session received live updates, reloaded offline, displayed both scorecard tables and reconnected. |
| Optional | Verified a hosted three-highlight innings recap and both offline scorecard tables. The hosted mic transcribed a synthetic “Who is the top scorer?” and the answer used model+scorecard. After the match tab closed, the Edge service worker received a push for sequence 13061. Match history confirmed that wicket. Opt-out returned HTTP 200. Redis is omitted. |

These checks are samples. They do not establish future uptime or the organizer's score. Recheck the live link before locking the submission.

## Cloudflare Workers Free

1. Use a Workers Free account with an available workers.dev subdomain. No GitHub integration or external LLM key is required. Confirm the account is on Free and check its existing usage before deploying.
2. Run `npm.cmd ci`, `npm.cmd test`, `npm.cmd run cloud:check`. For a local test use `npm.cmd run cloud:dev`, then `npm.cmd run load -- http://127.0.0.1:8787` from a second terminal.
3. Sign in using `npx.cmd wrangler login --use-keyring`. Review the account and permissions in the browser. If needed, register the free workers.dev subdomain in Workers & Pages. Verify the Worker name is available. Publish with `npm.cmd run cloud:deploy`. The deployment includes the static web assets, the match object, and the AI binding. Keep the match object migration and the same Worker name on later upgrades.
4. Open the HTTPS URL and verify /api/health, /api/matches/demo, multiple increasing sequence numbers, a working secure WebSocket, and a non-null AI lastSuccess after model inference. Test `npm.cmd run load -- https://YOUR-HOST` from a machine with an accurate clock. Watch for recovery after reconnecting without a full page reload.
5. Keep the service deployed and the account active through January 31, 2027. Check daily request counts, duration, rows read, rows written, storage and AI usage. Free limits are shared across the account. This plan has no uptime guarantee. If an alarm is interrupted, check the match sequence and logs. Never delete the Durable Object or rename the binding to fix an outage.

See [Durable Object quotas](https://developers.cloudflare.com/durable-objects/platform/pricing/), [alarm behaviour](https://developers.cloudflare.com/durable-objects/api/alarms/) and [AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/).

### Bonus configuration and free limits

For a fresh installation, run `npm.cmd run push:keys` once. The command creates an ignored file named `.env.push`. Keep it separate from all other secrets and use `npm.cmd run build` followed by `npx.cmd wrangler deploy --secrets-file .env.push` for the first push-enabled deployment. The existing deployment already has its signing secret. Replacing it would require browsers to subscribe again. For your own host, set VAPID_CONTACT to a valid HTTPS contact page or mailto address.

The [Granite model](https://developers.cloudflare.com/workers-ai/models/granite-4.0-h-micro/) falls under the [standard text generation limit](https://developers.cloudflare.com/workers-ai/platform/limits/) of 300 requests per minute. The free account also has a shared daily allocation of 10,000 neurons. Commentary reuses model decisions for 15 minutes per outcome. The server allows up to four concurrent text requests and can fall back to rules. Voice has a separate app limit of 100 short recordings per UTC day. At the [published Whisper rate](https://developers.cloudflare.com/workers-ai/platform/pricing/), 800 seconds would use approximately 622 neurons before any rounding. Check account usage, since model and platform limits can change.

The standalone Docker workflow below is optional. It does not apply to the Worker deployment.

This is a plan based on the screenshots supplied with the project. Check the live portal for changes before acting. It lists Sunday, December 27 at 11:59 PM IST as the deadline, says links lock on submission and asks for availability through January 31.

## December 23 · Understand the working local build

1. Open the app. Predict one over, watch the leaderboard and ask a question.
2. Run the automated tests. Work through Steps 1–3 of [INTERVIEW.md](INTERVIEW.md).
3. Inspect the history with `git log --oneline`. Check commit author information before publishing. Public Git history can reveal an author email.
4. The screenshot mentions commits across five days. Work started locally on December 23. That leaves only four calendar dates through December 26. Ask the organizer how the checklist applies. Preserve genuine timestamps. Do not backdate commits or claim activity on earlier days.

## December 24 · Prepare a public repository and a host

Do these steps only after you decide to publish.

1. Review each tracked file, `git status`, `git log -p` and `git ls-files`. Make sure no tokens, personal data, service keys, private practice notes, test database or .env were committed. Review the example environment file separately. If any real secret appeared, revoke it before publishing.
2. Create a new empty public GitHub repository. The screenshot asks for a public repo created after December 21, 12 AM. Copy the HTTPS remote URL. Replace YOUR-ACCOUNT in these commands. Check for an existing remote before adding one.

```powershell
git remote -v
git remote add origin https://github.com/YOUR-ACCOUNT/krikbuzz-live.git
git push -u origin HEAD:main
```

3. Choose an always-on Docker web service or a VM that supports WebSocket upgrades and a persistent volume. Confirm the plan's cost, memory, uptime and disk retention first. The service must stay running when your laptop is off. Static-only hosting cannot run the timer or WebSocket hub.
4. Deploy the repository root with the provided Dockerfile. Run one instance. Mount a writable persistent volume at `/data`. The image runs as user `node`, so ensure that user can write there. Use the host's assigned PORT or 3000. Set health path `/api/health`. Enable HTTPS, secure WebSockets and forwarding of the upgrade headers.
5. Use the host's secret settings for `AI_BASE_URL`, `AI_MODEL` and `AI_API_KEY`. Use a compatible provider and check quota and data handling before enabling it. The hosted server cannot use Ollama on your laptop. The demo produces about 34,560 live balls per day, so per-ball model calls can cost money. Check daily pricing and limits before deploying. Keep admin secrets private. Omit them if no admin login is needed.
6. Check logs for model failures. Review the site's cookie-free bearer flow, browser permissions and privacy behaviour. Set alerts for service downtime, disk capacity and AI cost.

Optional local container test on a machine with Docker installed, using a dedicated non-public environment file named `.env.docker` with hosted AI settings.

```powershell
docker build -t krikbuzz-live .
docker run --rm -p 127.0.0.1:3100:3000 --env-file .env.docker -v krikbuzz-data:/data krikbuzz-live
```

## December 25 · Test the public deployment

- Open the HTTPS link in a private window and a phone on mobile data. Confirm the score advances without a login. Confirm /api/health and /api/matches work. Check for a secure WebSocket connection at /ws.
- Run `npm.cmd run load -- https://YOUR-HOST` from a clock-synced machine. Save actual latency results. Check all 250 deliveries, ordering, and maximum under one second. A local result does not establish performance on the public link.
- Disconnect a tab for a few balls and reconnect. Inspect the WebSocket sequence. Restart the hosted service once. Verify that your account, predictions, chat and sequence persist. If anything resets, check the volume before continuing.
- Use an ordinary fan to test a prediction and a duplicate, chat, a refusal, and an answer you can check against the card. Check a newly delivered ball later for model source, and confirm the provider is actually responding. Try the offline scorecard, optional voice question and browser wicket alerts.
- Practise Steps 4–7 in the guide. Make a small improvement yourself, test it, and record your actual work.

## December 26 · Rehearse and review

Do a timed mock interview. Fill the actual repository and live URLs into your own checklist, review the rules again and confirm both links still work. Be honest about AI assistance and what you understand. The portal declaration is yours to evaluate and accept. Do not submit until the facts and links are correct.

### Draft three-line project description

Krikbuzz Live lets fans follow a simulated T20, predict overs, chat and ask questions about the score.  
React, Node, SQLite and WebSockets deliver live balls and ordered replay, with AI-assisted commentary and answers grounded in the scorecard.  
Next I would split the WebSocket load across servers and use a durable shared event log for recovery.

## Local evidence from development

- 18 automated tests passed, including the 2.5-second simulator clock, push encryption, subscription expiry and voice limits. Browser checks covered widths of 320, 390, 900 and 1440 pixels, signup, a pick, chat, Q&A, offline reload and recovery.
- After the bonus deployment, 50 live clients received 250 ordered events. The raw maximum was 1,722 ms. Six health checks before and after the run bounded the client clock lead at 1,591–1,685 ms, giving a conservative maximum delivery delay of 131 ms. Results vary with network conditions.
- After fixing the push provider request, one run including connection setup exceeded the target (1,090 ms raw maximum, 1,156 ms upper bound). The same test then passed at 180 ms upper bound. Those runs did not distinguish replay from live delivery, so the cause of the outlier is unknown.
- The revised test checks every sequence from the initial cursor, reports startup events separately, and times five shared balls after all sockets have joined. On the hosted app, balls 13088–13092 reached all 50 clients in order. No startup events were observed. Maximum raw delay was 154 ms with a clock offset range of −75 to 27 ms, giving an upper bound of 229 ms.
- A 50-client loopback test received five consecutive deliveries per client, 250 total. The measured p95 was 16 ms and maximum was 17 ms in that run. The isolated load test excludes model traffic.
- In an 80-second local AI test all 33 deliveries had model-selected wording by the final check. Local selection reuses one result per outcome. This was not a test of 33 independent inferences or hosted latency.
- The hosted HTTPS app passed a fresh-session mobile check with offline reload and recovery. Docker is optional and untested. Long-term uptime and microphone and notification permissions remain device- and service-dependent.
