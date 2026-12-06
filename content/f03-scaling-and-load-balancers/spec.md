---
slug: f03-scaling-and-load-balancers
id: F03
title: "Scaling 101: Vertical vs. Horizontal, Statelessness & Load Balancers"
phase: 0
bridges_to: mastery-23-overload-control (roadmap says "–"; chosen as the nearest forward link, see Open questions)
---

# F03: Scaling 101

Summary line for the chapter header: *Why one server stops being enough, how a load balancer spreads requests over many, and how to survive losing one.*

All capacities are **toy numbers** (a server handles 100 requests per second unless stated). Anything about real products or real hardware is **indicative**.

Scope guard (batch non-overlap): DNS is F01; sharding data is F10; caching is F12; latency percentiles and queueing math are F08; load shedding, backpressure and retries are F32; read replicas are F09; rate limiting is F07/F33; threads and pools are F06; API styles are F02. This chapter only says *qualitatively* that a server near 100% gets slow, and only *names* the shared session store.

---

## Tab 1: Learn

### Before You Start

1. You know from F01 that a request reaches a program at an IP address and port, and the server sends back an HTTP response.
2. You know a program's variables live in RAM and vanish when the process restarts.
3. You can compute a percentage (80 of 100 = 80%) and round a division up (240 / 100 = 2.4, rounded up = 3).

### Everyday Analogy

A supermarket with one very fast cashier can only scan so quickly; opening more lanes lets more shoppers through at once, and a greeter at the front sends each shopper to the shortest lane. If your loyalty stamps are kept in one cashier's drawer, you must queue at that lane every time, and if that cashier goes home your stamps are gone; a central desk that every till can reach fixes both. The analogy breaks down because a real greeter handles thousands of shoppers a second and cannot see the lanes; it guesses from counters it keeps.

### Why This Exists

**Problem.** One server can finish only so many requests per second. When more arrive, it slows down and then fails some, and if that one server crashes, everyone is offline.

**Fix.** First buy a bigger server (vertical scaling). When that hits a price or size ceiling, run several identical servers (horizontal scaling) behind a load balancer that spreads requests and skips broken servers. Keep user data such as carts out of server memory so any server can answer any request.

**When not to use it.** If one modest server runs below about half its capacity and a few minutes of downtime is acceptable (a class project, an internal tool), one box is simpler. Adding servers also won't fix a slow database: they all wait on the same thing.

*(≈125 words.)*

### Follow One Request (StepTrace)

Toy setup: servers A, B, C behind one load balancer using round robin; server C crashed a minute ago; a student's request is the 7th the balancer has seen (counting from 0). The cart lives in a shared session store.

| # | label | detail |
|---|---|---|
| 1 | Reach the balancer | `POST /cart/add` arrives at the load balancer's one public address. The student never learns there are 3 servers. |
| 2 | Skip the broken one | C failed 3 health checks in a row (one every 5 s), so the pool is just A and B: 2 servers. |
| 3 | Pick a server | Round robin: request number 7, `7 mod 2 = 1`, so the second server in the pool, B, gets it. |
| 4 | Do the work, statelessly | B holds no cart in its own memory. It reads session `s-42` from the shared store (2 books), adds a third, writes it back: 3 books. |
| 5 | Next click, other server | Request 8: `8 mod 2 = 0`, so A answers. A reads `s-42` from the same store and shows 3 books. The cart survived switching servers. |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **Capacity and utilisation**
   - *definition:* Capacity is the most requests per second (rps) a server can finish. Utilisation is how much of it you use: `load ÷ capacity`. Headroom is what's left: `capacity − load`.
   - *example:* Capacity 100 rps, load 80 rps: utilisation 80 / 100 = 80%, headroom 20 rps. At 120 rps: 120%, and 120 − 100 = 20 rps cannot be served.
   - *gotcha:* A server at 95% is not "fine with 5% spare". Near 100% every request waits longer; F08 shows why with numbers.

