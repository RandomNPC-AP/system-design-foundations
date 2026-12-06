---
slug: f23-metrics-tsdb-101
id: F23
title: "Metrics & Time-Series Stores 101"
phase: 2
bridges_to: mastery-14-metrics-tsdb
---

# F23: Metrics & Time-Series Stores 101

Summary line for the chapter header: *Follow one number from a server's memory into a time-series store: counters, gauges and histograms, why every new label value multiplies your series, how a store squeezes 16-byte samples into about 2 bytes, and how 5-minute rollups make a year of history cheap to keep and fast to chart.*

All bytes per sample, RAM per series, node capacities, row sizes and rollup sizes are **indicative** toy constants (stated in Tab 2), chosen so the arithmetic is easy to check by hand. They reuse F08's day of 86,400 s and decimal units (1 KB = 1,000 B). Real stores (Prometheus, InfluxDB, …) differ in every constant.

**Batch scope.** F23 owns (a) **what a metric is**: a sample = name + labels + timestamp + number; counter (only goes up; you look at its rate), gauge (goes up and down), histogram (bucket counts, so a percentile can be estimated later; *what* p99 means is F08's, referenced); a time series = one unique name + label combination. (b) **Cardinality**: series = product of the distinct values of each label, and the explosion when someone adds `user_id` or `request_id` (toy: 5 endpoints × 4 status codes × 20 servers = 400 series; add 10,000 user ids → 4,000,000). (c) **Ingest and storage**: samples/s = series ÷ scrape interval; pull (scrape) vs push; why a general SQL table struggles; what a time-series store does instead (append per series in time order, compress neighbours with delta-of-delta timestamps and XOR values, "Gorilla", ~2 B/sample vs 16 B raw, indicative); retention and downsampling (15 s detail for 15 days, 5-minute rollups for a year) with storage math. (d) **Querying** rates and percentiles over a window at intuition level; an alert is a rule on a query (named only). It does **not** re-teach percentiles or why p99s can't be averaged (F08: referenced), storage-engine internals, LSM trees, compaction or tombstones (F22: referenced in one line each), stream processing, windows or watermarks (F28), dashboards, SLOs, what to alert on, logs and tracing, or overload signals (F32: "what to alert on is F32"; "per-user detail goes to logs and traces, F32"), columnar OLAP stores (F30), or Mastery depth (M14): head block, WAL and compaction pipeline, ingester rings, high-cardinality index structures, series churn, exemplars, recording rules and per-tenant limits are named at most.

### Terms used (wrap the first use in `<Term>`; all 10 are in the glossary)

Metric sample · Label · Time series · Counter · Gauge · Histogram · Cardinality · Scrape · Time-series database · Downsampling

"Metric name", "scrape interval", "ingest rate", "rate", "reset", "bucket edge", "bounded / unbounded label", "series index", "chunk", "delta-of-delta", "XOR", "Gorilla compression", "retention", "rollup", "push", "`up`", "alert rule" and "route template" are explained inline in plain words, not wrapped in `<Term>`, to keep distinct Terms at 10. "Percentile", "p50 / p99", "tail latency" and "fan-out" (F08), "epoch" (F16), "B-tree", "LSM tree", "compaction" and "write amplification" (F22), "index" (F04), "tombstone" (F11), "object storage" (F20), "load balancer" (F03) and "background worker" (F06) are earlier chapters' terms and are used unwrapped with a pointer. Three word clashes are called out in the text: (a) F20's Term **Bucket** is an object-storage container; a histogram's "bucket" is one counting range ("requests that took at most 100 ms"), and card 3 says so. (b) F15's Term **Push notification** goes to a phone; "push" here means an app sending its own metrics to the store, and card 5 says so. (c) F14's Term **Log** is a broker's numbered message list; "logs" in this chapter means F32's request log lines, and it only appears as "logs and traces (F32)".

### Toy setup (used across Learn)

**ClubHub**, F01's school clubs site, now runs on **20** app servers, `web-1` … `web-20`, behind a load balancer (F03). One monitoring server collects numbers from all of them.

| Thing | Value (indicative) |
|---|---|
| Endpoints (route templates) | **5**: `/events`, `/clubs/:id`, `/login`, `/search`, `/posters` |
| Status codes seen | **4**: 200, 404, 500, 503 |
| Metrics per endpoint and status code | **10** series: `http_requests_total` (counter), `http_response_bytes_total` (counter), `http_request_duration_seconds` (histogram: 6 buckets + sum + count = 8) |
| Machine metrics per server | **50** series (CPU, memory, disk, network, …) |
| Scrape interval | every **15 s** |
| One raw sample | **16 B**: 8 B timestamp (milliseconds since the epoch, F16) + 8 B number (a 64-bit float) |

Series per server = 5 × 4 × 10 + 50 = **250**; for 20 servers, **5,000**. The request counter alone is 5 × 4 × 20 = **400** series.

---

## Tab 1: Learn

### Before You Start

1. From F08: p99 is the value only the slowest 1% of requests exceed, found by sorting; and you can't average two servers' p99s to get the p99 of both.
2. From F22: an LSM tree collects writes in RAM and writes them out as sorted files that are never edited; old data leaves only when files are merged or dropped.
3. CS basics and F16: a timestamp is a count of milliseconds since the epoch (8 bytes), a `double` is 8 bytes, and two numbers that are almost equal share most of their bits.

### Everyday Analogy

A school weather station has 3 rooftop sensors, and every minute a student writes down temperature, wind and rain for each one: 3 sensors × 3 measurements = 9 columns in the logbook, each its own running list. Writing "same as last, +0.1" is much shorter than copying out "18.4 °C" again, and after a month the teacher keeps only hourly averages and highs, so the shelf doesn't fill up. If someone decides to log the temperature separately for every student who walks past, there's a new column per student and the logbook explodes. The analogy breaks down on scale: a real store fills millions of "columns" every 15 seconds.

### Why This Exists

**Problem.** "Is `/login` slower than yesterday?" "Which server is running out of memory?" Answering needs numbers from every server every few seconds, kept for months: millions of tiny writes a day that are never changed and are read back as time ranges. A plain SQL table spends about 70 bytes and an index entry on each 16-byte number.

**Fix.** Keep each number as a time series: one list per name + label combination, appended in time order. A time-series database compresses neighbouring samples to about 2 bytes each, keeps recent data close at hand, and turns old detail into 5-minute summaries.

**When not to use it.** Questions about one user or one request ("why was Ana's checkout slow?") belong in logs and traces (F32), not in metric labels.

*(≈ 130 words.)*

### Follow One Request (StepTrace)

Toy setup: ClubHub. One request to `GET /events` on `web-1` at 10:00:10, then the 10:00:15 scrape, then a dashboard five minutes later.

| # | label | detail |
|---|---|---|
| 1 | Count in RAM | `web-1` answers `GET /events` with 200 in **42 ms**. In its own memory, the counter `http_requests_total{endpoint="/events", status="200"}` goes **1,041 → 1,042**, and the latency histogram's "at most 50 ms" bucket (and every larger one) gains 1. Nothing is sent anywhere yet. |
| 2 | Scrape | At 10:00:15 the monitoring server sends `GET http://web-1/metrics`. The reply is a text page with one line per series: **250** lines, about 20 KB. Each line becomes one sample: name + labels, time 10:00:15, value **1,042**. |
| 3 | Find the series | The store adds `server="web-1"` and looks up the full label set in its series index: it is series **#17**, which already exists, so no new memory. It appends `(10:00:15, 1,042)` to the end of #17's current chunk. A label set it had never seen would create a new series (about **4 KB** of RAM). |
| 4 | Compress | The last two timestamps were 09:59:45 and 10:00:00: gaps of 15 s and 15 s, so "same gap as last time" is stored in **1 bit**. The value 1,042 is stored as its difference from 1,030 (only the bits that changed). The sample costs about **2 B** instead of 16. |
| 5 | Query | At 10:05:15 a dashboard asks "requests per second to `/events` over the last 5 minutes": the counter read 1,042 at 10:00:15 and 1,342 at 10:05:15 → (1,342 − 1,042) ÷ 300 s = **1.0 request/s**. An alert rule is the same kind of query run every minute with a threshold; what to alert on is F32. |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **Samples, labels and series**
   - *definition:* A <Term def="One measurement in a metrics system: a metric name, a set of labels, a timestamp and one number, such as http_requests_total{endpoint='/events'} = 1,042 at 10:00:15.">metric sample</Term> is a name, some <Term def="A key=value pair attached to a metric, such as status='500' or server='web-1', so you can filter and group by it; every distinct value creates separate series.">labels</Term>, a timestamp and one number. Each unique name + label combination is one <Term def="All the samples of one exact metric name + label combination, stored as a list of (timestamp, value) pairs in time order.">time series</Term>: a list of (timestamp, value) pairs that only ever grows at the end.
   - *example:* `http_requests_total{server="web-1", endpoint="/events", status="200"}` = 1,042 at 10:00:15. The same name with `status="500"` is a **different** series. On `web-1` alone this one metric is 5 endpoints × 4 status codes = **20** series. One sample is 16 B raw (8 B time + 8 B value); the name and labels (about 60 B) are stored once per series, not with every sample.
   - *gotcha:* A metric is a number, not an event: after counting, the store no longer knows *which* 1,042 requests these were. And changing any label value (a server renamed, a new version tag on each deploy) starts a brand-new series; the old one just stops.

2. **Counters and gauges**
   - *definition:* A <Term def="A metric that only goes up (requests served, bytes sent) and resets to 0 when the process restarts; you look at how fast it rises, its rate, not its value.">counter</Term> only goes up, so you look at its rate: the increase over a window ÷ the window's length. A <Term def="A metric that goes up and down and is read as it is right now, such as memory in use, queue length or temperature.">gauge</Term> goes up and down (memory in use, queue length); you read its value as it is.
   - *example:* Counter 1,042 at 10:00:15 and 1,342 at 10:05:15: 300 ÷ 300 s = **1.0/s**. If `web-1` restarts at 10:03 after reaching 1,200, the counter starts again from 0 and reads 60 at 10:05:15: increase = (1,200 − 1,042) + 60 = **218**, rate **0.73/s**. The query tool treats any drop as a restart. Gauge `memory_used`: 1.2 GB, 1.5 GB, 1.1 GB; you graph those values directly.
   - *gotcha:* The two classic mistakes: graphing a raw counter (a line that only climbs and tells you nothing about traffic) and taking the rate of a gauge (memory going from 1.2 to 1.5 GB is not "0.02 GB per second of memory").

3. **Histograms: count now, estimate p99 later**
   - *definition:* A <Term def="A metric that counts observations into fixed ranges (buckets), such as requests that took at most 50, 100 or 250 ms, plus their sum and count, so percentiles can be estimated later and added up across servers.">histogram</Term> counts each request into fixed ranges called buckets ("took at most 50 ms", "at most 100 ms", …), plus a sum and a count. Each bucket is a counter. (Not F20's storage bucket: here a bucket is one counting range.)
   - *example:* Last 5 minutes on `/events`, 300 requests: at most 25 ms **180** · 50 ms **270** · 100 ms **291** · 250 ms **298** · 1,000 ms **300** · all **300**. p99 is the request at position ⌈0.99 × 300⌉ = **297** (F08's rule): more than 291, at most 298, so it falls between **100 and 250 ms**. Assuming those 7 are evenly spread, 100 + (297 − 291) ÷ (298 − 291) × 150 ≈ **229 ms**.
   - *gotcha:* The answer is only as sharp as the bucket edges: if p99 sits in the 250–1,000 ms bucket, all you know is "somewhere in there", so put edges near your target. One histogram is 6 buckets + sum + count = **8** series per label set. To get the p99 of all 20 servers, add their bucket counts first, then estimate; never average their p99s (F08).

4. **Cardinality: labels multiply**
   - *definition:* <Term def="The number of distinct series a metric has: the product of the number of distinct values of each of its labels, such as 5 endpoints × 4 status codes × 20 servers = 400.">Cardinality</Term> is how many series a metric has: multiply the number of distinct values of each label. A bounded label has a small fixed set of values (status code, endpoint, server); an unbounded one grows with your users or traffic (user id, request id, email, a raw URL like `/clubs/8812`).
   - *example:* `http_requests_total`: 5 endpoints × 4 status codes × 20 servers = **400** series. Add `user_id` with 10,000 active users: 400 × 10,000 = up to **4,000,000** series. At about 4 KB of RAM per series (indicative): **1.6 MB → 16 GB**, for one metric. Scraped every 15 s: 400 ÷ 15 = **26.7** samples/s → **266,667/s**.
   - *gotcha:* Series cost RAM and storage whether or not anyone ever queries them. Label endpoints by route template (`/clubs/:id`, 1 value) rather than raw URL (`/clubs/8812`, one value per club), and put per-user or per-request detail in logs and traces (F32).

5. **Scrape (pull) or push, and the ingest rate**
   - *definition:* To <Term def="When the monitoring server fetches a target's current metric values over HTTP (GET /metrics) every scrape interval, instead of the target sending them; also called pull.">scrape</Term> is to pull: the monitoring server sends `GET /metrics` to every server every scrape interval and stores what comes back. Push is the other way round: the app sends its numbers to a collector (not F15's push notifications; this is your app reporting its own metrics). Either way, the ingest rate is samples/s = series ÷ scrape interval.
   - *example:* 20 servers every 15 s = 20 ÷ 15 = **1.33** scrapes/s, bringing 5,000 ÷ 15 = **333** samples/s. If `web-7` doesn't answer, the store records `up{server="web-7"} = 0`: a free "is it alive" check. A nightly import job that runs for **40 s** can finish between two 60 s scrapes and never be seen; it should push its final counts before it exits.
   - *gotcha:* With push, a dead server just goes quiet, which looks the same as "nothing to report". And after an outage, agents that buffered samples send them all at once. Scraping every 5 s instead of 15 s triples the samples; it doesn't change the number of series.

6. **Why not a normal SQL table?**
   - *definition:* You could store one row per sample: `(series_id, ts, value)`. Every insert is a row with a header plus an index entry (F04), old data is removed with `DELETE`, and the query "web-1's `/events` for the last hour" picks 240 rows out of millions interleaved from 5,000 series.
   - *example:* 5,000 series × 5,760 scrapes a day = **28,800,000** rows/day, 333 inserts/s. At about **70 B** per row including its index entry (indicative), that is 28,800,000 × 70 = **2.02 GB/day**, against **57.6 MB** in a time-series store at 2 B/sample: **35×** more. With F22's B-tree, each insert may also rewrite a 4 KB page.
   - *gotcha:* It *works* at small scale; TimescaleDB is PostgreSQL with time-partitioned tables and compression. The pain grows with series: the `user_id` label from card 4 means 266,667 inserts/s, and dropping last month means deleting 864,000,000 rows one by one (tombstones and clean-up, F11 and F22) instead of deleting a few files.

7. **The time-series database: append and compress**
   - *definition:* A <Term def="A database built for time series: it appends each series' samples in time order, compresses neighbouring samples to a byte or two, and deletes old data by dropping whole time blocks.">time-series database</Term> (TSDB) keeps each series' samples together in time order: the newest chunk in RAM, older chunks written out every couple of hours as files that are never edited (F22's idea of immutable files, cut by time). Gorilla compression (from Facebook's Gorilla paper) stores each timestamp as the change in the gap ("delta-of-delta") and each value XOR'd with the previous one, so only changed bits are kept.
   - *example:* Times 10:00:00, :15, :30, :45 → gaps 15, 15, 15 → changes in gap 0, 0 → **1 bit** each. Values 1,042, 1,042, 1,043: an unchanged value XORs to 0 → **1 bit**; a changed one keeps only the differing bits. Facebook reported about **1.37 B** per sample (indicative); this chapter uses **2 B**: 28,800,000 samples/day × 16 B = **460.8 MB** raw vs × 2 B = **57.6 MB**, 8× smaller.
   - *gotcha:* It works because neighbours are alike: jittery scrape times or a value that jumps randomly every time compress far worse. And you can't change a sample in the middle of a compressed chunk; that's fine because metrics are never edited.

8. **Retention and downsampling**
   - *definition:* Retention is how long you keep samples; old data leaves by deleting whole time blocks, not row by row. <Term def="Replacing old detailed samples with one summary point per longer window (for example min, max, sum and count per 5 minutes), so long time ranges take less space and are faster to chart.">Downsampling</Term> (rollups) replaces old detail with one summary point per window: here, one point per 5 minutes holding min, max, sum and count (about **8 B**, indicative).
   - *example:* One series at 15 s for a year: 5,760 × 365 = 2,102,400 samples × 2 B = **4,204,800 B ≈ 4.2 MB**. Plan: 15 days raw (86,400 × 2 B = 172,800 B) + 5-minute rollups for a year (288 × 365 = 105,120 points × 8 B = 840,960 B) = **1,013,760 B ≈ 1.0 MB**, **4.1×** less. A year-long chart reads **105,120** points instead of **2,102,400** (20× fewer). For ClubHub's 5,000 series: **21.0 GB vs 5.07 GB**.
   - *gotcha:* A 5-minute average hides a 20-second spike, which is why the rollup keeps max and min too. And p99 can't be rebuilt from averaged p99s (F08): roll up a histogram by adding its bucket counts per window.

### Common Beginner Myths

- **Myth: "Labels are free, so add `user_id` and we can slice by anything."** Each distinct value copies every series of that metric: 400 series become up to 4,000,000, and 1.6 MB of RAM becomes 16 GB, spent whether or not anyone ever filters by user.
- **Myth: "Graph `http_requests_total` to see the traffic."** A counter only climbs: 1,000,000 → 1,036,000 over an hour looks like "growth" but is a flat 36,000 ÷ 3,600 = 10 requests/s, and each restart looks like a crash to 0. Graph its rate.
- **Myth: "A 5-minute average shows you the worst moment."** CPU at 30% for 280 s and 100% for 20 s averages (8,400 + 2,000) ÷ 300 = **34.7%**. Keep the max in rollups, and use histograms for latency.
- **Myth: "Scrape more often and you'll catch everything."** Every 5 s instead of 15 s triples the samples (333 → 1,000/s) and the storage (57.6 → 172.8 MB/day), yet a queue-length gauge that spikes for 2 s between scrapes is still invisible. A counter can't miss events: it counts every one, and the interval only sets how finely you see them.

---

## Tab 2: Play

### Concept: "Size ClubHub's metrics store"

You pick how many app servers there are, which extra label goes on every endpoint metric, how often the store scrapes, and how long it keeps detail. The sandbox works out how many series exist, how many samples arrive per second, how much RAM the series index needs, how many bytes a day arrive raw vs compressed, how much disk the retention plan takes, and how many points a year-long chart of one series must read.

The sandbox (plain divs + SVG) shows:
- **Label multiplier strip:** `Servers {S}` × `(5 endpoints × 10 series × {v} label values + 50 machine series)` = `{series} series`, each factor in a box; the `{v}` box is `sky` for `None` / `Status code`, `amber` for `Customer id`, `rose` for `User id`.
- **Pipeline:** `App servers → (scrape every {I} s) → TSDB node → Disk`. The scrape arrow is labelled `{sps} samples/s`. The TSDB box shows two fill bars, `RAM {ramUtil}%` and `Ingest {ingestUtil}%`; a bar over 100% turns `rose` and the box reads `saturated`.
- **Bytes bar:** two horizontal bars, `raw 16 B/sample` and `compressed 2 B/sample`, for one day (widths proportional, divide by `max(rawDay, 1)`).
- **Retention timeline:** one bar for a year: a dense `sky` segment for raw days (15 or 365) and a lighter segment for 5-minute rollups (plan 3), or an empty grey segment labelled `not kept` (plan 1).
- **Metrics row** (6, below) and **Events** (one line per notable thing, saying what happened and why).

One idea: **series = the product of label values, and they set your RAM; series ÷ scrape interval sets your ingest; samples × ~2 B × retention sets your disk; rollups make the year cheap to read.**

### Fixed workload (stated in the sandbox description; all indicative)

- Each app server exports **5** endpoints × **10** series (a request counter, a bytes counter and an 8-series latency histogram) for each value of the extra label, plus **50** machine series. With `None` the endpoint metrics carry no extra label.
- The extra label is added to the endpoint metrics only, one label at a time. The model counts **every combination as present** (the worst case: over a retention window, users reach every server through the load balancer).
- One raw sample is **16 B**; compressed, **2 B**. One 5-minute rollup point (min, max, sum, count) is **8 B**.
- One TSDB node has **32 GB** of RAM for the series index at **4 KB** per active series (so **8,000,000** series), and appends **500,000** samples/s.
- Retention plans: `Raw 15 days`; `Raw 1 year`; `Raw 15 d + 5-min 1 yr` (rollups cover the whole year; the 15 raw days are kept alongside). 1 KB = 1,000 B, 1 GB = 10⁹ B, 1 TB = 10¹² B (F08).

### Controls (4)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| App servers (S) | Slider | 10 to 200, step 10 | 20 | Machines being scraped; each exports 5 endpoints × 10 series per label value + 50 machine series. |
| Extra label | Segmented | `None` / `Status code (4)` / `Customer id (1,000)` / `User id (100,000)` | `None` | A label added to every endpoint metric; each distinct value makes another copy of those series. |
| Scrape interval (I) | Segmented | `5 s` / `15 s` / `60 s` | `15 s` | How often the store fetches every server's metrics; sets samples per second, not series. |
| Retention plan | Segmented | `Raw 15 days` / `Raw 1 year` / `Raw 15 d + 5-min 1 yr` | `Raw 15 d + 5-min 1 yr` | How long full detail is kept, and whether older data survives as 5-minute summaries. |

### Model (pure `simulate()`, no randomness)

Constants (all **indicative**):

```
ENDPOINTS     = 5
EP_SERIES     = 10          // per endpoint per label value: 2 counters + histogram (6 buckets + sum + count)
MACHINE       = 50          // machine series per server
LABEL_VALUES  = { none: 1, status: 4, customer: 1000, user: 100000 }
RAW_B         = 16          // 8 B timestamp + 8 B float
COMP_B        = 2           // Gorilla-style compressed sample (paper: ~1.37 B)
ROLLUP_S      = 300         // 5 minutes
ROLLUP_B      = 8           // one rollup point: min, max, sum, count
SERIES_RAM_B  = 4000        // series index + newest chunk per active series
NODE_RAM_B    = 32e9        // → 8,000,000 series per node
NODE_SAMPLES  = 500000      // samples/s one node appends
DAY_S         = 86400
RAW_DAYS      = { raw15: 15, raw365: 365, rollup: 15 }
YEAR_DAYS     = 365
```

Derived inputs:

```
S    = clamp(round(servers / 10) × 10, 10, 200)
v    = LABEL_VALUES[label] ?? 1                       // unknown → none
I    = [5, 15, 60] includes interval ? interval : 15
plan = ['raw15', 'raw365', 'rollup'] includes p ? p : 'rollup'
```

**1. Series (cardinality)**

```
series = S × (ENDPOINTS × EP_SERIES × v + MACHINE)    // = 50 × S × (v + 1)
extra  = S × ENDPOINTS × EP_SERIES × (v − 1)          // series added by the label; 0 for none
```

**2. Ingest and RAM**

```
sps        = series / I                               // samples per second
ingestUtil = sps / NODE_SAMPLES
ramB       = series × SERIES_RAM_B
ramUtil    = ramB / NODE_RAM_B
nodes      = max(ceil(series / 8,000,000), ceil(sps / NODE_SAMPLES))   // ≥ 1
saturated  = ramUtil > 1 || ingestUtil > 1
```

**3. Bytes per day**

```
samplesDay = series × DAY_S / I
rawDay     = samplesDay × RAW_B
compDay    = samplesDay × COMP_B
```

**4. Storage for the retention plan (compressed)**

```
rawPart  = compDay × RAW_DAYS[plan]
rollPart = plan == 'rollup' ? series × (DAY_S / ROLLUP_S) × YEAR_DAYS × ROLLUP_B : 0   // series × 840,960 B
store    = rawPart + rollPart
rawYear  = compDay × 365                              // for the comparison event
```

**5. A year-long chart of one series**

```
plan raw365: points = 365 × DAY_S / I                 // 6,307,200 · 2,102,400 · 525,600
plan rollup: points = 365 × 288 = 105,120
plan raw15:  no year; show 'only the last 15 days exist ({15 × DAY_S / I} points)'
```

**Clamps and guards:**
- `S` rounded to the step and clamped 10 … 200; label, interval and plan from fixed lists. Every divisor (`I`, `NODE_SAMPLES`, `NODE_RAM_B`, `ROLLUP_S`, 8,000,000, `max(rawDay, 1)`) is a non-zero constant.
- Largest values (S 200, user id, 5 s, raw 1 year): `series` 1,000,010,000; `sps` 200,002,000/s; `ramB` 4.0 × 10¹² B (4.00 TB); `nodes` 401; `rawDay` 2.76 × 10¹⁴ B; `store` 1.26 × 10¹⁶ B (12.6 PB). All ordinary doubles; every displayed number passes `finite()`.
- Formats: counts and rates as whole numbers with commas, round half up (`333/s`, `6,666,733/s`); percentages 1 decimal, and `<0.1%` below 0.1%; bytes in B / KB / MB / GB / TB / PB (powers of 1,000) to **3 significant figures** (`23.0 MB`, `2.03 GB`, `101 TB`); chart points with commas.
- **Saturation labels:** if `ingestUtil > 1`, Ingest reads `{sps}/s · one node appends 500,000/s (saturated)`; if `ramUtil > 1`, Series memory reads `{ramB} needed · one node has 32 GB (saturated)`. Neither ever shows a utilisation above 100%.

### Metrics row (6)

| Metric | Value | Tone |
|---|---|---|
| Active series | `{series} series` + `· +{extra} from the {label} label` (omitted for `None`); hint "{S} servers × (5 × 10 × {v} + 50)" | ok for `None` / `Status code` (bounded, small), warn `Customer id`, bad `User id` (grows with users) |
| Ingest | `{sps}/s · {ingestUtil}% of one node` or the saturated label; hint "{series} series ÷ {I} s" | ok ≤ 70%, warn ≤ 100%, bad saturated |
| Series memory | `{ramB} of 32 GB ({ramUtil}%)` or the saturated label; hint "{series} × 4 KB · nodes needed: {nodes}" | ok ≤ 70%, warn ≤ 100%, bad saturated |
| Bytes per day | `{rawDay} raw → {compDay} compressed (8×)`; hint "{samplesDay} samples × 16 B vs × 2 B" | neutral |
| Stored for the plan | `{store}`; hint `raw {rawPart} + rollups {rollPart}` | neutral |
| Year chart, one series | `{points} points read` or `only the last 15 days exist ({n} points)` | ok ≤ 200,000; warn ≤ 1,000,000 or `Raw 15 days` (no history); bad above 1,000,000 |

### Presets (3)

Each sets all four controls.

| Name | App servers | Extra label | Scrape interval | Retention plan |
|---|---|---|---|---|
| Sensible labels | 20 | Status code (4) | 15 s | Raw 15 d + 5-min 1 yr |
| Someone adds user_id | 20 | User id (100,000) | 15 s | Raw 15 d + 5-min 1 yr |
| Fast scrape, raw for a year | 100 | Status code (4) | 5 s | Raw 1 year |

**1. Sensible labels**

| Quantity | Arithmetic | Value |
|---|---|---|
| Active series | 50 × 20 × (4 + 1) = 5,000; extra 20 × 50 × 3 = 3,000 | **5,000 series · +3,000 from the status code label** (ok) |
| Ingest | 5,000 ÷ 15 = 333.3; ÷ 500,000 = 0.067% | **333/s · <0.1% of one node** (ok) |
| Series memory | 5,000 × 4,000 = 20,000,000 B; ÷ 32 × 10⁹ = 0.0625% | **20.0 MB of 32 GB (<0.1%)** (ok) |
| Bytes per day | 5,000 × 5,760 = 28,800,000 samples; × 16 = 460,800,000; × 2 = 57,600,000 | **461 MB raw → 57.6 MB compressed (8×)** |
| Stored | 57.6 MB × 15 = 864 MB; 5,000 × 840,960 = 4,204,800,000; total 5,068,800,000 B | **5.07 GB** (raw 864 MB + rollups 4.20 GB) |
| Year chart | 365 × 288 | **105,120 points read** (ok) |

**2. Someone adds user_id**

| Quantity | Arithmetic | Value |
|---|---|---|
| Active series | 50 × 20 × 100,001 = 100,001,000; extra 20 × 50 × 99,999 = 99,999,000 | **100,001,000 series · +99,999,000 from the user id label** (bad) |
| Ingest | 100,001,000 ÷ 15 = 6,666,733.3; ÷ 500,000 = 1,333% | **6,666,733/s · one node appends 500,000/s (saturated)** (bad) |
| Series memory | × 4,000 = 400,004,000,000 B (1,250% of 32 GB); nodes max(ceil(12.5001), ceil(13.33)) = 14 | **400 GB needed · one node has 32 GB (saturated)**; hint "nodes needed: 14" (bad) |
| Bytes per day | 100,001,000 × 5,760 = 576,005,760,000 samples; × 16 = 9.216 × 10¹²; × 2 = 1.152 × 10¹² | **9.22 TB raw → 1.15 TB compressed (8×)** |
| Stored | 1.152 TB × 15 = 17,280,172,800,000; 100,001,000 × 840,960 = 84,096,840,960,000; total 101,377,013,760,000 B | **101 TB** (raw 17.3 TB + rollups 84.1 TB) |
| Year chart | | **105,120 points read** (ok: one series is still cheap to chart) |

**3. Fast scrape, raw for a year**

| Quantity | Arithmetic | Value |
|---|---|---|
| Active series | 50 × 100 × 5 = 25,000; extra 100 × 50 × 3 = 15,000 | **25,000 series · +15,000 from the status code label** (ok) |
| Ingest | 25,000 ÷ 5 = 5,000; ÷ 500,000 | **5,000/s · 1.0% of one node** (ok) |
| Series memory | 25,000 × 4,000 = 100,000,000 B; 0.3125% | **100 MB of 32 GB (0.3%)** (ok) |
| Bytes per day | 25,000 × 17,280 = 432,000,000 samples; × 16 = 6,912,000,000; × 2 = 864,000,000 | **6.91 GB raw → 864 MB compressed (8×)** |
| Stored | 864 MB × 365 = 315,360,000,000 B | **315 GB** (raw 315 GB + rollups 0 B) |
| Year chart | 365 × 86,400 ÷ 5 | **6,307,200 points read** (bad) |

Default state (no preset): S 20, `None`, 15 s, rollups → **2,000 series** (no extra label); **133/s · <0.1%**; **8.00 MB of 32 GB (<0.1%)**; 2,000 × 5,760 = 11,520,000 samples → **184 MB raw → 23.0 MB compressed**; stored 23.04 MB × 15 = 345.6 MB + 2,000 × 840,960 = 1,681,920,000 → **2.03 GB** (raw 346 MB + rollups 1.68 GB); **105,120 points read**.

### Try This in 60 Seconds (3 missions)

1. Load **Sensible labels**: **5,000** series, **20.0 MB** of RAM. Switch Extra label to `Customer id (1,000)`: **1,001,000** series, **66,733/s** (13.3%), **4.00 GB** (12.5%), still one node. Switch to `User id (100,000)`: **100,001,000** series, **400 GB** needed (**saturated**, 14 nodes). Back on `Customer id`, drag App servers to 200: **10,010,000** series, **40.0 GB** needed (**saturated**). One label choice moved RAM 20,000×.
2. Load **Sensible labels** and set Scrape interval to `5 s`: ingest **1,000/s**, **173 MB/day** compressed, stored **6.80 GB**. Set it to `60 s`: **83/s**, **14.4 MB/day**, **4.42 GB**. Series memory stays **20.0 MB** throughout: the interval changes samples, not series.
3. Load **Fast scrape, raw for a year**: **315 GB** stored and **6,307,200** points for one year-long chart. Switch Retention plan to `Raw 15 d + 5-min 1 yr`: **34.0 GB** and **105,120** points (60× fewer). Now set Scrape interval to `60 s`: **22.1 GB**; switch back to `Raw 1 year`: **26.3 GB** and **525,600** points. At slow scrapes rollups save little disk (1.2×) but still make the chart 5× cheaper.

Arithmetic for the missions: (1) customer, S 20: 50 × 20 × 1,001 = 1,001,000; ÷ 15 = 66,733.3 (13.35%); × 4,000 = 4,004,000,000 B (12.51%); stored 11,531,520,000 × 15 + 1,001,000 × 840,960 = 172,972,800,000 + 841,800,960,000 = 1.01 TB. User id: as preset 2. Customer, S 200: 50 × 200 × 1,001 = 10,010,000; × 4,000 = 40,040,000,000 B (125.1%); nodes max(ceil(1.25), ceil(1.33)) = 2. (2) 5 s: 5,000 ÷ 5 = 1,000/s; 5,000 × 17,280 × 2 = 172,800,000 B/day; stored 172.8 MB × 15 + 4,204,800,000 = 2,592,000,000 + 4,204,800,000 = 6,796,800,000. 60 s: 83.3/s; 5,000 × 1,440 × 2 = 14,400,000 B/day; 216,000,000 + 4,204,800,000 = 4,420,800,000. (3) rollups at 5 s: 864 MB × 15 = 12,960,000,000 + 25,000 × 840,960 = 21,024,000,000 → 33,984,000,000; 6,307,200 ÷ 105,120 = 60. At 60 s: compDay 25,000 × 1,440 × 2 = 72,000,000; rollups 1,080,000,000 + 21,024,000,000 = 22,104,000,000; raw 1 year 72,000,000 × 365 = 26,280,000,000; 26.28 ÷ 22.10 = 1.19; 525,600 ÷ 105,120 = 5.

### Explain why (events, one line each)

- Always (series): "{S} servers × (5 endpoints × 10 series × {v} + 50 machine series) = {series} series. Each is its own list in the store and holds about 4 KB of RAM while it is active."
- `label = status`: "Status code has 4 values, so every endpoint series splits 4 ways: +{extra} series. A small fixed set of values is a safe label."
- `label = customer`: "Customer id has 1,000 values, so every endpoint series is copied 1,000 times: +{extra} series, 500× the endpoint baseline. Bounded, but ask whether anyone really charts per customer."
- `label = user`: "User id grows with sign-ups: 100,000 values turn {50 × S} endpoint series into {50 × S × 100,000}. RAM and ingest now grow with users, not servers. Per-user detail belongs in logs and traces (F32)."
- `ramUtil > 1`: "The series index needs {ramB}, but one node has 32 GB: the store runs out of memory, restarts and loses its newest samples. You'd need {nodes} nodes, or drop the label."
- `ingestUtil > 1`: "{sps} samples arrive each second, but one node appends about 500,000/s: scrapes fall behind and samples are dropped."
- Not saturated, `max(ramUtil, ingestUtil) > 0.7`: "The node is at {max}% of its {RAM or ingest} limit: a few more servers or one more label value will push it over."
- Always (compression): "{samplesDay} samples a day × 16 B = {rawDay} raw. Stored as small differences from the previous sample (about 2 B each), it is {compDay}: 8× smaller."
- `I = 5`: "Scraping every 5 s gives 3× the samples and storage of 15 s; the number of series, and so the RAM, doesn't change."
- `I = 60`: "One sample a minute: a quarter of the 15 s samples, but a gauge spike shorter than a minute can fall between two scrapes. Counters still count every event."
- `plan = raw15`: "Only 15 days are kept: a 'same week last month' chart has nothing to show, and old data leaves by dropping whole day-blocks."
- `plan = raw365`: "Keeping every {I} s sample for a year stores {store}, and a year-long chart of one series reads {points} points."
- `plan = rollup`: "After 15 days each 5-minute window becomes one point (min, max, sum, count): {rollPart} for the year, and a year-long chart reads 105,120 points instead of {365 × 86,400 ÷ I}."
- `plan = rollup` and `I = 60`: "At 60 s a 5-minute window has only 5 samples, so rollups save little disk ({store} vs {rawYear} raw for a year); their win is the 5× cheaper chart."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. Count with counters and read their rate, snapshot with gauges, time with histograms; never put anything that grows with users or traffic (user id, request id, email, raw URL) in a label.
2. Size it before you ship a label: series = product of label values (summed over metrics), samples/s = series ÷ scrape interval, RAM ≈ series × a few KB, disk ≈ samples × ~2 B × days kept.
3. Keep raw detail for days to weeks and 5-minute rollups (min, max, sum, count, histogram buckets) for the year; questions about one user or one request go to logs and traces (F32).

### Mainstream tools (indicative; from memory, not verified against sources)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| Prometheus (oss) | Pull-based metrics server: scrapes `/metrics`, stores series in its own TSDB on local disk, queried with PromQL, runs alert rules | Counters, gauges, histograms, `rate()`, `up`, histogram-based percentile estimates; one binary to run | One node's RAM and disk; default retention is about 15 days (indicative); a high-cardinality label can run it out of memory; long-term storage needs another system |
| Grafana Mimir / Thanos / VictoriaMetrics (oss) | Scale-out and long-term stores that speak Prometheus's query language, keeping blocks in object storage (F20) | Many nodes, months to years of data; Thanos adds 5-minute and 1-hour downsampling (indicative) | Many moving parts to run; cardinality still costs RAM on every node |
| InfluxDB (oss / managed) | Time-series database that apps and devices push to over HTTP ("line protocol") | Push from devices and short-lived jobs; SQL-like and its own query languages | Older versions struggled with very high series counts (indicative); product versions (1.x / 2.x / 3) differ a lot |
| TimescaleDB (PostgreSQL extension) | PostgreSQL with tables automatically split by time, column compression and continuous aggregates (rollups) | Plain SQL, joins with your other tables, one database to run | Each sample starts as a row; heavy ingest needs tuning and compression policies |
| Amazon CloudWatch / Datadog (managed) | Hosted metrics with agents, dashboards and alerts | Nothing to run; built-in integrations | Billed per custom metric, where each unique name + label combination counts (indicative): cardinality is your bill |
| Graphite (oss) | Older metrics store: dotted names like `clubhub.web1.events.200.count` instead of labels, fixed-size files per series with rollups set per name pattern | Simple; rollups built in from the start | No labels: every combination is spelled out in the name; files are preallocated per series |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-14-metrics-tsdb`

| Plain-English intuition | Mastery term |
|---|---|
| "One column in the logbook per sensor × measurement" | Active series: Σ over metrics of Π label values; RAM = series × bytes per in-memory series |
| "Logging every student who walks past" | High-cardinality labels; per-tenant series limits that drop new series; relabelling at the collector; exemplars linking to traces |
| "Write 'same as last, +0.1'" | Gorilla compression: delta-of-delta timestamps and XOR'd float values, ≈1.3 B/sample |
| "Keep the newest page on the desk, file the rest" | Head block in RAM with a write-ahead log; 2-hour immutable blocks in object storage, compacted and deduplicated |
| "After a month, only hourly averages and highs" | Downsampling tiers (5 m, 1 h) with several aggregates per point; retention = delete whole blocks |
| "Count into buckets, work out p99 later" | Histograms vs summaries; quantiles aggregate only from bucket counts |

What changes at massive scale (`changes`, exactly 3):

1. Recent data lives in RAM on a ring of ingesters hashed by label set, so one bad label raises memory on every ingester at once and they all run out together; limits drop new series at the door.
2. Series churn counts: every restarted pod is a new label value, so a fleet that redeploys hourly holds several times its live series and every long query touches every pod that ever existed.
3. Alert rules become thousands of queries re-run every 15–60 s, and long-range dashboards hit per-query sample limits, so rule evaluation, query sharding and downsampled tiers are sized like any other workload, and the alerting path must not depend on the system it watches.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f23-metrics-tsdb-101-`)

**`f23-metrics-tsdb-101-q1` (scenario).** ClubHub's latency histogram (8 series per label set) covers 5 endpoints on 20 servers: 800 series. To answer "is it slow for *me*?", a developer adds a `user_id` label; 8,000 students are active. The monitoring server, a 32 GB machine at about 4 KB per series, now keeps running out of memory. What is the best fix?
- A. Move the store to a 128 GB machine.
- B. Scrape every 60 s instead of every 15 s.
- C. Remove the `user_id` label, keep the histogram per endpoint and server, and record each request's latency with its user id in request logs or traces. **(correct)**
- D. Keep only 1 day of data instead of 15.
- *Hint:* How many series does the label create, and which of these options changes the number of series?
- *Explanation:* The label multiplies 800 series by 8,000 values: up to 6,400,000 series × 4 KB = 25.6 GB of index RAM, growing with every new student; removing it brings back 800 series (3.2 MB), and per-user questions are answered from per-request logs and traces, which are built to be searched by id (C, F32). A bigger machine (A) buys time only until users grow: at 1,000,000 users the same label is 800,000,000 series, 3.2 TB. A slower scrape (B) cuts samples per second 4×, not series, so RAM is unchanged. Shorter retention (D) shrinks the disk, but every active series still sits in RAM.

**`f23-metrics-tsdb-101-q2` (scenario).** A worker exports a `queue_length` gauge, scraped every 60 s. Students report 10-second stalls when uploads pile up, but the queue graph stays flat at about 5. What is the best change?
- A. Scrape every 1 s instead of every 60 s.
- B. Add counters for items enqueued and finished and a histogram of how long each item waited, and chart their rates and estimated p99. **(correct)**
- C. Average the gauge over 1 hour to smooth out the noise.
- D. Add a `job_id` label to the gauge so each upload gets its own series.
- *Hint:* A gauge is a snapshot at scrape time. What kind of metric sees every single item?
- *Explanation:* Counters and a histogram count *every* item, so a burst that fills and drains the queue between scrapes still shows as a jump in enqueued rate and a slow wait-time p99 (B). Scraping every second (A) multiplies this series' samples 60× and still samples a snapshot; a spike shorter than a second, or between two scrapes, is still missed. A 1-hour average (C) hides a 10-second stall even more completely. A `job_id` label (D) is unbounded: one new series per upload, and it still doesn't measure waiting time.

**`f23-metrics-tsdb-101-q3` (scenario).** A store holds **50,000** series scraped every 15 s, at 2 B per compressed sample. Plan A keeps raw samples for a year. Plan B keeps 15 days raw plus 5-minute rollups (8 B per point) for a year. How much disk does each need?
- A. Plan A ≈ 210 GB; Plan B ≈ 50.7 GB. **(correct)**
- B. Plan A ≈ 1,682 GB; Plan B ≈ 50.7 GB.
- C. Plan A ≈ 210 GB; Plan B ≈ 42.0 GB.
- D. Plan A ≈ 8.64 GB; Plan B ≈ 50.7 GB.
- *Hint:* Per series: 5,760 samples a day. Raw for a year = × 365 × 2 B; rollups = 288 points a day × 365 × 8 B, plus the 15 raw days.
- *Explanation:* Plan A: 50,000 × 5,760 × 365 × 2 B = 210,240,000,000 B ≈ 210 GB. Plan B: 50,000 × (5,760 × 15 × 2 B + 288 × 365 × 8 B) = 50,000 × (172,800 + 840,960) = 50,688,000,000 B ≈ 50.7 GB (A). B uses 16 B raw samples, ignoring compression. C forgets the 15 days of raw data kept alongside the rollups (50,000 × 840,960 = 42.0 GB). D counts raw samples for 15 days, not a year.

**`f23-metrics-tsdb-101-q4` (scenario).** A nightly import job starts at 02:00, runs for about **40 s** and exits. The store scrapes every 60 s, and the job's `rows_imported_total` counter usually never shows up at all. What is the best fix?
- A. Scrape every 5 s so the scraper catches the job while it is running.
- B. Have the job push its final counts (rows imported, duration, success) to a collector just before it exits. **(correct)**
- C. Add a `run_id` label so each night's run is its own series.
- D. Make the job sleep for 2 minutes after finishing so a scrape can find it.
- *Hint:* Pull only works while there is something to pull from. Who knows the final numbers, and when?
- *Explanation:* A short-lived job is the classic case for push: it knows its totals at the end and sends them once, and nothing depends on scrape timing (B). Scraping every 5 s (A) catches it most nights, but the last up-to-5 s of counting is lost when the process exits, and it multiplies samples for every other target too. A `run_id` label (C) adds 365 new series a year and doesn't fix the job not being scraped. Sleeping (D) works until the job crashes before its sleep, exactly the night you need the numbers.

### Mini-design prompt (`defend`-style, id `f23-metrics-tsdb-101-design`)

**Prompt.** "CampusApp" (events, clubs, messages) has **10,000** users today and a plan for **1,000,000**. Design its metrics: which metrics each server exports, which labels you allow and which you refuse, pull or push, the scrape interval and the retention plan. Compute series, samples per second, series RAM and storage per year at both sizes, and explain why per-user latency belongs in logs and traces rather than metrics. Show the arithmetic.

**Numbers (indicative).** **4** app servers today, **100** at 1,000,000 users. **20** endpoints. Per endpoint: a request counter labelled by status class (`2xx`, `4xx`, `5xx`: 3 values) and a latency histogram (10 buckets + sum + count = 12 series, no status label). **100** machine series per server. Scrape every 15 s. Sandbox constants: 2 B per compressed sample, 8 B per 5-minute rollup point, 4 KB of RAM per series, one node = 32 GB and 500,000 samples/s. Each user makes about 20 requests a day; a request log line is about 500 B.

**Walkthrough answer.**
1. **Metrics and allowed labels.** Per server: 20 endpoints × (3 + 12) = 300 endpoint series + 100 machine series = **400**. Allowed labels, all bounded: `server` (4 → 100), `endpoint` as a route template (`/clubs/:id`, never `/clubs/8812`), `status_class` (3), histogram `le` (the bucket edge). Refused: `user_id`, `request_id`, `email`, raw URL, `club_id`: each grows with users or content.
2. **Today.** 4 × 400 = **1,600** series; ingest 1,600 ÷ 15 = **107 samples/s**; RAM 1,600 × 4 KB = **6.4 MB**. One small node is plenty; run **2** identical ones scraping the same servers so a crash doesn't blind you.
3. **At 1,000,000 users.** 100 × 400 = **40,000** series (25× more, because servers grew 25×, not 100× like users); ingest 40,000 ÷ 15 = **2,667/s** (0.5% of a node); RAM **160 MB** (0.5% of 32 GB). Still one node per copy.
4. **Retention.** Per series: 15 days raw (172,800 B) + 5-minute rollups for a year (840,960 B) = **1,013,760 B**. Today: 1,600 × 1,013,760 = **1.62 GB/year**; at 1M users: 40,000 × 1,013,760 = **40.6 GB/year**, × 2 copies = 81.1 GB. Raw for a year would be 40,000 × 4,204,800 = **168 GB** per copy and a year-long chart would read 2,102,400 points per series instead of 105,120. Rollups keep min, max, sum, count and the histogram's bucket counts, so year-long p99 estimates still work.
5. **Pull or push.** Pull: the store scrapes 100 servers every 15 s (6.7 scrapes/s) and `up = 0` flags a dead one within 15 s. As servers come and go, the scraper needs the current server list (service discovery, named only). Nightly jobs and other short-lived work push their final counts before exiting.
6. **Why per-user latency is not a metric.** A `user_id` label on the 300 endpoint series, even counting each user once: 300 × 1,000,000 = **300,000,000** series → 1.2 TB of RAM (**37.5** nodes) and 20,000,000 samples/s (**40** nodes), for a number you'd look at once per support ticket. Instead, log each request with user id, endpoint, status and latency: 1,000,000 × 20 = 20,000,000 lines × 500 B = **10 GB/day**, searchable by user, and traces show where the time went (F32).
7. **Queries and alerts.** Dashboards chart request rate per endpoint (`rate` of the counter), 5xx share, and p99 estimated from summed histogram buckets across servers. An alert is a rule on one of these queries (for example, 5xx share on `/login` above 5% for 5 minutes); what deserves an alert is F32.

**Self-check rubric.**
- You listed counters, gauges and a histogram per endpoint and said why latency is a histogram, not an average.
- You computed series as a product of label values at both sizes and noticed series grow with servers, not users.
- You computed samples/s, series RAM and storage per year with a rollup plan, and compared it to raw for a year.
- You refused unbounded labels by name (user id, request id, raw URL) and showed what one would cost.
- You sent per-user and per-request questions to logs and traces with a size estimate, and chose pull with push for short-lived jobs.

### Glossary (10 terms; every `<Term>` used in the chapter appears here)

| Term | Plain-English definition |
|---|---|
| Metric sample | One measurement in a metrics system: a metric name, a set of labels, a timestamp and one number, such as `http_requests_total{endpoint="/events"}` = 1,042 at 10:00:15. |
| Label | A key=value pair attached to a metric, such as `status="500"` or `server="web-1"`, so you can filter and group by it; every distinct value creates separate series. |
| Time series | All the samples of one exact metric name + label combination, stored as a list of (timestamp, value) pairs in time order. |
| Counter | A metric that only goes up (requests served, bytes sent) and resets to 0 when the process restarts; you look at how fast it rises, its rate, not its value. |
| Gauge | A metric that goes up and down and is read as it is right now, such as memory in use, queue length or temperature. |
| Histogram | A metric that counts observations into fixed ranges (buckets), such as requests that took at most 50, 100 or 250 ms, plus their sum and count, so percentiles can be estimated later and added up across servers. |
| Cardinality | The number of distinct series a metric has: the product of the number of distinct values of each of its labels, such as 5 endpoints × 4 status codes × 20 servers = 400. |
| Scrape | When the monitoring server fetches a target's current metric values over HTTP (`GET /metrics`) every scrape interval, instead of the target sending them; also called pull. |
| Time-series database | A database built for time series: it appends each series' samples in time order, compresses neighbouring samples to a byte or two, and deletes old data by dropping whole time blocks. |
| Downsampling | Replacing old detailed samples with one summary point per longer window (for example min, max, sum and count per 5 minutes), so long time ranges take less space and are faster to chart. |

---

## Open questions

1. **Every combination counted.** The sandbox and card 4 count every label combination as present (100,000 user ids × every endpoint × every server). Real cardinality is lower (a user hits a few servers in a retention window) but still grows with users; the mini-design shows the lower bound "each user once" (300 M series) to make the point without the worst case. The sandbox description should say "up to".
2. **One extra label at a time.** `Customer id` and `User id` replace `Status code` instead of stacking on it, so the control stays one Segmented. Stacking (status × user) would multiply by another 4.
3. **Constants are indicative.** 2 B per compressed sample (Gorilla paper ~1.37 B; M14 uses 1.3 B), 4 KB of RAM per series (M14 uses 8 KB for a replicated head), 8 B per rollup point (M14 stores 5 aggregates), 70 B per SQL row with index entry, and a 32 GB / 500,000 samples/s node. Chosen for hand arithmetic; a builder may show them in the sandbox description verbatim.
4. **Rollups cover the whole year** alongside 15 raw days (no "rollups start at day 16" subtraction), so storage = raw part + a full year of rollups. Stated in the fixed workload; it overstates rollup storage by 15/365 ≈ 4%.
5. **No series churn, no replication, no compaction cost.** Restarted pods creating new series (M14), two copies of the store, and block merging are left out of `simulate()`; the mini-design doubles storage for 2 copies by hand. Bytes per day ignore the series index on disk.
6. **Node capacity is one fixed box.** `nodes` = max of RAM and ingest needs, with no headroom; a real plan stays under ~70% (the warn tone says so). Query cost is shown only as "points read for one year-long chart", not latency.
7. **Histogram interpolation** (card 3, ≈229 ms) assumes requests are spread evenly inside a bucket, as Prometheus's `histogram_quantile` does; F08's tools table already warns that the estimate depends on bucket edges.
8. **Tool facts are from memory.** Prometheus's ~15-day default retention, Thanos's 5 m / 1 h downsampling, InfluxDB's cardinality history and versions, TimescaleDB's continuous aggregates, CloudWatch / Datadog per-metric billing, and Graphite's Whisper rollups are indicative and were not checked against current docs.
9. **Cross-references.** F01 (ClubHub), F03 (load balancer), F04 (index entry per insert), F08 (percentiles, nearest rank, can't average p99s, 86,400 s, decimal units), F11 (tombstones), F14 (Log word clash), F15 (push word clash), F16 (epoch timestamps), F20 (bucket word clash, object storage for blocks), F22 (immutable files, B-tree page writes, compaction) are referenced, not re-taught. F28 owns windows and watermarks; F30 owns columnar OLAP; F32 owns what to alert on, dashboards, SLOs, logs and traces. The analogy (school weather station logbook) does not repeat F01–F22's or F24/F25's.
