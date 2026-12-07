---
slug: f33-api-gateway-ratelimit-101
id: F33
title: "API Gateway & Rate Limiting 101"
phase: 2
bridges_to: mastery-24-api-gateway-rate-limiter
---

# F33: API Gateway & Rate Limiting 101

Summary line for the chapter header: *Put one front door in front of many services: route by path, check the token once, and give every API key a token bucket, a steady rate plus a small burst. Then replay the same requests through four limiters and see who gets a 429, what 2× the limit looks like, and what sharing one counter across gateway copies costs.*

All latencies, capacities, limits and traffic figures are **indicative** toy constants (stated in Tab 2), chosen so the arithmetic is easy to check by hand. Every allowed and rejected request in Play comes from one fixed, fully tabulated arrival list replayed through a pure model, so every number is exact. Real gateways and networks vary widely.

**Batch scope.** F33 owns (a) the API gateway as the single front door in front of many services: routing by path (`/v1/timetable/*` → the timetable service), checking the token once (authentication itself is F07: referenced), TLS termination (F01: referenced), per-key rate limits and daily quotas, adding a request ID for tracing (F32: referenced), response caching (named, one example), and the gateway as a single point of failure, fixed by running several copies behind a load balancer (F03: referenced) and keeping it thin (no business logic). It owns (b) rate-limiting algorithms with an exact toy trace: F07's fixed window revisited one level deeper (the 2× in any 60 s span, and every key resetting at the same :00), the sliding window log (exact, one timestamp per request), the sliding window counter (weighted estimate), the token bucket (refill rate r, bucket size b = the allowed burst; the most common) and the leaky bucket (a queue drained at a fixed rate: named, and explicitly unrelated to F21's bucket-and-hose analogy); what to return (`429` + `Retry-After`) and what good clients do (back off: F15's exponential backoff, referenced); what to key on (API key or user id vs IP, and the shared campus Wi-Fi problem); and distributed limiting (a shared counter in Redis, about 1 ms per request, F12 referenced, vs a local limit of L ÷ N per copy, cheap but unfair when traffic is uneven). It does **not** re-teach authentication, sessions, JWTs or OAuth (F07), F07's fixed-window login limit and its "10 in 2 s" edge (built on, not repeated), load balancers or health checks (F03), CDNs (F20), or load shedding, circuit breakers, retries and timeouts, and SLOs (F32: "per-client fairness is here; protecting the server from total overload is F32"). GCRA, distributed token buckets with batched local counts, global vs regional quotas, fail-open vs fail-closed policy and cell-based gateways are Mastery depth (M24), named at most.

### Terms used (wrap the first use in `<Term>`; all 10 are in the glossary)

API gateway · Rate-limit key · Quota · Sliding window log · Sliding window counter · Token bucket · Burst size · Leaky bucket · Retry-After · Shared counter

"Route", "reverse proxy", "refill rate", "thin gateway", "response cache", "NAT" (many devices sharing one public address), "local limit", "unfair 429", "fail open" / "fail closed" (named once), "control plane" (bridge only) and "GCRA" (bridge only) are explained inline in plain words, not wrapped in `<Term>`, to keep distinct Terms at 10. "Fixed-window rate limit" and `429` (F07), "authentication", "JWT", "scope" and "token check" (F07), "TLS" and "TLS termination" (F01), "load balancer", "single point of failure" and "stateless server" (F03), "race condition" (F06), "peak" (F08), "TTL" (F12), "shard" (F10), "replica" (F09), "exponential backoff" and "jitter" (F15, F25), "keep-alive connection" (F01) and "request ID" (F32, written in parallel) are earlier or parallel chapters' terms and are used unwrapped with a pointer. **Leaky bucket** is wrapped here as the rate-limiting algorithm; F21's "leaky bucket and hose" was an analogy for a video player's buffer, and card 6 says the two are unrelated.

### Toy setup (used across Learn)

The university runs a public "Campus API" for student-built apps. Three services sit behind it: **timetable**, **rooms** and **grades**. Each app gets an API key; the toy app is **StudyBuddy**, key `sb-123`. Its plan: a token bucket of **10** tokens (burst size b = 10) that refills **1 token every 6 s** (10 a minute), plus a quota of **5,000 requests a day**.

| Path prefix | Goes to | Notes |
|---|---|---|
| `/v1/timetable/*` | timetable service (2 copies) | public data for a logged-in student |
| `/v1/rooms/*` | rooms service (2 copies) | `GET /v1/rooms` cached at the gateway for 30 s |
| `/v1/grades/*` | grades service (2 copies) | needs the `grades.read` scope (F07) |
| anything else | `404` from the gateway | internal paths such as `/admin/*` are never exposed |

Indicative costs: one call to the shared counter in Redis **1 ms** (F12's toy round trip); checking a JWT's signature takes microseconds (F07).

---

## Tab 1: Learn

### Before You Start

1. From F07: the server checks who you are (a session or a signed JWT), and a fixed-window rate limit counts attempts per clock minute and refuses the rest with `429`, letting up to 2× through across a minute boundary.
2. From F03: a load balancer spreads requests over identical stateless servers, and any one box everything depends on is a single point of failure.
3. From F12: Redis is a shared in-memory store about 1 ms away, and a key can carry a TTL so it deletes itself.

### Everyday Analogy

An office building's reception desk is the one front door: every visitor checks in there, the receptionist looks at their badge once and tells them which floor to go to. Each visiting company gets a pot of 10 visitor passes that refills by 1 every 6 minutes, so a team of 10 can arrive at once, but a company that turns up at 10:00 with 30 people sends 10 upstairs and is told "come back at 10:06" for the next one. With three reception desks, they either phone one shared pass tally for every visitor, or each desk gets a third of the passes, and a company that always uses the north entrance runs out early. The analogy breaks down on speed: a receptionist handles a visitor a minute, a gateway thousands of requests a second.

### Why This Exists

**Problem.** The Campus API has 3 services and 200 student apps. Without one front door, every service repeats TLS, token checks and limits, and every app needs 3 addresses. And one buggy app calling `GET /v1/timetable` in a loop 100 times a second eats the capacity the other 199 share.

**Fix.** Put an API gateway in front: one address that terminates TLS, checks the token once, routes by path and gives each API key a token bucket, a steady rate plus a small burst. Requests over the limit get `429` with a `Retry-After`. Run several gateway copies that share one counter.

**When not to use it.** One service with one client of your own needs a load balancer, not a gateway. And a rate limit is not overload protection: if every app stays under its limit and the servers still drown, that is F32's load shedding.

*(≈ 140 words.)*

### Follow One Request (StepTrace)

Toy setup: StudyBuddy (`sb-123`) had **3** tokens left at 10:00:00; plan b = 10, 1 token every 6 s.

| # | label | detail |
|---|---|---|
| 1 | Front door | At **10:00:12** `GET /v1/timetable/42` arrives at `api.campus.example` over HTTPS. The gateway ends TLS (F01), checks the JWT's signature and expiry in microseconds (F07), and adds `X-Request-ID: req-7f3a` so every service logs the same id (F32). |
| 2 | Check the bucket | Key `sb-123`: 3 tokens at 10:00:00, plus 1 at :06 and 1 at :12 = **5**. One request costs 1 → **4** left. One script call to the shared counter in Redis: **1 ms**. |
| 3 | Route by path | `/v1/timetable/*` matches the timetable route, so the gateway forwards it to one of the 2 timetable copies through a load balancer (F03). `/v1/admin/*` would get `404` here, never reaching a service. |
| 4 | Reply | Timetable answers `200` in 30 ms. The gateway adds `X-RateLimit-Remaining: 4` (header names vary, indicative) and replies: about **2 ms** of the 32 ms total was the gateway. |
| 5 | Too many | At **10:00:13** a bug in StudyBuddy fires **8** requests. The bucket has 4 + 1/6 ≈ 4.17 tokens: **4** go through, **4** get `429 Too Many Requests` with `Retry-After: 5`, because the next whole token appears at 10:00:18. |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **The one front door: routing by path**
   - *definition:* An <Term def="One server (usually several copies) in front of many services that every client calls: it routes each request by its path, checks the token once, applies rate limits and quotas, and passes the request on.">API gateway</Term> is a reverse proxy, a server that receives requests meant for others and forwards them, with a routing table: each path prefix (a route) goes to one service. Apps learn one address; services sit privately behind it.
   - *example:* Without a gateway, 200 apps each store 3 service addresses: moving the rooms service means **200** app updates. With one, apps store `api.campus.example`, and the move is **1** changed route. Unknown paths (`/admin/*`) get `404` at the door, so internal endpoints are never reachable from outside.
   - *gotcha:* A gateway is not a load balancer, though it often contains one: the load balancer (F03) spreads requests over identical copies of *one* service; the gateway decides *which* service, then hands off. Many products do both.

2. **Do it once at the door, and keep the door thin**
   - *definition:* Jobs every service would otherwise repeat move to the gateway: TLS termination (F01), checking the token (F07), adding a request ID for tracing (F32), limits and quotas (cards 3–8), and sometimes a response cache for public, rarely changing answers.
   - *example:* `GET /v1/rooms` (the room list, same for everyone) is cached at the gateway for **30 s**. At **50** requests/s, the rooms service sees 1 request per 30 s per gateway copy: with 3 copies, **0.1**/s instead of 50/s. The token is checked once at the door instead of once in each of 3 services.
   - *gotcha:* Every request now passes through the gateway, so one copy is a single point of failure for all 3 services: run at least 3 copies in different zones behind a load balancer (F03), each ≤ 80% busy. And keep it thin: business rules ("a student can't book more than 2 rooms") belong in the service; in the gateway, every team's change redeploys everyone's front door.

3. **What to count by: keys and quotas**
   - *definition:* The <Term def="What a rate limiter counts by: an API key (one app), a user id from the token, or an IP address; each key gets its own counter or bucket.">rate-limit key</Term> is what the counter belongs to: an API key (one app), a user id from the token, or an IP address. A <Term def="A cap on the total requests a key may make in a long period, such as 5,000 a day, reset at a fixed time; a rate limit shapes requests per second or minute, a quota caps the day or month.">quota</Term> caps the total over a long period, such as 5,000 a day; the rate limit shapes the seconds and minutes.
   - *example:* StudyBuddy's plan allows 10/min, which is up to 10 × 1,440 = **14,400** a day; its quota caps the day at **5,000**, about 35% of that. Keyed by IP instead: a residence hall's **2,000** students share one public address through NAT (the router gives all of them one outside address), so a per-IP limit of 100/min leaves each student 100 ÷ 2,000 = **0.05**/min: one request every 20 minutes.
   - *gotcha:* An attacker with **50** cloud addresses gets 50 × any per-IP limit, while one dorm gets throttled. Key on the API key or user id *after* the token check; keep per-IP limits for requests that have no token yet, such as `/login` (F07's per-IP login limit).

4. **The fixed window, one level deeper**
   - *definition:* F07's fixed-window rate limit is one counter per key per clock minute, such as `rl:sb-123:10:01`, increased on each request (Redis `INCR`) and given a TTL so it deletes itself (F12). It is cheap, one number per key, which is why it is everywhere. F07 showed one account slipping 10 attempts past a limit of 5 within 2 s at the minute boundary.
   - *example:* Look at any 60 s span, not the clock minute. Limit 20/min: apps A, B and C each send 30 requests at 10:00:50–:59 and 30 at 10:01:00–:09. Each gets 20 + 20 = **40** through in **17 s**, so the backend, sized for 3 × 20 = 60 a minute, gets **120** in 17 s (Play preset 1).
   - *gotcha:* Every key's window resets at the same :00, so bursts from different apps line up on the same second. Starting each key's window at its own offset spreads the resets, but each key can still get 2× its limit across its own boundary; the fixes are the next two cards.

5. **Sliding windows: an exact log or a weighted counter**
   - *definition:* A <Term def="A rate limiter that stores the timestamp of every allowed request in the last window and allows a new one only if fewer than the limit remain: exact, but memory grows with the limit.">sliding window log</Term> keeps the time of every allowed request in the last 60 s and allows a new one only if fewer than L are left: exact. A <Term def="A rate limiter that keeps only this window's count and the previous window's, and estimates the last 60 s as previous × (share of the previous window still inside) + current.">sliding window counter</Term> keeps just two counts and estimates the last 60 s as previous × (share of the previous window still inside the span) + current.
   - *example:* Counter, limit 20, at 10:01:15 (15 s into the window): previous 18, current 5. Estimate 18 × 45 ÷ 60 + 5 = 13.5 + 5 = **18.5**; one more makes 19.5 ≤ 20, so **allowed**. Log memory: 10,000 keys × 1,000 timestamps × 8 B = **80 MB**; counters: 10,000 × 2 × 8 B = **160 KB** (indicative).
   - *gotcha:* The counter assumes last minute's requests were spread evenly. In Play's boundary burst they were all bunched at the end, so it lets **23** through per app where the exact log allows **20**: approximate, but far from the fixed window's 40. Cloudflare reported about 0.003% wrong decisions on real traffic (indicative).

6. **Token bucket (and its cousin, the leaky bucket)**
   - *definition:* A <Term def="A rate limiter per key holding up to b tokens; tokens refill at a steady rate r, each request takes one, and a request finding no token is rejected; it allows bursts up to b and an average of r.">token bucket</Term> holds up to b tokens, refills at a steady rate r (the refill rate), and each request takes one; no token, `429`. The <Term def="The most tokens a token bucket can hold, b: how many requests a quiet client may send at once before the steady refill rate limits it.">burst size</Term> b is how many a quiet client may send at once. Store just two numbers per key, tokens and last update time, and add the refill on each request: tokens = min(b, tokens + seconds × r).
   - *example:* StudyBuddy (b 10, 1 token per 6 s) is quiet for 2 minutes: the bucket is full at **10**, not 20, because it is capped. It sends 15 at once: **10** pass, **5** get `429`; after that, 1 per 6 s. In any 60 s it gets at most b + 10 = **20**.
   - *gotcha:* b is a promise your backend must keep: 200 apps × b 10 = **2,000** requests that may arrive in the same second. Its cousin the <Term def="A rate limiter that puts requests in a fixed-size queue and lets them out at a steady rate; requests that find the queue full are rejected. Unrelated to F21's bucket-and-hose analogy for a video buffer.">leaky bucket</Term> (unrelated to F21's bucket-and-hose picture of a video buffer) queues requests and releases them at a fixed rate: queue 5, one every 6 s, 8 arrive → 5 released at 0, 6, 12, 18 and 24 s, 3 rejected. Smooth for the backend, but requests wait (NGINX's `limit_req` works this way, indicative).

7. **Saying no: `429` and `Retry-After`**
   - *definition:* Over the limit, the gateway answers `429 Too Many Requests` with a <Term def="An HTTP response header telling the client how many seconds to wait (or until what time) before trying again, sent with a 429 or 503.">Retry-After</Term> header: seconds until a retry can succeed. Good clients wait that long, and back off further on repeated `429`s (F15's exponential backoff with jitter). A `429` says "you, slow down"; F32's `503` says "the server is overloaded, everyone".
   - *example:* Step 5: `Retry-After: 5`. A client that ignores it and retries every 100 ms gets **50** more `429`s in those 5 s, each still costing the gateway a counter check; one that waits sends **1** retry, which succeeds. A daily quota that ran out at 15:00 gets `Retry-After` until the reset at 00:00 UTC: **32,400** s.
   - *gotcha:* Rejected requests are not free: the gateway still ends TLS, checks the token and asks the counter. That is why the limit sits at the gateway, before any service, and why a client that hammers through its `429`s needs a stricter key, not more capacity.

8. **Many gateway copies: one shared counter or a slice each**
   - *definition:* With 3 gateway copies, a key's requests land on all of them. A <Term def="One counter (or bucket) per key in a store every gateway copy reaches, such as Redis, updated atomically on every request so all copies enforce one limit; costs about one round trip per request.">shared counter</Term> keeps one count per key in Redis that every copy updates: exact, about **1 ms** extra per request. The alternative is a local limit: each copy enforces L ÷ N in its own memory, free but blind to the others.
   - *example:* Limit 20/min, 3 copies. Shared: every request is one Redis call, rejected ones too: Play preset 2 makes **330** calls for 330 requests. Local: each copy allows ⌊20 ÷ 3⌋ = **6**/min. An app at 15/min whose keep-alive connections send 60% of its requests to copy 1 puts 9/min there, so it gets `429`s while under its plan: **18** unfair `429`s in Play preset 3.
   - *gotcha:* The shared update must be one atomic step (Redis `INCR`, or a small Lua script that checks and updates together): two copies that both read 19 and both write 20 let 21 through, F06's race condition. And decide what happens if Redis is down: allow anyway (fail open) or reject (fail closed); M24 covers choosing per limit.

### Common Beginner Myths

- **Myth: "A rate limiter protects my servers from overload."** It protects apps from *each other*. 1,000 apps each politely under 20/min still send 20,000/min, and if the backend handles 5,000/min it drowns with no `429` anywhere. Size limits against capacity, and use F32's load shedding for overload.
- **Myth: "Limit by IP address; it's simple and fair."** A residence hall's 2,000 students can share one public IP through NAT, so a per-IP limit throttles all of them together, while an attacker with 50 addresses gets 50 × the limit. Key on the API key or user id once the token is checked.
- **Myth: "A limit of 20 a minute means never more than 20 in any minute."** A fixed window lets **40** through in 17 s across a boundary, and a token bucket allows up to b + 20 in any 60 s (39 with b = 20 in Play). Read "20 a minute" as an average, and choose the burst on purpose.
- **Myth: "With 3 gateway copies, give each a third of the limit and you're done."** Traffic is rarely split evenly: long-lived connections stick to one copy. An app at 15/min under a 20/min plan gets **18** `429`s over 2 minutes in Play's "Split limits" preset. Share one counter, or accept and measure the unfairness.

---

## Tab 2: Play

### Concept: "Replay the same requests through every limiter"

You pick the limiter, the token bucket's burst size, a traffic pattern and how many gateway copies count. The sandbox replays one fixed, 2-minute list of request arrivals through that setup, request by request, and shows exactly which got through and which got `429`, the busiest 60 s for one app against its limit, the backend's busiest minute against its capacity, the cost of the shared counter, and the `429`s caused only by splitting the limit across copies.

The sandbox (plain divs + SVG) shows:
- **Timeline strip:** 0–120 s with a dashed line at 60 s labelled `window boundary`. One row per app (A, B, C, and H when present); each arrival is a tick, `emerald` if allowed and `rose` if it got `429`; ticks in the same second stack upward. A bracket marks the busiest 60 s for the app with the highest peak, labelled `{peak} in 60 s · limit 20`.
- **Front door diagram:** apps on the left → 1 or 3 gateway boxes (`G1 60% · G2 30% · G3 10%` when there are 3) → a `Backend 80/min` box. With `3 · shared counter`, each gateway has a dashed arrow to a `Redis` box labelled `+1 ms · {calls} calls`. With `3 · local ÷ 3`, each gateway shows `6/min each`. The backend box turns `rose` with `backend saturated` when saturated.
- **Metrics row** (6, below) and **Events** (one line per notable thing, saying what happened and why).

One idea: **the algorithm decides the shape of what gets through (a fixed window can let 2× slip across a boundary; a token bucket allows exactly b at once, then a steady rate), and where the counter lives decides the price (a shared counter costs a round trip per request; a slice per copy is free but unfair when traffic is uneven).**

### Fixed workload (stated in the sandbox description; all indicative)

- Every app (API key) has the same plan: **L = 20 requests per 60 s**. For the token bucket that is a refill of 20 ÷ 60 = 1 token every **3 s**, with bucket size b (the Burst control); the bucket starts full at t = 0.
- The **backend** behind the gateway handles **80 requests per 60 s** in total.
- Time runs from **t = 0 to t = 119 s**; fixed windows are **[0, 60)** and **[60, 120)**. All arrivals are at whole seconds; requests in the same second are processed in the order A, B, C, H, and in list order within an app.
- **Arrival patterns** (fixed lists):

| Pattern | App | Arrival times (s) | Requests |
|---|---|---|---|
| Steady | A | 0, 4, 8, …, 116 (1 every 4 s) | 30 |
| | B | 1, 5, 9, …, 117 | 30 |
| | C | 2, 6, 10, …, 118 | 30 |
| | **total** | 15 per app per minute, under the limit of 20 | **90** |
| Burst at a window boundary | A, B, C | each sends **3** requests at every second t = 50, 51, …, 69 (nothing else) | 60 each, **180** |
| One heavy app among many | A, B, C | as Steady | 90 |
| | H | **2** requests at every second t = 0, 1, …, 119 (120 a minute) | 240 |
| | **total** | | **330** |

- **Routing across 3 copies** (both 3-gateway options): an app's i-th request (i = 0, 1, 2, … counted per app) goes to `ROUTE[i mod 10]` with `ROUTE = [G1, G1, G2, G1, G1, G2, G1, G3, G1, G2]`: 6 of every 10 requests to G1, 3 to G2, 1 to G3. This stands in for keep-alive connections (F01) that stick to one copy. With `1 gateway`, routing doesn't matter.
- **Shared counter:** one counter per app in Redis, used by all 3 copies; every checked request (allowed or rejected) costs **1** call of **1 ms**. **Local ÷ 3:** each copy keeps its own counter per app with limit ⌊20 ÷ 3⌋ = **6** per 60 s (token bucket: refill 6 per 60 s, 1 token every 10 s; bucket max(1, ⌊b ÷ 3⌋), starting full).

### Controls (4, each in `ControlField`)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Limiter | Segmented | `No limit` / `Fixed window` / `Sliding window counter` / `Token bucket` | `Fixed window` | How the gateway decides whether an app is over 20 requests a minute. |
| Burst size (b) | Slider | 1 to 20, step 1 | 5 | Token bucket only: how many tokens the bucket holds, the most an idle app can send at once. |
| Traffic pattern | Segmented | `Steady` / `Burst at a window boundary` / `One heavy app among many` | `Steady` | Which fixed 2-minute list of arrivals is replayed (table in the description). |
| Gateways | Segmented | `1 gateway` / `3 · shared counter` / `3 · local limit ÷ 3` | `1 gateway` | One copy counting in memory, three copies sharing one Redis counter, or three copies each enforcing a third. |

`ControlField.value` shows the limiter name, `b = {b}` (or `b = {b} (unused)` when the limiter isn't the token bucket), the pattern name and the gateway option.

### Model (pure `simulate()`, no randomness)

Constants (all **indicative**):

```
L        = 20            // requests per 60 s per app
WIN      = 60            // window length, s
BACKEND  = 80            // requests per 60 s the backend handles
HOP_MS   = 1             // one shared-counter call to Redis (F12's toy round trip)
N        = 3             // gateway copies in the 3-gateway options
ROUTE    = [1, 1, 2, 1, 1, 2, 1, 3, 1, 2]     // gateway for an app's i-th request: ROUTE[i mod 10]
T_END    = 120           // replay runs over t = 0 … 119 s
```

Derived inputs:

```
limiter ∈ {none, fixed, sliding, token}          // anything else → fixed
b       = clamp(round(burst), 1, 20)
pattern ∈ {steady, boundary, heavy}              // anything else → steady
gw      ∈ {one, shared, local}                   // anything else → one
lim     = gw == local ? floor(L / N) : L         // 20, or 6 per copy
bucket  = gw == local ? max(1, floor(b / N)) : b
```

**1. Which counter a request uses.** `none`: no counter, every request allowed. `one` and `shared`: one counter per app. `local`: one counter per (app, gateway), gateway = `ROUTE[i mod 10]`.

**2. The three algorithms** (all integer arithmetic; `t` is a whole second; a counter is created empty, or full for the token bucket, on first use):

```
fixed:    k = floor(t / WIN); if k ≠ counter.window: counter.prev = (k == counter.window + 1 ? counter.curr : 0); counter.curr = 0; counter.window = k
          allow if curr + 1 ≤ lim;                    if allowed: curr += 1
sliding:  same window roll as fixed;  e = t − k × WIN  (seconds into the window)
          allow if prev × (WIN − e) + WIN × (curr + 1) ≤ WIN × lim     // = prev × (60 − e)/60 + curr + 1 ≤ lim, without fractions
          if allowed: curr += 1
token:    tokens are stored in sixtieths: units (start = bucket × 60); one request costs 60
          units = min(bucket × 60, units + lim × (t − last));  last = t      // refill lim/60 tokens per s
          allow if units ≥ 60;                        if allowed: units −= 60
```

Only allowed requests are counted (rejected ones don't add to `curr` or take tokens).

**3. Retry-After for the first `429`.** For the first rejected request (at time t, on counter c): the smallest whole d in 1 … 300 such that one more request on c at t + d would be allowed if nothing else arrived (checked without changing c). Closed forms: fixed → next window start − t; token → ceil((60 − units) ÷ refill per s); sliding → the search. Clamped to 300.

**4. Outputs**

```
arrivals    = length of the pattern's list
allowed     = count of allowed;  rejected = arrivals − allowed           // rejected = 429s
peakApp     = max over apps, over s = 0 … 119, of allowed requests from that app with s ≤ t < s + 60
peakAll     = same over all apps together (the backend's busiest 60 s)
ratio       = peakApp / L
loadPct     = peakAll / BACKEND × 100
saturated   = peakAll > BACKEND
calls       = gw == shared and limiter ≠ none ? arrivals : 0             // one Redis call per request, rejected ones too
extraMs     = gw == shared and limiter ≠ none ? HOP_MS : 0
unfair      = gw == local and limiter ≠ none ? number of requests rejected here that the same limiter with gw = shared allows : 0
```

`unfair` is computed by replaying the same list a second time with `gw = shared` and comparing request by request.

**Clamps and guards:**
- Every input is clamped or picked from a fixed list with a fallback. Divisors are constants (`WIN`, `L`, `BACKEND`, `N`) or the token refill `lim ≥ 6 > 0`. `floor(L / N) = 6 ≥ 1` and `max(1, …)` keep local counters non-empty.
- The Retry-After search is bounded (d ≤ 300); every limiter allows again within 60 s of quiet, so the clamp is never reached with these lists.
- Largest values: arrivals **330**; peakApp **120** (H with no limit, 6×); peakAll **180** (boundary, no limit) → loadPct **225%**; calls **330**. All integers except ratio and loadPct.
- Every displayed number passes `finite()`. `ratio` shows 2 decimals with trailing zeros dropped (`2`, `1.15`, `0.75`); `loadPct` 1 decimal, rounded half up (`86.3`, `48.8`).
- **Saturation:** when `saturated`, the backend metric reads `{peakAll} in its busiest minute · backend saturated ({loadPct}%)` instead of a plain percentage.

### Metrics row (6)

| Metric | Value | Tone |
|---|---|---|
| Allowed / `429` | `{allowed} allowed · {rejected} got 429` with hint "{arrivals} requests replayed" | ok if rejected = 0; warn otherwise; neutral for `No limit` |
| Busiest 60 s for one app | `{peakApp} (app {X}) vs limit 20 · {ratio}×` with hint "most allowed requests from one app in any 60 s span" | ok ≤ 20, warn ≤ 30, bad above |
| Backend busiest minute | `{peakAll} of 80/min ({loadPct}%)` or the saturated label; hint "all apps together, any 60 s span" | ok ≤ 80%, warn ≤ 100%, bad saturated |
| Limit check cost | `none` (No limit) · `in memory · ~0 ms` (1 gateway, local) · `+1 ms per request · {calls} Redis calls` (shared) | neutral |
| Unfair `429`s | local: `{unfair} a shared counter wouldn't send` with per-app breakdown in the hint; otherwise `0 (one counter per app)` | ok 0, bad > 0 |
| First `429` | `app {X} at t = {t} s · Retry-After: {d} s` (local adds `on G{g}`), or `none` | neutral |

### Presets (3)

Each sets all four controls.

| Name | Limiter | Burst (b) | Traffic pattern | Gateways |
|---|---|---|---|---|
| Fixed window at the boundary | Fixed window | 5 | Burst at a window boundary | 1 gateway |
| Heavy app, shared token bucket | Token bucket | 5 | One heavy app among many | 3 · shared counter |
| Split limits, uneven traffic | Fixed window | 5 | Steady | 3 · local limit ÷ 3 |

**1. Fixed window at the boundary**

| Quantity | Arithmetic (per app; A, B and C are identical) | Value |
|---|---|---|
| Window [0, 60) | 3/s at t = 50–55 = 18, t = 56: 2 more = 20; the 3rd at 56 and all 9 at 57–59 rejected | 20 allowed, 10 rejected |
| Window [60, 120) | counter back to 0 at t = 60: same again (60–65: 18, 66: 2) | 20 allowed, 10 rejected |
| Allowed / `429` | 3 × 40 = 120; 3 × 20 = 60 | **120 allowed · 60 got 429** (warn) |
| Busiest 60 s for one app | t = 50–56 and 60–66 all fit in one 60 s span: 20 + 20 | **40 (app A) vs limit 20 · 2×** (bad) |
| Backend busiest minute | 3 × 40 = 120; 120 ÷ 80 = 150% | **120 in its busiest minute · backend saturated (150%)** (bad) |
| Limit check cost | one copy, counter in its memory | **in memory · ~0 ms** |
| Unfair `429`s | one counter per app | **0 (one counter per app)** |
| First `429` | A's 3rd request at t = 56; next window starts at 60 | **app A at t = 56 s · Retry-After: 4 s** |

**2. Heavy app, shared token bucket**

| Quantity | Arithmetic | Value |
|---|---|---|
| A, B, C | 1 request per 4 s vs 1 token per 3 s, starting with 5: the bucket never empties | 30 each allowed, 0 rejected |
| H | starts with 5; 2 arrive each second, 1 token per 3 s: allowed = floor(5 + 119 ÷ 3) = floor(44.67) = 44 of 240 | 44 allowed, 196 rejected |
| Allowed / `429` | 90 + 44 = 134; 196 | **134 allowed · 196 got 429** (warn) |
| Busiest 60 s for one app | H in [0, 60): floor(5 + 59 ÷ 3) = floor(24.67) = 24; 24 ÷ 20 | **24 (app H) vs limit 20 · 1.2×** (warn) |
| Backend busiest minute | [0, 60): A, B, C 15 each = 45, + H 24 = 69; 69 ÷ 80 = 86.25% | **69 of 80/min (86.3%)** (warn) |
| Limit check cost | one Redis call per request, the 196 rejected ones included | **+1 ms per request · 330 Redis calls** |
| Unfair `429`s | shared counter | **0 (one counter per app)** |
| First `429` | t = 0: 5 → 3; t = 1: 3.33 → 1.33; t = 2: 1.67, 1st allowed → 0.67, 2nd rejected; needs 0.33 more = 1 s | **app H at t = 2 s · Retry-After: 1 s** |

**3. Split limits, uneven traffic**

| Quantity | Arithmetic (app A; B and C are identical, each with its own index i) | Value |
|---|---|---|
| Window [0, 60) | i = 0–14; G1 gets i = 0, 1, 3, 4, 6, 8, 10, 11, 13, 14 (10 > 6): i = 10, 11, 13, 14 rejected; G2 gets 2, 5, 9, 12 (4); G3 gets 7 (1) | 11 allowed, 4 rejected |
| Window [60, 120) | i = 15–29; G1 gets 16, 18, 20, 21, 23, 24, 26, 28 (8 > 6): 2 rejected; G2 5, G3 2 | 13 allowed, 2 rejected |
| Allowed / `429` | 3 × 24 = 72; 3 × 6 = 18 | **72 allowed · 18 got 429** (warn) |
| Busiest 60 s for one app | window [60, 120) | **13 (app A) vs limit 20 · 0.65×** (ok) |
| Backend busiest minute | 3 × 13 = 39; 39 ÷ 80 = 48.75% | **39 of 80/min (48.8%)** (ok) |
| Limit check cost | each copy counts in its own memory | **in memory · ~0 ms** |
| Unfair `429`s | a shared counter allows all 90 (15 per minute < 20), so all 18 are unfair; A 6, B 6, C 6 | **18 a shared counter wouldn't send** (bad) |
| First `429` | A's i = 10 at t = 40 is G1's 7th in this window; G1's next window starts at 60 | **app A at t = 40 s on G1 · Retry-After: 20 s** |

Default state (no preset): Fixed window, b 5, Steady, 1 gateway → **90 allowed · 0 got 429**; busiest app **15 (app A) vs limit 20 · 0.75×**; backend 3 × 15 = 45 → **45 of 80/min (56.3%)**; **in memory · ~0 ms**; **0** unfair; first `429` **none**. All four limiters give the same result here: apps under their limit never see a `429`.

### Try This in 60 Seconds (3 missions)

1. Load **Fixed window at the boundary**: **120** allowed, one app gets **40** in 60 s (**2×**), backend **150% saturated**. Switch Limiter to `Sliding window counter`: **69** allowed, **23** per app (1.15×), backend **86.3%**. `Token bucket` (b 5): **33**, **11** per app, **41.3%**. Drag b to 20: **78**, **26** per app, **97.5%**. `No limit`: **180**, **225%**. Same requests, five very different backends.
2. Load **Heavy app, shared token bucket**: H gets **196** `429`s, A, B and C get **0**, backend **86.3%**. Switch Limiter to `No limit`: H's 120 a minute all go through and the backend hits **165** in a minute (**206.3%, saturated**), hurting A, B and C too. Back to `Token bucket` and drag b to 20: H's busiest 60 s rises 24 → **39** and the backend **84 (105%, saturated)**. The burst size is a promise the backend must keep.
3. Load **Split limits, uneven traffic**: **18** `429`s for apps that stayed under their plan, the first at t = 40 on G1. Switch Gateways to `3 · shared counter`: **0** `429`s, at the price of **+1 ms** on each of **90** requests. Back to `3 · local limit ÷ 3` with `Token bucket`: **27** unfair `429`s (b 5 gives each copy a bucket of 1); drag b to 20: **3**.

Arithmetic for the missions: (1) Sliding counter per app: window [0, 60) as fixed, 20; in [60, 120) prev = 20, allowed only when 20 × (60 − e) + 60 × (curr + 1) ≤ 1,200, i.e. at e = 3, 6, 9 (t = 63, 66, 69) → 3; 23 × 3 = 69; 69 ÷ 80 = 86.25%. Token b 5: t = 50: 3 allowed (5 → 2); t = 51: 2.33 → 2 allowed; then 1 per 3 s at t = 53, 56, 59, 62, 65, 68 → 6; 3 + 2 + 6 = 11; × 3 = 33 → 41.25%. b 20: floor(20 + 19 ÷ 3) = floor(26.33) = 26; × 3 = 78 → 97.5%. No limit: 180 ÷ 80 = 225%. (2) No limit: 45 + 120 = 165 → 206.25%. b 20: H in [0, 60) = floor(20 + 59 ÷ 3) = 39; 45 + 39 = 84 → 105%; H allowed over 2 min = floor(20 + 119 ÷ 3) = 59, 181 rejected. (3) Shared: every app is at 15 per 60 s < 20 → 0 rejected; 90 calls. Local token, b 5: each copy's bucket max(1, ⌊5 ÷ 3⌋) = 1, refill 1 per 10 s; replay gives 9 `429`s per app = 27, 63 allowed. b 20: bucket ⌊20 ÷ 3⌋ = 6; 1 per app = 3, 87 allowed.

Other exact results a builder can check against (b 5 unless stated):

| Pattern · gateways | No limit | Fixed | Sliding counter | Token bucket |
|---|---|---|---|---|
| Steady · 1 or shared | 90 / 0 · peak 15 · 45 (56.3%) | same | same | same |
| Steady · local | 90 / 0 | 72 / 18 · unfair 18 | 69 / 21 · unfair 21 | 63 / 27 · unfair 27 |
| Boundary · 1 or shared | 180 / 0 · peak 60 · 225% | 120 / 60 · peak 40 · 150% | 69 / 111 · peak 23 · 86.3% | 33 / 147 · peak 11 · 41.3% |
| Boundary · local | 180 / 0 | 90 / 90 · peak 30 · 112.5% · unfair 36 | 54 / 126 · peak 18 · 67.5% · unfair 24 | 18 / 162 · peak 6 · 22.5% · unfair 27 |
| Heavy · 1 or shared | 330 / 0 · peak 120 · 206.3% | 130 / 200 · peak 20 · 81.3% | 129 / 201 · peak 20 · 81.3% | 134 / 196 · peak 24 · 86.3% |
| Heavy · local | 330 / 0 | 108 / 222 · peak 18 · 71.3% · unfair 30 | 102 / 228 · peak 18 · 63.8% · unfair 43 | 99 / 231 · peak 18 · 63.8% · unfair 62 |

(Cells are allowed / rejected · busiest app · backend busiest minute. 51 ÷ 80 = 63.75% rounds half up to 63.8%. Heavy · local · token: H 36 allowed; A, B, C 9 `429`s each; unfair 62 = H 35 + 27.)

### Explain why (events, one line each)

- Always (plan): "Every app may make 20 requests per 60 s. {Limiter} decides which of the {arrivals} replayed requests count against that."
- `No limit`: "Nothing counts requests: all {arrivals} reach the backend, so one app can take {peakApp} in a minute and the other apps share whatever is left."
- `saturated`: "The backend handles 80 requests a minute but got {peakAll} in its busiest 60 s ({loadPct}%): requests queue and slow down for every app. Per-app limits cap each app; if the sum of everyone's limits is above capacity, that's F32's overload problem."
- Fixed, `peakApp > L`: "App {X}'s counter went back to 0 at t = 60, so 20 requests just before the boundary and 20 just after all counted as 'under 20 a minute': {peakApp} in one 60 s span, {ratio}× the limit."
- Fixed, boundary pattern: "All three apps' windows reset at the same second, so their boundary bursts landed together on the backend."
- Sliding counter, `rejected > 0` after t = 60: "At t = 60 the counter still remembers the previous window: 20 × (60 − e)/60 of it counts, so app {X} gets one request every 3 s until the old window fades, not a fresh 20."
- Sliding counter, boundary pattern: "The estimate assumes last minute's 20 requests were spread evenly; they were bunched at t = 50–56, so it allowed {peakApp} instead of the exact 20 a sliding log would allow."
- Token bucket: "Each app's bucket holds up to {b} tokens and refills 1 every 3 s: a quiet app can send {b} at once, then 1 per 3 s. In any 60 s it can get at most {b} + 20."
- Token bucket, `b ≥ 15`, heavy or boundary pattern: "A bucket of {b} lets a heavy app take {b} requests in one moment, on top of its steady 20 a minute: the backend has to absorb every app's burst at once."
- `rejected > 0`: "{rejected} requests got 429 Too Many Requests. The first, app {X} at t = {t} s, was told Retry-After: {d} s, the wait until its counter would allow one more; a good client waits that long, then backs off further (F15)."
- Heavy pattern, `rejected > 0`, not local: "Only H went over its plan, so only H got 429s ({rejH}); A, B and C stayed under 20 a minute and never noticed the limit."
- `3 · shared counter`: "All three copies ask one counter in Redis per request: {calls} calls (rejected requests included), +1 ms each. Exact, but the counter is now on every request's path; if Redis is down, the gateway must choose to allow (fail open) or reject (fail closed)."
- `1 gateway`: "One gateway copy is a single point of failure for every service behind it. Real setups run several behind a load balancer (F03), which is where the counter question starts."
- `3 · local limit ÷ 3`, `unfair > 0`: "Each copy allows only 6 per minute per app, but 6 of every 10 of an app's requests reach G1 (connections stick), so G1 rejects while G2 and G3 have room: {unfair} 429s a shared counter wouldn't send."
- `3 · local limit ÷ 3`, token bucket, `b < 6`: "Each copy's bucket is max(1, ⌊{b} ÷ 3⌋) = {bucket}: splitting the burst across copies leaves almost no burst anywhere."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. Put one thin API gateway (several copies behind a load balancer) in front of your services for routing, TLS, the token check, request IDs and limits; keep business logic in the services.
2. Default to a token bucket per API key or user id: rate = what a normal busy app needs, burst = what your backend can absorb from everyone at once; add a daily quota for totals, and answer `429` with `Retry-After`.
3. With several gateway copies, share one atomic counter (Redis, about 1 ms) when accuracy matters; split the limit per copy only if traffic is spread evenly and you've measured how unfair it gets.

### Mainstream tools (indicative; from memory, not verified against sources)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| Kong Gateway (oss) | An API gateway built on NGINX, configured with routes, services and plugins | Path and host routing, key and JWT auth, and a rate-limiting plugin whose counters can live per node, in the database cluster, or in Redis (indicative) | The open-source plugin counts in fixed windows per second / minute / hour / day; sliding windows are in the paid "advanced" plugin (indicative); per-node counting has the local ÷ N problem |
| Amazon API Gateway (aws) | AWS's managed gateway in front of Lambda functions and HTTP services | Usage plans per API key: a token bucket (rate + burst) and a daily / weekly / monthly quota with no servers to run; `429` on throttling | AWS documents throttling as best effort, not exact; account-wide default limits (around 10,000 requests/s with a 5,000 burst, indicative) apply above your own plans |
| NGINX (oss) | A web server and reverse proxy (F01) often used as a simple gateway | `limit_req` is a leaky bucket per key (`rate=10r/s`, a `burst` queue, `nodelay` to skip the waiting), cheap and fast | Counters live in each server's own shared memory, so 3 NGINX servers enforce 3 separate limits; it returns `503` by default unless you set `limit_req_status 429` (indicative) |
| Envoy (oss) | A programmable proxy used as an edge gateway or sidecar (F03) | A local rate-limit filter (a token bucket in each copy) and a global rate-limit call to a separate service, often Envoy's `ratelimit` backed by Redis (indicative) | The global check adds a network call per request; you choose whether a failed check allows or rejects the request |
| Cloudflare rate limiting (managed) | Rate-limit rules applied at Cloudflare's edge before traffic reaches you | Stops floods by IP, header or API key far from your servers; no infrastructure to run | Counters are kept per edge data centre, so a client spread over several locations can exceed the rule (indicative); IP-based rules hit shared campus addresses |
| Redis (oss) | The in-memory store (F12) most self-built limiters keep counters in | `INCR` + `EXPIRE` for a fixed window, or a short Lua script that refills and takes a token in one atomic step; about 1 ms per call in the same zone (indicative) | One more system on every request's path: plan for its failure (allow or reject?) and for one abusive key becoming its hottest key |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-24-api-gateway-rate-limiter`

| Plain-English intuition | Mastery term |
|---|---|
| "Each company's pot of 10 passes that refills 1 every 6 minutes" | Token bucket / GCRA per key: rate and burst, one timestamp per key |
| "Three desks phoning one shared pass tally" | Central counter store on the request path: added latency, limiter load, and the abusive tenant as the hottest key |
| "Each desk gets a third of the passes" | Local decisions with async aggregation; false rejections under skew vs overshoot bounded by the sync interval |
| "Come back at 10:06" | `429` + `Retry-After`; fail open vs fail closed when the counter store is down |
| "Count visitors, or how long each one stays" | Cost-weighted limits and per-tenant concurrency limits for the noisy tenant |
| "The receptionist only checks badges and gives directions" | Thin data plane; config pushed by a control plane, with last-known-good config (static stability) |

What changes at massive scale (`changes`, exactly 3):

1. Hundreds of gateway copies in several regions can't afford a remote counter call on every request, so each decides locally and syncs counts every 100 ms to 1 s, and the allowed overshoot is written down as a target instead of treated as a bug.
2. When the counter store fails, each limit needs its own answer: ordinary API limits fail open with a small local backstop, while abuse and cost limits (login codes, paid AI tokens) fail closed; and the heaviest abuser's key is cached as "over limit until T" so it can't overload the limiter itself.
3. Requests stop being equal: limits count cost (a big scan or a long AI prompt counts more than a small read), plan changes roll out region by region from a control plane, and billing comes from durable gateway logs, not from counters that expire.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f33-api-gateway-ratelimit-101-`)

**`f33-api-gateway-ratelimit-101-q1` (scenario).** The Campus API limits each **IP address** to **100 requests a minute**. On Monday at 09:00 an assignment opens and students in one residence hall, about **2,000** of them on the hall's Wi-Fi, all get `429`s, while students at home are fine. Every request carries a valid student token. What is the best fix?
- A. Raise the per-IP limit to 100,000 a minute so the hall fits.
- B. Block the residence hall's IP address: that much traffic from one address must be an attack.
- C. Key the limit on the user id from the token (and the app's API key), and keep a per-IP limit only for requests without a token, such as `/login`. **(correct)**
- D. Switch the per-IP limit from a fixed window to a token bucket.
- *Hint:* How many people does one IP address stand for here, and what does the gateway already know about each request?
- *Explanation:* The hall's router gives all 2,000 students one public address (NAT), so 100/min per IP is 0.05/min per student. Every request already has a checked token, so the gateway can count per student or per app (C), which is fair whatever network they're on. A lets a single attacker with one address send 100,000 a minute. B locks out 2,000 honest students. D changes the shape of the limit but still counts all 2,000 students as one key.

**`f33-api-gateway-ratelimit-101-q2` (scenario).** An API key is limited to **100 requests a minute** with a fixed window on clock minutes. Logs show the key sent **200** requests between 10:00:50 and 10:01:10, all accepted, and the backend stuttered. You want any 60 s span to stay close to 100, while still letting an app send about 10 at once. Which change does it?
- A. A token bucket with rate 100 a minute and bucket size 100.
- B. A token bucket with rate 100 a minute and bucket size 10. **(correct)**
- C. Keep the fixed window but halve the limit to 50 a minute.
- D. Keep the fixed window but start each key's window at its own random second instead of :00.
- *Hint:* For a token bucket, the most in any 60 s is b + rate × 60 s.
- *Explanation:* B allows at most 10 + 100 = 110 in any 60 s, and an idle app can still send 10 at once. A allows 100 at once plus 100 refilled over the next minute: up to 200, the same 2× as the fixed window. C cuts every honest app's limit in half and still allows 2 × 50 = 100 within seconds across a boundary. D spreads different keys' resets apart, but this one key still gets 2× across its own boundary.

**`f33-api-gateway-ratelimit-101-q3` (scenario).** The API runs **4** gateway copies, and each enforces a local limit of 400 ÷ 4 = **100 a minute** per key for a plan of **400 a minute**. A customer's SDK keeps one long-lived connection, so all its requests reach copy 2. At **150 a minute**, well under its plan, it gets `429`s. What is the best fix?
- A. Count each key in one shared counter (for example a Redis Lua script) that all 4 copies update atomically, accepting about 1 ms per request. **(correct)**
- B. Set each copy's local limit to the full 400 a minute.
- C. Add 4 more gateway copies to spread the load.
- D. Tell the customer to retry every `429` immediately so a later request lands on another copy.
- *Hint:* Which option makes all copies enforce one number for the key, wherever its requests land?
- *Explanation:* With one shared counter the customer's 150 a minute is counted against 400, whichever copy it reaches (A); the price is one round trip per request. B lets a client that spreads over all 4 copies get 4 × 400 = 1,600 a minute. C makes it worse: 8 copies at 400 ÷ 8 = 50 each. D doesn't move the connection (it's long-lived, so retries reach the same copy) and every retry is one more rejected request to process.

**`f33-api-gateway-ratelimit-101-q4` (scenario).** A student app gets `429 Too Many Requests` with **`Retry-After: 30`**. Its code retries every **100 ms** until a request succeeds. What happens, and what should the app do?
- A. Retrying every 100 ms is fine: the first retry after the 30 s will succeed, and the extra requests cost nothing.
- B. About 300 retries in those 30 s all get `429`, each still costing the gateway a token check and a counter call; the app should wait 30 s, then retry with exponential backoff if it gets another `429`. **(correct)**
- C. The app should switch to a second API key to double its limit.
- D. `429` is a permanent error, so the app should drop the request and show an error.
- *Hint:* What does the gateway do for a request it rejects, and what is `Retry-After` for?
- *Explanation:* 30 s ÷ 0.1 s = 300 retries, every one rejected, and each still has its TLS, token check and counter call done at the gateway (B); waiting the stated time costs nothing and succeeds, and F15's backoff covers the case where it doesn't. A ignores that rejected requests are real work, often enough to get a client blocked. C breaks the API's terms and limits are often per account anyway. D throws away work: `429` is temporary by definition, and `Retry-After` says exactly when to come back.

### Mini-design prompt (`defend`-style, id `f33-api-gateway-ratelimit-101-design`)

**Prompt.** The university opens a public "Campus API" (timetable, rooms, grades) for student-built apps. It has **10,000** users today and plans for **1,000,000** (a national student network). Design the gateway: routes, what you key limits on, each plan's token-bucket rate and burst, daily quotas, the `429` policy, how many gateway copies, and shared vs local counters. Compute the backend's worst-case load if every app runs at its limit, and the Redis calls per second. Show the arithmetic.

**Numbers (indicative).** Today **200** API keys: **190** free apps averaging **0.5** req/s each and **10** partner apps (clubs, the student union) averaging **20** req/s each; peak = **3×** average (F08). At 1,000,000 users: **5,000** keys, **4,900** free and **100** partners, same per-app averages. Backend capacity: **2,000** req/s today, **25,000** req/s at 1M. One gateway copy handles **2,000** req/s; one Redis node **50,000** ops/s, about **1 ms** per call. Keep everything ≤ **80%** busy.

**Walkthrough answer.**
1. **Routes.** `/v1/timetable/*` → timetable, `/v1/rooms/*` → rooms (cache `GET /v1/rooms` 30 s at the gateway), `/v1/grades/*` → grades, only with the `grades.read` scope (F07); anything else `404`. The gateway ends TLS, checks the token once, adds a request ID (F32), and does nothing else: no business rules.
2. **Keys.** Limit per API key (the app), checked after the token, so a dorm's shared Wi-Fi address doesn't matter. Keep a loose per-IP limit only on `/login` (F07). Optionally a per-user limit inside big partner apps.
3. **Traffic today.** Average 190 × 0.5 + 10 × 20 = 95 + 200 = **295** req/s; peak × 3 = **885** req/s.
4. **Plans.** Free: token bucket rate **2/s**, burst **10**, quota **100,000/day** (1.16/s on average). Partner: rate **100/s**, burst **200**, quota **2,000,000/day** (23.1/s on average). A free app's peak is 0.5 × 3 = 1.5/s < 2; a partner's 20 × 3 = 60/s < 100: normal peaks never see a `429`.
5. **Worst case with limits (today).** Every key at its rate: 190 × 2 + 10 × 100 = 380 + 1,000 = **1,380** req/s = **69%** of 2,000. Every bucket emptied in the same moment adds 190 × 10 + 10 × 200 = **3,900** requests, about 2 s of backend capacity: unlikely all at once, and F32's load shedding is the backstop. Quotas cap the day: one free app can't exceed 100,000 even at 2/s all day (172,800).
6. **429 policy.** `429` with `Retry-After` = seconds until the next token (or until the 00:00 UTC quota reset), plus remaining-count headers. Docs tell clients to wait `Retry-After`, then back off exponentially with jitter (F15). `503` is reserved for overload (F32).
7. **Gateway copies (today).** 885 ÷ 2,000 = 44%: 1 copy would do, but it's a single point of failure: run **3**, one per zone, behind a load balancer (F03). With one down: 885 ÷ 4,000 = **22%**.
8. **Shared vs local (today).** Shared Redis counter: one Lua script per request does the token bucket and the daily quota together: 885 calls/s = **1.8%** of one node, **+1 ms** per request. Local ÷ 3 would give a free app 0.67/s and a bucket of ⌊10 ÷ 3⌋ = 3 per copy, and an app whose keep-alive pins it to one copy would get a third of its plan. Choose **shared**; if Redis is down, allow requests using a small per-copy limit as a backstop (fail open; M24 covers the choice).
9. **At 1,000,000 users.** Average 4,900 × 0.5 + 100 × 20 = 2,450 + 2,000 = **4,450** req/s; peak **13,350** req/s. Worst case at the limits: 4,900 × 2 + 100 × 100 = 9,800 + 10,000 = **19,800** req/s = **79.2%** of 25,000 (on a 20,000 backend it would be 99%: scale the backend or lower partner rates). Gateway copies: **12**, 4 per zone: 13,350 ÷ 24,000 = **55.6%**; a whole zone down leaves 8: 13,350 ÷ 16,000 = **83.4%**, tight but serving. Redis: 13,350 calls/s = **26.7%** of one node; use **2** primaries splitting keys by hash (F10), each with a replica (F09). Memory: 5,000 keys × about 100 B = **500 KB**.
10. **One runaway app.** A free app looping at 1,000 req/s gets 2 through per second and 998 `429`s, but each is still a Redis call on one key: 1,000 calls/s on one shard (2% of a node, fine). If it got much worse, the gateway could remember "`sb-123` is over its limit until 10:00:18" and reject locally (named; M24).

**Self-check rubric.**
- You routed by path, kept the gateway thin, and ran several copies behind a load balancer rather than one.
- You keyed limits on the API key or user id after the token check, and explained why not IP.
- You chose a token-bucket rate above each plan's normal peak and a burst on purpose, plus a daily quota, and computed the worst-case backend load with every app at its limit (1,380/s = 69% today; 19,800/s = 79.2% at 1M).
- You returned `429` with `Retry-After`, told clients to back off, and kept `429` (one client) apart from overload (`503`, F32).
- You compared a shared counter (+1 ms, Redis calls/s computed) with local ÷ N (free but unfair under uneven traffic) and said what happens when Redis is down.

### Glossary (10 terms; every `<Term>` used in the chapter appears here)

| Term | Plain-English definition |
|---|---|
| API gateway | One server (usually several copies) in front of many services that every client calls: it routes each request by its path, checks the token once, applies rate limits and quotas, and passes the request on. |
| Rate-limit key | What a rate limiter counts by: an API key (one app), a user id from the token, or an IP address; each key gets its own counter or bucket. |
| Quota | A cap on the total requests a key may make in a long period, such as 5,000 a day, reset at a fixed time; a rate limit shapes requests per second or minute, a quota caps the day or month. |
| Sliding window log | A rate limiter that stores the timestamp of every allowed request in the last window and allows a new one only if fewer than the limit remain: exact, but memory grows with the limit. |
| Sliding window counter | A rate limiter that keeps only this window's count and the previous window's, and estimates the last 60 s as previous × (share of the previous window still inside) + current. |
| Token bucket | A rate limiter per key holding up to b tokens; tokens refill at a steady rate r, each request takes one, and a request finding no token is rejected; it allows bursts up to b and an average of r. |
| Burst size | The most tokens a token bucket can hold, b: how many requests a quiet client may send at once before the steady refill rate limits it. |
| Leaky bucket | A rate limiter that puts requests in a fixed-size queue and lets them out at a steady rate; requests that find the queue full are rejected. Unrelated to F21's bucket-and-hose analogy for a video buffer. |
| Retry-After | An HTTP response header telling the client how many seconds to wait (or until what time) before trying again, sent with a `429` or `503`. |
| Shared counter | One counter (or bucket) per key in a store every gateway copy reaches, such as Redis, updated atomically on every request so all copies enforce one limit; costs about one round trip per request. |

---

## Open questions

1. **Limit is fixed at 20 a minute; burst is the slider.** The brief suggested a "Limit per minute" slider with a burst setting. With 4 controls, the sandbox keeps L constant (20 per 60 s) and makes the token bucket's burst size b the slider, and adds `No limit` to the Limiter control so the backend's saturation without a limiter is one click away. Raising L only rescales every number; changing b changes the shape, which is the lesson. A builder could swap the Burst slider for an L slider if reviewers prefer, but every preset and mission number would need recomputing.
2. **Sliding window log is not in the sandbox.** It is taught in card 5 with numbers; in Play it would always give the exact answer (20 per app in the boundary pattern), which the sliding counter's event quotes. Adding it would make 5 Limiter options.
3. **Whole-second, ordered replay.** All arrivals are at whole seconds and processed in the order A, B, C, H; the fixed and sliding windows check counts at that second, and the token bucket refills by whole seconds (in sixtieths of a token, so all arithmetic is integer). A model with sub-second arrivals would shift a few counts by one.
4. **Sliding-counter rule.** The sandbox allows a request when `prev × (60 − e)/60 + curr + 1 ≤ L` and counts only allowed requests. Real implementations differ (some count rejected requests too, some compare before adding 1); the card's example uses the same rule.
5. **Local limits round down and split the burst.** Each copy gets ⌊20 ÷ 3⌋ = 6 per minute and a bucket of max(1, ⌊b ÷ 3⌋), so local mode allows at most 18 a minute per app, never more than 20. "Unfair 429s" counts every request the local setup rejected that a shared counter would have allowed, including some of H's in the heavy pattern (35 of 62 at b 5); the per-app breakdown is in the metric's hint.
6. **The 60/30/10 routing cycle** (`ROUTE`) stands in for sticky keep-alive connections. It is the same for every app, so A, B and C have identical results; a builder may show the cycle in the sandbox description.
7. **Backend capacity is a per-minute number** (80 per 60 s), compared with the busiest 60 s of allowed requests. There is no queueing model: "saturated" means more was let through than the backend can handle in that minute. What happens next (queues, timeouts, shedding) is F32.
8. **Indicative constants.** 1 ms per Redis call (F12's toy), microseconds per JWT check (F07), the 30 ms service time, 2,000 req/s per gateway copy, 50,000 ops/s per Redis node, about 100 B per key, 80 MB vs 160 KB of limiter memory, and Cloudflare's ~0.003% figure (from the M24 spec, which marked it verified) are illustrative. Header names such as `X-RateLimit-Remaining` vary between APIs.
9. **Tool facts from memory.** Kong's plugin policies and fixed windows, Amazon API Gateway's usage plans, best-effort throttling and ~10,000 / 5,000 account defaults, NGINX `limit_req` as a leaky bucket per instance with `503` by default, Envoy's local and global rate limiting, Cloudflare counting per data centre, and Redis `INCR` / `EXPIRE` / Lua are indicative and were not checked against current docs (M24's spec verified some of them in Dec 2026).
10. **Batch boundaries and cross-references.** F01 (TLS termination, keep-alive), F03 (load balancer, single point of failure), F06 (race condition on the shared counter), F07 (authentication, JWT, scopes, the fixed-window login limit and its 2× edge: built on, not repeated), F08 (peak factor), F09 / F10 (Redis replicas and splitting keys), F12 (Redis, TTL, 1 ms), F15 (exponential backoff with jitter), F21 (the bucket analogy, explicitly distinguished) and F32 (request IDs, `503`, load shedding: "per-client fairness is here; protecting the server from total overload is F32") are referenced, not re-taught. F32 is written in parallel: align the `Retry-After` and `503` wording and the request-ID description when both are built. The analogy (office reception desk) does not repeat F01–F31's or F32's theme-park queue; the myths don't repeat earlier chapters' (F02's "just retry it" myth is about non-idempotent requests; F15's "more workers" myth is about a provider's limit).
