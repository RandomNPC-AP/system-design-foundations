---
slug: f02-apis-and-protocols
id: F02
title: "APIs & Communication: REST, gRPC, GraphQL, Polling, SSE, WebSockets"
phase: 0
bridges_to: mastery-08-chat-system (roadmap says "–"; see Open questions)
---

# F02: APIs & Communication

Summary line for the chapter header: *How an app asks a server for things, and how it hears about changes: by asking again, or by being told.*

All capacities and latencies are **indicative** toy numbers. Round trip = 50 ms and one-way delay = 25 ms, the same toy network as F01. URLs use the reserved `club.example` domain.

**Scope (batch non-overlap).** This chapter owns REST, gRPC, GraphQL, short polling, long polling, SSE and WebSockets. It does not re-teach DNS/TCP/TLS handshakes, round-trip counting or keep-alive (F01), load balancers or sticky sessions (F03), auth or rate limiting (F07), threads and connection pools (F06), message queues (F14), chat design (F17), or N+1 queries (F04; one clause only, in the GraphQL card).

---

## Tab 1: Learn

### Before You Start

1. **F01: How a Request Travels.** You know a request is `GET /path` answered by a status code and a body, and that one round trip costs 50 ms in our toy network.
2. You know what a function call with arguments and a return value is: an API is the same idea, but the function runs on another computer.
3. You have seen JSON: `{"home": 2, "away": 1}` is text that a program can turn into a hash map.

### Everyday Analogy

You are waiting for a parcel. You can call the courier every minute to ask "any news?" (short polling), stay on hold until they have news (long polling), sign up for text-message updates (Server-Sent Events), or get a two-way walkie-talkie with the driver (WebSocket). The analogy breaks down on cost: on hold, the courier only keeps one phone line busy for you, but a server keeps one open connection for *every* watcher at once.

### Why This Exists

**Problem.** An app and a server must agree on how to ask for things and how to hear about changes. Without a shared shape, every screen invents its own URLs, an automatic retry can count a goal twice, and a phone can only learn about news by asking again and again.

**Fix.** Pick a style for asking: REST (resources over plain HTTP), gRPC (fast typed function calls between services) or GraphQL (the client chooses the fields). Pick a style for hearing about changes: polling (ask on a timer), SSE (server pushes one way) or WebSockets (both sides talk any time).

**When not to use it.** Don't hold connections open for data that changes a few times an hour: poll. Don't add GraphQL or gRPC to a small app with three screens: plain REST is easier to cache and debug.

### Follow One Request (StepTrace)

Toy setup: one phone opens match 42 for 60 s; the score changes 6 times (every 10 s). Round trip 50 ms, one-way 25 ms.

| # | label | detail |
|---|---|---|
| 1 | Load the match | `GET /matches/42` returns `200 OK` with `{"home":1,"away":0}`. One round trip, as in F01: 50 ms plus server time. |
| 2 | Subscribe | The phone sends `GET /matches/42/stream` (SSE). The server answers but never closes the response: 1 connection is now held open. |
| 3 | Score changes | At t = 10 s the server writes `data: {"home":2,"away":0}` into that open response. The phone sent nothing to trigger it. |
| 4 | Phone updates | The update arrives 25 ms later (one-way). After 60 s: 6 updates, 0 extra requests, each 25 ms late. |
| 5 | Compare: polling | Asking every 2 s instead: 60 / 2 = 30 requests, only 6 carry news, 24 come back empty, and each update waits about 1 s (half the interval) before the next ask. |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **REST: resources and verbs**
   - *definition:* A <Term>REST</Term> API names things (resources) with URLs made of nouns and uses HTTP methods as the verbs: `GET` reads, `POST` creates, `PUT` replaces, `DELETE` removes. An <Term>API</Term> is the agreed list of these requests a server accepts.
   - *example:* `GET /matches/42` reads match 42. `POST /matches/42/goals` with `{"team":"home"}` adds a goal and returns `201 Created` (a new thing exists). `DELETE /matches/42/goals/7` removes goal 7. Four actions, one noun family, no new URL per action.
   - *gotcha:* Verbs in the URL (`/getMatch?id=42`, `/deleteGoal`) work but throw away what HTTP already knows, such as "`GET` is safe to cache and retry".

