---
slug: f04-sql-and-indexes
id: F04
title: "Databases 101: Tables, Joins, Indexes & How Queries Run"
phase: 0
bridges_to: mastery-13-storage-engines (roadmap says "–"; see Open questions)
---

# F04: Databases 101

Summary line for the chapter header: *How a database finds your rows: tables and keys, joins, and why an index turns a million checks into about twenty.*

All timings are **indicative** toy constants (stated in Tab 2), chosen so the arithmetic is easy to check by hand. They assume the data is already in memory; real systems vary widely.

**Batch scope.** F04 owns tables, keys, joins, scan vs index, selectivity, composite indexes, beginner EXPLAIN, index write cost and the N+1 problem. It does **not** teach transactions or locking (F18), NoSQL models (F05), how an index is laid out on disk or page splits (F22), replication or sharding (F09/F10), connection pools (F06) or caching (F12). Network round trips appear only as "each query from the app costs one round trip" (F01).

### Terms used (wrap the first use in `<Term>`; all 10 are in the glossary)

Table · Primary key · Foreign key · Join · Full table scan · Index · Selectivity · Composite index · Query planner · N+1 query problem

---

## Tab 1: Learn

### Before You Start

1. You can read and write basic SQL: `SELECT name FROM students WHERE email = '…'` and `INSERT INTO …`.
2. You know binary search: in a sorted array of 1,000 items, halving the range finds any item in at most 10 steps (2^10 = 1,024 ≥ 1,000).
3. From F01: every message from your app to another machine (including a database) costs one round trip. That matters for the N+1 card below.

### Everyday Analogy

A library with a million books. To find every book by one author you could walk every shelf and check every spine (a full scan), or open the card catalogue, which is sorted by author, and jump straight to the right drawer (an index). The catalogue has a price: every time a new book arrives, a librarian must file a new card in every catalogue the library keeps (by author, by title, by subject). Lending works the same way: to see who borrowed what, the librarian matches each borrowing slip to a member card by member number (a join).

### Why This Exists

**Problem.** A table is just rows stored one after another. To answer "which student has this email?" the database has nothing better to do than read every row: 1,000,000 checks for one answer. Related facts (students, their enrollments) also live in separate tables, and your app needs them combined.

**Fix.** Keys give every row an identity and link tables; a join combines linked rows in one query. An index keeps a sorted copy of one or more columns with a pointer to each row, so the database jumps to a match in about 20 steps instead of 1,000,000.

**When not to use it.** Don't index a column whose filter matches a large share of the table (reading everything is cheaper), a tiny table, or a column you never search by: every index slows every `INSERT`.

### Follow One Request (StepTrace)

Toy setup: `students` has 1,000,000 rows and an index on `email`. Query: `SELECT name FROM students WHERE email = 'maya@uni.example';`

| # | label | detail |
|---|---|---|
| 1 | Parse | The database checks the SQL is valid and that table `students` and column `email` exist. No rows touched yet: 0. |
| 2 | Plan | The query planner sees an index on `email` and estimates 1 matching row. Reading all 1,000,000 rows vs about 21 looks through the index: it picks the index. `EXPLAIN` would print `Index Scan using students_email_idx`. |
| 3 | Index lookup | The index is a sorted tree. Each comparison halves what is left: 1,000,000 → 500,000 → … → 1 after ceil(log2 1,000,000) = ceil(19.93) = **20** comparisons. The entry points to row #48,213. |
| 4 | Fetch row | The database reads row #48,213 from the table: **1** row fetched. |
| 5 | Return | One row (`Maya`) goes back to your app. Work done: 20 + 1 = **21** looks, instead of 1,000,000 for a full scan. |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **Tables, rows, columns, primary key**
   - *definition:* A table is a grid: each row is one thing (a student), each column is one fact about it (name, email). The primary key is the column whose value is unique and never empty, so it names exactly one row.
   - *example:* A 10-row `students` table with columns `id, name, email, dept, year`. `id` is the primary key: `id = 7` is exactly one student. `dept = 'CS'` might be 4 of the 10 rows, so `dept` can't be a key.
   - *gotcha:* Pick a key that never changes. If email were the primary key, a student changing email would have to update every other table that points at them.

