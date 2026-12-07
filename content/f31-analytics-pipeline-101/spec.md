---
slug: f31-analytics-pipeline-101
id: F31
title: "Analytics Pipeline 101"
phase: 2
bridges_to: mastery-22-multitenant-analytics
---

# F31: Analytics Pipeline 101

Summary line for the chapter header: *Follow one tap from a phone to a chart on a customer's dashboard: batch it, check it, buffer it, land it raw in a lake by date and tenant, transform it on a schedule and load it into a warehouse. Then keep 50 customers apart: quotas so one tenant's flood can't delay the rest, a filter the database enforces, a bill per tenant, and re-runs from raw files when a bug is found.*

All event rates, sizes, capacities, schedules, run times, prices and freshness promises are **indicative** toy constants (stated in Tab 2), chosen so the arithmetic is easy to check by hand. Real pipelines vary widely.

**Batch scope.** F31 owns the end-to-end batch analytics path for a product that serves **many customer organisations (tenants) at once**: collect (an app SDK batches events → an ingestion API that stamps `tenant_id` and checks each event's shape) → buffer in a queue (F14, referenced) → land raw files in object storage in folders by date and tenant, a data lake (F20, referenced) → scheduled transform jobs clean and reshape them (ELT; scheduling is F25's) → load into a warehouse (F30, referenced) → dashboards. It owns schema checks at the door, quarantining bad events (F14's dead-letter idea) and schema evolution (a new field must not break old jobs); data freshness as the sum of stage delays; multitenancy: `tenant_id` on every row, the noisy neighbour (one tenant sends 20× its usual volume and slows everyone), per-tenant ingest quotas (the limiter itself is F07's fixed window and F33's algorithms, not re-taught) and fair scheduling of transform jobs (F25's fair share, applied); the isolation choice of shared tables with `tenant_id` vs one schema or database per tenant, with toy costs; cost attribution per tenant by volume; backfill from the raw lake after a transform bug; and row-level security so a tenant never sees another tenant's rows. It does **not** re-teach queue internals, partitions, offsets or lag (F14), object storage, buckets or lifecycle rules (F20), warehouse internals, columnar storage or star schemas (F30: "the warehouse is F30's; here we only feed it"), stream windows or watermarks (F28), real-time click counting, dedupe or HyperLogLog (F29), rate-limiter algorithms (F33), or cron, job tables and leases (F25). Mastery depth (M22) is named at most: pooled / bridged / siloed tenancy, compute reservations and admission control, attribution from measured compute, tenant-aware sharding, cell architecture, erasure across every copy.

### Terms used (wrap the first use in `<Term>`; all 10 are in the glossary)

Tenant · Data lake · ELT · Quarantine · Schema evolution · Data freshness · Noisy neighbour · Ingest quota · Row-level security · Backfill

"Event", "SDK", "ingestion API", "schema check", "raw", "transform job", "dashboard", "ETL", "folder (prefix) by date and tenant", "first-come, first-served", "held back", "fair scheduling", "shared tables", "schema per tenant", "cost attribution", "freshness promise", "deprecation window" and "small files" are explained inline in plain words, not wrapped in `<Term>`, to keep distinct Terms at 10. "Idempotent" (F02, F06), "peak factor" (F08), "message queue", "consumer lag" and "dead-letter queue" (F14), "exponential backoff" (F15), "clock" (F16), "object storage", "bucket", "object key" and "lifecycle rule" (F20), "schema-on-read" (F05), "fixed-window rate limit" and `429 Too Many Requests` (F07), "cardinality" (F23), "cron", "job table" and "fair share" (F25), "data warehouse" and "columnar" (F30, written in parallel), "token bucket" (F33) are earlier or parallel chapters' terms and are used unwrapped with a pointer. Word clash called out once in card 2: lake tools call the date and tenant folders "partitions"; this chapter says **folders** so they aren't confused with F14's Kafka partitions.

### Toy setup (used across Learn)

**TapTrack**, a product-analytics service, collects tap events from three customer apps, its **tenants**: F14's campus bakery (`bakery`), F20's ClubHub (`clubhub`) and F22's StepCount (`stepcount`). Each event is about **500 B** of JSON: `tenant_id`, `event` name, `user_id`, `ts` and a few fields.

| Tenant | Events/day | Share |
|---|---|---|
| bakery | 2,000 | 20% |
| clubhub | 3,000 | 30% |
| stepcount | 5,000 | 50% |
| **Total** | **10,000** (5 MB/day raw) | 100% |

Pipeline (same shape as the sandbox): phones send a batch every **60 s**; the loader writes a lake file every **1 min**; the transform job runs **hourly** and takes **6 min** (it chews through data 10× faster than it arrives, so a run takes one tenth of its schedule); loading into the warehouse takes **1 min**.

---

## Tab 1: Learn

### Before You Start

1. From F14: a queue lets the sender get "saved" in milliseconds while consumers catch up at their own pace, and messages that keep failing are parked in a dead-letter queue.
2. From F20: object storage keeps whole files cheaply under a key like `raw/date=2026-12-06/tenant=bakery/10-01.json`, and the slashes are only characters in the name.
3. From F25 and F07: a scheduled job runs at its next time slot (up to one interval late), and a rate limit counts requests per key and answers `429` above the limit.

### Everyday Analogy

A city recycling service sends lorries round many neighbourhoods on a schedule, tips everything into a big holding yard in bays labelled by date and street, and runs the sorting plant in shifts that send clean materials to the depot; a broken fridge found in a bin is set aside with a tag instead of jamming the conveyor. When one street puts out 20 skips after a festival, the service caps what it collects from that street per round, so every other street still gets its collection on time, and each neighbourhood gets its own monthly report and its own bill. The analogy breaks down on speed and scale: the pipeline's "lorries" run every minute, the yard holds billions of items, and a whole year of them can be sorted again if the plant had a fault.

### Why This Exists

**Problem.** Your product shows 50 customer organisations dashboards built from their users' taps. Writing every tap straight into the database behind those dashboards mixes customers' data, lets one malformed event break a report, and turns one customer's flood into everybody's slowdown. And when a counting bug is found, the original taps are gone.

**Fix.** A pipeline of stages. Phones send batches to an ingestion API that checks each event and stamps its tenant; a queue absorbs bursts; raw files land in cheap object storage by date and tenant; scheduled jobs clean them and load a warehouse; each tenant's dashboard sees only its own rows. Per-tenant quotas stop one tenant filling the pipe, and the raw files let you re-run any day.

**When not to use it.** One app, 10,000 users and a few charts: a nightly SQL query on a read replica is enough.

*(≈ 145 words.)*

### Follow One Request (StepTrace)

Toy setup: TapTrack, hourly schedule. Ana taps "Order cake" in the bakery app at **10:00:12**.

