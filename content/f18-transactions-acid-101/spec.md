---
slug: f18-transactions-acid-101
id: F18
title: "Transactions & ACID 101"
phase: 1
bridges_to: mastery-09-isolation-levels
---

# F18: Transactions & ACID 101

Summary line for the chapter header: *Group several writes so they happen all together or not at all, see what goes wrong when two transactions overlap (dirty reads, lost updates, write skew), and pick the isolation level or fix that stops each one.*

Every outcome in this chapter comes from **fixed, fully written-out two-transaction timelines** (Tab 2), so each number can be checked by hand. Durations (lock hold times, flush times) and database defaults are **indicative**; real databases differ, and the chapter says where.

**Batch scope.** F18 owns what a transaction is (`BEGIN … COMMIT` / `ROLLBACK`, all-or-nothing), ACID in plain words (Atomicity, Consistency as your rules plus constraints, Isolation, Durability with one write-ahead-log card), the anomalies dirty read, non-repeatable read, lost update and write skew on tiny two-transaction timelines, the isolation levels Read Committed / Repeatable Read (snapshot) / Serializable and which anomaly each prevents (indicative; engines differ), how databases provide isolation at intuition depth (row locks make writers wait; MVCC snapshots let readers see an older version), the practical fixes (atomic `UPDATE … SET n = n + 1`, `SELECT … FOR UPDATE`, retry on serialization failure) and deadlock basics. It does **not** re-teach SQL, keys or indexes (F04), threads or the race-condition idea itself (F06: its lost-update card is the starting point here, not repeated), replication (F09), seat booking, holds or double-booking (F19: one motivating line only), distributed transactions, 2PC, sagas or the outbox (F26: "across two databases, see F26"), WAL file formats, B-trees or LSM trees (F22), clocks or ids (F16), or Mastery depth (M09): SSI internals, predicate and gap locks, phantoms and the full anomaly taxonomy are named at most.

### Terms used (wrap the first use in `<Term>`; all 10 are in the glossary)

Transaction · ACID · Write-ahead log · Isolation level · Dirty read · Non-repeatable read · Lost update · Write skew · MVCC · Deadlock

"Commit", "rollback", "autocommit", "constraint", "row lock", "snapshot", "serialization failure", "retry loop", "Read Uncommitted / Read Committed / Repeatable Read / Serializable" and "hot row" are explained inline in plain words, not wrapped in `<Term>`, to keep distinct Terms at 10. "Race condition" and "idempotent" (F06, F02), "primary key" and `UPDATE … WHERE` (F04), "replica" (F09) and "peak factor" (F08) are earlier chapters' terms and are used unwrapped with a pointer.

### Toy dataset (used across Learn and Play)

| Name | Table and rows | The rule that must hold |
|---|---|---|
| Bank transfer | `accounts`: A = **$100**, B = **$50** | Money is neither created nor destroyed: A + B = **$150**; no balance below $0 |
| Like counter | `posts`: post 7 has `likes = 10` | Two likes → **12** |
| Two doctors | `doctors`: Alice and Bob, both `on_call = true` for shift 7 | At least **1** doctor on call |

T1 and T2 are always two transactions running at the same time. In the transfer, T1 moves **$30** from A to B and T2 is an auditor that adds up A + B.

---

## Tab 1: Learn

### Before You Start

1. From F04: `UPDATE accounts SET balance = balance - 30 WHERE id = 'A'` changes one row found by its primary key, and `SELECT` reads rows without changing them.
2. From F06: two requests that read the same value and write back value + 1 can lose one update (a race condition); the fix there was one `UPDATE … SET likes = likes + 1`.
3. CS basics: RAM is lost when the power goes; disk keeps its contents. Writing to disk is slower than writing to RAM.

### Everyday Analogy

Two flatmates keep the house fund in one paper budget book: both read "£40 left", both spend £30, and each writes their own new total, "£10", so one spend disappears from the book while the real fund is £20 overdrawn. So they agree to write in pencil until they sign the line (commit), rub it out if they change their mind (rollback), and, when the sums matter, say "nobody else opens the book while I'm doing mine" (a lock). The analogy breaks down on speed: a database runs thousands of these "books" a second and usually makes anyone wait only milliseconds.

### Why This Exists

**Problem.** Real changes take several statements: a $30 transfer debits A, then credits B. If the server crashes in between, $30 disappears; if another request reads in between, it sees money that isn't anywhere. And two requests that read-then-write the same row at once silently lose an update.

**Fix.** Wrap the statements in a transaction: `BEGIN … COMMIT` saves all of them or none, a log on disk makes committed work survive a crash, and an isolation level decides how much overlapping transactions see of each other. Atomic `UPDATE`s, row locks and retries close the gaps the default level leaves.

**When not to use it.** A single statement is already its own transaction. Never hold one open across an HTTP call or a user's thinking time: it holds locks the whole time. Across two databases it doesn't apply (see F26).

*(≈ 140 words.)*

### Follow One Request (StepTrace)

Toy setup: the bank transfer. T1 moves $30 from A ($100) to B ($50).

| # | label | detail |
|---|---|---|
| 1 | BEGIN | T1 starts a transaction. Committed balances: A **$100**, B **$50**, total **$150**. |
| 2 | Debit A | `UPDATE … SET balance = balance - 30 WHERE id = 'A'`: A becomes **$70** inside T1 only. The change is noted in the write-ahead log; everyone else still reads **$100**. |
| 3 | Credit B | `UPDATE … SET balance = balance + 30 WHERE id = 'B'`: B becomes **$80** inside T1. Inside T1 the total is 70 + 80 = **$150** again. |
| 4 | COMMIT | The database writes a commit record to the log and flushes it to disk (about **1 ms**, indicative) before answering "OK". Now everyone sees A **$70**, B **$80**. |
| 5 | The price | Had the power failed between steps 2 and 3, the log on restart has no commit record for T1, so the debit is undone: A **$100**, B **$50**. Without `BEGIN` (autocommit) the debit was already saved alone: A **$70**, B **$50**, and **$30** is gone. |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **A transaction: BEGIN, COMMIT, ROLLBACK**
   - *definition:* A <Term def="A group of reads and writes that the database treats as one unit: between BEGIN and COMMIT, either all of it is saved or, on ROLLBACK or a crash, none of it.">transaction</Term> groups statements into one unit. `BEGIN` starts it; `COMMIT` saves every change at once; `ROLLBACK` (or a crash) throws every change away. Without `BEGIN`, most databases run in autocommit: each statement is its own one-statement transaction, saved the moment it finishes.
   - *example:* `BEGIN; UPDATE … A - 30; UPDATE … B + 30; COMMIT;` → A $70, B $80. Same statements, but the app hits an error after the first `UPDATE` and sends `ROLLBACK` → A $100, B $50, as if nothing happened. In autocommit the same error leaves A $70, B $50.
   - *gotcha:* `ROLLBACK` only undoes database changes. If T1 sent a "You paid $30" email or called a payment API before the rollback, that already happened. Keep side effects outside the transaction, after `COMMIT`.

