---
slug: f19-booking-system-101
id: F19
title: "Booking System 101"
phase: 1
bridges_to: mastery-10-reservation-system
---

# F19: Booking System 101

Summary line for the chapter header: *Sell something scarce (a seat, a room, a 9:30 slot) without selling it twice: guard the race in the database, hold seats while people pay, make the Book button safe to press twice, and do the arithmetic for a 5,000-student rush on 500 seats.*

All database speeds, lock times, abandonment rates and payment times are **indicative** toy constants (stated in Tab 2), chosen so the arithmetic is easy to check by hand. Real systems vary widely.

**Batch scope.** F19 owns reserving something scarce without selling it twice: the check-then-book race shown as a two-user timeline; three practical guards (a unique constraint on `(show_id, seat_id)`, a conditional update that changes 1 row or 0 rows, and `SELECT … FOR UPDATE` vs an optimistic version check) with the retry/conflict trade-off under contention; temporary holds with an expiry and the arithmetic of seats stuck in abandoned holds; an idempotency key on the Book/Pay button; the virtual waiting room for an on-sale and the arithmetic of how long the line takes; and overbooking as a deliberate business choice (one card). It does **not** re-teach transactions, ACID, isolation levels or the anomaly taxonomy (F18: "why a transaction alone doesn't stop this is F18"), payments, ledgers or refunds (F27: "payment is its own system, see F27"), distributed transactions or sagas across services (F26: named only), rate-limiter algorithms (F07 / F33: referenced), queue internals (F14: the waiting room is described as a line, not a broker), or caching (F12: one line, "seat maps can be cached, but the final check must hit the database"). Mastery depth (best-available hot rows, inventory sharding, partner-channel sync, hold reconciliation at scale, signed queue tokens) is M10.

### Terms used (wrap the first use in `<Term>`; all 10 are in the glossary)

Check-then-book race · Unique constraint · Conditional update · Pessimistic locking · Optimistic locking · Contention · Hold · Idempotency key · Virtual waiting room · Overbooking

"Rows affected", "duplicate key error", "expiry", "abandoned hold", "lazy expiry", "admit rate", "sell-out", "`SKIP LOCKED`" and "version number" are explained inline in plain words, not wrapped in `<Term>`, to keep distinct Terms at 10. "Race condition", "idempotent", "connection pool" (F06, F02), "index" and "primary key" (F04), "transaction", "`SELECT … FOR UPDATE` semantics" and "lost update" (F18), "dedupe key" (F15), "cache" (F12), "`429`" and "rate limit" (F07) are earlier chapters' terms and are used unwrapped with a pointer. F06's race condition is the general bug; the check-then-book race is its booking-shaped version, and card 1 says so.

### Toy dataset (used across Learn)

The campus cinema app sells numbered seats for **show 7** (Friday 20:00). Seats are rows in a table, created when the show is set up:

```
seats(show_id, seat_id, holder, hold_until, status)      -- one row per seat; 500 rows for show 7
bookings(id, show_id, seat_id, user_id, created_at)      -- one row per confirmed ticket
```

| show_id | seat_id | holder | hold_until | status |
|---|---|---|---|---|
| 7 | 12 | NULL | NULL | open |
| 7 | 13 | NULL | NULL | open |

Ana and Ben both want **seat 12**. Their phones reach the server **3 ms** apart. Holds last **10 minutes**. Payment is a separate system (F27); here it is a black box that says "paid" or never answers.

---

## Tab 1: Learn

### Before You Start

1. From F04: a `UNIQUE` column is backed by an index and the database refuses a second row with the same value; `UPDATE … WHERE …` reports how many rows it changed.
2. From F06: a race condition is a bug where the result depends on which of two requests gets there first, and an idempotent action is safe to repeat.
3. From F18 (Transactions & ACID 101): what a transaction is, and that `SELECT … FOR UPDATE` makes other transactions wait for a row. This chapter uses both; it doesn't re-explain them.

### Everyday Analogy

In a cinema with unreserved seats, two friends spot the same empty seat and both walk to it: each checked it was free, and both arrive. Putting your jacket on a seat holds it while you buy popcorn, but if you never come back the seat stays empty until an usher clears jackets left longer than 10 minutes. On premiere night an usher with a clipboard writes one name per seat and refuses a second, and a rope line outside lets 20 people in per minute so the lobby never jams. The analogy breaks down on speed: online, the two "walks" are 3 ms apart and thousands of people arrive in the same second.

### Why This Exists

**Problem.** A seat, a hotel room or a 9:30 appointment exists once, but many people can click it in the same second. The obvious code, "is seat 12 free? then book it", lets two people both hear "yes" and both get a ticket. Buyers who wander off mid-payment keep seats nobody pays for.

**Fix.** Let the database have the final word: a unique constraint or a conditional update lets exactly one booking through and tells everyone else "taken". Hold the seat for a few minutes while the buyer pays, give the Book button an idempotency key, and in a big on-sale put a waiting room in front that admits only as many buyers as the database can serve.

**When not to use it.** If there are more seats than people (a 300-seat lecture hall, 80 students), skip holds and waiting rooms. Unnumbered tickets need only a counter with the same conditional update.

*(≈ 145 words.)*

### Follow One Request (StepTrace)

Toy setup: show 7, guard = conditional update, holds 10 minutes. Ana and Ben both tap seat 12 at 10:00:00.

