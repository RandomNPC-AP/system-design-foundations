---
slug: f11-kv-store-101
id: F11
title: "Key-Value Store 101"
phase: 1
bridges_to: mastery-02-distributed-kv-store
---

# F11: Key-Value Store 101

Summary line for the chapter header: *Build a key-value store from a hash ring and three copies with no leader: a write is done when W copies confirm, a read asks R, and R + W > N makes them overlap.*

All latencies, capacities and rates are **indicative** toy constants (stated in Tab 2), chosen so the arithmetic is easy to check by hand. Real stores and networks vary widely.

**Batch scope.** F11 owns how a *distributed* key-value store is put together from F10's ring and F09's copies: the tiny API (get / put / delete, value = opaque bytes), the preference list (first N distinct nodes clockwise, replication factor N = 3), leaderless writes and reads, quorums at intuition level (W acks, R replies, why R + W > N overlaps), the W / R trade-off between latency, freshness and availability, waiting for the slowest member of the quorum (F08's tail), concurrent writes (last-write-wins vs keeping both versions; vector clocks named only), repair of stale replicas (read repair; hinted handoff and anti-entropy / Merkle trees named only), and TTL and tombstones at one-card depth. It does **not** re-teach key-value vs document vs wide-column (F05: reference), ring mechanics or mod-N (F10: reference; "virtual node" is reused, not re-defined), leaders, followers or replication lag (F09: contrast only, "here there is no single leader"), caching or Redis-as-a-cache (F12), storage engines, LSM trees or compaction (F22: named at most), Raft or consensus (F24: named only), clock skew (F16: "wall clocks can disagree" only) or news feeds (F13).

### Terms used (wrap the first use in `<Term>`; all 10 are in the glossary)

Replication factor · Preference list · Coordinator · Leaderless replication · Quorum · Eventual consistency · Last-write-wins · Siblings · Read repair · Tombstone

"Opaque value", "hinted handoff", "anti-entropy", "Merkle tree", "vector clock", "sloppy quorum" and "write / read set" are explained inline in plain words, not wrapped in `<Term>`, to keep distinct Terms at 10. **TTL** is not re-wrapped: card 8 says "a TTL, the same idea as F01's DNS TTL, now on a stored value". "Virtual node" is F10's term and is used without a new `<Term>`.

### Toy setup (used across Learn)

F10's ring with positions **0–11** and four nodes: **A at 2, B at 5, C at 8, D at 11**. Rule from F10: a key goes to the first node clockwise at or after its position, wrapping past 11 to 0.

Each key is stored on **N = 3** nodes. Replica reply times (request → reply, indicative): **A 2 ms, B 5 ms, C 40 ms** (C sits on a busy machine). Default quorums **W = 2, R = 2**.

The key is Asha's shopping cart, `cart:asha`, at ring position **1**. Its value starts as `[pen]`.

---

## Tab 1: Learn

### Before You Start

1. From F10: the consistent-hash ring. A key's position picks the first node clockwise; virtual nodes give one machine several positions.
2. From F09: copies on other machines, replication lag and stale reads. In F09 one leader takes every write; this chapter removes that leader.
3. From F05 and F08: a key-value store only gets, puts and deletes by key, and a request that waits on several servers is as slow as the slowest one it waits for.

### Everyday Analogy

F05's coat check, now with three attendants who each keep a copy of the ticket book. You hand over a coat and wait until 2 of the 3 have written it down; to get it back you ask any 2, and because any 2 of 3 share at least one person, someone has the latest entry. If two people claim the same ticket at the same moment, the attendants need a rule: the latest time wins, or keep both entries and ask.

### Why This Exists

**Problem.** F10 spread keys over machines and F09 copied them, but with one leader per shard every write waits on one machine. When it dies, writes stop until failover finishes. For carts and logins, staying writable matters more than perfectly fresh reads.

**Fix.** Store each key on N = 3 nodes from the ring and let any of them take writes, with no leader. A write is done when W copies confirm; a read asks R copies and keeps the newest answer. With R + W > N, the copies you read always include one with the latest write.

**When not to use it.** For queries by value, joins, or several keys changed together (a bank transfer), use SQL. If two conflicting writes must never both be accepted (booking a seat, F19), use a leader chosen by vote (F24). At 10,000 users one database with a standby is usually enough.

*(≈ 143 words.)*

### Follow One Request (StepTrace)

Toy setup: ring A 2, B 5, C 8, D 11; N = 3, W = 2, R = 2. C was restarting when the write happened, so it missed it.

| # | label | detail |
|---|---|---|
| 1 | Find the copies | `cart:asha` hashes to position **1**. Clockwise: A (2), B (5), C (8). Those 3 nodes hold the key; D (11) does not. The client happened to call D, so D coordinates. |
| 2 | Send to all three | D sends `put(cart:asha, [pen])` with timestamp **t = 100** to A, B and C at the same time. No leader: every copy is written directly. |
| 3 | Done after 2 | A replies at **2 ms**, B at **5 ms**: 2 = W, so D tells the client "saved" at **5 ms**. C is restarting and never stores it. |
| 4 | Read any 2 | Another request reads the cart and asks B and C. B says `[pen]` at t = 100; C says `[]` at t = 40. The newer timestamp wins: **`[pen]`**. 2 + 2 > 3 means one of the 2 always has it. |
| 5 | Fix the laggard | D saw C answer with an old version, so it sends C `[pen]` at t = 100. Now all **3** copies match: that is read repair. |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **A tiny API over many machines**
   - *definition:* A distributed key-value store offers just `get(key)`, `put(key, value)` and `delete(key)`. The value is opaque: the store keeps the bytes and never looks inside, like a hash map spread over machines (F05).
   - *example:* `put("session:7f3a", <1 KB>)` stores 1,024 bytes; `get("session:7f3a")` returns the same 1,024 bytes from whichever node holds it. "All sessions of user 42" is not a question this API can ask (F05).
   - *gotcha:* You can't change part of a value. Adding `mug` to a 2 KB cart means get the whole cart, change it in your app, and put all 2 KB back. Two devices doing that at once is card 6.

2. **Preference list: where the N copies live**
   - *definition:* The replication factor N is how many nodes keep a copy of each key (usually 3). The preference list is those N nodes: start at the key's ring position and walk clockwise, taking the first N *distinct* machines.
   - *example:* `cart:asha` at 1 → A (2), B (5), C (8). A key at 9 → D (11), wrap to A (2), B (5): **[D, A, B]**. If A also had a virtual node at 6, key 1 would walk A (2), B (5), A (6, skip: already listed), C (8): still [A, B, C].
   - *gotcha:* "Distinct" matters: three copies on one machine survive nothing. Real stores also skip a node in the same zone or rack, so the 3 copies sit in 3 zones.

3. **Leaderless writes and W**
   - *definition:* In leaderless replication there is no leader: the coordinator, whichever node took the request, sends the write to all N copies at once. The write quorum W is how many must confirm before the client hears "saved".
   - *example:* Replies at A 2 ms, B 5 ms, C 40 ms. W = 1 → saved at **2 ms**; W = 2 → **5 ms**; W = 3 → **40 ms**. The write still goes to all 3; W only says how many you wait for.
   - *gotcha:* W = 1 promises one copy. If B and C missed it (one restarting, one overloaded) and A's disk dies tomorrow, the write is gone although the user saw "saved". Unlike F09, there is also no failover pause: losing one node doesn't stop writes while W copies are still up.

4. **Reads, R and the overlap rule**
   - *definition:* The read quorum R is how many copies the coordinator waits for on a read; it returns the newest version among them (by timestamp here). A quorum is "enough copies to count"; if R + W > N, every read set shares at least one copy with every write set.
   - *example:* N = 3. W = 1, R = 1: the write sits on A, B or C and the read asks A, B or C: 3 × 3 = 9 pairs, only 3 match, so **6 of 9** read the old value. W = 2, R = 2: any 2 of {A, B, C} share a node with any other 2: **0 of 9**. W = 1, R = 2: R + W = 3 = N, and the read misses when it asks exactly the two without the write: **3 of 9**.
   - *gotcha:* R + W = N is not enough: it must be *greater*. When it isn't, the store is eventually consistent: copies agree once the write reaches all of them, but until then a read can return the old value.

5. **Waiting for the slowest of the quorum**
   - *definition:* A quorum request finishes when its W-th (or R-th) reply arrives, so the slowest member you wait for sets the time (F08's fan-out tail). Bigger quorums also need more live nodes: with fewer than W up, writes are refused.
   - *example:* Each replica is slow (100 ms) 1% of the time, independently. W = 3 is slow if any is: 1 − 0.99³ ≈ **3.0%**. W = 2 is slow only if 2 of 3 are: 3 × 0.01² × 0.99 + 0.01³ ≈ **0.03%**, 100× less. With C down, W = 2 still works on A and B; W = 3 refuses every write.
   - *gotcha:* Read-heavy apps like W = 3, R = 1 (reads at 2 ms), but then any one node down stops all writes. W = 2, R = 2 is the usual default: it hides one slow node and survives one dead one.

6. **Two writes at once: last-write-wins vs keeping both**
   - *definition:* Two clients can put the same key at the same moment, each based on the same old value. Last-write-wins (LWW) keeps the version with the larger timestamp and drops the other with no error. Keeping both stores the clashing versions as siblings and returns them together, so your app merges them.
   - *example:* Cart `[pen]`. Phone adds `notebook` (stamp 10:00:00.100); laptop adds `mug`, clicked 20 ms later, but its node's clock runs 50 ms slow (stamp .070). LWW keeps `[pen, notebook]`: **1 of 2** adds kept. Siblings `[pen, notebook]` and `[pen, mug]` merge to `[pen, notebook, mug]`: **2 of 2**.
   - *gotcha:* LWW trusts wall clocks, which can disagree (F16). Keeping both needs a way to tell "came after" from "happened side by side": a vector clock, one counter per copy. A merge by union can also bring back an item removed on the other device.

7. **Repairing stale copies**
   - *definition:* Copies drift: a node that was down or slow misses writes. Read repair fixes a key when a read notices an old answer; two background tools cover the rest: a hinted handoff (a stand-in node keeps a note of the write and hands it over when the owner returns) and anti-entropy (nodes compare their data and copy the differences).
   - *example:* StepTrace step 5: C answered t = 40 next to B's t = 100, so D wrote `[pen]` back to C. Anti-entropy with a Merkle tree (a tree of hashes of key ranges) compares hashes first: 1,000,000 keys in 1,024 ranges, one range differs → send ≈ **977** keys, not 1,000,000.
   - *gotcha:* Read repair only fixes keys someone reads. A key nobody reads stays stale on C until the background comparison runs, so a store that skips it slowly loses copies.

8. **TTL and tombstones: deleting is a write**
   - *definition:* A value can carry a TTL, the same idea as F01's DNS TTL, now on a stored value: it expires on its own. `delete` can't just erase a copy, because a node that missed the delete would hand the old value back; instead it writes a tombstone, a "deleted at t" marker that wins over older versions.
   - *example:* `put("session:7f3a", …, ttl = 1,800 s)` is gone 30 minutes later with no delete call. `delete(cart:asha)` at t = 500 reaches A and B but not C: a read of A and C sees tombstone t = 500 vs `[pen]` t = 100, newer wins → **not found**, and read repair copies the tombstone to C.
   - *gotcha:* Tombstones are purged after a grace period (10 days, indicative). If C stays down for 12 days and rejoins after the purge, its old `[pen]` looks newest and the deleted cart comes back.

### Common Beginner Myths

- **Myth: "R + W > N means there are no conflicts."** Overlap only means a read sees the newest *acknowledged* write. Two clients that both read `[pen]` and write at the same moment still clash, and the store must pick (LWW) or keep both (siblings).
- **Myth: "W = 1 is safe because the write is sent to all three copies anyway."** It is sent to three, but "saved" means one has it. If the other two missed it, one disk failure loses it, and with R = 1 a read lands on a copy without it in 6 of 9 cases.
- **Myth: "Last-write-wins keeps the change that happened last."** It keeps the larger timestamp from machine clocks that can disagree (F16). In card 6 the later click lost, and nobody got an error.
- **Myth: "Deleting a key frees it everywhere at once."** A delete writes a tombstone that must reach every copy and is kept for days. A copy that sleeps through the delete and the purge brings the value back.

---

## Tab 2: Play

### Concept: "Three copies of one cart"

You pick how many copies a write and a read wait for, which copies are down, and how clashing writes are settled. The sandbox shows how long a write and a read take, whether they are possible at all, and how often a read returns the old value.

The sandbox (plain divs + SVG) shows:
- **Copy diagram:** a Coordinator box with lines to three boxes **A · 2 ms**, **B · 5 ms**, **C · 40 ms**, ordered fastest first. The copies a write waits for (the W fastest live ones) are outlined `sky`; a down copy is `rose`, struck through, with a severed line.
- **Overlap grid:** rows = every set of W live copies a write could land on, columns = every set of R live copies a read could ask (at most 3 × 3). A cell is `emerald` if the two sets share a copy and `rose` if they don't. The `rose` share is the stale-read chance.
- **Cart lane:** the two concurrent adds (`notebook`, `mug`) with their stamps, and the cart after the conflict rule.
- **Metrics row** (5, below).
- **Events:** one line per notable thing, saying what happened and why.

One idea: **W and R decide how many copies you wait for: more is fresher and safer but slower and easier to block, and R + W > N is the line where reads always overlap the latest write.**

### Fixed setup (stated in the sandbox description)

- **Copies:** the preference list of `cart:asha` is [A, B, C], N = 3 (from Learn). Typical reply times (request → reply): A **2 ms**, B **5 ms**, C **40 ms**. Every write and read is sent to all live copies; the coordinator answers after the W-th (or R-th) reply, so latency = the W-th (R-th) smallest live reply time.
- **Staleness rule (stated as an assumption):** right when the client hears "saved", exactly W live copies have the new value. Reply speeds change from moment to moment (a busy disk, a pause), so *which* W copies stored it and *which* R copies answer the next read can be any combination. The sandbox counts every (write set, read set) pair as equally likely and reports the share whose sets don't overlap. A down copy can't store or answer.
- **Strict quorum:** only the key's own three copies count. Writing to a stand-in node (a sloppy quorum with hinted handoff) is described in events, not modelled.
- **Conflict scenario (fixed):** cart `[pen]`. The phone adds `notebook`, clicked at 10:00:00.100, coordinator clock correct → stamp **.100**. The laptop adds `mug`, clicked at 10:00:00.120, coordinator clock **50 ms slow** → stamp **.070**. Both read `[pen]` before writing.

### Controls (4)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Write quorum (W) | Slider | 1 to 3, step 1 | 2 | How many copies must confirm before a write counts as saved. |
| Read quorum (R) | Slider | 1 to 3, step 1 | 2 | How many copies a read waits for before returning the newest answer. |
| Copies down | Segmented | `None` / `A` / `C` / `A + B` | `None` | Which copies are unreachable right now. |
| On conflict | Segmented | `Last write wins` / `Keep both` | `Last write wins` | What the store does when two writes to the same key clash. |

### Model (pure `simulate()`, no randomness)

Constants (all **indicative**):

```
N          = 3                                   // replication factor
LAT        = { A: 2, B: 5, C: 40 }               // ms, typical request → reply per copy
DOWN       = { None: [], A: [A], C: [C], 'A + B': [A, B] }
CART_START = [pen]
ADD_1      = { item: notebook, clicked: .100, stamp: .100 }   // 10:00:00.xxx
ADD_2      = { item: mug,      clicked: .120, stamp: .070 }   // its node's clock runs 50 ms slow
```

Derived inputs:

```
W    = clamp(round(w), 1, N)
R    = clamp(round(r), 1, N)
live = [A, B, C] minus DOWN[down]          // 'down' not in the list → None
m    = live.length                          // 1..3, never 0
lat  = LAT of live copies, sorted ascending  // None [2, 5, 40] · A [5, 40] · C [2, 5] · A + B [40]
```

Outputs:

```
canWrite   = m >= W
canRead    = m >= R
writeMs    = canWrite ? lat[W − 1] : unavailable
readMs     = canRead  ? lat[R − 1] : unavailable
overlap    = R + W > N                       // guaranteed overlap, judged against N = 3 (the key's copies)
comb(n, k) = (k < 0 || n < 0 || k > n) ? 0 : n! / (k! (n − k)!)

// only when canWrite && canRead; otherwise "—"
totalPairs = comb(m, W) × comb(m, R)          // ≥ 1
missPairs  = comb(m, W) × comb(m − W, R)      // read set chosen entirely from the m − W copies without the write
stalePct   = 100 × missPairs / totalPairs

copiesAtSave = canWrite ? W : 0

// conflict, only when canWrite (else "— (writes refused)")
LWW:       winner = larger stamp = notebook (.100 > .070) → cart [pen, notebook], kept 1 of 2, lost mug
Keep both: siblings [pen, notebook] and [pen, mug] → app merges by union → [pen, notebook, mug], kept 2 of 2
```

Every reachable case (checked by enumeration; `m` = live copies):

| m | W | R | write ms (None / A / C / A+B) | missPairs / totalPairs | stale |
|---|---|---|---|---|---|
| 3 | 1 | 1 | 2 | 6 / 9 | 66.7% |
| 3 | 1 | 2 | 2 | 3 / 9 | 33.3% |
| 3 | 1 | 3 | 2 | 0 / 3 | 0% |
| 3 | 2 | 1 | 5 | 3 / 9 | 33.3% |
| 3 | 2 | 2 | 5 | 0 / 9 | 0% |
| 3 | 2 | 3 | 5 | 0 / 3 | 0% |
| 3 | 3 | 1 / 2 / 3 | 40 | 0 / 3, 0 / 3, 0 / 1 | 0% |
| 2 | 1 | 1 | A down: 5 · C down: 2 | 2 / 4 | 50.0% |
| 2 | 1 | 2 | A down: 5 · C down: 2 | 0 / 2 | 0% |
| 2 | 2 | 1 | A down: 40 · C down: 5 | 0 / 2 | 0% |
| 2 | 2 | 2 | A down: 40 · C down: 5 | 0 / 1 | 0% |
| 1 | 1 | 1 | 40 | 0 / 1 | 0% |

Read ms follows the same lookup with R: `lat[R − 1]`. Any case with W > m or R > m is unavailable for that operation.

**Clamps and guards:**
- `W`, `R` rounded and clamped to 1 … 3; `down` falls back to `None`, so `m` is 1 … 3 and `lat[W − 1]` is read only when `W ≤ m`.
- `totalPairs` is computed only when both quorums are possible, where `comb(m, W) ≥ 1` and `comb(m, R) ≥ 1`, so the division is safe. `comb` returns 0 for `k > n` instead of a factorial of a negative number.
- Every displayed number passes `finite()`. Percentages round to 1 decimal; latencies are whole ms.
- **Unavailable label** (this sandbox's saturation label): when `W > m` show `unavailable · needs {W} live copies, {m} up`, same for reads with R. Never show 0 ms or `Infinity`.

### Metrics row (5)

| Metric | Value | Tone |
|---|---|---|
| Write latency | `{writeMs} ms · {W} of 3 copies when saved` or the unavailable label | ok ≤ 5 ms, warn 40 ms, bad unavailable |
| Read latency | `{readMs} ms` or the unavailable label | ok ≤ 5 ms, warn 40 ms, bad unavailable |
| Reads overlap the latest write | `R + W = {R+W} > 3: guaranteed` or `R + W = {R+W} ≤ 3: not guaranteed` | ok / warn |
| Stale-read chance | `{missPairs} of {totalPairs} pairs ({stalePct}%)`, or `—` if either side is unavailable | ok 0%, warn ≤ 34%, bad above |
| Cart after two concurrent adds | LWW `[pen, notebook] · 1 of 2 adds kept`; Keep both `[pen, notebook, mug] · 2 of 2 (merged by app)`; `— (writes refused)` if `!canWrite` | bad for LWW, ok for Keep both |

### Presets (3)

Each sets all four controls.

| Name | W | R | Copies down | On conflict |
|---|---|---|---|---|
| Fast and loose | 1 | 1 | None | Last write wins |
| Wait for every copy | 3 | 1 | C | Last write wins |
| Cart that keeps both | 2 | 2 | A | Keep both |

**1. Fast and loose**

| Quantity | Arithmetic | Value |
|---|---|---|
| live, lat | none down | m = 3, [2, 5, 40] |
| Write latency | lat[0] | **2 ms · 1 of 3 copies when saved** |
| Read latency | lat[0] | **2 ms** |
| Overlap | 1 + 1 = 2 ≤ 3 | **not guaranteed** |
| Stale-read chance | comb(3,1) × comb(2,1) = 3 × 2 = 6; comb(3,1) × comb(3,1) = 9 | **6 of 9 pairs (66.7%)** (bad) |
| Cart | LWW, .100 > .070 | **[pen, notebook] · 1 of 2 adds kept** |

**2. Wait for every copy**

| Quantity | Arithmetic | Value |
|---|---|---|
| live, lat | C down | m = 2, [2, 5] |
| Write latency | W = 3 > m = 2 | **unavailable · needs 3 live copies, 2 up** |
| Read latency | lat[0] | **2 ms** |
| Overlap | 1 + 3 = 4 > 3 | **guaranteed** (but no write can finish) |
| Stale-read chance | write side unavailable | **—** |
| Cart | writes refused | **— (writes refused)** |

**3. Cart that keeps both**

| Quantity | Arithmetic | Value |
|---|---|---|
| live, lat | A down | m = 2, [5, 40] |
| Write latency | lat[1] | **40 ms · 2 of 3 copies when saved** (warn) |
| Read latency | lat[1] | **40 ms** (warn) |
| Overlap | 2 + 2 = 4 > 3 | **guaranteed** |
| Stale-read chance | comb(2,2) × comb(0,2) = 0; comb(2,2) × comb(2,2) = 1 | **0 of 1 pairs (0%)** |
| Cart | siblings merged by union | **[pen, notebook, mug] · 2 of 2 (merged by app)** |

Default state (no preset): W 2, R 2, None, Last write wins → write **5 ms · 2 of 3 copies**, read **5 ms**, **guaranteed** (4 > 3), stale **0 of 9 pairs (0%)**, cart **[pen, notebook] · 1 of 2 adds kept**.

### Try This in 60 Seconds (3 missions)

1. Load **Fast and loose**: 2 ms each way, but **6 of 9** pairs (66.7%) read the old cart. Raise R to 2: read **5 ms**, stale **3 of 9** (33.3%): R + W = 3 equals N, which is not enough. Raise W to 2: write **5 ms**, stale **0 of 9**. Overlap for the price of 3 ms each way.
2. Load **Wait for every copy**: writes are **unavailable**, since W = 3 needs 3 copies and C is down. Set Copies down to `None`: writes work again but take **40 ms**, because every write waits for C. Now set W = 2 and R = 2: **5 ms / 5 ms**, stale still **0%**, and C is off the critical path.
3. Load **Cart that keeps both**: with fast A down, a quorum of 2 must include C, so both take **40 ms**. Switch Copies down to `C`: **5 ms / 5 ms**. Switch On conflict to `Last write wins`: the cart drops to `[pen, notebook]`, and the later click (`mug`) is silently lost. Finally pick `A + B`: both sides **unavailable**; set W = 1 and R = 1: **40 ms**, stale **0 of 1**, but every new write now lives on one machine.

Arithmetic for the missions: (1) R = 2: lat[1] = 5; miss = 3 × comb(2,2) = 3, total = 3 × 3 = 9; W = 2: lat[1] = 5; miss = 3 × comb(1,2) = 0. (2) None: lat[2] = 40, read lat[0] = 2, miss = 1 × comb(0,1) = 0 of 1 × 3 = 3; W = R = 2: lat[1] = 5, 0 of 9. (3) A down, m = 2, lat [5, 40], lat[1] = 40; C down, lat [2, 5], lat[1] = 5; A + B down, m = 1, 2 > 1 unavailable; W = R = 1: lat[0] = 40, miss = 1 × comb(0,1) = 0, total 1.

### Explain why (events, one line each)

- `R + W ≤ 3`: "R + W = {R+W} is not more than N = 3, so a read can ask only copies that don't have the newest write yet: {missPairs} of {totalPairs} pairs return the old cart. Copies agree only eventually."
- `R + W > 3` and both possible: "R + W = {R+W} > 3: any {R} copies you ask include at least one of the {W} that stored the write, so the newest version always comes back."
- `W = 1`, can write: "'Saved' after one copy ({writeMs} ms). If the other copies missed it and that one machine fails, the write is gone, though the user saw 'saved'."
- `W = 3`, none down: "Every write waits for the slowest copy, C at 40 ms: a quorum is as slow as the slowest member it waits for (F08's fan-out tail)."
- A down and (W or R) ≥ 2: "A, the 2 ms copy, is down, so any quorum of 2 must include C: the 2nd fastest live reply is now 40 ms."
- `!canWrite`: "Writes refused: W = {W} needs {W} live copies but only {m} of 3 are up. A smaller W, or writing to a stand-in node that hands the write over later (hinted handoff), would keep accepting writes."
- `!canRead`: "Reads refused: R = {R} needs {R} live copies but only {m} of 3 are up."
- Some copy down: "{X} is down and misses every write meanwhile. When it returns, read repair and background comparisons (anti-entropy) copy over what it missed."
- `m = 1` and can write: "Only C is up, so each new write exists on one machine. Nothing reads stale right now because there is one copy to ask; when A and B return they hold old carts until repaired."
- Conflict, LWW, can write: "Both devices read [pen] and wrote a whole cart back at the same moment. Last-write-wins kept the larger stamp (notebook, .100) and silently dropped mug, clicked 20 ms later, because its node's clock ran 50 ms slow (see F16)."
- Conflict, Keep both, can write: "The store kept both versions as siblings. The next read returns both, and the app merges them into [pen, notebook, mug]."
- Conflict, any rule, `overlap` true: "Quorums don't stop this clash: R + W > N makes reads see the newest write, not prevent two writers from writing at once."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. Start with N = 3 copies in 3 zones and W = 2, R = 2: reads see the latest saved write, and one copy can be slow or down.
2. Lower W or R only for data where a stale or lost write is harmless, and never set W = N if writes must keep working while a node is down.
3. Decide how conflicts resolve before launch: last-write-wins only for values one writer owns, keep both versions for anything two devices can change, and a consensus store (F24) when no conflict is acceptable.

### Mainstream tools (indicative; from memory, not verified against sources)

F05 listed DynamoDB, Cassandra and Redis as data models; these rows are about how each copies data and what you can tune.

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| Amazon DynamoDB (aws) | Managed key-value store that keeps 3 copies across zones in a region | No servers to run; per-read choice of eventually consistent (default) or strongly consistent reads | Strongly consistent reads cost twice as much read capacity (indicative); global tables across regions settle clashes by last-writer-wins |
| Apache Cassandra / ScyllaDB (oss) | Leaderless, Dynamo-style stores on a token ring with a replication factor per keyspace | Tunable consistency per request: `ONE`, `QUORUM`, `ALL` (W and R); fast writes; multi-datacenter | Clashes resolve by per-column last-write-wins timestamps; tombstones linger for `gc_grace_seconds` (10 days default, indicative) and a node down longer can bring deleted data back |
| Riak KV (oss) | Dynamo-style key-value store with per-bucket N, R and W | Keeping both versions: with siblings turned on, clashes come back to your app with vector clocks to merge | Your code must merge siblings or they pile up; the original company closed in 2017 (indicative), so it is now community-maintained |
| etcd (oss) | Small key-value store where one leader is chosen by majority vote (Raft, F24) | Every read can see the latest write; no clashes; watches for config changes (Kubernetes stores its state here) | Not leaderless: writes go through the leader and stop without a majority; meant for small data (a few GB, indicative), not user carts |
| FoundationDB (oss) | Ordered key-value store with transactions across many keys | All-or-nothing changes to several keys, strict ordering, heavily tested | Transactions must finish within 5 s and values are capped at 100 KB (indicative); you build richer data models in layers on top |
| Redis Cluster (oss) | In-memory key-value store split into hash slots, each slot with one primary and async replicas | Sub-millisecond gets and puts (indicative); simple to run | Replication is async, so writes confirmed just before a failover can be lost; `WAIT` lowers the risk, it doesn't remove it |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-02-distributed-kv-store`

| Plain-English intuition | Mastery term |
|---|---|
| "Each coat is written in three attendants' books, picked by walking the counter clockwise" | Replication factor RF = 3 and the preference list on a token ring with virtual nodes (vnodes) |
| "Done when 2 of 3 have written it; ask any 2 to get it back" | `QUORUM` reads and writes (W = R = 2 of RF 3); R + W > N quorum intersection (derived in `ddia-06-replication`) |
| "A note for an attendant who stepped away" | Hinted handoff, and the split between *suspect* (route around a node) and *evict* (re-replicate its data) |
| "Attendants keep checking who is still at the counter" | Gossip membership and failure detection (heartbeats, phi-accrual suspicion level) |
| "Two attendants compare their books page by page" | Anti-entropy repair with Merkle trees; overstreaming when tree leaves are too coarse |
| "A new attendant copies a share of every book before starting" | Bootstrap streaming, throttled per donor to protect live p99 |

What changes at massive scale (`changes`, exactly 3):

1. With hundreds of nodes, some pause or fail every day, so the hard part becomes deciding who is alive: a 10-second pause must not look like a crash that triggers copying terabytes.
2. Adding or replacing a node means streaming roughly a 1/(n + 1) share of all data to it, which takes hours, and the nodes sending it get slower for live requests meanwhile.
3. Repair runs on a schedule across billions of keys, comparing hash trees instead of keys, and must finish within the tombstone grace period or deleted data comes back.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f11-kv-store-101-`)

**`f11-kv-store-101-q1` (scenario).** A campus app stores carts in a key-value store with N = 3. The team wants every read to see the latest saved write, and writes and reads must keep working with one node down. Which setting fits?
- A. W = 1, R = 1.
- B. W = 3, R = 1.
- C. W = 2, R = 2. **(correct)**
- D. W = 1, R = 2.
- *Hint:* Check two things for each option: is R + W greater than 3, and are there still enough live copies when one is down?
- *Explanation:* W = 2, R = 2 gives R + W = 4 > 3, so every read set overlaps every write set, and with one node down 2 copies remain, enough for both quorums (C). W = 1, R = 1 (A) is fast, but R + W = 2, so 6 of 9 write/read pairs miss the newest write. W = 3, R = 1 (B) overlaps, but W = 3 needs all 3 copies, so one dead node stops every write. W = 1, R = 2 (D) gives R + W = 3, equal to N, not greater: the read misses whenever it asks the two copies without the write, 3 of 9 pairs.

**`f11-kv-store-101-q2` (scenario).** A key's three copies reply in 3 ms, 8 ms and 120 ms. The coordinator sends each write to all three at once with W = 2. How long does a write take?
- A. 3 ms.
- B. 8 ms. **(correct)**
- C. 120 ms.
- D. 131 ms.
- *Hint:* The write is done when the second reply arrives. Which reply is second?
- *Explanation:* All three are asked in parallel and the coordinator stops waiting at the W-th reply, the 2nd fastest: 8 ms (B). 3 ms (A) is W = 1, done after the first copy. 120 ms (C) is W = 3, waiting for the slowest copy, which is why W = N inherits the worst copy's tail. 131 ms (D) adds the replies one after another, but they travel at the same time.

**`f11-kv-store-101-q3` (scenario).** Asha's cart holds `[pen]`. Her phone adds `notebook` and her laptop adds `mug` within the same 20 ms; both read `[pen]` first and write the whole cart back. The store uses last-write-wins with N = 3, W = 2, R = 2. What does she see next?
- A. `[pen, notebook, mug]`: R + W > N guarantees both writes are kept.
- B. A cart with only one of the two new items, and no error anywhere. **(correct)**
- C. An error on the second write, so she can retry it.
- D. `[pen]`: the store rejects both writes because they clash.
- *Hint:* Each device wrote a whole cart based on the same old value. What does last-write-wins do with two such versions?
- *Explanation:* Both writes succeed with 2 acks each, then last-write-wins keeps the version with the larger timestamp and drops the other with no error, so one add is silently lost (B); with clocks that disagree it can even be the later click (F16). R + W > N (A) makes reads see the newest write; it doesn't merge two writers' versions. Last-write-wins never reports the clash (C), which is exactly the danger. No store here rejects both (D); keeping both versions as siblings and merging in the app is the fix that would give `[pen, notebook, mug]`.

**`f11-kv-store-101-q4` (scenario).** A Cassandra-style store keeps tombstones for 10 days, then purges them. Node C goes down for 12 days. While it is down, a user deletes her old cart; the delete reaches A and B. C then rejoins. What is the risk?
- A. None: R + W > N always hides C's old copy.
- B. The deleted cart can come back, because A and B purged the tombstone and C's old copy now looks like the newest version. **(correct)**
- C. C refuses to start until someone deletes the cart again.
- D. The cart is deleted on C automatically the moment it rejoins.
- *Hint:* What did A and B have that told a read "this was deleted", and is it still there after day 10?
- *Explanation:* The tombstone is what makes "deleted" win over the old value; after the 10-day purge A and B have nothing for that key, so C's old cart is the only version and repair copies it back (B). Quorum overlap (A) compares versions, and the deletion marker is gone, so there is nothing newer to win. Nothing stops C from starting (C); the safe practice is to rebuild a node that was down longer than the grace period instead of letting it rejoin. Nothing on A or B remembers the delete anymore (D), so nothing can remove it from C.

### Mini-design prompt (`defend`-style, id `f11-kv-store-101-design`)

**Prompt.** "CampusCart" stores login sessions and shopping carts for a campus store. It has 10,000 users today and plans for **1,000,000**. Put both in a distributed key-value store: choose N, W, R, the conflict rule for each kind of value, TTLs and the node count, and say what happens when one node dies and which updates last-write-wins would silently lose. Show the arithmetic.

**Numbers (indicative).** Session value 1 KB, cart value 2 KB, one of each per user. Per user per day: 50 gets (every request reads the session) and 10 puts (8 cart changes, 2 session writes). Peak = 10× the daily average. One node handles 10,000 copy reads or writes per second; keep each node under 50% busy. 0.1% of cart puts land within 100 ms of another put to the same cart from a different device. Three zones, about 1–2 ms apart.

**Walkthrough answer.**
1. **Size.** 1,000,000 × (1 + 2) KB = **3 GB** of values, × 3 copies = **9 GB**. At 10,000 users: 30 MB × 3 = **90 MB**. Size never forces many machines; the reasons for a distributed store are staying writable when a node dies and the growth in traffic.
2. **Traffic at 1M.** Gets: 1,000,000 × 50 = 50,000,000/day ÷ 86,400 ≈ 579/s, peak ≈ **5,787/s**. Puts: 10,000,000/day ≈ 116/s, peak ≈ **1,157/s**. At 10,000 users: peak ≈ 58 gets/s and 12 puts/s.
3. **N, W, R.** N = 3, one copy per zone. W = 2, R = 2: R + W = 4 > 3, so a user who just logged in never reads a copy without the session (with W = 1, R = 1 that happens in 6 of 9 pairs: a "logged out" bounce), and one node down still leaves 2 copies. Not W = 3: one dead node would block every login and every cart change.
4. **Node count.** Copy operations at peak: reads ask R = 2 copies, 2 × 5,787 = 11,574/s; writes go to all 3 copies, 3 × 1,157 = 3,471/s; total ≈ **15,045/s**. Budget 50% of 10,000 = 5,000 per node → at least 15,045 ÷ 5,000 ≈ 3.01 → 4 nodes. Choose **6** (2 per zone): 15,045 ÷ 6 ≈ **2,508/s** each (25%); with one dead, ÷ 5 ≈ **3,009/s** (30%). At 10,000 users, 3 nodes (one per zone) are plenty, or a managed store.
5. **One node dies.** Every key it held still has 2 live copies, so W = 2 and R = 2 succeed; those requests now wait for both remaining copies, including the slower one. A stand-in keeps hints of missed writes (hinted handoff); when the node returns, hints, read repair and a background comparison bring it up to date. If it stays down past the tombstone grace period (10 days), rebuild it instead of letting it rejoin.
6. **Conflicts.** Sessions: key = a random session id, written by one device, so clashes can't happen: last-write-wins is fine. Carts: 8,000,000 cart puts/day × 0.1% = **8,000** puts in clashing pairs = **4,000 pairs/day**; last-write-wins silently drops one put per pair: **4,000 lost cart changes per day** (40/day at 10,000 users). Use keep-both (siblings) and merge in the app by union, recording removals as "removed" markers so a merge doesn't bring a deleted item back.
7. **TTL and deletes.** Sessions: TTL 24 h, reset on each use, so logouts by expiry need no delete calls. Carts: TTL 30 days since the last change. Checkout deletes the cart, which writes a tombstone kept for the grace period, so there are no surprise resurrections from a copy that was briefly down.

**Self-check rubric.**
- You did the size and traffic arithmetic at both 10,000 and 1,000,000 users and said that availability, not data size, is the reason to distribute.
- You chose W and R with R + W > N and checked that both still work with one node down, and you rejected W = N with the reason.
- You sized nodes from copy operations (R copies per read, N copies per write) with headroom, and checked the load after losing a node.
- You separated single-writer values (sessions: last-write-wins is fine) from multi-device values (carts: keep both and merge), with the count of lost updates.
- You set TTLs and said why deletes are tombstones and what the grace period means for a node that was down.

### Glossary (10 terms; every `<Term>` used in the chapter appears here)

| Term | Plain-English definition |
|---|---|
| Replication factor | How many nodes keep a copy of each key, written N (3 in this chapter). |
| Preference list | The N distinct nodes that hold a key: start at the key's ring position and take the first N different machines clockwise (`cart:asha` → A, B, C). |
| Coordinator | Whichever node receives a request; it finds the key's preference list, sends the request to those copies and counts the replies (the same job as F10's routing layer). |
| Leaderless replication | Copying data with no leader: the coordinator writes to every copy directly, and any copy can take writes. |
| Quorum | The number of copies that must reply before a write counts as saved (W) or a read returns (R); R + W > N makes every read overlap the latest write. |
| Eventual consistency | The promise that copies end up agreeing once a write has reached all of them, while a read in the meantime may return an older value. |
| Last-write-wins | Settling two clashing writes by keeping the one with the larger timestamp and silently dropping the other. |
| Siblings | Clashing versions of one key that the store keeps side by side and returns together so the app can merge them. |
| Read repair | Fixing a stale copy during a read: the coordinator sees an older answer and writes the newest version back to that copy. |
| Tombstone | A "deleted at time t" marker written in place of a value, so a copy that missed the delete can't bring the old value back; purged after a grace period. |

---

## Open questions

1. **Two views of replica speed.** Latency uses each copy's typical reply time (A 2, B 5, C 40 ms), so the W fastest are always the same copies; staleness counts every (write set, read set) pair as equally likely, on the stated grounds that which copies answer first varies per request. With fixed speeds and send-to-all, a read right after a write would never be stale; the sandbox description must state the assumption. A time-based model (copies applying writes at different moments) would need a fifth control.
2. **N fixed at 3.** No N slider: with N = 3 every case fits a 3 × 3 overlap grid and the enumeration table above. N = 5 (R + W > 5, e.g. 3 + 3) is left to `ddia-06-replication` / M02.
3. **Strict quorum only.** Down copies simply reduce `m`; writes to a stand-in node (sloppy quorum with hinted handoff) and a write that fails with fewer than W acks but still lands on some copies are explained in events and card 7, not modelled.
4. **Analogy reuse.** F05's analogy already used a coat check for key-value stores; this chapter extends it deliberately ("F05's coat check, now with three attendants"), as assigned by the batch contract. If that reads as a repeat, a fallback is a club's sign-in book kept by three volunteers.
5. **Reads pick the newest by timestamp.** Learn and the sandbox compare versions by timestamp (LWW at read time); vector clocks are named only. Under `Keep both`, a read returns both siblings; the merge is shown as the app's job.
6. **Tool facts from memory.** DynamoDB's 2× cost for strongly consistent reads and last-writer-wins in global tables, Cassandra's 10-day `gc_grace_seconds`, Riak's 2017 company closure, etcd's few-GB guidance, FoundationDB's 5 s / 100 KB limits and Redis Cluster's async replication are indicative and were not checked against current docs.
7. **Batch boundaries.** Sessions and carts are stored here as the source of truth, not as a cache (F12). Clock skew appears only as "the laptop's node clock runs 50 ms slow, see F16". Raft appears only in the etcd row and "When not to use it" (F24). Storage engines (F22) are not mentioned.