2. **Foreign key**
   - *definition:* A column in one table that must hold a primary-key value from another table. It is how tables point at each other, and the database refuses values that point at nothing.
   - *example:* `enrollments(student_id, course)` with `student_id` referencing `students.id`. Students 1, 2, 3 exist, so inserting `(4, 'DB101')` is rejected: there is no student 4.
   - *gotcha:* A foreign key checks values; it does not make lookups fast. PostgreSQL does not create an index on the referencing column for you (MySQL InnoDB does), so "all enrollments of student 2" can still be a full scan.

3. **Inner join vs left join**
   - *definition:* A join combines rows from two tables where a column matches. An inner join keeps only rows that matched; a left join keeps every row of the left table and fills missing matches with `NULL`.
   - *example:* Students: 1 Asha, 2 Ben, 3 Chen. Enrollments: (1, DB101), (1, OS201), (2, DB101), (2, ML301). `students JOIN enrollments ON students.id = enrollments.student_id` gives **4** rows: Asha×2, Ben×2. `students LEFT JOIN enrollments …` gives **5** rows: the same 4 plus `Chen, NULL`.
   - *gotcha:* `LEFT JOIN … WHERE enrollments.course = 'DB101'` silently drops Chen again, because `NULL = 'DB101'` is not true. Put that condition in the `ON` clause if you want to keep unmatched students.

4. **Full scan vs index lookup**
   - *definition:* A full table scan reads every row and checks the filter. An index is a separate sorted tree of one column's values, each pointing at its row, searched like binary search in about log2(n) comparisons.
   - *example:* 10 rows, find one email. Scan: up to **10** rows checked. Sorted index of 10 emails: ceil(log2 10) = ceil(3.32) = **4** comparisons + 1 row fetch. At 1,000,000 rows: scan **1,000,000** vs ceil(log2 1,000,000) = **20** comparisons + 1 fetch = **21**.
   - *gotcha:* On the 10-row table the saving is 10 vs 5: nothing. Indexes matter when tables are large; the planner may ignore an index on a tiny table, and that is correct.

5. **Selectivity**
   - *definition:* How many rows match a filter, as a share of the table. Few matches = highly selective = an index helps. Many matches = a scan is often cheaper, because jumping to scattered rows one by one costs more per row than reading them in order.
   - *example:* 1,000,000 students. `email = '…'` matches 1 row (0.0001%): index. `dept = 'CS'` matches 200,000 rows (20%): fetching 200,000 scattered rows at 10× the per-row cost of a scan (our toy constants) = 2,000,000 units vs 1,000,000 for the scan. `EXPLAIN` shows `Seq Scan on students` even though an index on `dept` exists.
   - *gotcha:* "Seq Scan" in `EXPLAIN` is not automatically a bug. Check how many rows match first; if it is a large share, the planner made the right call.

6. **Composite index and the leftmost-prefix rule**
   - *definition:* An index on several columns, sorted by the first column, then by the second within each first value (like a phone book sorted by surname, then first name). It can only be searched starting from its leftmost column.
   - *example:* Index on `(dept, year)` over 10 students sorted as `(Bio,1) (Bio,3) (CS,1) (CS,2) (CS,2) (CS,4) (Math,1) (Math,2) (Math,3) (Math,4)`. `dept='CS' AND year=2` jumps straight to the 2 rows; `dept='CS'` alone jumps to the 4 CS rows; `year=2` alone cannot jump, because year-2 rows are scattered across departments.
   - *gotcha:* Column order matters. An index on `(email, dept)` contains `dept`, but a query on `dept` alone cannot use it to jump.

7. **Every index costs every write**
   - *definition:* Each index is its own sorted structure. Every `INSERT` writes the row and then files a new entry into every index on the table, each in its sorted place.
   - *example:* `listings` with a primary key index plus 3 more indexes: 1 row + 4 index entries = **5** writes per `INSERT`. At 1,000 inserts/s that is 5,000 writes/s instead of 1,000.
   - *gotcha:* An index nobody queries still pays this cost on every write, and takes space. Delete indexes you don't use.

