---
slug: f24-consensus-raft-101
id: F24
title: "Consensus & Raft 101"
phase: 2
bridges_to: mastery-15-consensus
---

# F24: Consensus & Raft 101

Summary line for the chapter header: *Let 3 or 5 machines decide by majority vote: one leader per numbered term, an entry counts only once more than half have it on disk, and a cut-off minority stops instead of disagreeing. Then do the arithmetic for commit time, election time and failures tolerated.*

All round-trip times, disk flush times, election timeouts and heartbeat intervals are **indicative** toy constants (stated in Tab 2), chosen so the arithmetic is easy to check by hand. Every election and commit in this chapter comes from one fixed, fully tabulated model, so every number is exact. Real clusters and networks vary widely.

**Batch scope.** F24 owns the job of consensus: several machines agree on one value or one ordered log even when some crash, so there is exactly one leader and no split brain (F09 showed the failure; this chapter is the fix). It owns the majority quorum (a cluster of 2f + 1 tolerates f failures: 3 → 1, 5 → 2; 4 tolerates only 1, so even sizes waste a node), and Raft at intuition depth: three roles (follower, candidate, leader), terms as numbered reigns, elections (a follower that hears no heartbeat within its randomized timeout, 150–300 ms, becomes a candidate, votes for itself and asks the others; a majority wins; one vote per term; randomized timeouts avoid split votes), log replication (the leader appends an entry, sends it to followers, and it is committed once a majority have stored it; commit time ≈ the majority-th fastest follower round trip + disk flush), the up-to-date log rule (intuition only), the minority side of a network split that can't elect or commit (it stops rather than diverges: the availability price), what consensus is used for (small, critical metadata such as who leads, config, locks and leases, through etcd / ZooKeeper / Consul, not bulk data), and fencing tokens in one card. It does **not** re-teach leader/follower replication or lag (F09: referenced), leaderless R / W quorums (F11: one contrast inside card 2), clock skew (F16: one pointer), distributed transactions or 2PC (F26: "2PC is not consensus, see F26"), or job-scheduler details (F25: cited for the nightly runner). Paxos, membership changes (joint consensus), log compaction and snapshots, and linearizable or lease reads (ReadIndex) are **named only** (M15).

### Terms used (wrap the first use in `<Term>`; all 10 are in the glossary)

Consensus · Majority quorum · Raft · Term · Candidate · Election timeout · Split vote · Replicated log · Committed entry · Fencing token

