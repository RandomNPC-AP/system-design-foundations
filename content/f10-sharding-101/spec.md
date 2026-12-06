---
slug: f10-sharding-101
id: F10
title: "Sharding 101"
phase: 1
bridges_to: mastery-01-partitioning
---

# F10: Sharding 101

Summary line for the chapter header: *Split one table's rows across machines with a shard key, and see what each way of splitting costs you: hot shards, scattered queries and data that moves when you grow.*

All capacities, sizes and copy speeds are **indicative** toy constants (stated in Tab 2), chosen so the arithmetic is easy to check by hand. Real databases vary widely.

**Batch scope.** F10 owns why you shard (one machine runs out of disk or write capacity, and F09's replicas don't help because each copy holds everything and applies every write), what a shard and a shard key are, range vs hash sharding, hot keys and skew, the mod-N trap vs consistent hashing at intuition level (ring, clockwise rule; virtual nodes named only), the routing layer, scatter-gather, and rebalancing as data movement. It does **not** re-teach replication, leaders or followers (F09: at most "each shard is usually also replicated, see F09"), quorums or KV-store internals (F11), distributed transactions (F26: named only), caching (F12: named only as a hot-key fix), virtual-node math, rendezvous hashing or Mastery-depth rebalancing (M01). F05 already defines the partition key; this chapter calls it the shard key and says it is the same idea.

### Terms used (wrap the first use in `<Term>`; all 10 are in the glossary)

Shard · Shard key · Range sharding · Hash sharding · Hot key · Scatter-gather · Consistent hashing · Virtual node · Routing layer · Rebalancing

"Skew", "fair share", "imbalance", "mod-N" and "fan-out" are explained inline in plain words, not wrapped in `<Term>`, to keep distinct Terms at 10. "Partition key" is not re-wrapped: the shard-key card says "the same idea as F05's partition key".

### Toy dataset (used across Learn)

A campus app with **12 students, IDs 0–11**, stored on **3 shards** S0, S1, S2. The simplest hash rule is the ID itself: shard = `id mod 3`.

| Shard | Range rule (IDs) | Hash rule (`id mod 3`) |
|---|---|---|
| S0 | 0, 1, 2, 3 | 0, 3, 6, 9 |
| S1 | 4, 5, 6, 7 | 1, 4, 7, 10 |
| S2 | 8, 9, 10, 11 (and every newer ID) | 2, 5, 8, 11 |

Request R1: "get student 7". Request R2: "list students 4–7".

---

## Tab 1: Learn

### Before You Start

1. From F09: a replica is a full copy of the database. Every replica stores all the rows and applies every write.
2. From F05 and F04: a partition key decides where a row lives, and a range query (`WHERE id BETWEEN 4 AND 7`) asks for neighbouring keys.
3. Modulo and F08's fan-out: `17 mod 5 = 2`, and a request that waits on several servers finishes only when the slowest one replies.

### Everyday Analogy

One exam hall can't seat 3,000 students, so the university splits them across halls: surnames A–F in Hall 1, G–M in Hall 2, and so on, until the hall for "S" overflows because so many surnames start with S (range). Seating by the last digit of the student ID spreads everyone evenly (hash), but now a list "by surname" needs a runner to visit every hall. And if seats were assigned by "ID mod 3" and a 4th hall opens, the new rule "ID mod 4" sends most students to a different hall. The analogy breaks down on cost: students walk over in minutes, but moving a database's rows means copying terabytes while the halls stay open for exams.

### Why This Exists

**Problem.** One database machine has a ceiling: its disk fills up, and it can only apply so many writes per second. Replicas (F09) don't help with either, because every copy holds all the data and applies every write.

