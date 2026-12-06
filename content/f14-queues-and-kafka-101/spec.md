---
slug: f14-queues-and-kafka-101
id: F14
title: "Queues & Kafka 101"
phase: 1
bridges_to: mastery-05-logs-and-queues
---

# F14: Queues & Kafka 101

Summary line for the chapter header: *Put a broker between the code that sends work and the code that does it, see how a queue differs from a log like Kafka, and do the arithmetic for partitions, consumer lag and the duplicates a crash leaves behind.*

All consumer speeds, commit intervals, message sizes and retention periods are **indicative** toy constants (stated in Tab 2), chosen so the arithmetic is easy to check by hand. Real brokers vary widely.

**Batch scope.** F14 owns producer / broker / consumer and why you decouple them (absorb bursts; the producer doesn't wait), the classic queue (a message is deleted once acknowledged; competing consumers) vs the log (Kafka: append-only, kept for a retention period, each consumer group keeps its own offset, so many readers and replay), partitions as the unit of parallelism and ordering (order only within a partition; key → partition so one key's events stay in order), consumer groups (at most one consumer per partition in a group), consumer lag and backlog arithmetic (backlog grows by (in − out) × t; time to drain), delivery guarantees at intuition level (at-most-once vs at-least-once as commit timing; idempotent consumers as the fix; exactly-once **named only**), dead-letter queues for poison messages, and retention sizing. It does **not** re-teach threads, async I/O or what a background worker is (F06: referenced), hash partitioning mechanics (F10: one line, "key → partition is F10's `hash(key) mod N`"), notification delivery (F15), message ids or clock ordering (F16: "assume each message has a unique id, see F16"), windows, joins or stream-processing state (F28), or Kafka internals and Mastery depth (M05): in-sync replicas, leader election, `acks`, transactions, log compaction and rebalancing protocols are named at most. F13's fan-out worker is cited as one user of a queue.

### Terms used (wrap the first use in `<Term>`; all 10 are in the glossary)

Producer · Message broker · Message queue · Log · Offset · Partition · Consumer group · Consumer lag · At-least-once delivery · Dead-letter queue

"Consumer", "acknowledge (ack)", "commit", "retention", "replay", "backlog", "competing consumers", "at-most-once", "exactly-once", "poison message" and "rebalance" are explained inline in plain words, not wrapped in `<Term>`, to keep distinct Terms at 10. "Background worker" and "idempotent" (F06, F02), "hash(key) mod N" and "hot key" (F10), "replica" (F09) and "peak factor" (F08) are earlier chapters' terms and are used unwrapped with a pointer. "Partition" here is a slice of a message stream; the partition card says it is the same idea as F10's shard, applied to messages.

### Toy dataset (used across Learn)

A campus bakery app. Topic `orders` has **2 partitions**, P0 and P1. The message key is the customer, and the partition is F10's `hash(key) mod 2` (here: Ana → P0, Ben and Chen → P1). Each message has a unique id (see F16). Messages are kept for **7 days**.

| Order | Customer | Partition | Offset in that partition |
|---|---|---|---|
| o1 | Ana | P0 | 0 |
| o2 | Ben | P1 | 0 |
| o3 | Ana | P0 | 1 |
| o4 | Chen | P1 | 1 |
| o5 | Ben | P1 | 2 |
| o6 | Ana | P0 | 2 |

Two consumer groups read the topic: `kitchen` (consumers K1 owns P0, K2 owns P1) and `receipts` (one consumer R1 owns both). Before o5 arrives, `kitchen`'s bookmark on P1 is **2** (it has done offsets 0 and 1) and `receipts`' bookmark on P1 is **1**.

---

## Tab 1: Learn

### Before You Start

1. From F06: a background worker picks up a slow job after the user already has a reply, jobs can be retried, and a retried job must be idempotent (safe to run twice).
2. From F10: `hash(key) mod N` sends every row with the same key to the same shard, and changing N moves most keys.
3. From F08: rates times time give counts (150 messages/s × 300 s = 45,000 messages), and a day is 86,400 s.

### Everyday Analogy

At a busy bakery the counter writes each order on the next numbered line of an order book and goes straight back to serving, so the queue at the counter keeps moving even when the ovens are full. The book is split into stacks of pages, each baker owns a stack and keeps a bookmark at the last order they finished, and the book is kept for a week, so the cake decorators can read the very same orders later with their own bookmark. If a baker drops out mid-cake, the next baker starts from that bookmark and may bake the last cake twice. The analogy breaks down on speed and size: a broker writes hundreds of thousands of lines a second, and a week of them can fill many disks.

### Why This Exists

**Problem.** When the code that receives work calls the code that does it directly, the sender waits, and a lunch-rush burst of 300 orders/s into a kitchen that handles 200/s turns 100 orders a second into errors. If the kitchen is down, every order fails.

**Fix.** Put a message broker in between. The sender writes a message and gets "saved" in milliseconds; consumers read at their own pace, and the backlog waits safely on disk. A log like Kafka also keeps every message for days, so several teams can read the same orders independently and re-read them.

**When not to use it.** If the caller needs the answer right now ("is this seat free?"), a queue only adds delay. At 10,000 users a jobs table (F06) is often enough, and a broker is one more system to run and watch.

*(≈ 140 words.)*

### Follow One Request (StepTrace)

Toy setup: the bakery dataset. Ben places order **o5**.

