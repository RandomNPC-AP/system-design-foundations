---
slug: f12-caching-101
id: F12
title: "Caching 101"
phase: 1
bridges_to: mastery-03-caching
---

# F12: Caching 101

Summary line for the chapter header: *Keep a small, fast copy of popular data in front of your database: see how the hit ratio cuts latency and database load, how cached data goes stale, and what happens when a hot key expires.*

All latencies, capacities and traffic shapes are **indicative** toy constants (stated in Tab 2), chosen so the arithmetic is easy to check by hand. They reuse F08's latency ladder: a RAM read is ~100 ns, a same-datacenter round trip ~0.5 ms. Real caches and databases vary widely.

**Batch scope.** F12 owns what a cache is (a small fast copy in RAM in front of a slow source), hit / miss / hit ratio, average latency `t_cache + (1 − h) · t_db` worked by hand, database load `(1 − h) · QPS` as the bigger win, cache-aside as the default pattern, write-through and write-behind at one-card depth with their risk, TTL and staleness, delete-on-write invalidation and the "two hard things" honesty, eviction when full (LRU with a capacity-3 trace; LFU named), "a few keys get most of the traffic" with toy numbers (Zipf named only), cache stampede and its two simple fixes (one request refills while the others wait; jittered TTLs), and where caches live (browser, CDN named only, in-process memory, a shared cache server). It does **not** re-teach CDN internals or edge locations (F20), sharding or consistent hashing for the cache (F10: one-line reference), replication or replica lag (F09), KV-store quorums (F11), precomputed feeds (F13), the latency ladder or percentiles (F08: reused), Zipf math, admission policies such as TinyLFU, or Mastery-depth invalidation races, leases and change-stream invalidation (M03: named in the bridge only). F01 already introduced TTL for DNS answers; this chapter wraps `TTL` again with the same meaning and says so.

### Terms used (wrap the first use in `<Term>`; all 10 are in the glossary)

Cache · Cache hit · Cache miss · Hit ratio · Cache-aside · Write-through · TTL · Invalidation · Eviction · Cache stampede

"Write-behind" (also "write-back"), "LRU", "LFU", "staleness", "hot set", "cold cache", "jitter", "single-flight" and "thundering herd" are explained inline in plain words, not wrapped in `<Term>`, to keep distinct Terms at 10. "Hot key" is F10's term and is used unwrapped with an "(F10)" pointer; "p99" is F08's and is used the same way.

### Toy constants (used across Learn; the same values drive the sandbox)

| Quantity | Value (indicative) | Where it comes from |
|---|---|---|
| Read from the shared cache server | **1 ms** | one same-datacenter round trip (~0.5 ms, F08) plus lookup and network work |
| Database query for one event page | **20 ms** | a round trip, an index lookup (F04) and a few disk reads; toy value |
| Miss latency | 1 + 20 = **21 ms** | the app asks the cache first, then the database |
| Database capacity | **500 queries/s** | toy value |
| Event-page reads | **2,000 reads/s** | the campus events app at peak |
| Hottest event ("Spring Fest", event 1) | **700 reads/s** | 35% of 2,000 |

---

## Tab 1: Learn

### Before You Start

1. From F08: the latency ladder (RAM ~100 ns, a same-datacenter round trip ~0.5 ms) and p99, the value only the slowest 1% of requests exceed.
2. From F01: your laptop reuses a DNS answer until its TTL runs out. That was already a cache; this chapter puts the same idea in front of your database.
3. From F05 and F10: a key-value lookup is a hash-map `get(key)` / `set(key, value)`, and a hot key is one key that gets far more traffic than the rest.

### Everyday Analogy

The grocery store across town has everything, but each trip takes an hour, so you keep the things you use most in your kitchen fridge and grab them in seconds. The fridge is small, so when it's full something has to come out to make room, and the milk goes off after a week whether you used it or not. And if the milk runs out and everyone in the house drives to the store at the same moment, you get five trips for one carton: that is a stampede. The analogy breaks down on scale: a cache answers thousands of "trips" per second, and the "store" (your database) can be overrun if too many of them miss at once.

### Why This Exists

**Problem.** The same few rows get read over and over: the event page for Spring Fest might be loaded 700 times a second. Each read costs a 20 ms database query, and the database can only answer 500 queries a second in total.

**Fix.** Keep a copy of popular results in RAM, in front of the database. A read checks the copy first (1 ms); only a miss goes to the database and then saves a copy. If 80% of reads hit the copy, the database sees 400 queries a second instead of 2,000.

