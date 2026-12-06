---
slug: f16-time-and-ids-101
id: F16
title: "Time & IDs 101"
phase: 1
bridges_to: mastery-07-clocks-and-ids
---

# F16: Time & IDs 101

Summary line for the chapter header: *Every machine keeps its own clock and none of them agree exactly: see why "sort by timestamp" can put a reply before its question, and how to hand out unique ids from many machines without a single counter.*

All drift rates, sync errors, insert rates and probabilities are **indicative** toy constants (stated in Tab 2), chosen so the arithmetic is easy to check by hand. Real clocks, networks and databases vary widely.

**Batch scope.** F16 owns two jobs. (a) **Telling time across machines:** quartz clocks drift, NTP keeps them close (milliseconds, not exact) and can step a clock backwards, wall clock vs monotonic clock (monotonic for durations and timeouts), why sorting by timestamp across machines can put a reply before its question (mis-ordered when the gap is smaller than the skew), and Lamport clocks at intuition level (each message carries a number; the receiver takes max + 1); vector clocks are **named only** (F11 named them for siblings). (b) **Handing out unique ids:** auto-increment from one database (simple, ordered, one bottleneck, breaks across shards: F10 reference), random UUID v4 (122 random bits, no coordination, no order, tiny collision odds via a birthday-style toy), Snowflake-style 64-bit ids (41-bit ms timestamp, 10-bit machine id, 12-bit sequence: 4,096 ids per ms per machine, 1,024 machines, about 69.7 years) with UUIDv7 named, why time-ordered ids are index-friendly (F04's sorted index: new keys land at the end), what a backwards clock step does to a time-based id generator (wait or refuse, never reuse), and why ids are only *roughly* time-sorted across machines. It does **not** re-teach last-write-wins or siblings (F11: referenced, and this chapter shows *why* F11's 50 ms slow clock lost the `mug` write), consensus, Raft, leases or fencing tokens (F24: named at most), transactions or isolation (F18), queue ordering per partition (F14: one reference), feed cursors (F13: referenced; this chapter explains why its "ids grow over time" assumption mostly holds), B-tree page splits (F22: named only), or TrueTime and hybrid logical clocks (M07: named only).

### Terms used (wrap the first use in `<Term>`; all 10 are in the glossary)

Clock drift · NTP · Clock skew · Wall clock · Monotonic clock · Lamport clock · Auto-increment ID · UUID · Snowflake ID · Epoch

"Step" and "slew" (two ways NTP corrects a clock), "sequence number", "machine id", "birthday problem", "vector clock", "UUIDv7", "time-ordered" and "ppm" (parts per million) are explained inline in plain words, not wrapped in `<Term>`, to keep distinct Terms at 10. "Primary key" and "index" (F04), "shard" (F10), "last-write-wins" (F11), "cursor pagination" (F13) and "load balancer" (F03) are earlier chapters' terms and are used unwrapped with a pointer. The word "monotonic" also appears in F09's Term "monotonic reads"; card 3 says both mean "only moves forward", applied to different things.

### Toy setup (used across Learn)

**QuadMarket**, a campus marketplace, runs on app servers that each keep their own clock.

- **Clocks:** server **S1** is correct; server **S2**'s clock runs **50 ms slow** (the same skew as F11's laptop node).
- **The conversation:** Asha asks "Is the bike still available?" through S1 at true time **10:00:00.100**. Ben replies "Yes!" **20 ms** later (true time 10:00:00.120) through S2.
- **Stamps:** S1 writes `.100`; S2 reads its slow clock and writes `.120 − 50 = .070`. Sorted by timestamp, the reply (`.070`) comes before the question (`.100`).
- **Snowflake toy:** epoch = 2026-01-01 00:00:00.000 UTC; app server **M3** has machine id **3**.

---

## Tab 1: Learn

### Before You Start

1. From F04: a primary key names exactly one row, and an index is a sorted tree of keys; a new key is filed in its sorted place.
2. From F10 and F11: rows are split across shards, and F11's last-write-wins kept the larger timestamp from a node whose clock ran 50 ms slow, losing the later click.
3. Binary: 10 bits hold 2¹⁰ = 1,024 values, 12 bits hold 4,096, and shifting a number left by 12 bits multiplies it by 4,096.

### Everyday Analogy

At a city marathon, marshals at each checkpoint write down runners' times on their own wristwatches, and the watches disagree by a few seconds. Compare one runner's times across two marshals and she can appear to reach checkpoint 2 before she left checkpoint 1. Bib numbers come from several registration booths, each with its own prefix (booth 3 hands out 3-0001, 3-0002, …), so no two runners share a number although the booths never talk. The analogy breaks down on scale: watches drift by seconds a day, while servers disagree by milliseconds and hand out millions of numbers a second.

### Why This Exists

**Problem.** Your app runs on many machines, and two everyday jobs quietly assume there is only one. "Sort by time" assumes one clock, but every machine keeps its own and they disagree by milliseconds. "Give each row a new id" assumes one counter, but one database handing out every id is a bottleneck, and it breaks once you shard (F10).

**Fix.** Keep clocks close with NTP, time durations with a monotonic clock, and when cause and effect must stay in order, carry a counter inside each message. For ids, let each machine make its own: random (UUID), or time + machine number + counter (Snowflake), which stays unique without talking and sorts roughly by time.

**When not to use it.** At 10,000 users one database can hand out auto-increment ids for years. Don't build an id scheme until one counter is your bottleneck or you shard.

*(≈ 145 words.)*

### Follow One Request (StepTrace)

Toy setup: Snowflake-style ids, epoch 2026-01-01. Ben's reply reaches app server **M3** (machine id 3) exactly **1,000 ms** after the epoch.