2. **Idempotent methods and retries**
   - *definition:* A request is <Term>idempotent</Term> when sending it twice leaves the server in the same state as sending it once. `GET`, `PUT` and `DELETE` are meant to be; `POST` is not. `GET` is also *safe*: it changes nothing at all.
   - *example:* Score is 2–0. The phone sends `POST /matches/42/goals`, the reply is lost, the app retries: the server now has 3–0. Sending `PUT /matches/42/score {"home":2,"away":0}` twice leaves 2–0 both times.
   - *gotcha:* Networks lose replies, so clients retry automatically. Idempotency is a promise your server code must keep; a common fix for `POST` is a unique request id the server remembers and ignores on repeat.

3. **Pagination with limit and cursor**
   - *definition:* Returning a long list in pages. `limit` says how many per page; a *cursor* says "continue after this item" instead of "skip N items" (offset).
   - *example:* 95 matches (ids 100 down to 6), `limit=20`: 5 pages of 20, 20, 20, 20, 15. Page 1 ends at id 81. Then match 101 is added at the top. `offset=20` now returns ids 81..62, so 81 appears twice. `cursor=81` returns 80..61: no duplicate.
   - *gotcha:* Offset paging also gets slower deep in the list (the database still walks past every skipped row). Cursors can't jump straight to "page 4".

4. **RPC and gRPC**
   - *definition:* RPC (remote procedure call) makes a request look like calling a function: `GetScore(match_id=42)`. <Term>gRPC</Term> is a popular RPC framework where both sides share a schema written in <Term>Protocol Buffers</Term>, and messages travel as compact binary.
   - *example:* The JSON `{"match_id":42,"home":2,"away":1}` is 33 bytes. The same message in Protocol Buffers is 6 bytes (3 fields x 1-byte tag + 1-byte value). At 1,000 calls/s that is 33 KB/s vs 6 KB/s.
   - *gotcha:* gRPC needs HTTP/2 (a newer HTTP that carries many requests at once on one connection), and browsers cannot call it directly; you need a proxy (gRPC-Web). Binary is not human-readable when debugging. It shines between your own services.

5. **GraphQL: the client picks the fields**
   - *definition:* <Term>GraphQL</Term> exposes one endpoint (`POST /graphql`); the client sends a query naming exactly the fields it wants, possibly across several related things.
   - *example:* Over-fetching: REST `GET /matches/42` returns 2,000 bytes (lineups, referee, venue) but the phone needs only the score; the GraphQL reply `{"data":{"match":{"home":2,"away":1}}}` is 38 bytes. Under-fetching: a scoreboard needs the match, 2 team names and the venue: REST takes 4 requests (2 round trips, 100 ms, since team ids come from the first reply); GraphQL takes 1 request (1 round trip, 50 ms).
   - *gotcha:* The work moves to the server: each field needs code to fetch it, which can fire many small database queries (see F04). Every query is a `POST` to the same URL, so ordinary HTTP caching by URL no longer helps.

6. **Short polling vs long polling**
   - *definition:* <Term>Short polling</Term>: the client asks on a fixed timer and the server answers at once, news or not. <Term>Long polling</Term>: the server holds the request open until there is news (or a timeout, say 30 s), then answers; the client immediately asks again.
   - *example:* 60 s, 6 updates. Short poll every 2 s: 30 requests, 6 with news, 24 empty (80% wasted), each update seen on average 1 s + 25 ms = 1,025 ms late. Long poll: 6 requests, 0 empty, each update seen 25 ms late.
   - *gotcha:* Halving the short-poll interval doubles requests but only halves the wait. Long polling still needs a new request after every answer, and in a quiet minute (1 update) half its answers are empty 30 s timeouts.

7. **Server-Sent Events (SSE)**
   - *definition:* <Term>Server-Sent Events</Term>: the client makes one ordinary HTTP request and the server keeps the response open, writing a text line each time there is news. One way only: server to client.
   - *example:* 6 score changes in 60 s = 6 `data:` lines on 1 connection, 0 extra requests, each 25 ms late. If the connection drops, the browser reconnects by itself and sends the id of the last event it saw, so the server can resend what was missed.
   - *gotcha:* The phone cannot talk back on the same stream; sending a "cheer" needs a separate `POST`. On HTTP/1.1 a browser allows only about 6 connections per site (indicative), and each open SSE tab uses one.

