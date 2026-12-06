---
slug: f22-storage-engines-101
id: F22
title: "Storage Engines 101"
phase: 2
bridges_to: mastery-13-storage-engines
---

# F22: Storage Engines 101

Summary line for the chapter header: *Look under the database: why changing 40 bytes can write 4 KB, how a B-tree updates pages in place and splits them when full, and how an LSM tree turns every write into a cheap append and pays later with merges, extra reads and bloom filters.*

All disk timings, page and entry sizes, level counts and false-positive rates are **indicative** toy constants (stated in Tab 2), chosen so the arithmetic is easy to check by hand. They reuse F08's latency ladder (RAM ~100 ns, SSD random read ~100 µs). Real engines cache, batch and compress in ways this model leaves out.

**Batch scope.** F22 owns what sits under a database on one machine: the simplest store (append every write to a file + an in-memory hash map of key → file offset, Bitcask-style) and why that file must be compacted; sequential vs random disk writes with F08's constants; the **B-tree** (fixed 4 KB pages, about 100 entries per page, 3 levels for 1M keys, update in place, page splits when a page fills, paying off F16's "time-ordered ids land at the end"); the **LSM tree** (memtable in RAM + a write-ahead log for crash safety, flushed as immutable sorted files, reads check memtable then newest → oldest files, compaction merges files and drops overwritten values and tombstones, bloom filters at "definitely not here / maybe here" level); write amplification and read amplification with toy numbers; space amplification named with one toy; the rule of thumb (write-heavy → LSM, read-heavy / range-scan OLTP → B-tree). It does **not** re-teach how indexes speed up SQL, selectivity or query plans (F04: referenced; this chapter shows how F04's "sorted tree" sits on disk), transactions, isolation or MVCC (F18: the WAL's durability role is one line, "see F18"), columnar storage or OLAP (F30: named only), time-series compression (F23), replication or sharding (F09/F10), object storage (F20), or Mastery depth (M13): leveled vs tiered compaction maths, the RUM conjecture, fsync policy, checkpoints and write stalls are named at most.

### Terms used (wrap the first use in `<Term>`; all 10 are in the glossary)

Storage engine · Page · Write amplification · B-tree · Page split · LSM tree · Memtable · SSTable · Bloom filter · Compaction

