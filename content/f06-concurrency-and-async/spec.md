---
slug: f06-concurrency-and-async
id: F06
title: "Threads, Connection Pools, Async I/O & Background Workers"
phase: 0
bridges_to: mastery-05-logs-and-queues (roadmap says "–"; chosen as the nearest forward link, see Open questions)
---

# F06: Threads, Connection Pools, Async I/O & Background Workers

Summary line for the chapter header: *Why a server spends most of its time waiting, how threads, an event loop and connection pools let many requests wait at once, and why slow jobs belong in the background.*

All timings are **toy constants** chosen so the arithmetic is easy to check by hand: one request = **5 ms of CPU work + 95 ms waiting on the database = 100 ms**. Anything about real products, memory per thread or connection costs is **indicative**.

**Batch scope.** F06 works **inside one server**. It owns process vs. thread, thread-per-request, blocking vs. non-blocking I/O, the event loop, the "in flight = rate × time held" sizing arithmetic, thread pools and their memory, database connection pools and pool exhaustion, background workers for slow jobs, retries needing idempotent jobs (linking back to F02), and the race-condition intuition (lost update) with its fix named. It does **not** teach load balancers or fleet capacity (F03), message queues, Kafka, delivery guarantees or consumer groups (F14: a "job queue" is only named), latency percentiles or latency tables (F08: at most "the slow tail"), load shedding, backpressure or retry storms (F32), transactions, locks inside the database or isolation levels (F18), or SQL indexes (F04).

### Terms used (wrap the first use in `<Term>`; all 10 are in the glossary)

Process · Thread · Blocking I/O · Thread pool · Little's law · Event loop · Connection pool · Background worker · Idempotent · Race condition

---

## Tab 1: Learn

### Before You Start

1. From F03: one server has a capacity in requests per second (rps). This chapter opens that one server up and asks *what inside it* sets the capacity.
2. From F04: your app sends a SQL query to the database and gets the answer back some milliseconds later. Here a query takes 95 ms.
3. You can turn milliseconds into seconds (95 ms = 0.095 s) and divide by them (5 ÷ 0.095 = 52.63…).

### Everyday Analogy

In an old-style restaurant each waiter stays with one table until its food comes out, so 10 waiters serve only 10 tables at once, mostly by standing at the kitchen pass; a smarter waiter takes many tables' orders and never stands waiting, because the kitchen rings a bell when a dish is ready. Either way the kitchen has only 4 burners the cooks must share, and dishes are washed later in the back so diners aren't kept waiting. The analogy breaks down on cost: a waiting waiter costs wages, a waiting thread costs only memory (about 1 MB, indicative).

### Why This Exists

**Problem.** A request spends most of its life waiting: 5 ms of real work, then 95 ms for the database. A server that handled one request at a time would sit idle 95% of the time and manage only 10 rps. Slow jobs, like building a 3-second PDF, make users stare at a spinner.

**Fix.** Let many requests wait at the same time: a pool of reused threads, or one event-loop thread that never waits. Lend database connections from a pool instead of opening one per request. Hand slow jobs to background workers and reply right away.

**When not to use it.** A script or tool used by one person at a time needs none of this. And concurrency never makes a slow database faster: if the database is the limit, more threads only add memory and longer lines.

*(≈130 words.)*

### Follow One Request (StepTrace)

