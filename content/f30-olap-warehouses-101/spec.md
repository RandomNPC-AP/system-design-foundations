---
slug: f30-olap-warehouses-101
id: F30
title: "OLAP & Warehouses 101"
phase: 2
bridges_to: mastery-21-columnar-olap
---

# F30: OLAP & Warehouses 101

Summary line for the chapter header: *Why "place order 812" and "revenue per faculty per month" want different databases: store each column on its own, compress it, skip the months you don't need, scan in parallel, and pay for the bytes you read. Then do the arithmetic for one 100-million-row table.*

All row counts, bytes per value, compression ratios, scan speeds, cache sizes and prices are **indicative** toy constants (stated in Tab 2), chosen so the arithmetic is easy to check by hand. The scan speed reuses F22's sequential disk rate (**400 MB/s**); the price is an on-demand "per TB scanned" figure of **$5/TB** (indicative). Sizes are decimal (1 GB = 10⁹ B, 1 TB = 10¹² B), as in F08. Real warehouses cache results, enforce minimum bills and compress each column differently.

**Batch scope.** F30 owns the two kinds of database work: **OLTP** (many small reads and writes of single rows: "place order 812") vs **OLAP** (few big questions over millions of rows: "revenue per faculty per month last year"); why running OLAP on the production database hurts (a big scan evicts the cache, competes for the same disk and slows checkout); **row storage vs column storage** (a 20-column, 100M-row table where the query needs 2 columns reads 1/10 of the bytes in a column store); **column compression** (run-length and dictionary encoding with a tiny worked example; ratios indicative); **skipping data** by partitioning on date (partition pruning) and per-block min/max (zone maps), so "last month" reads 1/12; **parallel scan** (time = bytes ÷ (N × per-worker MB/s)); the **star schema** (one big fact table + small dimension tables, and why denormalising helps analytics); **loading in batches** (nightly ETL / ELT) so a warehouse is minutes to hours behind; **pricing by bytes scanned**, and pre-aggregated summary tables / materialised views (named). It does **not** re-teach SQL, joins, `GROUP BY`, indexes or selectivity (F04: referenced), pages, B-trees or LSM trees (F22: referenced; F22 named columnar storage for this chapter), batch vs stream processing (F28: "batch job" is used with a pointer), real-time counting or HyperLogLog (F29), ingestion pipelines, data lakes or multitenancy (F31: "how data gets in is F31"), or Mastery depth (M21): vectorised execution, late materialisation, MPP shuffles and broadcast joins, and Lakehouse table formats (Iceberg, Delta, Hudi) are **named only**, in the bridge.

### Terms used (wrap the first use in `<Term>`; all 10 are in the glossary)

OLTP · OLAP · Data warehouse · Column store · Run-length encoding · Dictionary encoding · Partition pruning · Zone map · Star schema · ETL