| # | label | detail |
|---|---|---|
| 1 | Both look | Ana's app reads seat 12 at **+0 ms**, Ben's at **+3 ms**: `holder` is `NULL` for both, so both seat maps show it free. Neither read reserves anything. |
| 2 | Ana claims it | At **+10 ms**: `UPDATE seats SET holder = 'ana', hold_until = '10:10' WHERE show_id = 7 AND seat_id = 12 AND holder IS NULL` → **1 row** changed. Ana sees "Seat 12 held for you until 10:10". |
| 3 | Ben loses cleanly | At **+12 ms** the same statement for Ben finds `holder = 'ana'`, so the `WHERE` matches nothing → **0 rows**. Ben sees "Seat 12 was just taken" and picks seat 13 (**1** row). |
| 4 | Ana double-taps Pay | Two Pay requests arrive **80 ms** apart, both carrying idempotency key `chk-7f3`. The first confirms the booking; the second finds `chk-7f3` already recorded and returns the same booking: **1** ticket, not 2. |
| 5 | Ben walks away | Ben closes the app without paying. At **10:10** his hold on seat 13 passes `hold_until`, so the next buyer's `… AND (holder IS NULL OR hold_until < now())` claims it. Seat 12 is Ana's; seat 13 was off sale for exactly **10** minutes. |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **The check-then-book race**
   - *definition:* The <Term def="Two buyers both check that a seat is free, both hear 'yes', and both book it, because nothing stops the second booking between the first one's check and its write.">check-then-book race</Term> is F06's race condition in booking shape: step 1 reads "is seat 12 free?", step 2 inserts a booking. Between the two steps, someone else can do their step 1.
   - *example:* Ana checks at 0 ms (free), Ben checks at 3 ms (free), Ana inserts at 10 ms, Ben inserts at 12 ms: **2** bookings for seat 12. With **5** buyers whose checks all land before the first insert, the seat is sold **5** times: **4** people too many show up on Friday.
   - *gotcha:* Putting both steps in one transaction doesn't fix it by default: each buyer inserts a *different* booking row, so nothing collides (F18 explains why). Seat maps can be cached (F12), but the final check must happen in the database, in the same statement as the write.

2. **Guard 1: a unique constraint**
   - *definition:* A <Term def="A database rule that no two rows may have the same value in a column or set of columns, such as (show_id, seat_id); the database rejects the second insert with a duplicate-key error.">unique constraint</Term> on `bookings(show_id, seat_id)` makes the database refuse a second row for the same seat of the same show. The losing insert fails with a duplicate key error, which your code turns into "taken, pick another".
   - *example:* 5 buyers insert `(7, 12)` at once: the first succeeds and **4** get the error, so **1** ticket exists. The constraint is enforced by an index (F04), so checking costs about one index lookup, not a scan of all 500 bookings.
   - *gotcha:* Put the show in the key. `UNIQUE (seat_id)` alone would forbid selling seat 12 for Saturday's show too. And catch the error: shown raw, it's a `500` page that tells Ben nothing.

3. **Guard 2: a conditional update**
   - *definition:* A <Term def="An UPDATE whose WHERE clause includes the condition that must still be true, such as holder IS NULL, so it changes 1 row if the condition held and 0 rows if someone got there first.">conditional update</Term> puts the check inside the write: `UPDATE seats SET holder = ? WHERE show_id = 7 AND seat_id = 12 AND holder IS NULL`. The database runs check and write as one step, so only one buyer can turn `NULL` into a name.
   - *example:* 5 buyers send it within 10 ms: the first gets **1 row** affected; the other **4** get **0 rows**, because by their turn `holder` isn't `NULL`. **1** ticket, **5** statements, no waiting.
   - *gotcha:* You must read the rows-affected count. Code that ignores it says "booked!" to all 5 buyers, which is no guard at all. It also needs one row per seat to exist before the sale (500 rows for show 7).

4. **Pessimistic vs optimistic: wait in line or try and check**
   - *definition:* <Term def="Locking a row before changing it (SELECT … FOR UPDATE) so anyone else who wants it waits until you commit; safe, but people queue for that row.">Pessimistic locking</Term> takes the row first (`SELECT … FOR UPDATE`, F18) and makes everyone else wait. <Term def="Not locking; instead reading a version number and writing only if it hasn't changed (UPDATE … WHERE version = 7), and retrying or giving up if 0 rows change.">Optimistic locking</Term> doesn't wait: read `version = 7`, then `UPDATE … SET version = 8 WHERE … AND version = 7`, and treat 0 rows as "someone beat me". Card 3's `holder IS NULL` is the same idea with the holder as the version. Which wins depends on <Term def="How many requests want the same row at the same moment; with high contention most attempts wait (pessimistic) or fail and retry (optimistic).">contention</Term>.
   - *example:* Seat 12, 5 buyers, each holding the lock **50 ms** (indicative): pessimistic serves them one by one, so the last waits 4 × 50 = **200 ms**, then sees "taken". With a shared counter instead (500 unnumbered tickets) and optimistic retries, 5 buyers do 5 + 4 + 3 + 2 + 1 = **15** attempts to get 5 tickets; 20 buyers do 20 × 21 ÷ 2 = **210** attempts. On a quiet Tuesday with 1 clash in 1,000 bookings, optimistic wastes **1** attempt.
   - *gotcha:* Optimistic is cheap when clashes are rare; pessimistic is calmer when many fight over one row. Either way, never hold a lock while the buyer pays: 3 minutes of lock is 3 minutes of everyone waiting. For "any seat in row B", `FOR UPDATE SKIP LOCKED` lets each buyer skip rows others have locked instead of queuing behind them.

5. **Temporary holds with an expiry**
   - *definition:* A <Term def="A temporary claim on a seat with an expiry time (hold_until), made before payment; it becomes a booking if the buyer pays in time and is free again once the time passes.">hold</Term> claims a seat for a few minutes while the buyer pays: `holder = 'ana', hold_until = now + 10 min`. Pay in time and it becomes a booking; walk away and the seat is free again when the time passes. Check the expiry inside the query, `… WHERE holder IS NULL OR hold_until < now()` (lazy expiry), so nobody waits for a cleanup job.
   - *example:* 500 seats all held in the first seconds, and **20%** of holders never pay (indicative): **100** seats show "taken" but earn nothing for 10 minutes. They come back at 10:10 and are held again; 20% of those (**20**) abandon, then **4**. After **3** rounds of 10 minutes, the last seats sell at about **10:30**. Holds of 30 minutes push that to about **11:30**.
   - *gotcha:* Too short hurts payers: if 10% of buyers need 3 minutes for a bank check (indicative), 2-minute holds throw out **50** of 500 people mid-payment. When payment returns, confirm with `… WHERE holder = 'ana' AND hold_until > now()`; 0 rows means the hold expired and the payment must be refunded (F27).