8. **WebSockets**
   - *definition:* A <Term>WebSocket</Term> starts as an HTTP request asking to "upgrade", then becomes a two-way pipe: either side may send a message at any moment until someone closes it.
   - *example:* During the match the server pushes 6 score updates and the phone sends 20 cheers, all on 1 connection: 26 messages, 0 new requests. With REST + SSE you would need the stream plus 20 separate `POST`s.
   - *gotcha:* After the upgrade it is no longer request/response HTTP, so HTTP caches and many debugging tools can't see inside. You must build reconnecting and "what did I miss?" yourself, and every open socket is memory held on the server even when silent.

### Common Beginner Myths

- **Myth: "WebSockets are always best for anything live."** For a one-way feed, SSE gives the same freshness over plain HTTP with automatic reconnect; for data that changes every few minutes, polling is simpler and holds no connections.
- **Myth: "Polling faster makes the app real-time for free."** Polling every 1 s instead of 2 s doubles requests (30 to 60 per minute per phone) but only cuts the average wait from about 1 s to 0.5 s, and most extra answers are empty.
- **Myth: "GraphQL is faster than REST."** It saves the client bytes and round trips, but the server does more work per query and caching gets harder; a well-shaped REST endpoint can be just as fast.
- **Myth: "If a request fails, just retry it."** Only idempotent requests are safe to repeat; retrying a `POST` that actually succeeded creates a duplicate (a 2–0 score becomes 3–0).

---

## Tab 2: Play

### Concept

"Push vs pull" comparator. The diagram shows one server on the right and a column of phones on the left (drawn as up to 10 icons; the label says how many real clients they stand for). Arrows animate the current mode: short arrows phone→server→phone on a timer for short polling, held arrows for long polling, a single held line with server→phone pulses for SSE, a held double-headed line for WebSocket. Below it, a metrics panel. One idea: **asking costs requests, being told costs open connections.**

### Controls (4)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Mode | Segmented | `Short poll` / `Long poll` / `SSE` / `WebSocket` | `Short poll` | How phones hear about new scores: ask on a timer, wait on hold, or be told. |
| Poll interval | Slider | 1 to 30 s, step 1 | 2 s | How often each phone asks in short polling (ignored by the other modes). |
| Updates per minute | Slider | 0 to 60, step 1 | 6 | How often the score changes; updates are evenly spaced. |
| Clients | Segmented | `1` / `100` / `1,000` / `10,000` | `1` | How many phones are watching the same match. |

### Model (pure `simulate()`, no randomness)

Constants (all indicative):

```
ONE_WAY_MS   = 25       // half of F01's 50 ms round trip
LP_TIMEOUT_S = 30       // long-poll: server answers empty after 30 s with no news
WORK_CAP     = 2000     // requests or pushes per second one small server handles
CONN_BUDGET  = 20000    // open connections one small server holds comfortably
```

Inputs after clamping: `T = clamp(interval, 1, 30)`, `U = clamp(round(updatesPerMin), 0, 60)`, `N ∈ {1, 100, 1000, 10000}`.

Timeline assumption: the `U` updates are evenly spaced, `60 / U` s apart. For short polling, we assume the update's moment is unrelated to the poll schedule, so on average it waits half an interval for the next ask.

Per client, per minute:

```
Short poll:
  P        = 60 / T                     // polls per minute; T >= 1 so no divide-by-zero
  reqs     = P
  resps    = P
  news     = min(U, P)                  // a poll carries news if >= 1 update landed since the last one
  empty    = max(P - U, 0)              // clamp: never negative when U > P
  staleMs  = T * 1000 / 2 + ONE_WAY_MS

Long poll:
  if U == 0: resps = 60 / LP_TIMEOUT_S  // = 2, all timeouts
             empty = resps
  else:      resps = U * ceil((60 / U) / LP_TIMEOUT_S)   // U >= 1 here, so 60 / U is safe
             empty = resps - U          // timeouts in gaps longer than 30 s
  reqs     = resps                      // every answer is followed by a fresh request
  staleMs  = ONE_WAY_MS                 // a request is already waiting at the server

SSE, WebSocket:
  reqs     = 0                          // after the one-off connect
  resps    = U                          // one push per update
  empty    = 0
  staleMs  = ONE_WAY_MS
```