| # | label | detail |
|---|---|---|
| 1 | Read the clock | M3 reads its wall clock: **1,000** ms since the epoch. Its last id used ms 1,000 too, and **5** ids were already made in this ms. |
| 2 | Next sequence | Same ms, so the sequence number goes up: **5** (it restarts at 0 each new ms). At most 4,096 per ms (12 bits). |
| 3 | Pack the bits | `1000 × 4,194,304 + 3 × 4,096 + 5` = 4,194,304,000 + 12,288 + 5 = **4,194,316,293**. Time sits in the top bits, so a later ms always gives a bigger id on this machine. |
| 4 | Insert the row | The database files the id in its primary-key index (F04). It is the biggest key so far, so it lands at the **end** of the sorted index: 1 page touched, next to the last insert. |
| 5 | The price | Asha's question came from S1, whose clock is **50 ms** ahead of S2's. A reply made on the slower server within 50 ms of the question gets a smaller timestamp, so it sorts **first**. Ids are only roughly time-sorted across machines. |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **Every machine's clock drifts**
   - *definition:* A computer keeps time with a small quartz crystal that ticks a little too fast or too slow. That error rate is called <Term def="How fast a machine's clock gains or loses time against true time, measured in ppm (parts per million); 50 ppm is about 4.3 s a day (indicative).">clock drift</Term>, measured in ppm (parts per million: microseconds gained or lost per second).
   - *example:* 50 ppm (indicative) = 50 µs per second. A day is 86,400 s: 86,400 × 50 µs = **4.32 s** a day. If S1 gains 50 ppm and S2 loses 50 ppm, after one day without correction they are **8.64 s** apart.
   - *gotcha:* Drift changes with temperature and load, so you can't measure it once and subtract it forever. Clocks must be corrected again and again from an outside source.

2. **NTP keeps clocks close, not equal**
   - *definition:* <Term def="Network Time Protocol: a machine asks time servers for the time, corrects for the network round trip, and adjusts its own clock; it keeps clocks within milliseconds, not exactly equal.">NTP</Term> (Network Time Protocol) asks a time server for the time and corrects for the round trip. Small errors are fixed by a slew (running the clock slightly faster or slower until it catches up); large ones by a step (jumping the clock straight to the new time).
   - *example:* S2 sends a request at 10:00:00.000 by its own clock; the reply says "10:00:05.000" and arrives at 10:00:00.020, a 20 ms round trip. NTP assumes the answer is 10 ms old, so true time ≈ **10:00:05.010**: S2 is 5.010 s behind. If the trip out took 15 ms and back 5 ms, that guess is **5 ms** off.
   - *gotcha:* A step can move the clock **backwards**: a clock 200 ms fast is jumped back 200 ms, so it shows the same 200 ms twice. Within one data center NTP keeps servers within a few milliseconds (indicative), never zero; the difference between two clocks at the same moment is the <Term def="The difference between two machines' clocks at the same moment, e.g. server S2 reads 50 ms behind server S1.">clock skew</Term>.

3. **Wall clock vs monotonic clock**
   - *definition:* Every machine has two clocks. The <Term def="The time-of-day clock (10:00:00.100) that NTP keeps adjusting, even backwards; right for stamping when something happened, wrong for measuring how long it took.">wall clock</Term> says the time of day and is adjusted by NTP. The <Term def="A counter that only moves forward, such as milliseconds since the machine booted; right for durations and timeouts, meaningless to compare between machines.">monotonic clock</Term> only moves forward (for example, ms since boot) and nobody ever adjusts it. "Monotonic" means "only moves forward", the same word as F09's monotonic reads, applied to a clock.
   - *example:* A request starts at wall 10:00:00.000, monotonic **5,000** ms. Midway, NTP steps the wall clock back 200 ms. It ends 50 ms later: wall 09:59:59.850, so wall end − start = **−150 ms**. Monotonic: 5,050 − 5,000 = **50 ms**, correct.
   - *gotcha:* Time durations and timeouts with the monotonic clock; stamp "when did this happen" with the wall clock. Never compare two machines' monotonic readings: each counts from its own boot.

4. **Sorting by timestamp across machines**
   - *definition:* A timestamp tells you what one machine's clock said. Across two machines with skew s, an earlier event on the machine whose clock is ahead and a later event Δ ms after it on the other machine get stamps in the wrong order whenever **Δ < s**.
   - *example:* Asha's question via S1: stamp `.100`. Ben's reply via S2, 20 ms later, with S2 50 ms slow: `.120 − 50 = .070`. Δ = 20 < 50, so the reply sorts **before** the question. A reply 60 ms later gets `.110`: Δ = 60 > 50, correct order. This is exactly why F11's `mug`, clicked 20 ms after `notebook` on a 50 ms slow node, lost under last-write-wins.
   - *gotcha:* Better NTP shrinks the window; it never closes it. Any two events on different machines closer together than the skew can swap places, and nothing in the data tells you it happened.

5. **Lamport clock: carry a counter in every message**
   - *definition:* A <Term def="A counter on each machine that is carried in every message; the receiver sets its counter to max(own, received) + 1, so an effect always gets a bigger number than its cause.">Lamport clock</Term> ignores the time of day. Each machine keeps a counter; every message carries the sender's number, and the receiver sets its counter to max(own, received) + 1. An event that *depends on* another one (a reply to a question) always gets a bigger number.
   - *example:* S1's counter is 5; Asha's question gets **6** and carries 6. S2's counter is 3; when Ben replies to the question it has seen, S2 takes max(3, 6) + 1 = **7**. Sort by these numbers: question 6, reply 7, correct, whatever the clocks say.
   - *gotcha:* It only orders cause → effect. An unrelated listing that S2 stamped 4 earlier says nothing about real time, and two events that never saw each other can't be told apart from "one came first". Detecting "happened side by side" needs a vector clock, one counter per machine (named in F11). Agreeing on one order for *everything* is consensus (F24).