Toy setup (the sandbox's default): one server with a pool of 10 threads and a pool of 5 database connections. A request arrives at t = 0 ms; 4 threads and 2 connections are already busy.

| # | label | detail |
|---|---|---|
| 1 | Grab a free thread | `GET /grades` arrives at t = 0 ms. 4 of 10 threads are busy, so an idle one picks it up: now 5 of 10 are busy. |
| 2 | Run the code | t = 0 → 5 ms: parse the request and check the login cookie. These 5 ms are the only time this request uses the CPU. |
| 3 | Borrow a connection | t = 5 ms: the thread borrows a connection from the pool (now 3 of 5 in use). It is already open, so there is no ~30 ms connect-and-log-in step (indicative). |
| 4 | Wait for the database | t = 5 → 100 ms: the thread sends `SELECT …` and is **blocked** for 95 ms, doing nothing. The CPU core runs other threads meanwhile. |
| 5 | Reply and give back | t = 100 ms: the response goes out; the connection and the thread go back to their pools. The thread was held 100 ms and the connection 95 ms, so 200 rps would need 200 × 0.1 = 20 threads and 200 × 0.095 = 19 connections. You have 10 and 5. |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **Process vs. thread**
   - *definition:* A <Term def="A running program with its own private memory; one process cannot read another's variables.">process</Term> is a running program with its own memory. A <Term def="One line of execution inside a process; threads in the same process share its memory but each has its own small stack.">thread</Term> is one line of execution inside it: all threads of a process share the same memory (the same objects and variables), and each gets its own small stack for local variables.
   - *example:* Your app server is 1 process with 10 threads. All 10 can read and change the same in-memory `visits` counter. Each thread reserves a stack of about 1 MB (indicative), so 10 threads ≈ 10 MB. Two separate processes would each have their own `visits`.
   - *gotcha:* Shared memory is fast but dangerous: two threads changing the same variable at once can lose an update (card 8). Separate processes can't do that to each other, but they can't share data cheaply either.

2. **Thread per request: a thread mostly waits**
   - *definition:* In the classic design each request gets one thread for its whole life. While the request waits for the database, the network or the disk, its thread waits too.
   - *example:* 5 ms CPU + 95 ms database = 100 ms. The thread computes for 5 / 100 = 5% of that time and waits 95%. One thread can finish 1 / 0.1 = 10 requests per second, although the CPU work alone would allow 1 / 0.005 = 200 per second per core.
   - *gotcha:* That waiting is why you need many threads, not because the CPU is busy. It also means threads don't make anything faster: each request still takes 100 ms, however many threads you have.

3. **Sizing a thread pool: in flight = rate × time held**
   - *definition:* A <Term def="A fixed set of threads created once and reused; a request that finds no free thread waits in line or is turned away.">thread pool</Term> is a fixed set of threads created at startup and reused. How many you need is plain arithmetic, known as <Term def="Things in flight = arrival rate × time each one is held, e.g. 200 rps × 0.1 s = 20 busy threads.">Little's law</Term>: things in flight = arrival rate × time each one is held. Turn it around for the maximum: max rate = pool size ÷ time held.
   - *example:* 200 rps × 0.1 s = 20 threads busy at once. With a pool of 10: max = 10 ÷ 0.1 = 100 rps (check: 100 × 0.1 = 10). The other 100 rps wait for a free thread and time out. 20 threads × 1 MB ≈ 20 MB of stacks (indicative).
   - *gotcha:* Use the time the thread is *held*, waiting included. If the database slows from 95 to 195 ms, each request holds its thread 200 ms and the same 200 rps now needs 200 × 0.2 = 40 threads. And 10,000 slow clients at 1 MB each would need ≈ 10 GB of stacks (indicative), which is why thread-per-request stops at a few thousand threads.

4. **Blocking vs. non-blocking I/O**
   - *definition:* With <Term def="A call that stops the thread until the answer arrives, e.g. a database query that makes the thread wait 95 ms.">blocking I/O</Term> the thread stops until the answer arrives. With non-blocking I/O the thread starts the query, gets on with other work, and is told later when the answer is ready.
   - *example:* Blocking: one thread sends a query and sits for 95 ms, so it handles 10 rps. Non-blocking: the same thread spends 5 ms starting request 1's query, 5 ms starting request 2's, and so on; in 100 ms it fits 100 ÷ 5 = 20 requests' CPU work, so it handles 20 ÷ 0.1 = 200 rps.
   - *gotcha:* Non-blocking makes *waiting* cheap; it does not make the database answer sooner (each request still takes 100 ms). And every step must be non-blocking: one blocking library call in the chain stalls the thread again.

5. **The event loop**
   - *definition:* An <Term def="One thread that repeatedly picks the next ready piece of work (a new request, a database answer), runs it briefly and moves on, never waiting.">event loop</Term> is one thread running a loop: take the next ready event (a new request, a database answer that just arrived), run its short piece of code, go back for the next. It never waits, so one thread juggles many requests that are waiting.
   - *example:* At 180 rps with 100 ms per request, 180 × 0.1 = 18 requests are in flight on 1 thread. CPU: 180 × 5 ms = 900 ms of work per second = 90% of one core. Its ceiling is 1 ÷ 0.005 = 200 rps, set by CPU, not by threads.
   - *gotcha:* Never block it. A 300 ms CPU task in a handler (resizing an image, building a PDF) freezes every other request for 300 ms; at 180 rps, 180 × 0.3 = 54 requests pile up behind it. One loop also uses only one core, so servers usually run one loop per core (indicative).

6. **Database connection pool**
   - *definition:* Opening a database connection is expensive: network handshakes (F01), logging in, and the database setting up memory for you, around 20–50 ms (indicative). A <Term def="A small set of already-open database connections that requests borrow and return instead of opening their own.">connection pool</Term> keeps a few open and lends them out. Size it the same way: connections in use = rps × query time.
   - *example:* 5 connections, each held 95 ms: max = 5 ÷ 0.095 = 52.63…, about **52.6 rps**. 200 rps needs 200 × 0.095 = 19 connections. With only 5, request number 53 each second waits for a connection while *holding its thread*: this is pool exhaustion, and the waiting requests time out.
   - *gotcha:* Bigger is not always better. The database has its own limit (PostgreSQL allows 100 connections by default, indicative), so 10 servers × 20 connections = 200 won't even connect, and a database with 8 cores doesn't run 200 queries faster than 20.

7. **Background workers**
   - *definition:* For slow work the user doesn't need to watch (a PDF, an email), the request just writes a job to a job table or job queue and replies at once. A <Term def="A separate process that picks slow jobs from a job table or queue and runs them after the user has already got a reply.">background worker</Term>, a separate process, picks the job up and runs it later.
   - *example:* Building a PDF inline takes 3 s, so each order holds a web thread 3.1 s and the user waits 3.1 s; at 2 orders/s that is 2 × 3.1 = 6.2 threads stuck. With a worker the order request only inserts a job (100 ms), and the workers carry 2 × 3 = 6 jobs in progress. Same total work, but users get an instant reply and the web threads stay free.
   - *gotcha:* Workers crash, so jobs get retried and may run **twice**. Make every job <Term def="Safe to run twice: running it again leaves the same result as running it once (F02).">idempotent</Term>, like F02's retried `POST`: before emailing, check `emailed_at` and skip if it is set. Delivery guarantees of real queues are F14.

8. **Race condition (lost update)**
   - *definition:* A <Term def="A bug where the result depends on which of two threads gets there first, such as two increments where one is lost.">race condition</Term> is a bug where the result depends on the exact timing of two threads touching the same data. The classic one is the lost update.
   - *example:* `likes` is 41. Thread A reads 41, thread B reads 41, A writes 41 + 1 = 42, B writes 41 + 1 = 42. Two likes, but the count went up by 1. Fixes: a lock (one thread at a time), an atomic increment, or let the database do it in one statement: `UPDATE posts SET likes = likes + 1 WHERE id = 7`.
   - *gotcha:* It passes every test with one user and shows up only under load, when timings overlap. A lock inside one process does not help across 3 servers (F03), so the database statement is usually the right fix; how databases isolate whole transactions is F18.

### Common Beginner Myths

- **Myth: "More threads means more throughput."** Only until the next limit. With a 5-connection pool the server tops out at 52.6 rps whether it has 10 threads or 100; the extra 90 threads just add ≈ 90 MB (indicative) and wait for connections.
- **Myth: "Async (an event loop) makes each request faster."** Each request still takes 100 ms. Async makes *waiting* cheap so one thread can hold many requests, and heavy CPU work actually makes it worse by freezing everyone.
- **Myth: "A bigger connection pool makes the database faster."** The database has a fixed number of cores and a connection limit. 200 rps × 0.095 s = 19 connections is enough; 200 connections only adds queueing inside the database.
- **Myth: "If it worked in testing, there's no race condition."** A single tester never sends two requests at the same instant. Races appear only when real traffic overlaps.

---

## Tab 2: Play

### Concept

**"Where does my server get stuck?"** One server drawn as a box with three resource bars side by side: **Threads**, **DB connections**, **CPU**. Each bar fills to its utilisation (0 to 100%). Above the bars, an arrow shows incoming rps splitting into *served* (sky) and *turned away* (rose). The bar that sets the limit is outlined and labelled `bottleneck`; colors: `emerald` ≤ 80%, `amber` 80 to < 100%, `rose` at 100% when it is saturated. Under the bars a small "limits" table lists each resource's maximum rps with its arithmetic (e.g. `5 ÷ 0.095 = 52.6 rps`).

Steady-state model, plain divs and SVG, no animation, no randomness. One idea: **whichever resource runs out first sets your throughput, and fixing it reveals the next one**.

### Controls (4, each in `ControlField`)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Model | Segmented | `Thread pool` / `Event loop` | `Thread pool` | One blocked thread per request, or one thread that never waits. |
| Incoming load | Slider | 0 to 400 rps, step 10 | 200 rps | Requests per second arriving at this one server. |
| Worker threads | Slider | 0 to 200, step 5 | 10 | Size of the thread pool; each thread reserves about 1 MB (indicative). |
| DB connection pool | Slider | 0 to 40, step 1 | 5 | Open database connections the server can lend out at once. |

In `Event loop` mode the Worker threads control is ignored (the model always uses 1 thread). `Slider` has no `disabled` prop, so the builder renders the `ControlField` with `value="1 (event loop)"` and replaces the slider with a one-line note "The event loop always uses 1 thread"; the stored threads value is kept for switching back.

### Model (pure `simulate()`, no randomness)

Constants (all indicative): `CPU_MS = 5`, `DB_MS = 95`, `REQ_MS = CPU_MS + DB_MS = 100`, `CORES = 4`, `STACK_MB = 1`. In seconds: `CPU_S = 0.005`, `DB_S = 0.095`, `REQ_S = 0.1`. A thread is held for the whole request (`REQ_S`); a connection only during the query (`DB_S`).

```
L    = clamp(load, 0, 400)
T    = clamp(round(threads), 0, 200)
P    = clamp(round(pool), 0, 40)
mode ∈ { 'threadPool', 'eventLoop' }

// 1. Each resource's maximum rps
threadLimit = mode == 'threadPool' ? T / REQ_S : null   // null = no thread limit (event loop never waits)
poolLimit   = P / DB_S
coresUsable = mode == 'threadPool' ? CORES : 1          // one event loop runs on one core
cpuLimit    = coresUsable / CPU_S                       // 800 rps or 200 rps

// 2. The smallest limit wins
maxThroughput = min of the non-null limits
bottleneck    = the resource with that min; ties (|a − b| < 1e-9) resolve in the order threads, DB pool, CPU

// 3. What happens to the load
served         = min(L, maxThroughput)
turnedAway     = L − served                             // waited too long and timed out, or refused
turnedAwayPct  = L > 0 ? turnedAway / L × 100 : 0
overloaded     = L > maxThroughput
inFlight       = served × REQ_S                         // Little's law

// 4. How busy each resource is
threadsInUse = mode == 'threadPool'
                 ? (overloaded ? T : served × REQ_S)    // overloaded: every thread is stuck holding a waiting request
                 : (L > 0 ? 1 : 0)
threadUtil   = mode == 'threadPool'
                 ? (T > 0 ? threadsInUse / T : null)    // null shows "—"
                 : cpuUtil                              // the loop thread is busy exactly as much as its core
waitingThreads = mode == 'threadPool' && overloaded && bottleneck != 'threads'
                 ? T − served × REQ_S : 0               // threads stuck waiting for a connection (or CPU)
connInUse    = served × DB_S
poolUtil     = P > 0 ? connInUse / P : null
cpuUtil      = served × CPU_S / coresUsable

// 5. Memory
threadMemoryMB = mode == 'threadPool' ? T × STACK_MB : 1 × STACK_MB
```

Within these ranges CPU is never the bottleneck in `Thread pool` mode (the pool limit is at most 40 / 0.095 = 421 rps < 800): that is the honest lesson that a waiting-heavy thread server runs out of threads or connections long before CPU. In `Event loop` mode the only limits are the DB pool and the single core (200 rps).

**Divisions and their guards (finite-values rule):**

| Division | Guard |
|---|---|
| `T / REQ_S`, `P / DB_S`, `coresUsable / CPU_S` | divisors are non-zero constants; `T = 0` or `P = 0` give a limit of 0, which is valid |
| `turnedAway / L` | `L > 0`, else 0% |
| `threadsInUse / T` | `T > 0`, else `—` |
| `connInUse / P` | `P > 0`, else `—` |
| `served × CPU_S / coresUsable` | `coresUsable ∈ {1, 4}` |
| `min` of limits | at least two limits are always non-null (pool and CPU), so `maxThroughput` is finite |

Every output passes through `finite(x, 0)`. Utilisations are clamped to `[0, 1]` for drawing (they cannot exceed 1 by construction because `served ≤ maxThroughput`). rps, threads, connections and utilisation percentages display with **one decimal** (5 ÷ 0.095 = 52.631… shows `52.6`; 47.5% shows `47.5%`); whole numbers show without a decimal. All arithmetic uses unrounded values.

**Saturation label:** when `overloaded`, the bottleneck bar's value reads e.g. `100% (saturated)` in rose and the Max throughput metric reads `52.6 rps · DB pool (saturated)`. When not overloaded it reads `200 rps · nearest limit: CPU`.

**Metrics row (6):** Served (rps) · Turned away (rps and %) · Max throughput (rps and limiting resource) · In flight (requests, `= served × 0.1 s`) · Waiting for a connection (threads; `—` unless `waitingThreads > 0`) · Thread memory (MB, indicative).

### Presets (3; each sets all four controls)

| Name | Model | Load | Threads | DB pool |
|---|---|---|---|---|
| Toy server (pool too small) | Thread pool | 200 | 10 | 5 |
| Too few threads | Thread pool | 200 | 10 | 20 |
| One event loop | Event loop | 180 | 10 (ignored) | 20 |

**Expected output (pre-computed by hand):**

| Metric | Toy server | Too few threads | One event loop |
|---|---|---|---|
| Thread limit | 10 / 0.1 = 100 rps | 10 / 0.1 = 100 rps | none (1 thread, never waits) |
| DB pool limit | 5 / 0.095 = **52.6** rps | 20 / 0.095 = 210.5 rps | 20 / 0.095 = 210.5 rps |
| CPU limit | 4 / 0.005 = 800 rps | 800 rps | 1 / 0.005 = **200** rps |
| Max throughput · bottleneck | **52.6 rps · DB pool (saturated)** | **100 rps · threads (saturated)** | **200 rps · nearest limit: CPU** |
| Served | 52.6 | 100 | 180 |
| Turned away | 200 − 52.6 = **147.4** (73.7%) | 200 − 100 = **100** (50%) | **0** (0%) |
| In flight | 52.6 × 0.1 = 5.3 | 100 × 0.1 = 10 | 180 × 0.1 = 18 |
| Threads in use / util | 10 of 10 = 100% (overloaded) | 10 of 10 = **100% (saturated)** | 1 thread, 90% busy |
| Waiting for a connection | 10 − 5.3 = **4.7 threads** | — | — |
| DB connections in use / util | 52.6 × 0.095 = 5 of 5 = **100% (saturated)** | 100 × 0.095 = 9.5 of 20 = 47.5% | 180 × 0.095 = 17.1 of 20 = **85.5%** (amber) |
| CPU util | 52.6 × 0.005 = 0.26 cores / 4 = 6.6% | 100 × 0.005 = 0.5 / 4 = 12.5% | 180 × 0.005 = 0.9 / 1 = **90%** (amber) |
| Thread memory | 10 × 1 = 10 MB | 10 MB | 1 MB |

Precise values for the builder's tests: 5 / 0.095 = 52.6316; 200 − 52.6316 = 147.3684; 147.3684 / 200 = 73.68%; 52.6316 × 0.1 = 5.2632; 10 − 5.2632 = 4.7368; 52.6316 × 0.005 / 4 = 0.06579 = 6.58% (shows `6.6%`); 20 / 0.095 = 210.5263.

### Try This in 60 Seconds (3 missions)

1. Load **Toy server**, then raise DB connection pool from 5 to 10: the bottleneck moves from DB pool to threads, Served rises from 52.6 to 100 rps and Turned away falls from 147.4 to 100 rps. Fixing one limit reveals the next.
2. Load **Too few threads**, then raise Worker threads from 10 to 25: Turned away falls from 100 to 0 rps, exactly 200 × 0.1 = 20 threads are busy (80%), and thread memory grows from 10 to 25 MB.
3. Load **One event loop**, then raise Incoming load from 180 to 250 rps: the single thread's core hits 100% (saturated) at 200 rps and 50 rps (20%) are turned away; that's why CPU-heavy work must never run on an event loop.

Arithmetic for the missions: (1) `poolLimit = 10 / 0.095 = 105.3`, `threadLimit = 100`, so threads win; served 100, turned away 100 (50%); connections 100 × 0.095 = 9.5 of 10 = 95%; waiting for a connection: none (`bottleneck = threads`). (2) `threadLimit = 25 / 0.1 = 250`, `poolLimit = 210.5`, `cpuLimit = 800`, max 210.5 ≥ 200 so not overloaded; threads in use 200 × 0.1 = 20 of 25 = 80%; connections 200 × 0.095 = 19 of 20 = 95% (amber, nearest limit DB pool); CPU 200 × 0.005 / 4 = 25%. (3) `cpuLimit = 1 / 0.005 = 200`, `poolLimit = 210.5`; served 200, turned away 50 (50 / 250 = 20%); connections 200 × 0.095 = 19 of 20 = 95%; memory still 1 MB.

Bonus (footnote, not a mission): from **One event loop**, switch Model to Thread pool. With the preset's 10 threads, served falls from 180 to 10 / 0.1 = 100 rps (80 rps, 44.4%, turned away) and memory rises from 1 to 10 MB: one thread that never waits beat ten that do.

### Explain why (events, one line each; X/Y filled from the model)

- `L = 0`: "No traffic: every thread and connection is idle."
- Thread pool, `T = 0`: "The thread pool has 0 threads: nobody can pick up a request, so all L rps are turned away."
- `P = 0`: "The connection pool is empty: every request needs the database, so nothing can finish and all L rps are turned away."
- Overloaded, bottleneck = threads: "All T threads are busy: each is held 100 ms, so T threads finish at most T ÷ 0.1 = X rps. The other Y rps wait for a thread and time out."
- Overloaded, bottleneck = DB pool: "Pool exhausted: P connections each held 95 ms allow at most P ÷ 0.095 = X rps. The other Y rps wait for a connection and time out."
- Thread pool, `waitingThreads > 0`: "All T threads look busy, but only X are doing work; Y are stuck waiting for a connection. Adding threads won't help; the pool is the limit."
- Event loop, overloaded, bottleneck = CPU: "The event loop's one thread is 100% busy: 5 ms of CPU per request on one core allows at most 1 ÷ 0.005 = 200 rps. Any CPU-heavy handler lowers this further."
- Not overloaded and the bottleneck resource's utilisation > 0.8: "R is above 80% busy: it still keeps up, but a small spike or a slower database will push it over."
- Thread pool, not overloaded, `threadUtil < 0.3` and `T ≥ 50`: "Only X of T threads are in use: the idle ones still reserve about T MB of memory (indicative)."
- Event loop mode (any load > 0): "One thread holds X requests in flight: it starts each query and moves on instead of waiting 95 ms."
- Thread pool, overloaded, CPU util < 20%: "CPU is only X% busy while requests time out: this server is stuck waiting, not computing."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. Size every pool with arithmetic: things in flight = requests per second × seconds each one is held (200 rps × 0.1 s = 20 threads), then add headroom.
2. Use a thread pool for simple code at moderate concurrency and an event loop (or virtual threads) for thousands of mostly-waiting requests; never run heavy CPU work on an event loop.
3. If the user doesn't need the result to see the next page, do it in a background worker, and make every job safe to run twice.

### Mainstream tools (indicative; from memory, not verified against sources)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| Node.js event loop (oss) | JavaScript runtime where your code runs on one event-loop thread with non-blocking I/O | Many thousands of mostly-waiting connections with little memory each | Any CPU-heavy handler (JSON of many MB, image work, crypto) freezes every request; use worker threads or one process per core |
| Apache Tomcat thread pool (oss) | Java web server running thread-per-request from a fixed pool | Simple, step-by-step code that is easy to read and debug | The default pool is 200 threads (indicative); a slow database fills it quickly and everything else queues |
| Java virtual threads (oss, Java 21+) | Very cheap threads managed by the JVM; a blocked one gives up its real thread | Writing plain blocking code while holding thousands of waiting requests | They make *threads* cheap, not connections: you still need a sized database pool, or thousands of threads will swamp it |
| HikariCP (oss) | Popular Java database connection pool | Fast borrowing and returning, timeouts for waiting on a connection, leak detection | Default pool size is 10 (indicative); size it from rps × query time rather than raising it blindly |
| PgBouncer (oss) | Connection pooler that sits in front of PostgreSQL and shares a few real connections among many clients | Letting many app servers share a database that allows only ~100 connections (indicative default) | In its most efficient mode (transaction pooling), features tied to one session (session `SET`, some prepared statements) behave differently |
| Celery (Python, oss) / Sidekiq (Ruby, oss) | Background-job frameworks: the web app enqueues a job, worker processes run it | Retries, scheduling and many workers with little code | Both retry failed jobs automatically (Sidekiq up to 25 times by default, indicative), so jobs **must** be idempotent; they need a broker such as Redis |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-05-logs-and-queues` (see Open questions)

| Plain-English intuition | Mastery term |
|---|---|
| "Write the slow job down and let a worker do it later" | Producer / consumer decoupling through a work queue |
| "Jobs are piling up faster than workers finish them" | Consumer lag (read as the age of the oldest job, not a count) |
| "A crashed worker's job is handed out again" | At-least-once delivery; redelivery after a visibility timeout |
| "Running a job twice must be harmless" | Idempotent consumer with a dedup key |
| "A job that fails every single time" | Poison message, parked in a dead-letter queue |
| "Add workers to go faster, up to a limit" | Consumer-group parallelism, capped by partition count |

What changes at massive scale (`changes`, exactly 3):

1. A job table that every worker polls becomes a dedicated queue or log (SQS, Kafka), because thousands of workers polling one table overload the database.
2. Retries and redeliveries are guaranteed to happen, so duplicates are normal traffic: every consumer is idempotent by design, not by luck.
3. The backlog becomes something you watch and alert on (how old the oldest job is), with a dead-letter queue so one broken job can't block the rest.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f06-concurrency-and-async-`)