| # | label | detail |
|---|---|---|
| 1 | Producer appends | The order service sends o5 with key `Ben`: `hash(Ben) mod 2 = 1` → **P1**. The broker appends it at offset **2** and says "saved" in about 2 ms (indicative). Ben sees "Order placed" without waiting for any baker. |
| 2 | Broker keeps it | P1 now holds offsets **0, 1, 2** (o2, o4, o5). Nothing is deleted when someone reads it; all three stay for 7 days. |
| 3 | Kitchen reads | K2 owns P1 in group `kitchen`; its bookmark is **2**, so it reads offset 2 (o5), bakes it, then commits bookmark **3**. |
| 4 | Receipts reads too | R1's bookmark on P1 is still **1**: it is 3 − 1 = **2** messages behind. It sends o4's receipt, then o5's. The kitchen's bookmark doesn't move R1's. |
| 5 | The price | If K2 crashes after baking o5 but before committing 3, its replacement starts from bookmark **2** and bakes o5 a **second** time, unless the consumer first checks "is o5 already baked?" |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **Producer, broker, consumer: why decouple**
   - *definition:* A <Term def="The program that sends messages to the broker, such as the order service writing 'order o5 placed'. The program that reads them is the consumer.">producer</Term> writes messages; a <Term def="A server that stores messages from producers and hands them to consumers later, so neither side has to wait for the other or even be running at the same time.">message broker</Term> stores them; a consumer reads them later and does the work. The producer only waits for "saved", never for the work itself. F06's background worker reading a jobs table is the home-made version of this.
   - *example:* Lunch rush: 300 orders/s for 60 s; the kitchen handles 200/s. Called directly, (300 − 200) × 60 = **6,000** orders fail. Through a broker, the same 6,000 wait in line; when orders drop to 50/s they drain at 200 − 50 = 150/s, in 6,000 ÷ 150 = **40 s**.
   - *gotcha:* A broker absorbs bursts; it doesn't add capacity. If messages arrive faster than consumers finish *on average*, the backlog grows forever. And "saved" is not "done": the user's order is accepted before anyone has baked it.

2. **The classic queue: done means deleted**
   - *definition:* In a <Term def="A broker that hands each message to one consumer and deletes it once that consumer acknowledges it, so workers share the work and nothing can be re-read.">message queue</Term> (RabbitMQ, Amazon SQS) each message goes to one consumer; when that consumer acknowledges it ("ack": "I'm done"), the broker deletes it. Several consumers on one queue split the work between them, called competing consumers.
   - *example:* 6 orders, 3 workers at the same speed: each takes **2**, acks them, and the queue is empty (**0** messages). An analytics job that starts now finds nothing to read. If worker 2 dies holding o4 without acking, the broker hands o4 to another worker after a timeout.
   - *gotcha:* No replay: a second team needs its own copy of every message (its own queue). And with competing consumers there is no order: o3 can finish before o1 if o1's worker is slower.

3. **The log: append, keep, bookmark**
   - *definition:* A <Term def="An append-only, numbered list of messages that the broker keeps for a retention period (say 7 days) whether or not anyone has read them; Kafka works this way. Not the same as an app's text log file.">log</Term> (Kafka) only ever appends to the end, numbers each message, and keeps it for a retention period whether or not it has been read. Each reader keeps an <Term def="The position number of a message in a partition (0, 1, 2, …). A consumer group's committed offset is its bookmark: the next message it will read.">offset</Term>, its bookmark: the number of the next message it will read. Reading means moving the bookmark, not deleting.
   - *example:* P1 holds offsets 0–2. Kitchen's bookmark is 3, receipts' is 1: same messages, two positions. Retention sizing: 100 messages/s × 1 KB = 100 KB/s × 86,400 s = **8.64 GB/day**; 7 days = **60.48 GB** (before F09-style copies, usually 3).
   - *gotcha:* Retention is a deadline, not just a disk bill. A consumer that is stopped for longer than 7 days comes back to find its unread messages already deleted.