**Fix.** Split the rows. Each shard holds a slice of them on its own machine, and a shard key (F05's partition key, now picking a machine) decides which slice a row belongs to. Three shards each hold about a third of the data and take about a third of the writes.

**When not to use it.** If one machine, maybe a bigger one (F03), still fits your data and writes with room to spare, don't shard. Queries that need several shards get slower, and transactions across shards are hard (F26). At 10,000 users one database is almost always enough.

*(≈ 125 words.)*

### Follow One Request (StepTrace)

Toy setup: the 12 students, hash rule `id mod 3`. Request R1: `GET /students/7`.

| # | label | detail |
|---|---|---|
| 1 | Request arrives | The app needs student 7. The 12 rows are split: S0 holds 0, 3, 6, 9; S1 holds 1, 4, 7, 10; S2 holds 2, 5, 8, 11. No machine has all 12. |
| 2 | Read the shard key | The routing layer looks at the shard key in the request: `student_id = 7`. |
| 3 | Compute the shard | `7 mod 3 = 1` → **S1**. A small table says S1 lives on machine `db-b`. |
| 4 | One shard answers | `db-b` searches its **4** rows (not 12) and returns 1 row. S0 and S2 never see the request. |
| 5 | The price | "Students with surname starting S" has no shard key, so all **3** shards are asked. If they reply in 5, 6 and 40 ms, you wait **40 ms**: scatter-gather waits for the slowest. |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **Why one machine isn't enough**
   - *definition:* A single database machine has a fixed disk and a fixed number of writes it can apply per second. When your data or your write rate passes either limit, you must split the data, because adding copies doesn't add room.
   - *example:* One machine (indicative): 2 TB disk, 5,000 writes/s. Your app: 3 TB of data, 8,000 writes/s. With 2 replicas, each still needs 3 TB and must apply all 8,000 writes/s. With 3 shards: 3 ÷ 3 = **1 TB** and 8,000 ÷ 3 ≈ **2,667 writes/s** each, both under the limits.
   - *gotcha:* Sharding and replication solve different problems and are usually combined: each shard is usually also replicated (see F09). Below the limits, a bigger machine (F03) is far simpler.

2. **Shard and shard key**
   - *definition:* A shard is one slice of a table's rows, stored on its own machine. The shard key is the column whose value picks the slice: the same idea as F05's partition key, now deciding which machine holds the row.
   - *example:* Shard key `student_id`, rule `id mod 3`: student 7 → 7 mod 3 = 1 → S1; student 9 → 0 → S0. The 12 students split **4 / 4 / 4**, and every row lives on exactly one shard.
   - *gotcha:* The shard key is very hard to change later: a new key means moving almost every row. And any query that doesn't name the key must ask every shard.

3. **Range sharding**
   - *definition:* Range sharding gives each shard a continuous range of shard-key values, like surnames A–F in Hall 1. Neighbouring keys live together, so a range query reads one shard.
   - *example:* S0 = IDs 0–3, S1 = 4–7, S2 = 8 and up. R2 "students 4–7" → **1** shard (S1). But new students get IDs 12, 13, 14, … and all of them land on S2: **100%** of new sign-ups go to 1 of 3 shards.
   - *gotcha:* Any key that grows over time (IDs, timestamps, "today") makes the newest range the hot range. Surnames have the same problem in the analogy: the "S" hall fills first.

4. **Hash sharding**
   - *definition:* Hash sharding scrambles the shard key with a hash function and takes the remainder: shard = hash(key) mod N. Keys spread evenly, and neighbouring keys land on different shards.
   - *example:* With hash = the ID itself and N = 3: S0 {0, 3, 6, 9}, S1 {1, 4, 7, 10}, S2 {2, 5, 8, 11}: **4 / 4 / 4**. New sign-ups 12, 13, 14 go to S0, S1, S2 in turn, so new writes spread too.
   - *gotcha:* R2 "students 4–7": 4 → S1, 5 → S2, 6 → S0, 7 → S1, so all **3** shards must answer. Even spread costs you cheap range queries.

5. **Scatter-gather**
   - *definition:* When a query can't be tied to one shard, the router sends it to every shard and merges the answers (scatter-gather). It finishes only when the slowest shard replies.
   - *example:* "Surname starts with S" on 3 shards: replies in 5, 6 and 40 ms → **40 ms**. F08's fan-out tail: if each shard is slow 1% of the time, a 10-shard query is slow 1 − 0.99¹⁰ ≈ **9.6%** of the time.
   - *gotcha:* More shards make scatter-gather worse, not better: more replies to wait for. Pick the shard key so your most common query names it and hits one shard.

6. **Hot keys and skew**
   - *definition:* Skew means some shards get far more traffic than their fair share (1/N). The extreme case is a hot key: one key, such as a celebrity's profile, that is so popular its shard overloads no matter how many shards you have.
   - *example:* 1,000 reads/s, 3 shards, one key gets 40%. Its shard: 400 + 600 ÷ 3 = **600/s** vs a fair 333/s (**1.8×**). With 6 shards: 400 + 600 ÷ 6 = **500/s** vs a fair 167/s (**3.0×**). If a shard serves 400/s (indicative), both are over.
   - *gotcha:* Adding shards shrinks everyone else's share but never splits one key. Fixes target that key: keep copies of it in a cache (F12) or split it into several keys (M01).

7. **The mod-N trap and the consistent-hash ring**
   - *definition:* With `hash mod N`, changing N changes almost every key's remainder, so most keys move. Consistent hashing puts shards and keys on a circle and gives each key to the next shard clockwise, so a new shard takes keys only from its one neighbour.
   - *example:* 12 keys, mod 3 → mod 4: a key stays only if both remainders match, which holds for keys 0, 1, 2 only: **9 of 12 move (75%)**. Ring of positions 0–11 with A at 3, B at 7, C at 11 (A owns 0–3, B 4–7, C 8–11). Add D at 6: D takes 4, 5, 6 from B: **3 of 12 move (25%)**.
   - *gotcha:* With few shards the ring is lumpy: after D joins, B owns just key 7 while A and C own 4 each. Real rings give each server many positions, called virtual nodes, to even this out (details in M01).

8. **Routing layer and rebalancing**
   - *definition:* The routing layer turns a key into a shard and a shard into a machine address, so the app never hard-codes where data lives. Rebalancing is moving rows between shards when you add or remove one, while still serving traffic.
   - *example:* Rule `id mod 3` plus a table {S0: db-a, S1: db-b, S2: db-c}: id 7 → S1 → db-b. Moving 3 TB from 3 to 4 shards at 100 MB/s (indicative): mod-N moves 75% = 2.25 TB → 22,500 s ≈ **6.25 h**; a ring moves 25% = 0.75 TB → 7,500 s ≈ **2.1 h**.
   - *gotcha:* While rows are being copied, the router must know which copy is current, or a request goes to the old machine and misses the row. That is why the shard table is changed carefully, in steps.

### Common Beginner Myths

- **Myth: "Sharding makes every query faster."** A lookup by the shard key gets faster because it asks one smaller shard. A query without the shard key gets slower: it must ask every shard and wait for the slowest, so on 10 shards that are each slow 1% of the time it is slow 1 − 0.99¹⁰ ≈ 9.6% of the time (F08's fan-out tail).
- **Myth: "More shards fix a hot shard."** They lower the average, not the hottest key. With 40% of 1,000 reads/s on one key, going from 3 to 6 shards takes its shard from 600/s to 500/s, still over a 400/s machine.
- **Myth: "Start with `hash mod N`; we'll just add servers later."** Going from 3 to 4 shards moves 75% of all rows; from 8 to 9, about 89%. Choose a scheme that moves little (a ring, or many more slices than machines) before you need to grow.
- **Myth: "Big companies shard, so I should shard from day one."** Sharding costs you cross-shard queries, harder transactions (F26) and data moves. A campus app with 10,000 users fits on one machine for years.

---

## Tab 2: Play

### Concept: "Split 1,680 students across shards"

You pick how keys are split and how many shards there are, optionally add one more shard, and make one key popular. The sandbox counts keys per shard, traffic on the busiest shard, keys that move, and how many shards a range query has to ask.

The sandbox (plain divs + SVG) shows:
- **Layout strip:** for `Range`, a horizontal bar of IDs 0–1,679 cut into coloured blocks per shard; for `Hash mod N`, a row of N buckets labelled `p mod N = r`; for `Hash ring`, an SVG circle with the shard tokens as dots at their ring positions and arcs coloured per owner.
- **Keys-per-shard bars:** one bar per shard (`sky`), height = keys held. When **Add one shard** is on, keys that arrived by moving are drawn as an `amber` segment on top of each bar that gained them. The busiest shard's bar is `rose` when it is over capacity.
- **Metrics row** (5, below).
- **Events:** one line per notable thing, saying what happened and why.

One idea: **the shard key and splitting rule decide everything: how even the load is, which queries hit one shard, and how much data moves when you grow.**

### Fixed key set and assignment rules (stated in the sandbox description)

- **Keys:** student IDs `k = 0 … 1,679` (K = 1,680, chosen because it divides evenly by 2, 3, …, 8). IDs were handed out in sign-up order, so a higher ID is a newer student. The next sign-ups will be 1,680, 1,681, …
- **Hash value:** `p(k) = (23 × k) mod 1680`. Because 23 shares no factor with 1,680, this shuffles 0–1,679 into a different order with every value used exactly once, so neighbouring IDs get far-apart values (4 → 92, 5 → 115). It stands in for a real hash function.
- **Shards** are named S0, S1, …; `N` is the shard count. `Neff = N + 1` when **Add one shard** is on, otherwise `N`.

| Strategy | Rule (before adding) | Adding one shard (N → N + 1) |
|---|---|---|
| Range | `b = 1680 / N`; S_i owns IDs `[i·b, (i+1)·b)`; the last shard also owns every new ID ≥ 1,680 | Split the newest range in half: S_N takes IDs `[1680 − b/2, 1680)` and all new IDs; nothing else moves |
| Hash mod N | shard = `p(k) mod N` | shard = `p(k) mod (N+1)` |
| Hash ring | Tokens `T = [0, 840, 420, 1260, 210, 1050, 630, 1470, 105]`; shard S_i sits at ring position `T[i]` (i < N). Key goes clockwise to the first token ≥ `p(k)`; if there is none, it wraps to S0 (token 0) | S_N appears at `T[N]`; existing tokens don't move |

The token list halves the gaps in order (½, ¼, ¾, ⅛, …), so the ring is perfectly even at N = 2, 4 and 8 and lumpy in between, on purpose: that is what virtual nodes fix.

### Controls (4)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Strategy | Segmented | `Range` / `Hash mod N` / `Hash ring` | `Hash mod N` | How a student's ID picks a shard. |
| Shards (N) | Slider | 2 to 8, step 1 | 3 | How many shards the data is split across. |
| Add one shard | Toggle | on / off | off | Show the layout after adding shard N + 1 and count the keys that move. |
| Hot-key share | Slider | 0 to 50 %, step 5 | 0 % | Share of all reads that go to one celebrity student, ID 0. |

### Model (pure `simulate()`, no randomness)

Constants (all **indicative**):

```
K              = 1680          // students, IDs 0..1679
MULT           = 23            // p(k) = (MULT * k) mod K
TOKENS         = [0, 840, 420, 1260, 210, 1050, 630, 1470, 105]   // ring positions of S0..S8
TOTAL_READS    = 1000          // reads per second across all shards
SHARD_CAP      = 400           // reads per second one shard can serve
RANGE_Q_FROM   = 1596          // range query: "the 84 newest students", IDs 1596..1679
RANGE_Q_TO     = 1679
HOT_KEY        = 0             // the celebrity's ID; p(0) = 0, so it is on S0 under every strategy
```

Derived inputs:

```
N     = clamp(round(shards), 2, 8)
h     = clamp(hotPct, 0, 50) / 100
Neff  = add ? N + 1 : N                       // 2..9, never 0
```

**Keys per shard** (`keys[i]`, i = 0 … Neff − 1). The builder computes these in code by assigning every k in 0 … 1,679 with the rules above; the closed forms below give the same numbers and were checked against that loop.

```
Range, add off:   keys[i] = 1680 / N                      for all i
Range, add on:    keys[i] = 1680 / N   for i < N−1;   keys[N−1] = keys[N] = 840 / N
Hash mod N:       keys[r] = floor(1680 / Neff) + (r < 1680 mod Neff ? 1 : 0)
Hash ring:        keys[i] = T[i] − (largest token among the first Neff that is < T[i])   for T[i] > 0
                  keys[0] = 1680 − (largest token among the first Neff)
```

**Keys moved** (only when Add one shard is on; otherwise 0). Computed in code as the count of k whose shard differs between N and N + 1:

```
Range:      moved = 840 / N                                   // half of the newest range
Hash mod N: M = N·(N+1);  stay = floor(1680 / M)·N + min(1680 mod M, N);  moved = 1680 − stay
            // a value stays only if p mod N == p mod (N+1), i.e. (p mod M) < N
Hash ring:  moved = T[N] − (largest of T[0..N−1] that is < T[N])   // the new shard's arc, taken from one neighbour
movedPct = moved / K
```

**Traffic.** A share `h` of all reads goes to key 0 (on S0); the rest, `1 − h`, is spread evenly over all 1,680 keys.

```
share[i]    = (1 − h) · keys[i] / K  +  (i == 0 ? h : 0)
busiest     = max_i share[i]          // always S0 (S0 holds the most keys under every rule); ties → lowest index
fair        = 1 / Neff
imbalance   = busiest / fair          // = busiest × Neff
busiestRps  = busiest × TOTAL_READS
busiestUtil = busiestRps / SHARD_CAP
```

**Shards asked.** Point lookup ("get student 7"): always **1**. Range query (IDs 1,596–1,679), computed in code as the number of distinct shards owning those 84 IDs:

```
Range:            1        // 1596 ≥ 1680 − 840/N for every N ≤ 8, so they all sit in the newest range
Hash mod N/ring:  Neff     // the 84 shuffled values hit every shard (checked for every N and Neff)
```

**New sign-ups.** Where the next 1,680 students (IDs 1,680–3,359) land:

```
Range:            newBusiest = 100%                   // every new ID is above the last boundary
Hash mod N/ring:  newBusiest = max_i keys[i] / K      // p(k + 1680) = p(k), so they spread exactly like existing keys
```

**Clamps and guards:**
- `N` rounded and clamped 2 … 8, so `Neff` is 2 … 9 and every division by `N` or `Neff` is safe; `1680 / N` and `840 / N` are exact integers for N = 2 … 8.
- `K` is a non-zero constant; `share`, `busiest`, `movedPct` and `newBusiest` all divide by `K` only.
- `h` clamped 0 … 0.5. Largest possible `busiestRps` is 0.5 + 0.5 × 840/1680 = 0.75 → 750/s (ring, N = 2 or 3), so `busiestUtil` ≤ 187.5%.
- Every displayed number passes `finite()`. Percentages are rounded to 1 decimal (2 for keys moved), loads to whole reads/s, imbalance to 2 decimals.
- **Saturation:** if `busiestRps > SHARD_CAP` show `{busiestRps}/s · over capacity (saturated)` instead of a utilisation above 100%.

### Metrics row (5)

| Metric | Value | Tone |
|---|---|---|
| Busiest shard load | `S0 · {busiestRps}/s · {busiestUtil}%` or the saturated label | ok ≤ 80%, warn ≤ 100%, bad above |
| Imbalance (busiest ÷ fair share) | `{imbalance}×` with hint "fair share = 1/{Neff} = {fair}%" | ok ≤ 1.25, warn ≤ 2, bad above |
| Keys moved by adding a shard | `{moved} of 1,680 ({movedPct})`, or `0 (no shard added)` | ok < 34%, warn < 60%, bad ≥ 60% |
| Shards asked: point / range query | `1 / {rangeShards}` | ok if range = 1, warn otherwise |
| New sign-ups on busiest shard | `{newBusiest}` | ok ≤ 1.25 × fair, warn ≤ 2 × fair, bad above |

### Presets (3)

Each sets all four controls.

| Name | Strategy | Shards | Add one shard | Hot-key share |
|---|---|---|---|---|
| Open a 4th hall (mod-N) | Hash mod N | 3 | on | 0 % |
| Seat by sign-up order | Range | 4 | off | 0 % |
| The celebrity | Hash ring | 4 | off | 40 % |

**1. Open a 4th hall (mod-N)**

| Quantity | Arithmetic | Value |
|---|---|---|
| Neff | 3 + 1 | 4 |
| Keys per shard | 1680 / 4 | **420 / 420 / 420 / 420** (before: 560 / 560 / 560) |
| Keys moved | M = 12; stay = 140 × 3 + min(0, 3) = 420; 1680 − 420 | **1,260 of 1,680 (75.00%)** |
| Busiest share | 420 / 1680 | 25% (fair 25%) |
| Busiest load | 0.25 × 1000 = 250/s; 250 / 400 | **250/s · 62.5%** |
| Imbalance | 0.25 × 4 | **1.00×** |
| Shards asked | point / range | **1 / 4** |
| New sign-ups on busiest | 420 / 1680 | **25%** |

**2. Seat by sign-up order**

| Quantity | Arithmetic | Value |
|---|---|---|
| Keys per shard | 1680 / 4 | **420 / 420 / 420 / 420** (S0 0–419, S1 420–839, S2 840–1259, S3 1260–1679) |
| Keys moved | add off | **0** |
| Busiest load | 0.25 × 1000 = 250/s; 250 / 400 | **250/s · 62.5%** |
| Imbalance | 0.25 × 4 | **1.00×** |
| Shards asked | IDs 1596–1679 all in S3 | **1 / 1** |
| New sign-ups on busiest | every new ID > 1679 → S3 | **100%** (fair 25%: bad) |

**3. The celebrity**

| Quantity | Arithmetic | Value |
|---|---|---|
| Keys per shard | tokens 0, 840, 420, 1260 → arcs of 420 | **420 / 420 / 420 / 420** |
| Busiest share | 0.4 + 0.6 × 420/1680 = 0.4 + 0.15 | 55% (fair 25%) |
| Busiest load | 0.55 × 1000 = 550/s > 400 | **550/s · over capacity (saturated)** |
| Imbalance | 0.55 × 4 | **2.20×** (bad) |
| Keys moved | add off | **0** |
| Shards asked | | **1 / 4** |
| New sign-ups on busiest | 420 / 1680 | **25%** |

Default state (no preset): Hash mod N, 3 shards, add off, 0 % → keys **560 / 560 / 560**, busiest **333/s · 83.3%** (warn), imbalance **1.00×**, keys moved **0**, shards asked **1 / 3**, new sign-ups on busiest **33.3%**.

### Try This in 60 Seconds (3 missions)

1. Load **Open a 4th hall (mod-N)**: 1,260 of 1,680 keys move (75%). Switch Strategy to `Hash ring`: only **420 (25%)** move, to the same 420 / 420 / 420 / 420 layout. Now turn Add one shard off: the 3-shard ring is lumpy (840 / 420 / 420), S0 carries 50% of reads, **500/s, over capacity**, imbalance **1.50×**; that lumpiness is why real rings use virtual nodes.
2. Load **Seat by sign-up order**: the range query asks **1** shard, but **100%** of new sign-ups land on S3. Switch to `Hash mod N`: the range query now asks **4** shards and new sign-ups drop to **25%** per shard. Switch back to `Range` and turn Add one shard on: only **210 keys (12.5%)** move, yet new sign-ups are still **100%** on the new S4.
3. Load **The celebrity**: S0 is at **550/s, saturated**, imbalance **2.20×**. Raise Shards to 8: S0 is still **475/s, saturated** (0.4 + 0.6 × 210/1680 = 0.475), and imbalance gets *worse*, **3.80×**. Now set Hot-key share to 0 %: **125/s · 31.3%**, imbalance **1.00×**. Shards can't split one key.

### Explain why (events, one line each)

- Mod-N, add on: "The rule changed from p mod {N} to p mod {N+1}. A key stays only if both remainders match, so {moved} of 1,680 keys ({movedPct}) move to a different shard."
- Ring, add on: "S{N} lands at ring position {T[N]} and takes only the {moved} keys on its arc, all from S{src}. Every other key keeps its shard."
- Range, add on: "S{N−1} held the newest IDs, so it is split in half: S{N} takes IDs {1680 − 840/N}–1679 ({moved} keys). Other shards don't move."
- Range, new sign-ups: "New students get the highest IDs, so every sign-up lands on S{Neff−1}. One shard takes 100% of new writes while the other {Neff−1} take none."
- Range, range query: "IDs 1596–1679 are neighbours, and range sharding keeps neighbours together: 1 shard answers."
- Hash (mod or ring), range query: "Hashing scatters neighbouring IDs, so 'the 84 newest students' must ask all {Neff} shards and wait for the slowest (scatter-gather, see F08's fan-out tail)."
- Hot key, h > 0: "Student 0 alone sends {h × 1000}/s to S0. More shards shrink everyone else's share, but not this key's."
- Saturated: "S0 needs {busiestRps}/s but a shard serves 400/s. Adding shards can't split one key: cache it (F12) or split it into several keys (M01)."
- Ring lumpy (h = 0 and max keys > 1.25 × K/Neff): "With only {Neff} positions on the ring, S{i}'s arc holds {keys[i]} keys, {ratio}× its fair share. Real rings give each server many positions (virtual nodes) to even this out."
- Mod-N, Neff = 9: "1,680 doesn't divide by 9, so six shards hold 187 keys and three hold 186."
- Imbalance > 2 (any cause): "The busiest shard carries {imbalance}× its fair share; the whole system is limited by that one shard, not the average."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. Don't shard until one machine (even a bigger one) can't hold your data or your writes with room to spare.
2. Pick the shard key your most common query names, so it hits one shard; hash it for even spread, use ranges only if range queries matter more than new-key hot spots.
3. Never use plain `hash mod N` if N will change: use a ring or many more slices than machines, and plan for hot keys separately.

### Mainstream tools (indicative; from memory, not verified against sources)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| Vitess (oss) | Sharding layer in front of many MySQL servers; a router (VTGate) sends each query to the right shard | Keeping MySQL while growing past one machine; built-in resharding workflows | Queries across shards are limited and slow; you design the shard key ("vindex") up front |
| Citus (oss, PostgreSQL extension) | Turns PostgreSQL into a sharded database: tables are hash-distributed by a distribution column | Plain SQL on many machines; joins stay fast when tables share the same shard key (co-location) | Joins on other columns become cross-shard; shard count (default 32, indicative) is chosen per table |
| MongoDB sharded clusters (oss) | MongoDB's sharding feature: data split into chunks by a ranged or hashed shard key, routed by `mongos`, moved by a balancer | Splitting and moving chunks automatically as data grows | Queries without the shard key go to every shard; a rising key (timestamps, ObjectIds) with ranged sharding sends all inserts to one shard |
| CockroachDB (oss / managed) | Distributed SQL database that splits tables into key-ordered ranges (about 512 MiB each, indicative) and moves them automatically | Automatic splitting and rebalancing; range scans stay ordered | Sequential primary keys make the newest range hot; it recommends UUIDs or hash-sharded indexes |
| Elasticsearch (oss) | Search engine; each index is split into primary shards, document → shard by `hash(_routing) mod shards` | Searching across many machines in parallel | The primary shard count is fixed at index creation (changing it means split/reindex); most searches are scatter-gather across all shards |
| Redis Cluster (oss) | Redis split into 16,384 hash slots (`CRC16(key) mod 16384`), slots assigned to nodes | Moving a few slots to a new node instead of re-hashing every key | Multi-key commands need all keys in one slot (use `{hash tags}`); one hot key still lives on one node |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-01-partitioning`

| Plain-English intuition | Mastery term |
|---|---|
| "Which hall a student sits in" | Placement function: key → partition (`hash(key) mod N`, key-range, consistent hashing) |
| "The seating chart at the entrance" | Request router reading a versioned partition map (routing map) |
| "Opening a 4th hall makes most students move" | Rebalance blast radius: mod-N remaps ≈ 1 − 1/N′ of keys; fixed logical partitions (P ≫ N) move whole partitions instead |
| "One celebrity everyone visits" | Hot partition / hot key; mitigations: salting, split-for-heat, caching the key |
| "Ask every hall and wait for the slowest" | Scatter-gather fan-out; local vs global secondary indexes |
| "Each server takes many seats around the circle" | Virtual nodes (vnodes) on the consistent-hash ring |

What changes at massive scale (`changes`, exactly 3):

1. Systems create many more slices than machines up front (for example 256 logical partitions on 8 servers), so growing moves whole slices and never re-hashes every key.
2. Hot keys are detected continuously and fixed one key at a time, for example by splitting a key's writes across several sub-keys, at the price of reading all of them back.
3. The routing map becomes versioned config: while data moves, some routers hold a stale map, and copying is throttled so it doesn't slow live requests.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f10-sharding-101-`)

**`f10-sharding-101-q1` (scenario).** A campus food-delivery app stores orders on 4 shards. About 80% of reads are "show my orders" (by customer). The busiest canteen takes 30% of all orders, and the canteen dashboard ("today's orders for my canteen") is opened a few times an hour. Which shard key fits best?
- A. Range by `order_time`.
- B. Hash of `customer_id`. **(correct)**
- C. Hash of `canteen_id`.
- D. Hash of `order_id`.
- *Hint:* Which key does the most common query name, and does any single value of that key carry a big slice of traffic?
- *Explanation:* "Show my orders" names the customer, so hashing `customer_id` sends 80% of reads to exactly one shard, and thousands of customers spread evenly; the rare canteen dashboard becomes a 4-shard scatter-gather, which is acceptable a few times an hour (B). Range by time (A) puts every new order on the newest range, so 100% of writes hit one shard, and "my orders" spans many ranges. `canteen_id` (C) makes the busy canteen a hot key: 30% of all orders on one shard, against a fair share of 25%, plus its slice of everything else, and "my orders" would scatter. `order_id` (D) spreads perfectly, but "my orders" doesn't name an order id, so 80% of reads would ask all 4 shards.

**`f10-sharding-101-q2` (scenario).** A table is split with `hash(key) mod 4`. You add a 5th shard and change the rule to `mod 5`. Roughly what share of rows must move?
- A. 20%
- B. 25%
- C. 50%
- D. 80% **(correct)**
- *Hint:* Try keys 0–19 by hand: which ones have the same remainder mod 4 and mod 5?
- *Explanation:* A key stays only if `k mod 4 = k mod 5`. Among keys 0–19 that is true only for 0, 1, 2 and 3, so 4 of 20 stay and 16 of 20 = 80% move; in general about N/(N+1) = 4/5 (D). 20% (A) is what a consistent-hash ring would move: about 1/(N+1), only the new shard's arc. 25% (B) is the old per-shard share, 1/4, not the number that moves. 50% (C) is a guess; with mod-N the moved share grows toward 100% as N grows.

**`f10-sharding-101-q3` (scenario).** A social app gets 2,000 reads/s on 5 shards; each shard serves 600 reads/s (indicative). One celebrity's profile key gets 45% of all reads. A teammate proposes going to 10 shards. What happens?
- A. It fixes it: 2,000 ÷ 10 = 200/s per shard, well under 600.
- B. It doesn't: that key alone is 900/s on one shard, over 600 at any shard count, so fix the key itself (keep copies of it in a cache, or split it). **(correct)**
- C. It fixes it only if you also switch from hash sharding to range sharding.
- D. It fixes it only if you also switch from `hash mod N` to a consistent-hash ring.
- *Hint:* Work out the hot shard's load at 5 shards and at 10. Which part doesn't shrink?
- *Explanation:* The hot key's 0.45 × 2,000 = 900/s always lands on one shard. Today that shard serves 900 + 1,100 ÷ 5 = 1,120/s; with 10 shards it serves 900 + 1,100 ÷ 10 = 1,010/s, still far over 600 (B). A uses the average and ignores that one key can't be split across shards. Range sharding (C) still puts one key on one shard, and adds a newest-range hot spot. A ring (D) changes how much data moves when you add shards, not where one key lives.

**`f10-sharding-101-q4` (scenario).** An activity log is hash-sharded by `event_id` across 10 shards. "Errors in the last hour" must ask all 10. Each shard usually answers in 10 ms but takes 200 ms 1% of the time, independently. How often is the whole query slow?
- A. About 1% of the time.
- B. About 10% of the time. **(correct)**
- C. About 50% of the time.
- D. Never: the 10 shards are asked in parallel, so slow replies hide behind fast ones.
- *Hint:* Scatter-gather finishes when the slowest reply arrives. What is the chance that all 10 are fast?
- *Explanation:* All 10 are fast with probability 0.99¹⁰ ≈ 0.904, so at least one is slow ≈ 9.6% of the time, about 10× a single shard's rate (B; F08's fan-out tail). 1% (A) is one shard's rate, true only if you asked one shard. 50% (C) would need each shard to be slow about 6.7% of the time. Parallel requests (D) save you from adding the times together, but you still wait for the slowest, so one slow shard makes the query slow.