**`f06-concurrency-and-async-q1` (scenario).** Your checkout API gets 300 rps at peak. Each request holds its thread for 200 ms: 10 ms of CPU work and 190 ms waiting on the payment service and the database. Before adding headroom, how many threads must be busy at the same time at peak?
- A. 3.
- B. 60. **(correct)**
- C. 300.
- D. 1,500.
- *Hint:* Things in flight = arrival rate × time each one is held. Convert 200 ms to seconds.
- *Explanation:* B: 300 × 0.2 s = 60 threads; with headroom you might run 80 (≈ 80 MB of stacks, indicative). A counts only the 10 ms of CPU (300 × 0.01 = 3), but a blocked thread is held while it waits too. C assumes each request holds a thread for a full second. D divides instead of multiplying (300 ÷ 0.2 = 1,500).

**`f06-concurrency-and-async-q2` (scenario).** On results day your grading portal gets 150 rps. It has 40 threads, each request holds its thread about 120 ms, and a HikariCP pool of 10 connections where each query holds a connection 100 ms. CPU is at 10%, all 40 threads are busy, and many requests time out. What is the best first fix?
- A. Raise the thread pool from 40 to 200.
- B. Grow the connection pool to about 20 (150 × 0.1 = 15 in use, plus headroom), after checking the database's connection limit. **(correct)**
- C. Move to a server with twice the CPU cores.
- D. Skip the pool and open a fresh connection for each request so nobody waits.
- *Hint:* Work out the maximum rps for threads and for connections separately. Which is below 150?
- *Explanation:* B: 10 connections ÷ 0.1 s = 100 rps max, below 150, so the pool is exhausted and requests wait for a connection while holding their threads; that is why all 40 threads look busy. Threads alone allow 40 ÷ 0.12 = 333 rps. A adds 160 threads that only wait for the same 10 connections, plus ≈ 160 MB (indicative). C fixes nothing: CPU is at 10%. D makes every request pay a ~20–50 ms connect (indicative) and opens 150 connections a second against a database that may allow only 100 at once.