"Append-only file", "offset", "hash index", "sequential write", "random write", "branching factor", "leaf page", "branch page", "level", "read amplification", "space amplification", "false positive", "flush" and "write-ahead log (WAL)" are explained inline in plain words, not wrapped in `<Term>`, to keep distinct Terms at 10. "Index" and "primary key" (F04), "latency ladder" (F08), "tombstone" (F11), "Snowflake ID" / "UUID" (F16), "cache" (F12) and "shard" (F10) are earlier chapters' terms and are used unwrapped with a pointer. Two word clashes are called out in the text: (a) F14's Term **Log** is a broker's numbered message list; here "append-only file" is the same idea on one machine's disk, and card 1 says so. (b) F13 used "write amplification" inline for one post becoming many feed writes; here **Write amplification** is wrapped with the storage meaning (bytes written to disk ÷ bytes the app wrote), and card 3 says the two share the idea "one write becomes many". The word "fan-out" (F08's Term) is **not** used for B-tree pages; say "branching factor" instead.

### Toy setup (used across Learn)

**StepCount**, a campus fitness app, stores each student's latest step count. Every entry (key + value + bookkeeping) is **40 B**; a disk page is **4 KB = 4,000 B** (decimal, as in F08) and holds **100** entries.

LSM toy state (memtable holds **4** entries before it is flushed; files listed newest first):

| Where | Entries (sorted by key) |
|---|---|
| Memtable (RAM) | ben 6,000 · dev 9,500 · fay 4,100 (3 of 4 slots) |
| SST-2 (disk, newer) | ana 7,000 · chen 6,100 · eli ✝ (tombstone: account deleted) · fay 3,300 |
| SST-1 (disk, oldest) | ana 5,200 · ben 4,000 · dev 8,800 · eli 1,900 |

---

## Tab 1: Learn

### Before You Start

1. From F04: an index is a sorted tree of keys, searched like binary search; every `INSERT` also files an entry into every index.
2. From F08: the latency ladder. RAM ~100 ns, a random SSD read ~100 µs, a spinning-disk seek ~10 ms (all indicative).
3. CS basics: a hash map finds a key in one step but keeps no order; two sorted lists merge into one sorted list in a single pass.

### Everyday Analogy

You keep your friends' phone numbers. Option 1 is an alphabetised address book: when a number changes you rub it out and rewrite it in place, and when the "S" page is full you split it onto a new page. Option 2 is a pocket diary: you jot every new or changed number on the next free line (fast!), every few weeks you copy just the latest number per friend into a fresh alphabetised booklet and bin the old pages, and finding a number means flipping backwards from today. The analogy breaks down on scale: a database does this for millions of keys a second, and a "page" is a 4 KB block on disk.

### Why This Exists

**Problem.** A disk reads and writes in fixed blocks, and jumping to a random spot costs far more than writing at the end. Keeping data sorted for fast lookups means writing all over the disk; writing only at the end means lookups must search many places.

**Fix.** A storage engine picks a side. A B-tree keeps one sorted tree of 4 KB pages and updates them in place: one place to look, but each small change rewrites a page. An LSM tree buffers writes in RAM, writes them out as sorted files in one go, and merges files later: cheap writes, more places to look.

**When not to use it.** You rarely choose an engine directly. At 10,000 users, PostgreSQL's B-tree (or whatever your database ships with) is fine; change engines only when measured write volume or disk wear says so.

*(≈ 140 words.)*

### Follow One Request (StepTrace)

Toy setup: the LSM toy state above. Ana's phone sends `put(ana, 9,000)`, then someone reads `chen`.

| # | label | detail |
|---|---|---|
| 1 | Append to log | The engine appends `ana = 9,000` (**40 B**) to the end of the write-ahead log file: one sequential write, about **0.1 µs** at 400 MB/s. If the machine crashes, this log rebuilds the memtable (durability is F18's topic). |
| 2 | Insert in memtable | The entry goes into the sorted memtable in RAM: ana 9,000 · ben 6,000 · dev 9,500 · fay 4,100. That is **4 of 4** slots: full. No disk page was touched. |
| 3 | Flush to a file | The full memtable is written as a new sorted file **SST-3**: 4 × 40 = **160 B** in one sequential write. The memtable empties; the log entries it covered can be deleted. |
| 4 | Read `chen` | Memtable: no. SST-3's bloom filter: "definitely not here", skip. SST-2's filter: "maybe" → read 1 page → **chen = 6,100**. **1** disk read; without filters it would be **2** (SST-3, then SST-2). |
| 5 | Compact | SST-1 + SST-2 + SST-3 = **12** entries merge into one file of **5**: newest value per key wins (ana 9,000, ben 6,000, chen 6,100, dev 9,500, fay 4,100); eli's old value and its tombstone are both dropped. Disk use: 480 B → **200 B**. |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **The simplest storage engine: append + hash map**
   - *definition:* A <Term def="The part of a database that decides how data is laid out on disk and in RAM, and how a write and a read actually touch the disk; e.g. a B-tree or an LSM tree.">storage engine</Term> is the layer under the database that decides how bytes sit on disk. The simplest one appends every write to the end of one file (an append-only file, the same idea as F14's log, on one disk) and keeps a hash map in RAM of key → offset (byte position in the file). This is how Bitcask works.
   - *example:* Writes: ana (40 B) at offset 0, ben at 40, ana again at 80. Hash map: {ana → 80, ben → 40}. `get(ana)`: one hash lookup in RAM, then **1** disk read at offset 80. The 40 B at offset 0 is now garbage: 120 B on disk for 80 B of live data.
   - *gotcha:* The file only grows, so a background job must copy the live entries into a fresh file and delete the old one (the first taste of compaction). Every key must fit in RAM, and a hash map has no order, so "all keys from ana to chen" means reading everything.

2. **Sequential vs random writes**
   - *definition:* A sequential write adds bytes right after the last ones; a random write jumps to some other spot first. Disks are much faster at the first. Toy constants (indicative, from F08's ladder): one 4 KB page at a random spot costs **100 µs**; sequential writing runs at **400 MB/s**, so 4 KB in order costs **10 µs**.
   - *example:* 1,000 updates of 40 B. Appended: 1,000 × 40 B = 40,000 B in order = **100 µs**. In place in 1,000 different pages: 1,000 × 100 µs = **100 ms**, 1,000× longer. On a spinning disk (10 ms seek) the in-place version takes **10 s**.
   - *gotcha:* SSDs shrank the gap; they didn't close it. And an SSD wears out by bytes written, so a design that writes 4 KB to change 40 B also wears the drive 100× faster.

3. **Pages and write amplification**
   - *definition:* Disks and databases read and write whole <Term def="A fixed-size block (4 KB in this chapter) that a disk and a database read and write as one unit; changing 40 B inside it means writing all 4 KB back.">pages</Term> (4 KB here), never single bytes. <Term def="Bytes the storage engine writes to disk divided by the bytes the app asked to write; 101× means a 40 B update cost 4,040 B of disk writes.">Write amplification</Term> = bytes written to disk ÷ bytes the app wrote. Same idea as F13's "one post becomes many writes", measured in bytes on one disk.
   - *example:* Change ben's 40 B in place: 40 B to the log + the whole 4,000 B page = **4,040 B** for 40 B → (4,000 + 40) ÷ 40 = **101×**. At 1,000 updates/s that is 4.04 MB/s of disk writes for 40 KB/s of real changes.
   - *gotcha:* Small entries make it worse: a 400 B entry in the same page is "only" 11×. Real B-trees soften this by keeping hot pages in RAM and writing them back once after several changes; the toy assumes every update hits a different page.

4. **B-tree: a sorted tree of pages**
   - *definition:* A <Term def="A sorted tree of fixed-size pages, each holding many keys (about 100 here) and pointers to the pages below; a lookup walks from the root to one leaf, and updates rewrite pages in place.">B-tree</Term> is F04's index laid out on disk: each page holds up to **100** entries (the branching factor), branch pages point to pages below, and leaf pages hold the data. Depth = ceil(log₁₀₀ keys). Databases keep the root and branch pages in RAM, so a lookup costs **1** disk read: the leaf.
   - *example:* 1,000,000 keys: 10,000 leaves (100 each), 100 branch pages above them, 1 root → **3** levels. RAM for root + branches: 101 pages × 4 KB = **404 KB**. 100,000,000 keys: 4 levels, 10,101 cached pages = **40.4 MB**. Updating ben = read his leaf (100 µs) + write it back (100 µs) = **200 µs**, plus 40 B to the log.
   - *gotcha:* Rewriting a page in place is dangerous: a crash halfway leaves a torn page. So B-trees also write a write-ahead log first (F18) and replay it after a crash; every change is written twice.

5. **Page splits**
   - *definition:* When an insert lands on a full leaf, the B-tree does a <Term def="What a B-tree does when an insert lands on a full page: it moves about half the entries to a new page and adds a pointer to the parent, writing 3 pages instead of 1.">page split</Term>: about half the entries move to a new page and the parent gets one more pointer. Three page writes instead of one, and the parent can fill and split too.
   - *example:* A leaf holds 100; the 101st entry splits it into 50 + 51 and updates the parent: **3** page writes. Time-ordered keys (F16's Snowflake ids) always land on the rightmost leaf, so it fills to 100 and the next key starts a fresh page: 10,000 inserts → **100** full pages. Random UUIDs land anywhere, leaving pages between half and completely full, about **70%** on average (indicative) → 10,000 ÷ 70 ≈ **143** pages.
   - *gotcha:* Half-empty pages cost twice: more disk and more pages to cache. This is why F16 said time-ordered ids are index-friendly: they also split only at the end.

6. **LSM tree: memtable, then sorted files**
   - *definition:* An <Term def="Log-structured merge tree: writes go to a sorted table in RAM (plus a log for crash safety), which is written out as immutable sorted files; background merges keep the number of files small.">LSM tree</Term> writes in two stages. Each write goes to the log (for crashes) and into a <Term def="The sorted in-memory table where an LSM tree collects new writes before writing them to disk as one sorted file.">memtable</Term>, a sorted table in RAM. When the memtable is full it is flushed as an <Term def="Sorted String Table: an immutable file of entries sorted by key, written in one go when a memtable is flushed or files are merged; never edited in place.">SSTable</Term>, a sorted file that is never edited again.
   - *example:* Memtable of 4 entries × 40 B: every 4th write flushes a **160 B** file in one sequential write (StepTrace step 3). Per write: 40 B log + 40 B in the flushed file, all sequential: no random page write at all.
   - *gotcha:* An overwrite or a delete doesn't touch the old file; it just adds a newer entry (a delete adds a tombstone, as in F11). Old versions pile up on disk until compaction (card 8).

7. **Reading an LSM tree and bloom filters**
   - *definition:* A read checks the memtable, then each file from newest to oldest, and stops at the first match: the newest value wins. To skip files, each file keeps a <Term def="A small bit array per file that answers 'definitely not here' or 'maybe here' for a key; no false 'not here', and a small share of false 'maybe' (about 1% with 10 bits per key).">bloom filter</Term> in RAM that answers "definitely not here" or "maybe here". Pages read per lookup is the read amplification.
   - *example:* 1M keys sit in 4 files and most keys live in the oldest, biggest one. Without filters: up to **4** page reads. With filters at 10 bits per key: the 3 newer files say "maybe" only 1% of the time → 1 + 0.01 × 3 = **1.03** reads. RAM cost: 1,000,000 × 10 bits = **1.25 MB**.
   - *gotcha:* A bloom filter answers "is *this exact key* here?", so it can't help a range read ("ben's last 7 days"): any file might hold part of the range, so all 4 must be read. A B-tree reads that range from 1 leaf.

8. **Compaction and the three amplifications**
   - *definition:* <Term def="The background job that merges several sorted files into one, keeping only the newest value per key and dropping overwritten values and expired tombstones; it costs disk bandwidth but keeps reads and space in check.">Compaction</Term> merges sorted files (like merging sorted lists) into one, keeping only the newest value per key and dropping overwritten values and tombstones. With several levels, each entry is rewritten once per level it passes through.
   - *example:* StepTrace step 5: 12 entries → 5. Before compaction, disk held 480 B for 200 B of live data: space amplification (disk used ÷ live data) **2.4×**. Ana's 40 B was written to the log, to SST-3, then into the merged file: 120 B → write amplification **3×** = 2 + 1 level. With 3 levels it is 2 + 3 = **5×**, still far below the B-tree's **101×**.
   - *gotcha:* Compaction is deferred work, not free work: it reads and rewrites files in the background using the same disk. If writes arrive faster than compaction can merge, files pile up and every read checks more of them (M13 covers the stalls).

### Common Beginner Myths

- **Myth: "Updating a 40-byte value writes 40 bytes to disk."** A B-tree rewrites the whole 4 KB page plus a log entry: 4,040 B, 101×. An LSM tree writes it 2 + (levels) times over its life: 5× with 3 levels.
- **Myth: "A delete makes the data file smaller."** In an LSM tree a delete *adds* a 40 B tombstone; the space comes back only when compaction merges the files. Right after deleting a million rows, disk use goes up.
- **Myth: "LSM trees are simply faster than B-trees."** Their writes are cheaper (0.8 µs vs 200 µs in the sandbox), but a range read checks every file (4 pages vs 1), and compaction keeps using the disk in the background. Read-heavy apps with range reads do better on a B-tree.
- **Myth: "On an SSD, random writes cost the same as sequential ones."** In the toy a random 4 KB page costs 100 µs and 4 KB in order 10 µs, and SSDs wear out by bytes written, so 101× write amplification also means about 101× the wear.

---

## Tab 2: Play

### Concept: "One disk, two engines"

You pick the engine, how much of the workload is writes, how many keys are stored, and (for the LSM tree) whether bloom filters are on. The sandbox shows how a lookup travels, how many pages each read touches, how many bytes each write really costs, and how busy one disk is at a fixed 6,000 operations per second.

The sandbox (plain divs + SVG) shows:
- **Engine diagram.** B-tree: a 3-row tree (root, branch row, leaf row; `depth` rows labelled, the rows above the leaves tinted `sky` and tagged `in RAM`, the leaf row tagged `1 disk read`). LSM tree: a `Memtable (RAM)` box, then `F` file boxes in a column labelled newest → oldest, each with a small filter badge (`skip` / `maybe`) when bloom filters are on; the file holding the key is outlined `emerald`.
- **Write path strip.** B-tree: `log append 40 B → read leaf (100 µs) → write 4 KB page (100 µs)`, the two page steps `amber` as random I/O. LSM: `log 40 B → memtable → flush → {L} merges`, all `sky` as sequential.
- **Disk bar:** one horizontal bar for disk busy time per second at 6,000 ops/s, split into a write part and a read part; past 100% the overflow is `rose` and labelled saturated.
- **Metrics row** (6, below) and **Events** (one line per notable thing, saying what happened and why).

One idea: **a B-tree pays on every write (a random 4 KB page for 40 B) to keep reads at one page; an LSM tree writes cheaply in order and pays on reads (more files to check) and in the background (compaction).**

### Fixed workload (stated in the sandbox description; all indicative)

- **Load:** **6,000** operations/s against **one** disk (SSD). Writes are updates to keys spread evenly over all keys, so no two updates share a page before it is written back.
- **Reads:** half are **point lookups** (one key), half are **short range reads** (10 neighbouring keys, which sit in one B-tree leaf). The key looked up lives in the oldest, biggest LSM file (where most data is).
- **Entries and pages:** each entry 40 B; a page is 4,000 B and holds 100 entries; B-tree branching factor 100.
- **Disk:** a random 4 KB page read or write costs **100 µs** (F08); sequential reading or writing runs at **400 MB/s** (0.0025 µs per byte).
- **B-tree:** root and branch pages stay in RAM; every leaf access is a disk read. An update = read the leaf + write the leaf + 40 B to the log.
- **LSM tree:** each level is 10× the one above and level 1 holds 10,000 keys, so levels L = 1 + log₁₀(keys ÷ 10,000). Files to check F = L + 1 (one recent, not-yet-merged file plus one per level). Each write is written to the log, flushed once and rewritten once per level (written L + 2 times); each merge also reads what it rewrites. Bloom filters use 10 bits per key: a 1% false "maybe".

### Controls (4)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Engine | Segmented | `B-tree` / `LSM tree` | `B-tree` | Update pages in place, or collect writes in RAM and merge sorted files later. |
| Writes (% of operations) | Slider | 0 to 100, step 10 | 50 | Share of the 6,000 ops/s that are updates; the rest are reads. |
| Keys stored | Segmented | `10k` / `1M` / `100M` | `1M` | How many keys the engine holds; sets B-tree depth and the number of LSM levels. |
| Bloom filters | Toggle | on / off | on | LSM only: let each file say "definitely not here" so a point lookup can skip it. |

Under `B-tree` the Bloom filters `ControlField` `value` reads `not used: a B-tree has one place to look`; the stored value is kept.

### Model (pure `simulate()`, no randomness)

Constants (all **indicative**):

```
ENTRY_B     = 40          // bytes per entry
PAGE_B      = 4000        // bytes per page
BRANCH      = 100         // entries per page
RANDOM_US   = 100         // one random 4 KB page read or write (F08: SSD ~100 µs)
SEQ_US_PER_B= 0.0025      // 400 MB/s sequential → 4 KB in 10 µs
LOAD        = 6000        // ops/s offered to the disk
RANGE_SHARE = 0.5         // share of reads that are 10-key range reads
FP          = 0.01        // bloom filter false "maybe" (10 bits per key)
KEYS        = [10000, 1000000, 100000000]
LEVELS      = { 10000: 1, 1000000: 3, 100000000: 5 }   // = 1 + log10(N / 10,000)
```

Derived inputs:

```
engine = 'btree' | 'lsm'                     // anything else → 'btree'
N      = KEYS includes n ? n : 1000000
w      = clamp(round(writesPct / 10) × 10, 0, 100) / 100
bloom  = boolean (ignored for btree)
```

**1. Lookup path**

```
depth      = smallest d ≥ 1 with 100^d ≥ N        // integer loop, no log(): 10k → 2, 1M → 3, 100M → 4
branchPgs  = 1 + 100 + … + 100^(depth − 2)       // pages above the leaves: 1, 101, 10,101
branchRAM  = branchPgs × PAGE_B                  // 4 KB, 404 KB, 40.4 MB
L          = LEVELS[N];  F = L + 1               // 1/2, 3/4, 5/6
bloomRAM   = N × 10 bits / 8                     // 12.5 KB, 1.25 MB, 125 MB
```

**2. Read cost (pages from disk per read)**

```
btree:  ptPages = 1;  rgPages = 1
lsm:    ptPages = bloom ? 1 + FP × (F − 1) : F
        rgPages = F                              // bloom filters can't skip a range
rdPages = (1 − RANGE_SHARE) × ptPages + RANGE_SHARE × rgPages
readUs  = rdPages × RANDOM_US
```

**3. Write cost**

```
btree:  randomIO = 2;  seqB = ENTRY_B                       // read leaf, write leaf; 40 B log
        writeUs  = 2 × RANDOM_US + seqB × SEQ_US_PER_B      // 200.1 µs
        WA       = (PAGE_B + ENTRY_B) / ENTRY_B             // 101
lsm:    randomIO = 0;  seqB = (2 + 2L) × ENTRY_B            // log + flush + L merges (read + write)
        writeUs  = seqB × SEQ_US_PER_B                      // 0.4, 0.8, 1.2 µs
        WA       = 2 + L                                    // 3, 5, 7 (bytes written only)
```

**4. One disk at 6,000 ops/s**

```
t        = w × writeUs + (1 − w) × readUs     // average disk µs per operation
busy     = LOAD × t / 1,000,000               // share of each second the disk is working
maxOps   = floor(1,000,000 / t)              // ops/s that would fill the disk
diskBps  = LOAD × w × WA × ENTRY_B           // bytes written to disk per second
saturated= busy > 1
```

**Clamps and guards:**
- `N` from a fixed list; `w` rounded to tenths and clamped 0 … 1; `engine` from a fixed pair. `depth` uses an integer loop, never `log(0)`.
- `t > 0` always: when `w = 1`, `t = writeUs ≥ 0.4`; when `w < 1`, `readUs ≥ 100`. So `maxOps` never divides by 0. Largest `maxOps` = floor(1,000,000 ÷ 0.4) = 2,500,000; largest `busy` = 6,000 × 600 ÷ 1,000,000 = 3.6 (LSM, bloom off, 100M, 0% writes) shown as `360.0%`.
- Every displayed number passes `finite()`. Formats: busy 1 decimal; µs 1 decimal for `t` and `readUs` (2 decimals under 10 µs: `0.80 µs`); pages per read 2 decimals; MB/s 2 decimals (1 decimal when ≥ 10); counts with commas.
- **Saturation label:** when `busy > 1`, the Disk busy metric reads `{busy}% needed · this disk maxes out at {maxOps} ops/s (saturated)`.
- `w = 0`: write metrics still show the per-write cost, with `0 MB/s` written; `w = 1`: read metrics still show the per-read cost, labelled `(no reads in this mix)`.

### Metrics row (6)

| Metric | Value | Tone |
|---|---|---|
| Lookup path | btree `{depth} levels · {branchPgs} pages ({branchRAM}) in RAM · 1 disk read`; lsm `memtable + {F} files · filters {bloomRAM} in RAM` or `· no filters` | neutral |
| Pages read per lookup | btree `point 1 · range 1`; lsm `point {ptPages} · range {F}`; hint "average {rdPages} pages = {readUs} µs" | ok ≤ 1.1 average, warn ≤ 3, bad above |
| Write path | btree `2 random page I/Os + 40 B log = 200.1 µs`; lsm `0 random · {seqB} B sequential = {writeUs} µs` | btree warn, lsm ok |
| Write amplification | `{WA}× · {diskBps} MB/s written to disk` | ok ≤ 10, warn ≤ 50, bad above |
| Disk time per operation | `{t} µs` (average over the mix) | neutral |
| Disk busy at 6,000 ops/s | `{busy}% · max {maxOps} ops/s` or the saturated label | ok ≤ 70%, warn ≤ 100%, bad saturated |

### Presets (3)

Each sets all four controls.

| Name | Engine | Writes | Keys | Bloom filters |
|---|---|---|---|---|
| Sensor firehose on a B-tree | B-tree | 90% | 1M | on (unused) |
| Same firehose on an LSM tree | LSM tree | 90% | 1M | on |
| Read-heavy, no bloom filters | LSM tree | 10% | 1M | off |

Shared at 1M keys: depth 3, branch pages 101 (404 KB); L = 3, F = 4; bloom RAM 1.25 MB.

**1. Sensor firehose on a B-tree**

| Quantity | Arithmetic | Value |
|---|---|---|
| Lookup path | ceil(log₁₀₀ 1,000,000) = 3 | **3 levels · 101 pages (404 KB) in RAM · 1 disk read** |
| Pages per lookup | leaf only | **point 1 · range 1** (100 µs) |
| Write path | 2 × 100 + 40 × 0.0025 | **2 random page I/Os + 40 B log = 200.1 µs** |
| Write amplification | 4,040 ÷ 40 = 101; 6,000 × 0.9 × 101 × 40 = 21,816,000 B/s | **101× · 21.8 MB/s** (bad) |
| Disk time per op | 0.9 × 200.1 + 0.1 × 100 = 180.09 + 10 | **190.1 µs** |
| Disk busy | 6,000 × 190.09 ÷ 10⁶ = 1.1405; 10⁶ ÷ 190.09 = 5,260.7 | **114.1% needed · this disk maxes out at 5,260 ops/s (saturated)** |

**2. Same firehose on an LSM tree**

| Quantity | Arithmetic | Value |
|---|---|---|
| Lookup path | L = 3, F = 4 | **memtable + 4 files · filters 1.25 MB in RAM** |
| Pages per lookup | point 1 + 0.01 × 3 = 1.03; range 4; average (1.03 + 4) ÷ 2 = 2.515 | **point 1.03 · range 4** (251.5 µs) (warn) |
| Write path | seqB = (2 + 6) × 40 = 320 B; 320 × 0.0025 | **0 random · 320 B sequential = 0.80 µs** |
| Write amplification | 2 + 3 = 5; 6,000 × 0.9 × 5 × 40 = 1,080,000 B/s | **5× · 1.08 MB/s** (ok) |
| Disk time per op | 0.9 × 0.8 + 0.1 × 251.5 = 0.72 + 25.15 | **25.9 µs** |
| Disk busy | 6,000 × 25.87 ÷ 10⁶ = 0.1552; 10⁶ ÷ 25.87 = 38,654.8 | **15.5% · max 38,654 ops/s** (ok) |

**3. Read-heavy, no bloom filters**

| Quantity | Arithmetic | Value |
|---|---|---|
| Lookup path | | **memtable + 4 files · no filters** |
| Pages per lookup | point 4, range 4, average 4 | **point 4 · range 4** (400 µs) (bad) |
| Write path | as preset 2 | **0 random · 320 B sequential = 0.80 µs** |
| Write amplification | 6,000 × 0.1 × 5 × 40 = 120,000 B/s | **5× · 0.12 MB/s** |
| Disk time per op | 0.1 × 0.8 + 0.9 × 400 = 0.08 + 360 | **360.1 µs** |
| Disk busy | 6,000 × 360.08 ÷ 10⁶ = 2.1605; 10⁶ ÷ 360.08 = 2,777.2 | **216.0% needed · this disk maxes out at 2,777 ops/s (saturated)** |

Default state (no preset): B-tree, 50%, 1M, bloom on → write amplification **101× · 12.12 MB/s** (6,000 × 0.5 × 4,040), disk time 0.5 × 200.1 + 0.5 × 100 = **150.1 µs** (150.05), busy 6,000 × 150.05 ÷ 10⁶ = **90.0% · max 6,664 ops/s** (warn).

### Try This in 60 Seconds (3 missions)

1. Load **Sensor firehose on a B-tree**: the disk needs **114.1%** and write amplification is **101×**. Switch Engine to `LSM tree`: **15.5%** and **5×**, from 21.8 MB/s down to 1.08 MB/s written. Now slide Writes down to 40%: the LSM tree needs **90.7%**; switch back to `B-tree`: **84.0%**. Below roughly 45% writes the B-tree wins.
2. Load **Read-heavy, no bloom filters**: **216.0%**, every lookup reads 4 pages. Turn Bloom filters on: point lookups drop to **1.03** pages, but range reads still read **4**, so the disk still needs **135.9%** (saturated). Switch to `B-tree`: **66.0%**, every read is 1 page.
3. Load **Same firehose on an LSM tree**, then set Keys to `100M`: files to check go from **4 to 6**, write amplification from **5× to 7×**, and busy from **15.5% to 21.8%**. Switch to `B-tree`: depth goes 3 → **4** but each lookup is still **1** disk read (RAM for branch pages grows from 404 KB to **40.4 MB**), and busy stays **114.1%**: the B-tree's problem is the write, not the size.

Arithmetic for the missions: (1) LSM 40%: t = 0.4 × 0.8 + 0.6 × 251.5 = 0.32 + 150.9 = 151.22 → 90.73%. B-tree 40%: 0.4 × 200.1 + 0.6 × 100 = 80.04 + 60 = 140.04 → 84.02% (max 7,140). At 50%: B-tree 150.05 vs LSM 0.4 + 125.75 = 126.15, so the crossover lies between 40% and 50% (exactly 151.5 ÷ 350.8 = 43.2%). (2) Bloom on: rdPages = (1.03 + 4) ÷ 2 = 2.515; t = 0.08 + 0.9 × 251.5 = 226.43 → 135.86% (max 4,416). B-tree 10%: 0.1 × 200.1 + 0.9 × 100 = 110.01 → 66.01% (max 9,090). (3) 100M: L = 5, F = 6, seqB = 12 × 40 = 480 B → 1.2 µs; point 1 + 0.01 × 5 = 1.05; rdPages (1.05 + 6) ÷ 2 = 3.525 → 352.5 µs; t = 1.08 + 35.25 = 36.33 → 21.80% (max 27,525); WA 7 → 1.51 MB/s. B-tree 100M: depth 4, branch pages 1 + 100 + 10,000 = 10,101 × 4 KB = 40.4 MB; t unchanged 190.09.

### Explain why (events, one line each)

- btree, `busy > 1`: "Each update reads a 4 KB leaf and writes it back: 2 random page I/Os, 200 µs. {w×6,000} updates/s need {busy}% of one disk, which can only do {maxOps} ops/s at this mix."
- btree, always when `w > 0`: "Changing 40 B rewrites a 4,000 B page plus 40 B of log: 101× write amplification, {diskBps} MB/s of disk writes for {6,000 × w × 40 ÷ 10⁶} MB/s of real changes."
- btree, reads: "Root and {branchPgs − 1} branch pages stay in RAM ({branchRAM}), so every lookup, point or range, is 1 disk read: the leaf."
- btree, `N = 100M`: "100M keys need 4 levels instead of 3, but the extra level sits in RAM: reads stay at 1 page; the RAM bill grows to 40.4 MB."
- lsm, writes: "Each write is appended to the log and the memtable, then flushed once and merged {L} times, all in order: {seqB} B of sequential I/O ({writeUs} µs), no random page writes."
- lsm, `bloom` off and `w < 1`: "Without bloom filters a point lookup checks the memtable and all {F} files, newest first, because the key lives in the oldest one: {F} page reads."
- lsm, `bloom` on: "Bloom filters say 'definitely not here' for the {F − 1} newer files 99% of the time: a point lookup reads 1 + 0.01 × {F − 1} = {ptPages} pages, using {bloomRAM} of RAM."
- lsm, `RANGE_SHARE > 0` and `w < 1`: "A range read can't use bloom filters (they answer one exact key), so it reads a page from all {F} files: {F} pages where a B-tree reads 1."
- lsm, `busy > 1`: "Writes are cheap, but reads check up to {F} files: {rdPages} pages per read on average. At {100 − w×100}% reads the disk needs {busy}%."
- either, `busy > 0.7` and not saturated: "The disk is {busy}% busy: a burst, or compaction catching up, would push it over."
- lsm, always: "Compaction rewrites every entry once per level ({L} levels) in the background; that disk work is counted in the {writeUs} µs per write."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. Write-heavy, append-mostly data (events, sensor readings, messages, logs) → LSM tree; read-heavy apps with range reads and in-place updates (orders, accounts, the usual SQL app) → B-tree.
2. Estimate disk writes as app bytes × write amplification (B-tree ≈ page ÷ entry; LSM ≈ 2 + levels) and reads as pages per lookup before you pick disks; neither engine is free on both.
3. Help each engine where it is weak: time-ordered keys so B-tree inserts land at the end, bloom filters and enough compaction bandwidth for an LSM tree.

### Mainstream tools (indicative; from memory, not verified against sources)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| PostgreSQL / MySQL InnoDB (oss) | Relational databases whose indexes (and InnoDB's tables) are B-trees of 8 KB / 16 KB pages, with a write-ahead log | Point and range reads in about one page each; mature transactions and SQL | Small updates rewrite whole pages; random-key inserts split pages all over (F16); heavy write loads need fast disks |
| SQLite (oss) | Embedded single-file database; tables and indexes are B-trees | Phones, desktop apps, small sites; reads are very fast | One writer at a time; write-heavy event streams outgrow it |
| RocksDB / LevelDB (oss) | Embedded LSM-tree key-value engines (RocksDB is a fork of LevelDB) used inside other databases | Very high write rates, good compression, bloom filters per file | Many tuning knobs; compaction competes with your traffic for disk; range reads touch many files |
| Apache Cassandra / ScyllaDB (oss) | Distributed wide-column stores (F05, F11) with an LSM tree on each node | Write-heavy time-ordered data such as events and messages | Deletes are tombstones that slow reads until compaction (F11, F13); reads of many versions cost more |
| MongoDB WiredTiger (oss) | MongoDB's default storage engine: B-tree pages with compression | General document workloads with mixed reads and writes | Its LSM mode is rarely used; write-heavy loads behave like other B-trees |
| Bitcask (Riak) (oss) | Append-only files plus an in-memory hash map of key → offset (card 1) | One disk read per lookup, very fast writes | Every key must fit in RAM; no range queries; needs periodic merging of old files |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-13-storage-engines`

| Plain-English intuition | Mastery term |
|---|---|
| "Rub out and rewrite the number on its page" | In-place B-tree update; dirty pages in the buffer pool, written back at checkpoints |
| "Jot it on the next line of the diary first" | Write-ahead log (WAL) append; fsync policy and group commit |
| "Copy the latest number per friend into a fresh booklet" | Compaction (leveled vs size-tiered); compaction debt |
| "Changing 40 B costs a 4 KB page" | Write amplification, with full-page images doubling it after each checkpoint |
| "Flip back through every booklet unless a sticker says 'not here'" | Read amplification; per-file bloom filters (bits per key → false-positive rate) |
| "Old pages and crossed-out numbers still take shelf space" | Space amplification; the RUM trade-off between read, update and memory costs |

What changes at massive scale (`changes`, exactly 3):

1. Compaction becomes a capacity-planning line item: if merges fall behind the write rate, files pile up, reads slow down and the engine deliberately stalls writes.
2. Durability is tuned: how often the log is flushed to disk (every commit, grouped, or async) trades commit latency against how many acknowledged writes a crash can lose.
3. The three amplifications are measured per workload, not assumed: hot pages amortise B-tree writes, compaction style trades write vs read vs space cost, and SSD wear (bytes written per day) becomes a budget.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f22-storage-engines-101-`)

**`f22-storage-engines-101-q1` (scenario).** A campus door-sensor system records **20,000** "door opened" events per second, each about 40 B. Events are never changed; a few times a day a security officer reads one door's events for the last hour. Which storage engine fits best?
- A. A B-tree, because it keeps every lookup at one page.
- B. An LSM tree, because it turns every event into a cheap sequential append and the rare reads can afford a few files. **(correct)**
- C. An in-memory hash map with no disk at all, because it is fastest.
- D. A B-tree keyed by random UUIDs, so writes spread evenly across the disk.
- *Hint:* Compare 20,000 writes/s × the cost of one write on each engine (200 µs vs about 1 µs in the sandbox).
- *Explanation:* Almost all the work is writes, and an LSM tree writes them sequentially: about 20,000 × 1 µs = 20 ms of disk time per second, while reads are rare (B). A B-tree updating pages in place needs 2 random page I/Os per insert: 20,000 × 200 µs = 4 s of disk time per second, four disks' worth (A); its one-page reads don't matter when there are almost no reads. A RAM-only hash map (C) loses everything on a restart and runs out of memory: 20,000 × 40 B × 86,400 = 69 GB a day. Random UUID keys (D) make a B-tree worse: inserts split pages all over and leave them about 70% full.

**`f22-storage-engines-101-q2` (scenario).** A step-counter service on PostgreSQL updates **1,000** rows per second, each change about **40 B**. The SSD's dashboard shows about **4 MB/s** of writes, and a teammate says "the database must be broken; we only change 40 KB/s". What explains it?
- A. PostgreSQL compresses badly, so each row grows to 4 KB.
- B. Each update rewrites the whole 4 KB page (plus a log entry), so write amplification is about 100×: 1,000 × 4,040 B ≈ 4 MB/s. **(correct)**
- C. The SSD reports reads and writes together, so half the 4 MB/s is reads.
- D. Each update is written to all 3 replicas, which triples the bytes.
- *Hint:* What is the smallest unit a B-tree writes back to disk?
- *Explanation:* A B-tree changes a row inside a page and writes the page back: 4,000 B + 40 B of log for 40 B of change, about 101× (B); 1,000/s × 4,040 B = 4.04 MB/s matches the dashboard. Nothing is broken and no row grew (A). The figure is labelled writes (C), and halving it still leaves 50×. Replicas (D) live on other machines' disks (F09), and 3× would give 120 KB/s, not 4 MB/s.

**`f22-storage-engines-101-q3` (scenario).** An LSM-based store holds 1M keys in 4 files. Bloom filters are on. Point lookups read about **1** page, but "this user's last 20 events" (a range read) reads about **4** pages and is the app's slowest query. A teammate suggests more bits per key in the bloom filters. What do you say?
- A. Yes: 20 bits per key drops false positives to almost zero, so range reads become 1 page.
- B. No: bloom filters answer "is this exact key here?", so they can't skip files for a range; fewer files (compaction) or a B-tree for this query would help. **(correct)**
- C. No: turn bloom filters off; they slow range reads by adding a RAM check per file.
- D. Yes: bloom filters hold the values, so a bigger filter serves the range from RAM.
- *Hint:* What question does a bloom filter answer, and what does a range read ask?
- *Explanation:* A range read asks "which keys between X and Y does this file have?", and a bloom filter only says "definitely not / maybe" for one exact key, so every file that might overlap the range must be read: 4 pages (B). Fewer, merged files cut that number, and a B-tree reads a short range from 1 leaf. Bigger filters (A) only make point lookups' 1.03 closer to 1.00. Filters cost a RAM check per file, microseconds at most (C); turning them off would push point lookups from 1.03 to 4 pages. Filters hold bits, not values (D).

**`f22-storage-engines-101-q4` (scenario).** A team deletes **10 million** old rows (40 B each) from a Cassandra table, which uses an LSM tree. An hour later, disk usage has gone **up** by about 400 MB, and reads over that range got slower. Why?
- A. The delete failed and was retried, writing every row twice.
- B. Each delete wrote a tombstone (10,000,000 × 40 B = 400 MB); the old values and the tombstones stay until compaction merges the files, and reads must skip over them meanwhile. **(correct)**
- C. Cassandra copies deleted rows to a recycle bin for 30 days.
- D. Deletes in an LSM tree rewrite every file immediately, so the disk briefly holds two copies.
- *Hint:* In an LSM tree, can a delete change a file that has already been written?
- *Explanation:* Files are never edited, so a delete adds a newer entry, a tombstone (F11), on top of the old value: 10,000,000 × 40 B = 400 MB more (B). Space comes back only when compaction merges the files and drops both; until then range reads read and discard the tombstones. A retry (A) would add tombstones too, but nothing suggests one, and it doesn't explain why a successful delete grows the disk. There is no recycle bin (C); F11's grace period is about replicas, not a bin. D describes the opposite of how an LSM tree works: nothing is rewritten at delete time.

### Mini-design prompt (`defend`-style, id `f22-storage-engines-101-design`)

**Prompt.** "StepCount" is a campus fitness-tracker app with **10,000** users today and a plan for **1,000,000**. Each phone uploads a step-count event every 15 minutes, and users open a "last 7 days" chart. Choose B-tree or LSM tree for the events table at both sizes: compute writes per second at peak, bytes written to disk per day with write amplification, and the cost of one chart read, and say when the other choice would win. Show the arithmetic.

**Numbers (indicative).** **100** events per user per day (about one per 15 minutes; 96 rounded), each **40 B**, keyed by `(user_id, time)`. Each user opens the chart **5** times a day; one chart = 7 × 100 = **700** events = 28,000 B = **7** pages. Peak = 10× the daily average (F08). Keep **90 days**. Sandbox disk: random page 100 µs, sequential 400 MB/s, 4 KB pages, B-tree write = 2 random page I/Os, write amplification 101× (B-tree) and 2 + L (LSM) with L = 1 + ceil(log₁₀(keys ÷ 10,000)).

**Walkthrough answer.**
1. **Writes.** 10,000 users: 10,000 × 100 = **1,000,000** events/day ÷ 86,400 = 11.57/s, peak ≈ **116/s**. 1,000,000 users: **100,000,000**/day ÷ 86,400 = 1,157.4/s, peak ≈ **11,574/s**. App bytes: 40 MB/day today, **4 GB/day** at 1M users.
2. **Reads.** 10,000 × 5 = 50,000 charts/day → 0.58/s, peak ≈ **5.8/s**. At 1M: 5,000,000/day → 57.9/s, peak ≈ **579/s**. Writes outnumber reads 20 to 1: a write-heavy table.
3. **Today, B-tree (PostgreSQL).** Disk time: 116 × 200.1 µs = 23 ms per second (**2.3%** of a disk) for writes; 5.8 × 7 pages × 100 µs = 4 ms (**0.4%**) for reads. Disk writes: 1,000,000 × 4,040 B = **4.04 GB/day**, fine for any SSD. Choose the database you already run; an LSM store would be one more system for no gain.
4. **At 1M users, B-tree.** Writes: 11,574 × 200.1 µs = **2.32 s** of disk time per second (232%), plus reads 579 × 7 × 100 µs = 0.41 s: **272%**, three disks or shards just for this table. Disk writes: 100,000,000 × 4,040 B = **404 GB/day** of SSD wear. Each insert lands on a different user's leaf (the key starts with `user_id`), so pages are scattered and split all over.
5. **At 1M users, LSM tree.** 90 days = 9,000,000,000 keys → L = 1 + ceil(log₁₀ 900,000) = 1 + 6 = **7** levels, F = **8** files, write amplification 2 + 7 = **9×**. Per write (2 + 14) × 40 = 640 B sequential = 1.6 µs → 11,574 × 1.6 µs = **19 ms** per second (1.9%). Disk writes: 100,000,000 × 9 × 40 B = **36 GB/day**, 11× less than the B-tree.
6. **The chart read on the LSM tree.** A range read can't use bloom filters: 7 data pages plus 1 page in each of the 8 files to find where the range starts ≈ **15** pages vs the B-tree's **7**. 579 × 15 × 100 µs = **0.87 s** per second: reads, not writes, now load the disk. Cache each user's chart for the day (F12) or keep one daily-total row per user, so a chart is 7 entries in 1 page.
7. **Choose.** Today: PostgreSQL's B-tree. At 1M users: an LSM store (Cassandra or a RocksDB-based database) for the events table, with bloom filters on and a cached chart, about **89%** of one disk (1.9% writes + 86.8% reads) before caching, versus 272% for the B-tree.
8. **When the B-tree wins.** If the app mostly read and rarely wrote (a coach browsing months of history, or events edited in place), the B-tree's 7-page range reads and single place to look would win, exactly like the sandbox's Read-heavy preset. Keying the B-tree by `(time, user_id)` would make inserts land at the end (no scattered splits, F16), but then one user's 7 days are spread across the whole week's data.

**Self-check rubric.**
- You computed peak writes and reads at both sizes and called the workload write-heavy with a ratio, not a feeling.
- You turned app bytes into disk bytes per day with each engine's write amplification (4.04 GB vs 404 GB vs 36 GB).
- You costed one chart read on both engines in pages and said why bloom filters don't help a range.
- You kept the existing B-tree at 10,000 users and justified switching only with the 1M-user arithmetic.
- You named when the B-tree would win (read-heavy, in-place updates, long range reads) and a fix for the LSM tree's read cost (cache or daily rows).

### Glossary (10 terms; every `<Term>` used in the chapter appears here)

| Term | Plain-English definition |
|---|---|
| Storage engine | The part of a database that decides how data is laid out on disk and in RAM, and how a write and a read actually touch the disk; e.g. a B-tree or an LSM tree. |
| Page | A fixed-size block (4 KB in this chapter) that a disk and a database read and write as one unit; changing 40 B inside it means writing all 4 KB back. |
| Write amplification | Bytes the storage engine writes to disk divided by the bytes the app asked to write; 101× means a 40 B update cost 4,040 B of disk writes. |
| B-tree | A sorted tree of fixed-size pages, each holding many keys (about 100 here) and pointers to the pages below; a lookup walks from the root to one leaf, and updates rewrite pages in place. |
| Page split | What a B-tree does when an insert lands on a full page: it moves about half the entries to a new page and adds a pointer to the parent, writing 3 pages instead of 1. |
| LSM tree | Log-structured merge tree: writes go to a sorted table in RAM (plus a log for crash safety), which is written out as immutable sorted files; background merges keep the number of files small. |
| Memtable | The sorted in-memory table where an LSM tree collects new writes before writing them to disk as one sorted file. |
| SSTable | Sorted String Table: an immutable file of entries sorted by key, written in one go when a memtable is flushed or files are merged; never edited in place. |
| Bloom filter | A small bit array per file that answers "definitely not here" or "maybe here" for a key; no false "not here", and a small share of false "maybe" (about 1% with 10 bits per key). |
| Compaction | The background job that merges several sorted files into one, keeping only the newest value per key and dropping overwritten values and expired tombstones; it costs disk bandwidth but keeps reads and space in check. |

---

## Open questions

1. **Branch pages always in RAM, leaves never.** Every B-tree lookup costs exactly 1 disk read, and depth only changes the RAM bill. At 10k keys the whole tree (100 leaves, 400 KB) would really sit in RAM; the model keeps one rule for all sizes. Hot-leaf caching and an LSM block cache are both left out, which favours neither engine.
2. **No write-back batching.** Each B-tree update reads and writes its own leaf (2 random I/Os, 101×). Real buffer pools write a hot page once after many changes, so 101× is the worst case for spread-out updates (M13 models the hot set). Stated in card 3's gotcha.
3. **LSM level and file counts are a stated rule.** L = 1 + log₁₀(keys ÷ 10,000) with level 1 = 10,000 keys and a 10× ratio; F = L + 1; write amplification = 2 + L (one rewrite per level, closest to M13's tiered formula; leveled compaction is often above 10×, named in the bridge only). The mini-design extends the rule with ceil for 9 × 10⁹ keys (7 levels).
4. **Read mix is fixed** at half point lookups, half 10-key range reads, with the key in the oldest file. This is what makes read-heavy workloads favour the B-tree; with point lookups only, an LSM tree with bloom filters (1.03 pages) roughly ties the B-tree (1 page). A `Read type` control was considered and would replace the bloom toggle.
5. **Sequential cost includes merge reads** (`seqB = (2 + 2L) × 40`), while the write-amplification metric counts bytes *written* only (2 + L). Both are stated in the fixed workload.
6. **Space amplification is taught, not simulated** (cards 1 and 8: 120 B for 80 B; 480 B for 200 B = 2.4×), and the 70% B-tree fill after random inserts (card 5) is indicative, matching M07/M13's ~69%.
7. **Mini-design chart read on the LSM tree** (7 data pages + 1 per file = 15) is an indicative simplification; the point is "about twice the B-tree's 7 pages, and bloom filters can't help".
8. **F18 not yet written.** The write-ahead log is explained inline (StepTrace step 1, card 4) with "durability is F18's topic". If F18 wraps "Write-ahead log" as a Term, keep it unwrapped here with a pointer.
9. **Tool facts are from memory.** PostgreSQL 8 KB / InnoDB 16 KB pages, RocksDB as a LevelDB fork, WiredTiger's B-tree default and optional LSM, Bitcask's keydir and the 10 bits/key → ~1% false-positive figure are indicative and were not checked against current sources.
10. **Cross-references.** F04 (sorted index, write cost per index), F05 (wide-column), F08 (latency ladder, peak factor), F09 (replicas on other disks), F11 (tombstones), F12 (cache the chart), F13 (Cassandra tombstones, the other "write amplification"), F14 (append-only log), F16 (time-ordered vs random ids: page splits paid off in card 5) are referenced, not re-taught. The analogy (phone numbers: address book vs pocket diary) does not repeat F01–F21's.