2. **ACID: four promises in plain words**
   - *definition:* <Term def="Four promises a transaction makes: Atomicity (all or nothing), Consistency (your rules still hold), Isolation (others don't see half-done work), Durability (committed means it survives a crash).">ACID</Term> is four promises. **Atomicity:** all of the transaction or none of it. **Consistency:** your rules ("balance ≥ 0", "A + B = 150") still hold afterwards. **Isolation:** other transactions don't see your half-done work. **Durability:** once `COMMIT` says OK, a crash won't undo it.
   - *example:* Add the constraint `CHECK (balance >= 0)`. A transfer of **$130** from A ($100): the debit would make A **−$30**, so the database rejects the statement and the whole transaction rolls back: A $100, B $50. The rule "A + B stays $150" has no constraint; it holds only because your code debits and credits inside one transaction.
   - *gotcha:* Consistency is mostly your job. The database enforces only the rules you declared (constraints, foreign keys, unique keys); the other three letters are what the database does to help you keep the rest.

3. **Commit = survives a crash: the write-ahead log**
   - *definition:* Before changing tables, the database appends each change to a <Term def="An append-only file where the database records every change, and finally a commit record, and flushes it to disk before saying 'committed'; after a crash it replays committed work and undoes the rest.">write-ahead log</Term> (WAL). `COMMIT` appends a commit record and waits until the log is on disk; the table pages themselves can be written later. After a crash the database reads the log: transactions with a commit record are redone, the rest are undone.
   - *example:* T1's log: `debit A 30`, `credit B 30`, `COMMIT T1`. Crash after `debit A 30` only → no commit record → undo: A $100, B $50. Crash 2 ms after "OK" while A and B's table pages are still only in RAM → the commit record is on disk → redo: A $70, B $80. Either way the total is **$150**.
   - *gotcha:* "Durable" means on *this* machine's disk. If that disk dies, you need a copy on a replica (F09). Some settings trade durability for speed (for example, not waiting for the flush), and a crash can then lose the last few commits (indicative).

4. **Dirty reads and non-repeatable reads**
   - *definition:* A <Term def="Reading a value another transaction has written but not yet committed, which may still be rolled back, so you saw a number that never officially existed.">dirty read</Term> sees another transaction's uncommitted change. A <Term def="Reading the same row twice inside one transaction and getting two different values, because another transaction committed a change in between.">non-repeatable read</Term> reads the same row twice in one transaction and gets two answers, because someone committed in between.
   - *example:* The auditor T2 reads A while T1 is mid-transfer. Dirty: it reads **$70**, T1 then crashes and rolls back, and the audit adds $70 + $50 = **$120** from a balance that never existed. Non-repeatable: it reads A = **$100** (last committed), T1 commits, it reads B = **$80** and A again = **$70**; adding its first A to B reports **$180**.
   - *gotcha:* Read Committed (card 7) stops dirty reads but not the second problem. Any report that reads several rows, like "total money in the bank", needs one consistent snapshot (Repeatable Read), or its total can be off by a transfer in flight.