6. **The idempotency key on the Book button**
   - *definition:* An <Term def="A unique id the app creates once per checkout and sends with every Book or Pay request, including retries; the server stores it with the result, so a repeat returns the first result instead of booking again.">idempotency key</Term> is an id the app makes **once per checkout** and sends with every Book or Pay request, including retries. The server records it with a unique constraint next to the result; a request whose key is already there gets the stored result back. F15's dedupe key did this for sends; here it protects writes.
   - *example:* Ana double-taps Pay (2 requests, 80 ms apart), and her phone retries once after a 3 s timeout: **3** requests. Without a key: up to **3** charges and 3 bookings. With key `chk-7f3` on all three: **1** booking, and the other 2 return it. 5,000 keys × about 200 B = **1 MB** a day (indicative), kept 24 h.
   - *gotcha:* A new key per tap is useless: each tap looks new. Make the key when the checkout page opens and reuse it on every retry; F15 built its key from the event for the same reason. Disabling the button helps but can't stop network retries or a second tab.

7. **The virtual waiting room**
   - *definition:* A <Term def="A holding page in front of the booking site that lines visitors up in arrival order and lets in a fixed number per second, so the database only sees the load it can handle.">virtual waiting room</Term> lines everyone up in arrival order and admits a fixed number per second (the admit rate) to the real booking pages. Set the rate from what the database can serve, not from how many people are waiting. It is a single line by arrival, not a per-user rate limit (F07, F33).
   - *example:* 5,000 students, 500 seats. Each admitted buyer costs **5** database queries (seat map, hold, confirm…); the database handles **1,000**/s (indicative), so at most 1,000 ÷ 5 = **200** buyers/s. At **50**/s: 250 queries/s (**25%**), seats all held after 500 ÷ 50 = **10 s**, last student admitted after 5,000 ÷ 50 = **100 s**. No line: 5,000 in 10 s = 500/s × 5 = **2,500** queries/s, 2.5× what the database can do.
   - *gotcha:* A line doesn't make seats: **4,500** students still go home empty-handed, whatever the rate. Tell them as soon as every seat is held, and that some holds may come back at 10:10.

8. **Overbooking: selling more on purpose**
   - *definition:* <Term def="Deliberately selling more places than exist because some buyers reliably don't show up, with a rule for what happens when too many do; a business choice, not a bug.">Overbooking</Term> is selling more places than exist, on purpose, because some people reliably don't show up. Airlines and hotels do it; numbered concert seats don't. It uses the same guard with a bigger limit.
   - *example:* A 180-seat flight where 5% don't show: sell up to 180 × 1.05 = **189**. Expected travellers: 189 × 0.95 = **179.55**, under 180. The guard: `UPDATE flights SET booked = booked + 1 WHERE id = 42 AND booked < 189`. If 182 turn up, **2** are moved to a later flight and paid compensation.
   - *gotcha:* Overbooking is a written rule with a limit and a plan for the extra people. Selling seat 12 twice because of a race is a bug, not overbooking: nobody chose it, and nobody planned for it.

### Common Beginner Myths

- **Myth: "Check that the seat is free, then book it; that's safe."** Both buyers' checks can finish before either write. In the sandbox's *Seat 12, no guard* preset, 5 buyers checking within a few milliseconds get **5** tickets for one seat.
- **Myth: "Disable the button after one click and duplicates can't happen."** The app may retry after a timeout, the user may open a second tab, or the first request may succeed after the phone gave up. Only the server can recognise a repeat: send an idempotency key.
- **Myth: "Longer holds are kinder to buyers."** With 20% abandoning, 30-minute holds keep **100** seats unsold for 30 minutes and push the last sale to about **90** minutes after opening, versus about **30** with 10-minute holds.
- **Myth: "A waiting room gets more people tickets."** 500 seats sell 500 tickets with or without a line. The room keeps the database under its limit and gives a fair order; with no line, 3,000 students got error pages instead (sandbox: *Doors open, no waiting room*).

---

## Tab 2: Play

### Concept: "Friday's 500 seats at 10:00"

Two panels share one page. **Seat 12 race:** you pick the guard and how many buyers click seat 12 in the same few milliseconds; the panel shows how many tickets exist for seat 12, how many buyers are told "taken", and how long the last one waited. **The 10:00 drop:** 5,000 students want 500 seats; you pick the hold time and the waiting room's admit rate; the panel shows database load, error pages, how long the last student waits in line, seats stuck in abandoned holds and when the last seat finally sells.

The sandbox (plain divs + SVG) shows:
- **Race strip (left):** k buyer chips with arrows to a seat-12 box. Guard `None`: every chip gets a ticket; the first is `emerald`, the other k − 1 are `rose` and labelled `double-sold`. Other guards: 1 `emerald` winner, k − 1 `amber` chips labelled `taken` (Unique: `duplicate key`; Conditional: `0 rows`; Lock: `waited {i × 50} ms, then 0 rows`). For `Lock`, a row of waiting bars grows 50 ms per buyer.
- **Drop pipeline (right):** 5,000 students → rope line (`{R}/s` or `off`) → booking pages → database gauge (`{dbLoad} of 1,000 queries/s`; `sky` ≤ 80%, `amber` ≤ 100%, `rose` saturated) with an error-page counter when saturated.
- **Seat strip:** 500 cells in a 50 × 10 grid during the first hold window: `emerald` = paid, `amber` = stuck in an abandoned hold (`a1` cells), with a caption `back at +{T} min`.
- **Metrics row** (7, below) and **Events** (one line per notable thing, saying what happened and why).

One idea: **only a check inside the database write stops a double sale, and an on-sale is timed by two numbers you choose: the admit rate (bounded by the database) and the hold length (bounded by slow payers).**

### Fixed workload (stated in the sandbox description; all indicative)