2. **Vertical scaling (scale up)**
   - *definition:* Replace your server with a bigger one: more CPU cores, more RAM.
   - *example:* Doubling the box (4 → 8 cores) takes you from 100 rps to at most 200 rps. In practice a bit less, say 180, because some work does not split across cores (indicative).
   - *gotcha:* There is a largest box you can buy, the price grows faster than the capacity near the top (indicative), resizing usually needs a restart, and it is still **one** machine: if it dies, you're down.

3. **Horizontal scaling (scale out)**
   - *definition:* Run several identical servers and put a load balancer in front to spread requests over them.
   - *example:* 3 servers × 100 rps = 300 rps of capacity. 240 rps arrives; round robin gives each 240 / 3 = 80 rps, 80% utilisation.
   - *gotcha:* The load balancer is now the single front door, so it must be a redundant pair (one active, one standby that takes over the same address), or you've just moved the single point of failure. Servers must also be interchangeable (see card 5).

4. **Headroom and N+1**
   - *definition:* N+1 means: the number of servers you need for peak (N), plus one spare, so losing any one server still leaves enough. (Not to be confused with the "N+1 query problem" in F04, which is about database queries.)
   - *example:* 240 rps, 100 rps per server, aim for ≤ 80% busy: N = ⌈240 / 80⌉ = 3, so run 4. Healthy: 60 rps each (60%). Lose one: 240 / 3 = 80 each (80%), nothing dropped. With only 3: lose one, 240 / 2 = 120 each, 20 over per server, **40 rps dropped**.
   - *gotcha:* Planned work also spends the spare. If you update servers one at a time during peak and another crashes, 4 servers become 2: 120 rps each again.

5. **Stateless servers and sessions**
   - *definition:* A stateless server keeps nothing about you in its own memory between requests; your session (login, cart) lives in a shared session store that every server can reach, found by a session id in your cookie.
   - *example:* The lost-cart bug. Request 1 goes to A, which puts a book in a cart held in A's RAM. Round robin sends request 2 to B, whose RAM has no cart: the student sees 0 items. With the cart under `s-42` in the shared store, A, B or C all read 1 item.
   - *gotcha:* Sticky sessions (always send a user to the same server) hide the bug instead of fixing it. Users are uneven, so load is too (2:1:1 at 240 rps is 120 / 60 / 60, and the busy one drops 20 rps), and when that server dies its carts die with it.

6. **Round robin and weighted round robin**
   - *definition:* Round robin hands requests to servers in turn: request `k` goes to server `k mod n`. Weighted round robin gives bigger servers proportionally more turns.
   - *example:* 3 servers, requests 0 to 5 go to A, B, C, A, B, C. Weighted: capacities 200 / 100 / 100 with weights 2 : 1 : 1, so A gets 2 of every 4 requests; at 240 rps that is 120 / 60 / 60, every server at 60%.
   - *gotcha:* Round robin counts requests, not work. If one server slows to half speed (50 rps), it still gets 80 of 240 rps: 160% busy while the others sit at 80%.

7. **Least connections**
   - *definition:* Send each new request to the server with the fewest requests in progress: the shortest checkout line.
   - *example:* In progress right now: A 5, B 2, C 3, so the next request goes to B. If A is half speed, its requests finish slower, its line stays longer, and it gets fewer new ones. At 240 rps over capacities 50 / 100 / 100 it settles near 48 / 96 / 96 (in proportion to capacity), all at 96%.
   - *gotcha:* A server that fails instantly (returns an error in 1 ms) always has an empty line, so least connections sends it *more* traffic. Health checks must catch it.

