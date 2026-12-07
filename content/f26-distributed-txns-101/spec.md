---
slug: f26-distributed-txns-101
id: F26
title: "Distributed Transactions 101"
phase: 2
bridges_to: mastery-17-distributed-transactions
---

# F26: Distributed Transactions 101

Summary line for the chapter header: *When one checkout touches three services, each with its own database, one `BEGIN … COMMIT` can't cover it: see how a crash between two writes leaves them disagreeing, how two-phase commit gets everyone to vote and then pays in held locks, how a saga undoes finished steps with compensations, and how an outbox keeps the "order placed" event from getting lost.*

Every outcome in this chapter comes from **fixed, fully written-out checkout timelines** (Tab 2), so each number can be checked by hand. Round-trip times, commit times, timeouts, relay delays and failure rates are **indicative** toy constants, chosen so the arithmetic is easy to check by hand. Real services, networks and databases vary widely.

**Batch scope.** F26 owns why one database transaction (F18) stops working when a checkout touches three services, each with its own database (orders, payments, inventory); the **dual-write** problem (save the order, then publish "order confirmed": a crash in between leaves them disagreeing) on a toy timeline; **two-phase commit** (a coordinator asks every participant to prepare, which means lock and promise, then tells all of them to commit), its cost (2 round trips, with locks held across them) and its **blocking** problem when the coordinator crashes after prepare, with toy numbers; **sagas** (a chain of local transactions, each with a compensating action run in reverse on failure); orchestration vs choreography at one-card depth; what sagas give up (no isolation: others see the in-between state; compensations are not perfect undo); the **transactional outbox** (the event row is written in the same local transaction, a relay publishes it later, at-least-once, so consumers must be idempotent: F14); and the eventual consistency window. It does **not** re-teach ACID, isolation levels or locks within one database (F18: referenced), consensus or Raft (F24: one line, "2PC is not consensus: it blocks instead of electing"), queue internals or offsets (F14), payments, ledgers, authorisation vs capture or reconciliation (F27: the payment step is a black box that says "charged" or "refunded"), seat holds (F19), or Mastery depth (M17): three-phase commit, Percolator / Spanner internals, saga semantic locks, the pivot transaction and TCC are named at most.

### Terms used (wrap the first use in `<Term>`; all 10 are in the glossary)

Distributed transaction · Dual write · Two-phase commit (2PC) · Prepare · In-doubt transaction · Saga · Compensating action · Orchestration · Choreography · Transactional outbox

"Coordinator", "participant", "vote", "abort", "relay", "poll", "consistency window", "in-between state", "timeout", "change data capture (CDC)" and "processed-events table" are explained inline in plain words, not wrapped in `<Term>`, to keep distinct Terms at 10. "Transaction", "ACID", "write-ahead log", "row lock" and "deadlock" (F18), "message broker", "at-least-once delivery" and "consumer" (F14), "idempotent" (F02, F06), "idempotency key" (F19, F25), "eventual consistency" (F11), "consensus" (F24), "conditional update" (F19), "poll interval" (F25) and "peak factor" (F08) are earlier chapters' terms and are used unwrapped with a pointer. **Word clash:** F11's Term *Coordinator* is the node that forwards one read or write to a key's copies; here "coordinator" is the service that runs the 2PC vote. Card 3 says "same word, different job".

### Toy setup (used across Learn and Play)

**Union Shop**, the campus merch app. One checkout touches three services, each with **its own database**, plus a broker:

| Service | Its data (before Ana's checkout) | Its step |
|---|---|---|
| Orders (runs the checkout) | `orders`: empty; next id **501** | create order 501 (Ana, 1 hoodie, **$25**) |
| Payments (a black box; how it moves money is F27) | Ana's wallet **$40** | charge $25 / refund $25 |
| Inventory | `stock`: hoodie = **3** | reserve 1 (`UPDATE stock SET qty = qty - 1 WHERE item = 'hoodie' AND qty >= 1`, F19's conditional update) / release 1 |
| Broker (F14) → Email service | — | "OrderConfirmed 501" → email "Thanks, Ana" |

Toy constants (indicative): one call between services = **r = 10 ms** round trip (it includes the other side's processing); one local transaction with its commit flush = **c = 5 ms**; publishing to the broker = one round trip, **r**.

---

## Tab 1: Learn

### Before You Start

1. From F18: inside **one** database, `BEGIN … COMMIT` makes several writes all-or-nothing, and a row lock is held until `COMMIT`, so other transactions wanting that row wait.
2. From F14: a broker delivers each message at least once, so a consumer may see the same message twice and must be idempotent (skip a message id it has already processed).
3. From F19: an idempotency key lets a server recognise a repeated request and return the first result instead of doing the work again.

### Everyday Analogy

At a wedding, the officiant asks "Do you?" and waits for "I do", asks the other person and waits again, and only then says "I now pronounce you…": nobody is married until everyone has agreed, but if the officiant faints right after the second "I do", everyone stands there frozen, unable to leave or to marry themselves. Booking a holiday yourself works differently: you book the flight, then the hotel, then the car, and if the car is sold out you cancel the hotel and the flight, perhaps paying a cancellation fee. The analogy breaks down on speed and count: a checkout runs these steps in milliseconds, thousands of times an hour, and the "guests" are databases that can crash at any line.

### Why This Exists

**Problem.** A checkout writes to three databases that belong to three services. F18's transaction only covers one database, so a crash between "charge Ana" and "reserve the hoodie" leaves her charged with nothing reserved, and "save the order, then publish the event" can lose the event.

**Fix.** Either make every database vote first and commit together (two-phase commit), or run each step as its own local transaction and undo the finished ones with compensations if a later step fails (a saga). Write events into the same local transaction as the change (an outbox) and let a relay publish them.

**When not to use it.** If all the data fits in one database, keep it there and use one transaction. Splitting a 10,000-user app into services just to need this is a cost, not a feature.

*(≈ 140 words.)*

### Follow One Request (StepTrace)

Toy setup: Union Shop, saga with an outbox, r = 10 ms, c = 5 ms. Ana buys 1 hoodie for $25.

| # | label | detail |
|---|---|---|
| 1 | Create order | Orders inserts order **501** with status `pending` in its own database: one local transaction, done at **5 ms**. |
| 2 | Charge | Orders calls Payments with idempotency key `ord-501`: Ana's wallet **$40 → $15**, committed in Payments' database. Done at 5 + 10 + 5 = **20 ms**. |
| 3 | Reserve | Orders calls Inventory: hoodie **3 → 2**, committed in Inventory's database. Done at **35 ms**. Three databases, three separate commits, no shared `BEGIN`. |
| 4 | Confirm + outbox | One local transaction in Orders: order 501 → `confirmed` **and** a row `event 9001: OrderConfirmed 501` in the `outbox` table. Ana sees "Order confirmed" at **40 ms**. |
| 5 | Relay publishes | The relay checks the outbox every second; at **1,040 ms** it publishes event 9001, the Email service sends **1** email, and the row is marked sent. For **1,020 ms** (20 → 1,040) the services did not all agree yet: the consistency window. |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **One checkout, three databases**
   - *definition:* A <Term def="A change that must happen in several databases or services as one all-or-nothing unit, such as charging a wallet in one database and reserving stock in another.">distributed transaction</Term> is a change that must land in several databases as one unit. F18's `BEGIN … COMMIT` only reaches inside one database: Orders can't roll back a commit that already happened in Payments' database.
   - *example:* Orders inserts order 501, Payments charges $25 (wallet $40 → $15, committed), and Orders crashes before calling Inventory. Result: order 501 says confirmed, Ana has paid **$25**, stock is still **3**, and nothing in any one database is "half done", so no database will undo anything on restart.
   - *gotcha:* Each service's own transaction still matters (the charge itself is all-or-nothing inside Payments). What's missing is a promise that spans them, and every fix in this chapter trades something for it.

2. **The dual-write problem**
   - *definition:* A <Term def="Writing the same fact to two separate systems one after the other (say, the database and then the message broker) with no transaction covering both, so a crash in between leaves them disagreeing.">dual write</Term> is saving the same fact in two places one after the other: commit the order in the database, then publish "OrderConfirmed" to the broker. A crash in the gap leaves one done and the other not.
   - *example:* Commit at **40 ms**, publish would finish at **50 ms**; a deploy kills the process at **45 ms**. Order 501 is confirmed, Ana is charged, and the Email service never hears of it. Reverse the order (publish, then commit) and a failed commit gives an email for an order that doesn't exist. At 10,000 orders a day and 1 crash in that gap per 10,000 (indicative), that is **1** lost event a day, **365** a year.
   - *gotcha:* "Retry the publish if it fails" needs a process that is still alive to retry. A crash forgets the retry, and nothing in the database records that a publish was owed (card 8 fixes this).

3. **Two-phase commit: vote, then commit**
   - *definition:* <Term def="A protocol where a coordinator first asks every participant to prepare (do the work, save it durably, lock the rows and promise it can commit), and only if all vote yes tells them all to commit; any 'no' makes everyone abort.">Two-phase commit (2PC)</Term> has a coordinator (here the Orders service; F11's coordinator is a different job with the same name) and participants (the databases). Phase 1: every participant must <Term def="The first phase of 2PC: a participant does its part, writes it to its log, keeps the rows locked and votes 'yes, I can commit'; after that it may not change its mind on its own.">prepare</Term>: do its work, write it to its log, keep its rows locked and vote yes or no. The coordinator writes its decision to its own log. Phase 2: it tells everyone "commit" (or "abort" if anyone said no).
   - *example:* r = 10, c = 5, prepares sent in parallel: phase 1 = 10 + 5 = 15 ms, decision written = 5 ms, phase 2 = 10 + 5 = 15 ms: **35 ms** = 2 round trips + 3 writes, then 10 ms to publish = **45 ms**. The hoodie's stock row stays locked from its prepare to its commit: 5 + 5 + 5 + 10 = **25 ms**, against **5 ms** for one local transaction. Out of stock: Inventory votes no, everyone aborts, Ana is **never** charged.
   - *gotcha:* Every participant must speak the prepare protocol. A card network, an email provider or a Kafka broker can't be asked to "prepare and wait", so the event publish in the sandbox is still a dual write even with 2PC.

4. **The blocking problem: frozen at the altar**
   - *definition:* A participant that voted yes is in an <Term def="A participant's state in 2PC after it voted yes but before it hears commit or abort: it must keep its locks and wait, because deciding alone could disagree with the others.">in-doubt transaction</Term> until it hears the decision. It can't commit alone (someone else may have voted no) and can't abort alone (the others may already have committed), so it waits, holding its locks.
   - *example:* The coordinator writes "commit 501" and crashes before telling anyone; it is down for **60 s**. The hoodie row stays locked 60,000 + 25 = **60,025 ms**. At **2** hoodie checkouts per second, 2 × 60.025 = **120** other buyers wait on that row and time out. Down 10 minutes: **1,200**.
   - *gotcha:* 2PC is not consensus (F24): when its coordinator dies it blocks instead of electing a new one. Real systems replicate the coordinator's log so another machine can finish the job (M17); a single coordinator on one machine is the classic outage.

5. **Saga: local steps plus compensations**
   - *definition:* A <Term def="A multi-step change run as a chain of local transactions, one per service, where each step has a compensating action; if a later step fails, the finished steps are compensated in reverse order.">saga</Term> runs each step as its own local transaction and commits it at once. Each step has a <Term def="A new transaction that semantically undoes an earlier, already-committed step, such as refunding a charge or releasing reserved stock; it is a business action, not a rollback.">compensating action</Term>: refund for charge, release for reserve. If step 3 fails, compensate steps 2 and 1 in reverse.
   - *example:* The last hoodie is gone (stock **0**). Create order 501 pending (5 ms), charge $25 (done at **20 ms**, wallet $15), reserve fails with 0 rows (35 ms), refund $25 (50 ms, wallet back to **$40**), mark order cancelled (**55 ms**). **1** compensation; locks only ever held for 5 ms inside each local transaction.
   - *gotcha:* A compensation must succeed eventually, so it is retried until it does, and it must be idempotent: refund with key `ord-501-refund` sent twice = **1** refund. A timeout is not a "no": if the charge call times out, the charge may have happened, so the saga sends the refund (keyed) anyway.

6. **What a saga gives up**
   - *definition:* A saga has no isolation across services: between steps, other users and screens see the in-between state (charged, order still pending). And a compensation is a new action, not an undo: anything visible outside (an email, a statement line, a fee) stays.
   - *example:* In the out-of-stock run, for **35 ms** (20 → 55) Ana's wallet shows **$15** with no hoodie; a $20 coffee she buys in that window is refused. If the orchestrator crashes for 60 s right after the charge, that window lasts **60.0 s**. Holiday version: the flight refund keeps a fee. Ordering helps: reserve stock first, then charge, and an out-of-stock checkout needs **0** refunds (the sandbox keeps charge first, to show the refund).
   - *gotcha:* Put the steps most likely to fail, and cheapest to undo, first; put the step hardest to undo (charging money, sending an email) last. Show "pending" honestly in the UI rather than "confirmed" until the last step commits.

7. **Who runs the saga: orchestration vs choreography**
   - *definition:* In <Term def="A saga style where one central service (the orchestrator) calls each step in turn, records the saga's progress and runs compensations on failure.">orchestration</Term> one service (here Orders) calls each step, records progress and runs the compensations. In <Term def="A saga style with no central service: each service listens for the previous service's event, does its step and publishes its own event.">choreography</Term> nobody is in charge: each service reacts to the previous one's event and publishes its own.
   - *example:* Choreographed checkout: Orders publishes `OrderPlaced` → Payments charges and publishes `PaymentDone` → Inventory reserves and publishes `StockReserved` → Orders confirms: **3** events, **0** central calls. If `PaymentDone` is lost, order 501 sits `pending` forever and no service knows it was waiting. Orchestrated: Orders' row for 501 says "charged, reserve next", so a restart (or a "pending for over 1 minute" query) finds it.
   - *gotcha:* Choreography is simpler for 2–3 steps; past that, "where is order 501 stuck?" has no single place to look. Either way, every hop that writes and publishes is a dual write unless it uses an outbox.

8. **The transactional outbox and the consistency window**
   - *definition:* A <Term def="An outbox table in the service's own database: the event row is inserted in the same local transaction as the business change, and a separate relay later publishes unsent rows to the broker and marks them sent.">transactional outbox</Term> puts the event in the same local transaction as the change: order 501 → confirmed **and** an `outbox` row, one `COMMIT`. A relay (a small process that polls the table, or reads the write-ahead log, called change data capture) publishes unsent rows and then marks them sent. Both or neither are saved, so the event can't be lost.
   - *example:* Commit at **40 ms**, relay polls every 1 s, event published at **1,040 ms**: the consistency window (F11's eventual consistency, between services) is **1,020 ms**. The relay publishes event 9001, then crashes before marking it sent; restarted 60 s later it publishes 9001 **again**. The Email service runs `INSERT INTO processed(event_id) VALUES (9001)` with a unique key, the second insert fails, it skips: **1** email (F14's idempotent consumer).
   - *gotcha:* The outbox gives at-least-once, never exactly-once: consumers **must** dedupe by event id. And the relay is now on everyone's path: stopped for 10 minutes at 5 events/s, **3,000** events wait in the table (delivered late, not lost).

### Common Beginner Myths

- **Myth: "2PC makes three databases behave like one, so it's always safe."** It is all-or-nothing, but a coordinator that dies after prepare leaves the participants holding locks: down 60 s, the hoodie row is locked **60.0 s** and **120** buyers are blocked. And services that can't prepare (a card network, an email provider, a broker) can't take part at all.
- **Myth: "A compensation is an undo, so a failed saga leaves no trace."** The refund is a second transaction: Ana's wallet read **$15** for 35 ms, a purchase in that window was refused, and a "Thanks for your order" email can only be followed by a "Sorry" email.
- **Myth: "Commit to the database, then publish; if the publish fails, just retry it."** The retry lives in the process's memory. A crash in the gap forgets it: in the sandbox's *Crash before publish* runs, Naive, Saga and 2PC all end with a confirmed, paid order and **no** email, forever. The outbox makes the owed event a row in the database.
- **Myth: "Choreography is simpler because there's no central service."** It is simpler to start. When one event is lost, the order stays `pending` and no service knows it was waiting for something; with an orchestrator, one query finds every order stuck in the middle.

---

## Tab 2: Play

### Concept: "Ana's hoodie, four ways"

You pick how the checkout is coordinated, what goes wrong, how slow each call between services is, and how long a crashed process stays down. The sandbox replays a **fixed, step-by-step timeline** of the checkout and shows each service's final state, whether they agree (now, later, or never), how long Ana waits, how long the hoodie's stock row is locked and how many other buyers that blocks, how many compensations ran and how many duplicate events arrived.

The sandbox (plain divs + SVG) shows:
- **Service strip:** four boxes, `Orders` · `Payments` · `Inventory` · `Email (via broker)`, each with its final state (`order confirmed`, `wallet $15`, `stock 2`, `1 email`…). Box tone: `emerald` = matches the others, `amber` = matched only later (inside the window), `rose` = disagrees forever, `sky` outline = the box that is coordinating (Orders; under `Saga + outbox` also an `Outbox relay` box between Orders and Email). Under 2PC, a `rose` "locked" badge on Inventory while in doubt.
- **Timeline grid:** one row per step (`Step` · `Service` · `What happened` · `Done at (ms)`), from the templates below. Cells: `sky` ran, `amber` waiting / timed out / compensation, `rose` crash or failed step, `emerald` final commit. A crashed process shows `down {D}` in one row.
- **Window bar:** a horizontal bar from the first remote commit to the moment every service agrees, labelled with the window; `rose` and labelled `never` when they never agree.
- **Metrics row** (6, below) and **Events** (one line per notable thing, what happened and why).

One idea: **2PC keeps everyone in step by holding locks and waiting for the coordinator; a saga never waits but lets others see, and must undo, the in-between state; the outbox is how either one stops losing the event.**

### Fixed scripts and rules (stated in the sandbox description)

Constants: `c = 5 ms` per local transaction (statement + commit flush, F18), `T = 1,000 ms` timeout before a caller gives up on a silent service, `RELAY = 1,000 ms` from an outbox commit to its publish (the relay polls once a second; the model uses the worst case), `HOT = 2` other checkouts per second want the hoodie's stock row. `r` (control) is one call's round trip, including the other side's work. A step counts as done (and its change visible) when its reply arrives; the model ignores half-round-trip differences.

Step scripts (Ana, order 501, $25, 1 hoodie; steps run one after another unless stated):

| Approach | Happy-path steps (cost) | On a failed step |
|---|---|---|
| Naive calls | N1 insert order `confirmed` (c) · N2 charge (r + c) · N3 reserve (r + c) · N4 publish `OrderConfirmed` (r) | Return an error to Ana; do nothing else |
| 2PC | P1 prepare: Payments, Inventory in parallel, plus Orders' own row; each does its work, logs it, locks, votes (r + c) · P2 coordinator logs its decision (c) · P3 commit to all, in parallel (r + c) · P4 publish (r) | Any "no" or timeout → decision `abort` (c) → abort to all (r + c); nothing was ever visible |
| Saga | S1 insert order `pending` (c) · S2 charge, key `ord-501` (r + c) · S3 reserve, key `ord-501` (r + c) · S4 order `confirmed` (c) · S5 publish (r) | Compensate finished steps in reverse (refund r + c), then order `cancelled` (c) |
| Saga + outbox | S1–S3 as Saga · S4 order `confirmed` **+ outbox row**, one local transaction (c) → reply · relay publishes RELAY later | As Saga |

Only a confirmed order produces an event; a failed checkout shows Ana an error on screen and sends no email.

Failures:

| Failure | What happens |
|---|---|
| None | Every step succeeds. |
| Out of stock | Hoodie stock is **0**: the reserve step changes 0 rows (it costs r + c and fails); under 2PC, Inventory votes **no**. |
| Payment down | Payments never answers (its server is off, so nothing is charged); the caller waits `T` and treats it as failed. |
| Crash mid-checkout | The coordinating process crashes. Naive / Saga / Saga + outbox: right after the charge commits, before the reserve. 2PC: after all votes are yes and the decision `commit` is logged, before phase 2 is sent. It restarts after `D`. On restart: Naive has no record and does nothing; a saga finds order 501 still `pending` and replays the saga from the top with the same keys (Payments recognises `ord-501` and does not charge again); 2PC reads its log and sends `commit`. |
| Crash before publish | Naive / Saga / 2PC: the process crashes after its last database commit, before publishing; on restart nothing records that a publish was owed. Saga + outbox: the order service is fine; the **relay** publishes, then crashes before marking the row sent, and republishes it when it restarts after `D`. |

### Controls (4)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Approach | Segmented | `Naive calls` / `2PC` / `Saga` / `Saga + outbox` | `Naive calls` | How the checkout keeps three databases (and the email) in step. |
| Failure | Segmented | `None` / `Out of stock` / `Payment down` / `Crash mid-checkout` / `Crash before publish` | `None` | What goes wrong during Ana's checkout. |
| Call round trip | Slider | 10 to 100 ms, step 10 | 10 | Time for one call to another service and back, including its work (indicative: nearby zones ≈ 10 ms, other regions ≈ 100 ms). |
| Crashed process down for | Segmented | `10 s` / `1 min` / `10 min` | `1 min` | How long a crashed coordinator, orchestrator or relay stays down before it restarts. |

`Segmented` has no `disabled` prop. When Failure is not a crash, the Down-for `ControlField` `value` reads `only used by the two crash failures`; the stored value is kept.

### Model (pure `simulate()`, no randomness)

Constants (all **indicative**):

```
C_MS     = 5          // one local transaction incl. commit flush (F18)
TIMEOUT  = 1000       // caller gives up on a silent service
RELAY_MS = 1000       // outbox commit → publish (1 s poll, worst case)
HOT_RATE = 2          // other checkouts/s that want the hoodie's stock row
R_RANGE  = 10..100 step 10
DOWN_MS  = { '10s': 10000, '1min': 60000, '10min': 600000 }
```

Derived inputs:

```
a = approach in {naive, 2pc, saga, outbox} ? approach : 'naive'
f = failure  in {none, oos, paydown, crashmid, crashpub} ? failure : 'none'
r = clamp(round(rtt / 10) × 10, 10, 100)
D = DOWN_MS[down] ?? 60000
c = C_MS, T = TIMEOUT, R = RELAY_MS
```

Outputs per combination (all integers, in ms):
- **U** = when Ana gets an answer (or when the process crashed: she sees "connection dropped").
- **F** = when the last service reaches its final state (`never` does not apply: F is when activity stops; if they disagree forever, Consistent says `no`).
- **W** = consistency window: from the first commit in a service other than Orders to F; `0` if nothing outside Orders ever committed; `never` if they never agree.
- **L** = how long the hoodie's stock row is locked. Saga / Naive: `c` if a reserve committed, else 0. 2PC: from Inventory's prepare to its commit or abort: none `r + 3c`; payment down `T + 2c`; crash `D + r + 3c`.
- **B** = other buyers blocked = `floor(HOT_RATE × L / 1000)`.
- **comp** = compensations run; **dup** = duplicate event deliveries (and how many were applied twice: always 0, because the Email service dedupes by event id).

#### Outcome table, every combination (formulas)

| Approach | Failure | U | F | W | Consistent | L | comp · dup | Final state: order · wallet · stock · email |
|---|---|---|---|---|---|---|---|---|
| Naive | None | 3r + 3c | 3r + 3c | 2r + c | temporarily | c | 0 · 0 | confirmed · $15 · 2 · sent |
| Naive | Out of stock | 2r + 3c (error) | 2r + 3c | never | **no** | 0 | 0 · 0 | confirmed · $15 · 0 · none |
| Naive | Payment down | c + T (error) | c + T | never | **no** | 0 | 0 · 0 | confirmed · $40 · 3 · none |
| Naive | Crash mid-checkout | r + 2c (dropped) | r + 2c | never | **no** | 0 | 0 · 0 | confirmed · $15 · 3 · none |
| Naive | Crash before publish | 2r + 3c (dropped) | 2r + 3c | never | **no** | c | 0 · 0 | confirmed · $15 · 2 · none |
| 2PC | None | 3r + 3c | 3r + 3c | r | temporarily | r + 3c | 0 · 0 | confirmed · $15 · 2 · sent |
| 2PC | Out of stock | 2r + 3c (out of stock) | 2r + 3c | 0 | yes | 0 | 0 · 0 | none (aborted) · $40 · 0 · none |
| 2PC | Payment down | T + r + 2c (error) | T + r + 2c | 0 | yes | T + 2c | 0 · 0 | none (aborted) · $40 · 3 · none |
| 2PC | Crash mid-checkout | r + 2c (dropped) | D + 3r + 3c | r | temporarily (in doubt for D) | D + r + 3c | 0 · 0 | confirmed · $15 · 2 · sent (late) |
| 2PC | Crash before publish | 2r + 3c (dropped) | 2r + 3c | never | **no** | r + 3c | 0 · 0 | confirmed · $15 · 2 · none |
| Saga | None | 3r + 4c | 3r + 4c | 2r + 2c | temporarily | c | 0 · 0 | confirmed · $15 · 2 · sent |
| Saga | Out of stock | 3r + 5c (out of stock, refunded) | 3r + 5c | 2r + 3c | temporarily | 0 | 1 · 0 | cancelled · $40 (refunded) · 0 · none |
| Saga | Payment down | T + 2c (error) | T + 2c | 0 | yes | 0 | 0 · 0 | cancelled · $40 · 3 · none |
| Saga | Crash mid-checkout | r + 2c (dropped) | D + 4r + 4c | D + 3r + 2c | temporarily | c | 0 · 0 | confirmed · $15 (charged once) · 2 · sent (late) |
| Saga | Crash before publish | 2r + 4c (dropped) | 2r + 4c | never | **no** | c | 0 · 0 | confirmed · $15 · 2 · none |
| Saga + outbox | None | 2r + 4c | 2r + 4c + R | r + 2c + R | temporarily | c | 0 · 0 | confirmed · $15 · 2 · sent |
| Saga + outbox | Out of stock | 3r + 5c (out of stock, refunded) | 3r + 5c | 2r + 3c | temporarily | 0 | 1 · 0 | cancelled · $40 (refunded) · 0 · none |
| Saga + outbox | Payment down | T + 2c (error) | T + 2c | 0 | yes | 0 | 0 · 0 | cancelled · $40 · 3 · none |
| Saga + outbox | Crash mid-checkout | r + 2c (dropped) | D + 3r + 4c + R | D + 2r + 2c + R | temporarily | c | 0 · 0 | confirmed · $15 (charged once) · 2 · sent (late) |
| Saga + outbox | Crash before publish | 2r + 4c | 2r + 4c + R | r + 2c + R | temporarily | c | 0 · **1** (0 applied twice) | confirmed · $15 · 2 · sent once |

Where the formulas come from (step end times):
- Naive none: N1 5, N2 r + 2c, N3 2r + 3c, N4 3r + 3c. First remote commit = charge at r + 2c, so W = 3r + 3c − (r + 2c) = 2r + c.
- Saga none: S1 c, S2 r + 2c, S3 2r + 3c, S4 2r + 4c, S5 3r + 4c; W = 2r + 2c. Out of stock: S3 fails at 2r + 3c, refund ends 3r + 4c, cancel ends 3r + 5c; W = 3r + 5c − (r + 2c) = 2r + 3c.
- Saga crash: crash at r + 2c; restart at r + 2c + D; replay = charge (r, recognised by key, no write) + reserve (r + c) + confirm (c) + publish (r) = 3r + 2c → F = D + 4r + 4c; W = F − (r + 2c) = D + 3r + 2c. With outbox the replay ends with confirm + outbox (no publish r): DB final at D + 3r + 4c, event at + R.
- 2PC none: P1 r + c, P2 r + 2c, P3 2r + 3c, P4 3r + 3c; the databases all commit at 2r + 3c, so W = r (only the email lags). Lock: Inventory prepares (c), its vote travels back (r/2), decision (c), commit travels (r/2), commit (c) = r + 3c.
- 2PC payment down: coordinator waits T from sending prepare, logs abort (c), abort round (r + c): U = T + r + 2c. Inventory's lock: from its prepare at r/2 until abort applied at T + c + r/2 + c → T + 2c.
- 2PC crash: crash at r + 2c (decision logged); restart + D; commit round (r + c) + publish (r) → F = D + 3r + 3c; lock = D + r + 3c.
- Outbox relay crash: event first published at 2r + 4c + R (email sent then); republished at 2r + 4c + R + D, skipped by the consumer.

**Guards.** Inputs come from fixed lists or are clamped; all values are integer sums, the only division is `/ 1000` in B (a constant), so `NaN`/`Infinity` can't occur; every displayed number still passes `finite()`. Largest values: F = 600,000 + 300 + 20 + 1,000 = 601,320 ms; L = 600,000 + 100 + 15 = 600,115 ms; B = floor(2 × 600.115) = 1,200. **Formats:** under 10,000 ms as `{n} ms` with commas (`1,040 ms`); 10,000 ms and above as seconds with 1 decimal, `Math.round(ms / 100) / 10` (`60.0 s`, `61.1 s`). **Saturation label:** when 2PC is in doubt (Crash mid-checkout), the lock metric reads `{L} · in doubt: coordinator down, {B} buyers blocked` instead of a plain duration.

### Metrics row (6)

| Metric | Value | Tone |
|---|---|---|
| Final state | `Order {status} · Wallet {$} · Stock {n} · Email {sent / none / sent once (1 duplicate skipped)}` | neutral |
| Services agree? | `yes` · `temporarily · window {W}` · `no: {what disagrees}` (e.g. `no: paid, no hoodie`, `no: order confirmed, no email`) | ok yes; ok temporarily ≤ 100 ms; warn temporarily > 100 ms; bad no |
| Ana waits | `{U} · "{message}"` (`Order confirmed`, `Out of stock` / `Out of stock, refunded`, `Something went wrong`, `connection dropped`) | ok ≤ 100 ms and success; warn otherwise; bad on `connection dropped` |
| Everything settled after | `{F}` with hint "when the last service reached its final state" | neutral; warn ≥ 10 s |
| Hoodie row locked | `{L} · {B} other buyers blocked` or the in-doubt label | ok ≤ 10 ms; warn ≤ 1,000 ms or B > 0; bad in doubt |
| Compensations · duplicates | `{comp} compensations · {dup} duplicate deliveries (0 applied twice)` | ok 0 · 0; warn otherwise |

### Presets (3)

Each sets all four controls.

| Name | Approach | Failure | Call round trip | Down for |
|---|---|---|---|---|
| Commit, then publish: crash | Saga | Crash before publish | 10 | 1 min |
| Coordinator faints | 2PC | Crash mid-checkout | 10 | 1 min |
| Last hoodie sold out | Saga | Out of stock | 10 | 1 min |

r = 10, c = 5, D = 60,000 throughout.

**1. Commit, then publish: crash**

| Quantity | Arithmetic | Value |
|---|---|---|
| Steps | S1 5 · S2 20 · S3 35 · S4 confirmed at 40 · crash before S5 | |
| Final state | nothing records the owed publish; recovery only looks at `pending` orders | **Order confirmed · Wallet $15 · Stock 2 · Email none** |
| Services agree? | | **no: order confirmed, no email** (bad) |
| Ana waits | 2 × 10 + 4 × 5 | **40 ms · "connection dropped"** (bad) |
| Everything settled after | | **40 ms** |
| Hoodie row locked | c; floor(2 × 0.005) = 0 | **5 ms · 0 other buyers blocked** (ok) |
| Compensations · duplicates | | **0 · 0** |

**2. Coordinator faints**

| Quantity | Arithmetic | Value |
|---|---|---|
| Steps | P1 prepared at 15 · decision `commit` logged at 20 · crash · restart at 60,020 · commit at 60,035 · publish at 60,045 | |
| Final state | recovery reads "commit 501" and finishes | **Order confirmed · Wallet $15 · Stock 2 · Email sent** |
| Services agree? | databases flip together at 60,035; email at 60,045: W = r | **temporarily · window 10 ms** (ok) |
| Ana waits | r + 2c = 20 | **20 ms · "connection dropped"** (bad) |
| Everything settled after | 60,000 + 30 + 15 = 60,045 → Math.round(600.45) / 10 | **60.0 s** (warn) |
| Hoodie row locked | 60,000 + 10 + 15 = 60,025; floor(2 × 60.025) = 120 | **60.0 s · in doubt: coordinator down, 120 buyers blocked** (bad) |
| Compensations · duplicates | | **0 · 0** |

**3. Last hoodie sold out**

| Quantity | Arithmetic | Value |
|---|---|---|
| Steps | S1 5 · charge at 20 (wallet $15) · reserve fails at 35 · refund at 50 · cancelled at 55 | |
| Final state | | **Order cancelled · Wallet $40 (refunded) · Stock 0 · Email none** |
| Services agree? | 55 − 20 = 35 = 2r + 3c | **temporarily · window 35 ms** (ok) |
| Ana waits | 3 × 10 + 5 × 5 | **55 ms · "Out of stock, refunded"** (warn) |
| Everything settled after | | **55 ms** |
| Hoodie row locked | no reserve committed | **0 ms · 0 other buyers blocked** (ok) |
| Compensations · duplicates | | **1 · 0** (warn) |

Default state (no preset): Naive calls, None, 10 ms, 1 min → **Order confirmed · Wallet $15 · Stock 2 · Email sent**, agree **temporarily · window 25 ms** (45 − 20), Ana waits **45 ms · "Order confirmed"**, settled after **45 ms**, lock **5 ms · 0 blocked**, **0 · 0**.

#### Full outcome table at r = 10 ms, D = 1 min (for unit tests)

| Approach | Failure | U | F | W | Agree | L | B | comp | dup |
|---|---|---|---|---|---|---|---|---|---|
| Naive | None | 45 ms | 45 ms | 25 ms | temporarily | 5 ms | 0 | 0 | 0 |
| Naive | Out of stock | 35 ms | 35 ms | never | no | 0 ms | 0 | 0 | 0 |
| Naive | Payment down | 1,005 ms | 1,005 ms | never | no | 0 ms | 0 | 0 | 0 |
| Naive | Crash mid | 20 ms | 20 ms | never | no | 0 ms | 0 | 0 | 0 |
| Naive | Crash before publish | 35 ms | 35 ms | never | no | 5 ms | 0 | 0 | 0 |
| 2PC | None | 45 ms | 45 ms | 10 ms | temporarily | 25 ms | 0 | 0 | 0 |
| 2PC | Out of stock | 35 ms | 35 ms | 0 | yes | 0 ms | 0 | 0 | 0 |
| 2PC | Payment down | 1,020 ms | 1,020 ms | 0 | yes | 1,010 ms | 2 | 0 | 0 |
| 2PC | Crash mid | 20 ms | 60.0 s | 10 ms | temporarily | 60.0 s (in doubt) | 120 | 0 | 0 |
| 2PC | Crash before publish | 35 ms | 35 ms | never | no | 25 ms | 0 | 0 | 0 |
| Saga | None | 50 ms | 50 ms | 30 ms | temporarily | 5 ms | 0 | 0 | 0 |
| Saga | Out of stock | 55 ms | 55 ms | 35 ms | temporarily | 0 ms | 0 | 1 | 0 |
| Saga | Payment down | 1,010 ms | 1,010 ms | 0 | yes | 0 ms | 0 | 0 | 0 |
| Saga | Crash mid | 20 ms | 60.1 s | 60.0 s | temporarily | 5 ms | 0 | 0 | 0 |
| Saga | Crash before publish | 40 ms | 40 ms | never | no | 5 ms | 0 | 0 | 0 |
| Saga + outbox | None | 40 ms | 1,040 ms | 1,020 ms | temporarily | 5 ms | 0 | 0 | 0 |
| Saga + outbox | Out of stock | 55 ms | 55 ms | 35 ms | temporarily | 0 ms | 0 | 1 | 0 |
| Saga + outbox | Payment down | 1,010 ms | 1,010 ms | 0 | yes | 0 ms | 0 | 0 | 0 |
| Saga + outbox | Crash mid | 20 ms | 61.1 s | 61.0 s | temporarily | 5 ms | 0 | 0 | 0 |
| Saga + outbox | Crash before publish | 40 ms | 1,040 ms | 1,020 ms | temporarily | 5 ms | 0 | 0 | 1 |

Raw values for the second-formatted cells: 2PC crash F 60,045, L 60,025; Saga crash F 60,060, W 60,040; outbox crash F 61,050 (Math.round(610.5) = 611 → 61.1 s), W 61,030; outbox relay crash second delivery at 61,040.

### Try This in 60 Seconds (3 missions)

1. Load **Coordinator faints**: the hoodie row is locked **60.0 s** and **120** buyers are blocked. Set Down for to `10 min`: **600.0 s** and **1,200** blocked. Switch Approach to `Saga`: the lock drops to **5 ms** and **0** blocked, but now Ana sits charged with order 501 `pending` for a **600.0 s** window, and nothing stopped others from seeing it.
2. Load **Commit, then publish: crash**: services agree **no**, the email never goes. Switch Approach to `Saga + outbox`: email sent at **1,040 ms**, **1** duplicate delivery skipped by the consumer, and Ana gets her reply at **40 ms** instead of a dropped connection. Set Failure to `None` and compare windows: Saga + outbox **1,020 ms**, Saga **30 ms**: never losing the event costs a longer wait for it.
3. Load **Last hoodie sold out**: **55 ms**, **1** refund. Switch to `2PC`: **35 ms**, **0** compensations, Ana is never charged. Set Failure to `Payment down`: 2PC waits **1,020 ms** with the hoodie row locked **1,010 ms** (**2** buyers blocked), while `Saga` answers in **1,010 ms** with **0 ms** locked. Then set Failure to `None` and drag Call round trip to 100: 2PC's lock grows from **25** to **115 ms**, the saga's stays **5 ms**.

Arithmetic for the missions: (1) 2PC D = 600,000: L = 600,000 + 10 + 15 = 600,025 → 600.0 s, B = floor(2 × 600.025) = 1,200. Saga D = 600,000: W = 600,000 + 30 + 10 = 600,040 → 600.0 s, F = 600,060 → 600.1 s. (2) Outbox relay crash: U = 20 + 20 = 40, F = 40 + 1,000 = 1,040, dup 1. Saga none W = 2 × 10 + 2 × 5 = 30; outbox W = 10 + 10 + 1,000 = 1,020. (3) 2PC OOS 2 × 10 + 15 = 35. 2PC payment down U = 1,000 + 10 + 10 = 1,020, L = 1,000 + 10 = 1,010, B = floor(2.02) = 2; Saga payment down U = 1,000 + 10 = 1,010. r = 100: 2PC L = 100 + 15 = 115.

### Explain why (events, one line each)

- Naive, Out of stock: "Payments committed the $25 charge in its own database before Inventory said 'out of stock'. Nothing told Payments to undo it: Ana paid for a hoodie she won't get."
- Naive, Payment down: "Order 501 was saved as confirmed before Payments was called; when the call timed out after 1,000 ms the code just returned an error, leaving a confirmed order that nobody paid for."
- Naive, Crash mid-checkout: "The order service crashed after the charge and before the reserve. On restart nothing remembered order 501 was half done: paid, confirmed, no hoodie reserved, no email."
- Naive / Saga / 2PC, Crash before publish: "Dual write: the database commit finished and the process died before publishing. On restart nothing in the database says an event is owed, so the Email service never hears about order 501."
- 2PC, None: "Every participant prepared (locked and promised), the coordinator logged 'commit', and all three committed together. The hoodie row stayed locked {L} across 2 round trips, against 5 ms for one local transaction."
- 2PC, Out of stock: "Inventory voted no in the prepare phase, so the coordinator told everyone to abort. Payments' prepared charge was thrown away: Ana was never charged, and nothing needed undoing."
- 2PC, Payment down: "Payments never voted, so the coordinator waited 1,000 ms before deciding abort. Meanwhile Inventory had prepared and kept the hoodie row locked {L}: {B} other buyers waited on it."
- 2PC, Crash mid-checkout: "Stuck: the coordinator logged 'commit' and crashed before telling anyone. Inventory and Payments had voted yes and may not decide alone, so they held their locks for {L} until it came back. 2PC blocks; it doesn't elect a replacement (F24)."
- 2PC, any publish: "The broker can't take part in prepare/commit, so publishing the event after the commit is still a dual write."
- Saga, Out of stock: "The reserve failed after the charge had committed, so the saga ran the compensation in reverse: refund $25. For {W} Ana's wallet showed $15 for an order that was never going to ship."
- Saga, Payment down: "The charge timed out after 1,000 ms; nothing had committed outside Orders, so the saga only marked order 501 cancelled: 0 compensations."
- Saga / Saga + outbox, Crash mid-checkout: "The orchestrator crashed after the charge. On restart it found order 501 still pending and replayed the saga with key ord-501: Payments recognised the key and didn't charge again (2 charge requests, 1 charge). Ana was charged with no confirmed order for {W}."
- Saga / Saga + outbox, any: "Each step committed on its own and held a lock only for its 5 ms local transaction: nothing waits on another service."
- Saga + outbox, None or Out of stock or Crash mid: "The order change and its event row committed in one local transaction, so the event can't be lost; the relay published it {RELAY} later: that is the consistency window."
- Saga + outbox, Crash before publish: "The relay published event 9001, then crashed before marking it sent; restarted after {D}, it published 9001 again. The Email service had already recorded 9001 in its processed-events table and skipped it: 1 duplicate delivered, 0 applied twice."
- Any, `r ≥ 50`: "Each call costs {r} ms; a checkout that crosses regions pays it on every step (and 2PC holds its locks across two of them)."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. If the data can live in one database, keep it there and use one transaction (F18); reach for 2PC only inside one system that owns and replicates the coordinator (a distributed database), and use a saga across services and external APIs.
2. For a saga, write down each step's compensation, run the steps most likely to fail (and cheapest to undo) first and the hardest to undo last, make every step and compensation idempotent with a key, and show "pending" until the last step commits.
3. Never commit and then publish: write the event to an outbox in the same local transaction, let a relay publish it, and make every consumer dedupe by event id.

### Mainstream tools (indicative; from memory, not verified against sources)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| PostgreSQL `PREPARE TRANSACTION` / XA via Java JTA (oss) | Database-level 2PC: a transaction manager (in Java, a JTA implementation) prepares each database's part, then commits them | Real all-or-nothing across several relational databases you own | A prepared transaction left behind by a dead manager keeps its locks and blocks cleanup; PostgreSQL ships with prepared transactions switched off (`max_prepared_transactions = 0`); brokers and HTTP APIs can't join |
| Temporal (oss / managed) | A workflow engine: you write the saga as ordinary code and it records every step, so a crashed orchestrator resumes where it stopped | Orchestrated sagas with retries, timers and compensations; "where is order 501?" is one lookup | Another system to run; workflow code must be deterministic so it can be replayed |
| AWS Step Functions (aws) | Managed state machines that call services step by step, with retry and catch branches | Orchestration without running servers; a visual history of each run | Defined in JSON (Amazon States Language), priced per state transition (indicative); compensations are still yours to write |
| Debezium (oss) | Change data capture: reads a database's write-ahead log and publishes changes, including outbox rows, to Kafka | An outbox relay with no polling and low lag; ships an outbox event router | Delivers at least once, so consumers dedupe; a stalled connector makes the database keep its log, filling the disk |
| Kafka transactions (oss) | Lets a producer write to several Kafka topics (and commit consumer offsets) all-or-nothing | Exactly-once processing *inside* Kafka (read, process, write back) | Does not cover your database or an email: it doesn't fix the dual write between them (M19) |
| Google Spanner / CockroachDB (gcp / oss + managed) | Distributed SQL databases that run 2PC internally across machines, with each participant and coordinator replicated by consensus | One `BEGIN … COMMIT` across shards and regions; a dead machine is replaced by an election, not left in doubt | Commits that span regions pay cross-region round trips; it only helps if all the data lives in that one database |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-17-distributed-transactions`

| Plain-English intuition | Mastery term |
|---|---|
| "Everyone says 'I do' before the pronouncement" | Atomic commit (2PC / XA): prepare votes, the coordinator's durable decision record is the commit point |
| "Frozen at the altar when the officiant faints" | In-doubt participants blocking on coordinator failure; 2PC over consensus groups (Spanner, CockroachDB); 3PC named |
| "Cancel the hotel and the flight, maybe pay a fee" | Saga compensations, ordered around a pivot step; semantic locks (`PENDING`) to limit visible intermediate states |
| "Write the letter in the same book entry as the change" | Transactional outbox relayed by CDC on the WAL; inbox table keyed by event id for consumer dedupe |
| "One wedding planner vs everyone watching the group chat" | Orchestration (saga log / workflow engine) vs choreography (event-driven, needs saga timeouts and reconciliation) |
| "The 1-second gap before the email arrives" | Eventual consistency window = relay lag; lost and phantom events under dual write |

What changes at massive scale (`changes`, exactly 3):

1. 2PC survives only with a replicated coordinator: Spanner and CockroachDB put every participant and the decision record on consensus groups, so a dead machine means an election and a short pause, and per-participant round trips become the latency budget.
2. Sagas need explicit isolation countermeasures and ownership: semantic locks (`PENDING` states others must respect), the irreversible step placed as the pivot, a "stuck sagas" dashboard, and compensations that are themselves retried and idempotent.
3. The outbox relay becomes critical infrastructure: CDC lag is the consistency window for every downstream team, a stalled connector retains log on the primary, and every consumer runs an inbox table to absorb duplicates.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f26-distributed-txns-101-`)

**`f26-distributed-txns-101-q1` (scenario).** The campus shop's order service runs `COMMIT` on the order, then publishes `OrderConfirmed` to Kafka. About **3** orders a week end up confirmed and paid but never get a confirmation email, always around deploys. What is the best fix?
- A. Retry the publish up to 3 times before giving up.
- B. Publish `OrderConfirmed` first, then commit the order.
- C. Insert the event into an outbox table in the same transaction as the order, and let a relay publish unsent rows; make the email consumer dedupe by event id. **(correct)**
- D. Put the publish inside the `BEGIN … COMMIT` block so the database rolls it back if needed.
- *Hint:* What happens to a retry that lives in the memory of a process a deploy just killed?
- *Explanation:* The outbox makes the owed event a row committed with the order, so a crash can't separate them, and the relay publishes it whenever it next runs (C); at-least-once delivery means the consumer must skip duplicates. A retry (A) dies with the process, which is exactly what happens during deploys. Publishing first (B) swaps lost events for phantom ones: a commit that then fails leaves an email for an order that doesn't exist. Kafka isn't part of the database's transaction (D): the publish happens immediately and a rollback can't take it back.

**`f26-distributed-txns-101-q2` (scenario).** A checkout uses 2PC across the orders, payments and inventory databases. The coordinator crashed **5 minutes** ago, just after every participant voted yes. Inventory shows a prepared transaction holding the lock on the hoodie row, and every new hoodie checkout times out. What should happen?
- A. Inventory should commit on its own: it voted yes, so the answer must have been commit.
- B. Inventory should abort on its own after a timeout, to free the row.
- C. Bring the coordinator (or its log) back and let it send the decision it recorded; until then the participants must wait. **(correct)**
- D. Restart the inventory database; that clears prepared transactions and their locks.
- *Hint:* A yes vote is a promise. Does Inventory know what the other participants voted, or what the coordinator decided?
- *Explanation:* Only the coordinator's log says whether the decision was commit or abort; a participant deciding alone could disagree with the others, so 2PC blocks until the decision is recovered (C). This is why real systems replicate the coordinator. Committing alone (A) is wrong if another participant voted no or the coordinator logged abort. Aborting alone (B) breaks atomicity if the coordinator logged commit and Payments already committed. A prepared transaction is written to the log so it survives restarts (D): the lock comes back with it.

**`f26-distributed-txns-101-q3` (scenario).** A saga runs **charge → reserve stock → confirm**. Of **1,000** checkouts a day, about **2%** fail at the reserve step (out of stock), so the shop issues about **20** refunds a day; each refund shows on the student's statement and generates complaints. Wallet failures (1%) happen at the charge step. What change helps most?
- A. Switch to 2PC so the card network can prepare the charge.
- B. Reorder the saga to **reserve stock → charge → confirm**: out-of-stock checkouts then fail before any charge, and a wallet failure only releases stock, which nobody sees. **(correct)**
- C. Retry the reserve step until stock appears.
- D. Skip the compensation and let support refund the students who complain.
- *Hint:* Which step is cheapest to undo, and which one does the student see?
- *Explanation:* With reserve first, the 2% out-of-stock checkouts fail at step 1 with nothing to undo, and the compensations left are stock releases for wallet failures: 0.98 × 1% × 1,000 ≈ **10** a day, invisible to students, instead of ~20 refunds (B). Payment networks and wallets outside your control can't take part in 2PC (A). Retrying the reserve (C) holds the student's money while waiting for stock that may never come. Skipping compensations (D) makes the inconsistency permanent for everyone who doesn't complain.

**`f26-distributed-txns-101-q4` (scenario).** The outbox relay publishes a batch of events, then crashes before marking them sent. After it restarts, **37** students receive their "Order confirmed" email twice. What is the right fix?
- A. Have the relay mark rows sent *before* publishing them.
- B. Make the email consumer record each event id in a processed-events table with a unique key, in the same transaction as recording the email to send, and skip ids it has seen. **(correct)**
- C. Turn on Kafka transactions so delivery becomes exactly-once.
- D. Make the relay poll less often, so crashes hit fewer events.
- *Hint:* Can the relay ever know for sure whether its last publish got through before it crashed?
- *Explanation:* The outbox gives at-least-once delivery, so duplicates are expected; the consumer makes them harmless by deduping on the event id (B), as in F14. Marking first (A) turns duplicates into lost emails if it crashes between marking and publishing. Kafka transactions (C) cover writes inside Kafka, not the relay's database row or the email the consumer sends. Polling less often (D) only changes the batch size, and makes every email later.

### Mini-design prompt (`defend`-style, id `f26-distributed-txns-101-design`)

**Prompt.** "CampusMart" is a student marketplace with **10,000** users today and a plan for **1,000,000**. A checkout touches three services with their own databases: Orders, Wallet (F18's CampusWallet; treat a charge and a refund as one call each, details are F27) and Inventory. After a checkout the Email and Search services must hear about it. Choose 2PC or a saga, list the steps and compensations in order, add an outbox, and compute peak checkouts/s, end-to-end latency, compensations per day and the cost of a coordinator outage during a merch drop, at both sizes. Show the arithmetic.

**Numbers (indicative).** **0.2** checkouts per user per day; peak = **10×** the daily average (F08). Call round trip **r = 10 ms**, local transaction **c = 5 ms**, relay polls every **1 s**. **2%** of checkouts find the item out of stock; **1%** of wallet charges fail (not enough money). During a merch drop, assume every peak checkout wants the same hoodie row. An outage of the coordinating process lasts **60 s**. Each outbox row is about **500 B**.

**Walkthrough answer.**
1. **Volumes.** 10,000 users: 2,000 checkouts/day ÷ 86,400 = 0.023/s, peak ≈ **0.23/s**. 1,000,000 users: 200,000/day ÷ 86,400 = 2.31/s, peak ≈ **23.1/s**.
2. **Choose a saga, orchestrated by Orders.** Wallet and Inventory are separate services, and Email and Search can't take part in 2PC anyway. Orchestration gives one place (order row status) that says where each checkout is.
3. **Steps and compensations.** S1 insert order `pending` · S2 reserve stock (`… AND qty >= 1`; compensation: release 1) · S3 charge wallet with key `ord-{id}` (compensation: refund with key `ord-{id}-refund`) · S4 order `confirmed` + outbox row in one local transaction. Reserve first: it fails most often (2%) and is invisible to undo; the charge, the step students see, goes last.
4. **Latency.** c + (r + c) + (r + c) + c = 2r + 4c = **40 ms** until "Order confirmed"; Email and Search hear within **1 s** (the window, ≈ 1,020 ms from the first remote commit, as in the sandbox).
5. **Compensations per day.** Reserve first: 2% fail at S2 with nothing to undo; of the 98% reserved, 1% fail the charge → 0.98% need a stock release: 2,000 × 0.0098 = **19.6/day** today, 200,000 × 0.0098 = **1,960/day** at 1M, all invisible. Charge first would need refunds: 99% charged × 2% out of stock = 1.98% → **39.6/day** and **3,960/day**, each on a student's statement.
6. **Why not 2PC (the merch drop).** 2PC holds the hoodie row r + 3c = **25 ms** per checkout: at 23.1/s that is 23.1 × 0.025 = **58%** of every second the row is locked, versus 23.1 × 0.005 = **11.6%** for the saga's 5 ms local transaction. A 60 s coordinator outage after prepare would leave the row in doubt: 23.1 × 60 ≈ **1,389** checkouts blocked. With the saga the same outage strands only the checkouts in flight at the moment of the crash, about 23.1 × 0.04 s ≈ **1** order left `pending` (reserved, maybe charged), and the restarted orchestrator replays it with its keys; no row stays locked.
7. **Outbox and relay.** One event per checkout: 200,000 rows/day × 500 B = **100 MB/day** at 1M; delete sent rows after 7 days (**700 MB**). Relay down 10 minutes at peak: 23.1 × 600 ≈ **13,900** events wait in the table, delivered late, not lost. A relay crash re-sends at most one poll's worth: about **23** duplicates at peak, which Email and Search skip with a processed-events table keyed by event id.
8. **Stuck checkouts.** A job every minute finds orders `pending` for over 1 minute and replays the saga with the same keys (Wallet and Inventory recognise them), so a crashed orchestrator never strands a paid order. At 10,000 users this is the whole design, run from one database per service; at 1M nothing changes but the counts.

**Self-check rubric.**
- You explained why one transaction (F18) can't span the three databases, and why 2PC can't include Email, Search or an external wallet provider.
- You listed steps with a compensation each, put the most-likely-to-fail, cheapest-to-undo step first and the money step last, and keyed every step and compensation for idempotency.
- You computed peak checkouts/s, the 40 ms latency and the ~1 s window, and compensations/day for both step orders at both sizes.
- You costed 2PC's lock time and an in-doubt outage on a hot row, not just "2PC is slow".
- You added an outbox with a relay, sized it, and made consumers dedupe by event id; you had a plan for checkouts stuck `pending`.

### Glossary (10 terms; every `<Term>` used in the chapter appears here, text identical to the `def`)

| Term | Plain-English definition |
|---|---|
| Distributed transaction | A change that must happen in several databases or services as one all-or-nothing unit, such as charging a wallet in one database and reserving stock in another. |
| Dual write | Writing the same fact to two separate systems one after the other (say, the database and then the message broker) with no transaction covering both, so a crash in between leaves them disagreeing. |
| Two-phase commit (2PC) | A protocol where a coordinator first asks every participant to prepare (do the work, save it durably, lock the rows and promise it can commit), and only if all vote yes tells them all to commit; any 'no' makes everyone abort. |
| Prepare | The first phase of 2PC: a participant does its part, writes it to its log, keeps the rows locked and votes 'yes, I can commit'; after that it may not change its mind on its own. |
| In-doubt transaction | A participant's state in 2PC after it voted yes but before it hears commit or abort: it must keep its locks and wait, because deciding alone could disagree with the others. |
| Saga | A multi-step change run as a chain of local transactions, one per service, where each step has a compensating action; if a later step fails, the finished steps are compensated in reverse order. |
| Compensating action | A new transaction that semantically undoes an earlier, already-committed step, such as refunding a charge or releasing reserved stock; it is a business action, not a rollback. |
| Orchestration | A saga style where one central service (the orchestrator) calls each step in turn, records the saga's progress and runs compensations on failure. |
| Choreography | A saga style with no central service: each service listens for the previous service's event, does its step and publishes its own event. |
| Transactional outbox | An outbox table in the service's own database: the event row is inserted in the same local transaction as the business change, and a separate relay later publishes unsent rows to the broker and marks them sent. |

---

## Open questions

1. **Step-end visibility.** A step's change counts as visible when its reply arrives, so windows ignore half-round-trip offsets (a real charge commits about r/2 before Orders hears). Only the 2PC lock formulas use r/2 halves, and they cancel to whole numbers (r + 3c, T + 2c, D + r + 3c). The sandbox description should say "rounded to whole steps".
2. **2PC happy path is not slower here.** With prepares and commits sent in parallel, 2PC (45 ms) ties Naive and beats Saga (50 ms), because the saga's steps run one after another. This is deliberate: the chapter's 2PC cost is lock time and blocking, not happy-path latency. If the builder prefers XA's sequential "do the work, then prepare", 2PC gains 2 round trips; that would need every 2PC row recomputed.
3. **2PC crash point.** "Crash mid-checkout" crashes the 2PC coordinator *after* logging `commit` (recovery commits) but crashes a saga *after the charge* (recovery replays forward). Both are "mid-way", but at different steps; a coordinator that crashes before logging its decision would abort on recovery with the same lock time. The Failure help text should say where each approach crashes.
4. **Saga recovery assumes stock is still there.** During a 60 s saga crash another buyer could take the last hoodie, turning the replay into an out-of-stock refund. The model ignores this (card 6 and the mission text name the window, not this race). M17 covers semantic locks.
5. **Payment down means "never processed".** The model's timed-out charge never happened, so the saga runs 0 compensations. Card 5's gotcha says a real timeout is ambiguous and a keyed refund should be sent anyway; adding that would make Saga · Payment down show 1 compensation.
6. **Events only on success.** Failed checkouts publish nothing (no `OrderCancelled`), keeping the duplicate/lost-event counts to the confirmed path. The relay delay is a fixed worst case of 1,000 ms, not an average of 500 ms.
7. **Choreography is taught, not simulated.** A fifth Approach option would need its own event-hop timeline; card 7 and the bridge cover it. Kept to 4 controls.
8. **Tool facts from memory.** PostgreSQL's `max_prepared_transactions = 0` default and prepared transactions blocking cleanup, Temporal's deterministic-replay requirement, Step Functions' per-transition pricing and JSON definitions, Debezium's outbox event router and WAL retention, Kafka transactions' scope, and Spanner / CockroachDB running 2PC over consensus are indicative and were not checked against current docs.
9. **Batch boundaries and cross-references.** F02 / F06 (idempotent), F08 (peak factor), F11 (eventual consistency; the *Coordinator* word clash called out), F14 (broker, at-least-once, processed-message dedupe: referenced, not re-taught), F18 (one-database transactions, locks, the CampusWallet top-up that pointed here), F19 (conditional update, idempotency key), F20 (its "upload then insert the row" orphan is a small dual write, not cross-linked), F24 (2PC is not consensus, one line in card 4), F25 (poll interval, idempotency key), F27 (payments black box), F28 / M19 (Kafka transactions named only). The analogy (wedding vs self-booked holiday) does not repeat F01–F25, F27 or F28.