8. **The N+1 query problem**
   - *definition:* Your app runs 1 query to get a list, then 1 more query per item in a loop: N+1 queries, each paying a round trip, where one join would do.
   - *example:* A page shows 50 listings with seller names. Loop version: 1 + 50 = **51** queries; at 1 ms round trip each (same data center, indicative) that is about **51 ms** of waiting. One `JOIN users ON users.id = listings.seller_id`: **1** query, about **1 ms** plus the same database work.
   - *gotcha:* ORMs (code libraries that turn rows into objects) often do this silently when you access `listing.seller` inside a loop. Count queries per page in your logs.

### Common Beginner Myths

- **Myth: "Adding an index always makes a query faster."** If the filter matches a large share of rows, the planner scans anyway; meanwhile every `INSERT` got slower.
- **Myth: "Index every column and you've covered every query."** A query on `dept AND year` wants one composite index in the right order, and each extra index taxes every write.
- **Myth: "Joins are slow, so fetch rows and loop in the app."** The loop is the slow part: 51 round trips instead of 1. Databases are built to join.
- **Myth: "Rows come back in primary-key (or insert) order."** Without `ORDER BY`, the database may return rows in any order, and the order can change between runs.

---

## Tab 2: Play

### Concept: "Query Cost Explorer"

One fixed query on a `students` table:

```sql
SELECT * FROM students WHERE dept = 'CS' AND year = 2;
```

The sandbox (plain divs + SVG) shows:
- **Table strip:** 100 cells, each standing for `n / 100` rows. Cells the plan examines are `sky`; cells holding returned rows are `emerald`.
- **Index tree:** a small stack of `depth` levels (one per comparison), drawn only when the plan uses an index; dimmed when an index exists but is not used.
- **Cost comparison:** two horizontal bars, "Scan estimate" and "Index estimate" (when a usable index exists), so the learner sees why the planner picked one.
- **Simplified EXPLAIN line** (mono text, marked "simplified; real output has more fields").
- **Metrics row** (6, below).

One idea: **cost = rows examined; an index wins only when few rows match, and every index is paid for on every write.**

### Controls (4)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Table rows | Segmented | `1k` / `10k` / `100k` / `1M` / `10M` (1,000 … 10,000,000) | `1M` | How many students are in the table. |
| Index | Segmented | `None` / `(dept)` / `(dept, year)` / `(email, dept)` | `None` | Which index exists to help this query. |
| Matching rows | Segmented | `1 row` / `0.1%` / `1%` / `5%` / `20%` | `1 row` | Share of the table that is CS *and* year 2. |
| Extra indexes | Slider | 0 to 5, step 1 | 0 | Other indexes on the table that this query never uses. |

### Model (pure `simulate()`, no randomness)

Constants (all **indicative**):

```
SCAN_US    = 0.1     // µs to read and check one row in a sequential scan (10M rows/s)
RANDOM_US  = 1       // µs per index comparison or per row fetched by jumping (10× a scan row)
ROW_US     = 1       // µs to append one new row on INSERT
YEAR_SPLIT = 4       // years are spread evenly, so dept='CS' matches 4× the rows of dept='CS' AND year=2
CEILING_MS = 10000   // display ceiling
```

Formulas:

```
n        = clamp(rowsOption, 1, 10_000_000)                    // from the fixed list
depth    = n >= 2 ? ceil(log2(n)) : 1                          // guard: never log2(0); n=1 gives 1, not 0
p        = matchOption == '1 row' ? 0 : clamp(pct / 100, 0, 1)
m        = matchOption == '1 row' ? 1 : clamp(round(n * p), 1, n)   // rows returned, at least 1
lead     = min(n, YEAR_SPLIT * m)                              // rows with dept='CS'
extra    = clamp(round(extraIndexes), 0, 5)

usable   = index in {'(dept)', '(dept, year)'}                 // (email, dept): leading column not in WHERE
fetched  = index == '(dept, year)' ? m
         : index == '(dept)'       ? lead                      // fetch all CS rows, then discard wrong years
         : 0

scanUs   = n * SCAN_US
indexUs  = usable ? (depth + fetched) * RANDOM_US : +∞ (never chosen; not displayed)
plan     = usable && indexUs < scanUs ? 'Index Scan' : 'Seq Scan'   // tie → Seq Scan
examined = plan == 'Index Scan' ? depth + fetched : n
queryUs  = plan == 'Index Scan' ? indexUs : scanUs
queryMs  = min(finite(queryUs / 1000), CEILING_MS)

indexCount     = extra + (index != 'None' ? 1 : 0)             // (email, dept) still counts: it must be maintained
writesPerInsert= 1 + indexCount
insertUs       = ROW_US + indexCount * (depth + 1) * RANDOM_US // walk down each tree, then add the entry
selectivityPct = 100 * m / max(n, 1)
```