8. **Health checks**
   - *definition:* The load balancer asks every server "are you OK?" every few seconds; after a set number of misses in a row it stops sending it traffic, and after some passes it lets it back in.
   - *example:* Check every 5 s, mark down after 3 misses: up to 5 × 3 = 15 s to notice a crash. At 80 rps to that server, that is 80 × 15 = 1,200 failed requests. Every 2 s × 3 misses: 6 s, 480 requests.
   - *gotcha:* What you check matters. A layer-4 check only opens a TCP connection ("is the port open?") and passes while the app returns `500`s; a layer-7 check sends `GET /health` and expects `200`. Checking too aggressively (every 1 s, 1 miss) throws healthy servers out on a single hiccup.

### Common Beginner Myths

- **Myth: "Just buy a bigger server; that scales forever."** There is a largest box, its price grows faster than its capacity near the top (indicative), and it is still one machine that can fail.
- **Myth: "Twice the servers means twice the capacity, automatically."** Only if servers are stateless and the load balancer spreads evenly. Sticky sessions at 2:1:1 drop 20 of 240 rps while two servers sit at 60%.
- **Myth: "80% busy means 20% of the money is wasted."** That 20% is what absorbs a spike or a lost server. Four servers at 60% is exactly what lets three run at 80% after one dies.
- **Myth: "The load balancer can't go down."** It is software on machines like any other. Run it as a redundant pair, or use a managed one that does that for you.

---

## Tab 2: Play

### Concept

A load balancer box at the top with arrows down to 1 to 6 server bars. Each arrow is labelled with the rps it carries; each bar fills to its utilisation with a dashed line at 100% (bar track = 0 to 200%). Bars are `emerald` at ≤ 80%, `amber` at 80 to 100% ("busy"), `rose` above 100% ("overloaded"); a down server is a grey bar labelled `down` in rose; a slow server is labelled `slow · 50 rps`. One idea: **spread the load so no server goes over its capacity, even after one fails**.

Steady-state model, plain divs and SVG; no animation needed (if arrows animate, respect `prefers-reduced-motion`). The failure always hits **server 1** (leftmost). The sandbox shows the state *after* health checks have removed a down server; the detection window is reported as an event and a metric.

### Controls (4, each in `ControlField`)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Incoming load | Slider | 0 to 600 rps, step 10 | 240 rps | Requests per second arriving at the load balancer. |
| Servers | Slider | 1 to 6, step 1 | 3 | How many identical servers sit behind the balancer, 100 rps each. |
| Algorithm | Segmented | `Round robin` / `Least connections` / `Sticky` | `Round robin` | How the balancer picks a server for each request. |
| Failure | Segmented | `None` / `One down` / `One slow` | `None` | Server 1 crashes, or keeps running at half speed (50 rps). |

(Failure is a 3-option `Segmented` rather than a `Toggle` so "down" and "slow" are mutually exclusive.)

### Model (pure `simulate()`, no randomness)

Constants: `CAP = 100` rps, `SLOW_CAP = 50` rps, `HC_INTERVAL_S = 5`, `HC_MISSES = 3`, `DETECT_S = HC_INTERVAL_S × HC_MISSES = 15`, `BUSY = 0.8`, `UTIL_DISPLAY_MAX = 2.0` (200%). Servers are indexed `i = 1..n`; the failure hits `i = 1`.