**`f06-concurrency-and-async-q3` (scenario).** Your Node.js API serves 400 rps comfortably; each request needs about 1 ms of CPU. You add an endpoint that makes a thumbnail with 250 ms of CPU work inside the request handler. Now every endpoint, even `/health`, stalls in bursts. Why?
- A. Node.js starts one thread per request and ran out of threads.
- B. The thumbnail work blocks the event loop: for 250 ms its one thread can run nothing else, so about 400 × 0.25 = 100 requests pile up each time. **(correct)**
- C. The thumbnails exhausted the database connection pool.
- D. The network card can't carry the image bytes.
- *Hint:* How many threads run your JavaScript, and what can they do while computing a thumbnail?
- *Explanation:* B: all your handlers share one event-loop thread, and CPU work never yields, so every other request waits behind it; move thumbnails to a background worker (or a worker thread). A is wrong: Node doesn't use a thread per request, which is exactly why it handles 400 rps on one thread. C is wrong: making a thumbnail is CPU work, not a database query. D is wrong: the stall hits even `/health`, which sends almost no bytes; the pattern is "everything stops together", the signature of a blocked loop.

**`f06-concurrency-and-async-q4` (scenario).** Two threads handle a "like" on post 7 at the same moment. The code reads the post (`likes = 41`), adds 1 in the app, and writes the result back. After both requests finish, `likes` is 42. What happened, and what is the best fix?
- A. A lost update: both threads read 41 and both wrote 42. Do the increment in the database in one statement: `UPDATE posts SET likes = likes + 1 WHERE id = 7`. **(correct)**
- B. The database dropped one of two writes that arrived in the same millisecond; retry failed writes.
- C. The browser merged the two clicks into one request; disable caching.
- D. The connection pool was too small, so one update never ran; make the pool bigger.
- *Hint:* Write out what each thread read and what each wrote, step by step.
- *Explanation:* A: A reads 41, B reads 41, both write 41 + 1 = 42, so one like vanishes. The single `UPDATE` reads and adds in one step inside the database, so it works even across several servers, where a lock inside one process would not. B is wrong: both writes succeeded; the second simply overwrote the first with the same stale value. C is wrong: the setup says two requests were handled. D is wrong: a short pool makes a request wait or time out, it doesn't silently produce a wrong count.