**Crossover rule (exact):** the planner uses a usable index only when `(depth + fetched) × 1 < n × 0.1`, i.e. roughly when the index fetches fewer than 10% of the table. Ties go to the scan.

Note: `indexUs = +∞` is internal only (used in the comparison). It is never put in a metric, bar or label; the Index estimate bar is hidden when `!usable`.

**Clamps and guards:**
- `n` clamped to 1…10,000,000; `depth` uses `n >= 2` before `log2`, so `log2(0)` (−∞) and `log2(1) = 0` never reach the UI.
- `p` clamped 0…1; `m` clamped 1…n, so "rows returned" is never 0 and `lead` never exceeds `n`.
- `extra` rounded and clamped 0…5.
- Every displayed number passes `finite()` (non-finite → ceiling). `selectivityPct` and cell counts divide by `max(n, 1)`.
- Cost bars divide by `max(scanUs, indexUs if usable, 1)`.
- Table-strip cells: `examinedCells = plan == 'Seq Scan' ? 100 : clamp(ceil(100 * fetched / n), 1, 100)`; `returnedCells = clamp(ceil(100 * m / n), 1, 100)`.
- Saturation: if `queryMs >= CEILING_MS` show `>10 s (saturated)`. With the control ranges above the largest possible value is 10,000,000 × 0.1 µs = 1,000 ms, so this is a guard only.

**Time formatting:** below 1,000 µs show `{round(µs)} µs`; otherwise `{ms} ms` with at most 2 decimals, trailing zeros trimmed (`1.02 ms`, `100 ms`, `200.02 ms`).

### Metrics row (6)

| Metric | Value | Tone |
|---|---|---|
| Plan | `Seq Scan` / `Index Scan via {index}` | neutral |
| Rows examined | `examined` (with `n` rows in table) | ok if `examined ≤ n / 100`, warn otherwise |
| Query time (indicative) | `queryUs` formatted | ok < 1 ms, warn 1–100 ms, bad ≥ 100 ms |
| Rows returned | `m of n ({selectivityPct}%)` | neutral |
| Writes per INSERT | `writesPerInsert` | ok ≤ 2, warn 3–4, bad ≥ 5 |
| INSERT time (indicative) | `insertUs` formatted | neutral |

### Simplified EXPLAIN line

- Seq Scan: `Seq Scan on students  Filter: (dept = 'CS' AND year = 2)  rows examined={n}`
- Index via `(dept, year)`: `Index Scan using students_dept_year_idx on students  rows examined={depth + m}`
- Index via `(dept)`: `Index Scan using students_dept_idx on students  Filter: (year = 2)  rows removed by filter={lead - m}`

### Presets (3)

Each sets all four controls.

| Name | Rows | Index | Matching | Extra | Expected output |
|---|---|---|---|---|---|
| No index, one student | 1M | None | 1 row | 0 | see below |
| Composite, narrow filter | 1M | (dept, year) | 0.1% | 0 | see below |
| Index that stops helping | 1M | (dept) | 5% | 3 | see below |

Shared: `n = 1,000,000`, `depth = ceil(log2 1,000,000) = ceil(19.93) = 20`, `scanUs = 1,000,000 × 0.1 = 100,000 µs = 100 ms`.

**1. No index, one student**

| Quantity | Arithmetic | Value |
|---|---|---|
| m | "1 row" | 1 |
| usable | None | no |
| Plan | no usable index | **Seq Scan** |
| Rows examined | n | **1,000,000** |
| Query time | 1,000,000 × 0.1 µs | **100 ms** |
| Rows returned | 1 / 1,000,000 | **1 of 1,000,000 (0.0001%)** |
| Writes per INSERT | 1 + 0 | **1** |
| INSERT time | 1 + 0 × 21 | **1 µs** |