- **Race:** k buyers send their booking for seat 12 within the same 10 ms, every check landing before the first write. Each holds the seat-row lock **50 ms** under `Lock` (read, decide, write or give up, commit, including round trips). Losers are told "taken" and don't retry seat 12.
- **Drop:** **5,000** students want **500** seats, one seat each. With the waiting room off, all 5,000 arrive in the first **10 s** (500/s). With it on, students enter at the admit rate R per second.
- Each admitted student costs **5** database queries. The database handles **1,000 queries/s**, so it serves at most **200** students/s; students beyond that get an error page (the model doesn't add their refreshes).
- **20%** of holds are abandoned (never paid). **10%** of buyers need **3 minutes** to pay (bank check); if holds are shorter than that, they lose the hold too, raising abandonment to **30%**.
- Abandoned seats come back exactly when their hold expires (lazy expiry) and are taken again within seconds by students still trying (counted as 0 s). Each round, the same share of the re-held seats is abandoned, rounded down; the sale is done when fewer than 1 seat would be abandoned.
- The drop panel's numbers don't depend on the guard or k; the race panel shows what happens on any one popular seat.

### Controls (4)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Guard | Segmented | `None` / `Unique constraint` / `Conditional update` / `Lock (FOR UPDATE)` | `Unique constraint` | What stops a second booking for seat 12: nothing, a duplicate-key error, a 0-row update, or waiting for the lock. |
| Buyers racing for seat 12 (k) | Slider | 2 to 20, step 1 | 5 | How many students click the same seat within the same few milliseconds. |
| Hold time (T) | Segmented | `2 min` / `5 min` / `10 min` / `30 min` (values 2, 5, 10, 30) | `10 min` | How long a seat is kept for someone who hasn't paid yet. |
| Waiting room admit rate (R) | Slider | 0 to 300, step 10 (0 = off) | 50 | Students let in to the booking pages per second; 0 means no line, everyone at once. |

### Model (pure `simulate()`, no randomness)

Constants (all **indicative**):

```
SEATS        = 500      // seats for Friday's show
BUYERS       = 5000     // students who want one
OFF_S        = 10       // with no waiting room, everyone arrives within 10 s
Q            = 5        // database queries per admitted student
DB_CAP       = 1000     // database queries per second
LOCK_MS      = 50       // each buyer holds seat 12's lock this long (Lock guard)
ABANDON_PCT  = 20       // % of holds never paid
SLOW_PCT     = 10       // % of buyers who need PAY_SLOW_MIN to pay
PAY_SLOW_MIN = 3        // minutes the slow payers need
T_OPTIONS    = [2, 5, 10, 30]
```

Derived inputs:

```
guard = one of 'none' | 'unique' | 'conditional' | 'lock'   // anything else → 'unique'
k     = clamp(round(k), 2, 20)
T     = T_OPTIONS includes t ? t : 10
R     = clamp(round(r / 10) × 10, 0, 300)
```

**1. Seat 12 race**

```
tickets   = guard == 'none' ? k : 1          // tickets that exist for seat 12
doubleSold = guard == 'none' ? k − 1 : 0     // extra people holding seat 12
rejected  = guard == 'none' ? 0 : k − 1      // told "taken, pick another"
waitMs    = guard == 'lock' ? (k − 1) × LOCK_MS : 0   // the last buyer's wait for the lock
```

**2. Database load and the line**

```
rate       = R == 0 ? BUYERS / OFF_S : R     // students reaching the booking pages per second (500 when off)
dbLoad     = rate × Q                        // queries/s asked of the database
dbUtil     = dbLoad / DB_CAP
saturated  = dbLoad > DB_CAP
served     = min(rate, DB_CAP / Q)           // students/s the database actually serves (≤ 200)
errPerS    = rate − served
arrivalS   = BUYERS / rate                   // how long students keep arriving
errorPages = errPerS × arrivalS              // students who got an error page
lineWaitS  = R == 0 ? 0 : BUYERS / R         // wait of the last student in line
fillS      = SEATS / served                  // until every seat is held the first time
noSeat     = BUYERS − SEATS                  // 4,500: go home without a seat, always
```

**3. Holds, abandonment and sell-out**

```
A       = ABANDON_PCT + (T < PAY_SLOW_MIN ? SLOW_PCT : 0)   // 20, or 30 with 2-minute holds
kicked  = T < PAY_SLOW_MIN ? SEATS × SLOW_PCT / 100 : 0     // paying students who lose the hold, first round (50)
h = SEATS; returns = 0; totalAbandoned = 0; a1 = 0
loop:
  a = floor(h × A / 100)
  if a < 1: stop
  if returns == 0: a1 = a                    // seats stuck in the first hold window
  returns += 1; totalAbandoned += a; h = a
sellOutS = fillS + returns × T × 60          // last seat taken by someone who pays
```

Worked chains: A = 20 → 100, 20, 4, then floor(0.8) = 0: **3** returns, 124 abandoned holds. A = 30 → 150, 45, 13 (13.5), 3 (3.9), then floor(0.9) = 0: **4** returns, 211 abandoned holds.

**Clamps and guards:**
- `k ≥ 2`, `T` from a fixed list, `R` clamped 0 … 300. `rate ≥ 10` (R = 0 maps to 500), so `BUYERS / rate` is safe; `served ≥ 10`, so `SEATS / served` is safe; `R = 0` short-circuits `lineWaitS` to 0 before dividing. `DB_CAP / Q = 200` is a constant.
- The abandonment loop runs at most 4 times (A ≤ 30 from h = 500) and ends because `a < h`.
- Largest values: `waitMs` 19 × 50 = **950 ms**; `dbLoad` 2,500 (R off); `errorPages` 300 × 10 = **3,000**; `lineWaitS` 5,000 ÷ 10 = **500 s**; `sellOutS` 5,000 ÷ 10 + 3 × 30 × 60 = **5,450 s** (90.8 min).
- Every displayed number passes `finite()`. Counts as whole numbers with commas (round `errorPages`, e.g. 1,666.7 → `1,667`); seconds with 1 decimal dropped when `.0` (`482.5 s`, `100 s`), plus minutes to 1 decimal when ≥ 600 s (`1,810 s · 30.2 min`); utilisation as a whole percent.
- **Saturation:** if `saturated`, the database metric reads `{dbLoad} of 1,000 queries/s · database overloaded (saturated)` instead of a percentage above 100.

### Metrics row (7)

| Metric | Value | Tone |
|---|---|---|
| Tickets for seat 12 | `1 · {rejected} told "taken"` or `{tickets} · {doubleSold} double-sold` | ok when 1, bad when > 1 |
| Last buyer's lock wait | `{waitMs} ms` with hint "{k − 1} buyers ahead × 50 ms", or `0 ms · no waiting` | ok ≤ 200 ms, warn above; neutral when not `Lock` |
| Database load | `{dbLoad} of 1,000 queries/s · {dbUtil}%` or the saturated label; hint "{rate} students/s × 5 queries" | ok ≤ 80%, warn ≤ 100%, bad saturated |
| Error pages | `0` or `{errorPages}` with hint "{errPerS}/s beyond the 200/s the database serves, for {arrivalS} s" | ok 0, bad > 0 |
| Last student in line waits | `{lineWaitS} s` or `no line · everyone at once` | ok ≤ 60 s, warn ≤ 300 s, bad above; neutral when off |
| Seats stuck in abandoned holds | `{a1} for {T} min` with hint "{totalAbandoned} abandoned holds over {returns} rounds"; append `· {kicked} payers timed out` when `kicked > 0` | warn; bad when `kicked > 0` |
| Last seat sold after | `{sellOutS} s` (+ minutes) with hint "{fillS} s to fill + {returns} × {T} min of holds" | ok ≤ 900 s, warn ≤ 1,800 s, bad above |

### Presets (3)

Each sets all four controls.

| Name | Guard | k | Hold time | Admit rate |
|---|---|---|---|---|
| Seat 12, no guard | None | 5 | 10 min | 50 |
| Doors open, no waiting room | Conditional update | 10 | 10 min | 0 (off) |
| Short holds, long lock line | Lock (FOR UPDATE) | 20 | 2 min | 200 |

**1. Seat 12, no guard**

| Quantity | Arithmetic | Value |
|---|---|---|
| Tickets for seat 12 | none: k = 5; 5 − 1 | **5 · 4 double-sold** (bad) |
| Last buyer's lock wait | not Lock | **0 ms · no waiting** |
| Database load | 50 × 5 = 250; ÷ 1,000 | **250 of 1,000 queries/s · 25%** (ok) |
| Error pages | 50 ≤ 200 | **0** |
| Last student in line | 5,000 ÷ 50 | **100 s** (warn) |
| Seats stuck | fill 500 ÷ 50 = 10 s; A = 20: 500 × 0.2 = 100, then 20, 4 | **100 for 10 min** (124 holds over 3 rounds) |
| Last seat sold after | 10 + 3 × 10 × 60 = 10 + 1,800 | **1,810 s · 30.2 min** (bad) |

**2. Doors open, no waiting room**

| Quantity | Arithmetic | Value |
|---|---|---|
| Tickets for seat 12 | conditional: 1; 10 − 1 | **1 · 9 told "taken"** (ok) |
| Last buyer's lock wait | not Lock | **0 ms · no waiting** |
| Database load | rate = 5,000 ÷ 10 = 500/s; × 5 = 2,500 | **2,500 of 1,000 queries/s · database overloaded (saturated)** |
| Error pages | served = min(500, 200) = 200; (500 − 200) × 10 s | **3,000** (bad) |
| Last student in line | off | **no line · everyone at once** |
| Seats stuck | fill 500 ÷ 200 = 2.5 s; A = 20 | **100 for 10 min** |
| Last seat sold after | 2.5 + 1,800 | **1,802.5 s · 30.0 min** (bad) |

**3. Short holds, long lock line**

| Quantity | Arithmetic | Value |
|---|---|---|
| Tickets for seat 12 | lock: 1; 20 − 1 | **1 · 19 told "taken"** (ok) |
| Last buyer's lock wait | 19 × 50 | **950 ms** (warn) |
| Database load | 200 × 5 = 1,000; ÷ 1,000 | **1,000 of 1,000 queries/s · 100%** (warn, not saturated: 1,000 is not > 1,000) |
| Error pages | 200 ≤ 200 | **0** |
| Last student in line | 5,000 ÷ 200 | **25 s** (ok) |
| Seats stuck | T = 2 < 3 → A = 30: 150, 45, 13, 3; kicked = 500 × 10% | **150 for 2 min · 50 payers timed out** (bad) |
| Last seat sold after | fill 500 ÷ 200 = 2.5; 2.5 + 4 × 2 × 60 = 2.5 + 480 | **482.5 s** (ok) |

Default state (no preset): Unique constraint, k 5, 10 min, R 50 → **1 · 4 told "taken"**, wait **0 ms**, database **250 of 1,000 · 25%**, error pages **0**, last in line **100 s**, stuck **100 for 10 min**, last seat **1,810 s · 30.2 min**.

### Try This in 60 Seconds (3 missions)

1. Load **Seat 12, no guard**: **5** tickets for one seat. Switch Guard to `Unique constraint`: **1** ticket, **4** told "taken". Switch to `Lock (FOR UPDATE)` and slide k to 20: still **1** ticket, but the last buyer waited **950 ms** before hearing "taken". Every guard sells seat 12 once; they differ in how the losers find out.
2. Load **Doors open, no waiting room**: **2,500** queries/s against 1,000 and **3,000** error pages. Set the admit rate to **200**: **100%**, **0** errors, the last student waits **25 s**. Try **250**: saturated again, **1,000** error pages (50/s × 20 s). Settle on **100**: **50%**, last student waits **50 s**. The admit rate comes from the database, not the crowd.
3. Load **Short holds, long lock line**: the last seat sells after **482.5 s**, but **50** paying students timed out mid-payment. Set Hold time to `5 min`: **0** timed out, **100** stuck for 5 min, last seat after **902.5 s (15.0 min)**. Set `30 min`: **5,402.5 s (90.0 min)**. The shortest hold that slow payers can finish wins.

Arithmetic for the missions: (1) unique: tickets 1, rejected 4; lock k 20: waitMs 19 × 50 = 950, rejected 19. (2) R 200: 1,000 queries/s, served 200, errors 0, line 5,000 ÷ 200 = 25 s. R 250: 1,250 > 1,000; served 200; errPerS 50; arrivalS 5,000 ÷ 250 = 20 s; 1,000 error pages; line 20 s. R 100: 500 queries/s = 50%; line 50 s; fill 5 s; sell-out 5 + 1,800 = 1,805 s. (3) T 5: 5 ≥ 3 → A = 20, kicked 0, returns 3; 2.5 + 3 × 300 = 902.5 s. T 30: 2.5 + 3 × 1,800 = 5,402.5 s.

### Explain why (events, one line each)

- `guard == 'none'`: "All {k} buyers checked seat 12, saw it free and inserted a booking: nothing in the database compared them, so seat 12 now has {k} tickets ({doubleSold} too many)."
- `guard == 'unique'`: "The first insert of (show 7, seat 12) succeeded; the other {rejected} hit the unique constraint's duplicate-key error and were told 'taken'."
- `guard == 'conditional'`: "The first `UPDATE … WHERE holder IS NULL` changed 1 row; by the time the other {rejected} ran, holder was set, so each changed 0 rows and was told 'taken'."
- `guard == 'lock'`: "Each buyer waited for the row lock in turn, 50 ms each: the last waited {waitMs} ms, then read holder already set and gave up. Safe, but waiting grows with every extra buyer."
- `guard == 'lock'` and `waitMs > 200`: "{k} buyers on one row is high contention: each waiter also holds a database connection while it waits (F06's pool). Short lock times matter more than the lock itself."
- `saturated`: "{rate} students/s × 5 queries = {dbLoad} queries/s, but the database does 1,000/s. It serves 200 students/s; the other {errPerS}/s get error pages ({errorPages} in total), and most of them will hit refresh."
- Not saturated, `dbUtil > 0.8`: "The database is {dbUtil}% busy: there's no headroom for refreshes or a slow query. Admit a little slower."
- `R == 0`: "No waiting room: all 5,000 students arrive in 10 s (500/s), whatever the database can take."
- `R > 0` and `lineWaitS > 300`: "Admitting {R}/s, the last of 5,000 students waits {lineWaitS} s, long after the seats were all held at {fillS} s. A faster rate (up to 200/s here) shortens the line without risking the database."
- Always: "500 seats for 5,000 students: {noSeat} go home without a seat whatever the admit rate. Tell them as soon as every seat is held."
- Always (holds): "{A}% of holds are abandoned, so {a1} seats sit unpaid for {T} min, then come back; it takes {returns} rounds ({totalAbandoned} abandoned holds) before fewer than 1 seat is abandoned: last seat after {sellOutS} s."
- `kicked > 0`: "Holds of {T} min are shorter than the 3 minutes 10% of buyers need to pay: {kicked} paying students lose their seat mid-payment and the payment must be refunded (F27)."
- `T == 30`: "30-minute holds keep {a1} seats off sale for half an hour each round: kind to slow payers, slow to sell out."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. Never trust "check, then book": put the check inside the database write (a unique constraint or `UPDATE … WHERE holder IS NULL`) and read the rows-affected count.
2. Hold seats for the shortest time your slowest normal payer needs, check the expiry in the query itself, and confirm the booking only if the hold is still yours.
3. Give every checkout one idempotency key reused on every retry, and on a big sale admit buyers at a rate set by database capacity ÷ queries per buyer, with headroom.

### Mainstream tools (indicative; from memory, not verified against sources)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| PostgreSQL / MySQL (oss) | Relational databases with `UNIQUE` constraints, `UPDATE … WHERE` row counts, `SELECT … FOR UPDATE`, and `SKIP LOCKED` (Postgres 9.5+, MySQL 8.0+) | The whole booking guard in one place; Postgres also has `EXCLUDE` constraints that stop two room bookings with overlapping dates | A lock held across a slow call blocks everyone behind it; lock waits time out (MySQL's default is about 50 s, indicative) |
| Redis `SET key value NX EX 600` (oss) | Sets a key only if it doesn't exist, with an expiry in seconds: a one-step hold that removes itself | Very fast holds and "who has seat 12 right now" lookups during an on-sale | Lives in memory; a crash or failover can lose a recent key, so it can't be the only guard: the database constraint still decides |
| Amazon DynamoDB conditional writes (managed) | Writes with a `ConditionExpression` such as `attribute_not_exists(holder)`; a failed condition returns an error instead of writing | Conditional-update guards on a key-value store without running a database | Its TTL feature deletes expired items lazily (can take days, indicative), so check `hold_until` in the condition, not by waiting for TTL |
| Cloudflare Waiting Room / Queue-it (managed) | Hosted virtual waiting rooms in front of your site; you set how many visitors to let in per minute or how many may be active at once | Arrival-order lines with no code in your app; the queue page stays up even if your site struggles | You still choose the rate: set it from database capacity; per-visitor pricing and plan limits (indicative); bots join lines too |
| Ticketmaster Smart Queue / Verified Fan (publicly described) | A ticket seller's waiting room, with pre-registration so only verified fans get a code and a place in line (indicative) | Very large on-sales; filtering bots before they reach the line | The 2022 Eras Tour on-sale drew far more traffic than planned and the site struggled (indicative): a line can't create seats, and millions still go home without tickets |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-10-reservation-system`

| Plain-English intuition | Mastery term |
|---|---|
| "Two friends both walk to the empty seat" | Check-then-insert race: the phantom / write-skew shape on a row that doesn't exist yet (M09 applied) |
| "The usher writes one name per seat" | Database-enforced invariant: unique `(event_id, seat_id)`, conditional `UPDATE` with a row-count check, `EXCLUDE` for date ranges |
| "Jacket on the seat, cleared after 10 minutes" | Hold lifecycle with a TTL and lazy expiry in the availability predicate; stranded inventory from abandoned holds |
| "Same button press, same booking" | Idempotent reserve API keyed by a client idempotency key |
| "The rope line lets in what the lobby can hold" | Admission control: release rate = target utilisation × DB capacity ÷ attempts per buyer, closed when inventory runs out |
| "Sell 189 seats on a 180-seat plane" | Overbooking policy: `reserved + n ≤ total × (1 + overbook %)` with a walk / bump plan |

What changes at massive scale (`changes`, exactly 3):

1. "Best available" makes every buyer want the same first open row, so real systems use `SKIP LOCKED` or one ordered writer per event, and split inventory across databases by event.
2. The waiting room becomes signed tokens checked at the edge, with bots filtered before the line and the line closed once the remaining seats can't reach your position.
3. Inventory sold through partners (travel sites, resellers) lags behind the real count, so the last rooms can be oversold; overbooking limits and nightly reconciliation become business policy.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f19-booking-system-101-`)