### Mini-design prompt (`defend`-style, id `f06-concurrency-and-async-design`)

**Prompt.** Your university's 10,000 students order official transcripts online. The evening before an application deadline is the peak: 3,000 students are active, each making about 120 requests in the hour (log in, check status, order). Ordinary requests are the chapter's toy request (5 ms CPU + 95 ms database). About **1 request per second** at peak is "order a transcript", which also builds a PDF (**3 s of CPU**) and emails it (**1 s waiting** on the email provider). The web server has 4 cores. Choose the thread pool size and the DB pool size, decide where PDF and email happen, and say what happens when a job is retried.

**Requirements.** Pages respond in about 100 ms even at peak; nobody stares at a spinner while a PDF is built; no student ever gets two copies of an email or two orders.

**Walkthrough answer.**
1. *Peak load:* 3,000 × 120 = 360,000 requests in the hour; 360,000 ÷ 3,600 s = **100 rps**, of which 1 rps are orders (99 ordinary).
2. *Inline is a trap:* threads in flight = 99 × 0.1 + 1 × (0.1 + 3 + 1) = 9.9 + 4.1 = 14. CPU = 99 × 0.005 + 1 × 3.005 = 0.495 + 3.005 = 3.5 cores of 4 = **87.5%**. Each ordering student waits 4.1 s, and a burst of 2 orders/s (98 + 2) needs 0.49 + 6.01 = 6.5 cores > 4: every page on the site slows down.
3. *Move PDF and email to background workers:* the order request only inserts a row in a `jobs` table (a job queue, named only; F14 covers real queues) and replies "We'll email your transcript in a few minutes". Now every request is the toy request: 100 × 0.1 = **10 threads** in flight, CPU 100 × 0.005 = 0.5 cores = 12.5%.
4. *Thread pool:* 10 in flight; keep it at most half full so a database that slows to ~195 ms (200 ms held, 100 × 0.2 = 20) still fits: **20 threads**, ≈ 20 MB of stacks (indicative).
5. *DB pool:* 100 × 0.095 = 9.5 connections in use; at ≤ 80%, 9.5 ÷ 0.8 = 11.9, so **12 connections** (max 12 ÷ 0.095 = 126.3 rps, 26% above peak). Connections are the scarce shared resource, so they get the tighter target.
6. *Workers:* 1 job/s × 4 s = 4 jobs in progress; CPU 1 × 3 s = 3 cores. Run **6 worker processes** on a separate 4-core machine: slots allow 6 ÷ 4 = 1.5 jobs/s, CPU allows 4 ÷ 3 = 1.33 jobs/s, so capacity is 1.33 jobs/s and the machine is 3 ÷ 4 = 75% busy at peak. A 5-minute burst of 2 orders/s builds a backlog of (2 − 1.33) × 300 = 200 jobs, which drains at 1.33 − 1 = 0.33 jobs/s in 200 ÷ 0.33 = 600 s: emails arrive up to ~10 minutes late, but the website never slows.
7. *Database budget:* workers use 1 connection each (6) + web 12 = 18, well under PostgreSQL's default 100 (indicative).
8. *Claiming jobs without a race:* two workers must not grab the same job. Claim it in one statement: `UPDATE jobs SET status = 'running' WHERE id = 42 AND status = 'pending'`; if 0 rows changed, another worker got it first.
9. *Retries:* a worker emails the transcript, then crashes before marking the job `done`; the job is retried and would send a second email. Make the job idempotent, keyed by the order id: skip building the PDF if `pdf_url` is set, skip emailing if `emailed_at` is set, and pass the order id to the email provider as an idempotency key (if it supports one, indicative) to close the gap between "sent" and "marked". A double-clicked Order button is the F02 case: send a request id and put a unique constraint on `(student_id, request_id)`.

