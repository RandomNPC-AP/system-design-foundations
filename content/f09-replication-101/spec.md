---
slug: f09-replication-101
id: F09
title: "Replication 101"
phase: 1
bridges_to: [ddia-05-replication, ddia-06-replication]
---

# F09: Replication 101

Summary line for the chapter header: *Keep copies of your database on other machines: one leader takes every write, followers replay it, and you choose how long a write waits and what a crash can lose.*

All numbers are **toy numbers** (1 leader, 2 followers, 10 writes per second, 100 reads per second per machine) unless stated. Anything about real products, real networks or real failover times is **indicative**.

**Batch scope.** F09 owns why we copy data, leader and followers, synchronous vs. asynchronous vs. semi-synchronous replication with write-latency arithmetic, replication lag, the read-your-own-writes and monotonic-reads anomalies and their simple fixes, failover (timeout, promotion, lost async writes = write rate × lag), split brain as a named danger, and read scaling. It does **not** teach sharding (F10), quorums or leaderless mechanics (F11 / Mastery B2), leader election algorithms or Raft (F24: fencing and consensus are only *named*), transactions or isolation (F18), caching (F12), or clocks (F16: last-write-wins is named once). Multi-leader and leaderless appear in one card as Mastery B2 teasers only.

Terms used (exactly these 10, each wrapped in `<Term>` on first use, all in the glossary): Replica · Leader · Follower · Synchronous replication · Asynchronous replication · Replication lag · Read-your-own-writes · Monotonic reads · Failover · Split brain.

---

## Tab 1: Learn

### Before You Start