"Network split" (a network partition), "lease", "2f + 1", "vote round trip", "up-to-date log rule", "coordination service", "step down", "no-op" and "Paxos" are explained inline in plain words, not wrapped in `<Term>`, to keep distinct Terms at 10. "Leader", "follower", "failover" and "split brain" (F09), "heartbeat" (F09 unwrapped, F17 wrapped for presence; here it is the leader's "still here" message, same meaning), "quorum" (F11), "round trip" (F01, F08), "write-ahead log" and "flush to disk" (F18), "idempotent" (F02, F06), "conditional update" (F19), "shard" (F10) and "partition" in the Kafka sense (F14) are earlier chapters' terms and are used unwrapped with a pointer. To avoid a clash with F14's Kafka partitions, this chapter says **network split** for a network partition, and card 7 says so once.

### Toy setup (used across Learn and Play)

A coordination cluster of **5** machines, **N1 … N5**, stores small critical facts for a campus app, such as `report-runner = worker-7`. **N1** is the leader of **term 1**. The leader sends a heartbeat every **50 ms**. Every write and every vote is flushed to disk before it is acknowledged: **1 ms** (F18's flush, indicative).

Each node has a cable delay `d` to the central switch; a round trip between two nodes costs both cables: `RTT(i, j) = d_i + d_j`. Each node also has a fixed, already-drawn election timeout from the 150–300 ms range.

| Node | Cable delay d (ms) | Round trip to N1 (ms) | Election timeout (ms, fixed draw) |
|---|---|---|---|
| N1 | 1 | — | 290 |
| N2 | 1 | 2 | 210 |
| N3 | 3 | 4 | 180 |
| N4 | 5 | 6 | 240 |
| N5 | 7 | 8 | 160 |
| N6 (Play only) | 9 | 10 | 270 |
| N7 (Play only) | 11 | 12 | 255 |

Round trips from N5 (used when N5 becomes leader): N2 **8**, N3 **10**, N4 **12**, N6 **16**, N7 **18** ms. From N3: N2 **4**, N4 **8**, N5 **10** ms.

---

## Tab 1: Learn

### Before You Start

1. From F09: one leader takes every write and followers copy its log; failover waits for missed heartbeats and promotes a follower, and if the old leader was only unreachable you get two leaders (split brain).
2. From F11: a quorum is "enough copies to count", and R + W > N works because any read set and any write set share at least one copy.
3. From F08 and F18: a round trip inside one region is a few milliseconds, and a commit waits for its log record to be flushed to disk (about 1 ms, indicative).

### Everyday Analogy

A five-person club committee keeps official numbered minutes, and a decision only goes into the minutes once at least three members have written it down. There is one chair per numbered term; if the chair stops sending messages, the first member whose patience runs out calls a vote for the next term, and whoever gets three votes chairs it. Two members stuck in a broken lift can't make decisions, but the other three can, and when the two get out they copy the minutes they missed. The analogy breaks down on speed: a committee votes in days, a cluster in a fraction of a second.

### Why This Exists

**Problem.** F09's failover trusts a timer: the old leader may only be unreachable, and then two machines both accept writes (split brain). Some facts must never have two answers: which worker runs tonight's payroll, which database is the primary, who holds a lock.

**Fix.** Run 3 or 5 machines that decide by majority vote. A leader is elected for a numbered term with votes from more than half, and an entry counts only once more than half have it on disk. Two majorities always share a machine, so two leaders can never both win the same term, and nothing committed is ever lost.

**When not to use it.** Bulk user data and fast-changing counters: every write goes through one leader and waits for a majority and a disk flush. Use etcd, ZooKeeper or Consul instead of building it, and keep it for small, critical facts.

*(≈ 145 words.)*

### Follow One Request (StepTrace)

Toy setup: 5 nodes, N1 leads term 1; round trips from N1 to N2 … N5 are 2, 4, 6, 8 ms; flush 1 ms.

| # | label | detail |
|---|---|---|
| 1 | Leader appends | `report-runner = worker-7` reaches N1. It appends it as entry **#42** (term 1) to its log, flushes it (**1 ms**) and sends it to N2–N5 at the same time. |
| 2 | Followers store | Each follower flushes it and replies: N2 at 2 + 1 = **3 ms**, N3 at 4 + 1 = **5 ms**, N4 at **7 ms**, N5 at **9 ms**. |
| 3 | Majority: committed | At **5 ms** N1, N2 and N3 have it: 3 of 5, a majority. #42 is committed; N1 applies it and replies OK. It does not wait for N4 and N5. |
| 4 | Leader dies | N1 crashes right after a heartbeat. N5's timeout (**160 ms**) runs out first: it starts term **2**, votes for itself, and asks the rest. N2 (8 ms) and N3 (10 ms) vote yes: leader at 160 + 10 + 1 = **171 ms**. |
| 5 | Old leader returns | N1 restarts still saying "term 1". N5's heartbeat says "term 2", so N1 steps down to follower. #42 survived: N5 had it, and every node had to (card 6). |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **The job: agree on one answer, once**
   - *definition:* <Term def="Several machines agreeing on one value, or one ordered list of entries, so every machine ends up with the same answer even if some crash; once decided, the answer never changes.">Consensus</Term> means several machines agree on one value, or one ordered list of entries, even while some of them crash or can't be reached. Once something is decided, it stays decided.
   - *example:* F09's failover on a timer: N1 is cut off but alive, N4's timer fires, and both act as leader. N1 records `runner = worker-7`, N4 records `runner = worker-9`: two payroll runs tonight. With a majority rule, each would need 3 of 5 votes, and 3 + 3 = 6 > 5, so only one of them can get them.
   - *gotcha:* Consensus is about agreement, not speed: deciding costs at least one round trip to a majority and a disk flush. And two-phase commit (2PC), which makes several databases commit together, is not consensus: if its coordinator dies at the wrong moment everyone waits (F26).

2. **Majority quorum: 2f + 1 survives f**
   - *definition:* A <Term def="More than half of the voting machines (2 of 3, 3 of 5); any two majorities share at least one machine, so they can never decide two different things.">majority quorum</Term> is more than half of the voting machines. To keep working with f machines down you need 2f + 1 of them, because the f + 1 that are left must still be more than half.
   - *example:* 3 nodes: majority 2, tolerates **1**. 4 nodes: majority 3, tolerates **1**. 5 nodes: majority 3, tolerates **2**. 7 nodes: majority 4, tolerates **3**. The 4th node raises the majority from 2 to 3 without surviving any extra failure.
   - *gotcha:* F11's quorum is a different job: W and R copies of one key, with no leader, and two writers can still clash (siblings). A Raft majority votes for one leader per term, and that leader puts every write in one order, so two different entries can never both be committed at the same position.

3. **Raft: three roles and numbered terms**
   - *definition:* <Term def="A consensus algorithm in which a leader, elected by majority vote for a numbered term, copies a log of entries to followers and marks each entry committed once a majority have stored it.">Raft</Term> is a consensus algorithm built to be easy to understand. Every node is a follower, a candidate or the leader, and time is cut into <Term def="A numbered reign in Raft (term 1, term 2, …); each term has at most one leader, and a node that sees a higher term number steps down to follower.">terms</Term>: numbered reigns, each with at most one leader.
   - *example:* N1 leads term 1. It crashes; N5 wins term 2. N1 comes back still saying "term 1"; the first message it gets carries "term 2", so it steps down and becomes a follower. Every message carries its sender's term, so stale leaders find out the moment they talk to anyone newer.
   - *gotcha:* "At most one leader per term" is not "at most one node that *believes* it leads". A leader cut off or frozen for a few seconds still thinks it leads term 1 until it hears about term 2; card 8 shows how storage protects itself.

4. **Elections and randomized timeouts**
   - *definition:* Each follower restarts a timer on every heartbeat. If its <Term def="How long a follower waits without hearing a heartbeat before it becomes a candidate; each node picks a random value (say 150–300 ms) so they rarely time out together.">election timeout</Term> runs out, it becomes a <Term def="A follower that heard no heartbeat within its election timeout and is asking the others to vote for it as leader of a new term.">candidate</Term>: it starts a new term, votes for itself and asks the others. Each node votes at most once per term (it flushes the vote to disk), and the first candidate with a majority wins.
   - *example:* Heartbeats every 50 ms keep every timer (160–290 ms) from firing. When N1 dies, N5 (160 ms) fires 20 ms before N3 (180 ms). Its vote round takes 10 ms + 1 ms flush = 11 ms, done before N3's timer fires: leader at **171 ms**.
   - *gotcha:* If everyone had the same timeout, they would all become candidates at once and each vote for itself: a <Term def="An election where several candidates split the votes so none reaches a majority; the term ends with no leader and they retry after new random timeouts.">split vote</Term>. With all at 200 ms: 4 candidates, 1 vote each, term 2 has no leader; each waits a fresh random timeout, and N5 wins term 3 at 200 + 160 + 11 = **371 ms**. The spread between timeouts must be bigger than a vote round trip.

5. **Log replication and commit**
   - *definition:* The leader keeps a <Term def="The numbered list of entries (commands) that the leader copies to every follower in the same order, so every machine applies the same changes in the same order.">replicated log</Term>: it appends each write, flushes it, and sends it to every follower in parallel. An entry is a <Term def="A log entry stored on a majority of machines; it can never be lost or changed, and only then does the leader apply it and reply OK.">committed entry</Term> once a majority have it on disk; the leader counts itself, so it waits for the (majority − 1)-th fastest follower.
   - *example:* 5 nodes, followers 2, 4, 6, 8 ms away, flush 1 ms: wait for the **2nd** fastest, 4 + 1 = **5 ms**. 3 nodes (2, 4): the 1st fastest, 2 + 1 = **3 ms**. 7 nodes (2 … 12): the 3rd fastest, 6 + 1 = **7 ms**. Put N4 and N5 in a far region at 80 ms: still **5 ms**, because they aren't among the 2 fastest.
   - *gotcha:* The flush is on every commit: a 10 ms disk makes the 5-node commit 4 + 10 = **14 ms**. And every write passes through the one leader, so adding nodes never adds write capacity (F09's lesson, now with votes).

6. **A new leader must have every committed entry**
   - *definition:* The up-to-date log rule: a node refuses its vote to a candidate whose log is behind its own. Because a committed entry sits on a majority, and a winner needs a majority of votes, at least one voter always has it and refuses any candidate that lacks it.
   - *example:* Entry #43 reached N1, N2, N3 (committed) but not slow N4, N5 (both end at #42). N1 dies. N5 times out first (160 ms) with "my last entry is #42": N2 and N3 refuse, N4 agrees: 2 votes, not 3. N3 (has #43) times out at 180 ms, starts term 3 and gets N2, N4 and N5: leader at 180 + 8 + 1 = **189 ms**, with #43 intact.
   - *gotcha:* Only *committed* entries are protected. An entry that reached N1 and one follower before N1 died was never acknowledged, and it may be thrown away: the client saw a timeout, not OK, and retries, so writes should be idempotent (F02).

7. **A cut-off minority stops instead of disagreeing**
   - *definition:* A network split (a network partition: the network breaks into groups that can't reach each other; not F14's Kafka partitions) leaves each group counting its own nodes. Only a group with a majority can elect a leader or commit; the smaller group can do neither, so it stops.
   - *example:* 5 nodes split into N1, N2 | N3, N4, N5. N1 still thinks it leads term 1 but reaches only 2 of 5: nothing it accepts commits, and its clients time out. N3–N5 have 3 of 5 and elect N5 in 160 + 12 + 1 = **173 ms**. When the split heals, N1 sees term 2, steps down and drops its uncommitted entries.
   - *gotcha:* This is the price of never having two leaders. 4 nodes split 2 | 2: **neither** side has 3, so nothing works until the network heals. Two data centres with 3 + 2 nodes stop entirely if the 3-node site goes dark: tolerating a site loss needs a third site.

8. **What it's for, and fencing tokens**
   - *definition:* You rarely build consensus; you use a coordination service (etcd, ZooKeeper, Consul) for small, critical facts: who leads, config, locks. A lock there is a lease (it expires unless renewed). The service hands out a <Term def="A number that rises each time a lease or leadership changes hands (#34, #35); the storage remembers the highest it has seen and rejects writes carrying an older number.">fencing token</Term> with each lease, and the storage being protected rejects older tokens.
   - *example:* worker-7 holds the `report-runner` lease, token **#34**, 10 s long. It freezes for 15 s (a long garbage-collection pause). At 10 s the lease expires; worker-9 gets it with token **#35** and writes to the payroll database, which remembers 35. worker-7 wakes and writes with #34: 34 < 35, **rejected**.
   - *gotcha:* Asking "am I still the leader?" right before writing doesn't help: the freeze can fall between the check and the write. Only the storage checking the token is safe. F25 builds the job scheduler on this; clock troubles with leases are F16's and M15's.

### Common Beginner Myths

- **Myth: "Four nodes are safer than three."** Both survive only **1** failure: 4 needs a majority of 3. The 4th node makes every commit wait for one more follower (5 ms vs 3 ms in the sandbox) and lets a 2 | 2 split stop everything. Use 3, 5 or 7.
- **Myth: "Consensus keeps the system always available."** It keeps it *correct*. A group without a majority refuses to elect or commit, so a cut-off minority, or a 2 | 2 split, stops taking writes until the network heals.
- **Myth: "If Raft is so safe, store all the user data in one Raft cluster."** Every write goes through one leader and waits for a majority round trip and a flush, and coordination stores are sized for a few GB (indicative). Keep users' data in sharded (F10), replicated (F09) databases; the coordination store holds who leads them.
- **Myth: "Once a new leader is elected, the old one stops at once."** The old leader only learns it was replaced when a message with a higher term reaches it. Until then it may still act, which is why protected storage checks a fencing token.

---

## Tab 2: Play

### Concept: "Break the committee"

You pick how many nodes vote, what goes wrong, whether election timeouts are spread out or all the same, and how long a disk flush takes. The sandbox shows the majority size and how many failures it survives, who leads which term, how long a commit takes, how long writes pause for an election, and which side of a network split keeps working.

The sandbox (plain divs + SVG) shows:
- **Node ring:** n circles `N1 … Nn`, each labelled with its role and term (`leader · term 2`, `follower`, `candidate`) and its election timeout in small mono (`160 ms`). The leader is `sky`; a down node is `rose`, struck through; nodes in a group without a majority are `zinc` with the note `can't reach a majority`.
- **Replication arrows:** from the current leader to each live follower in its group, labelled `{rtt} ms`. The (Q − 1) fastest are `emerald`, labelled `counts toward majority`; the rest are `zinc`, `not waited for`.
- **Split line:** for `Network split`, a dashed `amber` line between the two groups, labelled `network split`.
- **Election strip:** a timeline from 0 (last heartbeat) to the new leader: `timeout {T} ms → vote round {rtt} + {F} ms → leader`, with a `rose` block `term 2: split vote · 200 ms wasted` in front when timeouts are all the same.
- **Metrics row** (5, below) and **Events** (one line per notable thing, saying what happened and why).

One idea: **a majority decides, so the cluster survives f of 2f + 1 failures, commits at the speed of the majority-th fastest node, and the side without a majority stops rather than disagrees.**

### Fixed model (stated in the sandbox description; all indicative)

- Nodes, cable delays, round trips and election timeouts are the toy-setup table: `RTT(i, j) = d_i + d_j`, `d = {N1: 1, N2: 1, N3: 3, N4: 5, N5: 7, N6: 9, N7: 11}`, timeouts `{N1: 290, N2: 210, N3: 180, N4: 240, N5: 160, N6: 270, N7: 255}` ms. A cluster of size n uses N1 … Nn.
- N1 leads term 1 at the start. Heartbeats every 50 ms, so no timeout fires while N1 can reach its followers.
- Every node has the same log (all entries replicated) when the failure hits, so every live node passes the up-to-date log rule (card 6 shows the case where one doesn't).
- The failure hits right after a heartbeat: time 0 = the last heartbeat every follower heard.
- **Leader crashes:** N1 is down. **Two nodes crash:** N1 and N2 are down. **Network split:** N1's group = the first ⌊n ÷ 2⌋ nodes (N1 alone for 3; N1–N2 for 4 and 5; N1–N3 for 7); the rest form the other group. Both groups stay up.
- An election: the live node in the electing group with the smallest timeout becomes candidate at its timeout, sends vote requests, and wins when (Q − 1) other nodes have replied: each reply takes the round trip plus the voter's flush. (Gaps between timeouts are at least 20 ms, larger than any vote request's one-way trip, so no second candidate starts first.)
- **Same for all (200 ms):** every live follower in the electing group times out at 200 ms and votes for itself: a split vote, term 2 has no leader. They then wait fresh random timeouts; the sandbox's fresh draw is each node's table value, counted from 200 ms, and the winner leads term 3.
- Writes paused = time from the failure to the new leader's election. The new leader's first commit is shown in Commit latency, not added to the pause.

### Controls (4, each in `ControlField`)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Cluster size (n) | Segmented | `3` / `4` / `5` / `7` | `5` | How many nodes vote; a majority is more than half of them. |
| Failure | Segmented | `None` / `Leader crashes` / `Network split` / `Two nodes crash` | `None` | What goes wrong right after a heartbeat: nothing, N1 dies, the network cuts N1's group off, or N1 and N2 die. |
| Election timeouts | Segmented | `Random spread (150–300 ms)` / `Same for all (200 ms)` | `Random spread (150–300 ms)` | How long each follower waits without a heartbeat before asking for votes. |
| Disk flush (F) | Slider | 1 to 20 ms, step 1 | 1 ms | Time to flush a log entry or a vote to disk before replying. |

`ControlField.value` shows `{n} nodes`, the failure name, `random` / `all 200 ms`, and `{F} ms`.

### Model (pure `simulate()`, no randomness)

Constants (all **indicative**):

```
D         = { N1: 1, N2: 1, N3: 3, N4: 5, N5: 7, N6: 9, N7: 11 }          // cable delay, ms
TIMEOUT   = { N1: 290, N2: 210, N3: 180, N4: 240, N5: 160, N6: 270, N7: 255 } // ms, fixed draw
SAME_MS   = 200                     // the 'Same for all' timeout
HEARTBEAT = 50                      // ms, shown in events only
SIZES     = [3, 4, 5, 7]
RTT(i, j) = D[i] + D[j]
```

Derived inputs:

```
n       = SIZES includes size ? size : 5
failure ∈ {none, crash, split, two}            // anything else → none
same    = timeouts == 'same'                    // anything else → random
F       = clamp(round(flush), 1, 20)
nodes   = [N1 … Nn]
Q       = floor(n / 2) + 1                      // majority
f       = n − Q                                 // failures tolerated: 1, 1, 2, 3
```

**1. Who is up, and which group can elect**

```
none:   group = nodes                                     // N1 stays leader
crash:  group = nodes − {N1}
two:    group = nodes − {N1, N2}
split:  a = floor(n / 2);  sideA = [N1 … Na];  group = nodes − sideA
canLead = group.length ≥ Q
```

**2. Majority round from a node** (used for both commits and votes)

```
round(x, set) = (Q − 1)-th smallest of { RTT(x, j) : j in set, j ≠ x }     // 1-indexed
// called only when set.length ≥ Q, so the list has ≥ Q − 1 entries
```

**3. Leader, election and commit**

```
none:
  leader = N1, term = 1, pauseMs = 0
  commitRtt = round(N1, nodes);  commitMs = commitRtt + F
failure ≠ none and canLead:
  cand     = node in group with the smallest TIMEOUT
  voteRtt  = round(cand, group)
  pauseMs  = (same ? SAME_MS : 0) + TIMEOUT[cand] + voteRtt + F
  leader   = cand, term = same ? 3 : 2
  commitRtt = voteRtt;  commitMs = commitRtt + F        // same set, same majority round
failure ≠ none and !canLead:
  leader = none; commitMs = pauseMs = unavailable
```

**4. Groups**

```
upCount = none: n · crash: n − 1 · two: n − 2 · split: n
split:  A stopped (a < Q always);  B working iff canLead
```

Every reachable case (checked by enumeration; F = 1, random timeouts; with `same`, add 200 ms to the pause and the term is 3):

| n | Q · f | None: commit | Leader crashes: leader · pause · commit | Network split: groups → leader · pause · commit | Two nodes crash: leader · pause · commit |
|---|---|---|---|---|---|
| 3 | 2 · 1 | 2 + 1 = **3** | N3 · 180 + 4 + 1 = **185** · 4 + 1 = **5** | N1 \| N2–N3 → N3 · **185** · **5** | 1 up < 2: **no quorum** |
| 4 | 3 · 1 | 4 + 1 = **5** | N3 · 180 + 8 + 1 = **189** · 8 + 1 = **9** | N1–N2 \| N3–N4: 2 < 3 both sides: **no quorum** | 2 up < 3: **no quorum** |
| 5 | 3 · 2 | 4 + 1 = **5** | N5 · 160 + 10 + 1 = **171** · 10 + 1 = **11** | N1–N2 \| N3–N5 → N5 · 160 + 12 + 1 = **173** · **13** | N5 · **173** · **13** |
| 7 | 4 · 3 | 6 + 1 = **7** | N5 · 160 + 12 + 1 = **173** · **13** | N1–N3 \| N4–N7 → N5 · 160 + 18 + 1 = **179** · **19** | N5 · 160 + 16 + 1 = **177** · **17** |

Round-trip lists behind the table: from N1 over N2 … N7: 2, 4, 6, 8, 10, 12. From N3 over {N2, N4}: 4, 8. From N5 over {N2, N3, N4}: 8, 10, 12; over {N3, N4}: 10, 12; over {N2, N3, N4, N6, N7}: 8, 10, 12, 16, 18; over {N4, N6, N7}: 12, 16, 18; over {N3, N4, N6, N7}: 10, 12, 16, 18.

**Clamps and guards:**
- `n`, `failure` and `timeouts` come from fixed lists with fallbacks; `F` is rounded and clamped 1 … 20. `Q ≥ 2`, so `Q − 1 ≥ 1`, and `round()` runs only when the set has at least `Q` nodes, so the (Q − 1)-th entry always exists.
- There are no divisions. Largest values: `pauseMs` = 200 + 160 + 18 + 20 = **398 ms** (n 7, split, same, F 20); `commitMs` = 18 + 20 = **38 ms**. All integers.
- Every displayed number passes `finite()`. Times are whole ms.
- **Unavailable label** (this sandbox's saturation label): when `!canLead`, Leader reads `none · no quorum (unavailable)`, Commit latency reads `no quorum (unavailable)`, and Writes paused reads `until {Q} of {n} can reach each other · no quorum (unavailable)`. Never `Infinity` or `0 ms`.

### Metrics row (5)

| Metric | Value | Tone |
|---|---|---|
| Majority | `{Q} of {n} · tolerates {f} down` with hint "more than half of {n}; {n} − {Q} = {f}" | neutral; warn when n = 4 |
| Leader | `N1 · term 1`, or `{leader} · term 2`, or `{leader} · term 3 (term 2 was a split vote)`, or the unavailable label | ok / warn for term 3 / bad unavailable |
| Commit latency | `{commitMs} ms` with hint "{commitRtt} ms round trip to the {Q − 1}{st/nd/rd} fastest follower + {F} ms flush", or the unavailable label | ok ≤ 5 ms, warn ≤ 15 ms, bad above or unavailable |
| Writes paused | `0 ms` (none), `{pauseMs} ms` with hint "{200 ms split vote + }{TIMEOUT} ms timeout + {voteRtt} ms vote round trip + {F} ms flush", or the unavailable label | ok 0, warn ≤ 400 ms, bad unavailable |
| Nodes and groups | none / crash / two: `{upCount} of {n} up · {Q} needed`; split: `{N1…Na}: stopped · {rest}: working` or `{N1…Na}: stopped · {rest}: stopped` | ok, warn when a group is stopped, bad when both stopped or up < Q |

### Presets (3)

Each sets all four controls.

| Name | Cluster size | Failure | Election timeouts | Disk flush |
|---|---|---|---|---|
| Leader crashes | 5 | Leader crashes | Random spread | 1 ms |
| Network split 2 \| 3 | 5 | Network split | Random spread | 1 ms |
| Four nodes split 2 \| 2 | 4 | Network split | Random spread | 1 ms |

**1. Leader crashes**

| Quantity | Arithmetic | Value |
|---|---|---|
| Majority | floor(5 ÷ 2) + 1 = 3; 5 − 3 = 2 | **3 of 5 · tolerates 2 down** |
| Candidate | smallest timeout among N2 210, N3 180, N4 240, N5 160 | N5 |
| Leader | | **N5 · term 2** (ok) |
| Writes paused | N5's round trips to N2, N3, N4 = 8, 10, 12; 2nd smallest = 10; 160 + 10 + 1 | **171 ms** (warn) |
| Commit latency | same set, 2nd fastest 10 ms + 1 ms flush | **11 ms** (warn) |
| Nodes and groups | 5 − 1 | **4 of 5 up · 3 needed** (ok) |

**2. Network split 2 | 3**

| Quantity | Arithmetic | Value |
|---|---|---|
| Majority | as preset 1 | **3 of 5 · tolerates 2 down** |
| Groups | a = floor(5 ÷ 2) = 2: N1–N2 (2 < 3) and N3–N5 (3 ≥ 3) | N3–N5 can elect |
| Leader | smallest timeout among N3 180, N4 240, N5 160 → N5 | **N5 · term 2** (ok) |
| Writes paused | N5 → N3 10, N4 12; 2nd smallest = 12; 160 + 12 + 1 | **173 ms** (warn) |
| Commit latency | 12 + 1 | **13 ms** (warn) |
| Nodes and groups | | **N1–N2: stopped · N3–N5: working** (warn) |

**3. Four nodes split 2 | 2**

| Quantity | Arithmetic | Value |
|---|---|---|
| Majority | floor(4 ÷ 2) + 1 = 3; 4 − 3 = 1 | **3 of 4 · tolerates 1 down** (warn) |
| Groups | a = 2: N1–N2 (2 < 3) and N3–N4 (2 < 3) | neither can elect |
| Leader | | **none · no quorum (unavailable)** (bad) |
| Commit latency | | **no quorum (unavailable)** (bad) |
| Writes paused | | **until 3 of 4 can reach each other · no quorum (unavailable)** (bad) |
| Nodes and groups | | **N1–N2: stopped · N3–N4: stopped** (bad) |

Default state (no preset): 5 nodes, None, Random spread, 1 ms → **3 of 5 · tolerates 2 down**; **N1 · term 1**; commit: N1's round trips 2, 4, 6, 8, 2nd smallest 4, **4 + 1 = 5 ms**; writes paused **0 ms**; **5 of 5 up · 3 needed**.

### Try This in 60 Seconds (3 missions)

1. Load **Leader crashes**: N5 leads **term 2** after **171 ms**. Switch Election timeouts to `Same for all`: all four followers become candidates at 200 ms and each gets only its own vote, so term 2 has no leader; N5 wins **term 3** at **371 ms**, 200 ms later. Set Cluster size to 3: **385 ms** (N3, term 3); back to `Random spread`: **185 ms**. Spread-out timeouts are what stop the tie.
2. With the default (5 nodes, None), commit takes **5 ms** and 2 nodes may fail. Set size 4: still **5 ms**, but only **1** may fail. Size 3: **3 ms**, 1 may fail. Size 7: **7 ms**, 3 may fail. Now pick `Two nodes crash`: 7 → N5 in **177 ms**, commit **17 ms**; 5 → **173 ms**, **13 ms**; 4 and 3 → **no quorum**. The 4th node bought nothing.
3. Load **Four nodes split 2 | 2**: both groups stop, **no quorum**. Set size 5: the 3-node group elects N5 in **173 ms** while N1–N2 stop. Drag Disk flush to 10: commit **22 ms**, election **182 ms**; to 20: **32 ms** and **192 ms**. A slow disk is paid on every commit and every vote.

Arithmetic for the missions: (1) same, n 5: 200 + 160 + 10 + 1 = 371; n 3, group {N2, N3}: candidate N3 (180), round trip to N2 = 4; same: 200 + 180 + 4 + 1 = 385; random: 180 + 4 + 1 = 185. (2) N1's lists: n 4 → [2, 4, 6], 2nd = 4 → 5; n 3 → [2, 4], 1st = 2 → 3; n 7 → [2 … 12], 3rd = 6 → 7. Two crash, n 7: group N3–N7, Q 4, N5 → [10, 12, 16, 18], 3rd = 16 → 160 + 16 + 1 = 177, commit 17; n 5: group N3–N5, N5 → [10, 12], 2nd = 12 → 173, 13; n 4: 2 up < 3; n 3: 1 up < 2. (3) n 5 split as preset 2; F 10: 12 + 10 = 22, 160 + 12 + 10 = 182; F 20: 12 + 20 = 32, 160 + 12 + 20 = 192.

### Explain why (events, one line each)

- Always: "{n} nodes: a majority is {Q}, so up to {f} can be down and the other {Q} still decide. Two majorities always share at least one node, so they can't decide two different things."
- `n = 4`: "4 nodes need 3 for a majority, so they survive 1 failure, the same as 3 nodes, while each commit waits for the 2nd fastest follower instead of the 1st ({commitMs} ms vs {2 + F} ms with 3 nodes, at this flush). Odd sizes don't waste a node."
- `n = 7`: "7 nodes survive 3 failures, but every commit waits for the 3rd fastest follower and the leader sends each entry to 6 followers."
- None: "N1 leads term 1 and sends a heartbeat every 50 ms, so no follower's timeout (160–290 ms) ever runs out and no election starts."
- None, `same`: "Timeouts only matter when heartbeats stop; with N1 healthy, everyone's 200 ms timer keeps being reset."
- Commit (leader exists): "Each entry is committed once {Q} of {n} have it on disk: the leader plus its {Q − 1} fastest followers ({commitRtt} ms round trip + {F} ms flush = {commitMs} ms). Slower followers catch up without holding anyone up."
- Crash or two, `canLead`, random: "{down} stopped sending heartbeats. {cand}'s timeout ({TIMEOUT} ms) ran out first, so it started term 2, voted for itself and asked the others; {Q − 1} votes came back after {voteRtt} ms + {F} ms flush: leader at {pauseMs} ms."
- `canLead`, `same`: "Every follower timed out at the same 200 ms and voted for itself, so no one reached {Q} votes: term 2 ended with no leader (a split vote). Each then waited a fresh random timeout; {cand}'s {TIMEOUT} ms ran out first and it won term 3 at {pauseMs} ms."
- New leader ≠ N1 and `commitMs > ` the None commit for this n: "{cand} is farther from the others than N1 was, so its commits wait for a {commitRtt} ms round trip instead of {noneRtt} ms: where the leader sits sets commit speed."
- New leader elected: "{cand} could win only because its log held every committed entry; a node missing one would have been refused votes (the up-to-date log rule)."
- Split, B working: "The network split {A} | {B}. {A} reach only {a} of {n}, fewer than {Q}: N1 still believes it leads term 1, but nothing it accepts can commit, so its clients time out instead of getting a different answer. {B} have {Q} or more and elected {cand}."
- Split, `n ≥ 4`, B working: "On N1's side, N2 times out and asks for votes in term 2; N1 sees the higher term and steps down, but 2 votes are not {Q}. That group keeps retrying until the split heals."
- Split, n = 4: "Neither group has 3 of 4: both keep timing out and starting elections (term 2, 3, 4, …) that can never win. No writes commit anywhere until the split heals. That is the price of never having two leaders."
- Two, `!canLead`: "Only {upCount} of {n} nodes are up and a majority needs {Q}: no leader can be elected and no entry can commit until a node comes back. {n} nodes survive only {f} failure(s)."
- Split heals (any split, shown last): "When the network heals, N1 hears term {term}, steps down and throws away anything it accepted but never committed; those clients got a timeout, not OK, and retry."
- `F ≥ 10`: "Every commit and every vote waits for a {F} ms disk flush: commits take {commitMs} ms. Coordination stores want fast disks (SSDs)."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. Run 3 or 5 voting nodes in 3 separate zones: 2f + 1 survives f, and an even size adds a node without adding a failure you can survive.
2. Don't build consensus: put small, critical facts (who leads, config, locks) in etcd, ZooKeeper or Consul, and keep user data in your sharded, replicated database.
3. Treat every lock or leadership as possibly stale: send a fencing token (the lease number or term) with every protected write and have the storage reject older ones.

### Mainstream tools (indicative; from memory, not verified against sources)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| etcd (oss) | A small key-value store replicated with Raft; Kubernetes keeps its cluster state here | Leader election, config and locks with leases; watches tell clients when a key changes; each change gets a rising revision number usable as a fencing token | Meant for small data (a default quota of about 2 GB, indicative); every write goes through one leader; slow disks cause missed heartbeats and needless elections |
| Apache ZooKeeper (oss) | A coordination service using ZAB, a leader-based protocol close to Raft; a tree of small nodes ("znodes") | Locks and leader election from ephemeral and sequential nodes; long track record (HBase, older Kafka) | Data per node is capped at about 1 MB (indicative); session timeouts must be tuned; an extra system to run and monitor |
| HashiCorp Consul (oss) | Service discovery and a key-value store; 3 or 5 server nodes agree with Raft, many client agents don't vote | Health checks, service lookup and locks (sessions) in one tool | Only the servers vote, so losing a majority of *servers* stops writes; locks still need a fencing check in the storage |
| CockroachDB / TiKV (oss) | Distributed SQL / key-value databases that split data into ranges, each a small Raft group with its own leader | User data *does* go through Raft here, but in thousands of small groups, so writes spread across many leaders | Every write pays a majority round trip; across regions, placement decides whether that is 2 ms or 80 ms |
| Apache Kafka KRaft (oss) | Kafka's built-in metadata quorum: 3 or 5 controller nodes use Raft to agree on which broker leads which partition, replacing ZooKeeper (KRaft-only from Kafka 4.0, indicative) | One less system to run; a new controller already has the metadata log | It holds metadata only; messages themselves use Kafka's own replication (F14) |
| Google Chubby (contrast) | Google's lock service: a cell of 5 replicas agreeing with Paxos, described in a 2006 paper | Coarse locks with "sequencers" that servers check, the original fencing tokens | Internal to Google; shown because etcd and ZooKeeper follow its ideas |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-15-consensus`

| Plain-English intuition | Mastery term |
|---|---|
| "One chair per numbered term" | Raft terms: election safety, one vote per term persisted before replying, step down on a higher term |
| "The first member whose patience runs out calls a vote" | Randomized election timeout in [ET, 2ET], heartbeat interval, ET ≥ 10× the round trip |
| "Official once 3 of 5 have written it down" | Commit index; commit latency = (Q − 1)-th fastest follower ack + fsync |
| "A new chair must already have every official minute" | Log matching and the election restriction (a candidate's log must be at least as up to date as a majority's) |
| "The two in the lift can't decide anything" | Minority partition unavailability; CheckQuorum (a cut-off leader steps down) and PreVote (no term inflation on rejoin) |
| "The number the payroll database checks" | Fencing token: the term, an etcd revision or a Chubby sequencer, checked by the protected resource |

What changes at massive scale (`changes`, exactly 3):

1. Reading from the leader can still return stale data if it was replaced without knowing, so reads get their own design: confirm leadership with a majority first (ReadIndex), trust a time-based leader lease (fast, but now clocks matter), or read from followers and accept staleness.
2. A cluster that runs for years must shrink its log with snapshots and replace machines safely, adding or removing one voter at a time (or with joint consensus) so the old and new majorities always overlap.
3. Across regions, commits wait for the majority-th fastest region, so voter placement (such as 2 / 2 / 1 over 3 regions) and timeouts scaled to the round trip decide latency, and PreVote / CheckQuorum stop needless elections when links flap.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f24-consensus-raft-101-`)

**`f24-consensus-raft-101-q1` (scenario).** A team runs a 4-node Raft cluster: 2 nodes in data centre East (including the leader) and 2 in West. The link between East and West breaks for 10 minutes; all four machines stay up. What happens to writes?
- A. Both sides keep accepting writes and merge them when the link returns.
- B. East keeps working because it holds the leader; West waits.
- C. Neither side can commit: each has 2 of 4, and a majority is 3, so writes stop until the link returns. **(correct)**
- D. West elects its own leader, because it can no longer hear East's heartbeats.
- *Hint:* Count the nodes on each side and compare with more than half of 4.
- *Explanation:* A majority of 4 is 3, and each side has only 2, so no entry can be stored on a majority and no leader can win an election: the whole cluster stops (C). A describes a leaderless store that keeps both versions (F11); Raft refuses exactly that. B: the leader is still there, but it can only reach 2 of 4, so nothing it accepts commits. D: West's nodes do time out and run elections, but 2 votes never reach 3. With 5 nodes in 3 sites, one site's loss would leave a majority.

**`f24-consensus-raft-101-q2` (scenario).** A config store must keep accepting writes with any **2** machines down at the same time (one in maintenance, one failing). What is the smallest cluster that does it?
- A. 3 nodes.
- B. 4 nodes.
- C. 5 nodes. **(correct)**
- D. 6 nodes.
- *Hint:* To survive f failures you need 2f + 1 nodes.
- *Explanation:* 2 × 2 + 1 = 5: with 2 down, 3 of 5 remain, still a majority (C). 3 nodes (A) with 2 down leave 1 of 3, below the majority of 2. 4 nodes (B) need 3, and 2 down leaves only 2: 4 survives just 1 failure, like 3. 6 nodes (D) need 4, and 2 down leaves 4, so it works, but it is not the smallest, and every commit waits for one more follower than with 5.

**`f24-consensus-raft-101-q3` (scenario).** A 5-node Raft cluster: the leader's round trips to its four followers are **1, 2, 30 and 80 ms**, and each node flushes to disk in **2 ms**. Roughly how long does a commit take?
- A. 3 ms.
- B. 4 ms. **(correct)**
- C. 32 ms.
- D. 82 ms.
- *Hint:* A majority of 5 is 3, and the leader counts itself. How many followers must reply?
- *Explanation:* The leader plus 2 followers make 3 of 5, so it waits for the 2nd fastest follower: 2 ms + 2 ms flush = 4 ms (B). A waits for only 1 follower: that is 2 of 5, not a majority. C waits for 3 followers, as if the leader didn't count itself (4 of 5). D waits for every follower, as if replication were synchronous to all (F09); Raft never waits for the slowest two.

**`f24-consensus-raft-101-q4` (scenario).** A nightly report runner takes a 10 s lease from etcd before writing results to the reports database. One night it freezes for 25 s (a long garbage-collection pause); its lease expires, a second runner takes the lease and starts writing. The first runner wakes up and finishes its writes too, mixing two runs' results. What is the best fix?
- A. Make the lease 60 s long.
- B. Have the runner check "do I still hold the lease?" just before each write.
- C. Send the lease's rising number (fencing token) with every write, and have the reports database reject any number lower than the highest it has seen. **(correct)**
- D. Move the reports database into the same etcd cluster.
- *Hint:* Which option still works if the freeze lands at the worst possible moment?
- *Explanation:* The second runner's writes carry a higher token, so after the database has seen it, the frozen runner's older token is rejected no matter when it wakes (C). A only moves the problem: a 70 s freeze breaks it again, and a crashed runner now blocks the job for a minute. B fails when the freeze falls between the check and the write: the answer was true when asked. D puts bulk report data into a store meant for small facts, and the frozen runner can still write to it after its lease is gone; the token check is what stops it.

### Mini-design prompt (`defend`-style, id `f24-consensus-raft-101-design`)

**Prompt.** "CampusHub" serves **10,000** users today and plans for **1,000,000**. It runs 6 worker machines, and exactly **one** of them must run the nightly payroll report (F25 covers the scheduler itself). Every service also reads a shared config (feature flags, which database is primary). The app runs in **3** availability zones. Design the coordination cluster: Raft or not, how many nodes, where they go, its commit latency and failures tolerated, what happens when one zone is cut off, how the payroll runner is protected, and why the user data does not go through this cluster. Show the arithmetic.

**Numbers (indicative).** Round trips: inside one zone **1 ms**; zone A ↔ B **2 ms**; A ↔ C **3 ms**; B ↔ C **3 ms**. Disk flush **1 ms**. Heartbeat **100 ms**, election timeout **1,000–2,000 ms** (etcd-style defaults). Runner lease **10 s**, renewed every **3 s**. Config: **200** keys of **1 KB**, about **100** changes a day. At 1,000,000 users, **30** services each keep one leader lease. User data: **20** writes per user per day, **50 KB** stored per user; peak = 10× the daily average (F08).

**Walkthrough answer.**
1. **What goes into consensus.** The runner lease, the 30 service leases later on, and the config: 200 × 1 KB = **200 KB**. Writes: one lease renewal every 3 s = **0.33/s** today; at 1M, 30 ÷ 3 = **10/s**, plus 100 config changes a day (≈ 0.001/s). Tiny, so use a managed or self-run etcd (Raft) rather than building anything.
2. **Why not the user data.** At 1M: 1,000,000 × 20 = 20,000,000 writes/day ÷ 86,400 ≈ **231/s**, peak ≈ **2,315/s**, and 1,000,000 × 50 KB = **50 GB**. One Raft group would push every one of those writes through one leader, wait for a majority flush on each, and hold far more than a coordination store's few GB. User data goes in a sharded (F10), replicated (F09) database; etcd only records which replica of each shard is primary.
3. **3 nodes, one per zone (today).** Majority 2, survives **1** node or **1** whole zone. Leader in A: followers B (2 ms) and C (3 ms); it waits for the 1st fastest: 2 + 1 = **3 ms** per commit.
4. **5 nodes, 2 / 2 / 1 (at 1M).** A: N1 (leader), N2; B: N3, N4; C: N5. From N1: N2 1, N3 2, N4 2, N5 3 ms; majority 3 → 2nd fastest = 2 → 2 + 1 = **3 ms**, the same as 3 nodes. It survives **2** nodes: one under maintenance plus one failure. Losing zone A (2 nodes) leaves 3 of 5; losing B leaves 3; losing C leaves 4. Not 4 or 6 nodes: they need 3 or 4 votes and survive no more than 3 or 5 do.
5. **Leader dies.** The fastest follower times out after 1,000–2,000 ms, then one vote round: about 2 ms + 1 ms flush. Writes to etcd pause about **1–2 s**. The runner's 10 s lease is unaffected: a renewal that fails during the election is retried 3 s later, well inside 10 s.
6. **Zone C is cut off.** A and B hold 2 of 3 (or 4 of 5): they keep working, and if the leader was in C they elect a new one in about 1–2 s. The node in C can't commit. If the payroll runner is a worker in C, it can't renew its lease, so the lease ends within **10 s**, and a worker in A or B takes it with a higher token.
7. **Fencing the runner.** Each lease grant comes with etcd's rising revision number as the fencing token (#34, then #35). The payroll database keeps `job_fence(job, max_token)` and every write is a conditional update (F19): accepted only if `token ≥ max_token`. The cut-off or frozen runner's #34 writes are rejected once #35 has written. Report rows are keyed by run date, so a retried run overwrites instead of duplicating (idempotent).
8. **Operations.** Odd number of voters, one zone never holding a majority by itself, SSDs for the flush, and alerts on leader changes per hour (frequent changes mean timeouts too short or disks too slow).

**Self-check rubric.**
- You put only small, critical facts (leases, config, who is primary) into consensus and showed with numbers (231/s average, 2,315/s peak, 50 GB) why user data stays in sharded, replicated databases.
- You chose an odd cluster size, placed it across 3 zones so no zone holds a majority, and stated failures tolerated as 2f + 1 arithmetic.
- You computed commit latency as the (majority − 1)-th fastest follower round trip plus the flush, for both 3 and 5 nodes.
- You explained a zone cut-off: the majority side continues (with a new leader if needed, in about one election timeout), the minority stops, and the runner there loses its lease.
- You protected the payroll writes with a fencing token checked by the database, not by the runner checking its own lease.

### Glossary (10 terms; every `<Term>` used in the chapter appears here)

| Term | Plain-English definition |
|---|---|
| Consensus | Several machines agreeing on one value, or one ordered list of entries, so every machine ends up with the same answer even if some crash; once decided, the answer never changes. |
| Majority quorum | More than half of the voting machines (2 of 3, 3 of 5); any two majorities share at least one machine, so they can never decide two different things. |
| Raft | A consensus algorithm in which a leader, elected by majority vote for a numbered term, copies a log of entries to followers and marks each entry committed once a majority have stored it. |
| Term | A numbered reign in Raft (term 1, term 2, …); each term has at most one leader, and a node that sees a higher term number steps down to follower. |
| Candidate | A follower that heard no heartbeat within its election timeout and is asking the others to vote for it as leader of a new term. |
| Election timeout | How long a follower waits without hearing a heartbeat before it becomes a candidate; each node picks a random value (say 150–300 ms) so they rarely time out together. |
| Split vote | An election where several candidates split the votes so none reaches a majority; the term ends with no leader and they retry after new random timeouts. |
| Replicated log | The numbered list of entries (commands) that the leader copies to every follower in the same order, so every machine applies the same changes in the same order. |
| Committed entry | A log entry stored on a majority of machines; it can never be lost or changed, and only then does the leader apply it and reply OK. |
| Fencing token | A number that rises each time a lease or leadership changes hands (#34, #35); the storage remembers the highest it has seen and rejects writes carrying an older number. |

---

## Open questions

1. **Hub round-trip model.** `RTT(i, j) = d_i + d_j` (a cable to one switch) makes every pair's round trip computable from 7 numbers; real networks are not shaped like this. It also makes the new leader (N5, the farthest node) commit slower than N1, which the sandbox explains in an event rather than hides. A builder may prefer showing the full pairwise table for the current leader in the sandbox description.
2. **Fixed timeout draw.** Real Raft draws a fresh random timeout after every heartbeat and every failed election; the sandbox uses one fixed draw per node so every number is exact. `Same for all (200 ms)` models one unlucky round and then re-draws from the table; with truly identical timeouts and identical delays, split votes could repeat, which the event text does not claim to model.
3. **What "writes paused" counts.** It runs from the last heartbeat to the election. The new leader's first commit (a no-op in real Raft), client redirection and one-way delays for detection are not added; the new commit time is shown separately. The election uses the (Q − 1)-th vote reply including the voter's flush.
4. **Minority side simplified.** On N1's side, N2's failed elections make N1 step down when it sees term 2 (event text), but this is not drawn as a separate state. CheckQuorum (a leader steps down on its own when it can't reach a majority) and PreVote are named only in the bridge (M15).
5. **Identical logs in the sandbox.** Every live node has every entry when the failure hits, so the up-to-date log rule never blocks a vote in Play; card 6 works one case by hand (N3 wins term 3 at 189 ms). A "lagging follower" control would be a 5th control.
6. **Flush range starts at 1 ms.** 0 ms (skipping the flush) is left out because it breaks safety: a vote or entry acknowledged but lost on restart. F18 explains the trade.
7. **Tool and real-system facts are from memory.** etcd's ~2 GB default quota and 100 ms / 1,000 ms heartbeat / election defaults, ZooKeeper's ~1 MB znode limit, Consul's server/client split, CockroachDB / TiKV per-range Raft, Kafka 4.0 being KRaft-only, and Chubby's 5-replica Paxos cells and sequencers are indicative and were not checked against current docs. The 150–300 ms timeout range is the Raft paper's example.
8. **Batch boundaries and cross-references.** F01 / F08 (round trips), F02 / F06 (idempotent retries), F09 (leader, follower, failover, split brain: referenced, not re-taught), F10 (sharded user data), F11 (quorum contrast in card 2 and q1), F14 (Kafka "partition" name clash; KRaft row), F16 (clocks behind leases, one pointer in card 8), F18 (flush to disk), F19 (conditional update for the fence check), F25 (nightly runner and scheduler, cited), F26 (2PC is not consensus) are referenced. The analogy (club committee minutes) does not repeat F01–F22, F23's weather-station logbook or F25's medication chart.