5. **Lost update: read, compute, write back**
   - *definition:* A <Term def="Two transactions read the same value and each writes back a new value computed from it, so the second write wipes out the first: two likes on 10 give 11.">lost update</Term> happens when two transactions read a value, compute a new one in the app, and both write it back. It is F06's race condition, and putting it inside `BEGIN … COMMIT` at the common default (Read Committed) does **not** fix it.
   - *example:* `likes = 10`. T1 reads 10, T2 reads 10, T1 writes 11 and commits, T2 (which waited for T1's row lock) writes its own 11. Two likes, result **11**, expected **12**. Fix 1: one atomic statement, `UPDATE posts SET likes = likes + 1 WHERE id = 7`: after the wait, T2 adds 1 to the committed 11 → **12**. Fix 2: `SELECT likes … FOR UPDATE` locks the row when you read it, so T2's read waits and then sees **11** → **12**.
   - *gotcha:* `FOR UPDATE` only helps inside a transaction. In autocommit the lock is released the moment the `SELECT` finishes, so both still read 10 (Play: set Level to None).

6. **Write skew: two different rows, one broken rule**
   - *definition:* <Term def="Two transactions each check a rule that spans several rows, then each changes a different row; each change was fine alone, but together they break the rule (both on-call doctors leave).">Write skew</Term>: two transactions each check a rule that covers several rows, then each changes a *different* row. Neither overwrote the other, so row locks and snapshots see no clash, yet the rule is broken.
   - *example:* Alice and Bob are both on call. T1 (Alice) counts on-call doctors: **2**, so she may leave. T2 (Bob) counts: **2**, so he may leave. T1 sets Alice off, T2 sets Bob off, both commit: **0** on call. Fixes: Serializable, which rolls T2 back so its retry counts **1** and Bob stays; or `SELECT … FOR UPDATE` on *all* the on-call rows, so T2's count waits for T1 and then sees **1**.
   - *gotcha:* `FOR UPDATE` can only lock rows that already exist. "Check that nobody holds seat 14, then insert my booking" has nothing to lock yet; that is F19's double-booking problem.

7. **Isolation levels: which anomaly each one stops**
   - *definition:* An <Term def="A setting that says how much one transaction may see of others running at the same time; stronger levels (Read Committed → Repeatable Read → Serializable) prevent more anomalies but wait or retry more.">isolation level</Term> is a per-transaction setting for how much overlap you tolerate. Stronger levels stop more anomalies by making transactions wait or by rolling one back with a "serialization failure", which your code must catch and retry from `BEGIN`.
   - *example:* Indicative, as PostgreSQL implements them:

     | Level | Dirty read | Non-repeatable read | Lost update | Write skew |
     |---|---|---|---|---|
     | Read Uncommitted (textbook) | possible | possible | possible | possible |
     | Read Committed | prevented | possible | possible | possible |
     | Repeatable Read (snapshot) | prevented | prevented | prevented (2nd writer rolled back) | **possible** |
     | Serializable | prevented | prevented | prevented | prevented (one rolled back) |

     Defaults (indicative): PostgreSQL, Oracle and SQL Server use Read Committed; MySQL InnoDB uses Repeatable Read; CockroachDB uses Serializable.
   - *gotcha:* Same name, different behaviour. PostgreSQL treats Read Uncommitted as Read Committed, and MySQL's Repeatable Read still loses the read-then-write like (its `UPDATE` uses the latest row, not the snapshot). Serializable means "the result matches *some* one-at-a-time order", not "runs one at a time"; it needs a retry loop around the whole transaction.

8. **How it works: row locks, snapshots, deadlocks**
   - *definition:* Writers take a row lock: a second transaction that wants to change the same row waits until the first commits or rolls back. Readers mostly don't wait: with <Term def="Multi-version concurrency control: the database keeps older committed versions of a row so readers see a consistent version (a snapshot) instead of waiting for writers.">MVCC</Term> the database keeps the old committed version, so a reader sees that (or its snapshot) instead. A <Term def="Two transactions each hold a lock the other needs, so both would wait forever; the database detects it, aborts one, and that one must be retried.">deadlock</Term> is two transactions each waiting for a lock the other holds.
   - *example:* While T1 holds A = $70 uncommitted, the auditor reads the old **$100** without waiting. Deadlock: T1 (A → B, $20) locks A; T2 (B → A, $10) locks B; T1 now waits for B, T2 for A. The database notices the cycle (PostgreSQL checks after about **1 s**, indicative), rolls one back, say T2, with a "deadlock detected" error; T1 finishes, T2's retry runs: A 100 − 20 + 10 = **$90**, B 50 + 20 − 10 = **$60**, total **$150**.
   - *gotcha:* Prevent deadlocks by always locking rows in the same order (lower account id first), and keep transactions short: every lock is held until `COMMIT`, so a transaction that waits 2 s for an API call makes everyone behind its rows wait 2 s too.

### Common Beginner Myths

- **Myth: "Wrapping the code in a transaction protects it from other users."** A transaction gives all-or-nothing; isolation depends on the level. At Read Committed, the default in PostgreSQL, a read-then-write like inside `BEGIN … COMMIT` still turns 10 + 2 likes into **11** (Play: Lost like).
- **Myth: "Serializable means the database runs transactions one at a time."** They still run at the same time; the database rolls one back when the result couldn't match a one-at-a-time order. In the two-doctors timeline Bob's transaction is rolled back once and retried, so code without a retry loop just fails.
- **Myth: "Committed data sits in RAM until the database gets round to saving it."** `COMMIT` returns only after the log record is on disk. The table pages may be written later, but after a crash the log redoes them: the transfer is still A $70, B $80.
- **Myth: "Repeatable Read means the same thing in every database."** PostgreSQL's Repeatable Read rolls back the second writer of the like counter (result 12, 1 retry); MySQL's default Repeatable Read lets the same read-then-write produce 11. Check what *your* database does.

---

## Tab 2: Play

### Concept: "Two transactions, one timeline"

You pick a scenario (transfer with an auditor, like counter, two doctors), the isolation level, the coding fix, and whether T1 crashes mid-transfer. The sandbox replays a **fixed, step-by-step timeline** of T1 and T2 side by side and shows what each step read and wrote, who waited for a lock, who was rolled back and retried, the final values, and which anomaly (if any) happened and why.

The sandbox (plain divs) shows:
- **Timeline grid:** one row per step (s1, s2, …), columns `Step` · `T1` · `T2` · `Committed values`. Cells are colored by what happened: `sky` = ran; `amber` = waiting for a lock; `rose` = rolled back (serialization failure or crash) or the read that caused the anomaly; `emerald` = `COMMIT` that succeeded. Empty cells show `—`. Retry steps are labelled `T2 retry`.
- **Data strip:** the scenario's rows with their final committed values, and the expected value next to them (`rose` when different).
- **Metrics row** (5, below) and **Events** (one line per notable thing, what happened and why).

One idea: **every anomaly is a specific interleaving; each fix works by making T2 wait, making it start over, or doing the read and write in one step.**

### Fixed data, scripts and rules (stated in the sandbox description)

Data: the toy dataset above. Each scenario has fixed scripts:

| Scenario | T1 | T2 |
|---|---|---|
| Transfer + audit | `BEGIN` · debit A $30 · credit B $30 · `COMMIT` | `BEGIN` · read A · read B · read A again · `COMMIT`; audit = first A + B |
| Like counter | add 1 like, written per the Fix | add 1 like, written per the Fix |
| Two doctors | Alice: count on-call doctors; if ≥ 2, go off call | Bob: same |

Fix variants (Like counter and Two doctors only):

| Fix | Like counter | Two doctors |
|---|---|---|
| Plain read-then-write | `SELECT likes` → app computes `+1` → `UPDATE posts SET likes = :new` | `SELECT count(*) … WHERE on_call` → if ≥ 2, `UPDATE doctors SET on_call = false WHERE name = :me` |
| Atomic UPDATE | `UPDATE posts SET likes = likes + 1 WHERE id = 7` (no separate read) | The shift keeps a count in one row: `UPDATE shifts SET on_call = on_call - 1 WHERE id = 7 AND on_call >= 2`; 1 row changed → the app marks me off; 0 rows → I stay |
| SELECT … FOR UPDATE | `SELECT likes … FOR UPDATE` → `+1` → `UPDATE` | `SELECT name FROM doctors WHERE shift = 7 AND on_call FOR UPDATE` → app counts the rows → if ≥ 2, `UPDATE` |

Rules (MVCC as PostgreSQL does it, except Read Uncommitted, which follows the textbook / SQL Server behaviour; indicative):

1. **None (autocommit):** each statement is its own transaction and is saved the moment it finishes. Nothing is ever undone, and a `FOR UPDATE` lock is released when its `SELECT` ends. Every autocommit timeline is steps s2–s5 only: T1's read, T2's read, T1's write, T2's write; nothing waits.
2. **Reads** never wait (except `FOR UPDATE`). Read Uncommitted sees the newest value, committed or not. Read Committed sees the latest committed value at the moment of the statement. Repeatable Read and Serializable see a snapshot taken at the transaction's first statement.
3. **Writes and `FOR UPDATE`** lock the row until `COMMIT` or rollback; another transaction that wants to write or lock the same row waits (`amber`).
4. **After waiting**, at Read Uncommitted / Read Committed the waiter uses the latest committed row: an atomic `UPDATE` re-applies `+1` or re-checks its `WHERE`; a `FOR UPDATE` read re-reads and re-checks its `WHERE`; a plain `UPDATE` writes the value it computed earlier, overwriting. At Repeatable Read / Serializable, if the row was changed by a transaction that committed after the waiter's snapshot, the waiter gets a **serialization failure**, is rolled back and retried **once** from `BEGIN`, with no competitor left.
5. **Serializable** also checks at `COMMIT`: if each transaction read something the other then changed (the plain two-doctors timeline), the later committer gets a serialization failure and retries.
6. **Crash** (Transfer only): T1 dies at step s4, before crediting B. At any transaction level its uncommitted debit is undone on restart (the WAL has no commit record). In autocommit the debit was already saved at s2 and stays.

### Controls (4)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Scenario | Segmented | `Transfer + audit` / `Like counter` / `Two doctors` | `Transfer + audit` | Which pair of transactions runs at the same time. |
| Isolation level | Segmented | `None (autocommit)` / `Read Uncommitted` / `Read Committed` / `Repeatable Read` / `Serializable` | `Read Committed` | How much each transaction may see of the other; None means no BEGIN at all. |
| Fix | Segmented | `Plain read-then-write` / `Atomic UPDATE` / `SELECT … FOR UPDATE` | `Plain read-then-write` | How the app's SQL is written; used by Like counter and Two doctors. |
| T1 crashes mid-transfer | Toggle | on / off | off | T1 dies after debiting A, before crediting B; used by Transfer + audit. |

`Segmented` and `Toggle` have no `disabled` prop. When a control doesn't apply, it stays visible, its stored value is kept, and its `ControlField` `value` reads `only used in Like counter and Two doctors` (Fix, in Transfer) or `only used in Transfer + audit` (Crash, in the other two).

### Model (pure `simulate()`, no randomness)

```
simulate(scenario, level, fix, crash) → {
  timeline: Row[],        // { step, t1, t2, committed, tone1, tone2 }
  finalValues, expected,  // strings, from the tables below
  anomaly: { name, why } | null,
  retries: 0 | 1,
  rolledBack: 'none' | 'T2 retried' | 'T1 (crash)' | 'T1 died, nothing undone',
  waits: 0 | 2 | 3,       // timeline rows in which a transaction's cell says "waiting"
  events: string[]
}
```

The outcome is a **lookup** into the three exact tables below (40 combinations), plus the timeline templates. Inputs are normalised first: an unknown option falls back to the default; `fix` is forced to `plain` when `scenario = transfer`; `crash` is forced to `false` unless `scenario = transfer`. The builder should unit-test every row of the outcome tables.

**Guards.** No division or floating point anywhere: all numbers are integers from the tables, so `NaN`/`Infinity` cannot occur; every displayed number still passes `finite()`. There is no rate, so no saturation label. Money shows as `$70`; counts as plain integers.

#### Timeline templates

**Transfer + audit** (crash off; Fix ignored)

| Step | T1 | T2 (auditor) | Committed A / B |
|---|---|---|---|
| s1 | `BEGIN` | `BEGIN` | $100 / $50 |
| s2 | debit A → $70 (uncommitted) | — | $100 / $50 |
| s3 | — | read A → see table | $100 / $50 |
| s4 | credit B → $80 (uncommitted) | — | $100 / $50 |
| s5 | `COMMIT` | — | $70 / $80 |
| s6 | — | read B → see table | $70 / $80 |
| s7 | — | read A again → see table | $70 / $80 |
| s8 | — | `COMMIT`; audit = first A + B | $70 / $80 |

Crash on: s4 reads `crashes before crediting B` (`rose`); at a transaction level the debit is undone and committed A / B stays **$100 / $50** from s4 on; s5 is `—`. In autocommit there is no `BEGIN`/`COMMIT`: the debit is saved at s2 (committed $70 / $50) and the credit at s4 ($70 / $80), or never if T1 crashes.

**Like counter, Plain** (transaction levels)

| Step | T1 | T2 | Committed likes |
|---|---|---|---|
| s1 | `BEGIN` | `BEGIN` | 10 |
| s2 | read → 10 | — | 10 |
| s3 | — | read → 10 | 10 |
| s4 | write 11 (row locked) | — | 10 |
| s5 | — | write 11 → **waiting** for T1's lock | 10 |
| s6 | `COMMIT` | **waiting** | 11 |
| s7 | — | RU/RC: write 11 goes in · RR/Ser: serialization failure, rolled back | 11 |
| s8 | — | RU/RC: `COMMIT` · RR/Ser: T2 retry: `BEGIN`, read → 11 | 11 |
| s9 | — | RR/Ser: write 12 | 11 |
| s10 | — | RR/Ser: `COMMIT` | 12 |

**Like counter, Atomic UPDATE**: s2, s3 are `—` (no read); s4 T1 `likes = likes + 1` → 11 (locked); s5 T2 same → **waiting**; s6 T1 `COMMIT` (11), T2 **waiting**; s7 RU/RC: T2 re-applies +1 to 11 → 12 · RR/Ser: serialization failure; s8 RU/RC: `COMMIT` (12) · RR/Ser: T2 retry: `BEGIN`, `likes = likes + 1` → 12; s9 RR/Ser: `COMMIT` (12).

**Like counter, FOR UPDATE**: s1 `BEGIN` both; s2 T1 read `FOR UPDATE` → 10 (locked); s3 T2 read `FOR UPDATE` → **waiting**; s4 T1 write 11, T2 **waiting**; s5 T1 `COMMIT` (11), T2 **waiting**; s6 RU/RC: T2's read returns 11 (locked) · RR/Ser: serialization failure; s7 RU/RC: write 12 · RR/Ser: T2 retry: `BEGIN`, read `FOR UPDATE` → 11; s8 RU/RC: `COMMIT` (12) · RR/Ser: write 12; s9 RR/Ser: `COMMIT` (12).

**Two doctors, Plain** (transaction levels)

| Step | T1 (Alice) | T2 (Bob) | Committed on call |
|---|---|---|---|
| s1 | `BEGIN` | `BEGIN` | Alice, Bob (2) |
| s2 | count → 2 | — | 2 |
| s3 | — | count → 2 | 2 |
| s4 | Alice off (her row locked) | — | 2 |
| s5 | — | Bob off (his row; no wait) | 2 |
| s6 | `COMMIT` | — | Bob (1) |
| s7 | — | None/RU/RC/RR: `COMMIT` → nobody (0) · Ser: serialization failure, rolled back | 0 or 1 |
| s8 | — | Ser: T2 retry: `BEGIN`, count → 1 | 1 |
| s9 | — | Ser: 1 < 2, stay on call; `COMMIT` | Bob (1) |

**Two doctors, Atomic UPDATE**: `shifts.on_call = 2`. s2, s3 `—`; s4 T1 conditional decrement → 1 row (count 1 uncommitted, locked), Alice off; s5 T2 same → **waiting**; s6 T1 `COMMIT` (count 1), T2 **waiting**; s7 RU/RC: T2 re-checks `on_call >= 2` on the new row → false → 0 rows, Bob stays · RR/Ser: serialization failure; s8 RU/RC: `COMMIT` · RR/Ser: T2 retry: `BEGIN`, decrement → 0 rows, Bob stays; s9 RR/Ser: `COMMIT`.

**Two doctors, FOR UPDATE**: s2 T1 locks the on-call rows → Alice, Bob (2); s3 T2 same → **waiting** (Alice's row is locked); s4 T1 Alice off, T2 **waiting**; s5 T1 `COMMIT` (Bob only), T2 **waiting**; s6 RU/RC: T2's read re-checks `on_call`, Alice no longer matches → Bob only (1) · RR/Ser: serialization failure; s7 RU/RC: 1 < 2, stay; `COMMIT` · RR/Ser: T2 retry: `BEGIN`, read → Bob (1); s8 RR/Ser: stay; `COMMIT`.

**Autocommit, all non-transfer timelines:** s2 T1 read, s3 T2 read, s4 T1 write (saved), s5 T2 write (saved). Plain and FOR UPDATE: both read 10 / both count 2. Atomic: s4 saves 11 / on_call 1, s5 then saves 12 / changes 0 rows.

#### Outcome tables (every combination)

**Transfer + audit** (expected: final total $150, audit $150)

| Level | Crash | T2 reads A, B, A again | Audit | Final A / B (total) | Anomaly | Rolled back | Waits |
|---|---|---|---|---|---|---|---|
| None | off | 70, 80, 70 | **$150** | $70 / $80 ($150) | none seen | none | 0 |
| None | on | 70, 50, 70 | **$120** | $70 / $50 (**$120**) | Half-done transfer (not atomic) | T1 died, nothing undone | 0 |
| Read Uncommitted | off | 70, 80, 70 | **$150** | $70 / $80 ($150) | Dirty read (harmless this time) | none | 0 |
| Read Uncommitted | on | 70, 50, 100 | **$120** | $100 / $50 ($150) | Dirty read | T1 (crash) | 0 |
| Read Committed | off | 100, 80, 70 | **$180** | $70 / $80 ($150) | Non-repeatable read | none | 0 |
| Read Committed | on | 100, 50, 100 | **$150** | $100 / $50 ($150) | none | T1 (crash) | 0 |
| Repeatable Read | off | 100, 50, 100 | **$150** | $70 / $80 ($150) | none | none | 0 |
| Repeatable Read | on | 100, 50, 100 | **$150** | $100 / $50 ($150) | none | T1 (crash) | 0 |
| Serializable | off | 100, 50, 100 | **$150** | $70 / $80 ($150) | none | none | 0 |
| Serializable | on | 100, 50, 100 | **$150** | $100 / $50 ($150) | none | T1 (crash) | 0 |

Arithmetic: audit = first A + B. None/off 70 + 80; None/on 70 + 50; RU/on 70 + 50 (A was 70 only inside T1, then rolled back); RC/off 100 + 80; RR/Ser: snapshot taken at s3, before T1 commits, so always 100 + 50.

**Like counter** (expected: 12)

| Level | Plain | Atomic UPDATE | FOR UPDATE |
|---|---|---|---|
| None | **11** · Lost update · 0 retries · 0 waits | **12** · none · 0 · 0 | **11** · Lost update · 0 · 0 |
| Read Uncommitted | **11** · Lost update · 0 · 2 | **12** · none · 0 · 2 | **12** · none · 0 · 3 |
| Read Committed | **11** · Lost update · 0 · 2 | **12** · none · 0 · 2 | **12** · none · 0 · 3 |
| Repeatable Read | **12** · none · 1 retry · 2 | **12** · none · 1 · 2 | **12** · none · 1 · 3 |
| Serializable | **12** · none · 1 retry · 2 | **12** · none · 1 · 2 | **12** · none · 1 · 3 |

**Two doctors** (expected: at least 1 on call)

| Level | Plain | Atomic UPDATE | FOR UPDATE |
|---|---|---|---|
| None | **0** · Write skew · 0 retries · 0 waits | **1** (Bob) · none · 0 · 0 | **0** · Write skew · 0 · 0 |
| Read Uncommitted | **0** · Write skew · 0 · 0 | **1** · none · 0 · 2 | **1** · none · 0 · 3 |
| Read Committed | **0** · Write skew · 0 · 0 | **1** · none · 0 · 2 | **1** · none · 0 · 3 |
| Repeatable Read | **0** · Write skew · 0 · 0 | **1** · none · 1 · 2 | **1** · none · 1 · 3 |
| Serializable | **1** (Bob) · none · 1 retry · 0 | **1** · none · 1 · 2 | **1** · none · 1 · 3 |

### Metrics row (5)

| Metric | Value | Tone |
|---|---|---|
| Final values | Transfer: `A $70 · B $80 · total $150`; Like counter: `likes 12`; Two doctors: `on call: Bob (1)` or `on call: nobody (0)` | neutral |
| Expected vs actual | Transfer: `total $150 → {total} · audit $150 → {audit}`; Counter: `expected 12 · got {likes}`; Doctors: `expected ≥ 1 · got {n}` | ok when all match, bad otherwise |
| Anomaly | `none`, `none seen` or the anomaly name; hint = its one-line why (from Events) | ok none; warn "none seen" and "Dirty read (harmless this time)"; bad otherwise |
| Rolled back / retried | `none`, `T2 retried once`, `T1 rolled back (crash)`, `T1 died, nothing undone` | ok none; warn retried; neutral crash rollback; bad nothing undone |
| Lock waits | `{waits} steps waiting` with hint "rows in which a transaction is blocked on another's row lock" | ok 0; warn > 0 |

### Presets (3)

Each sets all four controls (unused controls are set to their defaults).

| Name | Scenario | Level | Fix | Crash |
|---|---|---|---|---|
| Lost like | Like counter | Read Committed | Plain read-then-write | off |
| Crash mid-transfer | Transfer + audit | None (autocommit) | Plain read-then-write | on |
| Both doctors leave | Two doctors | Repeatable Read | Plain read-then-write | off |

**1. Lost like**

| Quantity | Why | Value |
|---|---|---|
| Reads | s2 T1 reads 10; s3 T2 reads 10 (T1 hasn't written) | 10, 10 |
| Waits | T2's write at s5 waits for T1's row lock through s6 | **2 steps waiting** |
| Final | T2 writes the 10 + 1 it computed at s3 over T1's 11 | **likes 11** |
| Expected vs actual | | **expected 12 · got 11** (bad) |
| Anomaly | | **Lost update** |
| Rolled back | Read Committed never rolls back on a changed row | **none** |

**2. Crash mid-transfer**

| Quantity | Why | Value |
|---|---|---|
| s2 | autocommit: the debit is saved on its own | committed A $70, B $50 |
| T2 reads | s3 A = 70; s4 T1 crashes; s6 B = 50; s7 A = 70 | 70, 50, 70 |
| Audit | 70 + 50 | **$120** |
| Final | nothing to undo | **A $70 · B $50 · total $120** |
| Expected vs actual | | **total $150 → $120 · audit $150 → $120** (bad) |
| Anomaly | | **Half-done transfer (not atomic)** |
| Rolled back | | **T1 died, nothing undone** (bad) |
| Lock waits | | **0** |

**3. Both doctors leave**

| Quantity | Why | Value |
|---|---|---|
| Counts | s2 Alice counts 2; s3 Bob counts 2 (his snapshot, taken at s3, has both) | 2, 2 |
| Writes | s4 Alice's row, s5 Bob's row: different rows, no lock clash | 0 waits |
| Commits | s6 T1, s7 T2: neither changed a row the other changed, so Repeatable Read sees no conflict | both commit |
| Final | | **on call: nobody (0)** |
| Expected vs actual | | **expected ≥ 1 · got 0** (bad) |
| Anomaly | | **Write skew** |
| Rolled back / waits | | **none · 0** |

Default state (no preset): Transfer + audit, Read Committed, Plain, crash off → reads **100, 80, 70**, audit **$180**, final **A $70 · B $80 · total $150**, anomaly **Non-repeatable read**, rolled back **none**, waits **0**.

### Try This in 60 Seconds (3 missions)

1. Load **Lost like**: **11** likes with **2** steps waiting: the transaction made T2 wait but didn't save the like. Set Fix to `Atomic UPDATE`: **12**, still **2** waits, **0** retries. Now set Fix back to `Plain` and Level to `Repeatable Read`: **12** again, but by rolling T2 back and retrying **once**.
2. Load **Crash mid-transfer**: total **$120**, $30 gone. Set Level to `Read Committed`: total **$150**, T1 rolled back by the crash. Turn Crash off: total **$150**, but the auditor reports **$180** (it read A as 100, then 70). Set Level to `Repeatable Read`: audit **$150**.
3. Load **Both doctors leave**: **0** on call, and Repeatable Read saw nothing wrong. Set Level to `Serializable`: **1** on call, **1** retry, **0** waits. Set Level to `Read Committed` and Fix to `SELECT … FOR UPDATE`: **1** on call, **0** retries, **3** waits. Now set Level to `None`: back to **0**, because the lock was released as soon as each `SELECT` ended.

Arithmetic for the missions: all values are rows of the outcome tables. (1) Counter RC Atomic: 12 · 0 · 2; Counter RR Plain: 12 · 1 · 2. (2) Transfer RC/on: reads 100, 50, 100, audit 150, final $100 / $50; RC/off: 100 + 80 = 180; RR/off: 100 + 50 = 150. (3) Doctors Ser Plain: 1 · 1 · 0; RC FOR UPDATE: 1 · 0 · 3; None FOR UPDATE: 0 · 0 · 0.

### Explain why (events, one line each)

Transfer + audit:
- None, crash off: "No transaction: T1's debit was saved by itself at step 2, so until step 4 anyone reading saw A $70 + B $50 = $120. It ended at $150 only because nothing crashed."
- None, crash on: "No transaction: the debit of A was saved by itself and the credit never ran. There is nothing to roll back, so $30 is gone: total $120."
- Read Uncommitted (both): "Dirty read: at Read Uncommitted the auditor read A = $70 at step 3, before T1 committed."
- Read Uncommitted, crash off: "T1 committed afterwards, so the $70 happened to become real and the audit came out right ($150). That was luck."
- Read Uncommitted, crash on: "T1 then crashed and was rolled back, so the audit added up a $70 that never existed: $120 instead of $150."
- Read Committed, crash off: "Non-repeatable read: the auditor read A = $100 (last committed) at step 3 and $70 at step 7, because T1 committed in between. Its first A plus B = $80 reports $180."
- Any transaction level, crash on: "T1 crashed before COMMIT. On restart the write-ahead log has no commit record for it, so its debit of A is undone: A $100, B $50, total $150. All or nothing."
- Repeatable Read or Serializable: "Snapshot: the auditor sees the database as it was at its first read (step 3), A $100 and B $50, every time it reads, and never waits for T1."
- Read Committed / RR / Ser (any): "The auditor read A while T1 held its new value: MVCC handed it the last committed version instead of making it wait."
- Fix ≠ Plain: "Fix only changes Like counter and Two doctors; the transfer already uses one-statement updates."

Like counter:
- Lost update: "Lost update: both transactions read 10 and each wrote 10 + 1 = 11, so one like vanished."
- Lost update at RU/RC: "Being inside a transaction didn't help: at {level} T2 waited for T1's lock, then overwrote T1's 11 with the 11 it computed from its old read."
- None with FOR UPDATE (counter or doctors): "Without a transaction, FOR UPDATE's lock is released the moment the SELECT finishes, so it protects nothing."
- RR/Ser (any fix): "Serialization failure: T2 tried to change a row that T1 changed and committed after T2's snapshot. The database rolled T2 back and the retry started from the new value."
- Atomic at RU/RC: "Atomic UPDATE: likes = likes + 1 reads and writes in one step; after the wait T2 added 1 to the committed 11, giving 12 with no retry."
- Atomic at None: "A single statement is its own tiny transaction, so the atomic UPDATE is correct even without BEGIN: 12, and nothing waits."
- FOR UPDATE at RU/RC: "FOR UPDATE locked the row at read time: T2's read waited for T1's COMMIT, then read 11 instead of 10."
- `waits > 0`: "T2 spent {waits} steps waiting for T1's row lock: only one transaction can change a row at a time, and locks are held until COMMIT."

Two doctors:
- Write skew: "Write skew: each doctor counted 2 on call, then each went off call on their own row. No row was written twice, so row locks never clashed: nobody is on call."
- Write skew at RR: "Repeatable Read stops lost updates, not write skew: the snapshot checks rows you both *wrote*, and these two wrote different rows."
- Serializable, Plain: "Serializable spotted that each transaction read a row the other changed, a result no one-at-a-time order gives, and rolled T2 back at COMMIT. The retry counted 1, so Bob stayed."
- Atomic at RU/RC/None: "One shared count row turns two separate decisions into writes to the same row: T2 went second, found on_call = 1 and changed 0 rows."
- FOR UPDATE at RU/RC: "Locking the rows you read: T2's count waited for T1, then saw only Bob on call (1), so Bob stayed."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. Put every group of writes that must happen together (debit and credit) in one transaction, keep it short, and never wait for a network call or a user inside it.
2. Change one row with one atomic `UPDATE` (`SET n = n + 1`, `WHERE balance >= 30`); when a decision reads several rows, lock what you read with `FOR UPDATE` or run that transaction as Serializable.
3. Know your database's default level, and wrap transactions in a retry loop that restarts the whole transaction on a serialization failure or deadlock.

### Mainstream tools (indicative; from memory, not verified against sources)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| PostgreSQL (oss) | Relational database with MVCC; default Read Committed; Repeatable Read is snapshot isolation; Serializable is real serializability (SSI) | Readers never wait for writers; real Serializable without heavy locking | Read Uncommitted behaves as Read Committed; Repeatable Read and Serializable throw serialization failures (`40001`) you must retry; long-open transactions keep old row versions around |
| MySQL with InnoDB (oss) | Relational database with MVCC; default Repeatable Read | Snapshot reads by default; deadlocks detected at once, one transaction rolled back (error 1213) | Its Repeatable Read still loses a read-then-write update, because `UPDATE` uses the latest row; extra locking around ranges can cause surprise waits and deadlocks |
| Microsoft SQL Server (commercial; Azure SQL) | Relational database; default Read Committed implemented with locks | Optional `READ_COMMITTED_SNAPSHOT` and `SNAPSHOT` isolation switch reads to row versions | With plain locking Read Committed, readers wait for writers; Read Uncommitted (`NOLOCK`) really does give dirty reads |
| Oracle Database (commercial) | Relational database with MVCC; default Read Committed | Readers never block writers; mature tooling | No Repeatable Read; its `SERIALIZABLE` is snapshot isolation, so write skew is still possible (`ORA-08177` on a concurrent update) |
| CockroachDB (oss core / managed) | Distributed SQL database; Serializable by default | Correct-by-default transactions even across machines | Clients must retry `40001` errors, and contended rows retry often; newer versions also offer Read Committed (indicative) |
| MongoDB (oss / Atlas) | Document database; single-document writes are atomic, multi-document transactions since 4.0 | Changing one document is atomic without a transaction; snapshot reads inside a transaction | Multi-document transactions have a default 60 s limit (indicative) and fail with write conflicts you retry (`TransientTransactionError`); designing so one document holds what changes together is cheaper |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-09-isolation-levels`

| Plain-English intuition | Mastery term |
|---|---|
| "Both flatmates read £40 and each wrote their own total" | Lost update in a read-modify-write; fixed by atomic update, `SELECT … FOR UPDATE` or a version check |
| "Each doctor checked, then changed only their own row" | Write skew: a multi-row invariant broken under snapshot isolation; fixed by SSI, locking the read set, or materialising the conflict in one row |
| "Readers see the last signed line instead of waiting" | MVCC snapshot visibility; the oldest open snapshot holds back cleanup of old versions |
| "Nobody else opens the book while I'm doing my sums" | Pessimistic concurrency control (row locks, 2PL): the cost is lock waits and deadlocks |
| "The database says 'start again'" | Optimistic concurrency / SSI: serialization failure (`40001`), abort rate and retry amplification |
| "Same name, different rules in each database" | Engine-specific isolation semantics (PostgreSQL RC vs MySQL RR vs Oracle SERIALIZABLE = snapshot) |

What changes at massive scale (`changes`, exactly 3):

1. Retries stop being rare: on one hot row the rollback rate climbs towards 100% and only about one transaction commits per hold time, so you redesign the data (atomic updates, split the row) instead of choosing a stronger level.
2. Long transactions and forgotten open sessions keep old row versions alive, so tables bloat and reads slow down; teams set transaction timeouts and watch the oldest open snapshot.
3. The isolation level becomes a per-transaction decision made from a written list of invariants and the exact behaviour of your engine's default, not one global setting.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f18-transactions-acid-101-`)

**`f18-transactions-acid-101-q1` (scenario).** A campus café app gives 10 loyalty points per purchase. The code runs `BEGIN; SELECT points FROM users WHERE id = 7;` adds 10 in the app, then `UPDATE users SET points = :new WHERE id = 7; COMMIT;` on PostgreSQL with its default level. Student 7 has **50** points and makes two purchases at the same instant from two tills. Afterwards they have **60**. What is the best fix?
- A. Nothing to fix in SQL: it is already inside a transaction, so the two tills must have sent one request.
- B. Replace the read and write with one statement: `UPDATE users SET points = points + 10 WHERE id = 7`. **(correct)**
- C. Switch to Read Uncommitted so each till sees the other's new value sooner.
- D. Add an index on `users.id` so the update runs faster than the other till.
- *Hint:* Write out what each till read and what each wrote. At Read Committed, what does the second writer do after it waits?
- *Explanation:* Both tills read 50 and each wrote 50 + 10 = 60: a lost update. At Read Committed (PostgreSQL's default) the second `UPDATE` waits for the first's lock, then writes the 60 it already computed. One atomic statement adds 10 to whatever is committed when its turn comes, giving 70 (B). A is wrong: a transaction gives all-or-nothing, not protection from a concurrent read-then-write. C is worse: Read Uncommitted allows dirty reads and still lets both read 50 if neither has written yet. D can't help: `id` is the primary key and already indexed (F04), and racing faster only changes which till loses.

**`f18-transactions-acid-101-q2` (scenario).** At least one TA must staff the help desk. Priya and Sam are both signed in. Each one's "sign off" button runs, at Repeatable Read: count TAs signed in; if ≥ 2, set *my own* row to signed out; commit. Both click at the same moment and both are signed out. Which change prevents this?
- A. Nothing: Repeatable Read uses a snapshot, so this can't happen; it must be a bug in the button.
- B. Run the sign-off as Serializable with a retry loop (or lock every signed-in TA's row with `SELECT … FOR UPDATE` before counting). **(correct)**
- C. Make each update atomic: `UPDATE tas SET signed_in = false WHERE name = :me`.
- D. Lower the level to Read Committed so each transaction sees the other's change.
- *Hint:* Which rows did each transaction write? Did they ever write the same row?
- *Explanation:* This is write skew: both counted 2 and each changed a different row, so neither a snapshot nor a row lock sees a clash. Serializable rolls one back at commit, and its retry counts 1 and stays; locking all the rows you counted makes the second count wait and then see 1 (B). A is exactly the trap: Repeatable Read stops lost updates and non-repeatable reads, not write skew. C is already what they do; the update is to their *own* row, and the problem is the count. D lets each see only committed changes, and neither committed before the other counted, so both still sign off.

**`f18-transactions-acid-101-q3` (scenario).** T1 moves $20 from account A to B: it updates A first, then B. At the same moment T2 moves $10 from B to A: it updates B first, then A. A has $100 and B $50. What happens?
- A. Both wait for each other forever, and the app hangs until someone restarts the database.
- B. Both commit, but one transfer overwrites the other and the total is no longer $150.
- C. The database detects that each holds the lock the other needs, rolls one back with a deadlock error, and the app should retry it; always locking the lower account id first prevents it. **(correct)**
- D. The database merges the two transfers into one $10 transfer from A to B.
- *Hint:* T1 holds A's lock and wants B's; T2 holds B's and wants A's. Who can move first?
- *Explanation:* This is a deadlock. The database checks for wait cycles (PostgreSQL after about 1 s, indicative), rolls one transaction back and lets the other finish; after the retry A = 100 − 20 + 10 = $90 and B = 50 + 20 − 10 = $60, total $150 (C). Locking accounts in a fixed order (lower id first) means both start with the same row, so one simply waits instead. A ignores deadlock detection. B can't happen: both use atomic updates under row locks, and one is rolled back entirely. D isn't something databases do; each transaction is all-or-nothing on its own.

**`f18-transactions-acid-101-q4` (scenario).** A transfer runs `BEGIN; debit A $30; credit B $30; COMMIT;` and the app receives "OK". **2 ms** later the server loses power. The table pages for A and B had been changed only in RAM. After restart, what do you see?
- A. A $100, B $50: the change was only in RAM, so it is lost.
- B. A $70, B $80: the commit record was flushed to the write-ahead log on disk before "OK", and recovery redoes the change. **(correct)**
- C. A $70, B $50: only the debit had reached disk.
- D. It depends on luck: there is no way to know.
- *Hint:* What does the database wait for before it answers "OK" to `COMMIT`?
- *Explanation:* `COMMIT` returns only after the log, with the commit record, is on disk; on restart the database replays committed work into the tables (B). A confuses the table pages (written later) with the log (written first). C would break atomicity: recovery redoes or undoes a transaction as a whole, never half. D is wrong because durability is exactly this promise, at default settings; settings that skip the flush can lose the last few commits, and a dead disk needs a replica (F09).

### Mini-design prompt (`defend`-style, id `f18-transactions-acid-101-design`)

**Prompt.** "CampusWallet" lets students top up a balance by card, pay at campus cafés, and send money to each other. It has **10,000** users today and plans for **1,000,000** (a national chain of campus cafés). Every café payment goes into one merchant account, `dining`. Choose the transaction boundaries for a purchase, a transfer and a top-up; the isolation level; which updates are atomic and how; how retries and deadlocks are handled; and estimate how busy the `dining` balance row is at the lunch peak at both sizes. Show the arithmetic.

**Numbers (indicative).** Per student per day: 2 café purchases, 0.5 transfers, 0.5 top-ups. 40% of the day's purchases happen in the lunch hour. A purchase transaction takes **5 ms** from its first statement to `COMMIT` (including the log flush); a row lock is held from the statement that changes the row until `COMMIT`, so updating `dining` **last** holds its lock about **1 ms**. Rules: no balance below $0; every payment is recorded once in a `ledger` table.

**Walkthrough answer.**
1. **Volumes.** 10,000 users: purchases 20,000/day, transfers 5,000, top-ups 5,000 → **30,000/day**. Lunch: 0.4 × 20,000 = 8,000 in 3,600 s = **2.2/s**. At 1,000,000: purchases 2,000,000/day; lunch 800,000 ÷ 3,600 = **222.2/s**; transfers 500,000 ÷ 86,400 = **5.8/s**, top-ups **5.8/s**; peak ≈ **234/s** in total, comfortably one database (F08).
2. **Purchase boundary.** One transaction: `BEGIN;` `UPDATE wallets SET balance = balance - 4.50 WHERE id = :student AND balance >= 4.50` (0 rows → insufficient funds → `ROLLBACK`); `INSERT INTO ledger …`; `UPDATE wallets SET balance = balance + 4.50 WHERE id = 'dining'`; `COMMIT`. Add `CHECK (balance >= 0)` as a backstop. All-or-nothing: no debit without the credit and the ledger row.
3. **Isolation level.** Read Committed (PostgreSQL's default) is enough, because every balance change is an atomic `UPDATE` that re-reads the committed row after waiting: no lost updates, and concurrent purchases at `dining` wait rather than fail. At Repeatable Read the same purchases would be rolled back and retried whenever `dining` changed under them (Play: Like counter, Atomic, RR).
4. **The hot row: `dining`.** Busy share ≈ arrivals × hold time. Today: 2.2/s × 0.005 s = **1.1%** even with the full 5 ms hold. At 1,000,000 with `dining` updated *first*: 222.2 × 0.005 = **1.11 → 111%**: more lock time than a second has, a queue that grows by 222.2 − 200 = 22.2 purchases every second. Update it *last*: 222.2 × 0.001 = **22%** (ceiling 1,000/s, 4.5× headroom). Growth beyond that: split `dining` into 10 rows chosen by `student_id mod 10` (each 22.2/s × 1 ms = **2.2%**) and report the balance as their sum.
5. **Retries at RR instead.** At Repeatable Read about 22% of lunch purchases would find `dining` changed after their snapshot and be retried, adding about 22% more transactions exactly at the peak. Another reason to stay at Read Committed with atomic updates.
6. **Transfers and deadlocks.** A transfer is debit (conditional) + credit + ledger in one transaction. Two opposite transfers between the same students can deadlock, so update the **lower wallet id first**. At 5.8/s spread over 1,000,000 wallets this is rare, but the code still catches "deadlock detected" and retries.
7. **Retry loop.** Wrap each transaction: on a serialization failure or deadlock error, `ROLLBACK` and rerun the **whole** transaction, up to 3 times with a short pause. The client sends a request id (F02 idempotency) stored with a unique constraint on the ledger row, so a client that times out and resends doesn't pay twice.
8. **Top-ups.** Charge the card with the payment provider **outside** the transaction (never hold locks during an HTTP call), then record the top-up in a short transaction keyed by the provider's payment id. Making the provider and your database agree when one of them fails is F26.
9. **Reports.** The finance "total money in all wallets" report runs at Repeatable Read so it sees one snapshot, not a total that is off by a transfer in flight (non-repeatable read).

**Self-check rubric.**
- You put the debit, credit and ledger row of each payment in one transaction and kept side effects (card charge) outside it.
- You made every balance change an atomic conditional `UPDATE` and named a constraint as a backstop.
- You chose an isolation level per transaction with a reason (Read Committed for atomic updates, Repeatable Read for the report) and said what the stronger level would cost.
- You computed the `dining` row's busy share at both sizes and fixed the hot row (update it last, then split it), not by picking a stronger level.
- You handled deadlocks (lock order) and retries (whole transaction, idempotent request id).

### Glossary (10 terms; every `<Term>` used in the chapter appears here, text identical to the `def`)

| Term | Plain-English definition |
|---|---|
| Transaction | A group of reads and writes that the database treats as one unit: between BEGIN and COMMIT, either all of it is saved or, on ROLLBACK or a crash, none of it. |
| ACID | Four promises a transaction makes: Atomicity (all or nothing), Consistency (your rules still hold), Isolation (others don't see half-done work), Durability (committed means it survives a crash). |
| Write-ahead log | An append-only file where the database records every change, and finally a commit record, and flushes it to disk before saying 'committed'; after a crash it replays committed work and undoes the rest. |
| Isolation level | A setting that says how much one transaction may see of others running at the same time; stronger levels (Read Committed → Repeatable Read → Serializable) prevent more anomalies but wait or retry more. |
| Dirty read | Reading a value another transaction has written but not yet committed, which may still be rolled back, so you saw a number that never officially existed. |
| Non-repeatable read | Reading the same row twice inside one transaction and getting two different values, because another transaction committed a change in between. |
| Lost update | Two transactions read the same value and each writes back a new value computed from it, so the second write wipes out the first: two likes on 10 give 11. |
| Write skew | Two transactions each check a rule that spans several rows, then each changes a different row; each change was fine alone, but together they break the rule (both on-call doctors leave). |
| MVCC | Multi-version concurrency control: the database keeps older committed versions of a row so readers see a consistent version (a snapshot) instead of waiting for writers. |
| Deadlock | Two transactions each hold a lock the other needs, so both would wait forever; the database detects it, aborts one, and that one must be retried. |

---

## Open questions

1. **One engine's rules, labelled.** The sandbox follows PostgreSQL's MVCC behaviour for Read Committed, Repeatable Read and Serializable, but shows **textbook** Read Uncommitted (dirty reads, as in SQL Server's `NOLOCK`), because PostgreSQL treats it as Read Committed and the dirty read would otherwise be invisible. The sandbox description must say so. MySQL InnoDB would differ in the Like counter at Repeatable Read (Plain → 11, Atomic → 12 with no retry); this is stated in card 7, myth 4 and the tools table, not simulated (an Engine switch would be a fifth control).
2. **Five-option level control.** The brief suggested four levels; `Read Uncommitted` was added so the dirty read can be replayed. If the Segmented control is too wide, drop it and move the dirty-read timeline to card 4 only (the transfer table then has 8 rows).
3. **One interleaving per scenario.** Each scenario replays one fixed schedule chosen to expose its anomaly. Other interleavings (for example T2 reading before T1 starts) would show no anomaly at all; the sandbox description should say "this is one unlucky timing; most timings are fine, which is why these bugs pass tests" (F06's myth).
4. **Serializable timing.** In the plain two-doctors timeline, PostgreSQL's SSI may raise the serialization failure at T2's `UPDATE` or at its `COMMIT`; the sandbox shows it at `COMMIT` (s7). Only one retry is ever needed because the competitor has finished. The RR/Ser failure on the **atomic** like counter (PostgreSQL raises "could not serialize access due to concurrent update" even for `likes = likes + 1`) is real PostgreSQL behaviour and is the reason the mini-design stays at Read Committed.
5. **Fix and Crash apply to different scenarios.** Fix is ignored for the transfer (its statements are already atomic `UPDATE`s) and Crash only applies to the transfer, giving 10 + 15 + 15 = 40 exact outcomes. A crash in the like counter (expected becomes 11) was left out to keep the tables checkable.
6. **Deadlocks are not in the sandbox.** They are taught in card 8, q3 and the mini-design; a two-transfers scenario would add a fourth Scenario option and 15 more rows.
7. **Indicative figures, from memory.** About 1 ms per commit flush, PostgreSQL's ~1 s deadlock check (`deadlock_timeout`), default levels per engine (PostgreSQL/Oracle/SQL Server Read Committed, MySQL Repeatable Read, CockroachDB Serializable, Azure SQL defaulting to `READ_COMMITTED_SNAPSHOT`), CockroachDB offering Read Committed in newer versions, MySQL error 1213, Oracle `ORA-08177`, MongoDB's 60 s transaction limit and `TransientTransactionError` were not checked against current docs.
8. **Cross-references.** F02 (idempotent request id), F04 (`UPDATE … WHERE`, primary key, index), F06 (race condition, likes lost update, one-statement fix: built on, not repeated; F06 used 41 → 42, this chapter uses 10 → 11 inside transactions), F08 (peak sizing), F09 (replicas for a dead disk), F19 (booking named once in card 6's gotcha), F22 (WAL format not taught), F26 (across two databases; the card top-up), F27 (ledger table named only). The analogy (flatmates' budget book) does not repeat F01–F17's or F19's.
