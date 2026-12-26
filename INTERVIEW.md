# Learn Krikbuzz Live by running it

Use simple English. Explain what the code actually does. If you have not tested something, say so. Your screenshot says the interview starts from the three lines you submit. Practise those last.

**Important deployment update.** The local Node version below uses a 2.5-second timer. The [public app](https://krikbuzz-live.matchdesk-42156e.workers.dev/) runs on Cloudflare Workers. One Durable Object owns the 2.5-second clock, persistent SQLite pages and socket list. A 12-second alarm helps recover the timer. Every ball is saved, with a score checkpoint every 32 deliveries and at each innings end. A restart replays the tail after that checkpoint. IBM Granite on Workers AI selects vetted wording, classifies fan questions and moderates chat. Wording choices are reused by outcome for 15 minutes. Cloudflare does not need the local Node process or your laptop. Read [the cloud runtime](cloud/worker.js) and [cloud storage](cloud/storage.js) before describing the public build.

## Step 1 · Run it and draw the journey of a ball

Run `npm.cmd run dev` in the project folder. Open http://localhost:3000. Watch the over change. In a second tab open http://localhost:3000/api/matches/demo/balls?since=0 on a fresh database. On a long-running match use a recent sequence instead of zero.

Read [the entry point](server/index.js), then find `tick` in [app.js](server/app.js). Draw four boxes on paper.

    Simulator → Score calculation → SQLite commit → WebSocket broadcast
                                                        ↓
                                              React updates the score

**Say it aloud.** Every 2.5 seconds my server creates a ball. I calculate the new score, save the ball and score together, then send the result to connected fans. The server keeps going even when no fan is watching.

**Why 2.5 seconds?** The brief allows up to three seconds between simulated balls. A six-delivery over gives fans about 15 seconds to predict the next over. Extras can extend that window. The one-second requirement is separate. It measures how quickly every connected fan receives each new delivery.

**Try this.** Stop the server with Ctrl+C, start it again, and compare the last sequence. It should continue from the database.

## Step 2 · Count a tiny over by hand

Read [cricket.js](server/cricket.js). Find `deliver`, `swap`, and `nextPick`.

| Event | Sequence | Team score | Overs | Why |
|---|---:|---:|---:|---|
| Wide | 1 | 1/0 | 0.0 | One extra, zero legal balls |
| Single | 2 | 2/0 | 0.1 | Batters change ends |
| Four | 3 | 6/0 | 0.2 | Four runs to the striker |
| Dot | 4 | 6/0 | 0.3 | Legal delivery |
| Wicket | 5 | 6/1 | 0.4 | New batter comes in |
| Two | 6 | 8/1 | 0.5 | Same batter stays on strike |
| Single | 7 | 9/1 | 1.0 | Single and over end both switch strike |

**Question.** Why is 4.3 overs not 4.3 in your calculation?

**Answer.** It means four full overs and three balls. That is 27 legal balls. With 45 runs the rate is 45 × 6 ÷ 27 = 10. I keep an integer count, then format it for display.

**Exercise.** Add a test for six dots plus two wides. Predict the score, sequence and rate before running it. Expected values are 2/0, 8, and 2.00.

## Step 3 · Lose the network

Open two tabs. In one, open browser developer tools, Network, WS, and inspect the messages. Switch that tab offline, wait for three balls in the other tab, then reconnect. You can also use the automated replay test in [api.test.js](tests/api.test.js).

**Question.** A fan saw 120 and came back at 124. What happens if 125 arrives during replay?

**Answer.** The browser asks for events after 120. The server reads 121 through 124 in order from SQLite. If 125 is already committed when it checks the latest sequence, it reads another batch. Otherwise it adds the socket to the live group before the next timer can run. Both actions happen in one synchronous JavaScript turn on a single server. Duplicate events are ignored. A gap triggers another reconnect from the last good number.

**Follow-up.** What changes if the database call becomes asynchronous? A new event could arrive between the final read and joining the room. Subscribe first, buffer incoming events, read through a captured sequence, then deliver the buffered higher sequences in order and deduplicate.

**Explain the difference.** A full page reload fetches a fresh snapshot plus recent history. A broken socket in an open page requests every missed event. Offline mode can show the last saved score. It cannot know a new wicket until the network returns.

## Step 4 · Defend a prediction

Sign up with a test email. Pick 6–10. Watch the leaderboard when the predicted over ends. Read [store.js](server/store.js) and search for `PRIMARY KEY` and `points IS NULL`.

**Question.** What stops me from clicking twice or editing the request?

**Answer.** The server checks which over is open. A wide already starts an over. The database accepts only one prediction for the match, round, innings, over and fan. The round matters because the demo loops. The server awards points when the over ends, in the same transaction as the delivery.

**Quick drill.** If you pick 0–5, totals 5, 6 and 11 give 10, 3 and 0 points. A correct and a neighbouring prediction together give 13 points.

## Step 5 · Show the security checks

Open [auth.js](server/auth.js). A signup request containing an admin role still creates a fan. Passwords are salted and hashed with scrypt. A login returns an opaque random token. The database stores its digest and an expiry. On protected requests the server looks up the user and their current role. A missing login returns 401. A logged-in fan calling simulate gets 403.

**Follow-up.** Where can this fail? A script running in the page could read a token in session storage. The app uses React text rendering and a restrictive content security policy. Before a wider launch I would add stronger account recovery, monitoring and distributed abuse controls.

## Step 6 · Test the AI honestly

Ask “Who is the top scorer?” Check the answer against Scorecard immediately. Then ask “Who will win tomorrow?” Read [ai.js](server/ai.js) and find `choose`, `ask` and `moderate`.

**Question.** How do you stop made-up numbers?

**Answer.** The model can classify a supported question. It has no permission to write the number. The server sorts the stored batting figures and fills in the name and runs. I restrict the supported questions, reject unknown questions and ignore invalid model output. A correct number can still answer the wrong question if the intent was misread, so I test refusals as well.

**Question.** What if the model is slow?

**Answer.** My first continuous local test timed out on all 33 commentary calls. That taught me to measure AI separately from the score feed. I send the score and a safe line first. My local model chooses wording once per outcome and reuses it. A hosted model can select wording per ball. A later event updates only the line for that sequence. If the model is unavailable the rules continue to work. I do not claim those fallback lines are live model calls.

**Question.** How do you moderate chat?

**Answer.** I count requests for each signed-in user over the last ten seconds. I reject the sixth with 429. I apply a word filter and ask the model to label the message. A block returns 422 before anything is stored or broadcast. Rules alone are weaker if the provider fails. I would add a review queue for uncertain messages.

## Step 7 · Talk about scale with evidence

Run `npm.cmd run load`. Read [the script](scripts/load.js). It connects 50 clients and checks five balls on each. Report your measured result and whether it was local or deployed. P95 means 95 percent of observed delays were at or below that value. The maximum matters because the requirement covers every fan.

**Question.** What breaks first at 100,000 fans?

**Answer.** I would measure open connections, outbound bandwidth, event-loop delay and slow client buffers first. If a frame is 5 KB, sending it to 100,000 people takes about 500 MB per ball, or about 208 MB per second at this pace, before protocol overhead. Chat can add much more. That is an estimate, not a benchmark.

I would send smaller updates, split sockets across several servers and have one elected simulator. A shared database would own sequence numbers and predictions. Redis pub/sub could distribute new events, but a durable event log would still be needed for replay. I would move rate limits out of process and precompute the rankings. I would test a reconnect storm and a server restart.

## Step 8 · Run a 10-minute mock interview

Close this file. Give yourself one minute per question. Score each answer 0 if missing, 1 for an idea, 2 for an explanation plus a demo or code reference.

1. Explain the project in three sentences.
2. Why are sequence and legal ball count different?
3. Show what happens when a connection drops during a wicket.
4. Where is a second prediction rejected?
5. If I change my role in browser storage, am I an admin?
6. Where is the top scorer actually calculated?
7. What happens if the model returns an invented score?
8. What did the 50-client test prove, and what remains untested?
9. What would you change for 100,000 fans?
10. What did AI help you write, what did you change yourself, and how did you verify it?

For question 10, describe your own work truthfully. AI helped generate this implementation and guide. Before signing the competition declaration, trace the code, change a feature yourself, add a test, and check whether you can explain the change without help.

## Bonus questions

**How does the bell work after the tab closes?** The browser gives the server a subscription when the fan opts in. A wicket triggers an encrypted push after the live score is sent. The browser can wake the service worker to display it. The app shows when only open-tab alerts are available. Try tracing [the server](server/push.js) and [the service worker](public/sw.js).

**Can Whisper invent the score?** Its job is to turn speech into text. The page shows the transcript and sends it to the same Ask endpoint used by the keyboard. The stored scorecard supplies the numbers. Speech recognition can still misunderstand the question.

**Why is the offline score safe to show?** It is a copy of the last public score with a timestamp. The app marks it offline, excludes user details and chat, and reconnects when the network returns. It cannot see new deliveries until it reconnects.
