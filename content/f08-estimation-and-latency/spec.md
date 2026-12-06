---
slug: f08-estimation-and-latency
id: F08
title: "Latency Numbers, Throughput, Storage Math & p50 vs. p99"
phase: 0
bridges_to: mastery-23-overload-control (roadmap says "–"; chosen as the nearest forward link, see Open questions)
---

# F08: Latency Numbers, Throughput, Storage Math & p50 vs. p99

Summary line for the chapter header: *How long things take inside a computer and across the world, how to turn "10,000 users" into requests per second, gigabytes and megabits, and why p99 matters more than the average when a page waits on many calls.*

The sandbox uses **toy constants** chosen so the arithmetic is easy to check by hand: one backend call takes **10 ms** when it is fast and a fixed **slow** time (100, 500 or 2,000 ms) when it is slow. Every figure about real hardware, networks, products or traffic shapes is **indicative**, the latency ladder above all.

**Batch scope.** F08 owns the latency ladder (stated once, in card 1, and reused), latency vs. throughput, back-of-the-envelope estimation (DAU → requests per day → average QPS → peak QPS), storage per day and per year with copies named only as "× copies", bandwidth = QPS × bytes, powers of ten and rounding, percentiles with an exact nearest-rank definition, why the average lies, and tail amplification under fan-out: `P(at least one slow) = 1 − (1 − s)^N`. It does **not** re-teach counting round trips for DNS, TCP and TLS (F01: referenced as "a round trip"), per-server capacity, utilisation or N+1 (F03: referenced for "how many servers"), Little's law or pool sizing (F06: one reference in card 2), caching (F12), replication itself (F09: only "× copies"), queueing theory, load shedding, retries or hedged requests (F32 / Mastery: hedging is only *named* in the bridge), or how metrics are stored (F23).

### Terms used (wrap the first use in `<Term>`; all 10 are in the glossary)

Latency · Throughput · Back-of-the-envelope estimate · DAU · QPS · Peak factor · Bandwidth · Percentile · Tail latency · Fan-out

---

## Tab 1: Learn

### Before You Start

1. From F01: a round trip is a message going to the other side and the reply coming back. Here you'll see how long one takes inside a building versus across an ocean.
2. From F03: one server can finish a certain number of requests per second, and you add servers (plus a spare) when one isn't enough. This chapter produces the "requests per second" you feed into that.
3. Powers of ten: 10^3 = 1,000, 10^6 = 1,000,000, and multiplying adds the exponents (10^3 × 10^3 = 10^6). Sorting a list of numbers from small to large.

### Everyday Analogy

Your daily commute takes 20 minutes on most days, but about 1 day in 20 something goes wrong and it takes 60. You don't plan an important exam around the "average" 22 minutes; you plan for the bad day. And if your trip needs 5 bus transfers, each late 1 time in 20, you almost always hit at least one late bus: 1 − 0.95^5 = 22.6%, roughly 1 trip in 4.

### Why This Exists

**Problem.** Before you build anything you need rough answers: how many requests per second, how much disk, will pages feel fast? Guess wrong by 10× and you either buy far too many servers or fall over on launch day. And "average 50 ms" can hide users who wait 2 seconds.

**Fix.** Do quick multiplications with powers of ten: users → requests per second → bytes stored → bandwidth. Keep a ladder of latency numbers in your head so you know what's expensive. Describe speed with percentiles (p50, p99), especially when one page waits on many calls.

**When not to use it.** Estimates guide decisions; they don't replace measuring. Once the system runs, load-test it and read real percentiles. And stop estimating once the answer is obvious: if you need 1 server with 100× to spare, three-digit precision changes nothing.

*(≈135 words.)*

### Follow One Request (StepTrace)

