---
slug: f05-nosql-101
id: F05
title: "NoSQL 101: Key-Value, Document, Wide-Column & Graph"
phase: 0
bridges_to: mastery-02-distributed-kv-store (roadmap says "–"; see Open questions)
---

# F05: NoSQL 101

Summary line for the chapter header: *Four ways to store data in the shape of your main question, and what each one gives up compared with SQL.*

All sizes, page sizes and thresholds are **indicative** toy constants (stated in Tab 2), chosen so the arithmetic is easy to check by hand. Real stores vary widely.

**Batch scope.** F05 owns the four NoSQL families (key-value, document, wide-column, graph), "start from your access patterns", embedding vs referencing, denormalisation as duplicate writes, what you give up compared with SQL, and when SQL is still the right default. It does **not** re-teach tables, joins, indexes or N+1 (F04: reference only), how keys are spread over machines or consistent hashing (F10: at most "the partition key also decides which machine holds the data"), replication, quorums or eventual consistency (F09/F11), caching (F12: Redis appears only as a key-value store), transactions and isolation (F18: named only), or storage-engine internals such as LSM trees (F22). Network cost appears only as "each round trip to the database costs time" (F01).

### Terms used (wrap the first use in `<Term>`; all 10 are in the glossary)

Access pattern · Key-value store · Document store · Schema-on-read · Embedding · Wide-column store · Partition key · Clustering key · Graph database · Denormalisation

### Toy dataset (used across Learn)

A tiny social app. Users: **Asha, Ben, Chen**. Posts: Asha wrote p1 (Mon), p2 (Tue), p3 (Wed); Ben wrote p4; Chen wrote p5 (5 posts). Friendships: Asha–Ben and Ben–Chen.

Two requests:
- **R1:** "Show Asha's profile with her 2 latest posts" → Asha, p3, p2.
- **R2:** "Who are friends of Asha's friends?" → Asha's friend is Ben; Ben's friends are Asha and Chen; drop Asha herself → **Chen**.

---

## Tab 1: Learn

### Before You Start

1. From F04: tables, primary keys, joins, and why an index beats a full scan. This chapter compares everything against that SQL baseline.
2. You know hash maps (`map.get("asha")` takes about one step whether it holds 3 entries or 10 million) and JSON objects with nested lists.
3. From F01: every request to a database is a round trip; two requests where the second needs the first's answer cost two round trips.

### Everyday Analogy

Think about how a busy house keeps track of things. Coats go to a coat-check counter where you get a numbered ticket, and you only get your coat back by showing that ticket (key-value); each person has one folder in the filing cabinet with everything about them inside (document), and the household ledger gives each family its own section with entries sorted by date (wide-column). On the corkboard, pins for people are joined by string to show who knows whom, so you can follow the string from friend to friend (graph).

### Why This Exists

**Problem.** In F04 every fact lives once, in a table, and a join stitches facts together for each question. That is flexible, but once data is spread over many machines (F10), a join may have to visit several of them on every request. Some data also fits rows badly: products with different fields, or friendships many hops deep.

**Fix.** NoSQL databases store data in the shape of the question you ask most: one value per key, one document per thing, one sorted section per owner, or people joined by edges. Your main request becomes a single read.

**When not to use it.** If you can't list your main questions yet, or you need ad-hoc reports, joins or updates to many records at once, start with SQL. At 10,000 users one relational database is usually plenty.

*(≈ 135 words.)*

### Follow One Request (StepTrace)

Toy setup: a wide-column table `user_page` with partition key `user_id` and clustering key `created_at` (newest first). Asha's profile is stored as columns shared by her whole partition. Request R1: `SELECT * FROM user_page WHERE user_id = 'asha' LIMIT 2;`

| # | label | detail |
|---|---|---|
| 1 | Name the partition | The query gives the partition key `asha`. Like `map.get("asha")`, the store goes straight to Asha's section: Ben's and Chen's sections (2 of 3) are never looked at. |
| 2 | Rows already sorted | Inside Asha's partition the 3 post rows were stored sorted by `created_at`, newest first: p3 (Wed), p2 (Tue), p1 (Mon). No sorting happens now. |
| 3 | Stop at 2 | `LIMIT 2` reads p3 and p2 and stops. p1 is never read: **2** post rows. |
| 4 | Add the profile | Asha's profile columns live with the partition: **1** more record. Total: 1 + 2 = **3** records, **1** round trip, no join. |
| 5 | The price | Opening a single post by id can't use this table (its key is `user_id`), so each new post is also written to `posts_by_id`: **2** writes per post instead of SQL's 1. |

### Same data, four shapes (table above the cards)

Round trips (dependent requests) / records read, for R1 and R2 on the toy dataset. A batch get of several known keys counts as one round trip.