4. **Partitions: parallelism and order**
   - *definition:* A topic is split into <Term def="One slice of a topic: its own append-only log with its own offsets. Messages with the same key go to the same partition, so order is kept within a partition but not across partitions.">partitions</Term>, each its own log with its own offsets: the same idea as F10's shard, applied to a stream of messages. A message's key picks its partition with F10's `hash(key) mod N`, so every message with the same key lands in the same partition, in the order it was sent.
   - *example:* Key = customer: Ana's o1, o3, o6 sit in P0 at offsets 0, 1, 2 and are always baked in that order. With no key (spread round-robin), o3 could land in P1 and be baked before o1. Across P0 and P1 there is no order at all: o2 (P1, offset 0) may be baked after o6 (P0, offset 2).
   - *gotcha:* Choose the count with headroom up front. Going from 4 to 5 partitions re-maps most keys (F10's mod-N trap), so for a while one customer's new messages and old messages sit in different partitions and can be read out of order.

5. **Consumer groups: one reader per partition**
   - *definition:* A <Term def="A set of consumers that share one topic's partitions, each partition read by at most one consumer in the group. Every group gets every message and keeps its own offsets.">consumer group</Term> is a team of consumers sharing a topic. Each partition is read by **at most one** consumer in the group, so its order is kept. Different groups each get every message, with their own bookmarks.
   - *example:* 4 partitions and 6 consumers in `kitchen`: **4** work and **2** sit idle. With 3 consumers, one owns 2 partitions and does twice the others' share. Group `receipts` also reads all 4 partitions; it doesn't take anything away from `kitchen`.
   - *gotcha:* A group's parallelism is capped by the partition count. More consumers than partitions is wasted money; when a consumer joins or leaves, partitions are handed around again (a rebalance) and reading pauses briefly.

6. **Consumer lag: the backlog arithmetic**
   - *definition:* <Term def="How far a consumer group is behind the newest message: newest offset minus committed offset, summed over partitions. It grows by (arrival rate − drain rate) every second.">Consumer lag</Term> is how far a group is behind: newest offset − its committed offset. It grows by **(in − out)** every second, and shrinks by **(out − in)** once arrivals slow down.
   - *example:* In 450 messages/s, out 300/s for a 5-minute rush: (450 − 300) × 300 s = **45,000** behind. Afterwards arrivals drop to 60/s, so it drains at 300 − 60 = 240/s: 45,000 ÷ 240 = **187.5 s**.
   - *gotcha:* A count alone doesn't say how late you are: 45,000 is 2.5 minutes at 300/s but 12.5 hours at 1/s. Watch how old the oldest unread message is, and whether lag is still rising.

7. **Delivery guarantees: commit timing**
   - *definition:* A consumer processes messages, then commits its offset every few seconds. Commit **after** processing and a crash redoes the uncommitted messages: <Term def="Every message is processed one or more times: the consumer commits its offset after doing the work, so a crash before the commit means some messages are processed again.">at-least-once delivery</Term>. Commit **before** and a crash skips them: at-most-once, which loses work silently. "Exactly-once" exists only with extra machinery (M05 and later).
   - *example:* A consumer does 75 messages/s and commits every 5 s. It crashes just before a commit: 75 × 5 = **375** messages were done but not committed. At-least-once: the replacement redoes all **375** (duplicates). At-most-once: those 375 were committed before processing and are **lost**.
   - *gotcha:* You can't avoid the duplicates, so make them harmless. Give each message a unique id (F16) and make the consumer idempotent (F02, F06): `INSERT INTO processed(msg_id) …` with a unique constraint, and skip the message if the insert fails; or `UPDATE orders SET status = 'baked' WHERE id = 'o5' AND status = 'paid'`, which changes **0** rows the second time.

8. **Poison messages and the dead-letter queue**
   - *definition:* A poison message fails every time it is processed (a missing field, a price of `"abc"`). Retrying it forever blocks its partition, because the bookmark can't move past it. A <Term def="A separate queue where messages that keep failing are parked after a few tries, so the rest of the stream keeps flowing and a person can inspect them later.">dead-letter queue</Term> (DLQ) is where you park it after a few tries, then commit and move on.
   - *example:* P1 gets 75 messages/s. A poison message at the front, retried for 10 minutes: 75 × 600 = **45,000** messages stuck behind it in P1, while P0 is fine. With "3 tries, then DLQ" (indicative) the stall lasts seconds and **1** message waits for a human.
   - *gotcha:* Only park messages that will *never* succeed. If the database is down, every message fails, and a DLQ rule would dump the whole stream there: retry those with growing pauses instead. A DLQ nobody watches is data loss with extra steps.

### Common Beginner Myths

- **Myth: "Adding a queue makes the system faster."** It makes the *producer's* reply faster; the work still takes as long. If 450 messages/s arrive and consumers finish 300/s, the backlog grows by 150/s: 540,000 messages after one hour.
- **Myth: "Lag is growing, so add more consumers."** Only up to the partition count. With 3 partitions, consumers 4, 5 and 6 sit idle and the lag keeps growing at the same rate (Play: Too many bakers).
- **Myth: "Kafka processes each message exactly once."** By default consumers commit every few seconds after processing, so a crash redoes everything since the last commit: 375 messages in the toy example. Assume duplicates and make consumers idempotent.
- **Myth: "Kafka keeps all my messages in order."** Only inside one partition. Two messages with different keys can be read in either order, so put everything that must stay in order under one key.

---

## Tab 2: Play

### Concept: "Lunch rush at the order book"

You set how many order messages arrive per second during a 5-minute lunch rush, how many partitions the topic has, how many consumers are in the `kitchen` group, and whether one consumer crashes. The sandbox shows which consumers own which partitions, how fast the group drains, how far behind it falls, how long it takes to catch up after the rush, and how many messages get processed twice after a crash.

The sandbox (plain divs + SVG) shows:
- **Pipeline strip:** producer → topic box with P partition lanes → consumer boxes. Each lane is drawn into the consumer that owns it (`sky` lines); idle consumers are `zinc` and labelled `idle`; a consumer whose load exceeds 100/s is `rose`. Each lane is labelled with its rate `{in ÷ P}/s`.
- **Per-consumer bars:** one bar per active consumer, height = load (msg/s) against a dashed line at the 100/s capacity; the part above the line is `rose` and labelled `+{excess}/s behind`.
- **Crash marker** (when the toggle is on): consumer 1 is struck through with an `amber` "redoes {dupes}" badge.
- **Metrics row** (6, below) and **Events** (one line per notable thing, saying what happened and why).

One idea: **a group drains at most one consumer per partition, so lag grows by (in − out) every second, and a crash redoes everything since the last commit.**

### Fixed workload (stated in the sandbox description; all indicative)

- The `orders` topic gets **in** messages/s for a **300 s** lunch rush, then **60** messages/s afterwards.
- Keys are spread evenly, so each partition gets exactly **in ÷ P** messages/s.
- Each consumer handles **100 messages/s** (10 ms per message, one at a time).
- Partitions are handed out like Kafka's default: as evenly as possible by count, never by load. With A active consumers, `P mod A` of them own one extra partition.
- Consumers commit their offset every **5 s**, after processing (at-least-once).
- The crash (when on): consumer 1, which owns the most partitions, crashes at the end of the rush just before its next commit (the worst case). A replacement restarts from its last committed offset.
- The sandbox starts with no backlog.

### Controls (4)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Incoming messages/s | Slider | 0 to 1,000, step 50 | 200 | Orders per second arriving during the 5-minute lunch rush. |
| Partitions (P) | Slider | 1 to 12, step 1 | 4 | Slices of the topic; each is read by at most one consumer in the group. |
| Consumers in the group (C) | Slider | 1 to 12, step 1 | 4 | Kitchen consumers sharing the partitions; each handles 100 messages/s. |
| A consumer crashes | Toggle | on / off | off | Consumer 1 dies just before committing; its replacement redoes everything since the last commit. |

### Model (pure `simulate()`, no randomness)

Constants (all **indicative**):

```
CAP       = 100     // messages/s one consumer handles (10 ms each)
RUSH_S    = 300     // length of the lunch rush, seconds
QUIET     = 60      // messages/s after the rush
COMMIT_S  = 5       // seconds between offset commits
```

Derived inputs:

```
IN  = clamp(round(in / 50) × 50, 0, 1000)
P   = clamp(round(p), 1, 12)
C   = clamp(round(c), 1, 12)
crash = boolean
```

**1. Who owns what**

```
A     = min(C, P)                  // active consumers, 1..12
idle  = C − A
r     = P mod A
kHi   = ceil(P / A)                // partitions owned by the busiest consumers
nHi   = r == 0 ? A : r             // how many consumers own kHi
kLo   = floor(P / A)
nLo   = A − nHi                    // 0 when P divides evenly
```

**2. Load and drain during the rush**

```
loadHi    = IN × kHi / P           // msg/s arriving for one busiest consumer
loadLo    = IN × kLo / P
capacity  = A × CAP
out       = nHi × min(loadHi, CAP) + nLo × min(loadLo, CAP)   // what the group actually finishes
lagGrowth = IN − out               // ≥ 0 by construction
behind    = lagGrowth > 0
busyUtil  = loadHi / CAP           // busiest consumer
```

**3. Backlog and time to drain**

```
bHi     = max(0, loadHi − CAP) × RUSH_S     // backlog on one busiest consumer
bLo     = max(0, loadLo − CAP) × RUSH_S
backlog = nHi × bHi + nLo × bLo             // = lagGrowth × RUSH_S
dHi     = CAP − QUIET × kHi / P             // drain speed after the rush, ≥ 40
dLo     = CAP − QUIET × kLo / P
drainS  = max( bHi > 0 ? bHi / dHi : 0,  (nLo > 0 && bLo > 0) ? bLo / dLo : 0 )
```

When P divides evenly by A, this equals the whole-group formula `backlog ÷ (out − QUIET)`; when it doesn't, the busiest consumers finish last.

**4. Duplicates after a crash**

```
dupes = crash ? min(loadHi, CAP) × COMMIT_S : 0    // processed since the last commit, redone by the replacement
```

**Clamps and guards:**
- `P ≥ 1` and `A ≥ 1`, so `P / A`, `IN / P` and `P mod A` are safe. `QUIET × k / P ≤ 60` because `k ≤ P`, so `dHi, dLo ≥ 40`: time to drain is always finite.
- Largest values: `lagGrowth` 900/s and `backlog` 270,000 (IN 1,000, P 1); `drainS` = 270,000 ÷ 40 = **6,750 s** (112.5 min); `busyUtil` 1,000%; `dupes` 500.
- Every displayed number passes `finite()`. Rates and counts show as whole numbers with commas when integral, otherwise 1 decimal (`112.5/s`); utilisation as a whole percent; time to drain in seconds with 1 decimal dropped when `.0` (`187.5 s`), plus minutes when ≥ 600 s (`6,750 s · 112.5 min`).
- **Saturation:** if `loadHi > CAP`, the busiest-consumer metric reads `{loadHi}/s of 100 · falling behind (saturated)` instead of a utilisation above 100%, and lag growth reads `+{lagGrowth}/s · falling behind`.
- `IN = 0`: everything is 0; dupes 0.

### Metrics row (6)

| Metric | Value | Tone |
|---|---|---|
| Drain rate | `{out} of {capacity} msg/s · {idle} idle` with hint "{A} active = min({C} consumers, {P} partitions)" | ok when idle = 0, warn when idle > 0 |
| Busiest consumer | `{loadHi}/s of 100 · {busyUtil}%` or the saturated label; hint "owns {kHi} of {P} partitions" | ok ≤ 70%, warn ≤ 100%, bad saturated |
| Lag growth | `0 · keeping up` or `+{lagGrowth}/s · falling behind` | ok 0, bad > 0 |
| Backlog after the 5-min rush | `{backlog} messages` | ok 0, warn ≤ 30,000, bad above |
| Time to drain after the rush | `0 s` or `{drainS} s`; hint "arrivals drop to 60/s; busiest consumer drains at {dHi}/s" | ok 0, warn ≤ 300 s, bad above |
| Duplicates if a consumer crashes | `off` or `{dupes} redone` with hint "{min(loadHi,100)}/s × 5 s since the last commit" | neutral when off, warn when on |

### Presets (3)

Each sets all four controls.

| Name | Incoming | Partitions | Consumers | Crash |
|---|---|---|---|---|
| Too many bakers | 600 | 3 | 6 | off |
| Lunch rush | 450 | 6 | 3 | off |
| Crash before commit | 300 | 4 | 4 | on |

**1. Too many bakers**

| Quantity | Arithmetic | Value |
|---|---|---|
| Active / idle | min(6, 3) = 3; 6 − 3 | **3 active · 3 idle** |
| Ownership | 3 mod 3 = 0 → 1 partition each | kHi = 1, nHi = 3, nLo = 0 |
| Busiest consumer | 600 × 1 / 3 = 200/s > 100 | **200/s of 100 · falling behind (saturated)** |
| Drain rate | 3 × min(200, 100) | **300 of 300 msg/s · 3 idle** |
| Lag growth | 600 − 300 | **+300/s · falling behind** |
| Backlog | 3 × (200 − 100) × 300 | **90,000 messages** |
| Time to drain | dHi = 100 − 60 × 1/3 = 80; 30,000 ÷ 80 | **375 s** (bad) |
| Duplicates | crash off | **off** |

**2. Lunch rush**

| Quantity | Arithmetic | Value |
|---|---|---|
| Active / idle | min(3, 6) = 3 | **3 active · 0 idle** |
| Ownership | 6 mod 3 = 0 → 2 partitions each | kHi = 2, nHi = 3, nLo = 0 |
| Busiest consumer | 450 × 2 / 6 = 150/s > 100 | **150/s of 100 · falling behind (saturated)** |
| Drain rate | 3 × 100 | **300 of 300 msg/s · 0 idle** |
| Lag growth | 450 − 300 | **+150/s · falling behind** |
| Backlog | 3 × 50 × 300 | **45,000 messages** |
| Time to drain | dHi = 100 − 60 × 2/6 = 80; 15,000 ÷ 80 (check: 45,000 ÷ (300 − 60) = 187.5) | **187.5 s** (warn) |
| Duplicates | crash off | **off** |

**3. Crash before commit**

| Quantity | Arithmetic | Value |
|---|---|---|
| Active / idle | min(4, 4) = 4 | **4 active · 0 idle** |
| Busiest consumer | 300 × 1 / 4 = 75/s | **75/s of 100 · 75%** (warn) |
| Drain rate | 4 × min(75, 100) = 300 | **300 of 400 msg/s · 0 idle** |
| Lag growth | 300 − 300 | **0 · keeping up** |
| Backlog / time to drain | | **0 messages · 0 s** |
| Duplicates | 75 × 5 | **375 redone** |

Default state (no preset): 200 msg/s, 4 partitions, 4 consumers, crash off → drain **200 of 400 msg/s · 0 idle**, busiest **50/s of 100 · 50%** (ok), lag **0 · keeping up**, backlog **0**, drain **0 s**, duplicates **off**.

### Try This in 60 Seconds (3 missions)

1. Load **Too many bakers**: 3 of 6 consumers are idle and lag grows **+300/s** (90,000 behind, **375 s** to drain). Raise Consumers to 12: nothing changes except **9 idle**. Now raise Partitions to 12: all 12 consumers work at **50/s (50%)** and lag is **0**. Partitions, not consumers, set the ceiling.
2. Load **Lunch rush**: **+150/s**, 45,000 behind, **187.5 s** to drain. Set Consumers to 4: drain rises to **350/s** and the backlog falls to **30,000**, but time to drain stays **187.5 s**, because 6 partitions over 4 consumers leaves two consumers with 2 partitions at 150/s each. Set Consumers to 6: **450 of 600**, busiest **75/s (75%)**, lag **0**.
3. Load **Crash before commit**: the replacement redoes **375** messages. Set Partitions and Consumers both to 6: each consumer does 50/s, so a crash redoes **250**. Fewer, never zero: the fix is an idempotent consumer, not a luckier crash.

Arithmetic for the missions: (1) P 3, C 12: A = 3, same as the preset, idle 9. P 12, C 12: A = 12, load 600 ÷ 12 = 50/s, out 600, capacity 1,200. (2) C 4: A = 4, 6 mod 4 = 2 → nHi = 2 own 2 partitions (450 × 2/6 = 150/s), nLo = 2 own 1 (75/s); out = 2 × 100 + 2 × 75 = 350; lag 100/s; backlog 2 × 50 × 300 = 30,000; dHi = 100 − 60 × 2/6 = 80; 15,000 ÷ 80 = 187.5 s. C 6: 450 ÷ 6 = 75/s, out 450 of 600. (3) 300 ÷ 6 = 50/s × 5 s = 250.

### Explain why (events, one line each)

- `IN = 0`: "No orders are arriving: every consumer is idle and nothing can be behind."
- `idle > 0`: "{C} consumers but only {P} partitions: each partition is read by at most one consumer in a group, so {idle} consumers sit idle. Add partitions, not consumers."
- `nLo > 0` (uneven): "{P} partitions don't split evenly over {A} consumers: {nHi} own {kHi} partitions and {nLo} own {kLo}, so the busiest get {loadHi}/s while the others get {loadLo}/s."
- `behind`: "Orders arrive at {IN}/s but the group finishes {out}/s, so lag grows by {lagGrowth} every second: {backlog} messages behind after the 5-minute rush."
- `behind`, after the rush: "When arrivals drop to 60/s the busiest consumer drains its {bHi} extra messages at {dHi}/s: caught up after {drainS} s."
- Not behind, `busyUtil > 0.8`: "The busiest consumer is {busyUtil}% busy: it keeps up, but a slightly bigger rush or a slower message will start the lag growing."
- `crash` and `IN > 0`: "Consumer 1 processed {min(loadHi, 100)}/s for up to 5 s without committing. Its replacement restarts from the last commit and redoes {dupes} messages: at-least-once delivery. Make the consumer idempotent so duplicates are harmless."
- `crash` (at-most-once contrast): "Had it committed *before* processing, those {dupes} messages would be skipped instead: at-most-once loses work silently."
- `crash` and `IN = 0`: "Consumer 1 crashed, but it had processed nothing since its last commit, so nothing is redone."
- `drainS > 600`: "Catching up takes {drainS/60} minutes: if this rush happens every lunchtime and the backlog outlives your patience (or retention), you need more partitions and consumers, not a bigger queue."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. Use a queue when each message is one job for one worker and then done; use a log when several teams read the same events, or you need replay or per-key order.
2. Size partitions from peak rate ÷ one consumer's rate with headroom, key by whatever must stay in order, and never run more consumers than partitions in one group.
3. Assume every message can arrive twice: make consumers idempotent, watch lag as time behind, and park messages that always fail in a dead-letter queue.

### Mainstream tools (indicative; from memory, not verified against sources)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| Apache Kafka (oss; managed as Confluent Cloud, Amazon MSK) | The classic log: topics split into partitions, consumer groups with committed offsets, retention 7 days by default (indicative) | Many groups reading the same events, replay, per-key order, very high throughput | Brokers to run and partition counts to plan; a group's parallelism is capped by partitions; duplicates on crash unless consumers are idempotent |
| RabbitMQ (oss) | A classic message queue: producers publish to exchanges that route into queues; consumers ack each message | Flexible routing, per-message acks and retries, low latency for job-style work | Acked messages are gone (no replay in classic queues); very long backlogs make it slower (indicative) |
| Amazon SQS (managed) | A fully managed queue: a message is hidden while a consumer works on it (visibility timeout) and redelivered if not deleted | Nothing to run, scales without partitions, built-in dead-letter queue after N receives | Standard queues deliver at least once and only roughly in order (FIFO queues trade throughput for order); messages kept 4 days by default, 14 max (indicative) |
| Google Cloud Pub/Sub (managed) | A managed topic where each subscription gets its own copy of every message | Several teams reading the same events without running brokers; dead-letter topics | At-least-once by default; order only per ordering key, and only when you turn it on |
| Redis Streams (oss) | A log-like data structure inside Redis with consumer groups (`XADD`, `XREADGROUP`, `XACK`) | Small to medium streams when you already run Redis; very low latency | Lives in RAM, so you must trim it (`MAXLEN`); durability depends on Redis's persistence settings |
| Amazon Kinesis Data Streams (managed) | A managed log split into shards (its word for partitions) | Kafka-style replay and ordering without running brokers | Fixed limits per shard (about 1 MB/s or 1,000 records/s in, indicative); retention 24 h by default |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-05-logs-and-queues`

| Plain-English intuition | Mastery term |
|---|---|
| "Write the order on the next numbered line and keep the book a week" | Append-only log with retention as the replay budget (and the consumer's lag deadline) |
| "Each team keeps its own bookmark" | Per-consumer-group committed offsets; delivery semantics decided by commit timing |
| "Bakers beyond the number of page stacks stand around" | Consumer-group parallelism capped by partition count P |
| "Orders pile up faster than they're baked" | Consumer lag, read as age and trend, as the freshness target of everything downstream |
| "Baking the same cake twice must be harmless" | Idempotent consumer with a dedup key; exactly-once needs transactions (later chapters) |
| "One unreadable order blocks its whole stack" | Poison message, per-partition head-of-line blocking, DLQ with a max-retry count |

What changes at massive scale (`changes`, exactly 3):

1. Partition count is chosen from peak rate × time per message ÷ a target utilisation, with 2–4× headroom, because it can't be lowered later and raising it re-maps keys.
2. Durability becomes a per-topic setting: how many copies (F09) must confirm a write before "saved", trading lost messages against refused writes when copies fall behind.
3. Consumers joining and leaving trigger rebalances that pause partitions, so deploys, crashes and slow handlers show up as lag spikes, and lag is alerted on as age, not count.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f14-queues-and-kafka-101-`)