**2. Composite, narrow filter**

| Quantity | Arithmetic | Value |
|---|---|---|
| m | round(1,000,000 × 0.001) | 1,000 |
| fetched | m | 1,000 |
| indexUs | (20 + 1,000) × 1 | 1,020 µs |
| Plan | 1,020 < 100,000 | **Index Scan via (dept, year)** |
| Rows examined | 20 + 1,000 | **1,020** |
| Query time | 1,020 µs | **1.02 ms** |
| Rows returned | 1,000 / 1,000,000 | **1,000 of 1,000,000 (0.1%)** |
| Writes per INSERT | 1 + (0 + 1) | **2** |
| INSERT time | 1 + 1 × (20 + 1) | **22 µs** |

**3. Index that stops helping**

| Quantity | Arithmetic | Value |
|---|---|---|
| m | round(1,000,000 × 0.05) | 50,000 |
| lead (fetched) | min(1,000,000, 4 × 50,000) | 200,000 |
| indexUs | (20 + 200,000) × 1 | 200,020 µs (≈ 200.02 ms) |
| Plan | 200,020 ≥ 100,000 | **Seq Scan** (index exists but loses) |
| Rows examined | n | **1,000,000** |
| Query time | 100,000 µs | **100 ms** |
| Rows returned | 50,000 / 1,000,000 | **50,000 of 1,000,000 (5%)** |
| Writes per INSERT | 1 + (3 + 1) | **5** |
| INSERT time | 1 + 4 × 21 | **85 µs** |

### Try This in 60 Seconds (3 missions)

1. Load **No index, one student**, then set Index to `(dept, year)`: rows examined drop from 1,000,000 to 21 (20 + 1) and query time from 100 ms to 21 µs, while writes per INSERT rise from 1 to 2.
2. Load **Composite, narrow filter**, then set Index to `(email, dept)`: the plan falls back to Seq Scan, rows examined jump from 1,020 to 1,000,000 (leftmost-prefix rule), and writes per INSERT stay at 2 because the useless index is still maintained.
3. Load **Index that stops helping**, then slide Extra indexes from 3 to 0: writes per INSERT drop from 5 to 2 and INSERT time from 85 µs to 22 µs, while the query stays at 100 ms: those indexes never helped it.

### Explain why (events, one line each)

- No index: "No index on dept, so the database reads all {n} rows and checks each one."
- Unusable composite: "Index (email, dept) is sorted by email first. Your query has no email, so it can't jump to dept = 'CS' (leftmost-prefix rule): full scan."
- Index used: "Index lookup: {depth} comparisons (ceil(log2 {n})) to find the first match, then {fetched} rows fetched."
- `(dept)` used: "The dept index fetched {lead} CS rows, then threw away {lead − m} from other years. A (dept, year) index would fetch only {m}."
- Planner chose scan over a usable index: "Index would cost {depth} + {fetched} = {depth+fetched} looks at 1 µs ({indexUs}); a scan reads {n} rows at 0.1 µs ({scanUs}). {round(100·fetched/n)}% of the table must be fetched, so the scan is cheaper."
- Small table: (when plan is Seq Scan with a usable index and n ≤ 10,000) "The table is small: reading all {n} rows costs only {scanUs}."
- Write cost (indexCount ≥ 3): "Each INSERT writes the row plus {indexCount} index entries = {writesPerInsert} writes."
- Ceiling: "Saturated: shown as >10 s."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. Index the columns you filter or join on when few rows match, then check with `EXPLAIN` that the index is actually used.
2. In a composite index put the columns your queries always filter on first; a query that skips the leading column can't use it.
3. Every index slows every write: drop unused ones, and replace loops of queries with one join.