| Model | How the toy data is stored | R1: profile + 2 latest | R2: friends of friends |
|---|---|---|---|
| Relational (F04) | `users` 3 rows, `posts` 5 rows, `friendships` 4 rows (each friendship stored both ways) | **1 / 3**: one join, 1 user + 2 posts | **1 / 3**: one self-join, Asha's 1 friendship row + Ben's 2 |
| Key-value | `user:asha` → `{name, posts:[p3,p2,p1], friends:[ben]}`; `post:p1` … `post:p5` | **2 / 3**: get `user:asha`, then get p3 and p2 together | **2 / 2**: get `user:asha`, then get `user:ben` |
| Document | Asha's document embeds her 3 posts and `friends:[ben]` | **1 / 1**: one document holding all 3 posts; you show 2 | **2 / 2**: Asha's document, then Ben's |
| Wide-column | `user_page[asha]`: profile + p3, p2, p1 newest first; `friends_by_user[asha]`: ben; `friends_by_user[ben]`: asha, chen | **1 / 3**: profile + 2 sorted rows | **2 / 3**: 1 row from Asha's partition, then 2 from Ben's |
| Graph | 8 nodes (3 users, 5 posts); 2 FRIEND edges, 5 POSTED edges | **1 / 7**: Asha + 3 POSTED edges + 3 posts, sort, keep 2 | **1 / 4**: Asha + 1 edge to Ben + Ben's 2 edges |

What to notice: the document wins R1 (1 record), SQL and graph answer R2 in one round trip, and key-value needs 2 round trips for both because your app does the joining.

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **Start from your access patterns**
   - *definition:* An access pattern is one question your app asks the database: what it looks up, by which key, and how often. NoSQL design starts from this list, because the data is stored in the shape of those questions.
   - *example:* The toy app's list: open a post by id (30 per second), Asha-style profile + latest 2 posts (20/s), friends of friends (1/s), new post (2/s). That is 30 + 20 + 1 = **51** reads to **2** writes, about 25 to 1, so storing data ready to read pays off.
   - *gotcha:* A question missing from your list ("which users live in Pune?") may later need a read of every record or a new copy of the data. SQL lets you ask it anyway.

2. **Key-value store**
   - *definition:* A key-value store keeps one value per key and offers get, put and delete by key, nothing else. It never looks inside the value: think of a hash map that lives on a server.
   - *example:* `put('user:asha', {name: 'Asha', posts: ['p3','p2','p1'], friends: ['ben']})`. `get('user:asha')` is one lookup with 3 users or 10,000,000. R1: get `user:asha`, then get `post:p3` and `post:p2` together = **2** round trips, **3** records.
   - *gotcha:* "Users in Pune" has no key. You read every value: 100,000 users at 1,000 per page = **100** round trips. If you need it, keep a second key (`city:pune` → list of user ids) and update it on every change.

3. **Document store and schema-on-read**
   - *definition:* A document store keeps one JSON-like document per id, with nested fields and lists, and can filter and index fields inside it. Documents in one collection need not share a shape: the database doesn't check one, and your code interprets each document when it reads it (schema-on-read).
   - *example:* `{_id: 'asha', name: 'Asha', friends: ['ben'], posts: [{id: 'p3', day: 'Wed'}, {id: 'p2', day: 'Tue'}, {id: 'p1', day: 'Mon'}]}`. R1 = **1** read of **1** document. Ben's document also has `city: 'Pune'`; Asha's doesn't, and the store accepts both.
   - *gotcha:* Your code must handle the missing field: `user.city.toUpperCase()` crashes on Asha's document. The schema didn't disappear; it moved into every piece of code that reads.

4. **Embedding vs referencing**
   - *definition:* Embedding puts related data inside the parent document (posts inside the user). Referencing stores it separately and keeps only an id (each post has `authorId: 'asha'`). Embed what is small, bounded and read together; reference what grows without limit.
   - *example:* Posts are 1 KB, the profile 1 KB (indicative). Asha with 3 embedded posts: 1 + 3 = **4 KB**, one read. With 1,000 posts: 1 + 1,000 = **1,001 KB** loaded to show 10, and every new post rewrites that document. Referenced: 1 KB profile + 10 posts = **11 KB** over 2 round trips.
   - *gotcha:* Stores cap one record's size (DynamoDB 400 KB, Firestore 1 MiB, MongoDB 16 MB; indicative). A list that grows forever hits the cap eventually: "unbounded" is the signal to reference.

5. **Wide-column store: partition key and clustering key**
   - *definition:* A wide-column store groups rows into partitions by a partition key and keeps the rows inside each partition sorted by a clustering key (DynamoDB calls it a sort key). A read names one partition and, optionally, a range of its sorted rows. The partition key also decides which machine holds the data (see F10).
   - *example:* `user_page`: partition key `user_id`, clustering key `created_at` newest first. `WHERE user_id = 'asha' LIMIT 2` → p3, p2 → stop: **1** round trip, **3** records, no sort. Friends live in a second table, `friends_by_user`, and posts by id in a third, `posts_by_id`: one table per question.
   - *gotcha:* You can only ask by the key. "Posts mentioning exams" needs yet another table or a read of every partition. Design the table for each query, not the query for the table.

6. **Graph database**
   - *definition:* A graph database stores nodes (people, posts) and edges between them (FRIEND, POSTED), and each node keeps its own edges, so a query walks from node to node. It is built for multi-hop questions: friends of friends, "how am I connected to Dev?".
   - *example:* R2: Asha → 1 FRIEND edge → Ben → Ben's 2 FRIEND edges → Asha, Chen; drop Asha → Chen. **4** records, **1** query: `MATCH (a:User {name: 'Asha'})-[:FRIEND*2]-(f) WHERE f <> a RETURN DISTINCT f.name`. For 3 hops change `*2` to `*3`; in SQL you write one more self-join per hop.
   - *gotcha:* Friends of friends grows as N²: 100 friends × 100 each = **10,000** edges. Graphs are also weak at "show the 10 latest of 1,000 posts": edges have no order, so all 1,000 posts are read and sorted.