```
L = clamp(load, 0, 600)
n = clamp(round(servers), 1, 6)

alive_i = !(failure == 'down' && i == 1)
cap_i   = !alive_i ? 0 : (failure == 'slow' && i == 1 ? SLOW_CAP : CAP)
m       = count of alive servers            // n, or n − 1 when one is down
C       = Σ cap_i over alive servers        // fleet capacity

if m == 0:                                  // only possible when n = 1 and failure = 'down'
  load_i = 0 for all; served = 0; dropped = L
else per algorithm (alive servers only; a down server gets load_i = 0):
  Round robin:        load_i = L / m
  Least connections:  load_i = L × cap_i / C          // idealised: shortest line ⇒ share ∝ capacity
  Sticky:             w_1 = 2, w_i = 1 for i ≥ 2      // server 1 holds twice as many pinned users
                      if failure == 'down':  load_i = L / m
                         // server 1's users are re-pinned evenly; survivors all have weight 1
                      else:                  load_i = L × w_i / (n + 1)   // Σw = 2 + (n − 1) = n + 1

per alive server:
  served_i  = min(load_i, cap_i)
  dropped_i = max(0, load_i − cap_i)
  util_i    = load_i / cap_i                // cap_i ≥ 50 for alive servers

served      = Σ served_i
dropped     = L − served                    // = Σ dropped_i (+ L when m = 0)
droppedPct  = L > 0 ? dropped / L × 100 : 0
busiest     = max util_i over alive servers (0 when m == 0)
fleetUtil   = C > 0 ? L / C : null          // null shows "—"
maxCap      = max cap_i over alive servers (0 when m == 0)
spareIfOneMoreFails = (C − maxCap) − L      // even-spread N+1 check; negative = short

// detection window (only when failure == 'down')
preShare  = Sticky ? 2L / (n + 1) : L / n   // server 1's share before it crashed (RR and LC are equal when all caps are 100)
lostInDetection = preShare × DETECT_S       // requests sent to a dead server before it was removed
```

**Divisions and their guards (finite-values rule):**

| Division | Guard |
|---|---|
| `L / m` | only evaluated when `m ≥ 1`; `m = 0` is the explicit all-down branch |
| `L × cap_i / C` | `C ≥ 50` whenever `m ≥ 1`; not evaluated when `m = 0` |
| `L × w_i / (n + 1)` | `n ≥ 1` so the divisor is ≥ 2 |
| `load_i / cap_i` | only for alive servers, where `cap_i ∈ {50, 100}`; down servers show `down`, not a percentage |
| `dropped / L` | `L > 0`, else 0% |
| `L / C` (fleet utilisation) | `C > 0`, else display `—` |
| `2L / (n + 1)`, `L / n` | `n ≥ 1` after clamping |

Every output passes through `finite(x, 0)`. Utilisation is displayed as a rounded integer percent; above 200% it shows `>200%` and the bar is drawn full (`min(util, 2) / 2` of the track). rps values display rounded to whole numbers (`L / 3` can be fractional, e.g. 250 / 3 = 83.3 shows `83`); all arithmetic uses unrounded values.

**Saturation label:** when `busiest > 1.0` the busiest-server metric reads e.g. `120% (saturated)` in rose; when `m = 0` it reads `all down`.

**Metrics row (6):** Served (rps) · Dropped (rps and %) · Busiest server (utilisation) · Fleet capacity (rps, with fleet utilisation) · Spare if 1 more fails (`+60 rps (N+1 OK)` in emerald, or `short by 40 rps` in amber) · Lost while detecting (requests; only when Failure = `One down`, otherwise `—`).

### Presets (3; each sets all four controls)

| Name | Load | Servers | Algorithm | Failure |
|---|---|---|---|---|
| Calm day | 240 | 3 | Round robin | None |
| One server down | 240 | 3 | Round robin | One down |
| Slow server | 240 | 3 | Round robin | One slow |

**Expected output (pre-computed by hand):**

| Metric | Calm day | One server down | Slow server |
|---|---|---|---|
| Capacities S1 / S2 / S3 | 100 / 100 / 100 | down / 100 / 100 | 50 / 100 / 100 |
| Loads S1 / S2 / S3 | 240 / 3 = 80 / 80 / 80 | 0 / (240 / 2 =) 120 / 120 | 240 / 3 = 80 / 80 / 80 |
| Utilisation S1 / S2 / S3 | 80% / 80% / 80% | down / 120% / 120% | 80 / 50 = 160% / 80% / 80% |
| Served | 80 + 80 + 80 = **240** | 100 + 100 = **200** | 50 + 80 + 80 = **210** |
| Dropped | **0** (0%) | 20 + 20 = **40** (40 / 240 = 16.7%) | 80 − 50 = **30** (30 / 240 = 12.5%) |
| Busiest server | 80% (healthy, at the line) | **120% (saturated)** | **160% (saturated)** |
| Fleet capacity / utilisation | 300 rps / 240 / 300 = 80% | 200 rps / 240 / 200 = 120% | 250 rps / 240 / 250 = 96% |
| Spare if 1 more fails | (300 − 100) − 240 = **short by 40** | (200 − 100) − 240 = **short by 140** | (250 − 100) − 240 = **short by 90** |
| Lost while detecting | — | 240 / 3 = 80 rps × 15 s = **1,200** | — |