Long-poll check by hand: for `U >= 2` the gap `60 / U <= 30 s`, so `ceil(...) = 1` and `resps = U`, `empty = 0`. For `U = 1`: `ceil(60 / 30) = 2` responses, 1 empty. Re-asking takes 2 x 25 = 50 ms, far shorter than the smallest update gap (1 s at `U = 60`), so no update is ever missed in that gap.

Totals and metrics:

```
requestsPerMin   = N * reqs
messagesPerMin   = N * resps                                  // responses or pushes sent to phones
wastedShare      = messagesPerMin > 0 ? N * empty / messagesPerMin : 0
avgStaleness     = U > 0 ? staleMs : null                     // null shown as "— (no updates)"
connectionsHeld  = mode == Short poll ? 0 : N                 // short-poll requests finish at once
workPerSec       = (mode is Short poll or Long poll ? requestsPerMin : messagesPerMin) / 60
loadPct          = min(workPerSec / WORK_CAP * 100, 999)
connPct          = connectionsHeld / CONN_BUDGET * 100
```

Metrics shown: requests per minute, responses/pushes per minute, wasted (empty) share, average staleness, connections held (with % of budget), server load %.

**Clamps and guards.**
- Divisions and their guards: `60 / T` (T clamped to >= 1); `60 / U` (only evaluated when `U >= 1`); `60 / LP_TIMEOUT_S`, `/ WORK_CAP`, `/ CONN_BUDGET` (non-zero constants); `empty / messagesPerMin` (returns 0 when `messagesPerMin == 0`, e.g. push with `U = 0`).
- `empty` uses `max(..., 0)` so it never goes negative.
- Every metric passes through `finite()` (non-finite becomes 0, or 999 for `loadPct`).
- `loadPct >= 100` displays as `{loadPct}% (saturated)`; values above 999 display as `>999% (saturated)` (unreachable with current ranges: max is 500%).
- Staleness is shown in ms with thousands separators; `null` shows `— (no updates)`.

### Presets (3)

| Name | Mode | Interval | Updates/min | Clients | Expected output (arithmetic) |
|---|---|---|---|---|---|
| One phone, one match | Short poll | 2 s | 6 | 1 | P = 60/2 = 30. Requests **30/min**, responses **30/min**, empty = 30 − 6 = 24, wasted 24/30 = **80%**, staleness 2000/2 + 25 = **1,025 ms**, connections **0**, load 30/60 = 0.5/s → 0.5/2000 = **0.03%** (displayed rounded) |
| Campus refresh storm | Short poll | 1 s | 6 | 10,000 | P = 60. Requests 10,000 x 60 = **600,000/min**, responses **600,000/min**, empty per phone 60 − 6 = 54, wasted 54/60 = **90%**, staleness 500 + 25 = **525 ms**, connections **0**, load 600,000/60 = 10,000/s → 10,000/2,000 = **500% (saturated)** |
| Campus on SSE | SSE | 2 s (ignored) | 6 | 10,000 | Requests **0/min**, pushes 10,000 x 6 = **60,000/min**, wasted **0%**, staleness **25 ms**, connections **10,000** (10,000/20,000 = **50%** of budget), load 60,000/60 = 1,000/s → **50%** |

### Try This in 60 Seconds (3 missions)

1. Load **One phone, one match**, raise Poll interval from 2 s to 10 s: requests drop 30 → 6/min and waste 80% → 0% (6 polls, 6 updates), but staleness climbs 1,025 → 5,025 ms.
2. Load **Campus refresh storm**, switch Mode to `Long poll`: requests fall 600,000 → 60,000/min, load 500% → 50%, waste 90% → 0%, staleness 525 → 25 ms, while connections held jump 0 → 10,000.
3. Load **Campus on SSE**, switch Mode to `WebSocket`: every number stays the same (60,000 pushes/min, 25 ms, 10,000 connections) because this feed only flows one way; WebSocket only pays off when phones also send.

### Explain why (events, one line each)