7. **Denormalisation means duplicate writes**
   - *definition:* Denormalisation stores the same fact in more than one place so each read finds everything in one spot. The price: every change must write every copy, and your code, not the database, keeps the copies in agreement.
   - *example:* Wide-column: a new post goes into `user_page` and `posts_by_id`: **2** writes instead of SQL's **1**. If each of Asha's 3 posts also stores her name for display, renaming her costs 1 profile + 3 posts = **4** writes; with 2,000 posts, **2,001**.
   - *gotcha:* If the rename job stops after 1,200 of 2,000 posts, 800 still show the old name. Some stores can't change many records all-or-nothing (multi-record transactions, F18), so plan a job that finds and fixes stale copies.

8. **What you give up, and when SQL is still the default**
   - *definition:* NoSQL stores give up some of SQL's flexibility: questions on any column, joins done by the database, and in some stores changes to several records as one unit. In return, the questions you planned are answered in one read.
   - *example:* "Users in Pune", 100,000 users: SQL answers in one query (a full scan, or after `CREATE INDEX` about ceil(log2 100,000) = **17** steps + the matches, F04). Key-value: **100** round trips reading every value. R2: SQL 1 query; key-value 2 round trips plus merging lists in your app.
   - *gotcha:* At 10,000 users the data fits on one machine; pick SQL when your questions are still changing, or you need reports or multi-record updates. Move one specific access pattern to NoSQL when you can name it and measure it.

### Common Beginner Myths

- **Myth: "NoSQL means no schema."** The database doesn't check one, but your code still assumes one: a document missing `city` crashes code that expects it. The schema moved into every reader (schema-on-read).
- **Myth: "NoSQL is faster than SQL."** Only for the questions it was designed around. Ask a key-value store something it has no key for and it reads every value: 100 round trips for 100,000 users.
- **Myth: "Any data with relationships needs a graph database."** All data has relationships. SQL handles one or two hops with joins in one query; a graph pays off when hops are many or of unknown depth ("how am I connected to Dev?").
- **Myth: "Embed everything: one read is always best."** One read of a document that embeds 1,000 posts loads about 1 MB to show 10, and every new post rewrites it. Embed what is small and bounded.

---

## Tab 2: Play

### Concept: "Pick a data model for a workload"

The same tiny social app as Learn, scaled up by two controls. You pick a data model and the main question; the sandbox counts what one request costs.

The sandbox (plain divs + SVG) shows:
- **Data shape panel:** one user's data drawn in the chosen model: key-value boxes (`user:<id>`, `post:<id>`), a document folder with nested `posts` and `friends` lists, a wide-column partition strip with rows sorted newest first, a relational trio of tables, or a node-and-edge sketch. Records the current request reads are `sky`; at most 12 items are drawn, then `+ {k} more`.
- **Round-trip lanes:** one horizontal lane per dependent round trip (app → database → app); at most 5 lanes drawn, then `+ {rt − 5} more`.
- **Metrics row** (5, below) with the fit verdict as a badge.
- **Fit grid:** a 5 × 4 table (models × queries) of verdicts at the current N and Users, computed with the same `simulate()`; the current cell is outlined `sky`. Clicking a cell sets Model and Main query.
- **Events:** one line per problem, saying what happened and why.

One idea: **every model answers "get by key" in one step; each model is cheap only for the questions its shape was built for, and every extra copy costs a write.**

### Fixed layouts per model (stated in the sandbox description)

Every user has exactly **N posts** and **N friends**. The profile page shows the latest `L = min(10, N)` posts.

| Model | Layout |
|---|---|
| Relational | `users(id PK, name, city)`, `posts(id PK, user_id, created_at, body)` with index `(user_id, created_at)`, `friendships(user_id, friend_id)` with primary key `(user_id, friend_id)`. No index on `city`. |
| Key-value | `user:<id>` → profile + list of N post ids (newest first) + list of N friend ids; `post:<id>` → post. Get / put / batch-get by key only. |
| Document | Collection `users`: each document embeds the profile, **all N posts** (newest first) and N friend ids; an index on embedded `posts.id` lets you open a post by id. (The naive embed-everything design, on purpose.) |
| Wide-column | `users_by_id` (partition `user_id`); `user_page` (partition `user_id`, clustering `created_at` newest first, profile as shared columns); `posts_by_id` (partition `post_id`); `friends_by_user` (partition `user_id`, clustering `friend_id`). |
| Graph | Nodes `User`, `Post` (indexed by id); edges `FRIEND`, `POSTED`, kept with each node. |

### Controls (4)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Model | Segmented | `Relational` / `Key-value` / `Document` / `Wide-column` / `Graph` | `Relational` | How the data is stored. |
| Main query | Segmented | `Open post by id` / `Profile + latest posts` / `Friends of friends` / `Filter by city` | `Profile + latest posts` | The request your app makes most often. |
| Items per user (N) | Slider | 2 to 500, step 1 | 10 | Posts per user, and also friends per user. |
| Users (n) | Segmented | `1k` / `100k` / `10M` (1,000 / 100,000 / 10,000,000) | `100k` | How many users are stored. |

`Filter by city` means `users where city = 'Pune'`: a question nobody planned a key or index for.

### Model (pure `simulate()`, no randomness)

Constants (all **indicative**):