"Row store", "fact table", "dimension table", "date partition", "block", "min/max", "scan worker", "bytes scanned", "summary table", "materialised view", "ELT", "compression ratio" and "clustering (sorting) key" are explained inline in plain words, not wrapped in `<Term>`, to keep distinct Terms at 10. "Table", "join", "full table scan", "index" and "selectivity" (F04), "denormalisation" (F05, a Term there: here it means copying a dimension's column into the fact table), "read replica" / "follower" (F09), "range sharding" (F10), "cache" and "eviction" (F12), "page" and "sequential read" (F22), "rollup" / "downsampling" (F23), "minor unit" (F27: amounts stored in cents) and "batch processing" (F28) are earlier chapters' terms and are used unwrapped with a pointer. Two word clashes are called out once in the text: (a) **partition** here is a slice of *one table by date on the same warehouse*, chosen so a query can skip it; it is not F14's Kafka partition, and unlike F10's range shards the slices aren't spread over machines to share load (card 4 says so). (b) **worker** here is a scan worker (one machine or core reading its share of the bytes), not F06's background worker that takes jobs from a queue (card 6 says so).

### Toy setup (used across Learn and Play)

**CampusPay** runs the campus card: every purchase at a canteen, the bookshop or a printer is one row in `orders`. The production database is one PostgreSQL machine (a row store) with a **16 GB** RAM cache and a disk that reads **400 MB/s** sequentially (F22); at busy times it takes about **30 checkouts per second** (indicative).

| Fixed fact (indicative) | Value |
|---|---|
| `orders` rows | **100,000,000**, one year of history |
| Toy calendar | 12 months × 30 days = **360 days**; rows spread evenly: 8,333,333 per month (100M ÷ 12), 277,778 per day (100M ÷ 360) |
| Columns | **20** (order_id, order_date, student_id, shop_id, amount_cents, payment_method, status, …) |
| Bytes per value | **10 B** on average, raw; so one row = 20 × 10 = **200 B** and the table = 100M × 200 B = **20 GB** |
| Compressed (column store) | **2 B** per value on average: **5×** (indicative average; card 3 shows why some columns shrink far more) |
| Dimension tables | `students` **50,000** rows (faculty, year), `shops` **200** rows (name, type), `dates` **360** rows (day, month, term) |

---

## Tab 1: Learn

### Before You Start

1. From F04: `SELECT faculty, SUM(amount) … GROUP BY faculty` with a `JOIN`, and why a filter that matches most of a table means a full table scan, not an index.
2. From F22 and F08: disks read in pages, a sequential read runs at about 400 MB/s, and sizes go KB → MB → GB → TB in steps of 1,000 (all indicative).
3. From F12 and F09: a cache keeps hot data in RAM and evicts older data when something new comes in; a read replica is a follower copy you can read from.

### Everyday Analogy

A school keeps one index card per student with every detail on it, which is perfect when a parent asks "show me Priya's record", but answering "what's the average maths mark?" means pulling all 1,000 cards. The exam office instead keeps one long sheet per subject with every student's mark in the same order, so the maths average means reading one sheet, and a sheet where 300 students in a row got "B" can simply say "B ×300". The sheets are filed in one drawer per term, so "this term's average" never opens last year's drawers; the analogy breaks down on scale, because a warehouse does this for billions of rows and the "drawers" are files spread over many machines.

### Why This Exists

**Problem.** Your production database is built for many tiny jobs: fetch order 812, insert one row. A question like "revenue per faculty per month last year" reads all 100 million orders, about 20 GB, which takes 50 s on that machine's disk, pushes the hot data out of its cache, and makes checkout wait.

**Fix.** Copy the data every night into a separate analytics database that stores each column on its own, compressed and split by date. The same question then reads 2 of 20 columns and only the months it asks about, spread over many machines: megabytes in milliseconds, billed by the bytes read.

**When not to use it.** Below a few GB, a read replica (F09) or a query in quiet hours is simpler. And never move checkout into it: a warehouse is hours behind and slow at single-row reads and writes.

*(≈ 140 words.)*

### Follow One Request (StepTrace)

Toy setup: the warehouse holds last night's copy of `orders`, stored by column, compressed to 2 B per value, partitioned by day. The dean asks: `SELECT s.faculty, SUM(o.amount_cents) FROM orders o JOIN students s ON s.id = o.student_id WHERE o.order_date >= '2026-11-01' GROUP BY s.faculty`.

| # | label | detail |
|---|---|---|
| 1 | Ask the warehouse | The query goes to the warehouse, not the production database: checkout's 16 GB cache and disk are untouched (**0** bytes read there). The answer covers orders up to midnight. |
| 2 | Skip old months | `orders` is split into **360** daily partitions. "Since 1 November" keeps the last **30**: 100,000,000 ÷ 12 ≈ **8.33 million** rows; the other 330 partitions are never opened. |
| 3 | Read 3 columns | Only `order_date`, `student_id` and `amount_cents`: **3 of 20** columns × 2 B = 6 B per row → 8,333,333 × 6 B = **50 MB**. A row store reading the whole table would read **20 GB**, 400× more. |
| 4 | Scan in parallel | **16** scan workers each read their share at 400 MB/s: 50 MB ÷ (16 × 400 MB/s) = **7.8 ms**. |
| 5 | Join, group, bill | Each worker looks up `faculty` in the small `students` table (50,000 rows × 50 B = **2.5 MB**, held in RAM) and sums per faculty; **8** rows come back. Bill: 50 MB × $5 per TB = **$0.00025**. |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **Two kinds of work: OLTP and OLAP**
   - *definition:* <Term def="Online transaction processing: the everyday work of an app, many small reads and writes of single rows by key (place order 812, show Priya's record), each touching a few pages.">OLTP</Term> is the app's everyday work: many tiny reads and writes of single rows, found by key. <Term def="Online analytical processing: a few big questions that read millions of rows but only a few columns, and return a small summary (revenue per faculty per month).">OLAP</Term> is the reporting work: a few big questions that read millions of rows and return a handful of totals. Both are written in SQL, but they want opposite things from the disk.
   - *example:* "Place order 812" reads and writes about **1** page (F22). "Revenue per faculty per month last year" on the production row store reads all **20 GB**: 20 GB ÷ 400 MB/s = **50 s** with the disk flat out. At 30 checkouts/s, about 50 × 30 = **1,500** checkouts wait behind it, and 20 GB streaming through a **16 GB** cache evicts every hot page checkout needed.
   - *gotcha:* An index doesn't save the report: it needs most rows, so the planner scans anyway (F04). A read replica (F09) keeps the scan off the leader, but it is still a row store reading 20 GB. The usual answer is a separate <Term def="A separate database built for OLAP, usually a column store, filled with batch copies of production data; fast for big scans, hours behind, and not meant for single-row work like checkout.">data warehouse</Term>.

2. **Row store vs column store**
   - *definition:* A row store (PostgreSQL, MySQL) keeps each row's values side by side, so reading one value means reading its whole row's page. A <Term def="A database that stores each column of a table in its own file, so a query reads only the columns it names; great for scans, slow for fetching or inserting one whole row.">column store</Term> keeps each column in its own file, all rows in the same order, so a query reads only the columns it names.
   - *example:* 5 orders × 4 columns (id, date, student, amount), 10 B each. `SUM(amount)` in a row store reads all 5 × 40 = **200 B**; in a column store, only the amount file: 5 × 10 = **50 B**, 1/4. At toy scale: 100M rows × 20 columns, query needs 2: row store 100M × 200 B = **20 GB**, column store 100M × 2 × 10 B = **2 GB**, exactly 1/10.
   - *gotcha:* It flips for OLTP. Showing order 812 means fetching one value from each of **20** column files, and inserting one order writes to 20 files. And `SELECT *` reads all 20 columns: 20 GB again. Keep checkout in the row store.

3. **Compression: run-length and dictionary encoding**
   - *definition:* A column holds one kind of value, often repeated, so it shrinks well. <Term def="Replacing each repeated value with a small code from a lookup list (Engineering = 0, Science = 1, Arts = 2), so a 10-byte string is stored as 1 byte.">Dictionary encoding</Term> swaps each repeated value for a small code. <Term def="Compressing a column by storing each run of repeated values once, with its count ('B ×300' instead of 300 B's); works only when equal values sit next to each other.">Run-length encoding</Term> stores a run of equal values once with its count.
   - *example:* 1,000 orders sorted by `faculty`: Engineering ×400, Science ×350, Arts ×250, about 10 B per string = **10,000 B**. Dictionary (Engineering = 0, Science = 1, Arts = 2; 22 B for the list): 1,000 × 1 B + 22 = **1,022 B**, about 10×. Then run-length on the codes: (0, 400) (1, 350) (2, 250) = 3 runs × (1 B code + 4 B count) = 15 B + 22 B = **37 B**, about 270×.
   - *gotcha:* Run-length needs equal values next to each other. If the same 1,000 rows are in random order, runs average about 1.5 values and run-length gains almost nothing; dictionary still gives ~10×. A column of varied prices may shrink only ~2× (indicative). The sandbox uses one stated average, 10 B → 2 B (5×).

4. **Partition pruning: skip whole months**
   - *definition:* Split the table into date partitions (one per day here) when you load it. <Term def="Skipping whole partitions (slices of a table by date) that can't match the query's filter, so 'last month' opens 30 of 360 daily partitions.">Partition pruning</Term> means the engine opens only the partitions the `WHERE` clause can match. A partition here is a slice of one table on the same warehouse, chosen for skipping; not F14's Kafka partition, and not F10's shards spread over machines.
   - *example:* 360 daily partitions. "Last month" opens **30**: 1/12 of the rows. In the column store with 2 compressed columns: 2 GB raw → 400 MB compressed for the year → 400 MB ÷ 12 = **33.3 MB** for the month. "Yesterday" opens **1** of 360: 400 MB ÷ 360 = **1.11 MB**. F23's metrics store deletes old data by dropping whole time blocks for the same reason.
   - *gotcha:* It only helps filters on the partition column. `WHERE student_id = 4711` opens all 360. Partitioning by date *and* student would make 360 × 50,000 = **18 million** tiny partitions, too many files to track; card 5 handles the second filter instead.

5. **Zone maps: min/max per block**
   - *definition:* Each partition is stored as blocks of rows (say 1 million). A <Term def="A small note per block of rows with the smallest and largest value of a column (min/max), so the engine skips blocks whose range can't match the filter; works when rows are roughly sorted by that column.">zone map</Term> keeps the min and max of each column for every block; before reading a block, the engine checks whether the filter could match anything between them.
   - *example:* 6,000 orders loaded in date order into 6 blocks: B1 Jan–Feb, B2 Mar–Apr, …, B6 Nov–Dec. `WHERE month = 'Dec'`: only B6's range covers December → read **1 of 6** blocks. `WHERE amount_cents > 10,000`: every block's amounts span 50–25,000 → read **6 of 6**.
   - *gotcha:* Zone maps only help if rows are roughly sorted by the filter column. Loaded in random date order, every block spans Jan–Dec and nothing is skipped. That's why warehouses let you choose a clustering (sorting) key, such as `student_id` inside each day.

6. **Parallel scans, and paying per byte**
   - *definition:* A warehouse splits the bytes over N scan workers (machines or cores reading their share; not F06's background workers): **time = bytes ÷ (N × per-worker MB/s)**. Many cloud warehouses bill **per byte scanned**, not per second (indicative: $5 per TB).
   - *example:* 2 GB scan at 400 MB/s per worker: 1 worker **5 s**, 16 workers 2 GB ÷ 6.4 GB/s = **312.5 ms**, 64 workers **78.1 ms**. The bill is the same for all three: 2 GB × $5/TB = **$0.01**. Prune and compress to **33.3 MB** and it drops to **$0.00017**.
   - *gotcha:* More workers make a query faster, never cheaper. If 10,000 dashboard opens a month each re-run the 2 GB query, that's 10,000 × $0.01 = **$100**. Compute it once a night into a summary table (12 months × 8 faculties = 96 rows), or let the warehouse keep it fresh as a materialised view: about 30 × $0.01 = **$0.30** a month, and each open reads a few KB.

7. **Star schema: one fact table, small dimension tables**
   - *definition:* A <Term def="A warehouse layout with one big fact table of events (orders) in the middle and small dimension tables (students, shops, dates) around it that describe them.">star schema</Term> puts one big fact table of events (`orders`: one row per purchase, with ids and amounts) in the middle and small dimension tables (`students`, `shops`, `dates`) around it, each describing one id.
   - *example:* `orders` 100M rows; `students` 50,000 rows × 50 B = **2.5 MB**; `shops` 200 rows; `dates` 360 rows. Every dimension fits in each worker's RAM, so joining is a hash-map lookup per row (F04's join, done locally). Copying `faculty` into `orders` at load time (F05's denormalisation) costs one more column, 100M × 2 B = **200 MB** compressed, and removes the join entirely.
   - *gotcha:* F04 normalises to avoid duplicate writes; a warehouse is written once a night and rarely updated, so duplication is cheap. But if Priya switches faculty, her old orders keep the old one. Decide whether the report wants "faculty then" or "faculty now".

8. **Loading in batches: the warehouse is behind**
   - *definition:* <Term def="Extract, transform, load: a scheduled job that copies data out of the production database, cleans and reshapes it, and loads it into the warehouse in big batches (ELT loads first and transforms inside the warehouse).">ETL</Term> (extract, transform, load) is a batch job (F28, scheduled as in F25) that copies new rows out of production, reshapes them, and loads them as one batch. ELT loads the raw rows first and reshapes them inside the warehouse.
   - *example:* At 02:00 the job reads yesterday's **277,778** orders (× 200 B = **55.6 MB**) from a read replica in about 0.14 s at 400 MB/s, adds `faculty`, and writes them as **1** new daily partition. Inserting them one by one instead would write to 20 column files per row: 277,778 × 20 = **5.6 million** small writes.
   - *gotcha:* The warehouse is only as fresh as the last load: at 18:00, today's 18 hours are missing. Load more often (hourly) if someone truly needs it; minute-level numbers are F28 and F29's job, and how data gets in at scale is F31's.

### Common Beginner Myths

- **Myth: "A column store is just faster, so put the whole app on it."** It's faster for scans of a few columns. Showing one order means 20 separate column reads, and inserting one row writes 20 files; checkout stays in the row store, and reports go to the warehouse.
- **Myth: "Add more workers to cut the warehouse bill."** The bill follows bytes scanned. Going from 16 to 64 workers takes the 2 GB query from 312.5 ms to 78.1 ms, and it still costs $0.01. Fewer bytes (pruning, fewer columns, compression) is what saves money.
- **Myth: "`LIMIT 10` makes a big query cheap."** `LIMIT` trims the *answer*, but `SUM` over a year still reads every row of its columns: still 2 GB, still $0.01 (indicative; most warehouses bill the scan). And `SELECT *` in a column store reads all 20 columns, 10× the bytes of the 2 you needed.
- **Myth: "The warehouse shows what's happening right now."** It shows the last batch load. With a nightly ETL at 02:00, a dashboard at 18:00 is missing today's 18 hours.

---

## Tab 2: Play

### Concept: "Scan the year"

You pick where the query runs and how the table is stored, how many columns it reads, which dates it wants (and whether the table is partitioned by date), and how many scan workers share the work. The sandbox shows which parts of the table are read, how many bytes that is, how long it takes, what it costs in an on-demand warehouse, and what it does to checkout if it runs on the production database.

The sandbox (plain divs + SVG) shows:
- **Table grid:** 20 column strips (labelled `order_date`, `amount_cents`, … in small mono) × 12 month bands. Cells read are `sky`, cells skipped are `zinc`. Row store: every column of each band read is `sky`, with the needed columns outlined `emerald`. Column store: only the first k columns are `sky`. `Last day`: only a thin sliver at the end of the December band is `sky`. Not partitioned: all 12 bands are `sky`, with the bands the query discards hatched and labelled `read, then thrown away`.
- **Compression bar** (column + compression only): two bars, `raw {k × 10} B/row` and `compressed {k × 2} B/row`, widths proportional.
- **Workers strip:** W small boxes (draw at most 16; for 64 draw 16 and a label `+ 48 more`), each labelled `{bytes ÷ W}`. Row store: one box labelled `production DB · 1 machine`.
- **Production DB panel:** a box `Production DB · 16 GB cache · 30 checkouts/s`. Row store: `rose`, `saturated for {t}`. Column stores: `emerald`, `untouched: the warehouse reads last night's copy`.
- **Metrics row** (6, below) and **Events** (one line per notable thing, saying what happened and why).

One idea: **bytes scanned = rows after pruning × columns read × bytes per value; that one number sets the time (÷ workers × 400 MB/s) and the bill (× $5 per TB).**

### Fixed workload (stated in the sandbox description; all indicative)

- The query: `SELECT month, SUM(amount_cents) FROM orders WHERE <date range> GROUP BY month`. It needs 2 columns (`order_date`, `amount_cents`); the Columns slider adds more, as if the query (or a `SELECT *`) asked for them.
- The table: the toy setup's `orders`: 100,000,000 rows over 360 days, 20 columns, 10 B per value raw (200 B per row), 2 B per value compressed.
- Row store = the production PostgreSQL: one machine, reads every column of every row it touches, 400 MB/s, 16 GB cache, 30 checkouts/s that share its disk. Not billed per byte.
- Column stores = a warehouse holding last night's copy; each scan worker reads 400 MB/s; billed $5 per TB scanned (decimal TB).
- Partitioned = daily partitions; pruning keeps exactly the days asked for. Not partitioned = every row is read, then filtered.

### Controls (4, each in `ControlField`)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Storage | Segmented | `Row store (production DB)` / `Column store` / `Column store + compression` | `Column store` | Run on the production row store, or on a warehouse that stores each column on its own, optionally compressed. |
| Columns the query reads | Slider | 1 to 20, step 1 | 2 | How many of the 20 columns the query names; `SELECT *` is 20. |
| Dates | Segmented | `All 12 months` / `Last month, not partitioned` / `Last month, partitioned` / `Last day, partitioned` | `All 12 months` | Which dates the query wants, and whether the table is split by day so the rest can be skipped. |
| Scan workers | Segmented | `1` / `4` / `16` / `64` | `16` | How many workers share the scan in the warehouse, each reading 400 MB/s. |

`ControlField.value` shows the storage name, `{k} of 20`, the dates option, and `{W} × 400 MB/s`. Under `Row store (production DB)`, the Scan workers `value` reads `not used: the production DB is one machine` (the stored value is kept). Under `Row store`, the Columns `value` reads `{k} needed · all 20 read (whole rows)`.

### Model (pure `simulate()`, no randomness)

Constants (all **indicative**):

```
ROWS        = 100_000_000      // orders, one year
DAYS        = 360              // toy calendar: 12 × 30
COLS        = 20
RAW_B       = 10               // bytes per value, raw
COMP_B      = 2                // bytes per value, compressed (5×)
ROW_B       = COLS × RAW_B     // 200 B per row
TABLE_B     = ROWS × ROW_B     // 20,000,000,000 B = 20 GB
MBPS        = 400_000_000      // bytes/s per worker (F22's sequential rate)
PRICE_TB    = 5                // $ per 10^12 bytes scanned
CACHE_B     = 16_000_000_000   // production DB cache
CHECKOUTS   = 30               // checkouts/s sharing the production disk
WORKERS     = [1, 4, 16, 64]
```

Derived inputs:

```
storage = 'row' | 'col' | 'comp'                       // anything else → 'col'
k       = clamp(round(cols), 1, 20)
dates   = 'all' | 'monthNo' | 'monthPart' | 'dayPart'  // anything else → 'all'
W       = storage == 'row' ? 1 : (WORKERS includes w ? w : 16)
```

**1. Rows**

```
readShare = { all: 1, monthNo: 1, monthPart: 1/12, dayPart: 1/360 }[dates]   // what the engine reads
needShare = { all: 1, monthNo: 1/12, monthPart: 1/12, dayPart: 1/360 }[dates] // what the query wants
rowsRead  = ROWS × readShare      // 100,000,000 · 8,333,333.3 · 277,777.8
rowsNeed  = ROWS × needShare
```

**2. Bytes**

```
bytesPerRow = row: ROW_B (200) · col: k × RAW_B · comp: k × COMP_B
bytes       = rowsRead × bytesPerRow                 // never 0: smallest = 277,777.8 × 2 = 555,556 B
fewer       = TABLE_B / max(bytes, 1)                // × fewer than a full row-store scan
```

**3. Time and cost**

```
scanS    = bytes / (W × MBPS)
cost     = storage == 'row' ? none : bytes / 1e12 × PRICE_TB
per1000  = cost × 1000
```

**4. Production DB impact (row store only)**

```
row:  busyS = scanS;  waited = round(scanS × CHECKOUTS);  evicted = min(bytes, CACHE_B)
col / comp: none
```

**Clamps and guards:**
- `storage`, `dates` and `W` come from fixed lists with fallbacks; `k` is rounded and clamped 1 … 20, so `bytes > 0` always and `W × MBPS ≥ 400,000,000`: no division by zero. `fewer` divides by `max(bytes, 1)`.
- Ranges reached (checked by enumeration): `bytes` from **556 KB** (comp, k 1, last day) to **20.0 GB**; `scanS` from **21.7 µs** (that case at 64 workers) to **50.0 s** (row store full year, or column store k 20 at 1 worker); `cost` from **$0.0000028** to **$0.10**; `fewer` from **1×** to **36,000×**; `waited` at most **1,500**.
- Every displayed number passes `finite()`. Formats: bytes in decimal units with 3 significant figures (`20.0 GB`, `2.00 GB`, `400 MB`, `33.3 MB`, `556 KB`); time `{x.x} s` when ≥ 1 s, `{x.x} ms` when ≥ 1 ms, otherwise `{n} µs`; cost with 2 decimals when ≥ $0.01, otherwise 2 significant figures (`$0.00017`); rows rounded with commas; `fewer` rounded with commas.
- **Saturation label:** on the row store the production disk is 100% busy for the whole scan, so the Production DB metric reads `saturated for {scanS} · ~{waited} checkouts waited · {evicted} of 16 GB cache evicted`. The Cost metric reads `not billed per byte: runs on the production DB`. Never `$0` or `NaN`.

### Metrics row (6)

| Metric | Value | Tone |
|---|---|---|
| Bytes scanned | `{bytes}` with hint "{rowsRead} rows × {bytesPerRow} B per row" | ok ≤ 1 GB, warn ≤ 10 GB, bad above |
| Rows read · needed | `{rowsRead} read · {rowsNeed} needed` | ok when equal, warn when read > needed |
| Scan time | `{scanS}` with hint "{bytes} ÷ ({W} × 400 MB/s)" | ok ≤ 1 s, warn ≤ 10 s, bad above |
| Cost (indicative, $5/TB) | `{cost} per query · {per1000} per 1,000 runs`, or the row-store label | neutral; ok when per1000 < $1 |
| Production DB | `untouched` or the saturation label | ok untouched; bad saturated |
| vs a full row-store scan | `{fewer}× fewer bytes` | neutral; ok when ≥ 10× |

### Presets (3)

Each sets all four controls.

| Name | Storage | Columns | Dates | Workers |
|---|---|---|---|---|
| Report on the production DB | Row store (production DB) | 2 | All 12 months | 16 (unused) |
| Last month, no partitions | Column store | 2 | Last month, not partitioned | 16 |
| Compressed and partitioned | Column store + compression | 2 | Last month, partitioned | 16 |

**1. Report on the production DB**

| Quantity | Arithmetic | Value |
|---|---|---|
| Bytes scanned | 100,000,000 × 200 B (whole rows) | **20.0 GB** (bad) |
| Rows read · needed | readShare 1, needShare 1 | **100,000,000 read · 100,000,000 needed** |
| Scan time | 20 × 10⁹ ÷ (1 × 400 × 10⁶) | **50.0 s** (bad) |
| Cost | | **not billed per byte: runs on the production DB** |
| Production DB | busy 50 s; 50 × 30 = 1,500; min(20 GB, 16 GB) | **saturated for 50.0 s · ~1,500 checkouts waited · 16.0 GB of 16 GB cache evicted** (bad) |
| vs full row scan | 20 GB ÷ 20 GB | **1× fewer bytes** |

**2. Last month, no partitions**

| Quantity | Arithmetic | Value |
|---|---|---|
| Bytes scanned | 100,000,000 × 2 × 10 B | **2.00 GB** (warn) |
| Rows read · needed | read all; need 100,000,000 ÷ 12 | **100,000,000 read · 8,333,333 needed** (warn) |
| Scan time | 2 × 10⁹ ÷ (16 × 400 × 10⁶) = 2 ÷ 6.4 | **312.5 ms** (ok) |
| Cost | 2 × 10⁹ ÷ 10¹² × 5 = 0.01; × 1,000 | **$0.01 per query · $10.00 per 1,000 runs** |
| Production DB | | **untouched** (ok) |
| vs full row scan | 20 ÷ 2 | **10× fewer bytes** |

**3. Compressed and partitioned**

| Quantity | Arithmetic | Value |
|---|---|---|
| Bytes scanned | 8,333,333.3 × 2 × 2 B = 33,333,333 B | **33.3 MB** (ok) |
| Rows read · needed | 100,000,000 ÷ 12 both | **8,333,333 read · 8,333,333 needed** (ok) |
| Scan time | 33,333,333 ÷ 6.4 × 10⁹ = 0.0052083 s | **5.2 ms** (ok) |
| Cost | 33,333,333 ÷ 10¹² × 5 = 0.00016667; × 1,000 = 0.1667 | **$0.00017 per query · $0.17 per 1,000 runs** (ok) |
| Production DB | | **untouched** (ok) |
| vs full row scan | 20 × 10⁹ ÷ 33,333,333 | **600× fewer bytes** |

Default state (no preset): Column store, 2 columns, All 12 months, 16 workers → **2.00 GB**; **100,000,000 read · 100,000,000 needed**; **312.5 ms**; **$0.01 per query · $10.00 per 1,000 runs**; **untouched**; **10× fewer bytes**.

### Try This in 60 Seconds (3 missions)

1. Load **Report on the production DB**: **20.0 GB**, **50.0 s**, about **1,500** checkouts waited and the whole 16 GB cache evicted. Switch Storage to `Column store`: **2.00 GB** in **312.5 ms** for **$0.01**, and production is untouched. Set Workers to 1: **5.0 s**, a fair one-machine comparison (10× faster, from 10× fewer bytes). Now slide Columns to 20: **20.0 GB**, **50.0 s**, **$0.10**: a `SELECT *` throws the column store's advantage away.
2. Load **Last month, no partitions**: you read **100,000,000** rows to use **8,333,333**. Switch Dates to `Last month, partitioned`: **167 MB**, **26.0 ms**, **$0.00083** (**$0.83** per 1,000 runs), 12× less. Set Workers to 64: **6.5 ms**, and the cost stays **$0.00083**: workers buy speed, not savings.
3. Load **Compressed and partitioned**: **33.3 MB**, **5.2 ms**, **600×** fewer bytes. Switch Storage to `Row store (production DB)`: the same pruned month is **1.67 GB** and **4.2 s**, about **125** checkouts wait. Back to `Column store + compression`, slide Columns to 20: **333 MB**, **52.1 ms**, **$0.0017** per query, 10× the 2-column query. Finally Columns back to 2 and Dates to `Last day, partitioned`: **1.11 MB** in **174 µs**.

Arithmetic for the missions: (1) col, k 2, W 16: 2 × 10⁹ ÷ 6.4 × 10⁹ = 0.3125 s; W 1: 2 × 10⁹ ÷ 4 × 10⁸ = 5 s; k 20, W 1: 10⁸ × 200 = 2 × 10¹⁰ B ÷ 4 × 10⁸ = 50 s; cost 0.02 TB × 5 = $0.10. (2) partitioned month: 8,333,333.3 × 20 B = 166,666,667 B → 167 MB; ÷ 6.4 × 10⁹ = 0.026042 s; cost 1.6667 × 10⁻⁴ TB × 5 = $0.00083333; W 64: ÷ 25.6 × 10⁹ = 0.0065104 s. (3) row, partitioned month: 8,333,333.3 × 200 = 1,666,666,667 B → 1.67 GB; ÷ 4 × 10⁸ = 4.1667 s; × 30 = 125 checkouts; evicted 1.67 GB. comp, k 20: 8,333,333.3 × 40 = 333,333,333 B; ÷ 6.4 × 10⁹ = 0.052083 s; cost $0.0016667 ($1.67 per 1,000). comp, k 2, last day: 277,777.8 × 4 = 1,111,111 B; ÷ 6.4 × 10⁹ = 0.00017361 s = 174 µs; cost $0.0000056; 18,000× fewer bytes.

### Explain why (events, one line each)

- Row store, always: "The production database stores each order as one 200 B row, so a query that needs {k} column(s) still reads all 20: {bytes}."
- Row store, always: "One machine reads 400 MB/s, so the scan keeps its disk busy for {scanS}. Checkout shares that disk: about {waited} checkouts (30/s) waited behind the report."
- Row store, `bytes ≥ CACHE_B`: "The scan pushed {bytes} through a 16 GB cache: every hot page checkout needed was evicted, and the next checkouts must re-read them from disk."
- Row store, `bytes < CACHE_B`: "{evicted} of the 16 GB cache was replaced by report pages that checkout will never ask for."
- Column store, always: "A column store keeps each column in its own file: {k} of 20 columns = {k × bytes per value} B per row instead of 200 B."
- Column stores, `k = 20`: "All 20 columns are read, so the column store reads as many raw bytes as a row store. Name only the columns you need; `SELECT *` costs {per1000} per 1,000 runs."
- Comp: "Compressed columns average 2 B per value instead of 10 B (5×, indicative): dictionary codes and run-length counts replace repeated values."
- `monthNo`: "The query wants 1 month, but the table isn't split by date: all 12 months ({rowsRead} rows) are read and 11 of every 12 rows are thrown away."
- `monthPart` / `dayPart`: "Partition pruning: only {30 | 1} of 360 daily partitions are opened ({rowsRead} rows); the others are never read."
- Column stores, always: "{W} worker(s) × 400 MB/s = {W × 0.4} GB/s, so {bytes} takes {scanS}. Workers change the time, not the bytes billed."
- Column stores, always: "Billed by bytes scanned: {bytes} × $5 per TB = {cost}; 1,000 runs cost {per1000}."
- Column stores, always: "The warehouse reads last night's copy, so the production database does no work, and the answer is up to a day old."
- Column stores, `W = 1` and `scanS > 1`: "One worker at 400 MB/s needs {scanS}; 16 workers would take {scanS ÷ 16}, for the same {cost}."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. Keep OLTP and OLAP apart: once reports read more than the production database's cache, copy the data nightly into a column-store warehouse (a read replica is enough before that).
2. Estimate every analytical query as rows after pruning × columns read × bytes per value; that one number gives the time (÷ workers × MB/s) and the bill (× $ per TB).
3. Partition by date, name only the columns you need, sort by the next most common filter, and pre-aggregate dashboards that run thousands of times.

### Mainstream tools (indicative; from memory, not verified against sources)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| Google BigQuery (gcp) | Serverless column-store warehouse; no machines to size, billed on demand per TB scanned or by reserved capacity | Huge scans with zero setup; partitioned and clustered tables cut bytes billed; materialised views | `SELECT *` and unpartitioned tables are billed in full; `LIMIT` doesn't reduce bytes billed; a small minimum bill per query (indicative) |
| Snowflake (aws/azure/gcp) | Managed warehouse that stores compressed columnar micro-partitions and runs queries on "virtual warehouses" you size and start | Separate compute per team on the same data; per-block min/max pruning; automatic clustering (paid) | Billed per second while a virtual warehouse runs, so idle-but-running compute costs money; set auto-suspend |
| Amazon Redshift (aws) | Columnar warehouse on a cluster of nodes (or serverless); data split across nodes by a distribution key | Familiar PostgreSQL-like SQL; sort keys give zone-map skipping; tight AWS integration | A poor distribution or sort key means skew and full scans; provisioned clusters must be sized and resized |
| ClickHouse (oss) | Open-source column store that runs on your own machines (or a hosted service) | Very fast scans and aggregations; strong compression; sorted tables with a sparse index of min/max per block | Built for big batch inserts, not single-row updates; you operate it yourself unless hosted |
| DuckDB (oss) | Embedded column store that runs inside your process, like SQLite for analytics | Analysing GB-sized files on a laptop; reads Parquet directly; no server at all | One machine; not a shared warehouse for many concurrent users |
| Apache Parquet (oss) | A columnar *file format*, not a database: columns stored in chunks with dictionary/run-length encoding and min/max statistics | The common format warehouses and DuckDB read and write; keeps analytics data portable in object storage (F20) | Files are immutable; many tiny files are slow to list and open (M21's problem) |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-21-columnar-olap`

| Plain-English intuition | Mastery term |
|---|---|
| "One long sheet per subject" | Columnar layout: column chunks inside Parquet / ORC row groups; bytes read = columns × rows that survive pruning |
| "'B ×300' and short codes for long names" | Dictionary, run-length and bitmap encoding; Plain + Snappy vs Dictionary + RLE + Zstd |
| "One drawer per term" | Partition pruning on a low-cardinality, always-filtered key (usually the day) |
| "Each block's first and last date on its label" | Min/max statistics in file footers or table metadata; clustering / sort keys and compaction into large sorted files |
| "Many clerks reading their own pile of sheets" | MPP scan workers; shuffle vs broadcast joins; skew |
| "Copy last night's records into the archive" | Batch commits into Lakehouse table formats (Iceberg, Delta, Hudi); small files; copy-on-write vs merge-on-read |

What changes at massive scale (`changes`, exactly 3):

1. Engines process compressed columns in batches of thousands of values at a time (vectorised execution) and rebuild full rows only for the few that survive the filters (late materialisation).
2. Joins and `GROUP BY` across hundreds of workers must move rows over the network (a shuffle): broadcast the small side, prune before joining, and watch for one worker getting most of the data (skew).
3. Tables become thousands of immutable files in object storage under a table format: frequent loads create small files that compaction must merge into large sorted ones, and updates choose between rewriting whole files and writing delete files that readers merge.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f30-olap-warehouses-101-`)

**`f30-olap-warehouses-101-q1` (scenario).** CampusPay's analysts run revenue queries on the production PostgreSQL several times a day. Each one sums `amount_cents` over the whole 20 GB `orders` table, and during those minutes checkout slows down for everyone. What is the best fix?
- A. Add an index on every column the analysts filter on.
- B. Copy `orders` nightly into a column-store warehouse and point the analysts there. **(correct)**
- C. Double the production database's cache from 16 GB to 32 GB.
- D. Ask the analysts to add `LIMIT 100` to every query.
- *Hint:* How many bytes must a full-year `SUM` read in each option, and on which machine?
- *Explanation:* In a column store the query reads 2 of 20 columns, 2 GB (400 MB compressed), on separate machines, and production does no work at all (B). Indexes (A) don't help a query that needs every row: the planner scans anyway (F04), and every extra index slows every checkout insert. A 32 GB cache (C) still has 20 GB streaming through it on the same disk for 50 s, evicting most of the hot pages, and the table keeps growing. `LIMIT` (D) trims the rows *returned*; the `SUM` still reads all 100 million rows.

**`f30-olap-warehouses-101-q2` (scenario).** An `events` table has **1,000,000,000** rows and **50** columns averaging **8 B** each, stored uncompressed in a column store billed **$5 per TB** scanned. A query reads **4** columns with no date filter. How many bytes does it scan, and what does it cost?
- A. 400 GB, $2.00.
- B. 32 GB, $0.16. **(correct)**
- C. 3.2 GB, $0.016.
- D. 32 GB, $160.
- *Hint:* Rows × columns read × bytes per value; then convert bytes to TB (10¹²).
- *Explanation:* 1,000,000,000 × 4 × 8 B = 32,000,000,000 B = 32 GB = 0.032 TB; × $5 = $0.16 (B). A reads all 50 columns (1,000,000,000 × 50 × 8 = 400 GB), which is what a row store would do. C drops a factor of 10 in the bytes. D has the right bytes but charges $5 per GB instead of per TB, a 1,000× unit slip.

**`f30-olap-warehouses-101-q3` (scenario).** The warehouse's `orders` table is partitioned by `order_date`. `SELECT SUM(amount_cents) FROM orders WHERE student_id = 4711` (all time) matches about 2,000 rows but is billed for **2 GB**: the whole of both columns, stored uncompressed. What's the best explanation and fix?
- A. Partition pruning only skips by `order_date`, so every partition is read; sorting rows by `student_id` inside each partition lets zone maps skip the blocks whose min/max can't contain 4711. **(correct)**
- B. Partition by `order_date` and `student_id`, so each student has their own partitions.
- C. Use 64 workers instead of 16 so less data is read.
- D. Nothing can be done: a column store always reads every row of the columns it needs.
- *Hint:* Which filter does each skipping tool look at?
- *Explanation:* The filter isn't on the partition column, so all 360 partitions are opened; with rows sorted by `student_id`, each block's min/max covers a narrow range of students and most blocks are skipped (A). B creates 360 × 50,000 = 18 million tiny partitions, far too many to track and open. More workers (C) change the time, not the bytes billed. D is wrong exactly because of zone maps: when data is sorted by the filter column, whole blocks are never read.

**`f30-olap-warehouses-101-q4` (scenario).** CampusPay loads the warehouse with a nightly ETL job at 02:00. At 16:00 on Friday the dean's "this week" dashboard is missing today's sales, and a teammate proposes inserting each order into the warehouse the moment it happens. What do you say?
- A. The dashboard is broken: a warehouse should always show live data.
- B. It's expected: a nightly batch leaves the warehouse up to a day behind. If the dean really needs today, load in small batches more often (say hourly); one-by-one inserts write to every column file per row and pile up tiny pieces. **(correct)**
- C. Agree: column stores take single-row inserts as cheaply as row stores.
- D. Point the dashboard at the production database so it's always current.
- *Hint:* When was the last batch loaded, and what does one inserted row cost a column store?
- *Explanation:* The 02:00 load covered orders up to midnight, so at 16:00 today's 16 hours aren't there yet, by design (B). Loading hourly makes it at most about an hour behind at small cost; per-minute numbers belong to stream processing (F28, F29) and how data gets in at scale is F31. A misreads what a warehouse is. C is wrong: one row means a write to each of 20 column files (277,778 orders × 20 = 5.6 million small writes a day). D brings back the 50 s scans that slowed checkout in the first place.

### Mini-design prompt (`defend`-style, id `f30-olap-warehouses-101-design`)

**Prompt.** "CampusSwap" is a campus marketplace with **10,000** users today and a plan for **1,000,000**. The founders want a weekly "revenue by category" report, and every seller wants a dashboard of their own revenue for the last 30 days. Decide where these queries run at both sizes; if you choose a warehouse, design the nightly copy, a star schema (one fact table + 3 dimension tables) and its partitioning; compute the table size per year raw and compressed, the bytes scanned and cost of the weekly query, and the cost of the seller dashboards. Show the arithmetic.

**Numbers (indicative).** **0.2** orders per user per day (2,000/day today, 200,000/day at 1M). Each order row has **20** columns × **10 B** = **200 B**; compressed **2 B** per value (5×). Keep **3** years (365-day years). Production: PostgreSQL, 16 GB cache, 400 MB/s disk; peak = 10× the daily average (F08). Warehouse: 16 workers × 400 MB/s, **$5 per TB** scanned. Sellers: **2%** of users (200 today, **20,000** at 1M), each opening the dashboard **3** times a day.

**Walkthrough answer.**
1. **Today (10,000 users).** 2,000 × 365 = **730,000** rows/year × 200 B = **146 MB/year**, **438 MB** for 3 years: it fits in the 16 GB cache many times over. Even a full 3-year scan is 438 MB ÷ 400 MB/s ≈ **1.1 s**. Run both reports on a read replica (F09); a warehouse would be one more system for no gain.
2. **At 1M users: why production can't do it.** 200,000 × 365 = **73,000,000** rows/year × 200 B = **14.6 GB/year**, **43.8 GB** for 3 years, bigger than the cache. A full scan takes 43.8 GB ÷ 400 MB/s = **109.5 s**; peak checkout is 200,000 ÷ 86,400 × 10 ≈ **23/s**, so about 109.5 × 23 ≈ **2,500** checkouts would wait behind one report on the leader. Move reporting to a warehouse.
3. **Nightly copy (ETL).** At 02:00 a scheduled job (F25) reads yesterday's 200,000 orders from the replica: 200,000 × 200 B = **40 MB**, about 0.1 s of reading. It copies `category_id` onto each order from its listing, and writes **1** new daily partition. The warehouse is up to about a day behind, which a weekly report and a 30-day seller chart can live with.
4. **Star schema.** Fact `orders(order_id, order_date, buyer_id, seller_id, listing_id, category_id, amount_cents, fee_cents, quantity, …)`, 20 columns. Dimensions: `dates` (1,095 rows: day, week, month, semester), `users` (1,000,000 rows × 50 B = **50 MB**: university, year, is_seller), `categories` (**30** rows). `category_id` is denormalised onto the fact (F05), so the weekly report never touches `listings`.
5. **Size per year.** Raw 73,000,000 × 200 B = **14.6 GB**; compressed 73,000,000 × 20 × 2 B = **2.92 GB**. Three years: **43.8 GB** raw → **8.76 GB** compressed. Partition by `order_date` (one partition per day; each is 200,000 × 40 B = 8 MB compressed, small, so monthly partitions with rows sorted by date would work just as well).
6. **Weekly query.** `SELECT c.name, SUM(o.amount_cents) FROM orders o JOIN categories c USING (category_id) WHERE o.order_date >= current_date - 7 GROUP BY c.name`: 3 columns (`order_date`, `category_id`, `amount_cents`). Pruned to 7 days: 7 × 200,000 = 1,400,000 rows × 3 × 2 B = **8.4 MB**, in 8.4 MB ÷ 6.4 GB/s ≈ **1.3 ms**, for 8.4 × 10⁻⁶ TB × $5 = **$0.000042** (a per-query minimum bill may round this up; indicative). Without partitioning: 3 years × 73,000,000 × 6 B = **1.31 GB**, $0.0066, 156× more.
7. **Seller dashboards are where the money goes.** 20,000 sellers × 3 = **60,000** opens a day. On the fact table, each opens 30 days: 30 × 200,000 = 6,000,000 rows × 3 columns (`order_date`, `seller_id`, `amount_cents`) × 2 B = **36 MB** → 60,000 × 36 MB = **2.16 TB/day** = **$10.80/day**, about **$324/month**. Instead, after each nightly load compute a summary table `seller_daily(seller_id, day, revenue, orders)`: 20,000 rows per day. A dashboard then reads 30 × 20,000 = 600,000 rows × 6 B = **3.6 MB** → 216 GB/day = **$1.08/day** (≈ $32/month). Better still, copy `seller_daily` back into PostgreSQL with an index on `(seller_id, day)` (F04): each open reads **30** rows and isn't billed per byte.
8. **What not to do.** Don't insert each order into the warehouse as it happens (20 column-file writes per row), don't partition by seller (20,000 × 1,095 = 21.9 million partitions), and don't let dashboards `SELECT *` (10× the bytes of 2 columns).

**Self-check rubric.**
- You kept the 10,000-user version on PostgreSQL (or a replica) and justified the warehouse only with the 1M-user numbers: 43.8 GB, 109.5 s, ~2,500 checkouts waiting.
- You drew a star schema with one fact table and 3 small dimension tables, and denormalised the one column the main report groups by.
- You computed size per year raw and compressed (14.6 GB → 2.92 GB) and the weekly query's bytes with pruning and only the needed columns (8.4 MB vs 1.31 GB unpartitioned).
- You noticed that a cheap query run 60,000 times a day costs more than the rare big one, and pre-aggregated it (summary table) or served it from an indexed row store.
- You stated the freshness the nightly load gives (up to a day behind) and why one-by-one inserts are the wrong way to make it fresher.

### Glossary (10 terms; every `<Term>` used in the chapter appears here)

| Term | Plain-English definition |
|---|---|
| OLTP | Online transaction processing: the everyday work of an app, many small reads and writes of single rows by key (place order 812, show Priya's record), each touching a few pages. |
| OLAP | Online analytical processing: a few big questions that read millions of rows but only a few columns, and return a small summary (revenue per faculty per month). |
| Data warehouse | A separate database built for OLAP, usually a column store, filled with batch copies of production data; fast for big scans, hours behind, and not meant for single-row work like checkout. |
| Column store | A database that stores each column of a table in its own file, so a query reads only the columns it names; great for scans, slow for fetching or inserting one whole row. |
| Run-length encoding | Compressing a column by storing each run of repeated values once, with its count ("B ×300" instead of 300 B's); works only when equal values sit next to each other. |
| Dictionary encoding | Replacing each repeated value with a small code from a lookup list (Engineering = 0, Science = 1, Arts = 2), so a 10-byte string is stored as 1 byte. |
| Partition pruning | Skipping whole partitions (slices of a table by date) that can't match the query's filter, so "last month" opens 30 of 360 daily partitions. |
| Zone map | A small note per block of rows with the smallest and largest value of a column (min/max), so the engine skips blocks whose range can't match the filter; works when rows are roughly sorted by that column. |
| Star schema | A warehouse layout with one big fact table of events (orders) in the middle and small dimension tables (students, shops, dates) around it that describe them. |
| ETL | Extract, transform, load: a scheduled job that copies data out of the production database, cleans and reshapes it, and loads it into the warehouse in big batches (ELT loads first and transforms inside the warehouse). |

---

## Open questions

1. **One bytes-per-value figure for every column.** Every column is 10 B raw and 2 B compressed (5×), so bytes scale exactly with the column count and "2 of 20 columns = 1/10" holds. Real columns differ a lot (card 3: a sorted low-cardinality column shrinks ~270×, varied prices ~2×); M21 models encodings per column. Row-store page compression is left out.
2. **Toy calendar of 360 days.** 12 × 30 days makes "last month" exactly 1/12 and "last day" 1/360. The mini-design uses 365-day years because it counts real storage.
3. **Row store = the production machine, one worker.** The Workers control is ignored for the row store, so a row vs column comparison at 16 workers mixes two effects; mission 1 sets Workers to 1 for a fair comparison. PostgreSQL's parallel sequential scan (a few workers on one machine) is left out; it would still share the one disk.
4. **Production impact is a stated simplification.** The scan is assumed to hold the disk for its whole duration while 30 checkouts/s wait; "waited" counts checkouts arriving during the scan, not a latency figure. Cache eviction is `min(bytes, 16 GB)`, ignoring scan-resistant cache policies (PostgreSQL uses a small ring buffer for big sequential scans, which softens eviction; indicative). The point, that OLAP and OLTP share one disk and cache, stands.
5. **Pruning is exact.** Partitioned queries read exactly the days asked for; unpartitioned ones read everything. Zone maps are taught (card 5, q3) but not simulated, to stay at 4 controls; a "sorted by date" toggle would show the same effect as partitioning.
6. **Prices and billing rules are indicative.** $5 per TB scanned matches M21's on-demand figure; minimum bills per query or per table, result caching, storage charges and per-second compute billing (Snowflake) are left out of the model and named in the tools table or the mini-design.
7. **Tool facts are from memory.** BigQuery's billing on bytes scanned and `LIMIT` not reducing it, Snowflake micro-partitions and auto-suspend, Redshift distribution and sort keys, ClickHouse's sparse min/max index, DuckDB reading Parquet, and Parquet's encodings and statistics are indicative and were not checked against current docs.
8. **Batch boundaries and cross-references.** F04 (joins, `GROUP BY`, selectivity, index on `(seller_id, day)`), F05 (denormalisation), F06 (background workers vs scan workers), F08 (units, 86,400 s, peak factor), F09 (read replica), F10 (range shards vs date partitions), F12 (cache eviction), F14 (Kafka partitions name clash), F20 (object storage for Parquet), F22 (pages, 400 MB/s, row-oriented B-trees/LSM trees), F23 (dropping time blocks, rollups as pre-aggregation), F25 (scheduling the nightly job), F28 (batch processing; stream for minute-level freshness), F29 (real-time counting) and F31 (how data gets in at scale) are referenced, not re-taught. The analogy (student index cards vs subject mark sheets, filed by term) does not repeat F01–F28's.