**`f19-booking-system-101-q1` (scenario).** A campus theatre app books seats with `SELECT holder FROM seats WHERE show_id = ? AND seat_id = ?`, and if it's empty, `INSERT INTO bookings (show_id, seat_id, user_id) …`. On opening night, two students turned up with tickets for seat 12. What is the best fix?
- A. Run the `SELECT` a second time just before the `INSERT`, to be sure the seat is still free.
- B. Add `UNIQUE (show_id, seat_id)` to `bookings` and turn the duplicate-key error into "Seat taken, pick another". **(correct)**
- C. Cache the seat map in Redis (F12) so the availability check is faster and the gap is smaller.
- D. Add `UNIQUE (seat_id)` to `bookings`.
- *Hint:* Where must the check happen so that nothing can slip in between the check and the write?
- *Explanation:* The constraint makes the database itself refuse the second row for the same seat of the same show, however close together the two inserts are (B). A still leaves a gap between the second check and the insert: smaller, not gone. C makes the check faster but still separate from the write, and a cached copy can even be stale; seat maps can be cached, but the final check must hit the database. D stops the double sale but also stops seat 12 ever being sold for a second show.

**`f19-booking-system-101-q2` (scenario).** To be safe, the booking code runs `BEGIN; SELECT * FROM seats WHERE … FOR UPDATE;`, then shows the payment page and waits for the student to finish (up to **3 minutes**) before `UPDATE … ; COMMIT`. The app has a connection pool of **20** (F06). At 10:00, 20 students are on the payment page at once. What happens, and what is the fix?
- A. Nothing goes wrong: `FOR UPDATE` guarantees there's no double sale.
- B. All 20 connections are held for up to 3 minutes, so every other request in the app waits for a connection; instead write a hold (`holder`, `hold_until = now + 10 min`) in a short transaction that commits in milliseconds, and confirm with a conditional update after payment. **(correct)**
- C. Switch to optimistic locking, but keep the transaction open during payment.
- D. Raise the pool to 200 connections so the payers don't block anyone.
- *Hint:* What does each payer keep while the transaction is open, and for how long?
- *Explanation:* An open transaction holds its connection and its row lock until `COMMIT`, so 20 slow payers take the whole pool for minutes (B). A short hold transaction frees both at once and the expiry still protects the seat. A is right about double sales and wrong about everything else: no other page can reach the database. C removes the lock but still keeps 20 connections busy for 3 minutes. D just moves the queue: the database has fixed cores (F06's myth), and anyone wanting a seat being paid for still waits minutes for its lock.

**`f19-booking-system-101-q3` (scenario).** Students report being charged twice for one ticket. Logs show two Pay requests 80 ms apart from the same phone, and sometimes a third after a 3 s timeout. Which fix makes Pay safe?
- A. Disable the Pay button after the first tap.
- B. Have the app create a new idempotency key on each tap and send it with the request.
- C. Have the app create one idempotency key when the checkout page opens, send it on every Pay request and retry, and have the server store it (unique) with the result and return that result for a repeat. **(correct)**
- D. Add `UNIQUE (user_id, show_id)` to `bookings`.
- *Hint:* What must be the same across the double tap and the retry for the server to recognise a repeat?
- *Explanation:* One key per checkout, reused on every attempt, lets the server see all three requests as one booking and return the first result (C). A stops the double tap but not the timeout retry, a second tab, or a request that succeeded after the phone gave up. B gives each tap a fresh key, so every request looks new: nothing is caught. D blocks the duplicate but also stops a student from ever buying a second ticket for a friend, and it says nothing about the double charge on the payment side (F27).

**`f19-booking-system-101-q4` (scenario).** **8,000** fans want **800** seats at noon. Each admitted fan costs **4** database queries, the database handles **2,000** queries/s, and you want it at most **80%** busy. What admit rate should the waiting room use, and how long does the last fan in line wait?
- A. 2,000 fans/s: the database handles 2,000 per second; the line clears in 4 s.
- B. 400 fans/s; the last fan is admitted after 20 s. **(correct)**
- C. 500 fans/s; the last fan is admitted after 16 s.
- D. 40 fans/s, to be extra safe; the last fan is admitted after 200 s.
- *Hint:* Queries per second the database should see ÷ queries per fan = fans per second.
- *Explanation:* 2,000 × 0.8 = 1,600 queries/s ÷ 4 = **400** fans/s; 8,000 ÷ 400 = **20 s** (B). A counts fans as if each were one query: 2,000 fans/s × 4 = 8,000 queries/s, 4× capacity. C is the 100% ceiling (2,000 ÷ 4) with no room for refreshes or a slow query. D is safe but makes fans wait 10× longer for no reason, and all 800 seats are held after just 20 s anyway.

### Mini-design prompt (`defend`-style, id `f19-booking-system-101-design`)

**Prompt.** "CampusTix" sells tickets for campus events. It has **10,000** users today and plans for **1,000,000** (many campuses). The spring concert has **500** numbered seats and goes on sale at **10:00**; **5,000** students try in the first minute, most within the first 10 s. Choose the guard, the hold length, the idempotency key, the waiting room's admit rate, and say how long the line takes, when every seat is held, how many students go home without a seat and when the last seat sells. Then redo the numbers for a **5,000**-seat arena show at 1,000,000 users with **100,000** students in the first minute.

**Numbers (indicative).** One PostgreSQL primary handles **1,000** queries/s; run it at ≤ **80%**. Each admitted student costs **5** queries (seat map 2, hold 1, confirm 1, idempotency record 1). **20%** of holds are never paid; **10%** of buyers need **3 minutes** to pay. An idempotency record is about 200 B. Payment is a separate system (F27).

**Walkthrough answer.**
1. **Without a waiting room.** 5,000 in 10 s = **500** students/s × 5 = **2,500** queries/s, 2.5× what the database can do: about 300 students/s get error pages and hit refresh, making it worse.
2. **Admit rate.** 1,000 × 0.8 = 800 queries/s ÷ 5 = **160** students/s. The last student is admitted after 5,000 ÷ 160 = **31.25 s**; every seat is held after 500 ÷ 160 = **3.125 s**. **4,500** students can't get a seat: once all seats are held, the page says so and that some holds may return at 10:10.
3. **Guard.** Create 500 rows in `seats` when the concert is set up. Hold with `UPDATE seats SET holder = ?, hold_until = now() + interval '10 min' WHERE show_id = ? AND seat_id = ? AND (holder IS NULL OR hold_until < now())` and treat 0 rows as "taken". Keep `UNIQUE (show_id, seat_id)` on `bookings` as a backstop. No `FOR UPDATE` held across payment; with 1 statement per hold there's nothing to wait for.
4. **Hold length.** **10 minutes**: over the 3 minutes slow payers need (2 minutes would time out 10% = **50** students), and short enough to sell out in about half an hour. Abandoned holds: 500 × 0.2 = **100** seats stuck until 10:10, then 20 until 10:20, then 4 until 10:30: last seat at about **10:30** (3.1 s + 3 × 10 min = **1,803.1 s**). Confirm after payment with `… WHERE holder = me AND hold_until > now()`; 0 rows means refund (F27).
5. **Idempotency key.** The app creates `checkout_id` when the seat page opens and sends it on Hold and Pay, including retries. The server stores `idempotency_keys(key PRIMARY KEY, result, created_at)` and returns the stored result for a repeat; keep 24 h: 5,000 × 200 B = **1 MB**.
6. **At 1,000,000 users.** Serve the seat map from a cache (F12), so each student costs 3 queries (hold, confirm, key), not 5: 800 ÷ 3 = **266.7** students/s. 100,000 ÷ 266.7 = **375 s** (6.25 min) for the last in line; all 5,000 seats held after 5,000 ÷ 266.7 = **18.75 s**; **95,000** go home without a seat, so close the line once every seat is held instead of making them wait 6 minutes for "sold out". 20% abandon: **1,000** seats back at +10 min. Use a hosted waiting room; splitting inventory across databases and bot filtering are M10.

**Self-check rubric.**
- You put the availability check inside the database write (conditional update or unique constraint) and said what the loser sees.
- You derived the admit rate from database capacity × headroom ÷ queries per student, and computed the line time and the time to hold every seat.
- You chose a hold length from the slow payers' time and computed the seats stuck in abandoned holds and when the last seat sells.
- Your idempotency key is created once per checkout, reused on retries, stored with a unique constraint and kept for a stated time.
- You stated how many students go home without a seat and when they are told, at both 10,000 and 1,000,000 users.

### Glossary (10 terms; every `<Term>` used in the chapter appears here)

| Term | Plain-English definition |
|---|---|
| Check-then-book race | Two buyers both check that a seat is free, both hear "yes", and both book it, because nothing stops the second booking between the first one's check and its write. |
| Unique constraint | A database rule that no two rows may have the same value in a column or set of columns, such as `(show_id, seat_id)`; the database rejects the second insert with a duplicate-key error. |
| Conditional update | An `UPDATE` whose `WHERE` clause includes the condition that must still be true, such as `holder IS NULL`, so it changes 1 row if the condition held and 0 rows if someone got there first. |
| Pessimistic locking | Locking a row before changing it (`SELECT … FOR UPDATE`) so anyone else who wants it waits until you commit; safe, but people queue for that row. |
| Optimistic locking | Not locking; instead reading a version number and writing only if it hasn't changed (`UPDATE … WHERE version = 7`), and retrying or giving up if 0 rows change. |
| Contention | How many requests want the same row at the same moment; with high contention most attempts wait (pessimistic) or fail and retry (optimistic). |
| Hold | A temporary claim on a seat with an expiry time (`hold_until`), made before payment; it becomes a booking if the buyer pays in time and is free again once the time passes. |
| Idempotency key | A unique id the app creates once per checkout and sends with every Book or Pay request, including retries; the server stores it with the result, so a repeat returns the first result instead of booking again. |
| Virtual waiting room | A holding page in front of the booking site that lines visitors up in arrival order and lets in a fixed number per second, so the database only sees the load it can handle. |
| Overbooking | Deliberately selling more places than exist because some buyers reliably don't show up, with a rule for what happens when too many do; a business choice, not a bug. |

---

## Open questions

1. **Two panels, one page.** The race panel (guard, k) and the drop panel (hold time, admit rate) don't affect each other's numbers: the drop assumes a working guard, and an event says the race panel is what happens on any one popular seat. Coupling them (for example, queries per student depending on the guard) was considered and dropped to keep every number hand-checkable within 4 controls.
2. **Race model is the worst case.** All k checks land before the first write, so `None` sells the seat k times. Real double sales need the checks to overlap within the few milliseconds between check and write; the count of double sales on a real on-sale would be lower but non-zero. Losers don't retry seat 12; the optimistic retry cost on a shared counter (k(k+1)/2 attempts) is taught in card 4, not simulated, and `Optimistic` isn't a separate Guard option (card 4 says the conditional update is the same idea).
3. **Drop model simplifications.** Fixed 5 queries per student; students beyond the database's 200/s get one error page each and their refreshes aren't added; returned seats are re-taken in 0 s; every hold in a round starts at the same moment; abandonment per round is rounded down; "slow payers timed out" is counted for the first round only (50), not later rounds. Payment time for normal payers is not modelled. Sell-out time ignores the few seconds each refill round takes.
4. **Idempotency key isn't in the sandbox.** Keeping to 4 controls, it is taught in the StepTrace, card 6, myth 2, q3 and the mini-design. A toggle was considered in place of the hold-time control.
5. **Terms shared with F18.** F18 (written in parallel) may also wrap `SELECT … FOR UPDATE`, optimistic / pessimistic locking or "lost update" as Terms. This spec wraps Pessimistic locking and Optimistic locking in booking wording and points to F18 for transaction semantics; align the two glossary sentences when both are built. "Race condition" stays F06's term; the check-then-book race is its booking-shaped special case.
6. **Dedupe key vs idempotency key.** F15 says build the key from the event, not a random id made when queuing. Here the "event" is one checkout, so the key is created when the checkout page opens and reused on every retry; card 6 states the link so the two chapters don't seem to contradict each other.
7. **Tool facts from memory.** `SKIP LOCKED` versions (Postgres 9.5+, MySQL 8.0+), MySQL's ≈ 50 s default lock-wait timeout, Postgres `EXCLUDE` constraints, Redis `SET NX EX`, DynamoDB `ConditionExpression` and lazy TTL deletion, Cloudflare Waiting Room / Queue-it settings and pricing, Ticketmaster Smart Queue / Verified Fan and the 2022 Eras Tour on-sale are indicative and were not checked against current sources.
8. **Cross-references.** F02 / F06 (idempotent, race condition, connection pool), F04 (unique index, rows affected), F07 / F33 (rate limits, named only), F12 (seat map cache, one line), F14 (queue internals, not taught), F15 (dedupe key), F18 (transactions, `FOR UPDATE`), F26 (sagas, not mentioned beyond scope), F27 (payment and refunds) are referenced, not re-taught. The analogy (cinema with unreserved seats) does not repeat F01–F18's. The myths don't repeat earlier chapters' (F06's "worked in testing" race myth is about testing; myth 1 here is about the check-then-book pattern).
