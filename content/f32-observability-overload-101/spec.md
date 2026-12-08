---
slug: f32-observability-overload-101
id: F32
title: "Observability & Overload 101"
phase: 2
bridges_to: mastery-23-overload-control
---

# F32: Observability & Overload 101

Summary line for the chapter header: *See what your system is doing with metrics, logs and traces, promise users a number (an SLO) and spend its error budget on purpose, and survive more traffic than you can handle: why latency explodes near 100% busy, how retries multiply load, and how timeouts, load shedding and circuit breakers keep the requests you accept fast.*

All capacities, service times, timeouts, traffic figures and alert thresholds are **indicative** toy constants (stated in Tab 2), chosen so the arithmetic is easy to check by hand. The latency curve `L = S ÷ (1 − ρ)` is the textbook single-queue shape, used here as an indicative model, not a measurement of any real server. It reuses F08's latency, percentiles and decimal units, F03's capacity and utilisation, and F06's thread pools and Little's law.

**Batch scope.** F32 owns (a) **seeing what the system is doing**: the three signals, metrics (numbers over time; how they are stored is F23), structured logs (one line per event carrying a request id) and traces (one request's path across services as timed spans, so you see the 900 ms is in the payments call); the four golden signals (latency, traffic, errors, saturation); SLI → SLO → error budget with toy maths (99.9% over 30 days = 43.2 min; 1,000,000 requests → 1,000 may fail); alerting on user-visible symptoms and budget burn rate instead of every CPU spike (alert fatigue). (b) **What overload does and how to survive it**: utilisation near 100% makes the queue and latency explode (`L = S ÷ (1 − ρ)`, first introduced here; F08 card 2 and F03 card 1 pointed forward to it); retry storms (each layer making 3 attempts, 3 layers → up to 27×); timeouts and a deadline passed down the call chain; load shedding (reject excess early with a fast 503 so accepted requests stay fast; goodput vs throughput); the circuit breaker (closed → open after N failures → half-open probe) at intuition level; backpressure named; graceful degradation (turn off recommendations, keep registration). It does **not** re-teach metric storage, cardinality or rollups (F23), percentiles or the latency ladder (F08), load balancers or horizontal scaling (F03), thread pools or Little's law (F06: referenced), backoff and jitter (F15, F25: referenced), the virtual waiting room (F19: referenced), or rate-limit algorithms, API gateways and `429` handling (F33: "per-client limits are F33; shedding here protects the server itself"). Mastery depth (M23): adaptive concurrency limits (Little's-law-based AIMD / gradient), CoDel and adaptive LIFO, criticality-aware shedding, multi-window burn-rate alerts, tail-based trace sampling, metastable failures and bulkheads are named at most.

### Terms used (wrap the first use in `<Term>`; all 10 are in the glossary)

Structured log · Trace · Golden signals · SLI · SLO · Error budget · Retry storm · Deadline · Load shedding · Circuit breaker

"Observability", "metric" (F23's sense), "span", "request id" / "trace id", "sampling", "dashboard", "burn rate", "alert fatigue", "page" / "ticket", "utilisation" (F03's Term, reused), "saturation", "queue", "timeout", "goodput", "wasted work", "fast 503", "`Retry-After`", "retry budget", "backpressure", "graceful degradation", "fallback", "half-open" and "feature flag" are explained inline in plain words, not wrapped in `<Term>`, to keep distinct Terms at 10. "Percentile", "p50 / p99", "tail latency", "QPS" and "fan-out" (F08), "capacity", "utilisation", "health check" and "load balancer" (F03), "thread pool", "connection pool", "Little's law" and "idempotent" (F06), "exponential backoff" (F15), "jitter" (F25), "idempotency key" and "virtual waiting room" (F19), "counter", "histogram", "label" and "cardinality" (F23) are earlier chapters' terms and are used unwrapped with a pointer. Two word clashes are called out: (a) F14's Term **Log** is a broker's numbered message list; a **structured log** here is an app writing one JSON line per event, and card 1 says so. (b) F25 uses "deadline" inline for a *job* that is useless after a time; this chapter's **Deadline** is the same idea for a *request* and its downstream calls, and card 6 says so.

### Toy setup (used across Learn and Play)

**CampusReg**, the campus course-registration API (F03's 09:00 rush), runs `POST /register` on one app server.

| Thing | Value (indicative) |
|---|---|
| Server capacity C | **100** requests/s |
| Work per request when nothing waits (S) | **20 ms** |
| Typical latency at utilisation ρ | `L = S ÷ (1 − ρ)`: 80% busy → 20 ÷ 0.2 = **100 ms** |
| Client timeout | **1 s** |
| Downstream call | `payments` (lab fees), usually **120 ms** |
| SLO | **99.9%** of registration requests succeed within the 1 s timeout, over **30 days** |
| Monthly volume (Learn examples) | **1,000,000** requests → **1,000** may fail |

---

## Tab 1: Learn

### Before You Start

1. From F03: a server has a capacity in requests per second, utilisation = load ÷ capacity, and you plan to stay at or below 80% busy, with a spare.
2. From F08: p99 is the value only the slowest 1% of requests exceed, and latency is how long one request takes from start to finish.
3. From F06 and F23: requests in flight = rate × time held (Little's law), and a metric is a number per time series, sampled every few seconds and queried as a rate.

### Everyday Analogy

At a theme park, the sign at the ride says "45 min wait from here" (a metric), the staff radio log says what happened when (logs), and you could follow one family's day from gate to ride to café (a trace). When the queue is so long that newcomers would wait 3 hours, staff close the line and tell them now, "come back later", instead of letting everyone wait and leave angry; people who leave and immediately rejoin only make it longer. If the ride keeps breaking, staff stop sending people to it for 10 minutes, then test it with one empty car before reopening. The analogy breaks down on speed: a park line changes over an hour, a server's queue can go from fine to hopeless in a few seconds.

### Why This Exists

**Problem.** At 09:00 registration opens and 120 requests/s hit a server that finishes 100/s. Nobody can see why things are slow, the queue grows every second, every request waits past its timeout, clients retry and make it worse, and the server ends up working flat out on answers nobody is waiting for.

**Fix.** Measure what users feel (latency, errors) and promise a number, an SLO, so you know when to act. Follow slow requests with traces. Give every call a timeout and a deadline, retry at one layer only, reject excess work early with a fast 503 so the work you accept stays fast, stop calling a broken dependency for a while, and switch off nice-to-have features.

**When not to use it.** A class project with 5 users needs a log file and an uptime check, not SLOs, tracing and breakers.

*(≈ 140 words.)*

### Follow One Request (StepTrace)

Toy setup: 09:00:00, **120** requests arrive this second; the server admits at most **80** per second (80% of its 100/s) and rejects the rest with a fast 503.

| # | label | detail |
|---|---|---|
| 1 | Front door | Maya's `POST /register` gets request id `req-7f3` and a **1,000 ms** deadline. She is the **61st** request this second, under the 80 limit, so she is admitted. Request 81 gets a `503` in about **1 ms**. |
| 2 | Wait, then work | The server is 80% busy, so a request typically takes 20 ÷ (1 − 0.8) = **100 ms**: about 80 ms waiting in line, 20 ms of work. **900 ms** of her deadline are left. |
| 3 | Call payments | Registration calls `payments` with timeout min(300 ms, 900 ms left) = **300 ms**. The circuit breaker is closed (0 recent failures); payments answers in **120 ms**. |
| 4 | Reply and record | `200 OK` at **220 ms**. One log line `{"req":"req-7f3","route":"/register","status":200,"ms":220}`, one trace with 3 spans (front door 220 ms, registration 100 ms, payments 120 ms), and the request counter and latency histogram tick by 1 (F23). |
| 5 | Count against the SLO | This second: **80** good, **40** fast 503s = 40 bad. The month allows 1,000,000 × 0.1% = **1,000** bad, so this one second spent **4%** of it; 25 seconds like it spend it all. |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **Metrics, logs and traces**
   - *definition:* Metrics (F23) are numbers over time: "requests/s", "p99 latency". A <Term def="One line per event (usually JSON) with named fields such as time, request id, route, status and duration, so you can search and filter it; not F14's broker log.">structured log</Term> is one line per event with named fields, always including the request id (not F14's broker log). A <Term def="The record of one request's path through every service it touched, as timed pieces called spans that share one trace id, so you can see where the time went.">trace</Term> is one request's path across services: timed pieces called spans, linked by a trace id that every call passes on in a header.
   - *example:* The p99 metric for `/register` jumps from **180 ms** to **1,000 ms** (*something* is slow). Searching logs for `status=500` finds `req-9a1` (*which* requests). Its trace: front door 10 ms → auth 20 ms → seats database 40 ms → **payments 900 ms** → reply 30 ms = **1,000 ms**, so the time is in payments.
   - *gotcha:* Tracing every request is expensive, so most systems keep a sample: keep 1% and 10,000 requests leave **100** traces, and the one slow request you care about is probably not among them. Keep every error and every slow trace on top of the sample. A service that forgets to pass the trace id on breaks the trace in two.

2. **The four golden signals**
   - *definition:* For each service, put four things on its dashboard, the <Term def="Latency, traffic, errors and saturation: the four numbers to watch for every service, because together they show how users are served and how close it is to full.">golden signals</Term>: latency (p50 and p99, F08), traffic (requests/s), errors (share that failed) and saturation (how full the busiest resource is: CPU, threads, connections, queue).
   - *example:* `/register` over the last 100 s: latency p50 **60 ms**, p99 **180 ms**; traffic **80** requests/s (8,000 requests); errors **4** of 8,000 = **0.05%**; saturation **80%** busy, **3** requests waiting.
   - *gotcha:* Saturation means the *fullest* resource, not CPU. CPU can sit at 30% while all 20 database connections are in use and every new request waits for one (F06). Count fast 503s and timeouts as errors too, or shedding makes your error graph look healthy.

3. **SLI → SLO → error budget**
   - *definition:* An <Term def="Service level indicator: a measured share of good events, such as successful registration requests answered within 1 s ÷ all registration requests, measured where users meet the system.">SLI</Term> is a measured share of good events: good requests ÷ all requests, counted where users meet the system (the load balancer, F03). An <Term def="Service level objective: the target for an SLI over a window, such as 99.9% of requests good over 30 days; deliberately below 100%.">SLO</Term> is the target: 99.9% good over 30 days. The <Term def="The failures an SLO allows over its window, such as 0.1% of 1,000,000 requests = 1,000 bad requests, or 43.2 minutes of full outage in 30 days; spend it on deploys and experiments, and slow down when it runs out.">error budget</Term> is the rest: what you're allowed to fail.
   - *example:* 30 days = 30 × 24 × 60 = **43,200 min**; × 0.1% = **43.2 min** of full outage. By requests: 1,000,000 × 0.1% = **1,000** may fail. A bad deploy that fails **600** requests spends **60%** of the month's budget; one more like it and the budget is gone, so the team pauses risky launches and fixes reliability.
   - *gotcha:* 100% is the wrong target: it leaves no room for any deploy, and users' own Wi-Fi fails more often than that. Each extra nine is 10× stricter: 99.99% allows **4.3 min** a month, less than one rollback. And the SLI must count what users see: a fast 503 is a failure even though the server "chose" it.

4. **Alert on symptoms and burn rate**
   - *definition:* Page a person only when users are hurt, measured by how fast the budget is burning. Burn rate = error share ÷ allowed share: at 1× the budget lasts exactly 30 days, at 15× it is gone in 30 ÷ 15 = 2 days. Alerts on causes (CPU, one server down) belong on dashboards; paging on them causes alert fatigue, where people learn to ignore pages.
   - *example:* SLO 99.9% (allowed 0.1%). Errors at **0.5%** → 5× → budget gone in **6 days**: open a ticket. Errors at **2%** → 20× → gone in **36 h**: page now. CPU at **95%** for 2 minutes with errors at **0.02%** (0.2×): no alert. Toy rule used in Play: **page above 15×, ticket above 1×**.
   - *gotcha:* At 03:00 with 2 requests/s, 1 failure in a minute is **0.83%** (8.3×) and means nothing: also require a minimum count (say at least 50 bad requests). And 40 CPU pages a week that need no action train people to mute the one that matters.

5. **Why latency explodes near 100% busy**
   - *definition:* Requests arrive unevenly, so even below capacity some wait behind others. A simple, widely used curve (indicative) for the typical time in the system is `L = S ÷ (1 − ρ)`, where S is the work time and ρ the utilisation (F03): the wait part, `S × ρ ÷ (1 − ρ)`, blows up as ρ nears 1. At ρ ≥ 1, more arrives than leaves and the queue grows forever.
   - *example:* S = 20 ms: 50% busy → **40 ms**; 80% → **100 ms**; 90% → **200 ms**; 95% → **400 ms**; 99% → **2,000 ms**. Going from 80% to 90% doubles the time. At **120** arriving vs **100** finishing per second, the line grows by **20**/s; after 60 s, **1,200** wait and a newcomer waits 1,200 ÷ 100 = **12 s**, past any timeout.
   - *gotcha:* At that point the server still finishes 100/s (throughput) but every answer arrives after its caller gave up: goodput, answers delivered in time to be used, is **0**. This is why F03 plans for ≤ 80% busy. Servers with many workers have a sharper, later knee, but the cliff is the same.

6. **Timeouts, deadlines and retry storms**
   - *definition:* Every call needs a timeout, or one stuck dependency holds a thread forever (F06). Better, give the whole request a <Term def="The time by which a request's answer is useless (say 1,000 ms after it arrived); each service passes the time left to the calls it makes and skips work once it has run out; F25 used the same idea for jobs.">deadline</Term> at the front door and pass the time left down every call (F25 gave jobs the same idea). Retrying at every layer causes a <Term def="Failures triggering retries at several layers at once, multiplying load on a struggling service (3 attempts at each of 3 layers = up to 27 calls per user action), which makes it fail more.">retry storm</Term>: the attempts multiply.
   - *example:* Deadline 1,000 ms: front door uses 10 ms and passes **990**; registration waits and works 100 ms and gives payments min(300, 890) = **300 ms**. A request that waited **1,200 ms** in a queue has −200 ms left, so the server skips it instead of doing work nobody will read. Storm: app → gateway → registration → database, each making 3 attempts: 3 × 3 × 3 = **27** database calls per click; 100 clicks/s become **2,700**/s against a database that does 300/s.
   - *gotcha:* Retry at one layer only (usually the client), with F15's backoff and F25's jitter, only for idempotent requests (F06, with F19's idempotency key), and cap retries at about 10% of traffic (a retry budget). A timeout longer than the caller's own is pointless: the caller has already left.

7. **Load shedding and backpressure**
   - *definition:* <Term def="Rejecting excess requests at the front door with a fast error (a 503 in about 1 ms) once the server is near capacity, so the requests it accepts stay fast; it protects the server itself, unlike per-client rate limits (F33).">Load shedding</Term> rejects excess work early, before doing any of it, with a fast `503` and a `Retry-After` hint, so the requests you accept stay fast. Backpressure is the same idea between parts of a system: a full stage tells the one before it to slow down instead of buffering forever.
   - *example:* 120 requests/s, capacity 100. No shedding: the queue grows, every request times out, goodput **0**/s. Shed above 80/s: 80 admitted at **100 ms**, 40 get a 503 in 1 ms: goodput **80**/s and 40 users told "try again" at once. At 200 requests/s goodput is still **80**/s.
   - *gotcha:* Shedding is not rate limiting: per-client limits and `429`s are F33; shedding protects the server from *total* load, whoever sends it. A queue is fine for short bursts, but one that drains slower than the client timeout only adds waiting. F19's waiting room is shedding made polite: excess users wait in order instead of retrying.

8. **Circuit breakers and graceful degradation**
   - *definition:* A <Term def="A switch around calls to a dependency: closed (calls go through) until N failures in a row, then open (fail instantly with a fallback) for a while, then half-open (let one probe call through; success closes it, failure opens it again).">circuit breaker</Term> wraps calls to a dependency: closed (calls go through) until N failures, then open (fail instantly with a fallback) for a while, then half-open: one probe call; success closes it, failure opens it again. Graceful degradation means switching off nice-to-have features (with a feature flag) so the core keeps working.
   - *example:* `payments` dies for 2 minutes; registration calls it **50** times/s with a 2 s timeout. No breaker: 50 × 2 s = **100** threads stuck waiting (Little's law, F06), the whole pool, and **6,000** calls hit a dead service. Breaker (open after 5 failures, 30 s open): 5 slow failures, then instant "lab fee pending" replies; probes at about 30, 60, 90 and 120 s: about **9** calls reach payments in 2 minutes.
   - *gotcha:* A breaker counts failures, so a dependency that is slow but never fails won't trip it until a timeout turns slowness into failures: set the timeout first. Decide the fallback in advance: hide "students also took" recommendations and cached seat counts, but keep add/drop course and login.

### Common Beginner Myths

- **Myth: "Retries make the system more reliable."** Only when failures are rare and there is spare capacity: at 90% busy, a client retry turns 0.67% failed into almost none. When failures come from overload, every retry is more load: in Play's *Retry storm at 90%* preset, 3 layers × 3 attempts with a 0.5 s timeout turn 90 requests/s into **2,430**/s and nothing succeeds.
- **Myth: "Never reject a request: a big enough queue absorbs the spike."** At 120 arriving and 100 finishing per second the queue grows by 20 every second; within a minute the wait is 12 s and everyone times out, so goodput is **0**. Shedding the 40 extra keeps **80**/s answered in 100 ms.
- **Myth: "More alerts mean fewer missed problems."** 40 CPU pages a week that need no action teach people to mute pages, so the one real outage is missed. Page on user-visible errors burning the budget fast; put causes on dashboards.
- **Myth: "Aim for 100% availability."** 100% leaves no budget for any deploy or experiment, and users' phones and Wi-Fi fail more often than that anyway. 99.9% gives you **43.2 min** a month to spend on purpose.

---

## Tab 2: Play

### Concept: "The 09:00 rush"

You set how much traffic hits the registration server (as a share of its capacity), how clients retry, how long they wait before giving up, and whether the server sheds load above 80% busy. The sandbox shows the load the server really sees once retries are counted, how busy it is, how long a request typically takes, how many answers arrive in time (goodput), what share of users fail, and how fast that burns the month's error budget.

The sandbox (plain divs + SVG) shows:
- **Flow strip:** `Users {B}/s` → a `retries ×{amp}` loop arrow (`rose` when `amp ≥ 2`) → **Front door** (with shedding on: a gate `admit ≤ 80/s` and a `rose` side arrow `{shed}/s → 503 in ~1 ms`) → **Queue** (a bar whose length grows with L; `rose` and labelled `growing every second (saturated)` when saturated) → **Server** (busy bar 0–100%, dashed line at 80%) → two outputs: `emerald` `{good}/s answered in time`, `rose` `{wasted}/s finished after the caller left`.
- **Latency curve:** a small SVG chart of `L = 20 ÷ (1 − ρ)` for ρ from 0 to 99% (y clamped at 5,000 ms), with a `sky` dot at the current ρ, a dashed line at the timeout, and labels at 80% (100 ms) and 90% (200 ms). When saturated the dot sits at the right edge, labelled `>5 s (saturated)`.
- **Budget bar:** 30 days drawn as a bar, filled to show when the budget runs out at this burn rate (`gone in {exhaust}`), or `lasts the month` in `emerald`.
- **Metrics row** (6, below) and **Events** (one line per notable thing, saying what happened and why).

One idea: **near 100% busy the queue makes every request slow, retries pile more load on exactly then, and turning extra requests away early keeps the ones you accept fast.**

### Fixed workload (stated in the sandbox description; all indicative)

- One server, capacity **C = 100** requests/s; a request needs **S = 20 ms** of work when nothing waits.
- Users send **B** requests/s (the load slider × 100). The model is a steady state: the numbers you would see after a minute at this load.
- **Latency:** typical time in the system at utilisation ρ < 1 is `L = S ÷ (1 − ρ)`; times are spread out like an exponential with that average, so the share slower than the timeout T is `e^(−T ÷ L)`. At ρ ≥ 1 the queue grows every second, so after a short while every request waits longer than any timeout.
- **Timeouts:** a request not answered within T has failed; its client has left, but the server still finishes it (wasted work).
- **Retries:** a failed attempt (timed out or shed) is retried until the layer's attempts run out; with 3 layers, each layer retries a failed call to the layer below. Attempts fail independently with the same probability f. Retries happen instantly (backoff is F15's; it delays retries but doesn't remove them).
- **Shedding:** when on, the front door admits at most **80** requests/s (80% busy) and answers the rest with a 503 in about 1 ms, using no server capacity. Shed attempts count as failures and are retried like timeouts.
- **SLI:** a user request is good if one of its attempts is answered within the timeout; retried attempts don't count twice. SLO **99.9%**, so the allowed failure share is **0.1%**. "Budget gone in" assumes this traffic for the whole 30 days (43,200 min).

### Controls (4, each in `ControlField`)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Incoming load (B) | Slider | 50 to 200% of capacity, step 5 | 80% | Users' requests per second as a share of the 100/s the server can finish. |
| Retries | Segmented | `None` / `Client: 3 attempts` / `3 layers × 3 attempts` | `None` | How many times a failed request is tried again, and by how many layers. |
| Client timeout (T) | Segmented | `0.5 s` / `1 s` / `2 s` (stored as 500 / 1,000 / 2,000 ms) | `1 s` | How long a caller waits before giving up (and retrying, if it retries). |
| Load shedding | Toggle | on / off | off | Reject requests above 80/s at the front door with a fast 503. |

`ControlField.value` shows `{B}% = {B}/s`, the retry option, `{T}` and `on · admit ≤ 80/s` / `off`.

### Model (pure `simulate()`, no randomness)

Constants (all **indicative**):

```
C          = 100        // requests/s the server can finish
S          = 20         // ms of work per request when nothing waits
SHED_CAP   = 80         // requests/s admitted when shedding is on (80% busy)
ALLOWED    = 0.001      // SLO 99.9% → 0.1% may fail
MONTH_MIN  = 43200      // 30 days in minutes
LAT_MAX_MS = 5000       // above this, show the saturation label
PAGE_BURN  = 15         // page a person above 15× (budget gone in < 2 days)
T_OPTIONS  = [500, 1000, 2000]
RETRIES    = { none: (A 1, K 1), client: (A 3, K 1), layers: (A 3, K 3) }   // A attempts per layer, K layers
```

Derived inputs:

```
B    = clamp(round(load / 5) × 5, 50, 200)       // requests/s, since C = 100
A, K = RETRIES[retries] ?? RETRIES.none
N    = A^K                                       // most attempts per user request: 1, 3 or 27
T    = T_OPTIONS includes t ? t : 1000           // ms
shed = !!shedding
```

**1. Helper functions**

```
late(a)  = a ≥ C ? 1 : exp(−T × (1 − a / C) / S)     // share of admitted attempts slower than T at a/s
                                                       // = e^(−T / L) with L = S / (1 − a/C)
amp(f)   = Π over k = 0 … K−1 of  g(f^(A^k)),  g(q) = 1 + q + … + q^(A−1)
         // expected attempts per user request when each attempt fails with probability f
         // none: 1 · client: 1 + f + f² · layers: (1 + f + f²)(1 + f³ + f⁶)(1 + f⁹ + f¹⁸)
         // at f = 1: 1, 3, 27
```

**2. Which regime** (exactly one applies)

```
if !shed and B ≥ C:                     → SATURATED
else if shed and B > SHED_CAP:          → SHED
else:                                   // retries feed back into load: repeat until it settles
  x = B
  repeat up to 1,000 times:
    next = B × amp(late(x))
    if !shed and next ≥ C:              → SATURATED, stop
    if  shed and next > SHED_CAP:       → SHED, stop
    if |next − x| < 1e-9:  x = next; stop
    x = next
  → QUEUE (with x)
```

The loop only adds load (more load → more late → more retries), so `x` rises and settles or crosses the limit; on every allowed input it finishes within **30** passes (checked by enumerating all 31 × 3 × 3 × 2 = 558 inputs).

**3. Outputs per regime**

```
QUEUE (x < C, and x ≤ SHED_CAP if shed):
  offered = x;  admitted = x;  rho = x / C;  L = S / (1 − rho)
  f = late(x);  good = x × (1 − f);  wasted = x × f;  shedRate = 0;  finished = x

SATURATED:
  offered = B × N              // every attempt fails, so every layer uses all its attempts
  rho = 1;  L = saturated;  good = 0;  finished = C;  wasted = C;  shedRate = 0;  f = 1

SHED (admitted fixed at 80/s; closed form, no loop needed):
  c        = SHED_CAP × (1 − late(SHED_CAP))   // good answers/s from the 80 admitted
  f        = (1 − c / B)^(1 / N)                // per-attempt failure share that makes the books balance
  offered  = c / (1 − f)
  admitted = SHED_CAP;  rho = 0.8;  L = S / 0.2 = 100 ms;  good = c
  shedRate = offered − SHED_CAP;  finished = SHED_CAP;  wasted = SHED_CAP × late(SHED_CAP)
```

The SHED formula comes from one identity that holds in every regime: each user request ends with at most one good answer, so `good = B × (1 − f^N)` and `offered × (1 − f) = good`. With good fixed at `c`, solve for f, then offered.

**4. SLO numbers (all regimes)**

```
amplification = offered / B
userFail      = 1 − good / B                   // share of users' requests that failed
burn          = userFail / ALLOWED             // 1× = exactly on budget
exhaustMin    = burn > 1 ? MONTH_MIN / burn : null      // null → "lasts the month"
alert         = burn > PAGE_BURN ? 'page' : burn > 1 ? 'ticket' : 'none'
```

**Clamps and guards:**
- Inputs are clamped or picked from fixed lists. `B ≥ 50`, so `good / B` and `c / B` are safe; `1 − rho > 0` in QUEUE (x < C) and SHED (0.2); `1 − f > 0` in SHED because `c > 0` makes `1 − c/B < 1`; `exhaustMin` divides only when `burn > 1`. If `1 − c / B ≤ 0` (B at or below c; not reached on any allowed input, but guarded), treat as QUEUE with `x = min(x, SHED_CAP)`.
- `exp()` arguments are between −100 (T 2,000, ρ 0) and 0; `amp ≤ 27`, so `offered ≤ 200 × 27 = 5,400`/s. Largest QUEUE latency on any allowed input is **400 ms** (B 95, no retries); the `>5 s` label is still applied if `L > LAT_MAX_MS` for safety.
- Every displayed number passes `finite()`. **Formats:** rates 1 decimal, `.0` dropped (`260.9`, `80`, `2,430`); amplification 2 decimals, trailing zeros dropped (`2.17×`, `27×`); utilisation 1 decimal, `.0` dropped; latency whole ms with commas; user failures in % with 2 decimals, trailing zeros dropped, and `<0.01%` below 0.01%; burn `<0.01×` below 0.01, 2 decimals below 10 (`6.74×`), else 1 decimal with `.0` dropped (`82.1×`, `1,000×`). **Durations:** under 60 min → round to whole seconds, `{m} min {s} s` (`43 min 12 s`); under 24 h → round to whole minutes, `{h} h {m} min`, dropping ` 0 min` (`2 h 10 min`); otherwise round to whole hours, `{d} d {h} h`, dropping ` 0 h` (`4 d 11 h`).
- **Saturation label:** in SATURATED, utilisation reads `100% · queue growing (saturated)` and latency reads `>5 s (saturated)`. Never `Infinity`, `NaN` or a negative time.

### Metrics row (6)

| Metric | Value | Tone |
|---|---|---|
| Load the server sees | `{offered}/s · {amplification}× your users' {B}/s`; hint "users' requests plus retries: {A} attempt(s) per layer × {K} layer(s), up to {N}×" | ok ≤ 1.1×, warn ≤ 2×, bad above |
| Server busy | QUEUE `{rho}%`; SHED `80% · shedding {shedRate}/s with fast 503s`; SATURATED label | ok ≤ 80%, warn < 100%, bad saturated |
| Typical latency | `{L} ms` or `>5 s (saturated)`; hint "20 ms ÷ (1 − {rho})"; in SHED add "rejected requests get a 503 in ~1 ms" | ok ≤ 100 ms, warn ≤ 500 ms, bad above |
| Goodput | `{good}/s answered in time · {finished}/s finished`; hint "finished minus work for callers who already gave up ({wasted}/s)" | ok when userFail ≤ 0.1%, warn when good > 0, bad when good = 0 |
| Users failed (SLI) | `{userFail}% · SLO allows 0.1%`; hint "1 − goodput ÷ {B}/s; a retried request counts once" | ok ≤ 0.1%, warn ≤ 1.5%, bad above |
| Error budget | `{burn}× burn · gone in {exhaust}` or `{burn}× burn · lasts the month`; hint "page above 15×, ticket above 1×" | ok ≤ 1×, warn ≤ 15× (ticket), bad above (page) |

### Presets (3)

Each sets all four controls.

| Name | Incoming load | Retries | Client timeout | Load shedding |
|---|---|---|---|---|
| Spike, no defences | 120% | Client: 3 attempts | 1 s | off |
| Retry storm at 90% | 90% | 3 layers × 3 attempts | 0.5 s | off |
| Shed at 80% | 120% | Client: 3 attempts | 1 s | on |

**1. Spike, no defences** (B 120, A 3, K 1, T 1,000, off)

| Quantity | Arithmetic | Value |
|---|---|---|
| Regime | !shed and 120 ≥ 100 | SATURATED |
| Load the server sees | 120 × 3 = 360 | **360/s · 3× your users' 120/s** (bad) |
| Server busy | | **100% · queue growing (saturated)** (bad) |
| Typical latency | | **>5 s (saturated)** (bad) |
| Goodput | every answer arrives after its caller left | **0/s answered in time · 100/s finished** (bad) |
| Users failed | 1 − 0 ÷ 120 | **100% · SLO allows 0.1%** (bad) |
| Error budget | 1 ÷ 0.001 = 1,000; 43,200 ÷ 1,000 = 43.2 min = 2,592 s | **1,000× burn · gone in 43 min 12 s** (bad, page) |

**2. Retry storm at 90%** (B 90, A 3, K 3, T 500, off)

| Quantity | Arithmetic | Value |
|---|---|---|
| Pass 1 | late(90) = e^(−500 × 0.1 ÷ 20) = e^(−2.5) = 0.08208; amp = (1 + 0.08208 + 0.00674)(1 + 0.000553 + …)(1 + …) = 1.08943; next = 90 × 1.08943 = **98.05** < 100 | keep going |
| Pass 2 | late(98.05) = e^(−500 × 0.01952 ÷ 20) = e^(−0.488) = 0.6139; amp(0.6139) = 2.5900; next = 90 × 2.5900 = **233.1** ≥ 100 | SATURATED |
| Load the server sees | 90 × 3³ = 90 × 27 | **2,430/s · 27× your users' 90/s** (bad) |
| Server busy | | **100% · queue growing (saturated)** (bad) |
| Typical latency | | **>5 s (saturated)** (bad) |
| Goodput | | **0/s answered in time · 100/s finished** (bad) |
| Users failed | | **100% · SLO allows 0.1%** (bad) |
| Error budget | as preset 1 | **1,000× burn · gone in 43 min 12 s** (bad, page) |

**3. Shed at 80%** (B 120, A 3, K 1, T 1,000, on)

| Quantity | Arithmetic | Value |
|---|---|---|
| Regime | shed and 120 > 80 | SHED |
| Late among admitted | late(80) = e^(−1,000 × 0.2 ÷ 20) = e^(−10) = 0.0000454 | |
| Good answers | c = 80 × (1 − 0.0000454) = 79.9964 | |
| Per-attempt failure | f = (1 − 79.9964 ÷ 120)^(1/3) = 0.333364^(1/3) = 0.69338 | |
| Load the server sees | 79.9964 ÷ (1 − 0.69338) = 260.899; ÷ 120 = 2.1742 | **260.9/s · 2.17× your users' 120/s** (bad) |
| Server busy | shed 260.899 − 80 = 180.899 | **80% · shedding 180.9/s with fast 503s** (ok) |
| Typical latency | 20 ÷ (1 − 0.8) | **100 ms** (ok) |
| Goodput | wasted 80 × 0.0000454 = 0.0036/s | **80/s answered in time · 80/s finished** (warn) |
| Users failed | 1 − 79.9964 ÷ 120 = 0.333364 | **33.34% · SLO allows 0.1%** (bad) |
| Error budget | 0.333364 ÷ 0.001 = 333.36; 43,200 ÷ 333.36 = 129.59 min → 130 min | **333.4× burn · gone in 2 h 10 min** (bad, page) |

Default state (no preset): load 80%, no retries, 1 s, off → QUEUE: **80/s · 1×**, **80%** busy, **100 ms**, goodput 80 × (1 − e^(−10)) = 79.996 → **80/s answered in time · 80/s finished**, users failed e^(−10) = 0.0045% → **<0.01%**, burn 0.0454 → **0.05× burn · lasts the month** (ok).

### Try This in 60 Seconds (3 missions)

1. From the default (80%, no retries, 1 s), drag Incoming load: **50%** → **40 ms**, <0.01% fail; **80%** → **100 ms**; **90%** → **200 ms**, **0.67%** fail, **6.74×** (a ticket: budget gone in **4 d 11 h**); **95%** → **400 ms**, **8.21%**, **82.1×** (page: **8 h 46 min**); **100%** → **saturated**, **1,000×**. The last 20% of capacity costs far more than the first 80%.
2. Load **Retry storm at 90%**: **2,430/s**, nothing succeeds. Set Retries to `None`: **90/s**, **200 ms**, **8.21%** fail (the 0.5 s timeout is too tight). Set timeout to `1 s`: **0.67%**. Now set Retries back to `3 layers × 3 attempts`: **91/s (1.01×)**, **223 ms**, **<0.01%** fail. Set timeout to `0.5 s` again: **2,430/s**, saturated. With headroom, retries hide rare failures; near capacity with a tight timeout they multiply load 27×.
3. Load **Spike, no defences**: goodput **0/s**. Turn Load shedding on: **80/s** answered in **100 ms**, **33.34%** of users told "try again" (**333.4×**, budget gone in **2 h 10 min**). Set Retries to `None`: load drops from **260.9/s** to **120/s**, shedding from **180.9/s** to **40/s**, goodput still **80/s**. Drag load to **200%**: goodput still **80/s**, **60%** fail, budget gone in **1 h 12 min**. Shedding can't create capacity, but it keeps what you have useful.

Arithmetic for the missions: (1) B 50: L = 20 ÷ 0.5 = 40; late = e^(−1,000 × 0.5 ÷ 20) = e^(−25) ≈ 1.4 × 10⁻¹¹. B 90: e^(−5) = 0.006738 → 0.67%; burn 6.738; 43,200 ÷ 6.738 = 6,411 min = 106.9 h → 107 h = 4 d 11 h. B 95: L = 20 ÷ 0.05 = 400; e^(−2.5) = 0.082085 → 8.21%; burn 82.08; 43,200 ÷ 82.08 = 526.3 min → 526 min = 8 h 46 min. B 100: B ≥ C → saturated. (2) None, T 500, B 90: e^(−2.5) = 8.21%. T 1,000: e^(−5) = 0.67%. Layers, T 1,000: the loop settles at x = 91.0227 after 30 passes (late = 0.011236, amp = 1.01136); L = 20 ÷ (1 − 0.910227) = 222.8 → 223 ms; good = 91.0227 × (1 − 0.011236) = 90.000, so users failed = 1 − 90.000 ÷ 90 ≈ 0 → <0.01% (the identity gives f^27 ≈ 10⁻⁵³; floating point shows about 10⁻¹²). (3) Shed, none, B 120: f = 1 − 79.9964 ÷ 120 = 0.33336, offered = 79.9964 ÷ 0.66664 = 120, shed 40; users failed 33.34% as preset 3. B 200: users failed 1 − 79.9964 ÷ 200 = 0.60002 → 60%; burn 600.02; 43,200 ÷ 600.02 = 72.0 min → 1 h 12 min; shed 120/s.

### Explain why (events, one line each)

- Always (curve): "The server is {rho}% busy: a request typically takes 20 ms ÷ (1 − {rho}) = {L} ms, of which {L − 20} ms is waiting in line." (SATURATED: "{offered}/s arrive and only 100/s can be finished: the line grows by {offered − 100} every second, so soon every request waits longer than the {T} timeout.")
- QUEUE, `rho > 0.8`: "Above 80% busy the wait grows fast: 80% → 100 ms, 90% → 200 ms, 95% → 400 ms. A small spike from here costs a lot."
- QUEUE, `f > 0.001`: "{f}% of requests take longer than the {T} timeout because of the queue; their callers give up, but the server still finishes them: {wasted}/s of wasted work."
- SATURATED: "The server still finishes 100 requests a second, but every answer arrives after its caller gave up: throughput 100/s, goodput 0/s."
- SATURATED, `N > 1`: "Every attempt times out, so every layer uses all its attempts: {B}/s from users become {B} × {N} = {offered}/s. The retries are what keep it down even if users stop clicking."
- SATURATED, `N > 1`, `B < C`: "Your users alone ({B}/s) fit under 100/s, but the first timeouts triggered retries, the retries pushed the server past 100%, and then everything timed out: a retry storm."
- QUEUE, `N > 1`, `amplification > 1.001`: "Retries add {offered − B}/s ({amplification}×). With spare capacity they turn {f}% failed attempts into {userFail}% failed users: worth it here."
- SHED: "The front door admits 80/s and answers the other {shedRate}/s with a 503 in about 1 ms, using no server time: the 80 admitted stay at 100 ms, so {good}/s are answered in time instead of 0."
- SHED, `N > 1`: "Clients retry the 503s immediately: {shedRate}/s of rejections are mostly retries. Honouring `Retry-After` with backoff (F15) would cut that load without changing goodput."
- SHED: "Shedding protects the server from total load; it can't serve more than 80/s. To fail fewer than {userFail}% of users, add capacity (F03) or switch off nice-to-have work."
- `T = 500` and `f > 0.01`: "A 0.5 s timeout counts requests that would have finished in 0.6 s as failures, and each one is retried: a timeout too tight for the queue makes its own load."
- `alert = page`: "Burn rate {burn}×: at this rate the month's error budget is gone in {exhaust}. Page a person now."
- `alert = ticket`: "Burn rate {burn}×: the budget would run out in {exhaust}, before the month ends. Open a ticket; nobody needs to wake up."
- `alert = none`: "Burn rate {burn}×: under budget. A CPU or queue spike here goes on the dashboard, not the pager."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. Measure what users feel (latency, errors at the front door) against an SLO, and page only when the error budget is burning fast; keep CPU and queue graphs on dashboards.
2. Give every request a deadline and every call a timeout shorter than its caller's, and retry at one layer only, with backoff and a cap.
3. Plan for ≤ 80% busy, and when traffic still exceeds capacity, shed the excess early with fast 503s, break circuits to dead dependencies and switch off nice-to-have features.

### Mainstream tools (indicative; from memory, not verified against sources)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| OpenTelemetry (oss) | A vendor-neutral standard and SDKs for producing traces, metrics and logs, plus a Collector that receives and forwards them | Instrument once, send to any backend; passes trace ids between services automatically for common frameworks | It produces and ships data but stores nothing; sampling and Collector setup decide what you keep and what it costs |
| Jaeger / Grafana Tempo (oss) | Trace storage and viewers: search a trace id and see its spans as a timeline | Finding which call made a slow request slow; Tempo stores traces cheaply in object storage (F20) | Only as good as the sampling: a rare slow request may never have been kept; searching by anything other than trace id is limited (indicative) |
| Prometheus + Alertmanager, with Grafana (oss) | Metrics store and alert rules (F23), Alertmanager for grouping and routing pages, Grafana for dashboards | Golden-signal dashboards and burn-rate alert rules as PromQL queries; silencing and grouping to fight alert fatigue | Alert rules are easy to write and easy to over-write; the alerting path must not depend on the system it watches |
| Grafana Loki / ELK (Elasticsearch, Logstash, Kibana) (oss) | Log stores: Loki indexes only labels and scans the text; Elasticsearch indexes every field | Searching structured logs by request id, route or status | Elasticsearch costs RAM and disk for its full index; Loki is cheap to store but slow for wide text searches (indicative); log volume grows with traffic |
| Envoy / Resilience4j (oss) | A proxy (Envoy) and a Java library (Resilience4j) that add timeouts, retries, circuit breaking and concurrency limits around calls | Retry budgets and per-call timeouts in config (Envoy); breakers, bulkheads and fallbacks in code (Resilience4j) | Default retries in proxies and in app code can stack into a retry storm; Envoy's "circuit breaking" is mostly connection and request limits, not the closed/open/half-open breaker (indicative) |
| Datadog / Honeycomb (managed) | Hosted observability: metrics, logs, traces (Datadog) and high-cardinality event queries (Honeycomb) | Nothing to run; SLO and burn-rate alert features built in; Honeycomb slices by any field, such as one user id | Priced by hosts, events or data ingested: costs grow with traffic and with every field you add (indicative) |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-23-overload-control`

| Plain-English intuition | Mastery term |
|---|---|
| "The ride sign, the radio log and one family's day" | RED / USE dashboards, structured logs and distributed tracing with tail-based sampling (keep every slow and failed trace) |
| "We may break down 43 minutes a month" | SLI = good ÷ valid at the load balancer, SLO, error budget, multi-window multi-burn-rate alerts (e.g. 14.4× over 1 h and 5 min) |
| "People who leave the queue and rejoin at once" | Retry amplification, retry budgets, metastable failure (the trigger ends but retries keep the system down) |
| "Close the line and say 'come back later' now" | Load shedding by criticality, goodput vs throughput, CoDel and adaptive LIFO queues |
| "Don't let the line be longer than people will wait" | Deadline propagation, bounded queues, adaptive concurrency limits from Little's law (AIMD / gradient) |
| "Stop sending people to the broken ride, test it with one car" | Circuit breaker (closed / open / half-open), bulkheads per dependency, fallbacks |

What changes at massive scale (`changes`, exactly 3):

1. A fixed "admit 80/s" limit goes stale whenever latency changes, so admission becomes an adaptive concurrency limit computed from observed latency (Little's law), and shedding drops by criticality: prefetch and analytics first, checkout last.
2. Overload can outlive its trigger: retries, stale queued work and cold caches keep load above capacity after the spike ends (a metastable failure), so recovery means cutting load deliberately, with retry budgets in every client and deadlines dropping work whose caller has gone.
3. Thousands of services make single-threshold alerts useless, so paging uses multi-window burn-rate rules per SLO, with low-traffic guards, and traces are kept by tail-based sampling so the slow 1% is always there to explain an incident.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f32-observability-overload-101-`)

**`f32-observability-overload-101-q1` (scenario).** CampusReg's SLO is 99.9% of requests successful over 30 days. This month it will serve about **2,000,000** requests. On Tuesday a bad deploy made **1,500** requests fail before it was rolled back. How much error budget is left for the rest of the month?
- A. About 1,998,500 requests.
- B. About 500 failed requests (25% of the budget). **(correct)**
- C. None: any failure breaks a 99.9% SLO.
- D. 43.2 minutes, because the budget is always 43.2 minutes.
- *Hint:* Budget = requests × (1 − SLO). Then subtract what Tuesday spent.
- *Explanation:* 2,000,000 × 0.1% = 2,000 failures allowed; 2,000 − 1,500 = 500 left, 25% (B). The team should slow down risky launches until the window rolls on. A subtracts from the total request count, not the allowed failures. C confuses 99.9% with 100%: 0.1% may fail by design. D is the budget in time *only* for a full outage at steady traffic; Tuesday's partial failures are counted in requests.

**`f32-observability-overload-101-q2` (scenario).** The team pages on "CPU above 80% for 1 minute". They got **40** pages last week, almost all at night and needing no action. Last month a slow database made **2%** of registrations fail for 6 hours while CPU sat at 30%, and no page fired. What is the best change?
- A. Lower the CPU threshold to 60% so problems are caught earlier.
- B. Add memory and disk alerts next to the CPU one.
- C. Page on the error budget burning fast (for example, failed requests above 1.5% of traffic over 5 minutes, at least 50 of them); keep CPU on the dashboard. **(correct)**
- D. Stop paging at night and check the dashboard each morning.
- *Hint:* Which alert would have fired during the database incident, and which would have stayed quiet on the 40 nights?
- *Explanation:* 2% failures against a 0.1% allowance is a 20× burn: the budget gone in 1.5 days, which a burn-rate rule pages on, while busy-but-healthy CPU never does (C). A pages even more often and still misses the 30%-CPU incident. B adds more cause-based noise; the database incident showed no resource alarm at all. D would have left 6 hours of 2% failures until morning.

**`f32-observability-overload-101-q3` (scenario).** The mobile app, the API gateway and the registration service each retry a failed call up to **3** attempts. The seats database slows down and every call to it times out. Roughly how many database calls does one student's tap now cause, and what is the best fix?
- A. 3; retries are harmless because each layer only retries its own call.
- B. 9; remove the app's retries.
- C. 27; retry at one layer only (the app), with backoff, jitter and a cap on retries, and give the request a deadline that the lower layers respect. **(correct)**
- D. 27; raise every timeout to 30 s so fewer calls time out.
- *Hint:* Each gateway attempt causes a full set of registration attempts, and each of those a full set of database calls.
- *Explanation:* 3 × 3 × 3 = 27 database calls per tap when everything fails, exactly when the database can least take it (C). One retrying layer caps it at 3, backoff and jitter spread them (F15, F25), a retry cap stops the rest, and a deadline stops lower layers working on requests the user has abandoned. A counts one layer. B gets 9 by removing one layer but keeps two stacked retry layers. D keeps 27 attempts and also holds every thread up to 30 s each (F06), so the servers above run out of threads too.

**`f32-observability-overload-101-q4` (scenario).** At 09:00, **150** requests/s hit a registration server that finishes **100**/s. Requests wait in an unbounded queue; clients time out after **2 s**. After a minute, almost no student gets a reply in time. What is the best fix for the next opening?
- A. Make the queue bigger so no request is turned away.
- B. Admit about 80–90 requests/s and answer the rest at once with a 503 and `Retry-After`, switch off nice-to-have features such as recommendations, and add capacity or a waiting room (F19) for the rest. **(correct)**
- C. Raise the client timeout to 30 s so requests have time to finish.
- D. Have clients retry 3 times so each student gets more chances.
- *Hint:* At 150 in and 100 out, how fast does the queue grow, and how long until every request waits past 2 s?
- *Explanation:* The queue grows by 50 every second; after 4 s, 200 wait and a newcomer waits 2 s, so soon goodput is 0 even though the server is 100% busy. Shedding keeps the admitted requests at ~100–200 ms and goodput near capacity, degradation stretches capacity, and more servers or a waiting room handle the excess honestly (B). A only makes waits longer: the queue already never drains. C just has students stare longer at a spinner while the queue keeps growing, then they still fail. D triples the load to 450/s at the worst moment, a retry storm.

### Mini-design prompt (`defend`-style, id `f32-observability-overload-101-design`)

**Prompt.** "CampusReg" handles course registration for **10,000** students today and plans for **1,000,000** (many campuses). When registration opens at 09:00 traffic jumps **20×** for 10 minutes. Choose SLIs and an SLO, a dashboard and exactly two alerts, how you trace and log, timeouts and the retry policy, how you shed or queue excess load, and what you degrade. Compute utilisation, typical latency and error-budget burn at peak with and without shedding. Show the arithmetic.

**Numbers (indicative; Play's model).** Normal daytime **40** requests/s; peak 20 × 40 = **800** requests/s for **10 min** (600 s → **480,000** requests). Each app server finishes **100** requests/s with **20 ms** of work, latency `L = S ÷ (1 − ρ)`, share slower than the timeout `e^(−T ÷ L)`. The budget allows **8** servers (800/s). About **30,000,000** requests a month. 5% of registrations call `payments` (p99 **200 ms**). Recommendations and live seat counts are **25%** of the work per request.

**Walkthrough answer.**
1. **SLI and SLO.** SLI = registration requests answered `2xx` within **1 s** ÷ all registration requests, measured at the load balancer, with 503s and timeouts counted as bad. SLO **99.9%** over 30 days → budget 30,000,000 × 0.1% = **30,000** failed requests (or 43.2 min of full outage at average traffic).
2. **Dashboard.** Golden signals per route: p50 / p99 latency (F08), requests/s, error share, saturation (server busy %, queue length, database connections in use, F06), plus the same four for `payments`, and the budget remaining this month.
3. **Two alerts.** Page: failed share above **1.5%** (15× burn, budget gone in 2 days) over 5 minutes, and at least 50 failures. Ticket: failed share above **0.1%** (1×) over 6 hours. CPU, one server down and queue length are dashboard-only.
4. **Tracing and logs.** OpenTelemetry at the load balancer creates the trace id; every service passes it on and logs one JSON line per request (`req`, route, status, ms, user id). Keep 10% of traces plus every error and every request over 1 s. Logs: 30,000,000 × 500 B = **15 GB** a month.
5. **Without shedding, 8 servers at peak.** ρ = 800 ÷ 800 = **100%**: the queue grows every second, every request misses 1 s, goodput **0**, and with 3 client attempts the servers see 800 × 3 = **2,400**/s. Burn **1,000×**; in 10 minutes **480,000** requests fail = **16×** the whole month's budget.
6. **Shed at 80% busy.** Admit 8 × 80 = **640**/s at 20 ÷ 0.2 = **100 ms**; late among them e^(−1,000 ÷ 100) = e^(−10) = 0.0045%. Good **639.97**/s; failed 160.03/s = **20.0%**, burn **200×**; in 10 minutes **96,017** fail = **3.2×** the month's budget. Far better than 480,000, but still over.
7. **Degrade first.** At 08:59 a feature flag turns off recommendations and live seat counts: work per request 20 → **15 ms**, so each server finishes 2,000 ÷ 15 = **133.3**/s and 8 servers **1,066.7**/s. ρ = 800 ÷ 1,066.7 = **75%**, L = 15 ÷ 0.25 = **60 ms**, late e^(−1,000 ÷ 60) = e^(−16.7) ≈ 6 × 10⁻⁸: about **0** failures in 10 minutes, burn ≈ **0×**. Shed above 90% busy (8 × 120 = 960/s) as a safety net; losing one server leaves 7 × 133.3 = 933.3/s, ρ = **85.7%**, L = **105 ms**, late e^(−9.5) = 0.007%, still within the SLO with nothing shed. (Without degrading, F03's sizing needs ⌈800 ÷ 80⌉ + 1 = **11** servers: ρ = 72.7%, L = **73.3 ms**.)
8. **Timeouts and retries.** Deadline 1 s set at the load balancer and passed down. Registration → `payments` timeout **300 ms** (above its 200 ms p99, below the time left). Only the mobile app retries: at most 1 retry, after backoff with jitter (F15, F25), honouring `Retry-After`, with an idempotency key on every registration (F19); servers and gateway never retry. Worst case 2× instead of 3 × 3 × 3 = 27×.
9. **Circuit breaker on payments.** Open after 5 failures in a row; stay open 30 s, then one probe. While open, registration completes with "lab fee pending" and a background job (F25) charges it later: the course is still reserved.
10. **At 1,000,000 students (100×).** Peak 80,000 requests/s: at 75% of 133.3/s (100/s per server) that is **800** servers for 10 minutes. Staggered windows by year group (4 slots) cut the peak to 20,000/s → **200** servers, and a waiting room (F19) admits at a fixed rate. Budget: 3,000,000,000 × 0.1% = **3,000,000** failures a month. At this scale adaptive concurrency limits and criticality-based shedding replace the fixed 80/s (M23).

**Self-check rubric.**
- You defined the SLI at the front door with 503s and timeouts counted as bad, and computed the budget (30,000 failures).
- You picked one page alert on fast budget burn (with a minimum count) and one ticket on slow burn, and kept CPU and single-server alerts on the dashboard.
- You computed utilisation and latency at peak and showed the collapse without shedding (100%, 0 goodput, 480,000 failures) vs shedding (640/s at 100 ms, 96,017 failures).
- You degraded nice-to-have features to raise capacity (15 ms → 75%, 60 ms) and kept registration, login and payment working.
- You set a deadline and per-call timeouts, retried at one layer with backoff, jitter and an idempotency key, and put a breaker with a fallback on payments.

### Glossary (10 terms; every `<Term>` used in the chapter appears here)

| Term | Plain-English definition |
|---|---|
| Structured log | One line per event (usually JSON) with named fields such as time, request id, route, status and duration, so you can search and filter it; not F14's broker log. |
| Trace | The record of one request's path through every service it touched, as timed pieces called spans that share one trace id, so you can see where the time went. |
| Golden signals | Latency, traffic, errors and saturation: the four numbers to watch for every service, because together they show how users are served and how close it is to full. |
| SLI | Service level indicator: a measured share of good events, such as successful registration requests answered within 1 s ÷ all registration requests, measured where users meet the system. |
| SLO | Service level objective: the target for an SLI over a window, such as 99.9% of requests good over 30 days; deliberately below 100%. |
| Error budget | The failures an SLO allows over its window, such as 0.1% of 1,000,000 requests = 1,000 bad requests, or 43.2 minutes of full outage in 30 days; spend it on deploys and experiments, and slow down when it runs out. |
| Retry storm | Failures triggering retries at several layers at once, multiplying load on a struggling service (3 attempts at each of 3 layers = up to 27 calls per user action), which makes it fail more. |
| Deadline | The time by which a request's answer is useless (say 1,000 ms after it arrived); each service passes the time left to the calls it makes and skips work once it has run out; F25 used the same idea for jobs. |
| Load shedding | Rejecting excess requests at the front door with a fast error (a 503 in about 1 ms) once the server is near capacity, so the requests it accepts stay fast; it protects the server itself, unlike per-client rate limits (F33). |
| Circuit breaker | A switch around calls to a dependency: closed (calls go through) until N failures in a row, then open (fail instantly with a fallback) for a while, then half-open (let one probe call through; success closes it, failure opens it again). |

---

## Open questions

1. **Indicative latency model.** `L = S ÷ (1 − ρ)` with an exponential spread (`share slower than T = e^(−T ÷ L)`) is the single-queue (M/M/1-style) shape; with C = 100/s and S = 20 ms it is not literally M/M/1 (which would need S = 10 ms). It is used as a stated, indicative curve that makes every number exact; real servers with many workers have a sharper, later knee. The model name is left out of the UI.
2. **Steady state, instant retries.** Retries are immediate and attempts fail independently with one shared probability; backoff delays retries but is not modelled. In QUEUE the retry feedback is solved by a short monotone loop (≤ 30 passes on all 558 inputs, checked); SHED uses an exact closed form from `good = B × (1 − f^N)`. Once saturated the model shows the end state (queue long enough that everything times out), not the seconds it takes to get there; metastable recovery is M23.
3. **SLI counts user requests, not attempts.** A user request fails only if all its attempts fail, so retries can improve the SLI with headroom (mission 2) while multiplying load. Counting attempts at the server would show 69.3% failing in preset 3 instead of 33.3%; the chapter teaches the user-level SLI and mentions the difference in the shed event.
4. **"Budget gone in" assumes constant traffic.** Burn × time equals budget use only at steady traffic; the mini-design counts requests (480,000 vs 30,000) because a 20× peak spends request-based budget 20× faster than average traffic would. Card 3 gives both forms.
5. **Shed cap fixed at 80/s.** Real shedding uses queue time, concurrency or CPU signals; adaptive limits are named in the bridge only (M23). Shed 503s cost zero server capacity in the model (indicative ~1 ms).
6. **No breaker, deadline or degradation control in Play.** They are taught in cards 6 and 8, q3, q4 and the mini-design to stay within 4 controls; deadline-skipping of stale work is not in the sandbox (its effect is subsumed by "saturated → goodput 0").
7. **Tool facts from memory.** OpenTelemetry Collector role, Tempo's object-storage backend, Loki's label-only index, Envoy's retry budgets and its "circuit breaking" being connection/request limits, Resilience4j's breaker and bulkhead modules, Datadog/Honeycomb pricing bases, and the 14.4× burn-rate example (SRE Workbook, via M23) are indicative and were not checked against current docs.
8. **Cross-references and non-overlap.** F03 (capacity, utilisation, 80% rule, N+1 sizing in the mini-design), F06 (threads held by slow calls, Little's law, idempotent), F08 (percentiles, p99 on dashboards; its card 2 pointed here for the latency knee), F15 (exponential backoff), F19 (idempotency key, virtual waiting room), F20 (object storage, Tempo row), F23 (metric storage, alert rules as queries; it said "what to alert on is F32"), F25 (jitter, deadline for jobs, background job for deferred fees) and F33 (rate limits, `429`, API gateways: one line each) are referenced, not re-taught. The analogy (theme-park ride) does not repeat F01–F31 or F33's reception desk; the myths don't repeat F02's idempotent-retry myth, F03's 80%-is-waste myth, F14's queue-speed myth or F19's waiting-room myth.