| # | label | detail |
|---|---|---|
| 1 | Phone batches | The SDK keeps Ana's tap with her other taps and sends them every 60 s: at **10:01:00**, one request carries **6** events (**3 KB**) instead of 6 requests. |
| 2 | Check and stamp | The ingestion API reads the app's API key → `tenant_id = bakery`, checks each event's shape: **6** pass, **0** quarantined. It writes them to the queue (F14) and replies `202 Accepted` in about **5 ms**. |
| 3 | Land raw | The loader drains the queue and writes a file every minute: `raw/date=2026-12-06/tenant=bakery/10-01.json` at **10:02:00**. The raw event is now kept, unchanged, for years. |
| 4 | Transform | The hourly job starts at **11:00**, reads every file for 10:00–10:59, drops 0 bad rows and writes `hourly_orders(tenant_id = bakery, hour = 10:00, product = cake, orders = 31)`. It runs **6 min**: done at **11:06**. |
| 5 | Load and show | Loading into the warehouse takes **1 min**. At **11:07** the bakery owner's dashboard shows 31 cakes for 10:00, filtered to `bakery` by the database itself. Ana's tap took **66 min 48 s** to appear. |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **Tenants: many customers, one pipeline**
   - *definition:* A <Term def="One customer organisation that shares your product and pipeline with others (a club, a company); every event and row carries its tenant_id so its data, limits and bill stay separate.">tenant</Term> is one customer organisation using your product alongside others. Every event and every row carries a `tenant_id`, so each tenant's data, limits and bill can be kept apart while they all share one pipeline.
   - *example:* TapTrack's bill is **$50**/month. Split by events (cost attribution): bakery 2,000 ÷ 10,000 = 20% → **$10**, clubhub 30% → **$15**, stepcount 50% → **$25**. That split only works because every row says whose it is.
   - *gotcha:* Take `tenant_id` from the API key the request was sent with, never from the event body: an app that writes `"tenant_id": "clubhub"` into bakery's events would otherwise put rows into another customer's dashboard. And a split by events is rough: a tenant with few events but heavy dashboards costs more than its share (M22 measures compute instead).

2. **Collect, buffer, land: the raw data lake**
   - *definition:* The phone's SDK batches events; an ingestion API checks and stamps them and writes them to a queue (F14), so a burst waits instead of failing; a loader writes the queue's contents as files into a <Term def="Cheap object storage holding raw event files exactly as they arrived, in folders by date and tenant, kept for months or years so any day can be re-read.">data lake</Term>: a bucket (F20) of raw files, in folders by date and tenant, kept unchanged for a long time.
   - *example:* A phone with 30 taps a minute sends **1** request of 15 KB instead of **30**. 10,000 such phones: 10,000 requests/min instead of 300,000. Path `raw/date=2026-12-06/tenant=bakery/10-01.json`: "bakery's events on Dec 6" means reading one folder. Raw size: 10,000 events × 500 B = **5 MB/day**, **1.8 GB/year**.
   - *gotcha:* Lake tools call these date and tenant folders "partitions"; they are not F14's Kafka partitions, so this chapter says folders. One file per tenant per minute is 3 × 1,440 = **4,320** files a day: many small files make later reads slow, so jobs merge them into hourly files (M22 / F30 territory, named only).

3. **ELT: transform on a schedule, load the warehouse**
   - *definition:* <Term def="Extract, Load, Transform: land the raw data first, then clean and reshape it with scheduled jobs; the older ETL transformed before storing, so the raw data was lost.">ELT</Term> means land the raw data first, then transform it. A scheduled job (F25) reads a slice of raw files, drops bad rows, reshapes them into tidy tables keyed by `tenant_id`, and loads them into the warehouse (F30) that dashboards query. The older ETL transformed before storing, so only the cleaned result survived.
   - *example:* The 10:00 hourly run reads bakery's 60 minute-files, about 2,000 ÷ 24 ≈ **83** raw events, and writes **1** row per (tenant, hour, product): `(bakery, 10:00, cake, 31)`. Hourly means **24** runs a day; every 5 minutes means **288**.
   - *gotcha:* The transform is code, and code has bugs. Because ELT keeps the raw events, a bug costs a re-run (card 8); with ETL the original taps are gone and the wrong numbers stay wrong forever.

4. **Schema checks, quarantine and schema evolution**
   - *definition:* The lake is schema-on-read (F05): it stores whatever arrives. So the ingestion API checks each event against its registered shape and sends failures to <Term def="A separate place where events that fail the schema check are parked with the reason, so they never reach dashboards and can be fixed and replayed later.">quarantine</Term>: F14's dead-letter queue, for events. Shapes still change over time; <Term def="Changing the shape of an event over time (adding a field, versioning a renamed one) without breaking jobs and dashboards that still expect the old shape.">schema evolution</Term> is changing them without breaking old jobs.
   - *example:* 1,000 events arrive; 3 fail: no `tenant_id`, `"quantity": "abc"`, event name `ordr_placed`. **997** go on; **3** land in `quarantine/date=2026-12-06/` with a reason each. Bakery v2 adds an optional `coupon_code`: old jobs ignore it, **0** break. Renaming `product` → `item` instead: the old job reads `product` = empty for **100%** of new events, and every chart says "unknown product".
   - *gotcha:* Add optional fields freely; never rename or remove one in place. Add the new name, send both for a deprecation window (say 30 days), then version the event (`order_placed.v2`). And watch quarantine: a parked event nobody fixes and replays is data loss with extra steps (F14).

5. **Data freshness is the sum of the stages**
   - *definition:* <Term def="How old the newest data on a dashboard can be: the sum of every stage's wait, from the tap on the phone to the chart.">Data freshness</Term> is how old the newest data on a dashboard can be. Add every stage's wait: SDK batch + lake file + waiting for the next transform run + the run itself + the load.
   - *example:* Hourly: worst = 1 + 1 + 60 + 6 + 1 = **69 min**; typical (half of each wait) = 0.5 + 0.5 + 30 + 6 + 1 = **38 min**. Every 5 min: worst 1 + 1 + 5 + 0.5 + 1 = **8.5 min**, typical **5 min**. Daily: worst **26 h 27 min**. The schedule dominates every time.
   - *gotcha:* A dashboard that refreshes every 10 s still shows data up to 69 minutes old on an hourly schedule. Faster schedules cost real money (288 runs a day instead of 24, and more small files), so set the schedule from what the tenant needs: a monthly report doesn't need 5-minute runs.