1. From F03: a single point of failure, health checks ("3 missed checks in a row means down"), and keeping one spare server (N+1).
2. From F04: one SQL database on one machine, where `INSERT`/`UPDATE` are writes and `SELECT` is a read.
3. From F01 and F08: a round trip is the time for a message to go and its reply to come back; within one data centre it is about 0.5 ms, across a continent about 150 ms (F08's latency ladder, indicative).

### Everyday Analogy

The school office pins every new notice on the main board, and runners carry a copy of each one, in order, to the boards in the other buildings. Someone reading a far board may still see yesterday's notice (that delay is lag), and if the office burns down, one building's board becomes the new main board, and any notice the runners hadn't copied yet is simply gone. Only the main board may take new notices: if two boards both believe they're the main one, they start posting notices that contradict each other.

### Why This Exists

**Problem.** If your database lives on one machine, a dead disk or a crash takes every grade offline, maybe for good. One machine also caps how many reads you can answer, and users on another continent wait for a long round trip on every page.

**Fix.** Keep full copies on other machines. One machine, the leader, accepts every write and sends a log of its changes; the others, followers, replay that log in order and answer reads. If the leader dies, you promote a follower and carry on.

**When not to use it.** A class project or internal tool that can be down for an hour and restored from last night's backup. Copies don't help when *writes* are the bottleneck (that's sharding, F10), and they are not a backup: a mistaken `DELETE` reaches every copy within milliseconds.

*(≈ 130 words.)*

### Follow One Write (StepTrace)

Toy setup: 1 leader and 2 followers, **asynchronous** replication, followers apply each write **200 ms** after the leader saved it, a steady **10 writes/s** (one every 100 ms). A teacher saves a grade; the leader numbers it log entry **#501** at t = 0. Entry #500 was saved at t = −100 ms, #502 arrives at t = 100 ms.

| # | label | detail |
|---|---|---|
| 1 | Write hits the leader | `UPDATE grades SET score = 85` reaches the leader at t = 0. It saves it in 1 ms and appends it to its log as entry #501. |
| 2 | OK before any copy | Async: the leader replies "saved" at t = 1 ms without waiting. Both followers are still at #499; they will apply #501 at t = 200 ms. |
| 3 | Re-read from a follower | The teacher's page reloads at t = 100 ms and reads a follower. It has just applied #500 (saved at −100, +200 = 100) but not #501, so it still shows the old score, 70. |
| 4 | Leader crashes | At t = 150 ms the leader dies. Followers have everything up to #500. Entries #501 and #502 exist only on the dead leader: 10 writes/s × 0.2 s lag = **2 writes**. |
| 5 | Promote a follower | 3 missed heartbeats (1 s apart) = 3 s to declare it dead, plus 2 s to promote follower F1: about 5 s with no writes, 10 × 5 = **50** saves refused. F1 leads from #500; #501 and #502 are lost although both teachers were told "saved". |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **Replicas: why copy data at all**
   - *definition:* A replica is a full copy of the database on another machine. You copy for three reasons: survive a dead machine, spread reads over more machines, and put a copy near far-away users.
   - *example:* 1 machine answering 100 reads/s gets 150 reads/s: 50 reads/s fail. Two copies serving reads give 2 × 100 = 200 reads/s, each at 150 / 2 = 75 reads/s (75% busy). A student overseas reading a copy in their own region waits about 20 ms per round trip instead of about 100 ms (indicative).
   - *gotcha:* A replica is not a backup. A teacher who runs `DELETE FROM grades` by mistake has it copied to every replica within the lag (200 ms here). Keep real backups that let you go back in time.

2. **Leader and followers**
   - *definition:* One leader accepts every write and records each change, numbered, in its replication log. Each follower reads that log and replays the changes in exactly the same order. Followers refuse writes.
   - *example:* Log: #1 `score = 70`, #2 `score = 85` for the same student. A follower replaying #1 then #2 ends at 85, like the leader. Replaying #2 then #1 would end at 70: wrong. Order is why there is one log.
   - *gotcha:* Every follower replays **every** write. With 2 followers and 10 writes/s, each follower does 10 writes/s of replay work too, so adding followers never adds write capacity.

3. **Synchronous, asynchronous and semi-synchronous**
   - *definition:* Synchronous: the leader replies "saved" only after the follower confirms it has the write. Asynchronous: the leader replies at once and sends the write afterwards. Semi-synchronous: wait for **one** follower, the others stay async.
   - *example:* Leader saves in 1 ms. F1 is in another zone of the same region (2 ms round trip), F2 in another region (20 ms). Async: 1 ms. Semi-sync (wait for F1): 1 + 2 = **3 ms**. Sync to both: the leader waits for both in parallel, so for the slowest: 1 + max(2, 20) = **21 ms**, not 1 + 2 + 20. If both were 2 ms away: 1 + 2 = 3 ms.
   - *gotcha:* With sync to every follower, one dead or stuck follower stops **all** writes. That's why the common choice is semi-sync: one nearby follower always has every confirmed write, and a slow far one can't block you.

4. **Replication lag**
   - *definition:* Replication lag is how far behind the leader a follower is, in time (or in writes). Async followers always have some.
   - *example:* 10 writes/s and 200 ms lag: the follower is 10 × 0.2 = **2 writes** behind. A follower busy with a heavy report query falls 5 s behind: 10 × 5 = **50 writes** behind.
   - *gotcha:* Lag is not a fixed number. It is milliseconds on a quiet day and seconds under load or after a network hiccup (indicative), so you watch it like any other metric and alert when it grows.

5. **Read-your-own-writes**
   - *definition:* Read-your-own-writes means that after you change something, you always see your change. Reading from a lagging follower breaks it.
   - *example:* t = 0 the teacher saves 85 on the leader. t = 100 ms the page reloads from a follower that is 200 ms behind: it shows 70. The teacher thinks the save failed and types it again. Fix: for 5 s after a user writes, send that user's reads to the leader. 100 ms < 5 s, so the reload reads the leader and shows 85.
   - *gotcha:* "Recently wrote" must be remembered per user, not per server: keep the time of the user's last write in their session (F07) so their phone and laptop both read from the leader. Make the window longer than your worst normal lag.

6. **Monotonic reads**
   - *definition:* Monotonic reads means once you've seen something, a later refresh never shows an older state. Sending each request to a random follower breaks it when the followers lag by different amounts.
   - *example:* A classmate posts at t = 0. F1 lags 50 ms, F2 lags 500 ms. Refresh at t = 100 ms lands on F1: the post is there. Refresh at t = 300 ms lands on F2, which only has writes up to t = 300 − 500 = −200 ms: the post vanishes. Fix: pin each user to one follower (`user_id mod 2`), so their refreshes only move forward.
   - *gotcha:* Pinning does not give read-your-own-writes: the pinned follower can still be behind *your* write. And if the pinned follower dies, the user moves to another one and may see one step backwards.

7. **Failover**
   - *definition:* Failover is replacing a dead leader: notice it is gone (no heartbeat for a set time), promote the most up-to-date follower, and point writes at it. With async replication, writes the dead leader had confirmed but not yet sent are lost.
   - *example:* Heartbeat every 1 s, dead after 3 misses: 3 s; promotion 2 s; 5 s without writes, so at 10 writes/s, **50** writes are refused (the user sees an error and can retry). With 200 ms async lag, 10 × 0.2 = **2** writes the users were told were "saved" are gone. With a semi-sync follower promoted: **0** lost.
   - *gotcha:* A timeout can't tell "dead" from "unreachable". If the old leader is alive behind a broken network link and some clients still reach it, you have two leaders: split brain (card 8).

8. **Split brain, read scaling, and where one leader stops**
   - *definition:* Split brain is two machines both acting as leader and accepting different writes. The fix is fencing: the old leader must be cut off before the new one takes writes, with a majority vote deciding who leads (F24). Separately, followers scale reads, never writes.
   - *example:* Split brain: the old leader sets a score to 85, the new one sets it to 70; when they meet, one value must be thrown away (often by last-write-wins, F16). Scaling: 150 reads/s over 2 followers at 100 reads/s each = 75% busy; add a third: 50%. Writes: still all 10/s on one leader whatever the follower count.
   - *gotcha:* When writes outgrow one leader, or users on two continents must write locally, there are two other designs: **multi-leader** (a leader per region, and their writes can conflict) and **leaderless** (write to several copies directly, no leader). Both are Mastery B2 (`ddia-06-replication`); for scaling writes on one leader's data, see sharding (F10).

### Common Beginner Myths

- **Myth: "Replicas are my backup."** A replica copies mistakes too: a bad `DELETE` reaches every follower within the lag. Backups exist to go back in time; replicas only keep you running now.
- **Myth: "Adding followers makes the database handle more writes."** Every write still goes to the one leader, and every follower replays all of it. Followers add read capacity only.
- **Myth: "Failover is instant and loses nothing."** Detecting a dead leader and promoting a follower takes seconds (5 s in our toy: 50 refused writes), and with async replication the last `write rate × lag` confirmed writes are gone.
- **Myth: "Sync to every follower is the safe choice."** Every write waits for the slowest follower (21 ms instead of 3 ms in our toy), and one dead follower stops all writes. Waiting for one nearby follower gives the no-loss guarantee without that.

---

## Tab 2: Play

### Concept

A three-box diagram, plain divs and SVG: **Leader** (zone A), **F1** (zone B, same region, 2 ms round trip), **F2** (another region, 20 ms round trip, near overseas users), plus a **Users** box above. Leader→follower arrows are labelled with the mode and lag (`sync · waits 2 ms` in sky, `async · 200 ms behind` in amber). Read arrows go from Users to whichever nodes serve reads. When the leader crashes, its box turns grey with `down` in rose, F1 is labelled `leader (promoted)`, and a single arrow F1→F2 replaces the old ones. A fixed caption under the leader: `all 10 writes/s land here`.

One idea: **the longer a write waits for copies, the less a crash can lose and the fresher follower reads are.**

Steady-state model, pure deterministic `simulate()`, no randomness and no animation (if arrows animate, respect `prefers-reduced-motion`). The crash view shows the state *after* failover finished; the outage is reported as a metric and an event.

### Controls (4, each in `ControlField`)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Replication mode | Segmented | `Async` / `Semi-sync (1 follower)` / `Sync (all)` | `Async` | How many followers must confirm a write before the leader says "saved". |
| Replication lag | Slider | 0 to 2,000 ms, step 50 | 200 ms | How far an async follower trails the leader. |
| Read from | Segmented | `Leader` / `Any follower` / `Leader for own writes` | `Any follower` | Where reads go; the last sends your reads to the leader for 5 s after you write. |
| Leader crash | Toggle | off / on (inline label `Crash the leader`) | off | Kill the leader and promote F1. |

In `Sync (all)` mode the lag slider has no effect; its `ControlField.value` shows `n/a in Sync` (the `Slider` contract has no disabled prop).

### Model (pure `simulate()`)

```
Constants (toy; indicative where they describe the real world)
WRITE_RATE     = 10 writes/s
LOCAL_MS       = 1      // leader saves a write locally
RTT_F1         = 2      // ms, leader ↔ F1 (other zone, same region)
RTT_F2         = 20     // ms, leader ↔ F2 (other region); also F1 ↔ F2 after failover
REREAD_MS      = 100    // the user re-reads their own write 100 ms after "saved"
OWN_WINDOW_MS  = 5000   // "Leader for own writes" window (longer than the max lag, 2000)
READ_CAP       = 100    // reads/s one node can answer
READ_DEMAND    = 150    // reads/s arriving (fixed)
HEARTBEAT_S = 1, MISSES = 3  → DETECT_S = 3
PROMOTE_S   = 2              → OUTAGE_S = DETECT_S + PROMOTE_S = 5

Inputs
mode     ∈ {async, semi, sync}         (anything else → async)
L        = clamp(round(lagMs / 50) × 50, 0, 2000)
readFrom ∈ {leader, follower, own}     (anything else → follower)
crashed  : boolean

Before the crash: leader = L0, followers = [F1, F2]
  lag_F1 = (mode == async) ? L : 0       // in semi-sync F1 is the follower the leader waits for
  lag_F2 = (mode == sync)  ? 0 : L
  wait   = async: 0 | semi: RTT_F1 | sync: max(RTT_F1, RTT_F2)

After the crash (failover done): leader = F1 (always promoted: the nearest, and in semi/sync the one
                                 guaranteed to hold every confirmed write), followers = [F2]
  lag_F2 = (mode == async) ? L : 0       // in semi/sync F2 is now the follower the leader waits for
  wait   = async: 0 | semi or sync: RTT_F2

writeLatencyMs = LOCAL_MS + wait

// Acknowledged writes lost when the leader dies = writes the promoted follower F1 had not received
lostWrites     = WRITE_RATE × lag_F1(before) / 1000     // async: 10 × L / 1000; semi, sync: 0
refusedWrites  = crashed ? WRITE_RATE × OUTAGE_S : 0     // = 50

// Own re-read 100 ms after writing; requests spread evenly over the read-serving followers
staleSharePct  = readFrom == follower
                   ? 100 × count(f in followers : lag_f > REREAD_MS) / followers.length
                   : 0                                   // leader and own-window reads have lag 0

// Read capacity: who answers general reads
readNodes      = readFrom == leader ? 1 : followers.length   // own: followers answer everyone else;
                                                             // the leader's few own re-reads aren't counted
readCap        = READ_CAP × readNodes
readUtil       = READ_DEMAND / readCap
readsDropped   = max(0, READ_DEMAND − readCap)
writeCap       = 100 writes/s, leader only (constant; shown as a caption, never changes)
```

`lag_f > REREAD_MS` is strict: a follower exactly 100 ms behind has just applied the write when the re-read arrives, so it counts as fresh.

**Divisions and their guards (finite-values rule):**

| Division | Guard |
|---|---|
| `L / 1000` | constant divisor |
| `count / followers.length` | `followers.length ∈ {1, 2}`, never 0 (one follower always survives in this model) |
| `READ_DEMAND / readCap` | `readNodes ≥ 1`, so `readCap ≥ 100` |
| `lagMs / 50` | constant divisor; non-numeric input → default 200 |

Every output passes through `finite(x, 0)`. `L = 0` gives `lostWrites = 0` and `staleSharePct = 0` with no special case. `lostWrites` steps by 0.5 (L moves in 50 ms steps) and displays with at most one decimal (`2`, `2.5`), prefixed `≈` because a real rate is bursty. Read load displays as a whole percent; it can reach at most 150%, but clamp the display at `>300%` defensively.

**Saturation label:** when `readUtil > 1`, the read-load metric reads `150% (saturated)` in rose with `50 reads/s dropped`.

**Metrics row (5):**
1. Write latency (ms): emerald ≤ 3, amber above.
2. Own re-read stale (%): emerald 0%, amber 1–99%, rose 100%.
3. Acked writes lost on crash: label `If the leader died now` (neutral tone) when the toggle is off, `Lost in this crash` (rose if > 0) when on; value `≈ X writes`.
4. Writes refused during failover: `50 (5 s outage)` when crashed, otherwise `—`.
5. Read capacity: `C reads/s · U% busy`, with the saturation label above.

### Presets (3; each sets all four controls)

| Name | Mode | Lag | Read from | Leader crash |
|---|---|---|---|---|
| Fast but risky | Async | 200 ms | Any follower | off |
| Leader crash (async) | Async | 200 ms | Any follower | on |
| Safe grades | Semi-sync (1 follower) | 200 ms | Leader for own writes | off |

**Expected output (pre-computed by hand):**

| Metric | Fast but risky | Leader crash (async) | Safe grades |
|---|---|---|---|
| Leader / followers | L0 / F1, F2 | F1 (promoted) / F2 | L0 / F1, F2 |
| Lags F1 / F2 | 200 / 200 ms | — / 200 ms | 0 / 200 ms |
| Write latency | 1 + 0 = **1 ms** | 1 + 0 = **1 ms** | 1 + 2 = **3 ms** |
| Own re-read stale | both 200 > 100: 2 / 2 = **100%** | F2 200 > 100: 1 / 1 = **100%** | own reads go to leader: **0%** |
| Acked writes lost | 10 × 200 / 1000 = **≈ 2** (if it died now) | **≈ 2** lost | F1 lag 0: **0** |
| Refused during failover | — | 10 × 5 = **50** | — |
| Read capacity | 2 × 100 = 200 reads/s, 150 / 200 = **75%** | 1 × 100 = 100 reads/s, 150 / 100 = **150% (saturated)**, 50 dropped | 2 × 100 = 200 reads/s, **75%** |

### Try This in 60 Seconds (3 missions)

1. Load **Fast but risky**, then switch Mode to `Semi-sync`: write latency goes from 1 to 3 ms, writes lost if the leader died drop from ≈ 2 to 0, and stale re-reads fall from 100% to 50% because F2 still lags. Then pick `Sync (all)`: 21 ms and 0% stale, because every write now waits for far-away F2.
2. Load **Fast but risky**, then switch Read from to `Leader for own writes`: stale re-reads drop from 100% to 0% while capacity stays 200 reads/s (75%). Now pick `Leader`: capacity falls to 100 reads/s and load jumps to 150% (saturated), 50 reads/s dropped, with two followers sitting idle.
3. Load **Leader crash (async)**, then drag lag from 200 to 1,000 ms: lost writes rise from ≈ 2 to ≈ 10. Switch Mode to `Semi-sync`: lost drops to 0 and stale re-reads to 0%, but write latency after failover rises from 1 to 21 ms, because the only follower left is F2, 20 ms away.

Arithmetic for the missions: (1) semi: lag_F1 = 0, lag_F2 = 200; stale = 1 / 2 = 50%; lost = 10 × 0 = 0; sync: 1 + max(2, 20) = 21; both lags 0 → 0%. (2) own: stale 0, readNodes = 2 → 200, 150 / 200 = 75%; leader: readNodes = 1 → 100, 150 / 100 = 150%, 150 − 100 = 50. (3) 10 × 1000 / 1000 = 10; semi before crash lag_F1 = 0 → lost 0; after crash new leader F1 waits for F2: 1 + 20 = 21; lag_F2 = 0 → stale 0%; capacity still 1 × 100 = 100 (150%, saturated).

### Explain why (events, one line each; X / L filled from the model)

- Async, `L > 0`, not crashed: "Async: the leader said 'saved' after 1 ms without waiting. Followers trail by L ms, so the newest ≈ X writes exist only on the leader."
- Async, `L = 0`: "Lag 0 ms is an ideal: real async followers are always at least a little behind, so some recent writes are always at risk."
- Semi, not crashed: "Semi-sync: each write waited 2 ms for F1 to confirm, so F1 always holds every write users were told was saved. F2 still trails by L ms."
- Sync, not crashed: "Sync (all): the leader waits for both followers, so for the slowest, F2 at 20 ms: 21 ms per write. If F2 stops answering, every write stops."
- Sync, `L > 0`: "The lag slider has no effect in Sync mode: no follower is allowed to fall behind."
- `staleSharePct > 0`: "Your re-read 100 ms after saving hit a follower L ms behind, so you saw your old value: read-your-own-writes is broken."
- Read from = own: "You wrote less than 5 s ago, so your re-read went to the leader and showed your change. Everyone else still reads followers."
- Read from = follower, `lag_F1 ≠ lag_F2` (semi, `L > 0`, not crashed): "F1 is up to date but F2 trails by L ms: two refreshes landing on F1 then F2 can show a new post and then hide it (monotonic reads). Pin each user to one follower."
- Read from = follower, async, not crashed, `L > 0`: "In this model both async followers trail by the same L ms. Real followers drift apart, and then refreshes can go backwards too (card 6)."
- Read from = leader: "All reads go to the leader: both followers are idle copies, so read capacity is one node."
- `readUtil > 1`: "150 reads/s arrive but the N node(s) serving reads can answer only C: 150 − C reads/s are dropped. Followers are where read capacity comes from."
- Crashed: "The leader missed 3 heartbeats 1 s apart (3 s), then promoting F1 took 2 s: 5 s with no writes, so 10 × 5 = 50 writes were refused. Those users saw an error and can retry."
- Crashed, async, `L > 0`: "F1 was L ms behind when the leader died: ≈ X writes that users were told were saved are gone (10 writes/s × L / 1000 s)."
- Crashed, semi or sync: "F1 had confirmed every write before users got 'saved', so promoting it lost nothing."
- Crashed, semi or sync: "F2 is now the only follower and must confirm every write; it's 20 ms away, so writes take 21 ms."
- Crashed: "If the old leader comes back still believing it leads, you'd have two leaders (split brain). Real systems fence it off before the new leader takes writes (F24)."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. Start with one leader and two followers in other zones, and make one nearby follower semi-synchronous so a crash loses no confirmed write.
2. Read a user's own recent changes from the leader, pin everyone else to one follower, and alert on replication lag.
3. Followers add read capacity, never write capacity, and a copy is not a backup; automate failover only with fencing.

### Mainstream tools (indicative; from memory, not verified against sources)

F04 already listed PostgreSQL and MySQL as databases; these rows are about their replication features.

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| PostgreSQL streaming replication (oss) | Followers ("standbys") stream the leader's write-ahead log and replay it; async by default, sync per follower or "any 1 of N" | Readable followers (hot standby); one config line switches a follower to synchronous | No built-in automatic failover: you add a tool (e.g. Patroni) or a managed service; long reports on a follower can delay replay or be cancelled |
| MySQL replication, async and semi-sync (oss) | Followers ("replicas") copy the leader's binary log; a semi-sync plugin makes the leader wait for one replica to receive each write | Mature, widely hosted, easy read replicas | Semi-sync quietly falls back to async if no replica answers within a timeout (seconds, indicative), so the no-loss guarantee can vanish without an error |
| Amazon RDS Multi-AZ and read replicas (aws) | Managed MySQL / PostgreSQL: Multi-AZ keeps a synchronous standby in another zone; read replicas are separate async copies | Automatic failover to the standby in about a minute or two (indicative); read replicas in a few clicks | Two different features: the classic Multi-AZ standby serves no reads, and read replicas lag and are not failover-safe by default |
| MongoDB replica sets (oss) | A primary and secondaries that copy its operation log, with automatic election of a new primary | Failover in seconds (indicative); `writeConcern: "majority"` waits for most copies | Reading from secondaries can be stale; writes confirmed with `w: 1` can be rolled back after a failover |
| Redis replicas (oss) | In-memory store with async replicas; Sentinel (or Redis Cluster) handles failover | Very fast reads from replicas; simple setup | Always async: writes confirmed just before a failover can be lost; `WAIT` makes that less likely, not impossible |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `ddia-05-replication`

| Plain-English intuition | Mastery term |
|---|---|
| "The office board everyone copies from, in order" | Single-leader replication; the leader streams its write-ahead log (WAL) and followers replay it by log position (LSN) |
| "The runners are 200 ms behind" | Replication lag: unbounded under load or a partition, monitored in seconds and bytes |
| "Wait for one nearby copy before saying saved" | Semi-synchronous replication / quorum commit (`ANY 1`), giving RPO = 0 for an in-region failover |
| "I always see my own change; a refresh never goes backwards" | Read-your-writes (read-after-write) consistency; monotonic reads |
| "Notices lost when the office burns; time without a main board" | RPO (how much data a failover may lose) and RTO (how long writes are down) |
| "Two boards both think they're the main one" | Split brain; fencing (STONITH) and a consensus-held leader lease |

What changes at massive scale (`changes`, exactly 3):

1. Followers sit in other regions 50 to 150 ms away (indicative), so lag stretches to seconds under load and teams write down an explicit RPO and alert on lag instead of assuming "near-instant".
2. Failover is decided by a majority-backed leader lease and the old leader is fenced before the new one takes writes; one health checker on a timer is how split brain happens (`ddia-05-replication`, then F24).
3. When one leader can't take every write, or users must write locally on several continents, systems move to multi-leader or leaderless replication with conflicts and quorums: `ddia-06-replication` (Mastery B2), after F11.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f09-replication-101-`)

**`f09-replication-101-q1` (scenario).** A teacher saves a grade of 85; the page reloads 100 ms later and shows the old 70. Reads go to async followers that are usually 300 ms behind. What is the best fix?
- A. For a few seconds after a user saves, send that user's reads to the leader. **(correct)**
- B. Add a third follower so reads are spread wider.
- C. Delay the page reload by 1 second.
- D. Send each read to a different random follower.
- *Hint:* Who needs to see this change right away, and which machine is guaranteed to have it?
- *Explanation:* A: the leader has every write the moment it says "saved", and only the writer's reads move there, so followers still carry everyone else. B adds a copy that is just as far behind. C works only while lag stays under 1 s; lag grows to seconds under load, and every teacher waits longer. D changes which lagging follower answers, not whether it lags, and adds the vanishing-post problem (monotonic reads).

**`f09-replication-101-q2` (scenario).** A leader takes 50 writes/s with async replication. Its most up-to-date follower is 400 ms behind when the leader crashes, and that follower is promoted. About how many writes that users were told were saved are lost?
- A. 0: the follower is promoted, so nothing is lost.
- B. About 20. **(correct)**
- C. About 50.
- D. About 400.
- *Hint:* Lost writes = write rate × how far the promoted follower was behind (in seconds).
- *Explanation:* B: 50 writes/s × 0.4 s = 20 writes existed only on the dead leader. A would be true only if the follower had confirmed every write (synchronous or semi-synchronous). C is one full second of writes, as if the lag were 1 s. D confuses the lag in milliseconds with a count of writes.

**`f09-replication-101-q3` (scenario).** The leader saves a write locally in 1 ms. Follower F1 is 2 ms away (round trip) and F2 is 30 ms away. You switch to synchronous replication to both followers. How long does each write take now?
- A. 3 ms.
- B. 31 ms. **(correct)**
- C. 33 ms.
- D. 1 ms.
- *Hint:* The leader sends to both followers at the same time, and must hear back from both.
- *Explanation:* B: the two confirmations travel in parallel, so the write waits for the slower one: 1 + max(2, 30) = 31 ms. A is semi-sync, waiting only for F1 (1 + 2). C adds the round trips one after the other (1 + 2 + 30), which isn't how the leader waits. D is async: no waiting at all.

**`f09-replication-101-q4` (scenario).** Students say a classmate's new comment appears, disappears on refresh, then appears again. Each read goes to a randomly chosen async follower, and the followers lag by different amounts. Which fix stops this without slowing down writes?
- A. Pin each user to one follower, for example by user id. **(correct)**
- B. Send the commenter's own reads to the leader for 5 s.
- C. Add more followers.
- D. Make replication synchronous to every follower.
- *Hint:* The comment isn't the reader's own. What changes between two refreshes?
- *Explanation:* A: each refresh now hits the same follower, whose copy only moves forward, so nothing seen can disappear (monotonic reads). B fixes read-your-own-writes for the commenter, but the readers here are other students. C adds more followers with different lags, making jumps more likely. D would stop it but makes every write wait for the slowest follower and halt when one dies: it slows writes, which the question rules out.

### Mini-design prompt (`defend`-style, id `f09-replication-101-design`)

**Prompt.** Your campus grades portal serves 10,000 students and 400 teachers. At peak (results day) it gets **200 reads/s**, of which about **10 reads/s** are teachers checking pages they just edited, and **2 writes/s** (teachers saving grades). One database machine can answer **150 reads/s** (given; indicative for this app), and you want every machine at most 80% busy. The leader and followers can sit in three zones of one region, 2 ms apart (round trip). Choose sync or async replication, the number of followers, how reads are routed, and how failover works, with arithmetic.

**Requirements.** A teacher must never see a stale version of a grade they just entered. A grade a teacher was told is saved must never be lost if the leader dies. Losing any one machine must not drop reads.

**Walkthrough answer.**
1. **Writes fit one leader.** 2 writes/s is tiny for one machine, and no amount of followers changes where writes go. No sharding needed (F10).
2. **No lost grades rules out pure async.** Async loses write rate × lag: 2 × 0.5 s = 1 grade at 500 ms lag, and 2 × 10 = 20 grades if a busy follower is 10 s behind. Use **semi-sync**: the leader waits for one follower in another zone, 1 + 2 = **3 ms** per save, which no teacher notices. Not sync to all followers: one dead follower would stop all grading.
3. **Read capacity.** Budget per machine 150 × 0.8 = 120 reads/s. Students' 200 − 10 = 190 reads/s over 3 followers = 63.3 each (63.3 / 150 = 42%). Lose one: 190 / 2 = 95 each (63%), fine. With only 2 followers: 95 each normally, but losing one puts 190 on one machine, 127% of capacity and 40 reads/s dropped. So run **1 leader + 3 followers** (N+1, F03). Followers add read capacity; the leader still takes all 2 writes/s.
4. **Teachers read from the leader.** Route all teacher reads (10 reads/s) to the leader, which has every saved grade the moment it says "saved". Leader load: 2 writes/s + 10 reads/s, far below 120. That guarantees read-your-own-writes without any timing guesswork.
5. **Students are pinned.** Each student reads from follower `student_id mod 3`, so refreshes never go backwards (monotonic reads). A grade may appear for students a few hundred ms late, which is acceptable.
6. **Semi-sync detail.** Let the leader wait for whichever of two in-region followers confirms first ("any 1 of 2"), so one slow follower can't stall saves. Alert if neither is confirming, because then you are silently async.
7. **Failover.** Heartbeat every 1 s, dead after 3 misses (3 s), promote in about 2 s: about 5 s without writes, 2 × 5 = **10** saves refused. The teacher's page retries them; the save is a `PUT` of the grade, so retrying is safe (idempotent, F02). Promote the follower that confirmed the latest write: **0** saved grades lost. Teacher reads move to the new leader.
8. **No split brain, and real backups.** Use a managed failover or a majority-vote tool so the old leader is fenced off before the new one accepts saves (F24). Keep nightly backups plus archived logs: a teacher's mistaken bulk delete is copied to every follower within milliseconds.

**Self-check rubric.**
- You showed with arithmetic (write rate × lag) why async can lose grades, and picked semi-sync with its write-latency cost (3 ms).
- You explained why not sync to all followers (one dead follower stops writes).
- You sized followers from the read budget **and** checked the numbers after losing one machine.
- You routed teachers' reads to the leader (read-your-own-writes) and pinned students (monotonic reads), and said which anomaly each fixes.
- You gave failover numbers (detection + promotion time, refused writes, 0 lost), made retries safe, and named fencing against split brain.
- You said replicas are not backups.

### Glossary (10 terms; these are the only `<Term>`s used in the chapter)

| Term | Plain-English definition |
|---|---|
| Replica | A full copy of the database kept on another machine. |
| Leader | The one machine that accepts every write and sends its numbered log of changes to the others (also called the primary). |
| Follower | A machine that replays the leader's log in order to keep its copy up to date and answers reads, but refuses writes (also called a replica or secondary). |
| Synchronous replication | The leader says "saved" only after a follower confirms it has the write, so the write survives a leader crash but waits a round trip. |
| Asynchronous replication | The leader says "saved" at once and sends the write to followers afterwards: fast, but a crash loses writes not yet sent. |
| Replication lag | How far behind the leader a follower is, in time or in writes (200 ms at 10 writes/s = 2 writes behind). |
| Read-your-own-writes | The promise that after you change something, you always see your change, even if the next read hits another machine. |
| Monotonic reads | The promise that a refresh never shows you an older state than something you have already seen. |
| Failover | Replacing a dead leader: detect it with a timeout, promote a follower, and send writes to it. |
| Split brain | Two machines both acting as leader at once, each accepting writes the other doesn't know about. |

Semi-synchronous replication, replication log, heartbeat, promotion, fencing, read scaling, multi-leader and leaderless are explained inline in the cards (card titles and plain words), not wrapped in `<Term>`, to keep distinct Terms at 10.

---

## Open questions

1. **Sync follower "has" a write.** The model treats a synchronous follower as fully up to date (lag 0) the moment the leader says "saved". In real systems "confirmed" may mean received or flushed but not yet applied (PostgreSQL only guarantees visibility with `remote_apply`; MySQL semi-sync waits for receipt), so a read from it could still be a few ms stale. Kept simple on purpose.
2. **Equal async lag.** Both async followers trail by the same L, so the sandbox shows the monotonic-reads anomaly only in semi-sync (F1 at 0, F2 at L) and otherwise explains it in card 6 and an event. A second lag slider would exceed 4 controls.
3. **Semi-sync after failover.** With one follower left, the model makes the new leader wait for far-away F2 (21 ms). Real systems may instead fall back to async (MySQL after a timeout) or require "any 1 of N" with several in-region candidates, as the mini-design does.
4. **Lost writes are an average.** `write rate × lag` assumes a steady rate; bursts can lose more or fewer. Displayed with `≈`.
5. **Read model simplifications.** Read demand is fixed at 150 reads/s; the leader's replay-free write work and the own-window re-reads under `Leader for own writes` are not counted against capacity, and followers' replay work is not subtracted from their read capacity.
6. **Failover timings are toy.** 3 s detection + 2 s promotion = 5 s. Managed services commonly take 30 s to 2 min (indicative); MongoDB elections around 10 s (indicative). No external source was fetched for the tools table; all product claims are from memory and marked indicative.
7. **Bridge slugs.** `masterySlug` is `ddia-05-replication` (B1). `ddia-06-replication` (B2) appears only in the third `changes` bullet and card 8, since `BridgeCard` takes one slug. Front matter lists both, matching the roadmap row.
8. **Grades example overlap.** F07 also uses a grades example (authorization). This chapter reuses the campus-grades setting for continuity; no auth content is repeated.