**`f14-queues-and-kafka-101-q1` (scenario).** A campus ordering app emits an "order placed" event. Three teams need every event: the kitchen display, email receipts, and analytics, which wants to re-run the last 3 days whenever it fixes a bug in its reports. What should carry the events?
- A. One queue that all three teams' consumers read from.
- B. A log (a Kafka topic) with 7-day retention and one consumer group per team. **(correct)**
- C. Three separate queues, with the order service writing each event to all three.
- D. The order service calls the three teams' APIs directly, one after another.
- *Hint:* Who gets a message when several consumers share one queue? And what is left in a queue after a message is acked?
- *Explanation:* A log gives each group its own bookmark over the same messages and keeps them 7 days, so analytics can move its offset back 3 days and re-read (B). One shared queue (A) makes the teams *competing* consumers: each event goes to only one of them, so the kitchen sees about a third of the orders. Three queues (C) gets every event to every team, but acked messages are deleted, so analytics can't replay, and the order service must write 3 times and handle one write failing. Direct calls (D) make every order wait for the slowest team, and if email is down, ordering fails.

**`f14-queues-and-kafka-101-q2` (scenario).** A topic has **4** partitions and receives **450** messages/s. Its group has 3 consumers, each handling 100 messages/s, and lag keeps growing. The team scales to **8** consumers. What happens?
- A. Lag stops growing: 8 × 100 = 800/s is well above 450/s.
- B. Only 4 consumers get partitions; each gets 112.5/s against a capacity of 100/s, so lag still grows by 50/s while 4 consumers sit idle. **(correct)**
- C. Each partition is shared by 2 consumers, so the group handles 800/s.
- D. Lag grows faster than before, because 8 consumers spend their time coordinating.
- *Hint:* How many consumers in one group can read a single partition?
- *Explanation:* At most one consumer per partition, so 4 of 8 work, each with 450 ÷ 4 = 112.5/s; the group finishes 4 × 100 = 400/s and lag grows by 450 − 400 = 50/s (B). The fix is more partitions, ideally chosen with headroom before you need them. A counts consumers that never receive a partition. C is how a classic queue's competing consumers work, not a log's consumer group. D is wrong: lag still shrinks from 150/s (3 consumers finished 300/s) to 50/s; the idle consumers just add nothing.