### Try This in 60 Seconds (3 missions)

1. Load **One server down**, then raise Servers from 3 to 4: the survivors go from 120 to 240 / 3 = 80 rps each and Dropped falls from 40 to 0 rps; that's N+1.
2. Load **Slow server**, then switch Algorithm to Least connections: loads go from 80 / 80 / 80 to 48 / 96 / 96, Dropped falls from 30 to 0 and the busiest server from 160% to 96%.
3. Load **Calm day**, then switch Algorithm to Sticky: loads go from 80 / 80 / 80 to 120 / 60 / 60 and Dropped rises from 0 to 20 rps, even though total capacity is unchanged.

Arithmetic for the missions: (1) `m = 3`, `C = 300`, spare `(300 − 100) − 240 = −40`, lost while detecting `240 / 4 = 60 × 15 = 900`. (2) `C = 50 + 100 + 100 = 250`; `240 × 50 / 250 = 48`, `240 × 100 / 250 = 96`; 48 / 50 = 96%, 96 / 100 = 96%. (3) `n + 1 = 4`; `240 × 2 / 4 = 120`, `240 × 1 / 4 = 60`; served `100 + 60 + 60 = 220`, dropped 20 (8.3%).

Bonus (not a mission, mention in a footnote): 240 rps, 4 servers, no failure gives 60 each (60%) and `(400 − 100) − 240 = +60 rps (N+1 OK)`.

### Explain why (events, one line each; X/Y filled from the model)

