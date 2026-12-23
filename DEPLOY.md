# Finish by December 26

This is a plan based on the screenshots supplied with the project. Check the live portal for changes before acting. It lists Sunday, December 27 at 11:59 PM IST as the deadline, says links lock on submission and asks for availability through January 31. No publication or submission has been made.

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
5. Use the host's secret settings for `AI_BASE_URL`, `AI_MODEL` and `AI_API_KEY`. Use a compatible provider and check quota and data handling before enabling it. The hosted server cannot use Ollama on your laptop. The demo produces about 36,000 live balls per day, so per-ball model calls can cost money. Check daily pricing and limits before deploying. Keep admin secrets private. Omit them if no admin login is needed.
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

- 12 automated tests passed. Browser checks covered widths of 320, 390, 900 and 1440 pixels, signup, a pick, chat, Q&A, offline reload and recovery.
- A 50-client loopback test received five consecutive deliveries per client, 250 total. The measured p95 was 16 ms and maximum was 17 ms in that run. The isolated load test excludes model traffic.
- In an 80-second local AI test all 33 deliveries had model-selected wording by the final check. Local selection reuses one result per outcome. This was not a test of 33 independent inferences or hosted latency.
- Docker, public HTTPS, incognito on the deployed host, uptime through January, and full browser permission flows remain to be verified.