**Self-check rubric.**
- You turned "10,000 students" into rps with arithmetic someone can re-check.
- You sized threads **and** connections from rate × time held, with stated headroom, and showed the resulting maximum rps.
- You showed by numbers (threads, CPU, user wait) why PDF and email don't belong in the request.
- You sized the workers and said what a burst does to the backlog rather than to the website.
- You made jobs idempotent with a concrete key and explained both the crashed-worker retry and the double-click.

### Glossary (10 terms; these are the only `<Term>`s used in the chapter)

| Term | Plain-English definition |
|---|---|
| Process | A running program with its own private memory; one process cannot read another's variables. |
| Thread | One line of execution inside a process; threads in the same process share its memory but each has its own small stack. |
| Blocking I/O | A call that stops the thread until the answer arrives, e.g. a database query that makes the thread wait 95 ms. |
| Thread pool | A fixed set of threads created once and reused; a request that finds no free thread waits in line or is turned away. |
| Little's law | Things in flight = arrival rate × time each one is held, e.g. 200 rps × 0.1 s = 20 busy threads. |
| Event loop | One thread that repeatedly picks the next ready piece of work, runs it briefly and moves on, never waiting. |
| Connection pool | A small set of already-open database connections that requests borrow and return instead of opening their own. |
| Background worker | A separate process that picks slow jobs from a job table or queue and runs them after the user has already got a reply. |
| Idempotent | Safe to run twice: running it again leaves the same result as running it once (F02). |
| Race condition | A bug where the result depends on which of two threads gets there first, such as two increments where one is lost. |