```
PROFILE_KB      = 1           // one user profile record
POST_KB         = 1           // one post (text + metadata)
ID_KB           = 0.1         // one id or link entry: friend link row, edge, id inside a list
PAGE            = 10          // posts shown on a profile page
SCAN_PAGE       = 1000        // values a key-value scan returns per round trip
RECORD_LIMIT_KB = 400         // per-record ceiling (DynamoDB's item limit; others allow more)
GOOD_TOUCHED    = 1000        // verdict thresholds
GOOD_DATA_KB    = 100
POOR_TOUCHED    = 1_000_000
POOR_DATA_KB    = 10_000      // 10 MB
POOR_RT         = 3
CEILING_KB      = 1_000_000_000   // 1 TB display ceiling (decimal: 1 MB = 1,000 KB)
```

Derived inputs:

```
n         = clamp(usersOption, 1_000, 10_000_000)       // from the fixed list
N         = clamp(round(items), 2, 500)
L         = min(PAGE, N)                                  // ≥ 2
docKB     = PROFILE_KB + N * POST_KB + N * ID_KB          // = 1 + 1.1·N  (document: everything embedded)
kvUserKB  = PROFILE_KB + 2 * N * ID_KB                    // = 1 + 0.2·N  (KV user value: profile + 2 id lists)
links     = N + N * N                                     // friend links read for friends of friends
```

**Cost table (exact).** Each cell is `round trips / records touched / data read (KB)`. Round trips count dependent requests; a batch get of known keys, or parallel reads of known partitions, is one round trip. Records touched = rows, values, documents, nodes or edges read. Data read = total size of the records touched, whole records, even if the app keeps only part.

| Model | Open post by id | Profile + latest posts | Friends of friends | Filter by city |
|---|---|---|---|---|
| Relational | `1 / 1 / 1` | `1 / 1+L / 1+L` | `1 / links / 0.1·links` | `1 / n / n·1` |
| Key-value | `1 / 1 / 1` | `2 / 1+L / kvUserKB+L` | `2 / 1+N / (1+N)·kvUserKB` | `ceil(n/SCAN_PAGE) / n / n·kvUserKB` **unsupported** |
| Document | `1 / 1 / docKB` | `1 / 1 / docKB` | `2 / 1+N / (1+N)·docKB` | `1 / n / n·docKB` |
| Wide-column | `1 / 1 / 1` | `1 / 1+L / 1+L` | `2 / links / 0.1·links` | `1 / n / n·1` **unsupported** |
| Graph | `1 / 1 / 1` | `1 / 1+2N / 1+1.1·N` | `1 / 1+links / 1+0.1·links` | `1 / n / n·1` |

How each cell is read:
- Relational profile: one join with `LIMIT L` via the `(user_id, created_at)` index. Friends of friends: one self-join reading N + N² friendship rows. Filter by city: no index, so a full scan of n rows in one query.
- Key-value profile: round 1 gets the user value (with the post id list), round 2 batch-gets L posts. Friends of friends: round 1 gets my value, round 2 batch-gets N friends' values (each carries its friend list). Filter by city: no key for it, so the app reads every user value, 1,000 per round trip.
- Document: every read loads the whole user document. Friends of friends: my document, then N friends' documents in one `$in` query. Filter by city: the store can filter any field, but with no index it reads all n documents.
- Wide-column: profile from `user_page` (shared profile columns + L sorted rows); post by id from `posts_by_id`; friends of friends: my `friends_by_user` partition (N rows), then N friends' partitions in parallel (N² rows). Filter by city: only possible as a scan of every partition (`ALLOW FILTERING` in Cassandra).
- Graph profile: POSTED edges have no order, so it reads the user node + N edges + N post nodes, sorts, keeps L. Friends of friends: start node + N edges + N² edges, one query. Filter by city: reads all n user nodes.

Writes per new post (per model, independent of the query):

```
writesPerPost = { relational: 1, keyValue: 2, document: 1, wideColumn: 2, graph: 2 }
// relational: 1 row (index upkeep ignored here; see F04)
// key-value:  put post:<id> + rewrite user:<id> to add the id to its list
// document:   push into the user document's posts list (the document grows)
// wide-column: user_page + posts_by_id: the post is stored twice (denormalisation)
// graph:      Post node + POSTED edge
```

Largest record (used only by the verdict):

```
maxRecordKB = document ? docKB : keyValue ? kvUserKB : 1
```

Verdict (exact, same rule for every cell):

```
unsupported = query == 'Filter by city' && model in {Key-value, Wide-column}
poor  = unsupported || rt >= POOR_RT || touched > POOR_TOUCHED
        || dataKB > POOR_DATA_KB || maxRecordKB > RECORD_LIMIT_KB
good  = !poor && rt == 1 && touched <= GOOD_TOUCHED && dataKB <= GOOD_DATA_KB
okay  = otherwise
```

Useful crossovers (checkable by hand): the document model exceeds the 400 KB record ceiling when 1 + 1.1·N > 400, i.e. **N ≥ 363**; document and graph profile pages stop being "good" when 1 + 1.1·N > 100, i.e. **N ≥ 91**; relational and wide-column friends of friends pass 1,000 links at **N = 32** (32 + 1,024 = 1,056).