Toy setup (the sandbox's default): a feed page calls **5 backend services in parallel** (profile, photos, likes, comments, ads). Each call takes 10 ms when fast, which includes one same-datacenter round trip of about 0.5 ms (indicative); about 1 call in 100 (s = 1%) hits a slow moment and takes 500 ms.

| # | label | detail |
|---|---|---|
| 1 | Send 5 calls | t = 0 ms: the page server sends all 5 calls at the same time. It can't show the page until all 5 have answered. |
| 2 | Four answer fast | t = 10 ms: profile, photos, likes and ads are back (10 ms each). The page is still waiting. |
| 3 | One call is slow | The comments service hits its 1-in-100 slow moment (a pause, a slow disk): its answer takes 500 ms. |
| 4 | Wait for the slowest | t = 500 ms: the page is ready. Page time = the slowest call = max(10, 10, 10, 10, 500) = **500 ms**, not the 108 ms average of the five calls. |
| 5 | Count the odds | All 5 are fast with probability 0.99^5 = 0.951, so **1 − 0.951 = 4.9%** of pages are slow, almost 5× one call's 1%. With 100 calls it's 1 − 0.99^100 = **63.4%**. |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **The latency ladder**
   - *definition:* <Term def="How long one operation takes from start to finish, e.g. 0.5 ms for a round trip inside one datacenter.">Latency</Term> is how long one thing takes, start to finish. Operations differ by factors of thousands, so memorise the ladder by order of magnitude (powers of ten), not exact values.
   - *example:* The ladder (all **indicative**; units: 1 s = 1,000 ms, 1 ms = 1,000 µs, 1 µs = 1,000 ns):

     | Operation | Latency | vs. the row above |
     |---|---|---|
     | Read from RAM | ~100 ns | – |
     | Random read from an SSD | ~100 µs (= 100,000 ns) | 1,000× slower |
     | Round trip inside one datacenter | ~0.5 ms (= 500 µs) | 5× |
     | Disk (spinning) seek | ~10 ms | 20× |
     | Round trip across a continent or ocean | ~150 ms | 15× |

     One cross-continent round trip (150 ms) costs as much time as 150 ms ÷ 100 ns = **1,500,000 RAM reads**.
   - *gotcha:* The exact values change with hardware every few years; the *gaps* don't. Network and disk dominate: a handler doing 1,000 RAM reads (0.1 ms) and one cross-continent call (150 ms) spends 99.9% of its time on the call.

2. **Latency vs. throughput: the highway**
   - *definition:* Latency is how long one trip takes; <Term def="How many operations finish per unit of time, e.g. 80 requests per second.">throughput</Term> is how many finish per second (or per hour). On a highway, latency is your travel time and throughput is cars per hour.
   - *example:* A one-lane road: the trip takes 30 min and a car passes every 3 s, so 3,600 ÷ 3 = 1,200 cars/hour. Build 3 more lanes: 4 × 1,200 = 4,800 cars/hour, and the trip still takes 30 min. A server where each request takes 100 ms and 8 run at once finishes 8 ÷ 0.1 = 80 requests/s (F06's "in flight = rate × time held", turned around).
   - *gotcha:* Improving one doesn't improve the other. Batching (saving up 10 writes to send together) raises throughput but makes each write wait longer. And as traffic nears what the system can handle, latency climbs sharply; why that happens is F32.

3. **Powers of ten and rounding**
   - *definition:* A <Term def="A quick estimate done with round numbers and powers of ten, accurate to within about 2–3×, to decide things like 1 server vs. 100.">back-of-the-envelope estimate</Term> uses round numbers and powers of ten to get within about 2–3× of the truth in a minute. Sizes: 1 KB = 10^3 bytes, 1 MB = 10^6, 1 GB = 10^9, 1 TB = 10^12 (2^10 = 1,024 ≈ 10^3, only 2.4% off).
   - *example:* A day has 24 × 60 × 60 = **86,400 s ≈ 10^5**. So 3 million requests a day ≈ 3 × 10^6 ÷ 10^5 = **30 per second** (exact: 3,000,000 ÷ 86,400 = 34.7). Multiply by adding exponents: 2 × 10^3 × 3 × 10^6 = 6 × 10^9.
   - *gotcha:* The 10^5 shortcut makes every rate about 14% too low (100,000 ÷ 86,400 = 1.157), which is fine for a decision but say so. The big mistakes are units: bits vs. bytes (×8), ms vs. s (×1,000), per day vs. per second. Write the unit at every step.

4. **Users → requests per second → peak**
   - *definition:* Start from <Term def="Daily active users: how many different people use the app on a typical day, e.g. 4,000 of 10,000 students.">DAU</Term>, multiply by requests each makes per day, divide by 86,400 to get the average <Term def="Queries (requests) per second arriving at a system; the same thing as F03's rps.">QPS</Term>, then multiply by a <Term def="How many times busier the busiest moment is than the daily average, e.g. 10× on a campus at 9 pm; an assumption you state.">peak factor</Term> because traffic isn't spread evenly over 24 hours.
   - *example:* 10,000 DAU × 20 requests = 200,000 requests/day. 200,000 ÷ 86,400 = **2.3 QPS** average (shortcut: 200,000 ÷ 10^5 = 2). Everyone is online at 9 pm, so take a peak factor of 10: **23 QPS** at peak. With F03's toy server of 100 rps, that's one server plus a spare.
   - *gotcha:* Size for the peak, never the average. The peak factor is a guess, so write it down where others can challenge it. And split reads from writes: reads often outnumber writes 10 to 100 times (indicative), and they cost different things.

5. **Storage and bandwidth math**
   - *definition:* Storage per day = new items per day × bytes each × copies kept (copies protect against a lost disk; F09 explains them). <Term def="How many bytes per second flow over a link, usually quoted in bits per second: QPS × bytes per response.">Bandwidth</Term> = QPS × bytes per response, quoted in bits per second.
   - *example:* 1,000 photos/day × 2 MB = 2,000 MB = 2 GB/day; × 3 copies = 6 GB/day; × 365 = 2,190 GB ≈ **2.2 TB/year**. Bandwidth: 20 QPS × 200 KB = 4,000 KB/s = 4 MB/s; × 8 bits = **32 Mbit/s**.
   - *gotcha:* Network speeds are in **bits**, file sizes in **bytes**: a "100 Mbit/s" link carries only 12.5 MB/s. Storage only grows: after 3 years you hold 3 × 2.2 = 6.6 TB, so estimate per year *and* total.

6. **Percentiles (nearest rank)**
   - *definition:* A <Term def="pX is the value that X% of measurements are at or below; p50 is the median, p99 the value only the slowest 1% exceed.">percentile</Term> pX is the value that X% of measurements are at or below. Exact rule (nearest rank): sort the n values from smallest to largest; pX is the value at position ⌈X ÷ 100 × n⌉, counting from 1. p50 is the median.
   - *example:* 10 response times, sorted (ms): 11, 11, 12, 12, 13, 14, 14, 15, 16, 300. p50: position ⌈0.5 × 10⌉ = 5 → **13 ms**. p90: ⌈9⌉ = 9 → **16 ms**. p99: ⌈9.9⌉ = 10 → **300 ms**. Average: 418 ÷ 10 = **41.8 ms**, slower than 9 of the 10 requests.
   - *gotcha:* With only 10 values, p95 (⌈9.5⌉ = 10) and p99 are both just the maximum. You need at least 100 measurements for a meaningful p99 and 1,000 for p99.9. And you can't average percentiles: the mean of two servers' p99s is not the p99 of all their requests.

7. **Tail latency: why the average lies**
   - *definition:* <Term def="The slow end of the latency distribution, described by high percentiles like p99 and p99.9.">Tail latency</Term> is the slow end, described by p99 or p99.9. A few very slow requests drag the average up while the median doesn't move, so the average describes almost nobody.
   - *example:* 100 requests: 98 take 10 ms and 2 take 2,000 ms. Average = (98 × 10 + 2 × 2,000) ÷ 100 = (980 + 4,000) ÷ 100 = **49.8 ms**, a time no request actually took. p50 = position 50 → **10 ms**; p99 = position 99 → **2,000 ms**. With only 1 slow request in 100, p99 is position 99 → 10 ms: that one is the maximum, past p99.
   - *gotcha:* "1% of requests" is not "1% of users". Someone loading 20 pages has a 1 − 0.99^20 = **18.2%** chance of seeing at least one p99-or-worse page, and your most active users load the most pages.

8. **Fan-out: waiting for the slowest**
   - *definition:* <Term def="One request that sends calls to several backends and must wait for all of them, so it is as slow as the slowest call.">Fan-out</Term> is one request calling N backends in parallel and waiting for all of them. If each call is slow with probability s, independently, all N are fast with probability (1 − s)^N, so **P(page slow) = 1 − (1 − s)^N**.
   - *example:* s = 1%: N = 1 → 1%; N = 5 → 1 − 0.951 = **4.9%**; N = 20 → 1 − 0.818 = **18.2%**; N = 100 → 1 − 0.366 = **63.4%**, so the page's *median* is slow although each backend's p99 is fast. The commute: 5 transfers at 5% → 1 − 0.95^5 = **22.6%**.
   - *gotcha:* Don't just add: 5 × 1% = 5% is close, but 100 × 1% = 100% is wrong (it's 63.4%), because pages with two slow calls get counted twice. To keep the page's p99 fast with 100 calls, each call may be slow only 1 − 0.99^(1/100) = **0.01%** of the time. Calls made one after another are worse still: their times add (5 × 10 = 50 ms even when all are fast).

### Common Beginner Myths

- **Myth: "The average response time tells you how fast the site feels."** 98 requests at 10 ms and 2 at 2,000 ms average 49.8 ms, a time nobody experienced. Look at p50 for the typical user and p99 for the unlucky ones.
- **Myth: "If every backend meets its p99, the page meets its p99 too."** A page that waits on 5 backends, each slow 1% of the time, is slow 4.9% of the time; with 100 backends, 63.4%. The page's tail is much fatter than any one backend's.
- **Myth: "High throughput means low latency."** Adding lanes carries more cars per hour but doesn't shorten anyone's trip. Batching even trades latency away to get throughput.
- **Myth: "An estimate is useless unless the numbers are exact."** Using 10^5 instead of 86,400 s is 14% off, and a guessed peak factor may be off 2×; neither changes "1 server" into "100 servers". What matters is stating every assumption so someone can correct it.

---

## Tab 2: Play

### Concept

**"Tail-latency fan-out."** Left: one **page** box with lines to N **backend** boxes (draw at most 10 boxes; for N > 10 draw 10 and a label `+ N − 10 more`). Each line is labelled `10 ms · slow s%: S ms`. Right: a **100-dot strip** (10 × 10 grid) standing for 100 page loads: `emerald` = fast page, `amber` = slow page. Below: the metrics row. A thin two-segment bar shows the page latency distribution: share fast (10 ms) vs. share slow (S ms), with dashed markers at the 50%, 95% and 99% points so the learner sees which segment each percentile lands in.

Exact steady-state model, plain divs and SVG, no animation, no randomness. One idea: **a page that waits for N calls is slow whenever any one of them is, so its tail grows fast with N**.

### Controls (3, each in `ControlField`)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Slow-call share s | Slider | 0 to 10%, step 0.1% | 1% | How often one backend call hits a slow moment instead of answering in 10 ms. |
| Fan-out N | Slider | 1 to 100, step 1 | 5 | How many backend calls the page sends in parallel and must wait for. |
| Slow call takes | Segmented | `100 ms` / `500 ms` / `2,000 ms` | `500 ms` | How long a slow call takes; a fast one always takes 10 ms. |

The slider stores tenths of a percent as an integer (0 to 100) to avoid float drift; `s = sTenths / 1000`.

### Model (pure `simulate()`, no randomness)

Constants: `FAST_MS = 10`, `SLOW_OPTIONS = [100, 500, 2000]`, `PAGE_P99_GOAL = 0.99`, `EPS = 1e-9`. Assumptions (stated in the UI footnote): calls are independent; a page is slow **if and only if** at least one of its calls is slow, and then it takes exactly `SLOW_MS` (calls run in parallel, the page waits for the slowest; the page's own work and network time are folded into the 10 ms).

```
s     = clamp(round(sTenths), 0, 100) / 1000     // 0 … 0.10
N     = clamp(round(n), 1, 100)
SLOW  = SLOW_OPTIONS includes slowMs ? slowMs : 500

// 1. Page is fast only if all N calls are fast
qFast = pow(1 − s, N)                             // base in [0.9, 1], exponent ≥ 1 → result in [0, 1]
pSlow = clamp(1 − qFast, 0, 1)

// 2. Percentiles of a two-value distribution (nearest rank: smallest v with share(latency ≤ v) ≥ X)
pct(X)   = qFast ≥ X − EPS ? FAST_MS : SLOW       // X as a fraction: 0.50, 0.95, 0.99
pageP50  = pct(0.50)
pageP95  = pct(0.95)
pageP99  = pct(0.99)

// 3. Average page latency
avgMs    = qFast × FAST_MS + pSlow × SLOW

// 4. One call on its own, for contrast
callP99  = (1 − s) ≥ 0.99 − EPS ? FAST_MS : SLOW

// 5. How often each call may be slow for the page's p99 to stay at 10 ms
budget   = 1 − pow(PAGE_P99_GOAL, 1 / N)          // N ≥ 1

// 6. Dot strip: how many of 100 page loads are slow, spread evenly
slowDots = clamp(round(100 × pSlow), 0, 100)
dot i (i = 0 … 99) is slow  ⇔  floor((i + 1) × slowDots / 100) > floor(i × slowDots / 100)

saturated = qFast < 0.01                           // even p1 would be slow
```

`EPS` makes the boundary cases match nearest rank on 100 page loads exactly: at s = 1%, N = 1, exactly 1 page in 100 is slow, and position ⌈0.99 × 100⌉ = 99 in the sorted list is still a fast one, so `pageP99 = 10 ms`. Card 7 teaches the same boundary.

**Divisions, powers and their guards (finite-values rule):**

| Operation | Guard |
|---|---|
| `sTenths / 1000` | constant divisor |
| `pow(1 − s, N)` | `s ≤ 0.10` so the base is in `[0.9, 1]`; `N ≥ 1` integer; result in `[0, 1]` (smallest: 0.9^100 = 2.66 × 10⁻⁵, never 0 or negative) |
| `pow(0.99, 1 / N)` | `N ≥ 1`, so `1 / N ∈ (0, 1]`; base is a positive constant |
| `pSlow`, `slowDots` | clamped to `[0, 1]` and `[0, 100]` |
| `avgMs` | weighted sum of two finite constants; always in `[10, 2,000]` |

Every output passes through `finite(x, 0)`. Display: percentages with **one decimal** (4.90% shows `4.9%`); if `0 < pSlow < 0.0005` show `<0.1%`, if `0.9995 < pSlow < 1` show `>99.9%`. Latencies in whole ms except the average (one decimal: `34.0 ms`). The budget shows two significant figures (`0.20%`, `0.010%`). The dot count shows `<1 of 100` when `pSlow > 0` but `slowDots = 0`, and `>99 of 100` when `pSlow < 1` but `slowDots = 100`. All arithmetic uses unrounded values.

**Saturation label:** when `saturated`, the Slow pages metric reads e.g. `>99.9% · >99 of 100 (saturated)` in rose, and all three percentile metrics show the slow value.

**Metrics row (7):** Slow pages (`pSlow` as % and `slowDots` of 100) · Page p50 · Page p95 · Page p99 · Average page (ms, one decimal) · One call's p99 (ms) · Slow-call budget for a 10 ms page p99 (%). Tone: percentile metrics `ok` at 10 ms, `warn` at the slow value; Page p99 `bad` when it is slow while One call's p99 is fast (the fan-out trap). Each metric's `hint` gives its formula in one line.

### Presets (3; each sets all three controls)

| Name | Slow-call share s | Fan-out N | Slow call takes |
|---|---|---|---|
| The average lies | 2% | 1 | 2,000 ms |
| Five bus transfers | 5% | 5 | 500 ms |
| Tail at scale | 1% | 100 | 500 ms |

**Expected output (pre-computed by hand):**

| Metric | The average lies | Five bus transfers | Tail at scale |
|---|---|---|---|
| All calls fast (`qFast`) | 0.98^1 = 0.98 | 0.95^5 = 0.7738 | 0.99^100 = 0.3660 |
| Slow pages | 1 − 0.98 = **2.0%** · 2 of 100 | 1 − 0.7738 = **22.6%** · 23 of 100 | 1 − 0.3660 = **63.4%** · 63 of 100 |
| Page p50 | 0.98 ≥ 0.50 → **10 ms** | 0.774 ≥ 0.50 → **10 ms** | 0.366 < 0.50 → **500 ms** |
| Page p95 | 0.98 ≥ 0.95 → **10 ms** | 0.774 < 0.95 → **500 ms** | **500 ms** |
| Page p99 | 0.98 < 0.99 → **2,000 ms** | **500 ms** | **500 ms** |
| Average page | 0.98 × 10 + 0.02 × 2,000 = 9.8 + 40 = **49.8 ms** | 7.74 + 113.11 = **120.8 ms** | 3.66 + 316.98 = **320.6 ms** |
| One call's p99 | 0.98 < 0.99 → 2,000 ms | 0.95 < 0.99 → 500 ms | 0.99 ≥ 0.99 → **10 ms** |
| Slow-call budget | 1 − 0.99^1 = 1.0% | 1 − 0.99^(1/5) = 0.20% | 1 − 0.99^(1/100) = **0.010%** |

Precise values for the builder's tests: 0.95^5 = 0.7737809375, so pSlow = 0.2262190625 and avg = 7.737809375 + 113.10953125 = 120.847340625; 0.99^100 = 0.3660323413, pSlow = 0.6339676587, avg = 3.660323413 + 316.9838294 = 320.6441528; 1 − 0.99^0.2 = 0.0020080483; 1 − 0.99^0.01 = 0.0001005017. Default state (s 1%, N 5, 500 ms): 0.99^5 = 0.9509900499, pSlow **4.9%** (5 of 100), p50 10, p95 10 (0.951 ≥ 0.95), p99 **500**, avg 9.5099 + 24.5050 = **34.0 ms**, one call's p99 10 ms, budget 0.20%.

### Try This in 60 Seconds (3 missions)

1. Load **Five bus transfers**, then raise Fan-out N from 5 to 20: Slow pages jumps from 22.6% to 64.2% (23 → 64 of 100) and Page p50 flips from 10 to 500 ms. With enough transfers, the *typical* trip is the late one.
2. Load **Tail at scale**, then lower Slow-call share from 1% to 0.1%: Slow pages falls from 63.4% to 9.5% and p50 drops back to 10 ms, but p95 and p99 stay at 500 ms. With 100 calls, each one must be slow less than 0.010% of the time for a fast page p99.
3. Load **The average lies**, then switch Slow call takes from 2,000 to 100 ms: the average falls from 49.8 to 11.8 ms and p99 from 2,000 to 100 ms, while p50 stays at 10 ms. The average tracks how slow the rare requests are, not what most users see.

Arithmetic for the missions: (1) 0.95^20 = 0.3584859224, pSlow = 0.6415140776 → 64.2%, `slowDots = round(64.15) = 64`; 0.358 < 0.5 so p50 = 500; avg = 3.584859 + 320.757039 = 324.3 ms; budget 1 − 0.99^(1/20) = 0.050%. (2) 0.999^100 = 0.9047921471, pSlow = 0.0952078529 → 9.5%, `slowDots = round(9.52) = 10`; 0.905 ≥ 0.5 → p50 10; 0.905 < 0.95 → p95 500; p99 500; avg = 9.047921 + 47.603926 = 56.7 ms; one call's p99 10 ms (0.999 ≥ 0.99). (3) avg = 0.98 × 10 + 0.02 × 100 = 9.8 + 2 = 11.8 ms; p99: 0.98 < 0.99 → 100 ms; p50: 0.98 ≥ 0.5 → 10 ms; Slow pages unchanged at 2.0%.

Bonus (footnote, not a mission): from the default (s 1%, N 5), set N = 1: Slow pages 1.0% and Page p99 = **10 ms**, because exactly 1 page in 100 is slow and position 99 of 100 is still fast (card 7's boundary). Raise s to 1.1% and p99 jumps to 500 ms.

### Explain why (events, one line each; X/Y filled from the model)

- `s = 0`: "No call is ever slow, so every page takes exactly 10 ms: p50 = p99 = average."
- `N = 1` and `s > 0`: "One call per page: the page is slow exactly as often as that call, s%."
- `pageP99` slow and `callP99` fast: "Each call is slow only s% of the time, so one call's p99 is 10 ms. But a page waits for N calls and is slow 1 − (1 − s)^N = X% of the time, more than 1%, so the page's p99 is the slow value."
- `pageP50` slow: "More than half of pages (X%) wait on at least one slow call: the slow case is now the typical case."
- `avgMs > 2 × pageP50`: "The average (A ms) matches no real page: every page takes either 10 ms or S ms. A few slow pages drag the mean up."
- `pageP99` slow and `N > 1`: "To keep the page's p99 at 10 ms with N calls, each call may be slow at most 1 − 0.99^(1/N) = B% of the time; now it is s%."
- `saturated`: "Practically every page (X%) hits a slow call: N calls each slow s% of the time leave a fast page only (1 − s)^N = Q% of the time."
- `N ≥ 20` and `s ≥ 1%` and not saturated: "Adding up gives N × s = Y%, but the real figure is X%: pages with two or more slow calls would be counted twice."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. Estimate with powers of ten: a day is about 10^5 seconds, so 1 million requests a day is about 10 QPS on average; multiply by a stated peak factor before sizing anything.
2. Describe speed as p50 and p99, never just the average, and set your target on p99.
3. A page that waits on N calls is slow 1 − (1 − s)^N of the time, so cut N or make each call's slow share far smaller than the page's.

### Mainstream tools (indicative; from memory, not verified against sources)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| k6 (oss) | Load generator scripted in JavaScript, run from the command line | Realistic user flows, built-in p90/p95 summaries and pass/fail thresholds such as `p(99) < 300` | Default virtual users wait for each response before sending the next, so a slow server gets *fewer* requests and the tail looks better than it is; use an arrival-rate executor to send at a fixed rate |
| wrk / wrk2 (oss) | Tiny C tool that fires HTTP requests from one machine as fast as it can | Huge request rates from a laptop; a quick throughput check | Plain wrk has the same "waits for responses" flaw; wrk2 adds a fixed request rate (`-R`) and reports latency percentiles corrected for it |
| Apache JMeter (oss) | Java load-testing tool with a GUI for building test plans | Many protocols (HTTP, JDBC, JMS) and point-and-click test plans | Each virtual user is a thread, so it needs a lot of memory for big tests; run real tests in non-GUI mode |
| Prometheus `histogram_quantile` (oss) + Grafana (oss) | Function that estimates percentiles from bucket counts of a latency histogram; Grafana draws them | p50/p95/p99 per endpoint over time, across many servers | It interpolates inside buckets, so accuracy depends on bucket edges (a p99 inside a 250–500 ms bucket is a guess); sum the buckets across servers first, never average their p99s |
| ping / mtr (oss) | Command-line tools that time round trips; mtr shows each network hop's latency and loss | Checking the network part of the ladder (0.5 ms nearby vs. 150 ms across an ocean) | They measure only the network, not your app; routers often deprioritise or block ICMP, so a "slow hop" may not be slow for real traffic |
| Datadog APM (commercial) | Hosted tracing: follows each request through every service it calls | Seeing which of N fan-out calls made a slow page slow; p50/p99 per endpoint | Traces are sampled, so a rare slow request may be missing; pricing is per host and per volume ingested, so costs grow with traffic |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-23-overload-control` (see Open questions)

| Plain-English intuition | Mastery term |
|---|---|
| "The slow 1 in 100 requests is what users remember" | Tail latency (p99, p99.9) as the service-level indicator (SLI) |
| "Our promise: p99 under 300 ms almost all the time" | Latency SLO and its error budget |
| "A page waits for the slowest of N calls" | Fan-out tail amplification; hedged requests |
| "Requests arriving vs. what we planned for" | Offered load vs. capacity, with headroom |
| "Answers that arrive too late to be useful" | Goodput (vs. throughput) |
| "Don't trust the average; measure where users are" | Percentiles from histograms, measured at the load balancer |

What changes at massive scale (`changes`, exactly 3):

1. Percentiles come from histograms merged across thousands of servers, and the target becomes a written SLO with an error budget; teams are paged on how fast the budget is burning, not on a single slow request.
2. With fan-outs in the hundreds, nobody can make every backend perfect, so the tail is fought with timeouts, hedged requests (send a backup copy if the first is slow) and partial answers.
3. Estimates become capacity plans with peak, growth and headroom for losing a whole region; when load still exceeds them, the system deliberately sheds work instead of letting latency grow without limit.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f08-estimation-and-latency-`)

**`f08-estimation-and-latency-q1` (scenario).** A study-notes app has 2 million daily active users, each making about 10 requests a day. Traffic peaks in the evening at about 3× the daily average. Roughly what peak QPS should you plan for?
- A. About 230.
- B. About 700. **(correct)**
- C. About 17,000.
- D. About 60 million.
- *Hint:* Requests per day ÷ seconds in a day gives the average; then apply the peak factor.
- *Explanation:* B: 2,000,000 × 10 = 20,000,000 requests/day; ÷ 86,400 = 231.5 QPS average; × 3 = **694 ≈ 700** (the 10^5 shortcut gives 200 × 3 = 600, the same order of magnitude). A is the average: it forgets the peak factor, so you'd fall over every evening. C divides by 3,600 (seconds in an *hour*): 20,000,000 ÷ 3,600 × 3 = 16,667. D multiplies by 3 but never divides by time; 60 million is requests per day, not per second.

**`f08-estimation-and-latency-q2` (scenario).** Your course-registration API's dashboard shows: average 120 ms, p50 40 ms, p99 2.1 s. Students say it "sometimes hangs". Which reading is right?
- A. Most requests take about 120 ms, so the API is fine.
- B. Half the requests take 40 ms or less, but about 1 in 100 takes 2.1 s or longer; those slow ones pull the average up to 120 ms. **(correct)**
- C. Only 1% of requests are slow, so only 1% of students are affected; ignore it.
- D. The average is under a 200 ms target, so the target is met.
- *Hint:* What do p50 and p99 each mean, and how can the average sit far above the median?
- *Explanation:* B: p50 = 40 ms means half are at or below 40 ms; p99 = 2.1 s means the slowest 1% are at 2.1 s or more, and that slow tail drags the average to 3× the median. A is wrong: the average describes almost no request; most are near 40 ms and some take seconds. C is wrong: a student loading 20 pages has 1 − 0.99^20 = 18.2% odds of hitting at least one, and the busiest students load the most. D is wrong: a target on the average can be met while 1 in 100 requests hangs; set it on p99.

**`f08-estimation-and-latency-q3` (scenario).** A product page calls 20 backend services in parallel and waits for all of them. Each, independently, takes over 1 s about 1% of the time. Roughly what share of page loads take over 1 s?
- A. 1%.
- B. About 18%. **(correct)**
- C. 20%.
- D. Practically none, since all 20 would have to be slow at once.
- *Hint:* The page is fast only if *every* call is fast. What's the chance of that?
- *Explanation:* B: all 20 fast = 0.99^20 = 0.818, so 1 − 0.818 = **18.2%** of pages wait over 1 s. A is one backend's rate, which ignores that the page waits for the slowest of 20. C adds 20 × 1% and double-counts pages with two or more slow calls; adding only works when N × s is small. D computes the chance that *all* are slow (0.01^20, essentially 0), but one slow call is enough.

**`f08-estimation-and-latency-q4` (scenario).** One request to your API in Europe does 1,000 lookups in an in-memory hash map, 10 random reads from a local SSD, and 3 calls, one after another, to a service in another continent. Using the latency ladder, what dominates its time?
- A. The 1,000 RAM lookups.
- B. The 10 SSD reads.
- C. The 3 cross-continent calls. **(correct)**
- D. They're all roughly equal.
- *Hint:* Multiply each count by its ladder value and compare in milliseconds.
- *Explanation:* C: 3 × 150 ms = **450 ms**, one after another. A is 1,000 × 100 ns = 100,000 ns = **0.1 ms**. B is 10 × 100 µs = 1,000 µs = **1 ms**. D is off by factors of hundreds: 450 vs. 1 vs. 0.1 ms. Fix the calls (one batched call, run them in parallel, or move the service closer), not the hash map.

### Mini-design prompt (`defend`-style, id `f08-estimation-and-latency-design`)

**Prompt.** Estimate the load for **CampusSnap**, a photo-sharing app for a university of **10,000 students**. Assume: 40% of students use it on a typical day; each user opens the feed 10 times and opens 5 full-size photos a day; 1 in 4 users uploads one photo a day. An uploaded photo is resized to **2 MB** and a **30 KB** thumbnail is made; every file is kept in **3 copies**. A feed load returns 20 thumbnails (20 × 30 KB = 600 KB) plus 10 KB of JSON. Evenings are 10× the daily average. The feed page calls **5 services in parallel** (profile, follows, photo list, likes, comments). Work out DAU, uploads per day, average and peak QPS for reads and writes, storage per year, peak bandwidth, and a p99 target for the feed with what it demands of each service.

**Requirements.** Every number re-checkable by hand; every assumption written down; a feed p99 target you can justify.

**Walkthrough answer.**
1. *DAU:* 10,000 × 40% = **4,000**.
2. *Requests per day:* feed loads 4,000 × 10 = 40,000; photo opens 4,000 × 5 = 20,000; reads total **60,000/day**. Uploads 4,000 ÷ 4 = **1,000/day** (writes).
3. *Average QPS:* reads 60,000 ÷ 86,400 = **0.69 QPS** (shortcut 0.6); writes 1,000 ÷ 86,400 = **0.012 QPS**, about one upload every 86 s.
4. *Peak QPS (× 10):* reads **6.9 QPS** (feed 4.63 + photos 2.31); writes **0.12 QPS**, one upload every 8.6 s. Reads outnumber writes 60:1. By F03's toy figure of 100 rps per server, one server plus a spare is plenty.
5. *Storage per year:* per upload 2 MB + 30 KB = 2.03 MB; × 1,000 = 2.03 GB/day; × 3 copies = 6.09 GB/day; × 365 = 2,223 GB ≈ **2.2 TB/year** (photos alone 2 × 1,000 × 3 × 365 = 2,190 GB; thumbnails add only 33 GB). After 3 years, ≈ 6.7 TB.
6. *Peak bandwidth out:* feed 4.63 QPS × 610 KB = 2,824 KB/s; photos 2.31 QPS × 2,000 KB = 4,630 KB/s; total ≈ **7.45 MB/s × 8 ≈ 60 Mbit/s**. Uploads in: 0.12 × 2 MB = 0.23 MB/s ≈ 1.9 Mbit/s. Full-size photos are 62% of the outbound bytes, so they're what you'd optimise first.
7. *Feed p99 target:* the feed is ready when the slowest of 5 calls answers (all in the same datacenter, ~0.5 ms round trips, indicative), so choose **p99 ≤ 300 ms**. If each service is over 300 ms with share s, the page is over it with 1 − (1 − s)^5. For that to be ≤ 1%: s ≤ 1 − 0.99^(1/5) = **0.20%**, i.e. each service needs its **p99.8** under 300 ms. Check: 0.998^5 = 0.99004, so 0.996% of pages are slow, within 1%.
8. *Sanity check:* if each service only met *its own* p99 at 300 ms (s = 1%), 1 − 0.99^5 = 4.9% of feeds would be slow: the page p99 fails although every service "passes". Calling the 5 in sequence would also add their times (at least 5 × each call), so keep them parallel.

**Self-check rubric.**
- You wrote every assumption (40% daily use, 10 feeds, 5 photos, 1 in 4 uploads, sizes, 3 copies, 10× peak) before computing.
- You turned users into average and peak QPS with ÷ 86,400 (or ≈ 10^5, saying it's ~14% low) and kept reads and writes separate.
- You computed storage per day, per year with copies, and noticed it keeps growing.
- You converted bytes to bits for bandwidth and found which traffic dominates.
- You set the feed target on p99, not the average, and showed with 1 − (1 − s)^5 what each of the 5 services must achieve.

### Glossary (10 terms; these are the only `<Term>`s used in the chapter)

| Term | Plain-English definition |
|---|---|
| Latency | How long one operation takes from start to finish, e.g. 0.5 ms for a round trip inside one datacenter. |
| Throughput | How many operations finish per unit of time, e.g. 80 requests per second. |
| Back-of-the-envelope estimate | A quick estimate done with round numbers and powers of ten, accurate to within about 2–3×, to decide things like 1 server vs. 100. |
| DAU | Daily active users: how many different people use the app on a typical day, e.g. 4,000 of 10,000 students. |
| QPS | Queries (requests) per second arriving at a system; the same thing as F03's rps. |
| Peak factor | How many times busier the busiest moment is than the daily average, e.g. 10× on a campus at 9 pm; an assumption you state. |
| Bandwidth | How many bytes per second flow over a link, usually quoted in bits per second: QPS × bytes per response. |
| Percentile | pX is the value that X% of measurements are at or below; p50 is the median, p99 the value only the slowest 1% exceed. |
| Tail latency | The slow end of the latency distribution, described by high percentiles like p99 and p99.9. |
| Fan-out | One request that sends calls to several backends and must wait for all of them, so it is as slow as the slowest call. |

Median, average (mean), nearest rank, order of magnitude, the latency ladder, copies, and batching are explained inline in plain words (card text), not wrapped in `<Term>`, to keep distinct Terms at 10. "Round trip" is F01's term and is used unwrapped with an "(F01)" pointer.

---

## Open questions

1. **Mastery bridge target.** `ROADMAP.md` lists F08 as bridging to "–", but every chapter must end with a `BridgeCard`. This spec uses `mastery-23-overload-control` (tail latency as the SLI, latency SLOs, goodput, percentiles at the load balancer). F03 and F32 also bridge there; the bridge rows only *name* those terms, and hedged requests are named once. Confirm, or change the roadmap row.
2. **Two-value latency model.** Each call is exactly 10 ms or exactly `SLOW` ms, and calls are independent. Real latencies are continuous, and slow calls are often correlated (a shared overloaded database, a garbage-collection pause hitting many calls), which can make fan-out better or worse than the formula. The model keeps every percentile exact and hand-checkable.
3. **Page's own work ignored.** Server work and the same-datacenter round trip are folded into the 10 ms. Adding a fixed page cost would shift every number without teaching anything new.
4. **Percentile definition.** The chapter uses nearest rank (`⌈X/100 × n⌉`, counting from 1) everywhere, with `EPS = 1e-9` so boundary cases (exactly 1% slow → p99 fast) match it. Tools such as Prometheus interpolate and may report slightly different values; the tools table says so.
5. **Estimation is not in the sandbox.** To stay within 4 controls, DAU → QPS → storage → bandwidth is practised in cards 3–5, MCQ q1 and the mini-design, not in a calculator panel.
6. **Indicative figures, from memory.** The latency ladder (RAM ~100 ns, SSD random read ~100 µs, same-datacenter round trip ~0.5 ms, disk seek ~10 ms, cross-continent round trip ~150 ms), "reads outnumber writes 10 to 100 times", peak factors of 3× and 10×, and every tools-table claim (k6 executors, wrk2's `-R`, JMeter non-GUI mode, `histogram_quantile` interpolation, ICMP deprioritisation, Datadog pricing basis) were not verified against sources.
7. **Front matter `bridges_to`.** Set to `mastery-23-overload-control` although the roadmap row says "–", following F06's precedent; `src/data/roadmap.ts` / `ROADMAP.md` were not touched.
8. **Commute numbers.** The analogy's "1 day in 20" is s = 5%, and its 22.6% is exactly the "Five bus transfers" preset, so the analogy and the sandbox agree.