Non-blocking I/O, pool exhaustion, lock, atomic increment, job queue, stack and virtual threads are explained inline in plain words (card text or tools table), not wrapped in `<Term>`, to keep distinct Terms at 10.

---

## Open questions

1. **Mastery bridge target.** `ROADMAP.md` lists F06 as bridging to "–", but every chapter must end with a `BridgeCard`. This spec uses `mastery-05-logs-and-queues` (work queues, redelivery, idempotent consumers, lag, dead-letter queues) as the forward link for background workers. F14 also bridges there; the bridge rows only *name* those terms and nothing about queues is taught here. Confirm, or change the roadmap row.
2. **Waiting threads are modelled crudely.** When overloaded in `Thread pool` mode, all `T` threads count as in use (the excess requests are holding them while they wait). Real servers also have an accept queue and timeouts; the slow tail this creates belongs to F08 and the overload response to F32. Turned-away rps is a steady-state count, not a queue simulation.
3. **CPU never bottlenecks in Thread pool mode** within these ranges (max pool limit 421 rps < 800 rps CPU limit). This is deliberate (the lesson is "threads wait"), but it means the CPU bar is only interesting in `Event loop` mode.
4. **Event loop on one core.** The model gives the event loop exactly one core (200 rps). Real deployments run one loop per core (Node cluster, several processes); card 5's gotcha says so.
5. **Threads slider in Event loop mode.** The `Slider` contract has no `disabled` prop, so the builder swaps it for a one-line note (see Controls). If a `disabled` prop is added to `Slider` later, use it instead.
6. **Background workers are not in the sandbox.** Keeping to 4 controls, background jobs, retries and race conditions are taught in cards, MCQs and the mini-design, not simulated.
7. **Indicative figures, from memory.** ~1 MB per thread stack (often reserved virtual memory rather than used RAM), 20–50 ms to open a database connection, PostgreSQL's default `max_connections = 100`, Tomcat's default 200 threads, HikariCP's default pool of 10, Sidekiq's 25 default retries, and PgBouncer transaction-pooling caveats were not verified against sources.
8. **Overlap with F02.** Idempotency is taught in F02; this chapter reuses the term (re-wrapped in `<Term>` and listed in the glossary) only to say jobs must be safe to run twice.