### Mainstream tools (indicative; from memory, not verified against sources)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| PostgreSQL (oss) | General-purpose relational database | Rich SQL, many index types, a detailed `EXPLAIN` | Foreign keys are not indexed automatically; add the index yourself |
| MySQL with InnoDB (oss) | Popular relational database; InnoDB stores each table sorted by its primary key | Fast primary-key lookups, very widely hosted | Every secondary index stores the primary key, so a wide primary key makes every index bigger |
| SQLite (oss) | Embedded database in a single file, no server | Phones, desktop apps, tests, small sites | One writer at a time; not meant for many app servers sharing one database |
| Amazon Aurora (aws) | Managed MySQL- or PostgreSQL-compatible database | Little admin work, same SQL and indexing rules as the engine it mimics | Billing and some behaviour differ from plain MySQL/PostgreSQL; ties you to AWS |
| Google Cloud SQL (gcp) | Managed MySQL, PostgreSQL or SQL Server | Backups, patching and failover handled for you | Still one primary machine for writes; you choose and pay for its size |
| `EXPLAIN` / `EXPLAIN ANALYZE` | Built-in command that shows the chosen plan | Seeing Seq Scan vs Index Scan and estimated vs actual rows | `EXPLAIN ANALYZE` really runs the query; on an `UPDATE` or `DELETE` it changes data |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-13-storage-engines` (see Open questions)

| Plain-English intuition | Mastery term |
|---|---|
| "The catalogue is a sorted tree you search in about 20 steps" | B-tree index; read amplification (pages touched per lookup) |
| "Every new book means a new card in every catalogue" | Write amplification × (1 + indexes touched) |
| "Walking shelves in order is cheaper per book than jumping around" | Sequential vs random I/O cost |
| "An index card points at where the book sits on the shelf" | Heap tuple pointer vs clustered primary-key index (InnoDB) |
| "Re-shelving a book under a new author means re-filing its cards" | Non-HOT update: new entry in every index |

What changes at massive scale (`changes`, exactly 3):

1. The tree no longer fits in memory, so each level becomes a disk page read and lookups are counted in pages and I/Os, not comparisons.
2. Write volume makes index upkeep the bottleneck: each extra index multiplies bytes written, and the storage engine is chosen for its write vs read cost.
3. Updates leave old row versions and dead index entries behind that background cleanup must remove; when cleanup falls behind, everything slows.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f04-sql-and-indexes-`)

**`f04-sql-and-indexes-q1` (scenario).** An order history page shows 20 orders with each customer's name. The code runs one query for the orders, then one query per order to fetch the customer. Each query is a 2 ms round trip. The page is slow. What is the best fix?
- A. Add an index on `orders.created_at`.
- B. Fetch orders and customer names in one query with `JOIN customers ON customers.id = orders.customer_id`. **(correct)**
- C. Move the database to a bigger server.
- D. Add an index on `customers.name`.
- *Hint:* Count the queries per page, then multiply by the round trip.
- *Explanation:* The page runs 1 + 20 = 21 queries × 2 ms = 42 ms of round trips; one join (B) makes it 1 × 2 ms = 2 ms. An index on `created_at` (A) speeds up a filter the loop doesn't have. A bigger server (C) does not shorten 21 network round trips. An index on `customers.name` (D) doesn't help: the lookups are by `id`, which the primary key already indexes.

**`f04-sql-and-indexes-q2` (scenario).** `orders` has 1,000,000 rows and an index on `status`. `WHERE status = 'delivered'` matches 900,000 rows, and `EXPLAIN` shows `Seq Scan on orders`. Why?
- A. The index is broken and must be rebuilt.
- B. Fetching 900,000 scattered rows through the index costs more than reading all 1,000,000 in order, so the planner chose the scan. **(correct)**
- C. Indexes only work on number columns, not text.
- D. `SELECT` queries always scan; indexes are only used by `UPDATE`.
- *Hint:* What share of the table matches?
- *Explanation:* 90% of rows match, far past the point where jumping row by row is cheaper than a sequential read; with this chapter's toy constants that is 900,000 × 1 µs = 900 ms vs 1,000,000 × 0.1 µs = 100 ms (B). Nothing suggests a broken index (A); the planner is behaving correctly. Text columns are indexed all the time (C), e.g. email. `SELECT` uses indexes whenever they are cheaper (D), as in an email lookup.