**`f14-queues-and-kafka-101-q3` (scenario).** A receipt consumer handles **20** messages/s, sends an email for each, and commits its offset every **10 s**, after processing. It crashes **8 s** after its last commit. What happens, and what is the best fix?
- A. Nothing goes wrong: Kafka delivers each message exactly once.
- B. About 160 customers get a second receipt; record each message id as sent (unique constraint) and skip ids already recorded. **(correct)**
- C. About 160 customers get a second receipt; fix it by committing the offset *before* sending each email.
- D. About 200 customers get a second receipt; committing every 1 s fixes it completely.
- *Hint:* How many emails were sent since the last commit? Where will the replacement start reading?
- *Explanation:* 20 × 8 = 160 emails were sent but not committed, so the replacement re-reads and re-sends them (B); recording the message id (F16) and skipping known ids makes the consumer idempotent, so the redo is harmless. A is wrong: commit-after-processing is at-least-once, and duplicates are normal. C swaps duplicates for loss: committed-then-crashed messages are skipped, so up to 160 customers get *no* receipt (at-most-once). D uses the full 10 s instead of the 8 s that actually passed, and committing every second only shrinks the redo to at most 20; it never reaches zero.

**`f14-queues-and-kafka-101-q4` (scenario).** One order message has the price `"abc"`. The consumer throws an error, retries it, and throws again, forever. Lag on partition 2 climbs by 75/s while the other partitions are fine. What is the best fix?
- A. Add consumers to the group so partition 2 gets more help.
- B. Catch the error and skip the message silently, committing past it.
- C. After a few tries (say 3), send it to a dead-letter queue, commit past it, and alert someone to look at the dead-letter queue. **(correct)**
- D. Increase retention to 30 days so nothing is lost while it keeps retrying.
- *Hint:* Will this message ever succeed? What is the bookmark of partition 2 waiting for?
- *Explanation:* A poison message never succeeds, and partition 2's offset can't move past it, so every message behind it waits; parking it in a DLQ unblocks the partition and keeps the bad order for a human to fix (C). A can't help: partition 2 has at most one consumer in the group, and that consumer is stuck on the same message. B unblocks the partition but loses the order with no trace. D keeps the stuck messages longer but they still aren't processed: lag keeps growing at 75/s, 6,480,000 messages a day.