### Mini-design prompt (`defend`-style, id `f10-sharding-101-design`)

**Prompt.** "CampusSwap" is a campus marketplace where buyers message sellers. It has 10,000 users today and plans for **1,000,000** users within 2 years. Design how the `messages` table is stored: say when one database stops being enough, choose a shard key (`conversation_id`, `user_id` or `sent_at`), a strategy and an initial shard count with headroom, and name the query that becomes scatter-gather. Show the arithmetic.

**Numbers (indicative).** Each user sends 20 messages/day. A message row is 1 KB including index overhead. Messages are kept 2 years (730 days). Peak traffic is 10× the daily average. One database machine is comfortable up to 2 TB of data and 5,000 writes/s. Every conversation is between one buyer and one seller.

**Walkthrough answer.**
1. **Today (10,000 users).** 10,000 × 20 = **200,000** messages/day × 1 KB = 200 MB/day; × 730 = **146 GB** after 2 years. Writes: 200,000 ÷ 86,400 ≈ 2.3/s, peak ≈ **23/s**. One database, no sharding.
2. **At 1,000,000 users.** 1,000,000 × 20 = **20,000,000**/day = 20 GB/day; × 730 = **14,600 GB = 14.6 TB**. Writes: 20,000,000 ÷ 86,400 ≈ 231/s, peak ≈ **2,315/s**, under 5,000. The reason to shard is disk (14.6 TB vs 2 TB), not writes.
3. **Access patterns.** (a) Open a conversation: latest 50 messages (most common). (b) Send a message. (c) My inbox: my conversations with their newest message. (d) Search all my messages for a word (rare).
4. **Shard key.** `conversation_id`: (a) and (b) touch exactly 1 shard. `user_id`: each message belongs to two users, so either it is written twice (once per user's shard) or (a) may read 2 shards. `sent_at` (range): every new message lands on the newest range, so 100% of the 2,315/s peak hits one shard, and (a) spans old and new ranges. **Choose a hash of `conversation_id`.**
5. **Shard count.** Keep each shard at half the comfortable size for headroom: 14.6 TB ÷ 1 TB = 14.6 → **16 shards** (rounded up). Per shard: 14.6 ÷ 16 ≈ **0.91 TB** and 2,315 ÷ 16 ≈ **145 writes/s** at peak. Shard when you approach about 1 TB on the single database, not at 10,000 users.
6. **Strategy.** A consistent-hash ring (or a tool with many fixed slots, like Redis Cluster's 16,384): adding a 17th shard moves about 1/17 of the data, 14.6 ÷ 17 ≈ **0.86 TB**. With `hash mod 16` → `mod 17` it would be about 16/17 ≈ **13.7 TB**.
7. **Scatter-gather.** (c) and (d) don't name a conversation, and a user's conversations are spread over up to 16 shards. Make (c) cheap with a separate `inbox` table hash-sharded by `user_id`, updated on every send (2 extra writes per message, one per participant: F05's denormalisation; 2 × 2,315 = 4,630/s at peak, ≈ 289/s per shard over 16 shards). Accept (d) as a 16-shard scatter-gather: it's rare, and you wait for the slowest shard.
8. **Hot keys.** A busy seller with 500 conversations is spread over all 16 shards (≈ 31 each) because the key is the conversation, not the seller. A conversation has only two people, so no single conversation becomes a celebrity key. Each shard is usually also replicated (see F09).

**Self-check rubric.**
- You did the size and write arithmetic for both 10,000 and 1,000,000 users and said which limit (disk, not writes) forces sharding, and when.
- Your shard key is named by the most common query, and you said what the other two candidate keys would cost (double writes, newest-range hot spot).
- Your shard count has headroom and comes with per-shard numbers, and you chose a scheme where adding a shard moves about 1/(N+1) of the data, not most of it.
- You named the scatter-gather query and either accepted it (rare) or paid for a second, differently keyed table with extra writes.

### Glossary (10 terms; every `<Term>` used in the chapter appears here)

| Term | Plain-English definition |
|---|---|
| Shard | One slice of a table's rows, stored on its own machine; together the shards hold every row exactly once (before any replicas). |
| Shard key | The column whose value decides which shard a row lives on (`student_id`); the same idea as F05's partition key, now picking a machine. |
| Range sharding | Giving each shard a continuous range of shard-key values (IDs 0–419, 420–839, …), so neighbouring keys live on the same shard. |
| Hash sharding | Scrambling the shard key with a hash and taking the remainder (`hash(key) mod N`) to pick a shard, so keys spread evenly but neighbours scatter. |
| Hot key | One key, or one narrow range like "today", that gets far more traffic than the rest and overloads the shard holding it. |
| Scatter-gather | Sending one query to every shard and merging the answers; it finishes only when the slowest shard replies. |
| Consistent hashing | Placing shards and keys on a circle and giving each key to the next shard clockwise, so adding a shard moves only about 1/(N+1) of the keys. |
| Virtual node | One of many positions a single server takes on the consistent-hash ring, so each server's share evens out (explained in M01). |
| Routing layer | The code or service that maps a key to its shard and the shard to a machine address, so the app never hard-codes where data lives. |
| Rebalancing | Moving rows between shards when you add or remove one, by copying data while still serving traffic. |

---

## Open questions

1. **Hash stand-in.** `p(k) = (23 × k) mod 1680` is a shuffle, not a real hash function; it is chosen so every count is exactly computable and each value 0–1,679 is used once. The sandbox description should say "stands in for a real hash". The Learn toy uses the ID itself as the hash (`id mod 3`) for hand arithmetic; card 4 says real systems scramble first.
2. **Ring tokens are fixed and lumpy on purpose.** One token per shard at ½, ¼, ¾, ⅛, … of the ring makes N = 2, 4, 8 perfectly even and N = 3, 5, 6, 7 lumpy (S0 holds 840 keys at N = 3). Moves are 25% for 2→3 and 3→4, 12.5% for 4→5 … 7→8, and 6.25% for 8→9, close to but not exactly 1/(N+1). This motivates virtual nodes without modelling them (M01 depth).
3. **Range "add one shard" = split the newest range in half**, as range-sharded systems split a hot or large range; it is not a re-cut into N + 1 equal ranges. So range moves the fewest keys (840/N), which could read as "range is best": mission 2 and the events point out that new sign-ups stay 100% on one shard.
4. **One hot key, always on S0.** Key 0 hashes to 0 under every strategy, and S0 always holds the most keys, so the busiest shard is always S0. Keeps the hot-key arithmetic one line; the builder should still compute `max` over all shards.
5. **Read traffic only.** Reads are uniform plus the hot key; writes appear only as the "new sign-ups" metric. Capacity is 400 reads/s per shard and 1,000 reads/s total (indicative), chosen so the default 3-shard layout sits at 83% and a 50% hot key saturates at any N.
6. **Tool facts from memory.** Citus default shard count (32), CockroachDB range size (512 MiB), Redis Cluster's 16,384 slots and CRC16, Elasticsearch's fixed primary shard count and MongoDB's balancer are indicative and were not checked against current docs.
7. **Cross-references checked (orchestrator audit).** F08 teaches the fan-out tail 1 − (1 − s)^N and F09 defines a replica as a full copy; the references here match. The original first myth ("add read replicas for disk/write capacity") duplicated F09's "followers don't add write capacity" myth and was replaced by "Sharding makes every query faster".