- Short poll, wasted >= 50%: "{empty} of {resps} responses per minute ({wasted}%) were empty: phones asked before anything had changed."
- Short poll, `U > P`: "Updates arrive faster than phones ask: each response carries about {U/P} updates bunched together, each waiting about {T/2} s on average."
- Short poll, interval changed: "Each phone asks {P} times a minute; staleness is about half the interval ({T/2} s) plus 25 ms travel."
- Long poll, `U <= 1`: "Fewer than 2 updates per minute: held requests hit the 30 s timeout and come back empty ({N*empty} empty responses/min)."
- Long poll, `U >= 2`: "Each answer ends the request, so every update costs a fresh request: {requestsPerMin} requests/min."
- Connection-holding modes (Long poll, SSE, WebSocket): "{N} connections held open the whole time; each costs server memory even when nothing happens ({connPct}% of the 20,000 indicative budget)."
- SSE or WebSocket: "This feed only flows server→phone, so SSE and WebSocket cost the same here; WebSocket earns its keep when phones also send."
- Poll interval ignored: "Poll interval only affects short polling."
- `U = 0`: "No updates this minute: staleness is undefined (shown as —); polling still sends {requestsPerMin} requests that all come back empty."
- Load >= 100%: "Saturated: one small server handles about 2,000 requests or pushes per second (indicative); this setup needs {workPerSec}/s, so requests would queue and real staleness would be worse than shown."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. Default to REST with JSON for browser and public APIs; use gRPC between your own services and GraphQL when many screens need differently shaped data.
2. Rare updates or seconds of delay are fine: poll. Frequent one-way updates: SSE. Both sides talk: WebSocket.
3. Before choosing, compute requests per minute (N x 60 / interval) against connections held (N).

### Mainstream tools (indicative; from memory, not verified against sources)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| OpenAPI / Swagger (oss) | A standard file format describing a REST API, plus tools that read it | Generating docs, client code and request validation from one file | The file drifts from the real server unless it is generated or tested in CI |
| gRPC + Protocol Buffers (oss) | RPC framework with a shared binary schema | Small, typed, fast calls between backend services; code generation in many languages | Needs HTTP/2; browsers need a gRPC-Web proxy; binary is hard to eyeball |
| Apollo GraphQL (oss/commercial) | GraphQL server and client libraries | Letting each screen ask for exactly the fields it needs in one request | Expensive queries and harder caching; you must limit query depth and cost |
| Socket.IO (oss) | Library for real-time messaging over WebSockets with fallbacks | Rooms, automatic reconnect, falls back to long polling if WebSockets are blocked | Uses its own protocol: a plain WebSocket client can't talk to it |
| Browser `EventSource` (built in) | The browser's SSE client | One-way live feeds with automatic reconnect and last-event id in a few lines | One-way only; counts against the browser's per-site connection limit on HTTP/1.1 |
| Postman (commercial, free tier) | App for sending and saving API requests | Trying endpoints by hand, sharing request collections, simple test scripts | Easy to test only the happy path; it does not prove retries are idempotent |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-08-chat-system`

| Plain-English intuition | Mastery term |
|---|---|
| "Keep a line open so the server can speak first" | Long-lived connection on a gateway (WebSocket / SSE); connections are state |
| "Send each new score to everyone watching" | Fan-out to online connections |
| "Show who is watching right now" | Presence, an N² broadcast in big channels |
| "The phone reconnects and asks what it missed" | Resume from a cursor; per-channel sequence numbers |
| "Everyone reconnects at once after a restart" | Reconnect storm; connection admission |
| "A retried send must not post twice" | Idempotent send with a client message id (dedupe) |

What changes at massive scale (`changes`, exactly 3):

1. One server can't hold every connection, so a fleet of gateways each holds tens to hundreds of thousands (indicative), and a crash or deploy drops all of them at once.
2. One update to a big audience becomes millions of pushes, and the system must route each one to whichever gateway holds that watcher's connection.
3. Phones drop and return constantly, so every message carries a sequence number and clients resume from a cursor instead of trusting the open connection.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f02-apis-and-protocols-`)

**`f02-apis-and-protocols-q1` (scenario).** A scorekeeper's app records a goal with `POST /matches/42/goals`. On bad Wi-Fi the reply is lost and the app retries automatically; the scoreboard shows 3–0 when the real score is 2–0. What is the best fix?
- A. Change the request to `GET /matches/42/goals?add=home` so it is safe to retry.
- B. Make the write idempotent: the app sends a unique request id with the goal, and the server ignores a repeat of an id it has already applied. **(correct)**
- C. Turn off retries completely.
- D. Send goals over a WebSocket instead of HTTP.
- *Hint:* The retry is fine; the problem is that doing the same thing twice changes the result twice.
- *Explanation:* B keeps retries (needed on lossy networks) while making a repeat harmless. A is wrong: `GET` must not change data, and caches or link previews may call it unexpectedly. C trades a duplicate for a lost goal whenever a request really did fail. D changes the pipe, not the problem: a resent WebSocket message is also applied twice unless it carries an id.