### Mini-design prompt (`defend`-style, id `f14-queues-and-kafka-101-design`)

**Prompt.** "CampusEats" lets students order food from campus restaurants. It has **10,000** users today and plans for **1,000,000**. Every order produces 4 events (placed, paid, ready, picked up). Three consumers need them: the **kitchen display** (all 4 events), **email receipts** ("placed" only) and **analytics** (all events, and must be able to re-read the last week after a bug fix). Choose queue vs log, the partition key (`order_id` or `restaurant_id`) and count with headroom, how many consumers each group needs, the retention storage, and how duplicates are made harmless. Show the arithmetic, and say what happens if the email provider is down for 30 minutes at peak.

**Numbers (indicative).** 1 order per user per day. Each event is 1 KB. Lunch peak is 10× the daily average (F08). Keep events 7 days, 3 copies (F09). The biggest restaurant takes 30% of all orders. Per consumer: kitchen display 5 ms per event (200/s); analytics 1 ms per event (1,000/s); email sends 10 at a time, 100 ms each (F06's async I/O), so 100/s. Run consumers at ≤ 70% at peak.

**Walkthrough answer.**
1. **Today (10,000 users).** 10,000 orders × 4 = **40,000** events/day ÷ 86,400 ≈ 0.46/s, peak ≈ **4.6/s**; 40 MB/day. A managed service (Pub/Sub, or a small hosted Kafka) is plenty; a jobs table (F06) could carry it too, but analytics' replay need already points to a log.
2. **At 1,000,000 users.** 1,000,000 × 4 = **4,000,000** events/day ÷ 86,400 = 46.3/s average, **463/s** at peak.
3. **Queue or log.** Three groups need the same events and analytics needs a week of replay: a **log** with one consumer group per team. A queue would need three copies of every event and still couldn't replay.
4. **Partition key.** `order_id` keeps each order's 4 events in order (paid never before placed) and spreads evenly. `restaurant_id` would put the big restaurant's 30% on one partition: 0.3 × 463 = **139/s**, 69% of one kitchen consumer; at 2× growth 278/s, over the 200/s one consumer can do, and that partition can't be split across consumers. **Choose `order_id`.**
5. **Consumers per group.** Kitchen: 463 ÷ (200 × 0.7) = 3.3 → **4**. Email: "placed" is 1 in 4 → 115.7/s ÷ (100 × 0.7) = 1.65 → **2**. Analytics: 463 ÷ (1,000 × 0.7) = 0.66 → **1**.
6. **Partition count.** The biggest group needs 4; adding partitions later re-maps keys (F10), so start at **12**: kitchen can grow to 12 consumers (2,400/s, 5× today's peak) without re-partitioning. With 4 kitchen consumers each owns 3 partitions: 463 ÷ 4 = 115.7/s, **58%** busy.
7. **Retention storage.** 4,000,000 × 1 KB = **4 GB/day**; × 7 = **28 GB**; × 3 copies = **84 GB**. Small: retention is about replay time, not disk.
8. **Duplicates.** Commit after processing (at-least-once) and make each group idempotent using the unique event id (F16): the kitchen display upserts the order's status by `(order_id, event_type)`; analytics drops repeated event ids when loading; email records `receipt_sent_at` on the order and skips if set, and passes the order id to the email provider as an idempotency key (F06). Messages that fail 3 times go to a **dead-letter queue** that someone is alerted about.
9. **Email provider down 30 min at peak.** Lag grows by 115.7/s × 1,800 s = **208,333** messages, far inside 7 days of retention, and kitchen and analytics are untouched (their own offsets). When email returns, 2 consumers drain at 200 − 115.7 = 84.3/s: **2,473 s ≈ 41 min**. Scale email to 6 consumers (possible because there are 12 partitions): 600 − 115.7 = 484.3/s → **430 s ≈ 7 min**.

**Self-check rubric.**
- You chose a log because of multiple readers and replay, and said what a queue would cost.
- You picked a partition key by what must stay in order and showed the hot-restaurant arithmetic for the other key.
- You sized each group's consumers from peak ÷ per-consumer rate with headroom, and the partition count from the biggest group with room to grow.
- You computed retention storage including copies, and used lag arithmetic (in − out, then backlog ÷ (out − in)) for the outage.
- You made duplicates harmless per consumer with a concrete key and named a dead-letter queue for messages that always fail.

### Glossary (10 terms; every `<Term>` used in the chapter appears here)

| Term | Plain-English definition |
|---|---|
| Producer | The program that sends messages to the broker, such as the order service writing "order o5 placed"; the program that reads them is the consumer. |
| Message broker | A server that stores messages from producers and hands them to consumers later, so neither side has to wait for the other or even be running at the same time. |
| Message queue | A broker that hands each message to one consumer and deletes it once that consumer acknowledges it, so workers share the work and nothing can be re-read. |
| Log | An append-only, numbered list of messages that the broker keeps for a retention period (say 7 days) whether or not anyone has read them; Kafka works this way. Not the same as an app's text log file. |
| Offset | The position number of a message in a partition (0, 1, 2, …); a consumer group's committed offset is its bookmark, the next message it will read. |
| Partition | One slice of a topic: its own append-only log with its own offsets. Messages with the same key go to the same partition, so order is kept within a partition but not across partitions. |
| Consumer group | A set of consumers that share one topic's partitions, each partition read by at most one consumer in the group; every group gets every message and keeps its own offsets. |
| Consumer lag | How far a consumer group is behind the newest message: newest offset minus committed offset, summed over partitions; it grows by (arrival rate − drain rate) every second. |
| At-least-once delivery | Every message is processed one or more times: the consumer commits its offset after doing the work, so a crash before the commit means some messages are processed again. |
| Dead-letter queue | A separate queue where messages that keep failing are parked after a few tries, so the rest of the stream keeps flowing and a person can inspect them later. |

---

## Open questions

1. **Even keys, steady rates.** Every partition gets exactly `in ÷ P`, and the rush is a flat 300 s followed by a flat 60/s. Real keys are skewed (one hot partition, M05's key-skew control) and real traffic ramps. Hot keys are taught only in the mini-design (restaurant key) and by reference to F10.
2. **Assignment by count.** Partitions are handed out as evenly as possible by count (`P mod A` consumers get one extra), as Kafka's default assignors do, never by load. This is why mission 2 shows a 4th consumer not shortening the drain time; the builder should compute both classes, not `backlog ÷ (out − QUIET)`, which is only correct when P divides evenly by A.
3. **Crash model is one number.** The crash only produces `dupes = rate × 5 s` (worst case, just before a commit). It ignores the rebalance pause, the replacement's restart time and the few seconds of rework added to the backlog; those are M05 depth. Commit interval is fixed at 5 s (not a control) to stay within 4 controls.
4. **Queue vs log is not in the sandbox.** The sandbox models a log with one consumer group. Competing consumers, ack-and-delete and replay are taught in cards 2–3, q1 and the mini-design. A `Queue / Log` switch was considered but would replace the crash toggle.
5. **Per-consumer capacity is a single constant** (100 messages/s, one at a time). The mini-design uses different per-consumer rates per group to show that each group is sized separately.
6. **Tool facts from memory.** Kafka's 7-day default retention, SQS's 4-day default / 14-day max retention and visibility timeout, Kinesis's per-shard limits (≈ 1 MB/s or 1,000 records/s in) and 24 h default retention, Pub/Sub ordering keys and dead-letter topics, Redis Streams commands and RabbitMQ behaviour with long backlogs are indicative and were not checked against current docs.
7. **Cross-references.** F06 (background worker, jobs table, idempotent job, async email sending), F02 (idempotency), F08 (86,400 s, peak factor), F09 (copies), F10 (`hash(key) mod N`, mod-N re-mapping, hot key), F13 (fan-out worker as a queue user, not cited in body beyond scope note), F16 (unique message ids) are referenced, not re-taught. The analogy (bakery order book) does not repeat F01–F13's or F15/F16's. F06's bridge already named consumer lag, DLQ and idempotent consumer; this chapter is where they are taught.