- `m = 0`: "Every server is down: the load balancer has nowhere to send traffic, so all L rps are dropped. One server is one point of failure."
- Failure = down, `m ≥ 1`: "Server 1 failed 3 health checks 5 s apart and was removed: its traffic is now spread over the m survivors (L / m rps each)."
- Failure = down: "Before removal, up to 15 s passed (5 s × 3 misses) and about X requests went to a dead server."
- Any server with `load_i > cap_i`: "Server i gets X rps but can finish only Y: X − Y rps are dropped."
- `L > C` and `m ≥ 1`: "Incoming L rps is more than the fleet's C rps: even a perfect spread drops L − C. Add servers."
- Slow + Round robin: "Round robin gave the slow server the same X rps as the others although it can do only 50: it counts requests, not how busy a server is."
- Slow + Least connections: "Least connections sent the slow server only X rps: its requests finish slower, its line stays longer, so new requests go elsewhere."
- Sticky, failure ≠ down, `n ≥ 2`: "Sticky sessions pinned 2 of every n + 1 users to server 1 (X rps) while others get Y: uneven users make uneven load."
- Sticky + down: "Server 1's pinned users were moved to other servers and lost their in-memory sessions (carts) on the way."
- `0.8 < busiest ≤ 1.0`: "Server i is above 80%: it still serves everything, but a server this busy gets slow and has no room for a spike."
- `spareIfOneMoreFails < 0`, `m ≥ 1`, `L > 0`: "Not N+1: if one more server fails, the remaining C − maxCap rps is X rps short."
- `busiest > 2.0`: "Utilisation above 200% is shown as >200%."
- `L = 0`: "No traffic: nothing to balance."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. Scale up until it hurts (price, size ceiling, or a box you can't afford to lose), then scale out behind a redundant load balancer.
2. Make servers stateless with sessions in a shared store, and size the fleet so it stays ≤ 80% busy with one server gone (N+1).
3. Prefer least connections when servers or requests differ, avoid sticky sessions, and health-check over HTTP every few seconds.

### Mainstream tools (indicative; from memory, not verified against sources)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| AWS Elastic Load Balancing: ALB / NLB (aws) | Managed load balancers: ALB reads HTTP (layer 7), NLB forwards TCP/UDP connections (layer 4) | Redundancy and health checks handled for you; ALB routes by path or host | Default health-check interval and threshold can take tens of seconds to mark a server down; tune them |
| HAProxy (oss) | Fast software load balancer and proxy | Many algorithms (round robin, least connections, weights), detailed per-server stats | You run it yourself, so you must also run the redundant pair (e.g. a floating IP with keepalived) |
| Envoy (oss) | Programmable proxy used as an edge or sidecar load balancer | Load-aware algorithms, active and passive health checks, rich metrics | Large configuration surface; usually driven by a control plane rather than by hand |
| Kubernetes Service (oss) | Built-in way to give a set of pods one stable address | Spreading traffic over pods with zero extra setup; drops pods that fail readiness checks | Spreads *connections*, not requests: long-lived connections (HTTP/2, gRPC) can pin to one pod |
| Google Cloud Load Balancing (gcp) | Managed load balancing, including one global address in front of many regions | Global front door, managed health checks and autoscaled backends | Many separate pieces to configure (forwarding rule, backend service, health check) |
| AWS Auto Scaling groups (aws) | Keeps a fleet at a target size and adds or removes servers by a metric or schedule | Replacing dead servers automatically; scheduled scale-up before a known peak | New servers take minutes to start, so it cannot rescue a one-minute spike; keep N+1 headroom anyway |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-23-overload-control` (see Open questions)

| Plain-English intuition | Mastery term |
|---|---|
| "More requests arrive than the servers can finish" | Offered load vs. capacity; goodput (useful responses) vs. throughput |
| "A server near 100% gets slow" | Saturation; USE method (utilisation, saturation, errors) |
| "Send the shopper to the shortest line" | Load-aware balancing (least connections) and its blind spots |
| "Keep one spare server so a crash doesn't drop requests" | N+1 headroom; capacity planning for a lost zone |
| "The balancer asks each server if it's OK" | Health checks; SLI measured at the load balancer |
| "Requests over capacity are thrown away" | Load shedding by criticality (taught in F32) |

What changes at massive scale (`changes`, exactly 3):

1. Capacity is lost a data-centre zone at a time (a third of your servers at once), so "N+1 servers" becomes "survive losing a whole zone".
2. Servers fail by getting slow rather than dying, so they pass health checks while users time out; you judge health by what users experience at the load balancer.
3. Autoscaling adds servers in minutes but overload builds in seconds, so you need headroom plus a plan to drop low-priority work in between.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f03-scaling-and-load-balancers-`)

**`f03-scaling-and-load-balancers-q1` (scenario).** Your bookshop app moved from 1 server to 3 behind a round-robin load balancer. Now students say their carts randomly empty between clicks. What is the most likely cause?
- A. The load balancer is too slow and drops part of each request.
- B. Each server keeps carts in its own memory, so the next click lands on a server that has never seen the cart. **(correct)**
- C. The database lost data when the new servers were added.
- D. The servers are too small; bigger servers would fix it.
- *Hint:* Round robin sends consecutive clicks to different servers. Where does the cart live?
- *Explanation:* B: with in-memory sessions, a cart exists only on the server that created it, and round robin sends the next request elsewhere. A is wrong: a load balancer forwards whole requests; it doesn't drop pieces. C is wrong: nothing points at the database, and the symptom tracks which server answers. D is wrong: bigger servers still each keep their own memory; the fix is a shared session store, not size.