6. **The noisy neighbour, quotas and fair scheduling**
   - *definition:* A shared pipeline is first-come, first-served, so a <Term def="One tenant whose sudden heavy use of shared machinery (a pipeline, a warehouse) makes every other tenant slower.">noisy neighbour</Term>, one tenant suddenly sending far more than usual, makes everyone else wait behind its events. An <Term def="A per-tenant ceiling on events per second accepted by the ingestion API; anything above it is refused with 429 and retried later, so one tenant's flood can't fill the shared pipeline.">ingest quota</Term> caps each tenant's events per second at the door (F07's limit per key; the limiter's algorithm is F33's).
   - *example:* Sandbox numbers: 50 tenants × 20 events/s = 1,000/s into a pipeline that lands 1,200/s. One tenant floods at 20× = 400/s for an hour: 1,380/s, so 180/s pile up → **648,000** events by the end, and a quiet tenant's event waits 648,000 ÷ 1,200 = **540 s** behind them. A quota of 100/s each: the pipeline takes 1,080/s, nobody waits, and the flooding tenant's extra 300/s are held on its users' phones and sent later.
   - *gotcha:* The same idea applies to transform jobs. If a tenant's own heavy job (50 min) runs first, two small tenants' 2-minute jobs finish at 52 and 54 min; taking turns per tenant (F25's fair share) finishes them at 2 and 4 min and the big one at 54. Tell tenants their quota, or a `429` looks like an outage to them.

7. **Isolation: shared tables or a database each, and row-level security**
   - *definition:* Shared tables put every tenant in the same tables with a `tenant_id` column: cheap, one job run serves everyone. A schema (or database) per tenant gives each its own copy: strong walls, but every job and every change runs once per tenant. With shared tables, <Term def="A database rule attached to a table that adds a filter like tenant_id = the logged-in tenant to every query automatically, so a forgotten WHERE can't show another tenant's rows.">row-level security</Term> makes the database add `tenant_id = the logged-in tenant` to every query.
   - *example:* 50 tenants, 20 tables, hourly runs, 1 min start-up per run (indicative). Shared: **24** runs and **24 min** of start-up a day, 20 tables. Per tenant: 50 × 24 = **1,200** runs, **20 h** of start-up a day, and **1,000** tables to change when a column is added. With row-level security, bakery's login running `SELECT count(*) FROM hourly_orders` sees its **24** rows, not all **72**.
   - *gotcha:* Filtering in the dashboard code is not enough: one forgotten `WHERE` in one support query shows a customer everyone's rows. Put the rule in the database. Keep a separate database for the one tenant that pays for it or is legally required to (M22 calls these pooled vs siloed).

8. **Backfill: re-run from the raw lake**
   - *definition:* A <Term def="Re-running a fixed transform over old raw data (say the last 10 days) and overwriting the results, to repair numbers a bug got wrong.">backfill</Term> re-runs a fixed transform over old raw files and overwrites the results it got wrong. It only works because the lake kept the raw events (card 3).
   - *example:* On day 10 you learn the hourly job counted cancelled orders as orders for the last **7** days. Fix the code, then re-run 7 × 24 = **168** hourly runs at 6 min each = 1,008 min, **16.8 h** one at a time, or **4.2 h** with 4 workers. Each run replaces its hour's rows (`date = …, hour = …`), so a run that is retried doesn't double-count (idempotent, F02).
   - *gotcha:* Run backfills in their own lane with capped workers; in the same first-come line, 16.8 h of old work sits in front of every tenant's live runs. And raw retention bounds what you can fix: if raw files are deleted after 30 days, a 40-day-old bug can't be repaired.

### Common Beginner Myths

- **Myth: "The dashboard refreshes every 10 seconds, so it's live."** The refresh only re-reads the warehouse. With an hourly transform the newest data is up to **69 min** old however often the page refreshes; to promise 15 minutes, change the schedule, not the page.
- **Myth: "A tenant that floods the pipeline only slows itself down."** In a shared first-come line everyone waits behind its events: one tenant at 20× for an hour adds **9 min** to all 49 others (Play). A per-tenant quota moves the wait onto the tenant that caused it.
- **Myth: "Every query filters by `tenant_id`, so tenants can't see each other's data."** Every query *you remembered to write that way*. One support query or new chart without the `WHERE` leaks all 50 tenants' rows. Row-level security adds the filter inside the database, for every query.
- **Myth: "Renaming a field is the app team's business; the pipeline just stores what it gets."** The lake stores it, but every transform and chart still reads the old name and quietly gets empty values. Add the new field, send both for a deprecation window, then retire the old one.

---

## Tab 2: Play

### Concept: "Festival night in a shared pipeline"

You set how hard one tenant floods the shared pipeline, whether each tenant has an ingest quota, how often the transform job runs, and whether events are checked at the door. The sandbox shows how full the pipeline is, how long quiet tenants wait behind the flood, what the flooding tenant pays when it is capped, how fresh dashboards are against the promise for that schedule, how many bad events reach charts, and how big the raw lake and each tenant's bill are.

The sandbox (plain divs + SVG) shows:
- **Tenants column:** 50 small dots (5 rows of 10), one labelled `noisy · {m}×` and coloured `amber` when m > 1; the other 49 `sky`, labelled `quiet · 20/s`.
- **Pipeline strip:** `Ingestion API` (a gate icon with `quota 100/s` when on, `no quota` when off) → `Queue` with a horizontal backlog bar (`rose` past capacity, labelled `{Bk} waiting`) → `Raw lake` (`{GB} GB/day`) → `Transform` (`every {S}`) → `Warehouse` → `Dashboards`. A side branch from the ingestion API goes to `Quarantine` (`{bad}/day`) when the schema check is on; when off, a `rose` dashed arrow labelled `bad events` runs straight on to `Dashboards`.
- **Freshness bar:** stacked segments `collect & land 2 min · wait for run {S} · run {S/10} · load 1 min · flood +{extra}` against a dashed marker `promise {P}`.
- **Metrics row** (6, below) and **Events** (one line per notable thing, saying what happened and why).

One idea: **a shared pipeline is one first-come line: without a per-tenant quota, one tenant's flood is everyone's delay, and freshness is the sum of the stages, set mostly by the transform schedule.**

### Fixed workload (stated in the sandbox description; all indicative)

- **Tenants:** **50**, each sending **20** events/s normally: **1,000** events/s in total, **86,400,000** a day. Events are **500 B**.
- **Pipeline capacity:** the ingestion API, queue consumers and lake loader together land **1,200** events/s; everything past that waits in the queue, first come, first served.
- **The flood:** one tenant (the noisy one) sends **m × 20** events/s for **1 hour** (a festival), then returns to 20/s. All its events eventually arrive: throttled ones are kept on users' phones by the SDK and retried with backoff (F15).
- **Quota (when on):** **100** events/s per tenant (5× usual). Above it, the ingestion API answers `429`; after the flood the noisy tenant can send its held-back events with its spare quota of 100 − 20 = **80**/s.
- **Bad events:** **0.1%** of events are malformed (no `tenant_id`, wrong types, unknown names).
- **Freshness stages:** SDK batch 1 min + lake file 1 min (worst 2, typical 1) + wait for the next transform run (worst S, typical S ÷ 2) + transform run S ÷ 10 + load 1 min. The run time doesn't grow with the flood (stated simplification).
- **Freshness promise** per schedule: every 5 min → **15 min**; hourly → **90 min**; daily → **30 h**.
- **Cost:** **$1.00 per million events** through the whole pipeline (indicative), split by each tenant's events.

### Controls (4, each in `ControlField`)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Noisy tenant spike (m) | Slider | 1 to 20, step 1 | 1 | How many times its usual 20 events/s one tenant sends during a 1-hour festival flood. |
| Per-tenant quota | Toggle | on / off | off | Cap every tenant at 100 events/s at the door; extra events wait on users' phones. |
| Transform schedule | Segmented | `Every 5 min` / `Hourly` / `Daily` | `Hourly` | How often the job that cleans raw events and loads the warehouse runs. |
| Schema check at the door | Toggle | on / off | on | Check each event's shape and quarantine the ones that fail, instead of passing them on. |

`ControlField.value` shows `{m}×`, `on · 100/s each` / `off`, the schedule label, and `on` / `off`.

### Model (pure `simulate()`, no randomness)

Constants (all **indicative**):

```
TENANTS    = 50
BASE       = 20            // events/s per tenant, normal
CAP        = 1200          // events/s the shared pipeline lands
SPIKE_S    = 3600          // the flood lasts 1 hour
QUOTA      = 100           // events/s per tenant when the quota is on
EVENT_B    = 500           // bytes per event
BAD_RATE   = 0.001         // share of events that are malformed
USD_PER_M  = 1.00          // $ per million events, whole pipeline
DAY_S      = 86400
COLLECT_W  = 2;  COLLECT_A = 1     // min: SDK batch 1 + lake file 1 (worst / typical)
LOAD_MIN   = 1
RUN_FRAC   = 0.1           // a run takes one tenth of its schedule
SCHEDULES  = { '5m': 5, '1h': 60, '24h': 1440 }          // minutes
PROMISE    = { 5: 15, 60: 90, 1440: 1800 }               // minutes
```

Derived inputs:

```
m      = clamp(round(spike), 1, 20)
quota  = boolean
S      = SCHEDULES[schedule] ?? 60
check  = boolean
```

**1. Ingest load and the flood**

```
noisy      = BASE × m                          // 20 … 400 events/s
quiet      = BASE × (TENANTS − 1)              // 980
admitted   = quota ? min(noisy, QUOTA) : noisy
inRate     = quiet + admitted
loadPct    = inRate / CAP × 100
excess     = max(0, inRate − CAP)              // events/s that pile up
backlog    = excess × SPIKE_S                  // events waiting when the flood ends
extraS     = backlog / CAP                     // a quiet event arriving then waits this long
drainS     = backlog / (CAP − TENANTS × BASE)  // ÷ 200: time to clear after the flood
saturated  = inRate > CAP                      // from m ≥ 12 with no quota
```

With no quota these simplify to `excess = 20 × (m − 11)` for m ≥ 12, extra delay = **(m − 11) min**, drain = **6 × (m − 11) min**.

**2. Quota: who pays**

```
heldRate   = quota ? max(0, noisy − QUOTA) : 0          // events/s refused with 429
held       = heldRate × SPIKE_S                          // kept on phones, retried later
catchS     = held / (QUOTA − BASE)                       // ÷ 80: noisy tenant's catch-up
```

With the quota these are `held = 72,000 × (m − 5)` for m ≥ 6 and catch-up = **15 × (m − 5) min**. With the quota on, `inRate ≤ 980 + 100 = 1,080 < 1,200`, so it never saturates.

**3. Freshness (minutes)**

```
runMin     = S × RUN_FRAC
baseWorst  = COLLECT_W + S + runMin + LOAD_MIN           // 8.5 · 69 · 1,587
typical    = COLLECT_A + S / 2 + runMin + LOAD_MIN       // 5 · 38 · 866
quietWorst = baseWorst + extraS / 60
promise    = PROMISE[S]
```

**4. Bad events, lake and bill (per day)**

```
daily      = TENANTS × BASE × DAY_S + (noisy − BASE) × SPIKE_S      // all events arrive eventually
noisyDaily = BASE × DAY_S + (noisy − BASE) × SPIKE_S
quietDaily = BASE × DAY_S                                            // 1,728,000
bad        = daily × BAD_RATE
quarantined = check ? bad : 0;   reachDash = check ? 0 : bad
lakeGB     = daily × EVENT_B / 1e9
billUSD    = daily / 1e6 × USD_PER_M
noisyUSD   = noisyDaily / 1e6 × USD_PER_M;   quietUSD = quietDaily / 1e6 × USD_PER_M   // $1.73
noisyShare = noisyDaily / daily × 100
```

**Formatting.** `fmtDur(min)`: round to 0.1; under 60 → `{x} min` with 1 decimal (`8.5 min`, `9.0 min`); otherwise `{h} h {r} min` with `r` whole when it is whole, else 1 decimal (`1 h 9 min`, `26 h 27 min`). Seconds are converted to minutes first. Percentages 1 decimal (load) or 2 decimals (share); GB 1 decimal; dollars 2 decimals; counts with commas.

**Clamps and guards:**
- `m` rounded and clamped 1 … 20; `S` from a fixed map with fallback 60; both toggles are booleans.
- Every divisor is a non-zero constant: `CAP` 1,200, `CAP − TENANTS × BASE` = 200, `QUOTA − BASE` = 80, `daily` ≥ 86,400,000. No `NaN` or `Infinity` is possible.
- Largest values: `loadPct` = 1,380 ÷ 1,200 = **115.0%**; `backlog` = **648,000**; `extraS` = **540 s**; `drainS` = **3,240 s**; `held` = **1,080,000**; `catchS` = **13,500 s**; `quietWorst` = 1,587 + 9 = **1,596 min**. Every displayed number passes `finite()`.
- **Saturation label:** when `saturated`, Ingest load reads `{loadPct}% of capacity · backlog grows {excess} events/s (saturated)`.

### Metrics row (6)

| Metric | Value | Tone |
|---|---|---|
| Ingest load | `{inRate} of 1,200 events/s ({loadPct}%)`, or the saturation label | ok ≤ 85%, warn ≤ 100%, bad saturated |
| Quiet tenants' extra wait | `0 min · no backlog`, or `{fmtDur(extraS)} · backlog {backlog} · clears {fmtDur(drainS)} after the flood` | ok 0, bad > 0 |
| Noisy tenant held back | quota off: `0 · no quota`; on and `held = 0`: `0 · under its quota`; on: `{held} events held on phones · caught up {fmtDur(catchS)} after the flood` | neutral; warn when held > 0 |
| Freshness (quiet tenant) | `worst {fmtDur(quietWorst)} · typical {fmtDur(typical)} · promise {fmtDur(promise)}`, hint "{COLLECT_W} collect & land + {S} wait + {runMin} run + {LOAD_MIN} load{ + flood extra}" | ok ≤ promise with no extra, warn ≤ promise with extra > 0, bad > promise |
| Bad events | check on: `{bad}/day quarantined · 0 reach dashboards`; off: `{bad}/day reach dashboards` | ok on, bad off |
| Raw lake and bill | `{lakeGB} GB/day · ${billUSD}/day · noisy tenant {noisyShare}% (${noisyUSD}) vs ${quietUSD} per quiet tenant` | neutral |

### Presets (3)

Each sets all four controls.

| Name | Spike | Quota | Schedule | Schema check |
|---|---|---|---|---|
| Festival flood, no quota | 20 | off | Every 5 min | on |
| Festival flood with quotas | 20 | on | Every 5 min | on |
| Nightly batch, no schema check | 1 | off | Daily | off |

**1. Festival flood, no quota**

| Quantity | Arithmetic | Value |
|---|---|---|
| Ingest load | 980 + 20 × 20 = 1,380; 1,380 ÷ 1,200 = 1.15; excess 180 | **115.0% of capacity · backlog grows 180 events/s (saturated)** (bad) |
| Quiet tenants' extra wait | 180 × 3,600 = 648,000; 648,000 ÷ 1,200 = 540 s; 648,000 ÷ 200 = 3,240 s | **9.0 min · backlog 648,000 · clears 54.0 min after the flood** (bad) |
| Noisy tenant held back | | **0 · no quota** |
| Freshness | 2 + 5 + 0.5 + 1 = 8.5; + 9.0 = 17.5 > 15; typical 1 + 2.5 + 0.5 + 1 = 5 | **worst 17.5 min · typical 5.0 min · promise 15.0 min** (bad) |
| Bad events | daily = 86,400,000 + 380 × 3,600 = 87,768,000; × 0.001 | **87,768/day quarantined · 0 reach dashboards** (ok) |
| Raw lake and bill | 87,768,000 × 500 B = 43.884 GB; $87.768; noisy 1,728,000 + 1,368,000 = 3,096,000 → 3.53% | **43.9 GB/day · $87.77/day · noisy tenant 3.53% ($3.10) vs $1.73 per quiet tenant** |

**2. Festival flood with quotas**

| Quantity | Arithmetic | Value |
|---|---|---|
| Ingest load | 980 + min(400, 100) = 1,080; 1,080 ÷ 1,200 = 0.9 | **1,080 of 1,200 events/s (90.0%)** (warn) |
| Quiet tenants' extra wait | excess 0 | **0 min · no backlog** (ok) |
| Noisy tenant held back | (400 − 100) × 3,600 = 1,080,000; ÷ 80 = 13,500 s = 225 min | **1,080,000 events held on phones · caught up 3 h 45 min after the flood** (warn) |
| Freshness | 8.5, no extra | **worst 8.5 min · typical 5.0 min · promise 15.0 min** (ok) |
| Bad events | as preset 1 | **87,768/day quarantined · 0 reach dashboards** (ok) |
| Raw lake and bill | as preset 1 (all events still arrive) | **43.9 GB/day · $87.77/day · noisy tenant 3.53% ($3.10) vs $1.73 per quiet tenant** |

**3. Nightly batch, no schema check**

| Quantity | Arithmetic | Value |
|---|---|---|
| Ingest load | 980 + 20 = 1,000; ÷ 1,200 = 0.8333 | **1,000 of 1,200 events/s (83.3%)** (ok) |
| Quiet tenants' extra wait | | **0 min · no backlog** (ok) |
| Noisy tenant held back | | **0 · no quota** |
| Freshness | 2 + 1,440 + 144 + 1 = 1,587 min; typical 1 + 720 + 144 + 1 = 866 min; promise 1,800 | **worst 26 h 27 min · typical 14 h 26 min · promise 30 h 0 min** (ok) |
| Bad events | 86,400,000 × 0.001 | **86,400/day reach dashboards** (bad) |
| Raw lake and bill | 86,400,000 × 500 B = 43.2 GB; $86.40; 1,728,000 ÷ 86,400,000 = 2.00% | **43.2 GB/day · $86.40/day · noisy tenant 2.00% ($1.73) vs $1.73 per quiet tenant** |

Default state (no preset): 1×, quota off, Hourly, check on → **1,000 of 1,200 events/s (83.3%)**; **0 min · no backlog**; **0 · no quota**; freshness **worst 1 h 9 min · typical 38.0 min · promise 1 h 30 min** (2 + 60 + 6 + 1 = 69; 1 + 30 + 6 + 1 = 38); **86,400/day quarantined · 0 reach dashboards**; **43.2 GB/day · $86.40/day · noisy tenant 2.00% ($1.73) vs $1.73 per quiet tenant**.

### Try This in 60 Seconds (3 missions)

1. Load **Festival flood, no quota**: quiet tenants' worst freshness is **17.5 min**, past the 15-min promise, though none of them sent anything extra. Switch the schedule to `Hourly`: **1 h 18 min** against 1 h 30 min, and `Daily`: **26 h 36 min** against 30 h. Back on `Every 5 min`, slide the spike to **11**: load **100.0%**, no backlog, **8.5 min**; at **12**: **101.7%** (saturated), **1.0 min** extra, **9.5 min**. The same 9-minute backlog breaks a tight promise and vanishes in a daily batch.
2. Load **Festival flood with quotas**: quiet tenants are back to **8.5 min** and the pipeline runs at **90.0%**; the flooding tenant has **1,080,000** events held back and catches up **3 h 45 min** after the flood. Slide the spike to **5**: **0** held, it is exactly at its quota. At **6**: **72,000** held, caught up in **15.0 min**. Turn the quota off at 6×: **91.7%**, no backlog; the quota only bites on the tenant above it, and only matters for everyone else from 12× up.
3. Load **Nightly batch, no schema check**: **86,400** malformed events a day reach dashboards. Turn the schema check on: **0** reach them, **86,400** are quarantined. Switch to `Every 5 min`: worst freshness **26 h 27 min → 8.5 min** with the same **43.2 GB/day** lake. Now slide the spike to **20**: everyone's worst goes to **17.5 min**, yet the flooding tenant's share of the bill only moves **2.00% → 3.53%** (**$1.73 → $3.10**): a bill by volume doesn't show who delayed whom.

Arithmetic for the missions: (1) hourly 69 + 9 = 78 min = 1 h 18 min ≤ 90; daily 1,587 + 9 = 1,596 min = 26 h 36 min ≤ 1,800 (both warn: extra > 0 but within promise). m 11: 980 + 220 = 1,200 → 100.0%, excess 0. m 12: 980 + 240 = 1,220 → 101.67%; excess 20 × 3,600 = 72,000; ÷ 1,200 = 60 s; 8.5 + 1 = 9.5 min; drain 72,000 ÷ 200 = 360 s = 6.0 min. (2) m 5: noisy 100 = quota, held 0, in 1,080. m 6: noisy 120, held 20 × 3,600 = 72,000, ÷ 80 = 900 s = 15.0 min. Quota off, m 6: 980 + 120 = 1,100 → 91.67%. (3) Daily, check on: 86,400 quarantined. 5 min, m 1: 8.5 min, 43.2 GB. m 20: as preset 1, 17.5 min, share 3,096,000 ÷ 87,768,000 = 3.53%, $3.10.

### Explain why (events, one line each)

- Always: "50 tenants × 20 events/s = 1,000 events/s on a normal hour; the shared pipeline lands up to 1,200/s, so there are 200/s to spare."
- `m > 1`, not saturated, quota off: "The noisy tenant sends {noisy}/s ({m}× usual), making {inRate}/s in total: still under 1,200/s, so the spare room absorbs it and nobody waits."
- `saturated`: "With no quota the pipeline takes events first come, first served: {inRate}/s against 1,200/s, so {excess}/s pile up. After the 1-hour flood {backlog} events are queued, and a quiet tenant's event arriving then waits {extra} behind them."
- `saturated`: "Once the flood ends, the backlog drains only with the 200/s of spare room: {backlog} ÷ 200 = {drain}. The 49 quiet tenants did nothing different; they share the line."
- `quietWorst > promise`: "Quiet tenants' newest data is now up to {quietWorst} old, past the {promise} promise for this schedule: one tenant's flood broke 49 others' promise."
- `extra > 0` and `quietWorst ≤ promise`: "The flood adds {extra} to everyone's delay, but on a {schedule} schedule that still fits inside the {promise} promise."
- quota on, `held > 0`: "The quota admits 100/s from the noisy tenant and answers the other {heldRate}/s with 429 (F07). Its SDK keeps the {held} events on users' phones and retries; after the flood it sends them with its 80/s of spare quota, caught up in {catch}. The tenant that flooded is the one that waits."
- quota on, `held = 0`, `m > 1`: "The noisy tenant's {noisy}/s is within its 100/s quota, so nothing is held back: a quota only bites on the tenant above it."
- quota on: "With every tenant capped at 100/s, one tenant can add at most 80/s above normal, so the pipeline tops out at 1,080/s: it can't be filled by one tenant."
- Always (freshness): "Worst freshness = 2 min to collect and land + up to {S} min waiting for the next transform run + {runMin} min run + 1 min load = {baseWorst}. The schedule is the biggest stage."
- `S = 1440`: "Daily runs are the cheapest (1 run a day vs 288 every 5 min), but a tap just after the run waits for tomorrow's: up to {baseWorst} old."
- check on: "{bad} malformed events a day (0.1%) fail the schema check and go to quarantine with a reason, like F14's dead-letter queue; someone must fix and replay them."
- check off: "{bad} malformed events a day go into the lake and on to the warehouse: rows with no tenant_id count for no one, and 'abc' quantities become 0 or fail the transform. Dashboards are quietly wrong."
- `m > 11`, quota off: "The bill splits by events, so the flood raised the noisy tenant's share only from 2.00% to {noisyShare}% (${noisyUSD}/day), while it delayed 49 other tenants. A bill by volume misses the harm; M22 bills by measured compute."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. Land raw events in the lake by date and tenant and keep them; transform from raw, so a bug costs a backfill, not your data.
2. Stamp `tenant_id` from the API key, give every tenant an ingest quota sized so no single tenant can fill the shared pipeline, and enforce tenant filtering in the database with row-level security.
3. Set the transform schedule from the freshness tenants need and add up the stages: the schedule usually dominates, and 5-minute runs cost 12× the runs of hourly ones.

### Mainstream tools (indicative; from memory, not verified against sources)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| Segment / RudderStack (collect) | Event-collection SDKs and an ingestion API that batch events and forward them to many destinations (RudderStack is open source) | One SDK in the app, many destinations; tracking plans that check event shapes | Priced per event or per tracked user (indicative), so volume floods cost money; schema checks only help if the plan is kept up to date |
| Apache Kafka / Amazon Kinesis Data Firehose (buffer) | Kafka: a log that buffers events (F14). Firehose: a managed service that buffers a stream and writes batches of files to S3 | Absorbing bursts; Firehose lands files every few minutes with no consumers to run | A buffer doesn't add capacity (F14); Firehose's file interval sets a floor on freshness; per-tenant limits are yours to build |
| Amazon S3 + Apache Iceberg / Delta Lake (lake) | Object storage (F20) holding the raw files, plus a table format that tracks which files make up a table | Cheap, durable storage for years of raw events; date and tenant folders; overwriting one day's results atomically for backfills | Many small files slow every read, so merge them; lifecycle rules (F20) move old raw files to cheaper tiers |
| dbt + Apache Airflow (transform and schedule) | dbt: SQL transforms with tests, run in the warehouse. Airflow: a workflow scheduler that runs jobs in order on a schedule (F25 named it) | Versioned, tested transforms; re-running a date range is one command (a backfill) | One shared job for all tenants needs fair scheduling of heavy work; a failing upstream task delays every tenant's dashboard |
| Snowflake / BigQuery (warehouse) | Managed columnar warehouses (F30) that dashboards query | Row-level security policies and per-tenant views; separate compute pools for heavy jobs | Billed by compute time or bytes scanned (indicative), so one tenant's heavy queries need caps (M22) |
| Metabase / Looker (dashboards) | Tools that draw charts from warehouse queries (Metabase is open source) | Embedding a tenant's dashboard in your product, passing its tenant to the query | The chart is only as fresh as the last transform run; filters set only in the dashboard are not a security boundary |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-22-multitenant-analytics`

| Plain-English intuition | Mastery term |
|---|---|
| "Every tenant in the same tables with a tenant_id column" | Pooled tenancy model, vs bridged (compute split by tier) and siloed (a stack per tenant), chosen per resource |
| "One street's 20 skips make every other street miss collection" | Noisy neighbour / whale tenant; blast radius per resource (pipeline, compute, storage, bill, data access) |
| "Cap what each tenant can send per second" | Per-tenant quotas and compute caps, slot reservations and workload groups, admission control |
| "Each neighbourhood gets its own bill" | Cost attribution: showback and chargeback from measured compute (slot-seconds), not rows stored |
| "Sort last week's yard again after fixing the plant" | Backfill and reprocessing in a separate, capped lane so it never sits in front of live data |
| "The database adds WHERE tenant_id for you" | Row-level security and authorized views; data contracts for schema changes |

What changes at massive scale (`changes`, exactly 3):

1. Bills follow compute, not volume: a tenant with 40% of the rows can use most of the query compute, so costs are measured per query and per tenant, and splitting by events misattributes much of the bill.
2. Isolation becomes a choice per resource and per pricing tier: shared storage and pipeline, reserved compute per tier, a cap on any one tenant's share, and a separate stack only for the few tenants whose size or contract justifies its fixed cost.
3. Deleting a person's data must reach every copy (raw queue, lake files, old table snapshots, warehouse, backups) within a legal deadline, and schema changes go through checked contracts before they reach the pipeline.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f31-analytics-pipeline-101-`)

**`f31-analytics-pipeline-101-q1` (scenario).** A shared analytics pipeline lands **1,200** events/s and normally gets **1,000**/s from 50 tenants. One tenant's app ships a bug that sends **20×** its usual events for an hour, and every other tenant's dashboards fall behind. What is the best lasting fix?
- A. Permanently size the pipeline for every tenant at 20×: 20,000 events/s.
- B. Give every tenant an ingest quota at the ingestion API (say 100 events/s), answer `429` above it, and let the SDK hold and retry the extra events. **(correct)**
- C. Make the dashboards refresh every 10 seconds instead of every minute.
- D. Delete the flooding tenant's events whenever the pipeline is over 100%.
- *Hint:* Who should wait when one tenant sends far more than usual?
- *Explanation:* A per-tenant quota caps any one tenant's share at the door, so the pipeline tops out at 980 + 100 = 1,080/s and the 49 others never queue; the flooding tenant's extra events wait on its own users' phones and arrive later (B). A works but pays for 20,000/s of capacity that sits idle 99% of the time, and a tenant can still flood above it. C re-reads a warehouse that hasn't been updated; it changes nothing about the backlog. D silently loses a paying customer's real data; throttling delays it instead.

**`f31-analytics-pipeline-101-q2` (scenario).** A pipeline: the SDK sends every **1 min**, lake files are written every **1 min**, the transform runs **hourly** and takes **6 min**, loading takes **1 min**. A customer complains their dashboard shows nothing newer than **65 minutes** ago. What do you tell them?
- A. Something is broken: the data should be at most 6 minutes old.
- B. That is expected: the worst case is 1 + 1 + 60 + 6 + 1 = 69 min. To promise 15 minutes, run the transform every 5 min (worst 8.5 min). **(correct)**
- C. That is expected, and making the dashboard refresh faster will bring it under 15 minutes.
- D. Something is broken: the worst case is 60 min, one schedule interval.
- *Hint:* Add up every stage's worst wait, including waiting for the next run.
- *Explanation:* Freshness is the sum of the stages: an event that just missed a run waits almost 60 min for the next, plus the run, the load and the collection steps, so 65 min is within the 69-min worst case (B). A counts only the run time and forgets the wait for the run. C: the dashboard can only show what the warehouse has; refreshing it doesn't change the schedule. D counts only the schedule and forgets the other 9 minutes of stages.

**`f31-analytics-pipeline-101-q3` (scenario).** On day 10 you find the hourly transform counted cancelled RSVPs as attendance for the past **7 days**. The raw events are in the lake, kept for 1 year. What should you do?
- A. Fix the code; numbers from now on will be right, and old dashboards will catch up on their own.
- B. Fix the code, then backfill: re-run the transform over those 7 days of raw files, overwriting each hour's results, in a separate lane so live runs aren't stuck behind it. **(correct)**
- C. Ask each tenant to make their apps re-send the last 7 days of events.
- D. Fix the wrong rows in the warehouse by hand with `UPDATE` statements.
- *Hint:* What did ELT keep that makes this repairable?
- *Explanation:* The raw events are untouched in the lake, so re-running the fixed transform rebuilds the 168 hourly results; overwriting (not appending) makes a retried run harmless, and a separate lane keeps 16.8 h of old work from delaying every tenant's live runs (B). A leaves 7 days of wrong history on every dashboard forever. C is impossible for most apps (the phones no longer hold those events) and unnecessary, since you already have them. D is error-prone, untestable, and wrong again the next time anyone re-runs the job.

**`f31-analytics-pipeline-101-q4` (scenario).** 50 tenants share warehouse tables with a `tenant_id` column. A new support dashboard is built with a query that forgot `WHERE tenant_id = …`, and one customer sees totals that include other customers' events. What prevents this class of mistake best?
- A. Move every tenant into its own database: 50 copies of every table and every job run.
- B. A row-level security policy on the tables, so the database adds `tenant_id = the logged-in tenant` to every query, whoever wrote it. **(correct)**
- C. Rename the `tenant_id` column so it is harder to forget.
- D. Ask code reviewers to check every new query for the `WHERE` clause.
- *Hint:* Which option still works for a query nobody reviewed?
- *Explanation:* Row-level security puts the filter inside the database, so even a careless or brand-new query only sees the logged-in tenant's rows (B). A also prevents leaks but multiplies job runs and table changes by 50 (1,200 runs a day instead of 24 hourly); keep it for the rare tenant that pays for it or legally needs it. C changes nothing about who can read what. D helps but depends on people never missing one query, which is exactly what failed here.

### Mini-design prompt (`defend`-style, id `f31-analytics-pipeline-101-design`)

**Prompt.** "CampusPulse" gives student clubs and departments dashboards of their own event attendance: check-ins, RSVPs and page views. It has **10,000** users today and plans for **1,000,000** across many campuses. Tenants: **40** student clubs and **10** departments (**50**). Design the pipeline stages, the lake folders, the tenant isolation choice, the quotas, a freshness budget for "today's attendance within 15 minutes", and a backfill plan. Compute raw storage per year, warehouse size, and the biggest tenant's share. Show the arithmetic.

**Numbers (indicative).** **20** events per user per day, **500 B** each raw; the warehouse keeps cleaned rows at about **100 B** each (columnar compression, F30). Peak = 10× the daily average (F08). The biggest tenant, Athletics (every gym check-in), sends **30%** of events; the other 49 share 70% (about 1.43% each). Pipeline cost **$1 per million events**. Each job run has **1 min** of start-up. A transform chews through data 10× faster than it arrives (a 5-min slice in 30 s, one day of data in 2.4 h on one worker).

**Walkthrough answer.**
1. **Volume.** 10k users: 10,000 × 20 = **200,000** events/day ÷ 86,400 = 2.3/s, peak ≈ **23/s**. 1M users: **20,000,000**/day ÷ 86,400 = 231.5/s, peak ≈ **2,315/s**. Athletics at 1M: 6,000,000/day → 69.4/s, peak ≈ **694/s**.
2. **Stages.** SDK batches every 60 s → ingestion API (API key → `tenant_id`, schema check, quarantine) → queue (F14) → loader writes minute files to `raw/date=…/tenant=…/` → transform every 5 min (dbt-style SQL, scheduled as in F25) → warehouse tables keyed by `(tenant_id, date)` → embedded dashboards. Today a single small queue and pipeline is plenty; the same shape scales.
3. **Storage.** Raw: 10k: 200,000 × 500 B = 100 MB/day → **36.5 GB/year**; 1M: 10 GB/day → **3.65 TB/year**, of which Athletics is 30% = **1.095 TB**. Warehouse: 10k: 20 MB/day → **7.3 GB/year**; 1M: 2 GB/day → **730 GB/year**. Keep raw at least 1 year (for backfills), moved to a cheaper storage tier after 90 days with a lifecycle rule (F20).
4. **Freshness budget (15 min).** SDK batch 1 + lake file 1 + wait for the 5-min run 5 + run 0.5 + load 1 = **8.5 min** worst, leaving **6.5 min** for queue delays. That is 288 runs a day; hourly (69 min worst) can't meet the target.
5. **Quotas.** Build the pipeline for **3,000** events/s (1.3× the 1M peak). Quota **300**/s per tenant, **1,000**/s for Athletics. Worst single flood: Athletics at 1,000 + the others' peak 2,315 − 694 = 1,621 → **2,621/s < 3,000**; a club at 300 + the others' peak ≈ 2,315 − 33 = 2,282 → **2,582/s < 3,000**. No single tenant can make the others queue. At 10k users the same 300/s quota still catches a buggy app looping on events.
6. **Isolation and privacy.** Shared tables with `tenant_id` and a row-level security policy for all 50; dashboards connect with a login scoped to the tenant. A schema per tenant would mean 50 × 288 = **14,400** runs a day and **240 h** of start-up time a day, against **288** runs and **4.8 h**. Keep a separate database only for a tenant that legally needs one (say a counselling service).
7. **Fair scheduling and backfill.** One shared run per 5 minutes serves all tenants; heavy per-tenant jobs (a department's term report) take turns per tenant (F25's fair share). Backfill: fix the transform, re-run each affected day from raw files, overwriting that day's results. At 1M, one day of data takes **2.4 h** on one worker, so 30 days = **72 h** on one worker or **36 h** on a backfill lane of **2** workers, while the live 5-min runs keep their own worker.
8. **Bill.** 1M users: 20M events/day × $1/M = **$20/day** ($7,300/year). Athletics 30% = **$6/day** ($2,190/year); an average other tenant 14 ÷ 49 ≈ **$0.29/day**. Show each tenant its own usage; note that by-volume billing ignores dashboard query cost (M22).

**Self-check rubric.**
- You listed the stages in order and put the schema check and the `tenant_id` stamp at the door, with bad events quarantined, not dropped.
- You computed volume, peak, raw storage per year (36.5 GB → 3.65 TB), warehouse size (7.3 → 730 GB) and the biggest tenant's share (30%, 1.095 TB, $6/day).
- You built a freshness budget by adding the stages (8.5 min worst for a 15-min target) and chose the schedule from it.
- You sized per-tenant quotas so any one tenant flooding still fits under the pipeline's capacity, with the arithmetic.
- You chose shared tables with row-level security, compared job runs against a schema per tenant, and planned a backfill from raw files in its own lane.

### Glossary (10 terms; every `<Term>` used in the chapter appears here)

| Term | Plain-English definition |
|---|---|
| Tenant | One customer organisation that shares your product and pipeline with others (a club, a company); every event and row carries its tenant_id so its data, limits and bill stay separate. |
| Data lake | Cheap object storage holding raw event files exactly as they arrived, in folders by date and tenant, kept for months or years so any day can be re-read. |
| ELT | Extract, Load, Transform: land the raw data first, then clean and reshape it with scheduled jobs; the older ETL transformed before storing, so the raw data was lost. |
| Quarantine | A separate place where events that fail the schema check are parked with the reason, so they never reach dashboards and can be fixed and replayed later. |
| Schema evolution | Changing the shape of an event over time (adding a field, versioning a renamed one) without breaking jobs and dashboards that still expect the old shape. |
| Data freshness | How old the newest data on a dashboard can be: the sum of every stage's wait, from the tap on the phone to the chart. |
| Noisy neighbour | One tenant whose sudden heavy use of shared machinery (a pipeline, a warehouse) makes every other tenant slower. |
| Ingest quota | A per-tenant ceiling on events per second accepted by the ingestion API; anything above it is refused with 429 and retried later, so one tenant's flood can't fill the shared pipeline. |
| Row-level security | A database rule attached to a table that adds a filter like tenant_id = the logged-in tenant to every query automatically, so a forgotten WHERE can't show another tenant's rows. |
| Backfill | Re-running a fixed transform over old raw data (say the last 10 days) and overwriting the results, to repair numbers a bug got wrong. |

---

## Open questions

1. **One pipeline capacity, one first-come line.** The model treats ingestion API, queue consumers and lake loader as a single 1,200 events/s stage with a FIFO backlog, and a quiet event's extra wait as backlog ÷ capacity at the end of the flood (the worst moment). The average extra wait during and after the flood is not shown. M22 uses a queueing model; this chapter does not.
2. **Transform run time doesn't grow with the flood.** A run takes S ÷ 10 regardless of how many events it reads, so the flood only delays the ingest stage. Making run time scale with volume would add a second noisy-neighbour effect (and fair scheduling of transform jobs as a fifth control); card 6 teaches it by hand instead.
3. **Held-back events are never lost.** With the quota on, the SDK keeps refused events on users' phones and retries them with backoff (F15). Real SDKs cap their on-device buffer and drop the oldest past it (indicative); a phone that uninstalls the app loses its batch.
4. **Freshness promises are invented per schedule** (15 min, 90 min, 30 h) so the tone can say "breached". The flood breaks only the 5-minute promise, which is the intended lesson.
5. **Bad-event rate 0.1% and the fate of bad rows** (no tenant, wrong types) are indicative; with the check off the sandbox counts them as "reach dashboards" and does not model a transform job crashing on them, which also happens.
6. **Cost is by volume only** ($1 per million events for the whole pipeline). Storage, warehouse compute and dashboard queries are not split; mission 3 and the bridge say why that misattributes cost (M22's measured compute).
7. **Overlap with F29 and F30 (written in parallel).** "Data warehouse" and "columnar" are used unwrapped with an F30 pointer; dedupe, late events and real-time counts are left to F29 and F28. If F30 wraps "Data warehouse" or F29 wraps "Event", keep them unwrapped here with pointers. If F30 also teaches "ELT vs ETL", keep card 3 and point at F30 for the warehouse side.
8. **Tool facts are from memory.** Segment / RudderStack pricing models and tracking plans, Firehose buffering into S3 every few minutes, Iceberg / Delta atomic overwrites, dbt + Airflow backfill commands, Snowflake / BigQuery row-level security and billing models, and Metabase / Looker embedding are indicative and were not checked against current docs.
9. **Cross-references.** F02 / F06 (idempotent overwrite), F05 (schema-on-read), F07 (`429`, per-key limits), F08 (peak factor), F14 (queue, dead-letter idea, bakery tenant), F15 (backoff on retry), F20 (object storage, lifecycle rules, ClubHub tenant), F22 (StepCount tenant), F25 (scheduled jobs, fair share), F30 (warehouse), F33 (limiter algorithms) and M22 are referenced, not re-taught. The analogy (city recycling service) does not repeat F01–F28's or F29 / F30's.