**Clamps and guards:**
- `n` from the fixed list and clamped 1,000…10,000,000; `N` rounded and clamped 2…500, so `L` is 2…10 and no list is empty.
- The only division is `ceil(n / SCAN_PAGE)` with a constant non-zero divisor, wrapped as `max(1, …)`. No `log` is used.
- Floating point: `dataKB` is rounded to 1 decimal before display (`0.1 × 110` must show `11`, not `11.000000000000002`).
- Every displayed number passes `finite()`; `dataKB` is clamped to `CEILING_KB`. Largest possible values: round trips 10,000 (key-value, 10M users); records touched 10,000,000; data 10,000,000 × 551 KB = 5.51 × 10⁹ KB (document, filter by city, N = 500), which exceeds the ceiling.
- Saturation: if `dataKB >= CEILING_KB` show `>1 TB (saturated)`.

**Formatting:** records and round trips with thousands separators. Data: below 1,000 KB `{x} KB` (at most 1 decimal, trailing zero trimmed); below 1,000,000 KB `{x/1000} MB` (at most 2 decimals); otherwise `{x/1,000,000} GB` (at most 2 decimals).

### Metrics row (5)

| Metric | Value | Tone |
|---|---|---|
| Round trips per request | `rt` | ok 1, warn 2, bad ≥ 3 |
| Records touched | `touched` | ok ≤ 1,000, warn ≤ 1,000,000, bad above |
| Data read (indicative) | `dataKB` formatted | ok ≤ 100 KB, warn ≤ 10 MB, bad above |
| Writes per new post | `writesPerPost` | neutral (the event says what the writes are) |
| Fit | `good` / `okay` / `poor` | emerald / amber / rose |

### Presets (3)

Each sets all four controls.

| Name | Model | Main query | N | Users |
|---|---|---|---|---|
| Profile page, document fits | Document | Profile + latest posts | 10 | 100k |
| Document that never stops growing | Document | Profile + latest posts | 400 | 100k |
| Ad-hoc question on a key-value store | Key-value | Filter by city | 10 | 100k |

**1. Profile page, document fits**

| Quantity | Arithmetic | Value |
|---|---|---|
| L | min(10, 10) | 10 |
| docKB | 1 + 10 × 1 + 10 × 0.1 | 12 KB |
| Round trips | document profile | **1** |
| Records touched | 1 document | **1** |
| Data read | docKB | **12 KB** |
| Writes per new post | push into the document | **1** |
| maxRecordKB | 12 ≤ 400 | under the ceiling |
| Fit | rt 1, touched 1 ≤ 1,000, 12 ≤ 100 KB | **good** |

**2. Document that never stops growing**

| Quantity | Arithmetic | Value |
|---|---|---|
| L | min(10, 400) | 10 |
| docKB | 1 + 400 × 1 + 400 × 0.1 = 1 + 400 + 40 | 441 KB |
| Round trips | | **1** |
| Records touched | | **1** |
| Data read | docKB | **441 KB** (to show 10 posts, about 10 KB of them) |
| Writes per new post | | **1** (and the document keeps growing) |
| maxRecordKB | 441 > 400 | over the ceiling |
| Fit | maxRecordKB > RECORD_LIMIT_KB | **poor** |

**3. Ad-hoc question on a key-value store**

| Quantity | Arithmetic | Value |
|---|---|---|
| kvUserKB | 1 + 2 × 10 × 0.1 | 3 KB |
| Round trips | ceil(100,000 / 1,000) | **100** |
| Records touched | n | **100,000** |
| Data read | 100,000 × 3 KB = 300,000 KB | **300 MB** |
| Writes per new post | | **2** |
| Fit | unsupported (also rt ≥ 3, data > 10 MB) | **poor** |

Default state (no preset): Relational, Profile + latest posts, N = 10, 100k → **1** round trip, **11** records (1 + 10), **11 KB**, **1** write, **good**.

### Try This in 60 Seconds (3 missions)

1. Load **Profile page, document fits**, then set Main query to `Friends of friends`: round trips go from 1 to 2, records from 1 to 11, data from 12 KB to 132 KB (11 documents × 12 KB, embedded posts included), fit good → okay. Now set Model to `Graph`: 1 round trip, 111 records (1 + 10 + 100), 12 KB (1 + 0.1 × 110), good.
2. Load **Document that never stops growing**, then set Model to `Wide-column`: data drops from 441 KB to 11 KB (1 + 10), records rise from 1 to 11, fit goes poor → good, and writes per new post rise from 1 to 2: you traded a growing document for a duplicate write.
3. Load **Ad-hoc question on a key-value store**, then set Users to `10M`: round trips go from 100 to 10,000, records from 100,000 to 10,000,000, data from 300 MB to 30 GB. Now set Main query to `Open post by id`: 1 round trip, 1 record, 1 KB, good, at 10 million users. Key lookups don't grow with the data; questions without a key do.

### Explain why (events, one line each)