**When not to use it.** When data must never be even a second old (an account balance you're about to spend), when almost every read asks for something different (no repeats to reuse), or when the database is already fast and lightly loaded. A cache is a second copy you must keep correct.

*(≈ 135 words.)*

### Follow One Request (StepTrace)

Toy setup: cache-aside in front of the database, TTL 60 s, constants from the table above. Request: `GET /events/1` (Spring Fest), right after the cache was emptied.

| # | label | detail |
|---|---|---|
| 1 | Check the cache | The app asks the cache for `event:1`. It isn't there: a miss, found out in **1 ms**. |
| 2 | Ask the database | The app runs the event query: **20 ms**. It now has the row. |
| 3 | Save a copy | The app stores it: `set event:1 = {…}` with TTL **60 s**, and replies. Total: 1 + 20 = **21 ms**. |
| 4 | Hits for a minute | For the next 60 s every read of `event:1` is a hit: **1 ms**. At 700 reads/s that's about **42,000** hits for **1** database query. |
| 5 | An edit | The organiser moves the start time. The app updates the database, then deletes `event:1`. The next read (≈ 1.4 ms later at 700/s) misses and refills with the new time: **21 ms**. |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **What a cache is, and where it lives**
   - *definition:* A <Term def="A small, fast copy of data, usually in RAM, kept in front of a slower source so repeat reads skip the slow trip.">cache</Term> is a small, fast copy of data you read often, kept in front of the slower place the data really lives. The database stays the source of truth; the cache only saves trips to it.
   - *example:* Caches sit at every layer. Your browser keeps files it already downloaded (0 network trips). A CDN keeps copies near users (F20). Your app server can keep a map in its own memory (~100 ns per lookup, F08). A shared cache server such as Redis is one round trip away (**1 ms** in our toy) vs **20 ms** for the database query. Reading the same event 1,000 times: 1,000 × 20 ms = **20 s** of database time without a cache; 1 query + 999 cache reads = 20 ms + 999 ms ≈ **1 s** with one.
   - *gotcha:* An in-process cache lives inside each app server, so 4 servers hold 4 separate copies that can disagree after an edit. A shared cache server is one copy for everyone but costs a network trip.

2. **Hit, miss and hit ratio**
   - *definition:* A <Term def="A read that finds the data in the cache and returns it fast, without touching the database.">cache hit</Term> finds the data in the cache; a <Term def="A read that doesn't find the data in the cache, so it fetches it from the slower source and usually saves a copy.">cache miss</Term> doesn't, so it goes to the database too. The <Term def="The share of reads that are hits: hits ÷ all reads, e.g. 80 of 100 = 80%.">hit ratio</Term> h is hits ÷ all reads. Average latency = h · t_cache + (1 − h) · (t_cache + t_db), because a miss pays for both.
   - *example:* 100 reads, 80 hits: h = **80%**. Average = 0.8 × 1 + 0.2 × (1 + 20) = 0.8 + 4.2 = **5.0 ms**, vs 20 ms with no cache: **4×** faster on average. The same formula simplifies to 1 + 20 × (1 − h).
   - *gotcha:* The average hides the misses. 1 read in 5 still takes 21 ms, a little *slower* than no cache at all, and with more than 1% misses the p99 (F08) is the full 21 ms.

3. **The bigger win: database load**
   - *definition:* Every miss is a database query and every hit isn't, so database load = (1 − h) × reads per second. Raising the hit ratio from 90% to 99% barely changes the average latency, but it cuts the database's work 10×.
   - *example:* 2,000 reads/s, database limit 500/s. h = 0 → **2,000/s** (4× over the limit). h = 75% → **500/s** (exactly at the limit). h = 80% → **400/s**. h = 90% → **200/s**. h = 99% → **20/s**. Average latency at 90% vs 99%: 1 + 20 × 0.1 = **3.0 ms** vs 1 + 20 × 0.01 = **1.2 ms**.
   - *gotcha:* Once the database is sized for 400 queries/s, the cache is holding it up. If the cache restarts empty (a cold cache), all 2,000 reads/s hit a 500/s database until the copies are back.

4. **Cache-aside, step by step**
   - *definition:* <Term def="The default caching pattern: the app checks the cache, on a miss reads the database and saves a copy; on a write it updates the database and deletes the cached copy.">Cache-aside</Term> (also called lazy loading) is the default pattern: your app code talks to both the cache and the database, and only data someone actually asked for gets cached.
   - *example:* Read: `v = cache.get("event:1")`; if found, return it (1 ms). If not: `v = db.query(…)` (20 ms), `cache.set("event:1", v, ttl=60)`, return v (21 ms). Write: `db.update(…)`, then `cache.delete("event:1")`. If the cache server is down, reads just go to the database: slower, but nothing breaks (as long as the database can take the load, card 3).
   - *gotcha:* The first read of every key is always a miss, and every place in your code that writes the data must remember the delete. A bulk import or an admin running SQL by hand skips it, and the old copy stays until its TTL.

5. **Write-through and write-behind**
   - *definition:* <Term def="A write pattern where every write goes to the database and the cache together, so the cache always holds the latest value written through it.">Write-through</Term> sends every write to the database and the cache in the same request, so the cache is updated rather than deleted. Write-behind (also called write-back) writes only to the cache, says "saved" at once, and copies the changes to the database later in batches.
   - *example:* Write-through: each edit takes 20 ms (database) + 1 ms (cache) = **21 ms**, and the next read is a hit with the new value. Write-behind for a like counter: each like takes **1 ms**, and the cache writes the total to the database once a second, so 500 likes in that second become **1** database write instead of 500.
   - *gotcha:* Write-through also caches data nobody reads, and writes that bypass it still leave old copies. Write-behind's risk is loss: if the cache server dies before the next flush, up to 1 s of "saved" writes (500 likes) are gone, because the database never got them. Use it only for data you can afford to lose.

6. **TTL, staleness and invalidation**
   - *definition:* A <Term def="Time to live: how long, in seconds, a cached copy may be reused before it expires; the same idea as F01's DNS TTL.">TTL</Term> makes each copy expire after a set time, which caps how old (stale) it can get. <Term def="Removing or replacing a cached copy when the real data changes, so readers stop getting the old value.">Invalidation</Term> removes the copy as soon as the data changes: in cache-aside, delete the key right after updating the database.
   - *example:* TTL 60 s, no invalidation. The organiser changes Spring Fest's start time 5 s after the copy was saved: the old time is served for the remaining **55 s**, and at 700 reads/s that's 55 × 700 = **38,500** reads with the wrong time. Delete on write: the next read, about 1.4 ms later, misses and loads the new time.
   - *gotcha:* "There are only two hard things in computer science: cache invalidation and naming things" (a well-known programmer's joke, attributed to Phil Karlton). A slow reader can fetch the old row just before your update and save it just after your delete, putting the old value back (M03 covers the fix). So always keep a TTL as a backstop: it bounds how long any mistake lasts.

7. **Eviction: LRU when the cache is full**
   - *definition:* A cache has fixed memory, so when it's full and a new key arrives, it throws one out: that's <Term def="Throwing a key out of a full cache to make room for a new one; LRU picks the key used longest ago.">eviction</Term>. The common rule is LRU, least recently used: evict the key nobody has read for the longest. LFU, least frequently used, evicts the key read the fewest times instead.
   - *example:* Capacity 3, reads `A B A C A D A B` (list shown oldest-use first):
     A miss [A] · B miss [A, B] · A hit [B, A] · C miss [B, A, C] · A hit [B, C, A] · D miss, evict **B** → [C, A, D] · A hit [C, D, A] · B miss, evict **C** → [D, A, B]. **3 hits of 8 (37.5%)**, and the popular A is never evicted because it keeps being used.
   - *gotcha:* Eviction hurts little because a few keys get most of the traffic. 10 events, 100 reads: A 50, B 30, C 4, D 3, E 3, F–J 2 each. A 2-key cache holding A and B hits **80%**; 5 keys **90%**; all 10 **100%**: the first 2 slots buy 80 points, the last 5 buy 10. Real traffic often has this shape (a "Zipf" curve, M03). If every key were equally popular, a 2-key cache would hit only 20%.

8. **Cache stampede**
   - *definition:* A <Term def="Many requests missing on the same popular key at the same moment and all querying the database for it; also called a thundering herd.">cache stampede</Term> (or thundering herd) happens when a hot key (F10) expires or is deleted: every read that arrives before the refill finishes also misses and runs the same database query.
   - *example:* Spring Fest gets 700 reads/s and the refill query takes 20 ms, so 700 × 0.020 = **14** reads miss together and send 14 identical queries, a rate of 700/s on a 500/s database. Fix 1, one request refills and the others wait for it (often called single-flight): **1** query, 13 reads wait about 20 ms. Fix 2, jitter: 1,000 keys saved together at 09:00:00 with TTL 60 s all expire at 09:01:00; with a random TTL between 54 and 66 s they expire over 12 s, about 1,000 ÷ 12 ≈ **83 per second**.
   - *gotcha:* A longer TTL makes stampedes rarer, not smaller: at 700 reads/s the herd is 14 queries whether the key expires every minute or every hour. And deleting a hot key on every edit triggers the same herd, so protect hot keys whichever way they disappear.

### Common Beginner Myths

- **Myth: "A cache makes every request faster."** Only hits get faster. A miss checks the cache first and then waits for the database, so it takes 21 ms instead of 20 ms. The bigger win is usually the database work you skip.
- **Myth: "90% and 99% hit ratio are about the same."** On 2,000 reads/s the database gets 200 queries/s at 90% and 20 queries/s at 99%: 10× less work. The last few percent matter most for the database.
- **Myth: "The cache is just a speed-up; if it goes down we're only a bit slower."** If the database was sized for the 400 queries/s that miss, losing the cache sends all 2,000 reads/s to a 500/s database. Plan for an empty cache, or it becomes an outage.
- **Myth: "We delete the key on every write, so the cache is never stale."** A write that skips your code (a bulk import, a hand-run SQL fix) or a delete that fails leaves the old copy in place. Without a TTL it stays there until it's evicted, which for a popular key may be never.

---

## Tab 2: Play

### Concept: "The event-page cache"

You size a cache in front of the campus events database, pick a TTL, choose whether edits delete the cached copy, and turn stampede protection on or off. The sandbox shows how many reads hit, how much work reaches the database (on average and in the moment the hottest event's key disappears), and how stale an edited page can get.

The sandbox (plain divs + SVG) shows:
- **Request path:** a row of three boxes, `App → Cache → Database`. The arrow from App to Cache is labelled `2,000 reads/s`; the arrow from Cache to Database is labelled with the database load (`325.3/s`), coloured `sky` when ≤ 100% of capacity and `rose` above it.
- **Popularity strip:** 100 thin columns, one per event, height = reads/s (event 1 is the tall 700/s column; events 2–10 are 100/s; 11–50 are 7.5/s; 51–100 are 2/s). Columns for cached events are `emerald`; uncached ones `zinc`. A bracket over the cached columns reads `C events cached · {h_pop}% of reads`.
- **Database bar:** fill = database load ÷ 500/s, with a thin marker at the peak load during the hot-key refill. Over 100% the bar is `rose` and shows the saturated label.
- **Metrics row** (7, below).
- **Events:** one line per notable thing, saying what happened and why.

One idea: **the hit ratio decides how much work reaches the database, the TTL and invalidation decide how stale a page can get, and a hot key's refill is where the database gets hurt.**

### Fixed workload (stated in the sandbox description)

- **Events:** 100 event pages, ranked by popularity. Total reads `Q = 2,000/s`, split as:

| Rank | Events | Share of reads | Reads/s per event | Herd size per refill `max(1, λ × 0.020)` |
|---|---|---|---|---|
| 1 (Spring Fest) | 1 | 35% | 700 | 14 |
| 2–10 | 9 | 45% (5% each) | 100 | 2 |
| 11–50 | 40 | 15% (0.375% each) | 7.5 | 1 (0.15 → 1) |
| 51–100 | 50 | 5% (0.1% each) | 2 | 1 (0.04 → 1) |

  Check: 700 + 9 × 100 + 40 × 7.5 + 50 × 2 = 700 + 900 + 300 + 100 = **2,000** reads/s. The top 10 events get 80% of reads.
- **What the cache holds:** with room for `C` events, the cache holds the `C` most-read events. This is the best any eviction rule can do; LRU gets close to it for traffic this lopsided (see Open questions).
- **Expiry:** each cached event expires once per TTL and the next read refills it. Every event is read at least 2 times a second, more often than the shortest TTL (10 s), so a cached event never sits expired and unread.
- **Edits are rare** (a few per hour) and are left out of database load. The staleness metrics follow **one edit** to the hottest event.

### Controls (4, each in `ControlField`)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Cache size | Slider | 0 to 100 events, step 1 | 20 | How many event pages fit in the cache; it keeps the most-read ones. |
| TTL | Segmented | `10 s` / `60 s` / `300 s` / `Never` | `60 s` | How long a cached page is reused before it expires and is re-read from the database. |
| Delete on edit | Toggle | on / off | on | After an organiser edits an event, delete its cached copy so the next read loads the new version. |
| Stampede protection | Toggle | on / off | on | When a popular page is missing, one request refills it and the others wait instead of all querying the database. |

### Model (pure `simulate()`, no randomness)

Constants (all **indicative**):

```
Q          = 2000       // event-page reads per second
DB_CAP     = 500        // database queries per second it can serve
T_CACHE    = 1          // ms, one read from the shared cache server
T_DB       = 20         // ms, one database query (also the refill time)
LAMBDA_HOT = 700        // reads/s of event 1 (35% of Q)
EPS        = 1e-9
TTL_OPTIONS = [10, 60, 300, 'never']
```

Derived inputs:

```
C       = clamp(round(cacheSize), 0, 100)
T       = TTL_OPTIONS includes ttl ? ttl : 60            // number of seconds, or 'never'
inval   = deleteOnEdit (boolean)
protect = stampedeProtection (boolean)
```

**1. Share of reads to cached events** (the C most-read events):

```
hPop(C) = C == 0 ? 0
        : 0.35 + 0.05 · (min(C, 10) − 1) + 0.00375 · clamp(C − 10, 0, 40) + 0.001 · clamp(C − 50, 0, 50)
// hPop(1) = 0.35, hPop(5) = 0.55, hPop(10) = 0.80, hPop(20) = 0.8375, hPop(50) = 0.95, hPop(100) = 1.00
```

**2. Misses caused by expiry.** Each cached event expires once per T seconds. With protection on, each expiry costs exactly 1 database query; with it off, every read arriving during the 20 ms refill misses too (the herd column above).

```
herdSum(C) = (C ≥ 1 ? 14 : 0) + 2 · clamp(C − 1, 0, 9) + 1 · clamp(C − 10, 0, 90)
// herdSum(5) = 22, herdSum(10) = 32, herdSum(20) = 42, herdSum(50) = 72, herdSum(100) = 122
perExpiry  = protect ? C : herdSum(C)
expiryMiss = T == 'never' ? 0 : perExpiry / T            // queries per second
```

**3. Database load, hit ratio, latency.**

```
steadyMiss = (1 − hPop) · Q                              // reads to events that aren't cached
dbQps      = steadyMiss + expiryMiss
dbUtil     = dbQps / DB_CAP                              // DB_CAP is a non-zero constant
missShare  = clamp(dbQps / Q, 0, 1)                      // Q is a non-zero constant
h          = 1 − missShare                               // hit ratio
avgMs      = T_CACHE + missShare · T_DB                  // = h·1 + (1 − h)·(1 + 20)
p99Ms      = missShare ≤ 0.01 + EPS ? T_CACHE : T_CACHE + T_DB     // F08's two-value nearest rank: 1 or 21 ms
saturated  = dbQps > DB_CAP
```

**4. Stampede on the hottest event** (event 1), when its key expires or is deleted on an edit:

```
hotCached  = C ≥ 1
hotDisappears = hotCached && (T != 'never' || inval)
burst      = !hotDisappears ? 0 : protect ? 1 : LAMBDA_HOT · T_DB / 1000      // 700 · 0.020 = 14 queries
waiting    = protect && hotDisappears ? LAMBDA_HOT · T_DB / 1000 − 1 : 0       // 13 reads wait ≈ 20 ms
peakDb     = dbQps + burst / (T_DB / 1000)               // extra rate during the 20 ms refill: 14/0.02 = 700/s, 1/0.02 = 50/s
peakSat    = peakDb > DB_CAP
```

**5. Staleness after one edit to the hottest event** (worst case: the edit lands just after the copy was saved):

```
if !hotCached:            staleWindow = 0 (no cache);         staleReads = 0
else if inval:            staleWindow = 0 ("≈ 0 s, deleted on edit");  staleReads = 0
else if T == 'never':     staleWindow = label "no limit (never expires)";  staleReads = label "every read until evicted (no limit)"
else:                     staleWindow = T seconds;            staleReads = LAMBDA_HOT · T   // 700 · T
```

**Clamps and guards (finite-values rule):**
- `C` rounded and clamped to 0 … 100; `T` falls back to 60 s for any unknown value, and `'never'` is handled as a branch, never as a number (no division by Infinity or by 0).
- Divisions: `perExpiry / T` only when T is 10, 60 or 300; `dbQps / DB_CAP`, `dbQps / Q` and `burst / 0.020` have non-zero constant divisors.
- `hPop` is in [0, 1] by construction; `missShare` is clamped to [0, 1]. Largest possible `dbQps` is 2,000 (C = 0); largest `peakDb` is 1,301.4 + 700 = 2,001.4 (C = 1, 10 s, protection off: 0.65 × 2,000 + 14/10). `avgMs` stays in [1, 21].
- "No limit" staleness is a **label**, never a number. Every displayed number passes `finite()`.
- Display: hit ratio and utilisations as % with 1 decimal; latencies in ms with 1 decimal (p99 as whole ms); database loads as `/s` with 1 decimal; stale reads as whole numbers with thousands separators. All arithmetic uses unrounded values.
- **Saturation:** if `saturated`, Database load reads `{dbQps}/s · over capacity (saturated)` and Average latency gets the suffix `(DB saturated: misses queue, real latency keeps growing)`; p99 reads `>21 ms (saturated)`. If `peakSat`, the stampede metric reads `{burst} queries · DB peak {peakDb}/s (saturated for the refill)`.

### Metrics row (7)

| Metric | Value | Tone |
|---|---|---|
| Hit ratio | `{h}%` (hint: "hits ÷ all reads; misses = {dbQps}/s") | ok ≥ 80%, warn ≥ 50%, bad below |
| Average latency | `{avgMs} ms` (hint: "1 + 20 × (1 − h)") | ok ≤ 5 ms, warn ≤ 10 ms, bad above or saturated |
| p99 latency | `1 ms` or `21 ms` or the saturated label (hint: "21 ms whenever more than 1% of reads miss, F08") | ok at 1 ms, warn at 21 ms, bad saturated |
| Database load | `{dbQps}/s · {dbUtil}%` or the saturated label | ok ≤ 70%, warn ≤ 100%, bad above |
| Hot-key refill (stampede) | `{burst} queries · DB peak {peakDb}/s` (+ `· {waiting} wait` when protected), or `none (key never disappears)`, or `no cache` | ok if peak ≤ 70%, warn ≤ 100%, bad if `peakSat` |
| Staleness window | `≈ 0 s (deleted on edit)` / `up to {T} s` / `no limit (never expires)` / `0 s (no cache)` | ok ≈ 0, warn ≤ 60 s, bad > 60 s or no limit |
| Stale reads after one edit (Spring Fest, worst case) | `{staleReads}` or the no-limit label | ok 0, warn ≤ 50,000, bad above or no limit |

### Presets (3)

Each sets all four controls.

| Name | Cache size | TTL | Delete on edit | Stampede protection |
|---|---|---|---|---|
| Tiny fridge | 5 | 60 s | on | on |
| Stale schedule | 50 | 300 s | off | on |
| Spring Fest stampede | 20 | 60 s | on | off |

**Default state** (no preset: 20, 60 s, on, on):

| Quantity | Arithmetic | Value |
|---|---|---|
| hPop | 0.80 + 0.00375 × 10 | 0.8375 |
| Database load | 0.1625 × 2,000 = 325; + 20/60 = 0.333 → 325.333; ÷ 500 | **325.3/s · 65.1%** |
| Hit ratio | 1 − 325.333/2,000 = 1 − 0.162667 | **83.7%** |
| Average latency | 1 + 20 × 0.162667 = 1 + 3.253 | **4.3 ms** |
| p99 latency | 16.3% miss > 1% | **21 ms** |
| Hot-key refill | protected: 1 query; peak 325.333 + 1/0.02 = 375.333; ÷ 500 | **1 query · 13 wait · DB peak 375.3/s (75.1%)** |
| Staleness window / stale reads | delete on edit | **≈ 0 s · 0** |

**1. Tiny fridge**

| Quantity | Arithmetic | Value |
|---|---|---|
| hPop | 0.35 + 0.05 × 4 | 0.55 |
| Database load | 0.45 × 2,000 = 900; + 5/60 = 0.0833 → 900.083 > 500 | **900.1/s · over capacity (saturated)** (180.0%) |
| Hit ratio | 1 − 900.083/2,000 = 1 − 0.450042 | **55.0%** |
| Average latency | 1 + 20 × 0.450042 = 1 + 9.0008 | **10.0 ms** (DB saturated: misses queue, real latency keeps growing) |
| p99 latency | 45% miss, saturated | **>21 ms (saturated)** |
| Hot-key refill | protected; peak 900.083 + 50 | **1 query · 13 wait · DB peak 950.1/s (saturated for the refill)** |
| Staleness window / stale reads | delete on edit | **≈ 0 s · 0** |

**2. Stale schedule**

| Quantity | Arithmetic | Value |
|---|---|---|
| hPop | 0.80 + 0.00375 × 40 | 0.95 |
| Database load | 0.05 × 2,000 = 100; + 50/300 = 0.1667 → 100.167; ÷ 500 | **100.2/s · 20.0%** |
| Hit ratio | 1 − 100.167/2,000 = 1 − 0.050083 | **95.0%** |
| Average latency | 1 + 20 × 0.050083 = 1 + 1.0017 | **2.0 ms** |
| p99 latency | 5.0% miss > 1% | **21 ms** |
| Hot-key refill | protected (expires every 300 s); peak 100.167 + 50 = 150.167 | **1 query · 13 wait · DB peak 150.2/s (30.0%)** |
| Staleness window | TTL only | **up to 300 s** |
| Stale reads after one edit | 700 × 300 | **210,000** |

**3. Spring Fest stampede**

| Quantity | Arithmetic | Value |
|---|---|---|
| hPop | 0.80 + 0.00375 × 10 | 0.8375 |
| Database load | 325; + herdSum(20)/60 = 42/60 = 0.7 → 325.7; ÷ 500 | **325.7/s · 65.1%** |
| Hit ratio | 1 − 325.7/2,000 = 1 − 0.16285 | **83.7%** |
| Average latency | 1 + 20 × 0.16285 = 1 + 3.257 | **4.3 ms** |
| p99 latency | 16.3% miss | **21 ms** |
| Hot-key refill | unprotected: 700 × 0.020 = 14; peak 325.7 + 14/0.02 = 325.7 + 700 = 1,025.7 > 500 | **14 queries · DB peak 1,025.7/s (saturated for the refill)** |
| Staleness window / stale reads | delete on edit | **≈ 0 s · 0** |

The average database load (65.1%) looks healthy; the damage only shows in the refill peak. That contrast is the point of this preset.

### Try This in 60 Seconds (3 missions)

1. Load **Tiny fridge**: the database is at **900.1/s, saturated**, hit ratio **55.0%**. Drag Cache size to 10: **400.2/s (80.0%)**, hit ratio **80.0%**, average **5.0 ms**. Drag it to 50: **100.8/s (20.2%)**, hit ratio **95.0%**, average **2.0 ms**. Going from 5 to 10 events cut database load by more than half; the next 40 events bought only 15 more points.
2. Load **Stale schedule**: an edit to Spring Fest can show the old details for **up to 300 s**, to as many as **210,000** reads. Turn Delete on edit on: **≈ 0 s** and **0** stale reads, and database load is unchanged at **100.2/s**. Turn it off again and set TTL to 60 s: **up to 60 s** and **42,000** stale reads, for only **0.7** more queries/s (100.8/s).
3. Load **Spring Fest stampede**: average database load is a calm **325.7/s (65.1%)**, but each time Spring Fest's key expires, **14** identical queries arrive in 20 ms and the database peaks at **1,025.7/s, saturated**. Set TTL to 300 s: still **14** queries and **1,025.1/s**, just every 5 minutes instead of every minute. Now turn Stampede protection on: **1 query, 13 wait**, peak **375.1/s (75.0%)**.

Arithmetic for the missions: (1) C = 10, protected, 60 s: 0.20 × 2,000 = 400 + 10/60 = 400.167 → 400.2/s, 80.03% → 80.0%; h = 1 − 0.200083 = 79.99% → 80.0%; avg = 1 + 4.0017 = 5.0 ms. C = 50: 100 + 50/60 = 100.833 → 100.8/s, 20.17% → 20.2%; h = 1 − 0.050417 = 94.96% → 95.0%; avg = 1 + 1.0083 = 2.0 ms. (2) 700 × 60 = 42,000; 100 + 50/60 = 100.833 vs 100.167: +0.67/s. (3) TTL 300, unprotected: 325 + 42/300 = 325.14 → 325.1/s (65.0%); peak 325.14 + 700 = 1,025.14 → 1,025.1/s. Then protected: 325 + 20/300 = 325.067; peak 325.067 + 50 = 375.067 → 375.1/s; 375.067 / 500 = 75.01% → 75.0%.

### Explain why (events, one line each; braces filled from the model)

- `C = 0`: "No cache: all 2,000 reads/s go to the database, 4× its 500/s limit."
- `saturated`: "The database needs {dbQps}/s but serves 500/s: queries queue and every miss waits longer. At least 75% of reads must hit (500 ÷ 2,000 = 25% may miss); now {h}% do."
- `p99Ms = 21` and `h ≥ 80%`: "Average {avgMs} ms looks fast, but {missShare}% of reads still miss and take 21 ms, so p99 is 21 ms (F08)."
- `C > 50`: "Events {51}–{C} are read 2 times a second each: every extra slot adds only 0.1 points of hit ratio."
- `T = 10 s` and `C ≥ 1`: "TTL 10 s: each cached event misses once every 10 s, adding {expiryMiss}/s of database queries, small next to the {steadyMiss}/s from events that don't fit."
- Not `inval`, T finite, `hotCached`: "Edits don't touch the cache, so after Spring Fest changes, its old copy is served until the TTL runs out: up to {T} s, up to {staleReads} reads."
- Not `inval`, `T = 'never'`, `hotCached`: "No TTL and no delete on edit: an edited event keeps its old details until it's evicted, and the most-read event is never evicted."
- `inval` and `T = 'never'`: "Delete on edit keeps pages fresh, but with no TTL any delete that's missed (a bulk import, a failed call) leaves an old copy forever. Keep a TTL as a backstop."
- Burst unprotected (`burst = 14`): "Spring Fest's key {expires every {T} s | is deleted on each edit}: during the 20 ms refill, all 14 reads miss and send the same query, so the database briefly gets {peakDb}/s."
- Burst protected: "One request refills Spring Fest; the other 13 wait about 20 ms for it, so the database sees 1 query instead of 14."
- `T = 'never'` and not `inval`: "Spring Fest's key never disappears, so there's no stampede, but also no way for an edit to reach readers."
- `peakSat` and not `saturated`: "Average load ({dbUtil}%) looks fine, but the refill peak is {peakDb}/s: averages hide the moment a hot key disappears."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. Cache data that many people read the same way, and check database load = (1 − hit ratio) × reads against what the database can serve: that number matters more than the latency gain.
2. Default to cache-aside with a TTL, and delete the key right after every database write; the TTL is your backstop for any delete you miss.
3. Protect hot keys (one request refills while the others wait, jittered TTLs) and make sure the database survives an empty cache.

### Mainstream tools (indicative; from memory, not verified against sources)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| Redis, used as a cache (oss) | In-memory server you `GET`/`SET` keys on over the network, with a TTL per key | Shared cache for all app servers; per-key TTLs; choice of eviction rule (LRU, LFU, TTL-based) once a memory limit is set | Out of the box it may not evict at all and reject new writes when full: set a memory limit and an eviction policy. Each key lives on one server, so one hot key is limited by one machine |
| Memcached (oss) | Simple in-memory key-value cache server, multithreaded, LRU eviction | Very fast, simple caching of strings/blobs across many app servers | No persistence or replication: a restart empties it (cold cache). Item size is capped (1 MB by default, indicative) |
| In-process cache, e.g. Caffeine (Java) or an LRU map in your language (oss) | A cache inside your app server's own memory | Fastest possible hit (~100 ns, no network); absorbs a very hot key on every server | Each server has its own copy, so after an edit they disagree until each copy expires; memory is taken from the app itself |
| Varnish (oss) | HTTP cache that sits in front of your web servers and stores whole responses | Caching full pages or API responses by URL with no app code changes | Responses tied to a user (cookies, logins) aren't cached by default; rules are written in its own config language (VCL) |
| A CDN such as Amazon CloudFront or Cloudflare (managed) | Copies of responses kept in many locations near users | Static files and public pages for users far away | Named only here: how CDNs work, and purging them, is F20 |
| Amazon ElastiCache / Azure's managed Redis (managed) | Redis-compatible (or Memcached) cache run for you by the cloud provider | No servers to patch; failover and backups handled for you | Priced per node by memory size, so an oversized cache costs money every hour; usually reachable only from inside your private cloud network. Azure's Redis product names have been changing (indicative) |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-03-caching`

| Plain-English intuition | Mastery term |
|---|---|
| "The fridge in front of the store" | Look-aside (cache-aside) tier in front of the system of record; the cache as derived data |
| "The database is sized for the trips the fridge saves" | Origin offload; the cache as a load-bearing dependency; cold-start miss rate |
| "Milk goes off after a week" | TTL as a staleness budget; soft vs hard TTL, stale-while-revalidate |
| "Throw it out when you change it" | Delete-on-write invalidation; the set-after-delete race; leases or version-checked sets |
| "Everyone drives to the store at once" | Dogpile / thundering herd; request coalescing (single-flight), TTL jitter |
| "Keep the very hottest item on every counter" | Per-host L1 cache and replicated hot keys |

What changes at massive scale (`changes`, exactly 3):

1. Invalidation moves out of app code into a pipeline that reads the database's own log of changes, so every write path (bulk jobs, other services, hand-run SQL) also clears the cache.
2. A key read a million times a second is too hot for one cache server, so it is copied into each app server's memory or stored under several keys and read from any of them.
3. The database is protected for the moment the cache is empty: new cache servers are warmed before they take traffic, misses for the same key are merged, and the race that puts an old value back is closed with leases.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f12-caching-101-`)

**`f12-caching-101-q1` (scenario).** A course-catalog API serves 4,000 reads/s through a cache with a 90% hit ratio; the database can serve 600 queries/s. A teammate says raising the hit ratio to 95% is "only 5% better, not worth it". What does it do to database load?
- A. It goes from 400 to 200 queries/s: half the database work. **(correct)**
- B. It goes from 3,600 to 3,800 queries/s.
- C. It goes from 400 to 380 queries/s: 5% less.
- D. Nothing changes for the database; only latency improves.
- *Hint:* Only misses reach the database. What share of reads misses at 90%, and at 95%?
- *Explanation:* Database load = (1 − h) × reads: 0.10 × 4,000 = 400/s and 0.05 × 4,000 = 200/s, so the misses halve (A), taking the database from 67% to 33% of its 600/s. B multiplies by the hit ratio, which counts the reads the cache *answers*, not the ones it passes on. C takes 5% off the database load instead of noticing that the miss share went from 10% to 5%. D misses the point of card 3: every hit is a database query that never happens, so the database is where the change is biggest.

**`f12-caching-101-q2` (scenario).** The campus events app uses cache-aside with a 1-hour TTL and doesn't touch the cache when an event is edited. An organiser moves a talk from 3 pm to 4 pm, and students keep seeing 3 pm for up to an hour. What's the best fix?
- A. After updating the database, delete the event's cache key, and keep a TTL as a backstop. **(correct)**
- B. Update the cache first, then the database.
- C. Lower the TTL to 1 second on every key.
- D. Remove the TTL and rely on the cache evicting old entries.
- *Hint:* Which option removes the old copy at the moment the data changes, and what still protects you if that step is missed?
- *Explanation:* Deleting the key right after the database update means the next read misses and loads 4 pm, and the TTL caps how long any missed delete can last (A). Writing the cache first (B) can leave the cache holding a value the database never saved if the database write then fails. A 1 s TTL (C) still serves 3 pm for up to a second and turns every cached key into one miss per second, plus a stampede every second on the hottest keys. No TTL (D) is worse: a popular event is never evicted, so 3 pm stays forever.

**`f12-caching-101-q3` (scenario).** A ticket-sale page gets 3,000 reads/s on a single key, cached with a 300 s TTL. Rebuilding it takes a 50 ms database query, and the database serves 800 queries/s. Every 5 minutes the database briefly overloads. What fixes it?
- A. Raise the TTL to 1 hour.
- B. When the key is missing, let one request refill it while the others wait for that result. **(correct)**
- C. Add more cache servers.
- D. Give the app a bigger database connection pool.
- *Hint:* How many reads arrive during one 50 ms refill, and what do they all do?
- *Explanation:* During the refill 3,000 × 0.050 = 150 reads miss and send the same query, a rate of 3,000/s on an 800/s database. With one refiller and the others waiting, that's 1 query (B). A longer TTL (A) makes the stampede happen once an hour instead of every 5 minutes, but it's still 150 queries. More cache servers (C) don't help: the key lives on one of them and the problem is misses, not cache capacity (F10's hot key). A bigger pool (D) lets more of the 150 queries run at once on a database that's already over its limit (F06).

**`f12-caching-101-q4` (scenario).** A viral post gets 5,000 likes/s. The database handles 1,000 writes/s. The product team says losing up to 1 second of likes in a crash is acceptable. Which write pattern fits?
- A. Cache-aside: write each like to the database, then delete the cached count.
- B. Write-through: write each like to the database and the cache together.
- C. Write-behind: count likes in the cache and write the total to the database once a second. **(correct)**
- D. No cache: send every like straight to the database.
- *Hint:* Three of these send one database write per like. How many writes per second is that?
- *Explanation:* With write-behind the cache adds up the likes and writes the total once a second: 1 database write/s for this post instead of 5,000, and a crash loses at most the last second, which the team accepted (C). Cache-aside (A), write-through (B) and no cache (D) all send 5,000 writes/s to a database that handles 1,000; A and B also churn the cached count on every like. Write-behind would be the wrong choice for payments, where no "saved" write may ever be lost.

### Mini-design prompt (`defend`-style, id `f12-caching-101-design`)

**Prompt.** "CampusEvents" shows event pages (title, time, room, organiser, RSVP count) for a university of **10,000 students**, and plans to grow to **1,000,000** users across many campuses. When registration for the spring festival opens, the event-details endpoint peaks at **2,000 reads/s**. The database can serve **300 queries/s**. Design the caching: what to cache and under which key, which pattern, the TTL and what happens on an edit, how big the cache must be in MB, what hit ratio you need and what database load you get, and how you protect the hottest event. Then say what changes at 1,000,000 users. Show the arithmetic.

**Numbers (indicative).** 500 active events. The spring festival gets 40% of reads (800/s). The event query takes 20 ms; a cache read takes 1 ms. An event page's data is 2 KB of JSON; budget **4 KB per cached entry** for the key and the cache's own bookkeeping. Organisers make about 50 edits a day, and an edited time must show within seconds. At 1,000,000 users assume 100× the reads (200,000/s at peak) and 50,000 active events.

**Walkthrough answer.**
1. **Without a cache.** 2,000 reads/s on a 300/s database: **6.7×** over. Caching is required, not optional.
2. **Hit ratio needed.** At most 300 queries/s may miss: 1 − 300/2,000 = **85%** minimum. Keeping the database at 70% (210/s) for headroom: 1 − 210/2,000 = **89.5%**, so aim for at least 90%.
3. **What to cache.** The event-details result, keyed `event:{id}`, value = the 2 KB JSON. Leave per-student data (my RSVP status) out of it, so one cached copy serves everyone.
4. **Size.** All 500 events: 500 × 4 KB = 2,000 KB = **2 MB**. That's tiny, so cache every active event and eviction never kicks in.
5. **Pattern, TTL and edits.** Cache-aside: on a miss, query and `set` with TTL **60 s**; on an edit, update the database, then delete `event:{id}`, so the new time shows on the next read (~1 ms later at 800/s). The TTL is the backstop for a missed delete: at worst 60 s stale.
6. **Database load.** With every event cached, misses come only from expiry: at most 500 ÷ 60 ≈ **8.3 queries/s**, plus 50 edits/day (each 1 write + 1 refill, negligible). Hit ratio ≈ 1 − 8.3/2,000 = **99.6%**; the database runs at 8.3/300 ≈ **2.8%**. Average latency ≈ 1 + 20 × 0.004 ≈ **1.1 ms**.
7. **Hot event.** The festival's key expires every 60 s and is deleted on each edit. Each time, 800 × 0.020 = **16** reads miss together, a rate of 800/s on a 300/s database. Use one-request-refills (the other 15 wait ~20 ms), and give TTLs a random 54–66 s so the 500 keys loaded together at launch don't all expire in the same second (≈ 500 ÷ 12 ≈ **42/s** instead of 500 at once).
8. **Cold cache.** If the cache restarts empty, all 2,000 reads/s miss in the first instant. With one-request-refills that's at most 500 queries, one per event, about 500 ÷ 300 ≈ **1.7 s** of a busy database; better, reload the 20 most-read events before sending traffic to a new cache.
9. **At 1,000,000 users.** Size: 50,000 × 4 KB = **200 MB**, still one cache server's memory. Expiry misses at 60 s: 50,000 ÷ 60 ≈ **833/s**, over 300/s, so raise the TTL to **300 s** (≤ 167/s, about 56%): delete-on-edit keeps pages fresh, so the TTL is only the backstop. 200,000 reads/s is more than one cache server should take (≈ 100,000 ops/s, indicative), so split the keys over several cache servers as in F10, and keep the very hottest event in each app server's own memory for a few seconds.

**Self-check rubric.**
- You compared 2,000 reads/s with the 300/s database and turned that into a minimum hit ratio (85%), with headroom (≈ 90%).
- You sized the cache in MB from entries × bytes and noticed everything fits, so eviction isn't the issue here.
- You used cache-aside with delete-on-edit and kept a TTL as a backstop, and you said how stale a page can get.
- You computed the database load from expiry misses and found the hot event's herd (16 queries at 800/s), then fixed it with one-request-refills and jittered TTLs.
- You re-did the numbers at 1,000,000 users and changed the TTL and the number of cache servers because of them.

### Glossary (10 terms; every `<Term>` used in the chapter appears here)

| Term | Plain-English definition |
|---|---|
| Cache | A small, fast copy of data, usually in RAM, kept in front of a slower source so repeat reads skip the slow trip. |
| Cache hit | A read that finds the data in the cache and returns it fast, without touching the database. |
| Cache miss | A read that doesn't find the data in the cache, so it fetches it from the slower source and usually saves a copy. |
| Hit ratio | The share of reads that are hits: hits ÷ all reads, e.g. 80 of 100 = 80%. |
| Cache-aside | The default caching pattern: the app checks the cache, on a miss reads the database and saves a copy; on a write it updates the database and deletes the cached copy. |
| Write-through | A write pattern where every write goes to the database and the cache together, so the cache always holds the latest value written through it. |
| TTL | Time to live: how long, in seconds, a cached copy may be reused before it expires; the same idea as F01's DNS TTL. |
| Invalidation | Removing or replacing a cached copy when the real data changes, so readers stop getting the old value. |
| Eviction | Throwing a key out of a full cache to make room for a new one; LRU picks the key used longest ago. |
| Cache stampede | Many requests missing on the same popular key at the same moment and all querying the database for it; also called a thundering herd. |

---

## Open questions

1. **"The cache holds the C most-read events."** The sandbox assumes the ideal contents for a given size rather than simulating LRU on a request stream. Real LRU gets a little less on traffic this lopsided (and much less on flatter traffic). This keeps every hit ratio exact by hand; card 7's capacity-3 trace teaches LRU itself. Exact LRU numbers and Zipf/Che-style estimates are M03 depth.
2. **Expiry model.** Each cached event costs one refill (or one herd) per TTL. Exact for evenly spaced reads when every event is read more often than once per TTL, which holds here (minimum 2 reads/s vs shortest TTL 10 s). Reads that wait on a protected refill are counted as hits at 1 ms although they wait up to 20 ms; the event text says they wait.
3. **Jitter is taught but not simulated.** Stampede protection models only "one request refills, others wait". Jittered TTLs appear in card 8, the mini-design and Rule of Thumb 3. Adding a "keys loaded together" scenario would need a fifth control.
4. **Peak rate during the refill** is `burst ÷ 0.020 s` on top of average load, a deliberately simple picture. In reality an overloaded database slows down, the refill takes longer, and the herd grows (a feedback loop covered in M03).
5. **Edits are left out of database load** (a few per hour), and staleness follows one edit to the hottest event in the worst case (edit just after a refill). The average case is half the stale reads.
6. **TTL wrapped twice.** F01 wraps `TTL` for DNS; F12 wraps it again with a consistent definition that points back to F01, because staleness is central here. Change to an unwrapped "(F01)" reference if Terms must be unique across chapters.
7. **Indicative figures, from memory.** 1 ms cache reads, 20 ms queries, 500 and 300 queries/s database limits, 4 KB per entry, ≈ 100,000 ops/s per cache server, and every tools-table claim (Redis default `noeviction`-style behaviour, Memcached's 1 MB item limit, Varnish's cookie default, managed-cache pricing and Azure's changing Redis product names) were not verified against sources. The Phil Karlton quote is a widely repeated attribution.
8. **Batch contract.** F13 is expected to reference this chapter for "the feed lives in a cache"; F11 owns KV-store internals, so Redis and Memcached are framed strictly as caches here. Mission 3's 1,025.1/s and 75.0% come from unrounded values (325.14 + 700; 375.067/500).