**`f02-apis-and-protocols-q2` (scenario).** A phone scoreboard needs only the score plus the two team names. Today it calls `GET /matches/42` (2,000 bytes, mostly lineups), then `GET /teams/7` and `GET /teams/9`. Which change fixes both the wasted bytes and the extra requests in one step?
- A. Add `limit` and `cursor` parameters to `/matches`.
- B. Call the backend with gRPC directly from the phone's browser.
- C. Switch the screen to long polling.
- D. One GraphQL query asking for `match(id: 42) { home away homeTeam { name } awayTeam { name } }`. **(correct)**
- *Hint:* The problem is the shape of the data: too much in one reply, too little to avoid more requests.
- *Explanation:* D fixes over-fetching (only named fields come back, tens of bytes) and under-fetching (1 request instead of 3). A is pagination, which splits long lists; this is one item. B makes messages smaller, but browsers can't call gRPC without a proxy and it still needs 3 calls. C changes how fresh the data is, not its shape.

**`f02-apis-and-protocols-q3` (scenario).** 300 screens around campus show free library seats. The count changes about every 5 minutes, and being 30 s late is fine. Which approach is simplest and good enough?
- A. Short poll every 30 s. **(correct)**
- B. A WebSocket per screen so screens can also send data.
- C. Short poll every 1 s.
- D. gRPC streaming straight from each screen's browser.
- *Hint:* Work out requests per second, and ask whether anything has to flow from the screen to the server.
- *Explanation:* A: 300 x 2 = 600 requests/min = 10/s, trivial for one server; average delay 15 s, worst 30 s, within the goal, and no connections held. B holds 300 connections and adds two-way machinery nobody uses. C sends 18,000 requests/min (300/s) to cut a delay nobody needed cut, and about 99% of answers are empty. D needs HTTP/2 and a gRPC-Web proxy in browsers: far more moving parts.

**`f02-apis-and-protocols-q4` (scenario).** At half-time, 2,000 fans join a live quiz: the host sends a question to every phone, each phone sends an answer within 10 s, and the host shows a live tally. You want one connection per phone that carries both questions and answers. Which fits?
- A. Server-Sent Events.
- B. WebSocket. **(correct)**
- C. Long polling.
- D. Short polling every 5 s.
- *Hint:* Which option lets both sides send whenever they want on the same connection?
- *Explanation:* B is a two-way pipe: questions go out and answers come back on one connection. A only flows server→phone, so answers need separate `POST`s. C delivers questions quickly but every answer, and every re-ask after an answer, is a new request. D leaves each question about 2.5 s late on average (half of 5 s) out of a 10 s window, and still needs separate requests for answers.

### Mini-design prompt (`defend`-style, id `f02-apis-and-protocols-design`)

**Prompt.** Design live scores for "IntraLeague", a campus intramural sports app with 10,000 registered students. On finals Saturday, 2,000 phones are watching at peak, spread over 8 matches at once; each match produces about 3 updates per minute (scores, fouls, clock). Fans should see an update within 2 s on average. You have one small server (indicative: about 2,000 requests or pushes per second and 20,000 open connections). Choose how phones load data and how they hear about changes, and show the numbers.