- Key-value, filter by city: "A key-value store can only get by key, and city isn't a key. Your app reads all {n} user values, 1,000 per round trip: {rt} round trips."
- Wide-column, filter by city: "Wide-column tables are read by partition key. Filtering on city means scanning every partition (Cassandra's ALLOW FILTERING) or building a new table keyed by city."
- Relational / document / graph, filter by city: "No index on city, so the database checks all {n} records in one query. This model lets you add an index on city when the question becomes regular (F04)."
- Document, filter by city: "Each of the {n} documents carries {N} embedded posts, so the scan reads {dataKB} instead of {n} KB."
- Document over the record ceiling: "Each user document embeds all {N} posts: {docKB} KB, over the 400 KB per-record ceiling (indicative). Store posts in their own collection and keep only the latest 10 embedded."
- Document, open post / profile, docKB > 100: "To show {1 post | L posts} the database loads the author's whole {docKB} KB document."
- Key-value, profile: "Round 1 gets the user value with its post id list; round 2 batch-gets {L} posts. The join happens in your app."
- Key-value / document / wide-column, friends of friends: "Round 1 reads your {N} friend ids; round 2 reads each friend's list. Your app merges {N×N} entries and removes duplicates."
- Document, friends of friends: "Each friend's document also carries their {N} embedded posts, so you load {dataKB} to collect {N×N} ids."
- Graph, profile, N > 10: "POSTED edges have no order: the graph reads all {N} posts to sort them and keep {L}."
- Friends of friends, touched > 1,000,000 or data > 10 MB: "Friends of friends grows as N²: {N} friends × {N} each = {N×N} links to read."
- Writes, wide-column: "Each new post is written twice, to user_page and posts_by_id: that's denormalisation."
- Writes, key-value: "Each new post = put the post + rewrite the user value to add its id."
- Writes, graph: "Each new post creates a Post node and a POSTED edge."
- Ceiling: "Data read is above 1 TB: shown as saturated."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. List your top access patterns first; if you can't, or you need ad-hoc questions and joins, start with SQL.
2. Match the shape to the main question: by key → key-value; whole record by id → document; one owner's list sorted by time → wide-column; many-hop relationships → graph.
3. Embed what is small and read together, reference what grows without limit, and count every duplicate copy as one more write.

### Mainstream tools (indicative; from memory, not verified against sources)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| Amazon DynamoDB (aws) | Managed key-value and document store with partition key + sort key | Predictable single-key and key-range reads at any size; no servers to run | Items are capped at 400 KB; `Scan` reads the whole table; plan access patterns (and secondary indexes) up front |
| MongoDB (oss) | Document store: JSON-like documents in collections | Flexible, nested documents; secondary indexes on any field; ad-hoc filters | 16 MB document cap; lists that grow forever inside a document; no schema check unless you add validation |
| Apache Cassandra (oss) | Wide-column store: partitions sorted by clustering key | Very high write rates; time-ordered rows per key | Queries must name the partition key; `ALLOW FILTERING` scans; one table per query; very large partitions hurt |
| Neo4j (oss) | Graph database queried with Cypher | Multi-hop questions: friends of friends, shortest connection, recommendations | Not built for whole-dataset scans and totals; one node with millions of edges is slow to walk |
| Redis (oss), as a key-value store | In-memory key-value store with lists, sets and sorted sets as values | Very fast gets and puts by key (sub-millisecond, indicative) | Data must fit in RAM; finding values without a key means `SCAN` over every key |
| Google Cloud Firestore (gcp) | Managed document store with live updates to apps | Mobile/web apps that listen to documents; little backend code | 1 MiB document cap; no joins; many queries need an index you create first; billed per document read |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-02-distributed-kv-store` (see Open questions)

| Plain-English intuition | Mastery term |
|---|---|
| "You only get your coat back by showing the ticket" | Key-based get/put API; the key is hashed to a token |
| "The ticket number also tells you which counter holds your coat" | Partition key → token range → owning node (placement, F10) |
| "Each coat is kept at three counters in case one closes" | Replication factor RF = 3 with QUORUM reads and writes (F09/F11) |
| "Counters keep checking which of them are still open" | Gossip membership and failure detection (heartbeats, phi-accrual) |
| "Two counters compare their lists to spot a missing coat" | Anti-entropy repair with Merkle trees |
| "Opening a new counter means carrying coats over to it" | Bootstrap streaming and rebalancing, throttled to protect live traffic |

What changes at massive scale (`changes`, exactly 3):

1. The data no longer fits one machine, so the partition key decides where every record lives, and one very popular key can overload its machine.
2. With dozens of machines, some fail or restart every week, so the store keeps several copies, tracks who is alive and repairs copies that disagree.
3. Adding or replacing a machine moves terabytes: doing it fast slows live requests, doing it slowly leaves you short of capacity for hours.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f05-nosql-101-`)

**`f05-nosql-101-q1` (scenario).** A chat app has 1,000,000 conversations. The main question is "show the 50 newest messages in this conversation", and new messages arrive constantly. Which design fits best?
- A. Key-value: one key per conversation whose value is the list of all its messages.
- B. Wide-column: partition key `conversation_id`, clustering key `sent_at` newest first, read with `LIMIT 50`. **(correct)**
- C. Graph: each message is a node linked to the previous one by a `NEXT` edge.
- D. Document: one document per conversation that embeds every message.
- *Hint:* Which design reads exactly 50 rows that are already in order, however long the conversation gets?
- *Explanation:* B goes straight to one partition whose rows are stored sorted, reads 50 and stops; a new message is one row added to that partition (B). A's value grows with every message, so each new message rewrites the whole list and each read loads all of it to show 50. C walks 50 `NEXT` edges one hop at a time; there is no multi-hop relationship question here for a graph to help with. D is the unbounded-embedding mistake: a busy conversation with 100,000 messages × 1 KB is about 100 MB, far over a 16 MB document cap, and every message rewrites it.