**`f03-scaling-and-load-balancers-q2` (scenario).** You run 4 servers, each able to finish 100 rps, behind round robin. Peak traffic is 330 rps. One server crashes and health checks remove it. At peak, how much traffic is dropped?
- A. None: 4 × 100 = 400 rps of capacity covers 330.
- B. 30 rps. **(correct)**
- C. 110 rps.
- D. All 330 rps: an overloaded fleet serves nothing.
- *Hint:* Divide 330 rps over the servers that are left, then compare with 100.
- *Explanation:* B: 330 / 3 = 110 rps each, 10 over capacity on each of 3 servers = 30 rps dropped. A uses the capacity before the crash (now 300, not 400). C confuses one server's load (110) with what is dropped. D is wrong because overload here is partial: each server still finishes 100 rps, 300 in total.

**`f03-scaling-and-load-balancers-q3` (scenario).** The load balancer health-checks every 10 s and marks a server down after 3 misses in a row. A server crashes right after passing a check. About how long does the balancer keep sending it traffic?
- A. About 3 s.
- B. About 10 s.
- C. About 30 s. **(correct)**
- D. None: the balancer notices the crash instantly.
- *Hint:* Count how many checks must fail and how far apart they are.
- *Explanation:* C: misses at 10 s, 20 s and 30 s, so 10 × 3 = 30 s; at 90 rps to that server that is 90 × 30 = 2,700 failed requests. A confuses the miss count with seconds. B counts only one miss. D is wrong: the balancer only learns about a crash from failed checks (or failed requests), which take time.

**`f03-scaling-and-load-balancers-q4` (scenario).** Three servers sit behind a load balancer. One has a failing disk and now finishes only 50 rps; the others finish 100. 240 rps arrive. Which algorithm keeps every server under 100%?
- A. Round robin.
- B. Sticky sessions with users spread 1 : 1 : 1.
- C. Weighted round robin with weights 1 : 1 : 1.
- D. Least connections. **(correct)**
- *Hint:* Which algorithm notices that one server's line is growing?
- *Explanation:* D: the slow server's requests take longer, so its in-progress count stays high and it gets fewer new ones; it settles near 240 × 50 / 250 = 48 rps (96%) while the others take 96 rps (96%). A gives everyone 80 rps, so the slow one is at 160%. B pins a third of the users, 80 rps, to the slow server: also 160%. C with equal weights is just round robin.

### Mini-design prompt (`defend`-style, id `f03-scaling-and-load-balancers-design`)

**Prompt.** Your university's course-registration site opens at 09:00 for 10,000 students. In the first minute 60% of them are active, and each makes about 10 requests that minute (log in, search, add, confirm). Load tests show one app server finishes **125 rps** (given; indicative for this app). Size the fleet, pick a load-balancing algorithm, decide where sessions live, and set health checks.

**Requirements.** No dropped requests even if one server dies at 09:00; servers ≤ 80% busy after that loss; a student's half-built schedule must never vanish.

**Walkthrough answer.**
1. Peak load: 10,000 × 60% = 6,000 active students; 6,000 × 10 = 60,000 requests in the minute; 60,000 / 60 = **1,000 rps**.
2. Per-server budget at 80%: 125 × 0.8 = 100 rps. Servers needed: ⌈1,000 / 100⌉ = 10. N+1: run **11**.
3. Check: healthy, 1,000 / 11 = 90.9 rps each (90.9 / 125 = 73%). One lost: 1,000 / 10 = 100 each = 80%. Nothing dropped. Without the spare, 10 servers lose one: 1,000 / 9 = 111 each = 89%, uncomfortably close to the edge.
4. Why not one big box: it would need 1,000 / 0.8 = 1,250 rps of capacity, and its crash at 09:00 would take the whole registration down.
5. Sessions: stateless servers; the session (login and the half-built schedule) lives in a shared session store under the session id in the cookie. No sticky sessions: they skew load and lose schedules when a server dies.
6. Algorithm: least connections, because "search" is much heavier than "add", and a server that slows down then gets fewer requests. Round robin would keep feeding it its equal share.
7. Health checks: layer-7 `GET /health` every 2 s, down after 3 misses: 2 × 3 = 6 s to detect. Lost during detection ≈ 90.9 × 6 ≈ 545 requests, versus 90.9 × 30 ≈ 2,727 with a 10 s × 3 setting.
8. Front door: a managed load balancer (or a self-run pair) so the balancer isn't the single point of failure. Start all 11 servers before 09:00 on a schedule; autoscaling takes minutes and the spike is over in one.