**Walkthrough answer.**
1. *Loading data (REST).* `GET /matches?status=live&limit=20` lists live matches (8 fit on one page; a cursor handles longer days). `GET /matches/42` loads one match. Writes by scorekeepers use `PUT` or `POST` with a request id so retries are idempotent.
2. *Each phone watches one match:* 3 updates per minute per phone.
3. *Short poll every 2 s:* 2,000 x 60/2 = 60,000 requests/min = 1,000/s → 50% of the server. Wasted: (30 − 3)/30 = 90%. Average staleness 1 s + 25 ms: meets 2 s. Every 1 s instead: 2,000/s = 100%, saturated.
4. *Long poll:* 2,000 x 3 = 6,000 requests/min = 100/s → 5%; 2,000 connections held; staleness about 25 ms; 0% waste (gaps are 20 s, under the 30 s timeout).
5. *SSE:* 0 requests after connecting; 6,000 pushes/min = 100/s → 5%; 2,000 connections = 10% of budget; staleness about 25 ms; browser `EventSource` reconnects by itself and sends its last event id so the server can resend missed updates.
6. *WebSocket:* same numbers as SSE, but nothing flows phone→server here, so it adds custom reconnect and catch-up logic for no gain.
7. *Choice: SSE.* Stress check, all 10,000 students watching: SSE = 10,000 connections (50% of budget) and 30,000 pushes/min = 500/s (25%); 2 s short polling would be 10,000 x 30 = 300,000 requests/min = 5,000/s (250%, saturated).
8. *Fallback and watch.* If a campus network cuts long-lived streams, fall back to long polling. Watch open connections against the budget, pushes per second, and the time from a scorekeeper's write to a phone receiving it.

**Self-check rubric.**
- You used REST for loading and a separate choice for live updates, and said why.
- You computed requests per second for polling and connections held for push, at peak and at 10,000.
- You compared staleness against the stated 2 s goal with a number, not "real-time".
- You said why WebSocket is unnecessary for a one-way feed, and named a fallback.
- You made scorekeeper writes safe to retry.

### Glossary (10 terms; every `<Term>` used in the chapter appears here)

| Term | Plain-English definition |
|---|---|
| API | The agreed list of requests a server accepts and what each one returns, like a menu of functions you can call over the network. |
| REST | An API style where URLs name things (`/matches/42`) and HTTP methods (`GET`, `POST`, `PUT`, `DELETE`) say what to do with them. |
| Idempotent | Safe to repeat: sending the request twice leaves the server the same as sending it once (`PUT` the score 2–0 twice). |
| gRPC | A framework that makes a call to another server look like a local function call, sending compact binary messages over HTTP/2. |
| Protocol Buffers | The schema language and binary format gRPC uses; both sides agree on numbered fields, so a 33-byte JSON message can shrink to 6 bytes. |
| GraphQL | An API style with one endpoint where the client writes a query naming exactly the fields it wants. |
| Short polling | Asking the server on a fixed timer ("any news?") and getting an answer right away, even if it is empty. |
| Long polling | Asking the server, which holds the question until there is news or a timeout, then asking again right after each answer. |
| Server-Sent Events (SSE) | One HTTP response the server keeps open and writes updates into; news flows only from server to client. |
| WebSocket | A connection that starts as HTTP and becomes a two-way pipe where either side can send a message at any time. |

---

## Open questions

1. **Mastery bridge target.** `ROADMAP.md` lists F02 as bridging to "–" (none), but every chapter ends with a `BridgeCard`, which needs a `masterySlug`. This spec sets `bridges_to` and the card to `mastery-08-chat-system`, the Mastery chapter built on long-lived connections, fan-out and resume. Confirm, or update the roadmap row (and `src/data/roadmap.ts`) to match.
2. **Work units.** The load metric counts one polling request/response and one push as the same unit of work, against an indicative `WORK_CAP` of 2,000/s. In reality a full HTTP request (headers, parsing) costs more than a push on an open connection, so polling is if anything flattered. Change if you want a separate weight.
3. **Indicative constants.** `ONE_WAY_MS = 25`, `LP_TIMEOUT_S = 30`, `WORK_CAP = 2000/s`, `CONN_BUDGET = 20,000`, the ~6 connections per site on HTTP/1.1, and the 2,000-byte match payload are illustrative, not measured. Connection memory is not modelled beyond the count.
4. **Short-poll staleness is an average.** `T/2` assumes updates land at random moments relative to the poll timer; with perfectly aligned evenly spaced timers the exact value would differ. The UI should label it "average".
5. **Clients control.** `Clients` is a `Segmented` (string values `'1' | '100' | '1000' | '10000'` parsed to numbers) because a linear `Slider` over 1–10,000 is unusable; the diagram draws at most 10 phone icons.
6. **Source verification.** No external source was fetched. Protocol Buffers byte counts (1-byte tag + 1-byte varint for small values), EventSource's automatic reconnect with last-event id, and the tool descriptions are from memory and marked indicative.