**`f05-nosql-101-q2` (scenario).** A campus shop sells laptops (fields: RAM, CPU), hoodies (size, colour) and books (author, ISBN). The product page loads one product by id with its nested specs and 3–5 variants, and staff occasionally filter by brand. Which store fits best?
- A. Key-value store keyed by product id.
- B. Document store: one document per product with nested specs and variants, plus an index on `brand`. **(correct)**
- C. Wide-column store with one table per product type.
- D. Graph database with products, specs and variants as separate nodes.
- *Hint:* The records differ in shape, are read whole by id, and someone sometimes asks by a non-key field.
- *Explanation:* A document holds a product's different fields and its small, bounded variant list in one read by id, and a document store can index `brand` for the occasional filter (B). A key-value store also reads by id in one step (A), but it can't look inside values, so "filter by brand" means reading every product. C works but splits one simple read into per-type tables and still can't filter by brand without another table. D turns a one-record read into walking many small nodes; there is no multi-hop question to justify it.

**`f05-nosql-101-q3` (scenario).** To avoid extra reads, each comment document stores a copy of its author's display name. Ravi has written 2,000 comments and changes his name. A job updates them one by one and crashes after 1,200. What is the state?
- A. Nothing to do: the database updates copies automatically, so all 2,000 comments show the new name.
- B. 2,001 writes were needed (profile + 2,000 comments); 800 comments still show the old name until a job finds and fixes them. **(correct)**
- C. 2,000 writes were needed, and the database rolled all of them back when the job crashed.
- D. Zero writes were needed, because NoSQL stores have no schema.
- *Hint:* Who keeps duplicated copies in agreement?
- *Explanation:* Denormalisation means every copy is a separate write that your code must make: 1 profile + 2,000 comments = 2,001 writes, and a crash after 1,200 comment updates leaves 2,000 − 1,200 = 800 stale (B). Databases don't track your copies (A). The count is 2,001, not 2,000, and many stores can't make thousands of separate writes all-or-nothing, so nothing is rolled back automatically (C; transactions are F18). Having no fixed schema says nothing about copies of data (D).

**`f05-nosql-101-q4` (scenario).** A careers app wants to show "how you're connected to this person" through up to 4 hops of connections; each user has about 100 connections. Which store fits that question best?
- A. Relational: four self-joins on `connections`, written by hand.
- B. Graph database: one query that follows `CONNECTED` edges up to 4 hops. **(correct)**
- C. Key-value: store each user's connection list and loop in the app.
- D. Wide-column: precompute a table of everyone within 4 hops of each user.
- *Hint:* The depth varies (1 to 4) and every hop starts from the people found in the hop before.
- *Explanation:* A graph stores edges with each node and walks them in one query; changing "up to 4" to "up to 5" is one number (B). SQL can do it (A), but you write one self-join per hop and a different query for each depth, so this is where SQL stops being the easy choice. The key-value loop (C) needs one round trip per hop, 4 in a row, and by the third hop your app may fetch up to 100 × 100 = 10,000 connection lists. D answers fast, but each user's table can hold up to 100⁴ = 100,000,000 entries, and every new connection would update the tables of everyone within 4 hops: denormalisation gone wild.

### Mini-design prompt (`defend`-style, id `f05-nosql-101-design`)

**Prompt.** Design the data model for "CampusEvents". 10,000 users, about 50 friends each; about 200 upcoming events at any time; each user has RSVPed to about 10 upcoming events (100,000 RSVPs, so about 500 per event). At peak, per second: 100 "open event page" (event details, going count, am I going), 30 "my upcoming events", 20 "events my friends are going to", 5 new RSVPs. Event types have different fields (a talk has a speaker, a match has team sizes). Choose a primary store, list the access patterns, give the key and collection design, and name the one query that fits badly, with records-touched arithmetic.

**Requirements.** Sizes (indicative): user 1 KB + 0.1 KB per friend id, event 2 KB, RSVP 0.1 KB. Every peak query in at most 3 round trips; no record grows without limit.

**Walkthrough answer.**
1. **Access patterns.** (a) Event by id + going count + my RSVP, 100/s. (b) My upcoming events, 30/s. (c) Events my friends are going to, 20/s. (d) New RSVP, 5/s.
2. **Size check.** Users: 10,000 × (1 + 50 × 0.1) KB = 10,000 × 6 KB = **60 MB**. Events: 200 × 2 KB = **0.4 MB**. RSVPs: 100,000 × 0.1 KB = **10 MB**. About 70 MB in total: it fits on one machine, so the choice is about shape, not scale.
3. **Choose.** A document store (MongoDB or Firestore): events have different fields per type, and the mobile app reads whole events by id. (PostgreSQL is equally defensible here; see step 8.)
4. **Collections and keys.** `users {_id, name, friendIds: [≤ 1,000]}`; `events {_id, type, title, startsAt, …type-specific fields, goingCount}`; `rsvps {_id: "<eventId>#<userId>", eventId, userId, startsAt}` with indexes on `(userId, startsAt)` and `(eventId)`.
5. **Embed vs reference.** Embed `friendIds` in the user: 50 × 0.1 = 5 KB, capped at 1,000 friends = 100 KB, under a 400 KB ceiling. **Don't** embed RSVPs in the event: 500 × 0.1 = 50 KB on average, a popular 3,000-person event = 300 KB and growing, and every RSVP would rewrite it. Reference them in `rsvps`.
6. **Cost per pattern.** (a) Get event by id + get rsvp `"<eventId>#<me>"`, both keys known: **1** round trip, **2** records; 100/s × 2 = 200 records/s. (b) RSVPs where `userId = me` and `startsAt ≥ now` (10), then batch-get those 10 events: **2** round trips, **20** records; 30/s × 20 = 600 records/s. (d) Insert the RSVP + increment `goingCount` on the event: **2** writes (a denormalised count); 5/s × 2 = 10 writes/s. If the second write fails, the count drifts: plan a nightly recount (multi-record transactions are F18).
7. **The query that fits badly: (c) friends going.** Round 1: my user document (1 record, 50 friend ids). Round 2: RSVPs where `userId` in those 50 and upcoming: 50 × 10 = **500** records. Your app groups them by event and picks the top 20. Round 3: batch-get 20 events. Total **3** round trips, 1 + 500 + 20 = **521** records; 20/s × 521 = **10,420** records/s. In SQL it is one query joining `friendships`, `rsvps` and `events`: **1** round trip over about 50 + 500 + 20 = 570 rows. A graph would also do it in one query.
8. **Decide.** At 10,000 users, 3 round trips (about 3 ms at 1 ms each, indicative) and ~10,000 small records/s is fine: accept it. If it gets slow, precompute a "friends going" list per user: each RSVP then writes to 50 friends' lists, so writes per RSVP go from 2 to 52 and from 10 to 5 × 52 = **260** writes/s, while (c) becomes 1 round trip. If event fields didn't vary, PostgreSQL would be the simpler default: every pattern above is one query with F04 indexes.