**`f04-sql-and-indexes-q3` (scenario).** A marketplace has a composite index on `listings(seller_id, created_at)`. Which query **cannot** use it to jump to the matching rows?
- A. `WHERE seller_id = 7`
- B. `WHERE seller_id = 7 AND created_at > '2026-11-01'`
- C. `WHERE created_at > '2026-11-01'` **(correct)**
- D. `WHERE seller_id = 7 ORDER BY created_at DESC`
- *Hint:* The index is sorted by `seller_id` first.
- *Explanation:* Without `seller_id`, the rows after November 1 are scattered across every seller's section of the index, so C needs a scan (leftmost-prefix rule). A uses the leading column. B uses both columns in order. D jumps to seller 7, whose entries are already sorted by `created_at`, so it reads them in order without a separate sort.

**`f04-sql-and-indexes-q4` (scenario).** Students: 1 Asha, 2 Ben, 3 Chen. Enrollments: (1, DB101), (1, OS201), (2, DB101), (2, ML301). Which query lists exactly the students with no enrollments?
- A. `SELECT s.name FROM students s JOIN enrollments e ON s.id = e.student_id`
- B. `SELECT s.name FROM students s LEFT JOIN enrollments e ON s.id = e.student_id WHERE e.student_id IS NULL` **(correct)**
- C. `SELECT s.name FROM students s LEFT JOIN enrollments e ON s.id = e.student_id WHERE e.course = 'DB101'`
- D. `SELECT s.name FROM students s JOIN enrollments e ON s.id = e.student_id WHERE e.course IS NULL`
- *Hint:* Which join keeps a student who matched nothing, and what does that row look like?
- *Explanation:* The left join keeps Chen with `NULL` enrollment columns, and `IS NULL` keeps only him: 1 row (B). The inner join (A) returns 4 rows, Asha and Ben twice each, and never Chen. C filters on the right table in `WHERE`, which drops Chen and returns Asha and Ben. D's inner join has already dropped Chen, and no matched row has a `NULL` course, so it returns 0 rows.

### Mini-design prompt (`defend`-style, id `f04-sql-and-indexes-design`)

**Prompt.** Design the database for "CampusSwap", a campus marketplace. 10,000 users; about 50,000 listings spread over 20 categories; about 500 new listings a day. At peak, per second: 50 "browse a category, newest first, 20 per page" queries (each showing seller names), 5 "all listings by this seller" queries, 100 "open listing by id" queries, and a few logins by email. Give the tables and keys, the indexes you would add, and at least two indexes you would **not** add, with rows-examined arithmetic.

**Requirements.** One relational database; every peak query examines fewer than 100 rows; no N+1 on the browse page.

**Walkthrough answer.**
1. **Tables and keys.** `users(id PK, email UNIQUE, name, created_at)`; `categories(id PK, name)` with 20 rows; `listings(id PK, seller_id FK → users.id, category_id FK → categories.id, title, price_cents, status, created_at)`.
2. **Open listing by id (100/s).** The primary key is already an index: ceil(log2 50,000) = ceil(15.61) = **16** comparisons + 1 fetch = **17** rows examined (2^16 = 65,536 ≥ 50,000). Nothing to add.
3. **Browse a category, newest first (50/s).** Add composite index `(category_id, created_at)`. Each category holds about 50,000 / 20 = 2,500 listings, already sorted by time inside the index: 16 comparisons + 20 rows = **36** examined. With only `(category_id)`: 16 + 2,500 then a sort to pick 20 = 2,516 examined. With no index: 50,000 + sort.
4. **Seller's listings (5/s).** Add `(seller_id)` (PostgreSQL won't create it for the foreign key). Average 50,000 / 10,000 = 5 listings per seller: 16 + 5 = **21** examined vs 50,000.
5. **Login by email.** The `UNIQUE` constraint on `email` creates an index: ceil(log2 10,000) = ceil(13.29) = **14** + 1 = **15** examined.
6. **Seller names on the browse page.** One query: `listings JOIN users ON users.id = listings.seller_id` filtered by category, `LIMIT 20`. Each of the 20 joined rows uses the users primary key (14 + 1). The loop version would be 1 + 20 = 21 round trips; at 1 ms each (indicative) that is 21 ms vs 1 ms.
7. **Indexes not to add.** `(status)`: about 90% of listings are `active`, so an index on it is never selective. `(title)` for "contains bike": `LIKE '%bike%'` starts with a wildcard, so a sorted index can't jump to it. A separate `(category_id)`: the composite already covers that prefix. `(price_cents)` alone: no stated query filters on price.
8. **Write cost.** `listings` keeps 3 indexes (PK, `(category_id, created_at)`, `(seller_id)`): 1 + 3 = **4** writes per insert. 500 inserts/day × 4 = 2,000 writes/day: negligible.
9. **Sanity check with the sandbox constants.** A full scan of 50,000 rows is 50,000 × 0.1 µs = 5 ms (indicative), so without the browse index, 50 browses/s cost 50 × 5 ms = 250 ms of database time per second. With it: 50 × 36 µs = 1.8 ms. The index buys headroom, not just speed.