6. **Auto-increment from one database**
   - *definition:* An <Term def="An id handed out by one database counter: 1, 2, 3, … Simple, ordered and 8 bytes, but one place makes every id.">auto-increment ID</Term> comes from one database counter: 1, 2, 3, …. It is short (8 bytes), unique and in exact arrival order, because one place hands out every number.
   - *example:* One database doing 5,000 inserts/s (indicative, F10's machine): ids are capped at **5,000/s** however many app servers you add. Split `messages` over 4 shards (F10), each with its own counter, and all four hand out id **1**: four different rows with the same id.
   - *gotcha:* The classic patch is booth prefixes by arithmetic: shard k hands out k, k + 4, k + 8, … (shard 1: 1, 5, 9; shard 2: 2, 6, 10). Unique again, but adding a 5th shard breaks the pattern, and ids from different shards no longer follow time.

7. **Random UUID v4**
   - *definition:* A <Term def="A 128-bit id. Version 4 fills 122 bits at random, so any machine can make one without asking anyone, but the ids have no order; version 7 starts with a timestamp instead.">UUID</Term> is a 128-bit (16-byte) id. Version 4 fills **122** of those bits at random, so any machine makes one on its own, with no counter and no coordination.
   - *example:* Birthday-style toy: draw 100 random four-digit tickets (10,000 possible values); the chance two match is about 1 − e^(−100²/20,000) ≈ **39%**. With 2¹²² ≈ 5.3 × 10³⁶ values, 1,000,000,000 UUIDs repeat with chance about (10⁹)² ÷ (2 × 5.3 × 10³⁶) ≈ **9.4 × 10⁻²⁰** (indicative).
   - *gotcha:* Random means no order: sort by id and a reply lands before its question half the time. And each new key lands at a random spot in the sorted index (F04): 100 inserts into a 10,000-page index touch about **99.5** different pages instead of 1, in a key twice as wide as 8 bytes.

8. **Snowflake: time + machine + counter**
   - *definition:* A <Term def="A 64-bit id built from a 41-bit millisecond timestamp, a 10-bit machine id and a 12-bit sequence number; unique without coordination as long as machine ids differ, and roughly sorted by time.">Snowflake ID</Term> packs 64 bits: 1 unused sign bit, **41** bits of milliseconds since an <Term def="The starting moment a timestamp counts from: Unix uses 1970-01-01; a Snowflake scheme picks its own, such as 2026-01-01, which sets when its 41 bits run out.">epoch</Term>, **10** bits of machine id and **12** bits of sequence number. Like booth prefixes, each machine's ids can't clash with another's.
   - *example:* 2¹² = **4,096** ids per ms per machine = 4,096,000/s; 2¹⁰ = **1,024** machines → 4,194,304,000/s in total. 2⁴¹ ms = 2,199,023,255,552 ms ≈ **69.7 years**: from a 2026-01-01 epoch, until September 2095. UUIDv7 is the same idea in 128 bits: a 48-bit ms timestamp followed by random bits, no machine id needed.
   - *gotcha:* If NTP steps M3's clock back 50 ms, M3 would reuse ms it already used, restarting the sequence at 0: duplicate ids. So the generator remembers its last ms and **waits** until the clock passes it (or refuses if the jump is large). Across machines, ids follow each machine's clock, so they are only roughly time-sorted (card 4).

### Common Beginner Myths

- **Myth: "NTP keeps every server's clock exactly right."** It keeps them within a few milliseconds (indicative), and when a clock is far off it steps it, sometimes backwards. Code must expect two servers to disagree and a clock to repeat a moment.
- **Myth: "To time a request, subtract the start time from the end time."** With the wall clock, a 200 ms NTP step during a 50 ms request gives −150 ms. Durations and timeouts belong on the monotonic clock.
- **Myth: "Snowflake ids are time-ordered, so sorting by id gives the exact order of events."** Each id carries its own machine's clock. Two events on different machines closer together than the skew (20 ms apart vs 50 ms skew) come out in the wrong order.
- **Myth: "A random UUID is just a bigger auto-increment."** It is twice the size (16 vs 8 bytes) in every index that stores it, it has no order, and its inserts scatter across the index: about 99.5 pages per 100 inserts instead of 1.

---

## Tab 2: Play

### Concept: "Hand out ids from many machines"

You pick how ids are made, how many ids per second the app needs, how many app servers make them, and how far one server's clock runs ahead. The sandbox shows whether the scheme keeps up, how often a reply sorts before its question, what happens when NTP pulls the fast clock back, where new keys land in the index, and how sure you can be that ids never repeat.

The sandbox (plain divs + SVG) shows:
- **Generator diagram:** app-server boxes M0 … M(n−1) (at most 8 drawn, then `+{n−8} more`). For Auto-increment, every box has an arrow into one `Database counter` box, labelled `{L}/s`; it turns `rose` when saturated. For UUID v4 and Snowflake, each box has its own small `id` badge and no shared box. When skew > 0 and n ≥ 2, M1 carries an `amber` tag `+{s} ms`.
- **Bit strip** (Snowflake only): `0 | 41 bits ms | 10 bits machine | 12 bits seq`, with the Learn example `1000 | 3 | 5 → 4,194,316,293`.
- **Order lane:** the 8 fixed question → reply pairs, true order on the left, order by id on the right; pairs that swap are drawn `rose` with a crossing line.
- **Index strip:** a bar of 10,000 index pages with 100 dots for the next 100 inserts: all on the last page for Auto-increment and Snowflake; spread across the bar for UUID v4 (dot i at page `(i × 6,151) mod 10,000`, illustrative only).
- **Metrics row** (5, below).
- **Events:** one line per notable thing, saying what happened and why.

One idea: **one counter is ordered but is a bottleneck, random ids need no coordination but have no order, and time-based ids are fast and index-friendly but inherit every clock's error.**

### Fixed workload (stated in the sandbox description; all indicative)

- **Database counter:** one database applies **5,000 inserts/s** (F10's machine). Under Auto-increment every new id is one insert there.
- **Snowflake layout:** 41-bit ms timestamp from epoch **2026-01-01 00:00:00 UTC**, 10-bit machine id (1,024 values), 12-bit sequence (4,096 per ms). Load is spread evenly over the machines.
- **Clocks:** M0 and every other machine are correct; **M1 runs s ms fast**. At some moment NTP notices and **steps M1 back s ms**. The Snowflake generator's policy is fixed: **wait** until its clock passes the last ms it used.
- **Order test:** 8 fixed question → reply pairs. Each question is created on **M1** and its reply on **M0**, Δ ms later in true time: **Δ = 5, 15, 25, 35, 45, 65, 85, 120 ms**. No Δ is a multiple of 10, so with skew in steps of 10 there are no ties.
- **Index test:** the primary-key index has **10,000** pages; count the pages the next **100** inserts touch.
- **Uniqueness:** ids made over one year = load × 31,536,000 s.

### Controls (4)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| ID scheme | Segmented | `Auto-increment` / `UUID v4` / `Snowflake` | `Snowflake` | How a new row gets its id: one database counter, 122 random bits, or time + machine + counter. |
| Load (IDs per second) | Segmented | `1,000` / `10,000` / `100,000` / `1,000,000` / `10,000,000` | `10,000` | How many new ids the whole app needs each second. |
| Machines | Slider | 1 to 16, step 1 | 4 | App servers making ids (Auto-increment ignores this: one database makes every id). |
| Clock skew (ms) | Slider | 0 to 100, step 10 | 0 | How far M1's clock runs ahead of the others; NTP later steps it back by this much. |

Under Auto-increment the Machines `ControlField` `value` reads `not used: one database counter`; the stored value is kept.

### Model (pure `simulate()`, no randomness)

Constants (all **indicative**):

```
LOADS        = [1000, 10000, 100000, 1000000, 10000000]   // ids per second
DB_CAP       = 5000          // inserts/s one database applies (auto-increment ceiling)
SEQ_PER_MS   = 4096          // 2^12 sequence values per ms per machine
MACHINE_IDS  = 1024          // 2^10
TS_MS        = 2199023255552 // 2^41 ms
YEAR_MS      = 31557600000   // 365.25 days, for the lifetime label
LIFETIME     = '69.7 years · until Sep 2095'   // TS_MS / YEAR_MS = 69.68; epoch 2026-01-01 + 2^41 ms = 2095-09-07
PAIR_DELTAS  = [5, 15, 25, 35, 45, 65, 85, 120]  // ms from question (on M1) to reply (on M0)
PAGES        = 10000         // primary-key index pages
INSERTS      = 100           // next inserts examined
YEAR_S       = 31536000      // seconds of ids for the uniqueness estimate
UUID_SPACE   = 2^122         // 5.3169e36 random values
```

Derived inputs:

```
scheme  = one of 'auto' | 'uuid' | 'snowflake'          // anything else → 'snowflake'
L       = LOADS includes l ? l : 10000
M       = clamp(round(m), 1, 16)
s       = clamp(round(skew / 10) × 10, 0, 100)
hasSkew = M >= 2 && s > 0                              // M1 exists and is ahead
```

**1. Throughput headroom**

```
auto:       cap = DB_CAP;  util = L / DB_CAP;  saturated = L > DB_CAP
uuid:       no shared limit; perMachine = L / M          // each machine makes its own
snowflake:  cap = M × SEQ_PER_MS × 1000
            k   = L / (M × 1000)                         // ids per ms per machine
            util = L / cap  (= k / SEQ_PER_MS);  saturated = k > SEQ_PER_MS
            machinesNeeded = ceil(L / (SEQ_PER_MS × 1000))  // event only
```

**2. Order test (8 pairs, sorted by id)**

```
auto:       mis = 0                    // one counter, arrival order; a reply is inserted after its question
uuid:       mis = 4                    // expected half of 8; label 'random'
snowflake:  mis = hasSkew ? count of Δ in PAIR_DELTAS with Δ < s : 0
            // question on M1 stamped t + s, reply on M0 stamped t + Δ: reply sorts first iff Δ < s
```

**3. NTP steps M1 back s ms** (Snowflake and `hasSkew` only; otherwise not applicable)

```
pauseMs      = s                                  // generator waits until its clock passes the last ms used
held         = round(k × s)                       // ids M1 delays during the wait
dupIfTrusted = round(min(k, SEQ_PER_MS) × s)      // event only: ids reissued if it reused the ms
```

**4. Index locality**

```
pages    = scheme == 'uuid' ? PAGES × (1 − (1 − 1/PAGES)^INSERTS) : 1     // uuid: 99.507 → '≈ 99.5'
keyBytes = scheme == 'uuid' ? 16 : 8
```

**5. Uniqueness**

```
auto:       'guaranteed · one counter'
uuid:       n = L × YEAR_S;  pDup = −expm1(−n² / (2 × UUID_SPACE))      // expm1 keeps tiny values from rounding to 0
snowflake:  'unique while machine ids differ · {M} of 1,024 used · {LIFETIME}'
```

**Clamps and guards:**
- `L` from a fixed list; `M` rounded and clamped 1 … 16, so `M × 1000 ≥ 1000` and `cap ≥ 4,096,000`; `s` rounded to 10 and clamped 0 … 100. `DB_CAP`, `PAGES`, `UUID_SPACE` are non-zero constants.
- Largest values: `k` = 10,000,000 / 1,000 = 10,000; `held` = 10,000 × 100 = 1,000,000; auto `util` = 2,000 (shown as the saturated label, never as 200,000%); `n` = 3.1536 × 10¹⁴, `n²` ≈ 9.9 × 10²⁸, `pDup` ≈ 9.35 × 10⁻⁹. All below 2⁵³ or ordinary doubles; no BigInt. The bit-strip example 4,194,316,293 < 2⁵³.
- Every displayed number passes `finite()`. Formats: ids/s with commas; utilisation 2 decimals under 1%, otherwise 1 decimal; `k` 1 decimal; `pDup` as `{m} × 10^{e}` with 2 significant digits; pages 1 decimal.
- **Saturation labels:** Auto-increment over 5,000/s → `{L}/s needed · one database does 5,000/s · single bottleneck (saturated)`. Snowflake with `k > 4,096` → `{k} per ms per machine needed, 4,096 max · sequence runs out (saturated)`.

### Metrics row (5)

| Metric | Value | Tone |
|---|---|---|
| Throughput | auto `{L}/s of 5,000/s ({util}%)` or saturated label; uuid `no shared limit · {L/M}/s per machine`; snowflake `{L}/s of {cap}/s ({util}%) · {k} per ms per machine` or saturated label | ok ≤ 70%, warn ≤ 100%, bad saturated; uuid ok |
| Replies sorted before their question | `{mis} of 8 pairs`; uuid `≈ 4 of 8 (random order)` | ok 0, warn 1–2, bad ≥ 3 |
| NTP steps M1 back | snowflake + hasSkew `waits {s} ms · ≈ {held} ids delayed`; snowflake, no skew `clocks agree: nothing to step back`; auto / uuid `not affected: no clock in the id` | warn when waiting, otherwise neutral |
| Index pages touched by 100 inserts | `1 of 10,000 (end of index) · 8 B keys` or `≈ 99.5 of 10,000 (scattered) · 16 B keys` | ok 1, bad ≈ 99.5 |
| Uniqueness | auto `guaranteed · one counter`; uuid `repeat in a year ≈ {pDup}`; snowflake `unique while machine ids differ · {M} of 1,024 · lasts to Sep 2095` | ok |

### Presets (3)

Each sets all four controls.

| Name | ID scheme | Load | Machines | Clock skew |
|---|---|---|---|---|
| One database for every id | Auto-increment | 10,000 | 4 | 50 ms |
| Clocks 50 ms apart | Snowflake | 10,000 | 4 | 50 ms |
| Random UUIDs | UUID v4 | 1,000,000 | 8 | 50 ms |

**1. One database for every id**

| Quantity | Arithmetic | Value |
|---|---|---|
| Throughput | 10,000 > 5,000; util 10,000 ÷ 5,000 = 200% | **10,000/s needed · one database does 5,000/s · single bottleneck (saturated)** (bad) |
| Order | one counter | **0 of 8 pairs** (ok) |
| NTP step | no clock in the id | **not affected: no clock in the id** |
| Index | ids only grow | **1 of 10,000 (end of index) · 8 B keys** |
| Uniqueness | | **guaranteed · one counter** |

**2. Clocks 50 ms apart**

| Quantity | Arithmetic | Value |
|---|---|---|
| Throughput | cap 4 × 4,096 × 1,000 = 16,384,000; k = 10,000 ÷ 4,000 = 2.5; util 10,000 ÷ 16,384,000 = 0.061% | **10,000/s of 16,384,000/s (0.06%) · 2.5 per ms per machine** |
| Order | Δ < 50: 5, 15, 25, 35, 45 | **5 of 8 pairs** (bad) |
| NTP step | wait 50 ms; held 2.5 × 50 = 125; trusted would reissue min(2.5, 4,096) × 50 = 125 | **waits 50 ms · ≈ 125 ids delayed** (warn) |
| Index | timestamp in the top bits | **1 of 10,000 (end of index) · 8 B keys** |
| Uniqueness | | **unique while machine ids differ · 4 of 1,024 · lasts to Sep 2095** |

**3. Random UUIDs**

| Quantity | Arithmetic | Value |
|---|---|---|
| Throughput | 1,000,000 ÷ 8 = 125,000 | **no shared limit · 125,000/s per machine** |
| Order | expected half of 8 | **≈ 4 of 8 (random order)** (bad) |
| NTP step | no clock in the id | **not affected: no clock in the id** |
| Index | 10,000 × (1 − 0.9999¹⁰⁰) = 99.507 | **≈ 99.5 of 10,000 (scattered) · 16 B keys** (bad) |
| Uniqueness | n = 1,000,000 × 31,536,000 = 3.1536 × 10¹³; n² = 9.945 × 10²⁶; ÷ (2 × 5.317 × 10³⁶) | **repeat in a year ≈ 9.4 × 10⁻¹¹** |

Default state (no preset): Snowflake, 10,000, 4 machines, 0 ms → throughput **10,000/s of 16,384,000/s (0.06%) · 2.5 per ms per machine**, order **0 of 8**, NTP step **clocks agree: nothing to step back**, index **1 of 10,000 · 8 B**, uniqueness **4 of 1,024 · lasts to Sep 2095**.

### Try This in 60 Seconds (3 missions)

1. Load **One database for every id**: **saturated**, 10,000/s against one database's 5,000/s. Switch to `Snowflake`: **10,000/s of 16,384,000/s (0.06%)**. Now set Load to `10,000,000` and Machines to 2: each machine needs **5,000 per ms**, more than 4,096: **sequence runs out (saturated)**. Set Machines to 3: **12,288,000/s, 81.4%** (warn).
2. Load **Clocks 50 ms apart**: **5 of 8** replies sort before their question, and when NTP pulls M1 back it **waits 50 ms** holding about **125** ids. Set skew to 20: **2 of 8** (the 5 ms and 15 ms pairs), wait 20 ms, ≈ 50 ids. Set skew to 100: **7 of 8**, only the 120 ms pair survives. Then set Machines to 1: **0 of 8**, because one clock can't disagree with itself.
3. Load **Random UUIDs**: **≈ 4 of 8** in random order and **≈ 99.5** index pages for 100 inserts. Switch to `Snowflake`: **1 page · 8 B keys** and **1,000,000/s of 32,768,000/s (3.05%)**, but order becomes **5 of 8**: the clock is back in the id. Switch to `Auto-increment`: 1,000,000/s against 5,000/s, **single bottleneck (saturated)**.

Arithmetic for the missions: (1) Snowflake, 4 machines, 10,000/s as preset 2. 10,000,000 ÷ (2 × 1,000) = 5,000 > 4,096 → saturated (util 10,000,000 ÷ 8,192,000 = 122.1%). 3 machines: cap 12,288,000; k = 3,333.3; util 81.38%. (2) skew 20: Δ < 20 → 5, 15; held 2.5 × 20 = 50. Skew 100: all Δ except 120; held 250. M = 1 → `hasSkew` false → 0, step not applicable. (3) Snowflake, M 8: cap 32,768,000; util 1,000,000 ÷ 32,768,000 = 3.05%; k = 125; Δ < 50 → 5 of 8; held 125 × 50 = 6,250. Auto: 1,000,000 > 5,000 → saturated.

### Explain why (events, one line each)

- Auto, saturated: "Every id is an insert into one database that does 5,000/s; {L}/s needs {util}% of it. More app servers don't help: they all wait on the same counter."
- Auto, always: "One counter hands out 1, 2, 3, … in arrival order, so a reply never sorts before its question and clock skew doesn't matter. With 4 shards each counting from 1, four rows would get id 1 (F10)."
- UUID, order: "UUID v4 ids are 122 random bits: a reply's id is bigger than its question's only by luck, about half the time (≈ 4 of 8)."
- UUID, index: "Random ids land anywhere in the sorted index: 100 inserts touch ≈ 99.5 of 10,000 pages instead of 1, and each key is 16 B instead of 8 B."
- UUID, uniqueness: "{n} ids a year from 122 random bits: the chance any two repeat is ≈ {pDup}. Each machine makes its own ids, so there is no shared counter to saturate."
- Snowflake, saturated: "Each machine needs {k} ids per ms but 12 sequence bits allow 4,096, so the generator waits for the next ms and requests queue. {machinesNeeded} machines would cover {L}/s."
- Snowflake, `util > 0.7`, not saturated: "Machines are using {util}% of their 4,096 ids per ms: a burst could run the sequence out."
- Snowflake, `mis > 0`: "M1's clock runs {s} ms fast, so a question on M1 is stamped {s} ms late; a reply on M0 less than {s} ms later gets a smaller id. {mis} of 8 pairs sort reply-first: ids are roughly time-sorted across machines, not exactly."
- Snowflake, `hasSkew` (step): "NTP steps M1's clock back {s} ms. The generator remembers its last ms and waits {s} ms rather than reuse it, delaying ≈ {held} ids. Trusting the clock would reissue ≈ {dupIfTrusted} ids that already exist."
- Snowflake, `M = 1` and `s > 0`: "One machine, one clock: every id is stamped by the same clock, so skew can't reorder anything."
- Snowflake, index: "The timestamp sits in the top bits, so each new id is the biggest yet and lands at the end of the index: 100 inserts touch 1 page."
- Snowflake, uniqueness: "{M} of 1,024 machine ids in use: ids stay unique as long as no two machines share one. 41 bits of ms from 2026-01-01 last 69.7 years, until Sep 2095."
- Auto or UUID with `s > 0`: "The {s} ms skew doesn't touch these ids: they contain no time. A `created_at` column stamped by the app servers would still be off by up to {s} ms."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. Use the monotonic clock for durations and timeouts, and never trust timestamps from two machines to be in order when they are closer than the clock skew.
2. When order really matters, take it from one place: one counter per conversation, a Lamport number carried in messages, or one queue partition (F14).
3. One database's auto-increment until you shard; then time-ordered 64-bit ids (Snowflake, or UUIDv7 if 16 bytes is fine) with assigned machine ids and a wait-or-refuse rule for clocks that step back.

### Mainstream tools (indicative; from memory, not verified against sources)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| NTP / chrony (oss) | The protocol and a common Linux daemon that sync a machine's clock to time servers | Keeping servers within milliseconds of each other in one data center (indicative); slewing small errors smoothly | Large errors are stepped, sometimes backwards; over the public internet errors of tens of ms are common (indicative) |
| PostgreSQL sequences / MySQL `AUTO_INCREMENT` (oss) | A counter inside one database that hands out the next integer for a column | Simple, 8-byte, ordered ids with zero extra parts | One database makes every id; rolled-back inserts leave gaps; separate shards duplicate ids unless each counts with an offset and step |
| UUID v4 / UUIDv7 (RFC 9562) | Standard 128-bit ids: v4 is 122 random bits, v7 is a 48-bit ms timestamp plus random bits | No coordination at all; v7 also sorts by time, so inserts land near the end of the index | 16 bytes in every index that stores them; v4 scatters inserts; v7 depends on the machine's clock |
| Twitter Snowflake (and Discord / Instagram variants) | 64-bit ids: 41-bit ms timestamp, 10-bit machine id, 12-bit sequence; Instagram's variant runs inside PostgreSQL with shard-id bits | 8-byte, time-sortable ids, about 4 million per second per machine | Machine ids must be assigned, never picked at random; a clock that steps back must make the generator wait or refuse |
| ULID (oss spec) | 128-bit id: 48-bit ms timestamp + 80 random bits, written as 26 characters that sort as text | Time-sortable ids that also sort correctly as strings (logs, file names) | Same size as a UUID; ids made in the same ms are in random order unless a "monotonic" mode is used |
| Google Spanner TrueTime (contrast) | A clock API that returns an interval "now is between earliest and latest", backed by GPS and atomic clocks | Lets a global database wait out the uncertainty (a few ms, indicative) so commits are ordered by real time | Needs special hardware and Google's infrastructure; it is M07's topic, not a library you install |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-07-clocks-and-ids`

| Plain-English intuition | Mastery term |
|---|---|
| "Marshals' wristwatches disagree by a few seconds" | Clock drift (ppm) and skew; NTP slew vs step; bounded clock uncertainty (ε) |
| "Time a request with a stopwatch, not the wall clock" | Monotonic clock vs time-of-day clock (`CLOCK_MONOTONIC` vs `CLOCK_REALTIME`); negative durations |
| "Each message carries a number; take max + 1" | Lamport timestamps and hybrid logical clocks (HLC); causal order vs total order |
| "Booth prefix + counter" | Snowflake layout: worker-id assignment and leases, sequence bits, per-node ceiling |
| "Random tickets scatter across the catalogue" | UUIDv4 B-tree locality (random leaf inserts) vs append-only UUIDv7 / identity keys |
| "A runner seems to arrive before she left" | Causal inversion window = clock skew; clock rollback policy (wait, refuse, trust) |

What changes at massive scale (`changes`, exactly 3):

1. Machine ids are handed out by a lease from a coordination service, because autoscaled servers come and go and 30 servers picking 10-bit ids at random collide about a third of the time.
2. Systems that need "committed before" across the whole world use clocks with a known error bound (TrueTime-style) and wait out the uncertainty, or hybrid logical clocks with a maximum-offset guard.
3. Clock faults get explicit rules with limits: wait out small backward steps, refuse and fail over on large ones, and smear leap seconds so no clock ever repeats a second.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f16-time-and-ids-101-`)

**`f16-time-and-ids-101-q1` (scenario).** QuadMarket stamps each chat message with `created_at` from the app server that handled it and sorts by it. Three servers are kept within about 40 ms of each other. When a buyer taps "Buy now", a worker on another server posts "Order placed" about 10 ms later, and users sometimes see "Order placed" *above* "Buy now". What is the best fix?
- A. Tune NTP until the servers agree within 1 ms.
- B. Switch message ids to random UUID v4 and sort by id.
- C. Give every message a per-conversation number: each new message takes max(numbers it has seen) + 1, and sort by that. **(correct)**
- D. Store `created_at` in microseconds instead of milliseconds.
- *Hint:* The two messages are 10 ms apart on different servers that can disagree by 40 ms. Which option stops depending on clocks at all?
- *Explanation:* 10 ms is less than the 40 ms skew, so the later message can get the smaller stamp. A counter carried with the conversation, Lamport-style, gives "Order placed" a bigger number than the "Buy now" it reacts to, whatever the clocks say (C). Tighter NTP (A) shrinks the window but never to zero, and a 1 ms gap could still swap; a backward step could swap more. Random UUIDs (B) have no order at all: about half of all pairs would swap. Microseconds (D) add precision, not accuracy: the clocks are still 40 ms apart.

**`f16-time-and-ids-101-q2` (scenario).** A service times out requests with `elapsed = wallNow() − start`. The logs show one request with `elapsed = −180 ms`, and NTP stepped that server's clock back 200 ms at the same moment. What should change?
- A. Measure `elapsed` with the monotonic clock. **(correct)**
- B. Sync NTP every second instead of every few minutes.
- C. Store `start` in UTC instead of local time.
- D. Ask the database for the current time at the start and at the end.
- *Hint:* The request really took 20 ms. Which clock can never jump backwards?
- *Explanation:* The request took 20 ms, but the wall clock lost 200 ms in the middle: 20 − 200 = −180 ms. The monotonic clock is never adjusted, so it reads 20 ms (A). Syncing more often (B) gives NTP more chances to adjust, not fewer. UTC vs local time (C) changes the time zone, not the step. The database's clock (D) is another wall clock that can be stepped too, and it adds two round trips.

**`f16-time-and-ids-101-q3` (scenario).** A Snowflake-style generator (12-bit sequence) runs on 6 machines. A flash sale needs **30,000,000** ids per second, spread evenly. What happens?
- A. Fine: 1,024 machine ids give room for 4 billion ids per second.
- B. Short: each machine needs 5,000 ids per ms but gets 4,096, so generators wait for the next ms; 8 machines (32,768,000/s) would cover it. **(correct)**
- C. Duplicate ids appear once the 4,096 sequence values in a ms are used up.
- D. Snowflake can't go past one machine's limit, so switch to auto-increment.
- *Hint:* Work out ids per ms per machine, and compare with 2¹².
- *Explanation:* 30,000,000 ÷ 6 ÷ 1,000 = 5,000 per ms per machine, above 4,096; 6 × 4,096,000 = 24,576,000/s < 30,000,000. Running out makes the generator wait for the next ms, and ceil(30,000,000 ÷ 4,096,000) = ceil(7.32) = 8 machines fixes it (B). A counts machine ids that *could* exist, not the 6 that run. C: a correct generator never reuses a sequence value; it waits instead. D is backwards: one database counter (5,000/s in our toy) is far slower, and Snowflake capacity grows with every machine.

**`f16-time-and-ids-101-q4` (scenario).** QuadMarket's `orders` table is split across 4 shards (F10), and each shard's `AUTO_INCREMENT` started at 1, so four different orders now have id 1. The team wants ids that are unique across shards, 8 bytes wide, land at the end of each index, and need no central service. Which choice fits?
- A. Keep `AUTO_INCREMENT` per shard; the shard number makes rows distinct.
- B. Random UUID v4 ids.
- C. One extra database whose only job is handing out the next id.
- D. Snowflake-style ids: timestamp, a unique machine id per app server, and a per-ms sequence. **(correct)**
- *Hint:* Check each option against all four wishes: unique, 8 bytes, end of the index, no central service.
- *Explanation:* Snowflake ids are unique because each server's machine id differs, they are 64 bits, and the timestamp in the top bits makes new ids land near the end of the index, with no service to call (D). A is today's bug: anything that receives an id without its shard (a URL, a payment record) can't tell the four orders apart. B is unique without coordination, but 16 bytes and scattered across the index. C is unique, 8 bytes and ordered, but it is exactly the central service they wanted to avoid: one bottleneck and one point of failure on every create.

### Mini-design prompt (`defend`-style, id `f16-time-and-ids-101-design`)

**Prompt.** "QuadMarket" is a campus marketplace with **10,000** users today and a plan for **1,000,000**. It needs ids for **listings, messages and orders**, created on **8** app servers and stored on **4** database shards (F10). Choose the id scheme, say how each server gets its machine id, compute the headroom at peak, say what happens when NTP steps a server's clock back, and explain how sorting a conversation's messages by id behaves when servers are up to **20 ms** apart. Show the arithmetic.

**Numbers (indicative).** Per user per day: 0.5 listings, 20 messages, 0.2 orders. Peak = 10× the daily average (F08). One database applies 5,000 inserts/s. NTP keeps the 8 servers within 20 ms of each other. Snowflake layout: 41-bit ms, 10-bit machine id, 12-bit sequence, epoch 2026-01-01.

**Walkthrough answer.**
1. **Creates.** 0.5 + 20 + 0.2 = **20.7** ids per user per day. At 10,000 users: 207,000/day ÷ 86,400 ≈ 2.4/s, peak ≈ **24/s**. At 1,000,000: 20,700,000/day ÷ 86,400 ≈ 239.6/s, peak ≈ **2,396/s**.
2. **Scheme.** Today, one database's auto-increment is fine. At 1,000,000 with 4 shards, per-shard counters duplicate ids; one central counter would fit (2,396 < 5,000/s) but puts one machine on every create. UUID v4 works but doubles key size and scatters inserts in every index on every shard. **Choose Snowflake-style 64-bit ids** for all three tables.
3. **Machine ids.** Assign them in config, never at random: app servers get **0–7**, ids 8–63 are reserved for new servers, 64–127 for background workers; 1,024 exist. If 8 servers each picked a random 10-bit id, two would share one with chance 1 − (1023/1024 × 1022/1024 × … × 1017/1024) ≈ **2.7%**, and every id they make could collide.
4. **Headroom.** 8 × 4,096 × 1,000 = **32,768,000** ids/s vs 2,396/s peak: about **13,700×**. Per server per ms: 2,396 ÷ 8 ÷ 1,000 ≈ **0.3** vs 4,096. Capacity is not the risk; clocks and machine ids are. The 41-bit timestamp lasts until **September 2095**.
5. **Backward step.** chrony slews small errors, but a step can still move a clock back. The generator remembers its last ms: if the clock is behind by up to 1,000 ms (indicative cap) it waits; at 0.3 ids per ms a 20 ms step delays about **6** ids by at most 20 ms. If it is further behind, it refuses ids, the server is taken out of the load balancer (F03) and someone is alerted. It never reuses a ms: that would reissue ids that already exist.
6. **Sorting messages by id with 20 ms skew.** A person replies seconds later, far more than 20 ms, so human replies always sort after what they answer. Messages less than 20 ms apart on different servers can swap: "Buy now" stamped by a server 20 ms fast at true 0 ms gets 20; an automatic "Order placed" 8 ms later on a correct server gets 8 and sorts first. Fix: each conversation's shard gives every message a sequence number, max + 1 (one counter per conversation), and the chat sorts by it; the Snowflake id stays the unique key.
7. **Cursors and timeouts.** F13's "older than id X" cursor works because ids roughly grow with time and every id is unique, so a page never repeats a message even if two neighbours swapped. All durations and timeouts in the servers use the monotonic clock.

**Self-check rubric.**
- You computed peak creates at 10,000 and 1,000,000 users and said why auto-increment stops fitting (shards and one machine on every create), not "because it is slow".
- You assigned machine ids deliberately, with room to grow, and gave the collision risk of picking them at random.
- You computed headroom per server per ms against 4,096 and said capacity is not the risk.
- You gave a backward-step rule with a wait limit and a refuse path, and said why reusing a ms is never allowed.
- You showed with numbers which messages can swap under 20 ms skew and used a per-conversation counter, not tighter NTP, as the fix.

### Glossary (10 terms; every `<Term>` used in the chapter appears here)

| Term | Plain-English definition |
|---|---|
| Clock drift | How fast a machine's clock gains or loses time against true time, measured in ppm (parts per million); 50 ppm is about 4.3 s a day (indicative). |
| NTP | Network Time Protocol: a machine asks time servers for the time, corrects for the network round trip, and adjusts its own clock; it keeps clocks within milliseconds, not exactly equal. |
| Clock skew | The difference between two machines' clocks at the same moment, e.g. server S2 reads 50 ms behind server S1. |
| Wall clock | The time-of-day clock (10:00:00.100) that NTP keeps adjusting, even backwards; right for stamping when something happened, wrong for measuring how long it took. |
| Monotonic clock | A counter that only moves forward, such as milliseconds since the machine booted; right for durations and timeouts, meaningless to compare between machines. |
| Lamport clock | A counter on each machine that is carried in every message; the receiver sets its counter to max(own, received) + 1, so an effect always gets a bigger number than its cause. |
| Auto-increment ID | An id handed out by one database counter: 1, 2, 3, … Simple, ordered and 8 bytes, but one place makes every id. |
| UUID | A 128-bit id. Version 4 fills 122 bits at random, so any machine can make one without asking anyone, but the ids have no order; version 7 starts with a timestamp instead. |
| Snowflake ID | A 64-bit id built from a 41-bit millisecond timestamp, a 10-bit machine id and a 12-bit sequence number; unique without coordination as long as machine ids differ, and roughly sorted by time. |
| Epoch | The starting moment a timestamp counts from: Unix uses 1970-01-01; a Snowflake scheme picks its own, such as 2026-01-01, which sets when its 41 bits run out. |

---

## Open questions

1. **One fast clock, one direction.** Only M1 is skewed (ahead by s), and every order-test question is on M1 with its reply on M0, so `mis` is a simple count of Δ < s. Pairs in the other direction (question on the slow-relative machine) never swap; the Learn toy (S2 50 ms slow, F11's framing) is the same rule seen from the other side. Card 4 states the general rule.
2. **UUID order is an expected value.** `mis = 4` for UUID v4 is the expected half of 8, labelled "≈ … (random order)", not a seeded draw. The index-strip dots for UUID use `(i × 6,151) mod 10,000` purely to look scattered (100 distinct pages); the metric shows the expected 99.5 from the formula. Both are stated in the sandbox description.
3. **Fixed rollback policy.** The Snowflake generator always waits; trusting the clock is shown only as the `dupIfTrusted` count in an event, and refusing on large steps appears in card 8 and the mini-design. A policy control would be a 5th control (M07 has one).
4. **Simplified counts.** `held` and `dupIfTrusted` assume load spread evenly at k ids per ms (fractional k rounded at the end); when saturated, `held` uses the demanded rate. Auto-increment is modelled as one database at 5,000 inserts/s, the insert itself being the limit, not the counter.
5. **Index locality is intuition-level.** "Pages touched" counts distinct pages for 100 inserts; caching, page splits and fill factor are F22 / M07. Snowflake ids from several machines are counted as 1 page because they all fall in the newest few ms.
6. **Tool and real-system facts are from memory.** NTP accuracy (a few ms in a data center, tens of ms over the internet), chrony's slew/step behaviour, RFC 9562's UUIDv7 layout (48-bit ms), ULID's 48 + 80 bits, Instagram's in-PostgreSQL variant, and TrueTime's few-ms uncertainty are indicative and were not checked against current sources. The "30 servers picking random 10-bit ids collide about a third of the time" line in the bridge comes from M07's spec (≈ 35%).
7. **Cross-references.** F03 (load balancer), F04 (primary key, sorted index), F08 (peak factor), F09 ("monotonic" word clash, explained in card 3), F10 (shards duplicate auto-increment ids), F11 (the 50 ms slow clock and the lost `mug`: same numbers, explained in card 4), F13 (cursor relies on growing ids: mini-design step 7), F14 (per-partition order: rule of thumb 2), F22 (page splits: open question 5) and F24 (consensus: card 5) are referenced, not re-taught. The analogy (city marathon) does not repeat F01–F15's.