**Self-check rubric.**
- You listed the access patterns with rates before choosing a store, and every design choice points back to one of them.
- You did the size arithmetic and noticed the whole dataset fits on one machine, so SQL stayed a live option.
- You referenced (not embedded) anything that grows without a limit (RSVPs per event) and capped what you did embed.
- You named the badly fitting query, counted its round trips and records, and said what the fix would cost in extra writes.

### Glossary (10 terms; every `<Term>` used in the chapter appears here)

| Term | Plain-English definition |
|---|---|
| Access pattern | One question your app asks the database, with what it looks up, by which key and how often (e.g. "profile + latest 10 posts, 20 per second"). |
| Key-value store | A database that only gets, puts and deletes a value by its key and never looks inside the value, like a hash map on a server. |
| Document store | A database that keeps one JSON-like document per id, with nested fields and lists, and can filter and index fields inside it. |
| Schema-on-read | The database doesn't check a record's shape when it is written; your code interprets (and must handle missing fields in) each record when it reads it. |
| Embedding | Putting related data inside its parent record (posts inside the user document) instead of referencing it by id in a separate record. |
| Wide-column store | A database that groups rows into partitions by a partition key and keeps each partition's rows sorted by a clustering key. |
| Partition key | The key that decides which partition (and, at scale, which machine) a row lives in; every read must name it. |
| Clustering key | The key that sorts rows inside one partition, so "latest 10" is a read of the first 10 rows (DynamoDB calls it a sort key). |
| Graph database | A database of nodes and the edges between them, where each node keeps its edges so queries can walk several hops. |
| Denormalisation | Storing the same fact in more than one place so reads are one step, at the price of writing every copy on every change. |

---

## Open questions

1. **Mastery bridge target.** `ROADMAP.md` lists F05 as bridging to "–", but every chapter ends with a `BridgeCard`, which needs a `masterySlug`. This spec uses `mastery-02-distributed-kv-store` (key-based API, placement by key, RF/quorum, gossip, Merkle repair). Confirm, or update the roadmap row (it is a case study about operating a distributed key-value store; the bridge stays vocabulary-only).
2. **Round trips assume batching.** A batch get of known keys (Redis `MGET`, DynamoDB `BatchGetItem`) and parallel reads of known partitions count as one round trip. Without batching, key-value "profile + latest posts" would be 1 + L round trips (an N+1, F04). Chosen so key-value isn't unfairly penalised.
3. **Document model embeds all posts on purpose.** The naive design shows unbounded growth; the fix (separate `posts` collection, latest 10 embedded) is taught in events and cards, not as a control (would be a fifth). MongoDB's `$lookup` / `$graphLookup` can do joins and friends of friends server-side in one round trip; not modelled.
4. **Graph vs relational tie at 2 hops.** Records touched for friends of friends are N + N² (SQL) vs 1 + N + N² (graph). The real graph advantage (following a stored edge vs an index search per hop, and variable depth) is taught in cards, myths and q4, not in the metrics: counting index search steps (F04's log2) per model would add a sixth concept to the sandbox.
5. **Data read counts whole records loaded**, even if the app projects only some fields; real stores may read less from disk. Indicative.
6. **Record ceiling = 400 KB** (DynamoDB's item limit) is applied to every model as a comfort ceiling; Firestore allows 1 MiB and MongoDB 16 MB. Chosen so the slider can reach it (N ≥ 363).
7. **Wide-column "filter by city"** is modelled as 1 round trip; real drivers page through results. It is flagged unsupported regardless, because Cassandra rejects it without `ALLOW FILTERING`. DynamoDB's global secondary indexes, which could answer it with a second copy, are mentioned only in the tools table.
8. **Writes ignore index upkeep** (F04 covers it) and count records written: relational 1, key-value 2, document 1, wide-column 2, graph 2 (node + edge). A graph's 2 writes are not duplication; the event text says so.
9. **Source verification.** No external source was fetched. Record-size limits (DynamoDB 400 KB, Firestore 1 MiB, MongoDB 16 MB), Cassandra's `ALLOW FILTERING`, Cypher syntax, and tool descriptions are from memory and marked indicative.