**Self-check rubric.**
- You turned "10,000 students" into rps with arithmetic someone can re-check.
- You sized for peak with a utilisation target **and** one spare, and checked the after-loss number.
- You moved sessions out of server memory and said why sticky sessions are not the fix.
- You chose an algorithm for a reason tied to uneven requests or uneven servers.
- You gave health-check numbers and the detection time they imply, and made the load balancer itself redundant.

### Glossary (10 terms; these are the only `<Term>`s used in the chapter)

| Term | Plain-English definition |
|---|---|
| Load balancer | The front door that receives every request and forwards each one to one of several servers. |
| Capacity | The most requests per second (rps) a server can finish (100 rps in our toy setup). |
| Utilisation | How much of its capacity a server is using: load ÷ capacity (80 of 100 rps = 80%). |
| Vertical scaling | Handling more load by replacing a server with a bigger one. |
| Horizontal scaling | Handling more load by adding more servers behind a load balancer. |
| Single point of failure | One part whose failure takes the whole system down (one server, or one load balancer). |
| N+1 (spare server) | Running one more server than peak needs, so losing any one still leaves enough capacity. Unrelated to F04's "N+1 query problem". |
| Stateless server | A server that keeps no user data in its own memory between requests, so any server can answer any request. |
| Sticky session | A load-balancer setting that always sends the same user to the same server. |
| Health check | A regular "are you OK?" request from the load balancer; enough misses in a row and the server gets no traffic. |

Round robin, weighted round robin, least connections, session store, headroom and layer 4 / layer 7 are explained inline in the cards (card titles and plain words), not wrapped in `<Term>`, to keep distinct Terms at 10.

---

## Open questions

1. **Mastery bridge target.** `ROADMAP.md` lists F03 as bridging to "–", but every chapter must end with a `BridgeCard`. This spec uses `mastery-23-overload-control` (capacity, saturation, health checks, SLI at the load balancer, lost-zone headroom). Confirm, or change the roadmap row.
2. **Overlap with F32.** F32 also bridges to `mastery-23-overload-control`. The bridge row "Requests over capacity are thrown away → load shedding" only points forward to F32; nothing about shedding is taught here.
3. **Least-connections model is idealised.** The sandbox uses the steady state "share ∝ capacity" as a deterministic stand-in for least connections. Real least connections only approximates this and depends on request duration; the card says "settles near".
4. **Sticky skew is invented.** The 2 : 1 : … : 1 user split (server 1 holds twice the pinned users) is an illustrative choice, not a measured distribution. When server 1 is down, its users are re-pinned evenly (so sticky equals round robin among survivors).
5. **No queueing.** Load over capacity is counted as dropped immediately; real servers first slow down, then time out. That behaviour belongs to F08 (latency) and F32 (overload).
6. **Health checks fixed.** Detection is fixed at 5 s × 3 misses = 15 s (worst case) and only reported; making interval and misses controls would exceed 4 controls. The sandbox shows the post-detection steady state.
7. **Source verification.** No external source was fetched. Vertical-scaling efficiency, the ALB default health-check timing, Kubernetes connection-level spreading, and autoscaling start-up times are from memory and marked indicative.