**Self-check rubric.**
- You tied every index to a named query, and every query to a rows-examined number you can recompute.
- You put the equality column (`category_id`) before the sort column (`created_at`) in the composite index.
- You named at least two indexes you would not add, with a reason (low selectivity, leading wildcard, redundant prefix, no query).
- You used a join, not a loop, for seller names, and counted the write cost per insert.

### Glossary (10 terms; every `<Term>` used in the chapter appears here)

| Term | Plain-English definition |
|---|---|
| Table | A grid of rows (one per thing) and columns (one per fact about it), like `students`. |
| Primary key | The column whose value is unique and never empty, so it names exactly one row (`id = 7`). |
| Foreign key | A column that must hold a primary-key value from another table, linking the two (`enrollments.student_id` → `students.id`). |
| Join | A query that combines rows from two tables where a column matches; inner keeps only matches, left keeps every left row. |
| Full table scan | Reading every row of a table and checking the filter on each (1,000,000 rows examined for 1,000,000 rows). |
| Index | A separate sorted tree of one or more columns pointing at rows, searched in about log2(n) steps (20 for 1,000,000 rows). |
| Selectivity | How many rows a filter matches, as a share of the table; fewer matches means an index helps more. |
| Composite index | An index on several columns in a fixed order; it can only be searched starting from the leftmost column. |
| Query planner | The part of the database that estimates the cost of each way to run a query and picks the cheapest; `EXPLAIN` shows its choice. |
| N+1 query problem | Running 1 query for a list and then 1 more per item, instead of one join: 51 round trips instead of 1 for 50 items. Unrelated to "N+1 spare servers" in F03. |

---

## Open questions

1. **Mastery bridge target.** `ROADMAP.md` lists F04 as bridging to "–", but every chapter ends with a `BridgeCard`, which needs a `masterySlug`. This spec uses `mastery-13-storage-engines` (B-tree index, read/write amplification, every-index-touched write cost). F22 also bridges there; confirm, or update the roadmap row.
2. **Toy cost constants.** `SCAN_US = 0.1`, `RANDOM_US = 1` (10× ratio) put the scan/index crossover near 10% of the table. Real planners use configurable ratios (PostgreSQL's default `random_page_cost` / `seq_page_cost` is 4, from memory) and count pages, not rows, so their crossover varies a lot. The 10× ratio was chosen to land in the commonly quoted "a few to ~10%" range; all figures are labelled indicative.
3. **Index depth as log2.** The sandbox counts ceil(log2 n) comparisons, i.e. a binary tree. Real indexes have many keys per node and only 3–4 levels for millions of rows; that detail belongs to F22 and is deliberately left out here.
4. **`YEAR_SPLIT = 4`.** The `(dept)` index fetches 4× the final matches, a fixed assumption (4 years, evenly spread). With "1 row" this means 4 CS students, 1 in year 2. Change if you prefer a separate control (would be a fifth).
5. **Leftmost-prefix in the sandbox** is shown only via the `(email, dept)` option, which counts as maintained but unusable. A "query filters on year only" switch would show it more directly but would exceed 4 controls.
6. **Source verification.** No external source was fetched. Tool descriptions, PostgreSQL not auto-indexing foreign keys, InnoDB clustering by primary key and storing it in secondary indexes, and the `EXPLAIN ANALYZE` behaviour are from memory and marked indicative.
