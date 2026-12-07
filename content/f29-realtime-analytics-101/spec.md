---
slug: f29-realtime-analytics-101
id: F29
title: "Real-Time Analytics 101"
phase: 2
bridges_to: mastery-20-ad-click-aggregation
---

# F29: Real-Time Analytics 101

Summary line for the chapter header: *Count thousands of clicks a second fast enough to show and bill them within seconds: why one `UPDATE` per click jams a single row, how counting in memory and writing one row per ad per minute fixes it, and how to drop duplicate clicks, split a viral ad across workers, and keep fast approximate numbers apart from the exact count you bill.*

All capacities, duplicate rates, memory sizes, prices and error rates are **indicative** toy constants (stated in Tab 2), chosen so the arithmetic is easy to check by hand. The single-row ceiling (about 1 ms of row lock per `UPDATE`, so about 1,000 updates/s) reuses F18's mini-design. Real databases, stream processors and networks vary widely.

**Batch scope.** F29 owns counting events fast enough to show and bill them within seconds, with **clicks per ad per minute** as the running example. It owns: why `UPDATE ads SET clicks = clicks + 1` on the main database collapses (one hot row, a lock queue: F18's row lock, referenced) and why one database write per event doesn't scale; **pre-aggregation** (count in memory per (ad, minute) on each worker and write one row per minute instead of one per click: 10,000 clicks → 1 row), written as an upsert so a re-run replaces instead of adds; **dedupe by click id** because retries, at-least-once delivery (F14) and double-clicks deliver repeats, with a set of seen ids kept for a stated window and its memory cost; **hot keys** in the counting layer (one viral ad takes 50% of clicks and overloads one worker, F10's hot key) fixed by **salting** into k sub-keys and adding the partial counts back up; **two accuracies** (exact for billing, approximate for dashboards), with **HyperLogLog** at intuition depth (~1% error, ~12 KB instead of millions of ids, indicative); **late clicks** corrected later or caught by a **nightly batch recount** (reconciliation), with the **lambda architecture** named in one card; and **serving** (dashboards read small pre-aggregated tables). It does **not** re-teach windows, event time, watermarks or checkpoints (F28: referenced; this chapter uses "the 12:00 minute" in plain words), Kafka partitions, offsets or consumer groups (F14: referenced), columnar storage or warehouses (F30: named only), end-to-end pipelines, data lakes or multitenancy (F31), metrics or time-series databases (F23), or fraud and bot detection (named only). Mastery depth (two-stage aggregation maths, Count-Min sketch, exactly-once end to end, Kappa replays into a new table, reconciliation pipelines at scale) is **named at most** (M20).

### Terms used (wrap the first use in `<Term>`; all 10 are in the glossary)

Real-time analytics · Hot row · Pre-aggregation · Dedupe window · Key salting · Partial count · Distinct count · HyperLogLog · Reconciliation · Lambda architecture

"Click id", "seen-id set", "upsert", "summary table" (a pre-aggregated table), "late click", "raw click archive", "sub-key", "flush", "approximate" and "nightly recount" are explained inline in plain words, not wrapped in `<Term>`, to keep distinct Terms at 10. "Hot key" (F10), "row lock" and "atomic `UPDATE`" (F18; F18 explained "hot row" inline without wrapping it, so this chapter wraps it), "at-least-once delivery", "partition" and "offset" (F14), "idempotent" (F02, F06), "retry" (F02), "unique constraint" (F19), "peak factor" (F08), "bloom filter" (F22) and "object storage" (F20) are earlier chapters' terms and are used unwrapped with a pointer. Word clashes called out in the text: (a) F23's Term **Counter** is a metric that only goes up; this chapter says "click count" for an ad's number and never wraps "counter". (b) F23's Term **Cardinality** is the number of distinct series; here **Distinct count** is the number of different ids (users) behind some events, and card 6 says the two share the idea "how many different values". (c) F15's Term **Dedupe key** skips a repeated notification; here **Dedupe window** is how long the seen-id set remembers click ids, and card 4 says so. (d) F14's **Partition** is a slice of a topic; this chapter says **worker** for the machine that counts one slice of the ads, and card 5 says clicks reach workers "split by ad id, as F14's partitions are by key".

### Toy setup (used across Learn and Play)

**AdBoard**, a campus ad network, shows promoted posts in student apps and charges advertisers **$0.10 per click** (indicative). There are **1,000** ordinary ads plus ad **#42**, which has just gone viral.

- Each time an ad is **shown**, the server mints a **click id** for that one view (`c-7f3`); a click carries it. A retry, a re-delivery or a double-click on the same view therefore repeats the **same** id.
- **4,000** click events per second arrive at peak; **2%** of them are repeats (indicative).
- **8 workers** count clicks; each can process **1,000** events/s (indicative). Clicks reach a worker by ad id.
- The main database handles **5,000** row writes/s in total, and one row takes at most **1,000** updates/s, because each `UPDATE` holds that row's lock about **1 ms** (F18's mini-design).

---

## Tab 1: Learn

### Before You Start

1. From F18: `UPDATE … SET clicks = clicks + 1` is atomic because it locks the row until `COMMIT`; two updates of the same row wait in line for that lock.
2. From F14 and F10: a queue delivers each message at least once, so a crash or retry can deliver it twice; messages with the same key go to the same partition, and one very popular key (a hot key) overloads the shard or partition that holds it.
3. CS basics: a hash map from key to count (`counts[(ad, minute)] += 1`) and a hash set for "have I seen this id?", plus SQL `GROUP BY ad` with `SUM`.

### Everyday Analogy

On election night every polling station counts its own ballots and phones the centre with **one total per hour**, instead of calling for every single ballot. A ballot posted twice is caught by its serial number, and the giant city-centre station splits its pile across 4 counting tables and adds the 4 tables' totals together. The TV shows a fast estimate tonight; the official certified count, which decides who wins, comes days later. The analogy breaks down on speed: a station phones in once an hour, a click worker writes once a minute.

### Why This Exists

**Problem.** An ad network must show advertisers "clicks per ad per minute" within seconds and bill them exactly. The obvious design, `UPDATE ads SET clicks = clicks + 1` per click, sends thousands of writes a second at the database and piles a viral ad's clicks onto one locked row. Retries add clicks that never happened.

**Fix.** Count in memory on each worker and write one row per ad per minute. Drop repeats by click id, split a viral ad's count across several workers and add the parts back up, and bill from an exact nightly recount while dashboards show fast numbers.

**When not to use it.** At a few clicks a second (a 10,000-user app at 23/s), store each raw click with a unique click id and run `GROUP BY` for the dashboard. One database does it.

*(≈ 145 words.)*

### Follow One Request (StepTrace)

Toy setup: ad #42 gets **10,000** clicks between 12:00:00 and 12:00:59 (about 167/s), all counted on worker 3.

| # | label | detail |
|---|---|---|
| 1 | Click arrives | Click id `c-7f3` for ad **#42** at 12:00:07 reaches **worker 3** (ad #42's worker). Nothing is written to the database yet. |
| 2 | Dedupe check | Worker 3's seen-id set doesn't hold `c-7f3`, so it adds it. The app's retry of the same click arrives 300 ms later: `c-7f3` **is** in the set → dropped. Ad #42 is counted **once**. |
| 3 | Count in memory | `counts[(42, 12:00)]` goes from 9,999 to **10,000** in a hash map in RAM: about a microsecond, no lock, no disk. |
| 4 | Minute ends: 1 row | At 12:01:00 worker 3 writes **one** row, `(ad 42, 12:00) → 10,000`, as an upsert. **10,000 clicks → 1 row**; with `UPDATE` per click it would have been 10,000 row writes. |
| 5 | Dashboard reads | The advertiser's chart of the last hour reads **60** summary rows for ad #42, not the **600,000** raw clicks behind them (60 minutes × 10,000). |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **The job: count fast for two readers**
   - *definition:* <Term def="Turning a stream of events (clicks, views, purchases) into counts and totals that people can see within seconds, rather than in tomorrow's report.">Real-time analytics</Term> turns a stream of events into counts people can see within seconds. AdBoard has two readers: dashboards want "clicks per ad per minute" now, and billing wants "valid clicks per ad per day" exactly.
   - *example:* 4,000 click events/s = **240,000** a minute over 1,001 ads. A dashboard asks "how did ad #42 do in the last hour?"; the invoice asks "how many real clicks did ad #42 get on 6 December?". Same events, different deadlines (seconds vs next morning) and different accuracy (close enough vs to the click).
   - *gotcha:* Trying to serve both readers from one number pulls you two ways: exact and instant at thousands of events a second is the expensive corner. The rest of this chapter separates them.

2. **Why one `UPDATE` per click collapses**
   - *definition:* A <Term def="One database row that receives far more updates than the rest, such as a viral ad's click count; each update holds the row's lock, so the row handles only about 1 / lock time updates per second however big the database is.">hot row</Term> is one row that gets far more updates than the rest. Each `UPDATE` holds that row's lock about **1 ms** (F18), so one row takes at most **1,000** updates/s, whatever the machine.
   - *example:* 4,000 clicks/s with ad #42 at 50%: **2,000** updates/s on one row. 1,000 get through each second and the other 1,000 join the lock queue: **60,000** waiting after a minute, and every click request waits behind them. At 20% (**800**/s) the row is 80% busy: fine until the next spike.
   - *gotcha:* The rest of the database is no better off: 4,000 single-row writes/s is **80%** of its 5,000/s budget, spent on clicks alone. Inserting one raw row per click avoids the lock, but it is still 4,000 writes/s, **345.6 million** rows a day (4,000 × 86,400), and every dashboard refresh must `GROUP BY` millions of them.

3. **Pre-aggregation: count in memory, write once a minute**
   - *definition:* <Term def="Counting events in memory per key and time slot (such as per ad per minute) and writing one total row when the slot ends, instead of one database write per event.">Pre-aggregation</Term> means each worker keeps `counts[(ad, minute)]` in a hash map and, when the minute ends, writes one row per key to a small summary table. Which minute a late or out-of-order click belongs to is F28's topic (windows); here "the 12:00 minute" is enough.
   - *example:* Ad #42: 10,000 clicks in the 12:00 minute → **1** row. All ads: 1,001 rows a minute ÷ 60 = **16.7** writes/s instead of **4,000**/s: about **240×** fewer.
   - *gotcha:* Counts live in RAM until the flush, so a crash loses up to 60 s of them; the worker re-reads those clicks from the log (F14 offsets, F28 checkpoints). Write each row as an upsert, `(42, 12:00) → 10,000`: written twice it is still 10,000, whereas `clicks = clicks + 10,000` twice gives **20,000**. Dashboards are now up to 60 s behind.

4. **Duplicates and the dedupe window**
   - *definition:* Repeats come from app retries after a timeout (F02), at-least-once re-delivery after a crash (F14) and double-clicks on the same ad view. Each worker keeps a seen-id set of the click ids it counted recently; the <Term def="How long a worker remembers click ids it has already counted; a repeat inside the window is dropped, a repeat that arrives later slips through, and memory grows with event rate × window length.">dedupe window</Term> is how long it remembers them (10 minutes here). Not F15's dedupe key, which skips a repeated notification; same idea, applied to counting.
   - *example:* 2% repeats at 4,000/s = **80**/s, **4,800** clicks a minute billed twice: **$480** a minute at $0.10. A 10-minute window holds 4,000 × 600 s = **2,400,000** ids × 40 B (16 B id plus hash-set overhead, indicative) = **96 MB**, 12 MB on each of 8 workers. A 1-hour window: **576 MB**.
   - *gotcha:* A repeat that arrives after the window (a phone that retries 20 minutes later) is counted again; the nightly recount (card 7) catches it. Don't use a bloom filter (F22) for this set if the count is billed: its false "seen" would throw away about 1% of **real** clicks.

5. **A viral ad: split the key, add the parts**
   - *definition:* Clicks reach workers split by ad id, as F14's partitions are by key, so all of a hot key's clicks (F10) land on one worker. <Term def="Splitting one hot key into k sub-keys (42#0 … 42#3) by adding a small random or rotating suffix, so its events spread over several workers or rows; readers add the k results back together.">Key salting</Term> splits ad #42 into k sub-keys (`42#0 … 42#3`); each sub-key's worker writes its own <Term def="One piece of a total, counted by one worker for one sub-key (or one worker's share of a key); the true total is the sum of all the pieces.">partial count</Term>, and readers add them.
   - *example:* 8 workers × 1,000/s. Ad #42 at 50% of 4,000/s = 2,000/s on **one** worker, plus that worker's share of the other ads (2,000 ÷ 8 = 250): **2,250/s**, 225% busy. Salted into 4: each sub-key gets 500/s, busiest worker 500 + 250 = **750/s**. The 12:00 row for #42 is now 2,600 + 2,450 + 2,480 + 2,470 = **10,000**.
   - *gotcha:* Every read of ad #42 now reads k rows (60 → **240** for an hour), and with 8 workers, salting into 16 spreads no further than 8. Salt only the ads you have **measured** as hot. The same trick fixes the hot row in card 2: 4 rows of 500 updates/s each (F18 split a balance row the same way).

6. **Exact vs approximate: counting distinct users**
   - *definition:* Total clicks is easy to count exactly: add numbers. A <Term def="The number of different ids behind a set of events, such as how many different students clicked an ad, as opposed to how many clicks there were; exact distinct counts must remember every id seen.">distinct count</Term> ("how many different students clicked?") must remember every id. A <Term def="A small fixed-size sketch (about 12 KB in Redis) that estimates a distinct count within about 1% (indicative) without storing the ids; sketches from different workers can be merged.">HyperLogLog</Term> estimates it from a fixed ~**12 KB** sketch, within about **1%** (indicative). Same idea as F23's cardinality ("how many different values"), applied to ids.
   - *example:* Ad #42 had **2,000,000** different viewers today. Exact: 2,000,000 × 40 B = **80 MB** for one ad, one day. HyperLogLog: **12 KB**, reporting something like **2,013,000** (0.65% high). For 1,001 ads: about **12 MB** instead of tens of GB.
   - *gotcha:* Approximate numbers are fine on a dashboard and never on an invoice. A HyperLogLog only adds ids: you can merge 8 workers' sketches, but you can't remove one user from it or subtract one sketch from another.

7. **Late clicks and the nightly recount**
   - *definition:* A late click is one that reaches a worker after its minute was written, such as a phone that was offline in a tunnel. <Term def="Comparing the fast streaming totals with an exact batch recount of the same raw events (for example nightly) and using the recount, plus the difference, to correct bills and dashboards.">Reconciliation</Term> recounts the day exactly from the raw click archive (every click kept in object storage, F20) and compares it with the stream's totals.
   - *example:* A click from 12:00:50 arrives at 12:03:10: worker 3 rewrites `(42, 12:00)` from 10,000 to **10,001** (how long to keep a minute open is F28's watermark topic). Overnight, the stream says ad #42 had **5,760,200** clicks; the recount, deduping over the whole day, finds **5,758,900**. The invoice uses **5,758,900**; the gap is 1,300 (0.02%).
   - *gotcha:* You can only recount what you kept: write every raw click to the archive before counting it. If the stream and the recount disagree by more than a small threshold, that is a bug alarm, not something to average away.

8. **Two paths, and small tables for serving**
   - *definition:* The <Term def="A design with two paths over the same events: a fast streaming path for fresh, approximate numbers and a slower batch path that recomputes exact results from the raw data and overrides the fast ones.">lambda architecture</Term> runs a fast streaming path for dashboards and a slow batch path for exact results over the same events. Dashboards read only the small summary tables.
   - *example:* An hour of all ads: **60,060** summary rows (1,001 × 60) vs **14,400,000** raw clicks (4,000 × 3,600). The advertiser's "last hour of ad #42" chart reads **60** rows.
   - *gotcha:* Two paths means the same counting logic written twice, and the two copies drift apart. Many teams run one streaming job and use the batch only as a check and for billing (M20 calls the alternative Kappa).

### Common Beginner Myths

- **Myth: "Clicks time out because the database is too small; buy a bigger one."** The limit is one row's lock, not the machine: at about 1 ms per `UPDATE`, ad #42's row takes about 1,000 updates/s on any hardware. 2,000/s on that row queues 1,000 more every second while the CPU sits mostly idle.
- **Myth: "Pre-aggregating throws data away, so the numbers get worse."** The minute total is exactly the sum of its clicks: 10,000 clicks → one row that says 10,000. The raw clicks are still kept in the archive for the recount; only the dashboard's copy is summarised.
- **Myth: "Every number must be exact or it's wrong."** A dashboard showing 2,013,000 unique viewers instead of 2,000,000 changes no decision, and costs 12 KB instead of 80 MB. Exactness is needed where money moves: the invoice.
- **Myth: "The live count is the bill."** The live count misses clicks later than the open minute and repeats older than the dedupe window. Bills come from the nightly recount (5,758,900 in card 7, not the live 5,760,200).

---

## Tab 2: Play

### Concept: "Count the viral ad"

You pick how many click events arrive per second, how they are counted, how much of the traffic one viral ad takes, and how many sub-keys that ad is split into. The sandbox shows where the load lands: the database, the hottest row, the busiest worker, how many clicks are billed twice, and how many rows a dashboard reads.

The sandbox (plain divs + SVG) shows:
- **Pipeline:** `Click events {E}/s` → (for `UPDATE per click`) straight into a `Database` box with one highlighted row `ad 42`, split into k small rows when k > 1; or (for the two pre-aggregate strategies) into **8 worker boxes** `W1 … W8`, each with a load bar out of 1,000/s, then a thin arrow `{rows} rows/min` into the `Summary table` box.
- **Load bars:** `sky` ≤ 70%, `amber` ≤ 100%, `rose` past 100% with the overflow drawn outside the bar and labelled `saturated`. Workers holding a slice of ad #42 have a `42#i` tag.
- **Dedupe badge** on each worker for `Pre-aggregate + dedupe`: `seen ids · {MB ÷ 8} MB`.
- **Dashboard strip:** `last hour of ad 42: {dashRows} rows read · raw clicks: {rawRows}`.
- **Metrics row** (5, below) and **Events** (one line per notable thing, saying what happened and why).

One idea: **write one row per ad per minute instead of one per click, drop repeats by click id, and split the one hot ad across workers; the database, the busiest worker and the bill each tell you which of the three you skipped.**

### Fixed workload (stated in the sandbox description; all indicative)

- **Ads:** ad **#42** takes the hottest-ad share `h` of all events; the other `1 − h` is spread evenly over **1,000** other ads. Every ad with any share gets at least one click every minute.
- **Repeats:** **2%** of arriving events repeat a click id already seen, and every repeat arrives within 10 minutes of the original. The slider counts **arriving events, repeats included**.
- **Price:** **$0.10** per billed click.
- **Database:** **5,000** row writes/s in total; one row takes at most **1,000** updates/s (about 1 ms of row lock each, F18). `UPDATE per click` does one row write per event and has no dedupe step.
- **Workers (pre-aggregate strategies):** **8**, each processing **1,000** events/s. The 1,000 other ads are split evenly (125 each). Ad #42's k sub-keys are dealt round-robin over the workers, so they reach `min(k, 8)` different workers equally. Each worker writes one row per (key, minute) at the end of each minute.
- **Salting:** only ad #42 is salted. Under `UPDATE per click`, k splits ad #42's row into k rows picked at random.
- **Dedupe (`Pre-aggregate + dedupe`):** each worker keeps the click ids of the last **10 minutes** (600 s), **40 B** per id.
- **Dashboard:** "the last hour of ad #42" reads one summary row per (sub-key, minute).

### Controls (4, each in `ControlField`)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Click events per second (E) | Slider | 1,000 to 20,000, step 1,000 | 4,000 | Events arriving at peak, including the 2% that repeat an earlier click. |
| Strategy | Segmented | `UPDATE per click` / `Pre-aggregate` / `Pre-aggregate + dedupe` | `UPDATE per click` | Write every click to the database, count per ad per minute on 8 workers, or also drop repeated click ids. |
| Hottest ad share (h) | Slider | 0 to 80%, step 10 | 20% | Share of all events that go to ad #42; the rest spread over 1,000 other ads. |
| Salt keys (k) | Segmented | `1` / `4` / `16` | `1` | How many sub-keys (or rows) ad #42 is split into; readers add them back up. |

`ControlField.value` shows `{E}/s`, the strategy name, `{h}%`, and `{k} key(s)`. When h = 0, Salt keys' value reads `no hot ad: salting only adds rows`; the stored value is kept.

### Model (pure `simulate()`, no randomness)

Constants (all **indicative**):

```
W         = 8          // workers
WORKER_CAP= 1000       // events/s per worker
ROW_CAP   = 1000       // updates/s one row can take (1 ms lock, F18)
DB_CAP    = 5000       // row writes/s, whole database
ADS       = 1000       // ads besides #42
DUP       = 0.02       // share of arriving events that are repeats
WINDOW_S  = 600        // dedupe window, 10 minutes
ID_B      = 40         // bytes per remembered click id
CPC       = 0.10       // $ per billed click
SALTS     = [1, 4, 16]
```

Derived inputs:

```
E     = clamp(round(rate / 1000) × 1000, 1000, 20000)
s     ∈ {click, pre, dedupe}                   // anything else → click
hPct  = clamp(round(share / 10) × 10, 0, 80);  h = hPct / 100
k     = SALTS includes salt ? salt : 1
kEff  = hPct > 0 ? k : 1                        // no hot ad → one row, nothing to salt
```

**1. Database writes**

```
click:        dbW = E                                   // one UPDATE per event
pre, dedupe:  rowsMin = ADS + (hPct > 0 ? k : 0)        // 1,000 ads + #42's sub-keys
              dbW = rowsMin / 60
dbUtil = dbW / DB_CAP
```

**2. Hottest row** (`click` only)

```
hotRow  = hPct > 0 ? E × hPct / (100 × k) : E / ADS     // per row of ad #42, or one ordinary ad
rowUtil = hotRow / ROW_CAP
rowQueueMin = max(0, hotRow − ROW_CAP) × 60             // updates added to the lock queue per minute
```

**3. Busiest worker** (`pre`, `dedupe` only)

```
spread  = min(k, W)
hotPart = E × hPct / (100 × spread)                     // ad #42's slice on each of its workers
evenPart= E × (100 − hPct) / (100 × W)                  // each worker's share of the other ads
busy    = hotPart + evenPart                            // (h = 0 → E / W)
other   = evenPart                                      // a worker with no slice of #42
wUtil   = busy / WORKER_CAP
backlogMin = max(0, busy − WORKER_CAP) × 60
```

**4. Duplicates and dedupe memory**

```
click, pre: dupMin = DUP × E × 60;  overBilledMin = dupMin × CPC;  memB = 0
dedupe:     dupMin = 0;              overBilledMin = 0;              memB = E × WINDOW_S × ID_B
memPerWorker = memB / W
```

**5. Dashboard read** (last hour of ad #42)

```
dashRows = 60 × kEff
rawRows  = 3600 × E × hPct / 100                        // raw clicks a GROUP BY would scan
```

**Clamps and guards:**
- `E`, `hPct` and `k` are rounded and clamped to their lists; `s` falls back to `click`. Compute with integer `hPct` and divide last, so `0.5 + 0.0625` shows as `2,250`, not `2,250.0000001`.
- Divisions are by `k ≥ 1`, `spread ≥ 1`, `W = 8`, `60`, `ADS = 1,000` and the capacity constants: never zero.
- Largest values: `dbW = 20,000` (400%), `hotRow = 16,000` (1,600%), `busy = 20,000 × (0.8 + 0.025) = 16,500` (1,650%), `memB = 480,000,000` (480 MB), `dupMin = 24,000`, `overBilledMin = $2,400`, `rawRows = 57,600,000`. All finite; every displayed number passes `finite()`.
- Formats: events/s and rows with commas, 1 decimal under 100 (`16.7/s`); percentages whole; MB 1 decimal under 10, else whole; dollars whole.
- **Saturation labels:** database `{dbW}/s needed · max 5,000/s (saturated, +{(dbW − 5,000) × 60} queued per minute)`; hottest row `{hotRow}/s on one row · max 1,000/s (hot row locked, saturated, +{rowQueueMin} waiting per minute)`; busiest worker `{busy}/s · max 1,000/s (saturated, +{backlogMin} behind per minute)`. Never `Infinity` or a negative backlog.

### Metrics row (5)

| Metric | Value | Tone |
|---|---|---|
| Database writes | click `{dbW}/s of 5,000/s` with hint "one UPDATE per click event"; pre / dedupe `{dbW}/s ({rowsMin} rows/min) of 5,000/s` with hint "one row per ad (or sub-key) per minute"; or the saturated label | ok ≤ 70%, warn ≤ 100%, bad saturated |
| Hottest row | click `{hotRow}/s of 1,000/s · {k} row(s) for ad 42`; pre / dedupe `{kEff} row(s) for ad 42, written once a minute`; or the hot-row label | ok ≤ 70%, warn ≤ 100%, bad saturated; ok for pre / dedupe |
| Busiest worker | click `not used: app servers UPDATE the database directly`; pre / dedupe `{busy}/s of 1,000/s` with hint "{hotPart}/s of ad 42 on {spread} worker(s) + {evenPart}/s of the other ads; a worker without ad 42 carries {other}/s"; or the saturated label | neutral for click; ok ≤ 70%, warn ≤ 100%, bad saturated |
| Counted twice | click / pre `+{dupMin}/min (2% of events) · ${overBilledMin}/min over-billed`; dedupe `0 · seen ids {memB} ({memPerWorker} per worker, 10 min)` | bad when > 0; ok for dedupe (warn when memB > 250 MB) |
| Dashboard read | `{dashRows} rows for ad 42's last hour` with hint "a GROUP BY over raw clicks would scan {rawRows}" | ok ≤ 240, warn above |

### Presets (3)

Each sets all four controls.

| Name | Click events | Strategy | Hottest ad share | Salt keys |
|---|---|---|---|---|
| Viral ad, one UPDATE per click | 4,000 | UPDATE per click | 50% | 1 |
| Pre-aggregate, viral ad unsalted | 4,000 | Pre-aggregate | 50% | 1 |
| Salted and deduped | 4,000 | Pre-aggregate + dedupe | 50% | 16 |

**1. Viral ad, one UPDATE per click**

| Quantity | Arithmetic | Value |
|---|---|---|
| Database writes | 4,000 ÷ 5,000 = 80% | **4,000/s of 5,000/s** (warn) |
| Hottest row | 4,000 × 50 ÷ (100 × 1) = 2,000; (2,000 − 1,000) × 60 = 60,000 | **2,000/s on one row · max 1,000/s (hot row locked, saturated, +60,000 waiting per minute)** (bad) |
| Busiest worker | | **not used: app servers UPDATE the database directly** |
| Counted twice | 0.02 × 4,000 × 60 = 4,800; × $0.10 | **+4,800/min (2% of events) · $480/min over-billed** (bad) |
| Dashboard read | 60 × 1; raw 3,600 × 4,000 × 0.5 = 7,200,000 | **60 rows** (raw 7,200,000) (ok) |

**2. Pre-aggregate, viral ad unsalted**

| Quantity | Arithmetic | Value |
|---|---|---|
| Database writes | rowsMin = 1,000 + 1 = 1,001; 1,001 ÷ 60 = 16.68 | **16.7/s (1,001 rows/min) of 5,000/s** (ok) |
| Hottest row | | **1 row for ad 42, written once a minute** (ok) |
| Busiest worker | hotPart = 4,000 × 50 ÷ 100 = 2,000; evenPart = 4,000 × 50 ÷ 800 = 250; busy 2,250; (2,250 − 1,000) × 60 = 75,000 | **2,250/s · max 1,000/s (saturated, +75,000 behind per minute)** (bad); other workers 250/s |
| Counted twice | as preset 1 | **+4,800/min (2% of events) · $480/min over-billed** (bad) |
| Dashboard read | 60 × 1 | **60 rows** (raw 7,200,000) (ok) |

**3. Salted and deduped**

| Quantity | Arithmetic | Value |
|---|---|---|
| Database writes | rowsMin = 1,000 + 16 = 1,016; 1,016 ÷ 60 = 16.93 | **16.9/s (1,016 rows/min) of 5,000/s** (ok) |
| Hottest row | | **16 rows for ad 42, written once a minute** (ok) |
| Busiest worker | spread = min(16, 8) = 8; hotPart = 2,000 ÷ 8 = 250; evenPart 250; busy 500 | **500/s of 1,000/s** (ok); every worker 500/s |
| Counted twice | memB = 4,000 × 600 × 40 = 96,000,000 B; ÷ 8 = 12 MB | **0 · seen ids 96 MB (12 MB per worker, 10 min)** (ok) |
| Dashboard read | 60 × 16 = 960 | **960 rows** (raw 7,200,000) (warn) |

Default state (no preset): 4,000/s, UPDATE per click, 20%, k 1 → database **4,000/s of 5,000/s** (80%, warn); hottest row 4,000 × 20 ÷ 100 = **800/s of 1,000/s** (80%, warn); busiest worker **not used**; counted twice **+4,800/min · $480/min**; dashboard **60 rows** (raw 3,600 × 4,000 × 0.2 = 2,880,000).

### Try This in 60 Seconds (3 missions)

1. Load **Viral ad, one UPDATE per click**: ad #42's row needs **2,000/s** against a 1,000/s ceiling, **+60,000** waiting per minute. Set Salt keys to `4`: **500/s** per row. Now drag clicks to **6,000**: each row is fine at **750/s**, but the database needs **6,000/s of 5,000** (saturated). Switch to `Pre-aggregate`: **16.7** writes/s, but the busiest worker hits **1,125/s** (saturated); set Salt keys to `16`: **750/s**.
2. Load **Pre-aggregate, viral ad unsalted**: one worker carries **2,250/s** while seven carry **250/s**. Set Salt keys `4`: busiest **750/s**, dashboard **60 → 240** rows. `16`: **500/s**, **960** rows. Push Hottest ad share to **80%**: still **500/s**, because 16 sub-keys over 8 workers already make every worker equal (4,000 ÷ 8). Back to k `1`: **3,300/s**.
3. Load **Salted and deduped**: nothing is billed twice and the seen ids take **96 MB**. Switch to `Pre-aggregate`: **+4,800** clicks a minute billed twice, **$480/min** ($28,800 an hour). Switch back and drag clicks to **20,000**: the seen ids grow to **480 MB**, and every worker needs **2,500/s**: salting spreads load, but 8 × 1,000 = 8,000/s is all the workers can do. You need at least 20.

Arithmetic for the missions: (1) k 4: 4,000 × 50 ÷ 400 = 500. E 6,000: hotRow 6,000 × 50 ÷ 400 = 750; dbW 6,000 > 5,000 → +60,000 queued per minute. Pre-aggregate, k 4: rowsMin 1,004 ÷ 60 = 16.73; hotPart 6,000 × 0.5 ÷ 4 = 750, evenPart 6,000 × 0.5 ÷ 8 = 375, busy 1,125 → +7,500 behind per minute. k 16: 6,000 × 0.5 ÷ 8 + 375 = 375 + 375 = 750. (2) k 4: 2,000 ÷ 4 + 250 = 750; k 16: 2,000 ÷ 8 + 250 = 500; h 80%, k 16: 4,000 × 0.8 ÷ 8 + 4,000 × 0.2 ÷ 8 = 400 + 100 = 500; k 1: 3,200 + 100 = 3,300. (3) 4,800 × $0.10 = $480; × 60 = $28,800. E 20,000: 20,000 × 600 × 40 = 480,000,000 B; busy 20,000 × 0.5 ÷ 8 + 20,000 × 0.5 ÷ 8 = 1,250 + 1,250 = 2,500; 20,000 ÷ 1,000 = 20 workers.

### Explain why (events, one line each)

- click, always: "Every click event is its own UPDATE: {E}/s of the database's 5,000 writes/s, and each one holds its row's lock about 1 ms (F18)."
- click, `hotRow > ROW_CAP`: "Ad 42 gets {hPct}% of {E}/s = {hotRow}/s on each of its {k} row(s). One row takes at most 1,000 updates/s, because each holds the lock about 1 ms, so {hotRow − 1,000}/s join the lock queue: {rowQueueMin} more waiting every minute, and those clicks' requests wait too."
- click, `dbW > DB_CAP`: "{E} single-row writes/s is more than the database's 5,000/s: every write queues, not only ad 42's. Splitting rows doesn't help here; writing fewer rows does (pre-aggregate)."
- click, `k > 1` and `hPct > 0`: "Ad 42's count is split over {k} rows picked at random, so each row takes {hotRow}/s; reading its total means adding {k} rows."
- click, always: "UPDATE per click has no dedupe step: every retried, re-delivered or double-clicked event adds 1 again."
- pre / dedupe, always: "Each worker counts clicks in a hash map per (ad, minute) and writes one row per key when the minute ends: {rowsMin} rows a minute = {dbW}/s instead of {E}/s. Dashboards are up to 60 s behind."
- pre / dedupe, `busy > WORKER_CAP` and `spread < W`: "All of ad 42's {hPct}% lands on {spread} worker(s): the busiest gets {hotPart}/s of ad 42 plus {evenPart}/s of the other ads = {busy}/s, over its 1,000/s, and falls {backlogMin} events further behind every minute while workers without ad 42 carry {other}/s."
- pre / dedupe, `busy > WORKER_CAP` and `spread = W` (or h = 0): "Load is already even, {E} ÷ 8 = {busy}/s per worker, so salting can't help: 8 workers × 1,000/s = 8,000/s in total. Add workers."
- pre / dedupe, `k > 1` and `hPct > 0`: "Ad 42 is salted into {k} sub-keys (42#0 … 42#{k − 1}) on {spread} workers; each writes its own partial count, and the dashboard adds {k} rows per minute back up."
- pre / dedupe, `k = 16`: "There are only 8 workers, so 16 sub-keys land 2 per worker: they spread no further than 8 would, and every read adds 16 rows instead of 8."
- `hPct = 0` and `k > 1`: "No ad is hot, so there is nothing to split: salting would only add rows to read."
- click / pre: "2% of events repeat a click id (app retries, at-least-once re-delivery, double-clicks on one ad view): {dupMin} clicks a minute are counted twice, ${overBilledMin} a minute over-billed at $0.10 a click."
- dedupe: "Each worker remembers the click ids of the last 10 minutes: {E} × 600 = {E × 600} ids × 40 B = {memB} ({memPerWorker} per worker). Repeats inside the window are dropped; one arriving later would be counted and left for the nightly recount."
- dedupe, `memB > 250 MB`: "The seen-id set grows with rate × window: {memB} now. A longer window would catch later repeats but cost proportionally more memory."
- always (`hPct > 0`): "The dashboard reads {dashRows} summary rows for ad 42's last hour, instead of grouping {rawRows} raw clicks."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. Never `UPDATE` one row per event once a key gets more than a few hundred a second: count in memory per (key, minute) and write one row per minute as an upsert, not an increment.
2. Drop repeats by an id minted once per event and size the window (rate × window × ~40 B); salt only keys you've measured as hot, and check the busiest worker = rate × (h ÷ k + (1 − h) ÷ workers).
3. Dashboards get fast, approximate or slightly late numbers; bills come from an exact recount of raw events you kept.

### Mainstream tools (indicative; from memory, not verified against sources)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| Apache Druid / Apache Pinot (oss) | Real-time analytics databases that read events straight from Kafka and can roll them up per key and time as they arrive | Sub-second dashboards that filter and group recent events ("clicks per ad per minute, by country"); approximate distinct counts built in | Many node types to run; Druid's ingest-time rollup keeps only the totals, so keep raw events elsewhere for recounts |
| ClickHouse (oss) | A columnar SQL database (F30) that can pre-aggregate on insert with materialized views into summing tables | Very fast `GROUP BY` over billions of rows on a few machines; ad and product analytics | Totals are merged in the background, so queries must still `SUM`; duplicate removal on insert is limited and eventual |
| Apache Flink (oss) | A stream processor that runs the per-(ad, minute) counting job with state and checkpoints | Keyed counting, dedupe sets and late-click handling across many workers (F28 covers how) | One hot key still lands on one task unless you salt or pre-aggregate; state size grows with the dedupe window |
| Redis (oss) | An in-memory store with atomic counters (`INCRBY`) and HyperLogLog (`PFADD` / `PFCOUNT`, ~12 KB, ~0.81% error) | Live counters and unique-visitor estimates for small apps, in microseconds | An increment retried after a timeout counts twice; one hot key sits on one node; memory is the limit |
| BigQuery `APPROX_COUNT_DISTINCT` (gcp) | An approximate distinct-count function (HyperLogLog-based) in a cloud warehouse | Unique users over billions of rows in seconds, much cheaper than an exact `COUNT(DISTINCT …)` | Approximate by design; fine for reports, not for invoices; queries are billed by bytes scanned |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-20-ad-click-aggregation`

| Plain-English intuition | Mastery term |
|---|---|
| "Each polling station phones in one total per hour" | Two-stage aggregation: local pre-aggregate per node per flush interval + global merge with associative functions (sum, count, HLL) |
| "Catch the ballot posted twice by its serial number" | `click_id` dedup in keyed state with a TTL; state ≈ λ · TTL · ~40 B; duplicates older than the TTL leak into billing |
| "Split the city-centre station across 4 counting tables" | Hot-key skew in keyed partitioning; throughput ceiling c ÷ (h + (1 − h) ÷ N); salting (M01) vs two-stage aggregation |
| "Write the hour's total, don't add to it" | Idempotent upsert keyed `(ad_id, window_start)` vs non-idempotent increment sinks |
| "TV estimate tonight, certified count later" | Reconciliation: stream totals vs a batch recompute over the immutable raw archive; invoices from reconciled totals |
| "A fast path and a slow path" | Lambda vs Kappa: replay from the retained log or archive into a new table, then switch readers atomically |

What changes at massive scale (`changes`, exactly 3):

1. A viral ad is detected, not guessed: hot keys get two-stage aggregation or salting automatically, because one slow partition backs up the whole job and every ad's numbers fall behind.
2. Fixing a counting bug means replaying days of clicks into a new table and switching readers atomically, so the log's retention or a raw archive must cover the oldest bug you might find.
3. Dedupe windows are sized against lost revenue (bots and re-sends can repeat hours later), invalid traffic is filtered before billing, and stream and batch totals are compared on a schedule with an alert threshold.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f29-realtime-analytics-101-`)

**`f29-realtime-analytics-101-q1` (scenario).** A campus food-festival app shows live "taps per food truck". During the festival **3,000** taps/s arrive and one truck gets **50%** of them. Each tap runs `UPDATE trucks SET taps = taps + 1 WHERE id = :truck`, which holds the row's lock about **1 ms**. Taps start timing out, yet the database's CPU sits at **30%**. What is going on?
- A. The database is too small; move it to a machine with twice the cores.
- B. One truck's row gets 1,500 updates/s but a row with a 1 ms lock takes only about 1,000/s, so updates queue for its lock; count in memory and write per minute, or split that row. **(correct)**
- C. `trucks.id` has no index, so every update scans the table.
- D. The isolation level is too weak; switch to Serializable so the updates stop clashing.
- *Hint:* How many updates per second can one row take if each holds its lock for 1 ms?
- *Explanation:* 0.5 × 3,000 = 1,500 updates/s on one row, against about 1 ÷ 0.001 = 1,000/s: 500 more join the lock queue every second, while the CPU has little to do (B). Pre-aggregating turns those 1,500/s into one write a minute; splitting the row into 4 gives 375/s each. More cores (A) don't make one row's lock shorter. `id` is the primary key, already indexed (C, F04). Serializable (D) keeps the same lock and adds rollbacks and retries on the busiest row (F18).

**`f29-realtime-analytics-101-q2` (scenario).** An advertiser shows that your invoice is about **2%** higher than the clicks their own site received. Your counter reads clicks from a queue with at-least-once delivery, and the app retries a click that hasn't been acknowledged within 2 s. Each click carries a click id minted when the ad was shown. What is the best fix?
- A. Count at most one click per (user, ad) per day.
- B. Keep the click ids seen in the last 10 minutes on each worker and drop repeats, and bill from a nightly recount that dedupes over the whole day. **(correct)**
- C. Switch the queue to at-most-once delivery so nothing is delivered twice.
- D. Subtract 2% from every invoice.
- *Hint:* Which option removes exactly the repeated events and nothing else?
- *Explanation:* Retries and re-deliveries repeat the **same** click id, so a seen-id set drops exactly those (B); the nightly recount catches the rare repeat that arrives after 10 minutes. A also drops real clicks: a student who clicks the same ad on two different visits is two billable clicks. C trades over-counting for silently losing clicks whenever a consumer crashes, so you under-bill instead (F14). D is a guess: the repeat rate changes with network quality and crashes, so every invoice would be wrong in a new way.

**`f29-realtime-analytics-101-q3` (scenario).** Click counting runs on **8** workers, each processing **1,500** events/s; clicks reach workers by ad id. A viral ad takes **60%** of **10,000** events/s, and one worker is falling further behind every minute. Which change gets every worker under 1,500/s?
- A. Double to 16 workers.
- B. Salt the viral ad into 8 sub-keys spread over the 8 workers and add the 8 partial counts when reading. **(correct)**
- C. Move the hot worker to a machine twice as fast (3,000/s).
- D. Count only 1 in 10 of the viral ad's clicks and multiply by 10.
- *Hint:* Compute the busiest worker as the hot ad's slice plus its share of everyone else.
- *Explanation:* Today the busiest worker gets 6,000 + 4,000 ÷ 8 = 6,500/s. Salted into 8: 6,000 ÷ 8 + 4,000 ÷ 8 = 750 + 500 = **1,250/s** on every worker (B). 16 workers (A) still put the whole ad on one: 6,000 + 4,000 ÷ 16 = 6,250/s. A 3,000/s machine (C) is still far short of 6,500/s. Sampling (D) does cut the load, but turns the bill for the advertiser who pays the most into an estimate; sampling is only acceptable on a dashboard.

**`f29-realtime-analytics-101-q4` (scenario).** Product wants a dashboard tile: "unique students who clicked each ad today", for **10,000** ads, live. A big ad has up to **2,000,000** different viewers; an exact set needs about 40 B per id. Advertisers are billed per click, not per unique viewer. What do you build?
- A. An exact set of user ids per ad in RAM, so the tile is always exact.
- B. A HyperLogLog per ad (about 12 KB each, around 1% error) for the tile, merged across workers; exact numbers, if ever needed, from the nightly batch. **(correct)**
- C. Show total clicks per ad; unique viewers and clicks are nearly the same.
- D. A HyperLogLog per ad, and also use it to bill advertisers per unique viewer from now on.
- *Hint:* Who reads this number, and does anyone pay by it?
- *Explanation:* A dashboard tolerates about 1%, and 10,000 × 12 KB = 120 MB of sketches covers every ad (B). Exact sets (A) cost 80 MB for one 2,000,000-viewer ad alone, and tens of GB across all ads, every day, for a precision nobody acts on. Clicks (C) count repeats: a student who clicks 5 times is 5 clicks but 1 viewer. Billing (D) must be exact; an estimate that can be 1% off is fine on a tile and not on an invoice.

### Mini-design prompt (`defend`-style, id `f29-realtime-analytics-101-design`)

**Prompt.** "CampusMart" is a student marketplace with **10,000** users today and a plan for **1,000,000**. Sellers pay **$0.05** per click on promoted listings, and see a live dashboard of clicks per listing per minute plus "unique viewers today". Design the counting: when to pre-aggregate, the key and the time slot, how repeats are dropped and the memory that takes, how many workers, how to handle the top listing in a flash sale, how bills stay exact while dashboards stay fast, and what you store. Show the arithmetic.

**Numbers (indicative).** **20** promoted-listing clicks per user per day; peak = 10× the daily average (F08). **2%** of click events are repeats (retries, re-deliveries, double-clicks). In a flash sale the top listing takes **50%** of clicks. Up to **2,000** promoted listings are clicked each minute. Workers process **1,000** events/s each; run them at most about **70%** busy. One database row takes about **1,000** updates/s (F18). Dedupe window **10 minutes**, **40 B** per id. A raw click record is **200 B**. HyperLogLog sketch **12 KB**.

**Walkthrough answer.**
1. **Volumes.** Today: 10,000 × 20 = **200,000** clicks/day ÷ 86,400 = 2.3/s, peak ≈ **23/s**. At 1M: **20,000,000**/day ÷ 86,400 = 231.5/s, peak ≈ **2,315/s**.
2. **Today: keep it simple.** Insert each raw click into PostgreSQL with a unique constraint on `click_id` (F19): repeats fail the insert, so dedupe is free. Dashboards `GROUP BY listing, minute` over 200,000 rows a day. Even the flash-sale listing is 0.5 × 23 = **11.6** updates/s, far under 1,000/s. No stream processor needed.
3. **At 1M: why the simple design breaks.** One `UPDATE` per click would put 0.5 × 2,315 = **1,157.5/s** on the top listing's row: over its 1,000/s ceiling. Raw inserts alone would be 2,315 writes/s and 20,000,000 rows a day for dashboards to group.
4. **Pre-aggregate per (listing, minute).** Workers count in memory and upsert one row per key per minute: at most 2,000 rows a minute = **33.3** writes/s instead of 2,315/s. Upper bound per day: 2,000 × 1,440 = **2,880,000** summary rows (7× fewer than raw clicks), and older days can be rolled up to hourly rows (2,000 × 24 = 48,000/day).
5. **Workers and the hot listing.** 2,315 ÷ (0.7 × 1,000) = 3.3 → **4** workers. Unsalted, the top listing's worker gets 1,157.5 + 1,157.5 ÷ 4 = **1,447/s**: saturated. Salt the top listing into **4** sub-keys: 1,157.5 ÷ 4 + 1,157.5 ÷ 4 = **579/s** (58%) on every worker; its dashboard adds 4 rows per minute. Salt only listings measured as hot.
6. **Dedupe.** 2,315 × 600 s = 1,389,000 ids × 40 B = **55.6 MB** at peak, about **13.9 MB** per worker. Without it: 2% × 20,000,000 = **400,000** clicks a day billed twice = **$20,000/day**.
7. **Exact bills, fast dashboards.** Write every raw click to object storage (F20) before counting: 20,000,000 × 200 B = **4 GB/day**. Each night, recount clicks per listing deduping over the whole day; invoices use the recount, and a stream-vs-recount gap above, say, 0.1% raises an alert. Late clicks inside the open minute update the row (F28 sets how long it stays open); later ones are fixed by the recount.
8. **Unique viewers.** One HyperLogLog per listing per day: 2,000 × 12 KB = **24 MB/day**, about 1% error, merged across the 4 workers. Never billed.

**Self-check rubric.**
- You computed peak click events at both sizes (23/s and 2,315/s) and kept the simple raw-insert design at 10,000 users, with a reason.
- You showed the hot-row problem with numbers (1,157.5/s vs 1,000/s) and pre-aggregated per (listing, minute) with upserts, giving writes/s and rows/day.
- You sized workers with headroom and salted only the hot listing, with busiest-worker arithmetic before (1,447/s) and after (579/s).
- You deduped by a click id minted per view, sized the seen-id memory (55.6 MB), and priced what skipping it costs ($20,000/day).
- You billed from an exact nightly recount over kept raw clicks, and used approximate numbers (HyperLogLog, live counts) only on dashboards.

### Glossary (10 terms; every `<Term>` used in the chapter appears here)

| Term | Plain-English definition |
|---|---|
| Real-time analytics | Turning a stream of events (clicks, views, purchases) into counts and totals that people can see within seconds, rather than in tomorrow's report. |
| Hot row | One database row that receives far more updates than the rest, such as a viral ad's click count; each update holds the row's lock, so the row handles only about 1 / lock time updates per second however big the database is. |
| Pre-aggregation | Counting events in memory per key and time slot (such as per ad per minute) and writing one total row when the slot ends, instead of one database write per event. |
| Dedupe window | How long a worker remembers click ids it has already counted; a repeat inside the window is dropped, a repeat that arrives later slips through, and memory grows with event rate × window length. |
| Key salting | Splitting one hot key into k sub-keys (42#0 … 42#3) by adding a small random or rotating suffix, so its events spread over several workers or rows; readers add the k results back together. |
| Partial count | One piece of a total, counted by one worker for one sub-key (or one worker's share of a key); the true total is the sum of all the pieces. |
| Distinct count | The number of different ids behind a set of events, such as how many different students clicked an ad, as opposed to how many clicks there were; exact distinct counts must remember every id seen. |
| HyperLogLog | A small fixed-size sketch (about 12 KB in Redis) that estimates a distinct count within about 1% (indicative) without storing the ids; sketches from different workers can be merged. |
| Reconciliation | Comparing the fast streaming totals with an exact batch recount of the same raw events (for example nightly) and using the recount, plus the difference, to correct bills and dashboards. |
| Lambda architecture | A design with two paths over the same events: a fast streaming path for fresh, approximate numbers and a slower batch path that recomputes exact results from the raw data and overrides the fast ones. |

---

## Open questions

1. **Four controls, so duplicates are a strategy, not a slider.** The 2% repeat rate and the 10-minute window are fixed constants; dedupe is the third Strategy option rather than its own toggle. `UPDATE per click` has no dedupe option (a per-click lookup against a seen-id table would be a 5th control). A builder wanting a duplicate-rate slider would have to drop Salt keys or Hottest ad share.
2. **Every repeat arrives within 10 minutes.** So `Pre-aggregate + dedupe` shows exactly 0 counted twice. Repeats older than the window (bots, late re-sends) are taught in card 4 and the bridge, not simulated (M20's "Bots outlive the dedup window" preset).
3. **Salting model.** Only ad #42 is salted; sub-keys are dealt round-robin, so they reach `min(k, 8)` distinct workers exactly evenly. Real hashing of sub-keys can collide. Under `UPDATE per click`, k splits the row (F18's "split the dining row"). The summary-row count adds k − 1 rows only for ad #42.
4. **Pre-aggregate hides crash loss and lateness.** The sandbox shows dashboards as "up to 60 s behind" in an event, not as a metric; worker crashes, replays and late clicks are taught in cards 3 and 7 and left to F28 / M20. Rows per minute assume every ad gets at least one click each minute (an upper bound).
5. **Database model is two ceilings.** 5,000 row writes/s in total and 1,000 updates/s per row (1 ms lock, matching F18's mini-design). No CPU, disk or connection-pool model (F06, F22).
6. **HyperLogLog is taught, not simulated.** Card 6 and q4 carry the ~12 KB / ~1% figures (Redis's 0.81% standard error, indicative). Count-Min sketch (approximate top-N) is left to M20 and not named in Learn.
7. **M20 vocabulary.** M20 calls the general fix for a hot ad in a stream "two-stage aggregation" and gives salting one contrast line (salting a counter row belongs to M01). This chapter teaches salting as the beginner fix for both the hot row and the hot worker, and the bridge row names both.
8. **F28 not yet written.** Windows, event time, watermarks, allowed lateness and checkpoints are referenced by name ("F28's topic") and never wrapped as Terms here. If F28 wraps "Window" or "Watermark", keep them unwrapped here with a pointer.
9. **Tool facts are from memory.** Druid's ingest-time rollup, Pinot's Kafka ingestion, ClickHouse's summing materialized views and eventual merges, Flink keyed state, Redis's 12 KB HyperLogLog and 0.81% error, and BigQuery's HLL-based `APPROX_COUNT_DISTINCT` are indicative and were not checked against current docs.
10. **Batch boundaries and cross-references.** F02 (retries), F04 (primary key index, q1), F06 / F02 (idempotent), F08 (peak factor), F10 (hot key), F14 (at-least-once, partitions by key, offsets), F15 (dedupe key contrast), F18 (row lock, atomic `UPDATE`, 1 ms hot-row ceiling, splitting a row), F19 (unique constraint for dedupe at small scale), F20 (raw archive in object storage), F22 (bloom filter caution), F23 (counter and cardinality word clashes), F28 (windows, watermarks, checkpoints), F30 (columnar, named in the tools table) and F31 (pipelines, not touched) are referenced, not re-taught. The analogy (election-night vote counting) does not repeat F01–F28's, F30's class register or F31's recycling service.
