---
slug: f27-payments-ledger-101
id: F27
title: "Payments & Ledger 101"
phase: 2
bridges_to: mastery-18-payments-ledger
---

# F27: Payments & Ledger 101

Summary line for the chapter header: *Keep money as whole cents, write every movement twice so the books always add up to zero, follow a card payment from "authorize" to "settled", make "Pay" safe to press twice, cope with provider messages that arrive twice or out of order, and tick your books against the provider's report every morning.*

All fees, settlement delays, refund and duplication rates are **indicative** toy constants (stated in Tab 2), chosen so the arithmetic is easy to check by hand. The provider fee in this chapter is **2% + 10¢** (real card fees are often nearer 3% + 30¢, indicative). Every float result quoted is the exact output of JavaScript double arithmetic, checked with Node.

**Batch scope.** F27 owns (a) **money as integers** in the smallest unit (cents), never floats; (b) the **double-entry ledger**: every movement is two or more entries that sum to zero, balances are derived by summing entries, entries are append-only and a mistake is fixed with a reversing entry, never an `UPDATE`; (c) the **card payment flow** through an external provider: payment intent → authorize → capture → settle → refund, and why authorize and capture are separate; (d) the **idempotency key on "charge"**, building on F19's key, with the difference that a payment key is also sent to the provider; (e) **webhooks**: asynchronous, sometimes duplicated, sometimes out of order, handled by event id and forward-only states; (f) **daily reconciliation** of your ledger against the provider's report, with mismatches classed as missing, duplicate or amount differs; (g) **fees as their own ledger entries**. It does **not** re-teach transactions or isolation (F18: "write the entries in one local transaction"), sagas or the outbox (F26: a payment is one step of a saga; named only), booking holds (F19), notifications (F15), or Mastery depth (M18): fraud detection, PCI scope, multi-currency FX, chargebacks, ledger sharding, hot accounts at scale, unknown-outcome states and settlement netting are named at most.

### Terms used (wrap the first use in `<Term>`; all 10 are in the glossary)

Minor unit · Double-entry ledger · Reversing entry · Payment provider · Payment intent · Authorization · Capture · Settlement · Webhook · Reconciliation

"Account", "entry", "debit / credit", "derived balance", "refund", "fee", "payout", "floating point", "chargeback", "event id", "forward-only state" and "settlement report" are explained inline in plain words, not wrapped in `<Term>`, to keep distinct Terms at 10. "Idempotency key" (F19's Term), "idempotent" (F02, F06), "transaction" and "commit" (F18), "at-least-once delivery" and "dead-letter queue" (F14), "dedupe key" and "notification provider" (F15), "unique constraint" (F19), "peak factor" and decimal MB/GB (F08) are earlier chapters' terms and are used unwrapped with a pointer. F15 used "webhook" inline for delivery receipts; here **Webhook** is wrapped because payments depend on it, with the same meaning ("the provider calls your server back"). "Payment provider" is F15's "notification provider" idea for money; card 4 says so.

### Toy setup (used across Learn)

**ClubHub** (F01, F20) now has a shop for club merch. **Ana** buys a chess-club T-shirt for **$15.00 = 1,500 cents**. The shop takes cards through a payment provider that charges **2% + 10¢** per captured charge (1,500 × 2% = 30 + 10 = **40¢**) and pays out **2 days** later.

The shop's ledger has four accounts (columns of money). A minus means money left that account, a plus means it arrived:

| Account | What it tracks |
|---|---|
| `customers` | money customers have paid us (goes negative as they pay) |
| `provider_balance` | money the provider holds for us and hasn't paid out yet |
| `fees` | fees the provider kept |
| `bank` | money in our real bank account |

---

## Tab 1: Learn

### Before You Start

1. From F18: a transaction saves several writes all together or not at all; the debit and credit of a transfer belong in one.
2. From F19: an idempotency key is created once per checkout and sent with every Pay request and retry, so a repeat returns the first result.
3. From F14 and F15: queues and providers deliver **at least once**, so the same message can arrive twice, and a dedupe key lets you skip the repeat.

### Everyday Analogy

The parent volunteer who runs the school-trip money writes every £20 payment twice: once as "out of the Smith family's column" and once as "into the trip fund", so every page adds up to zero and a forgotten line shows up at once. A mistake is never rubbed out; it gets a new correcting line underneath, so anyone can see what happened. At the end of the month the treasurer ticks each line against the bank statement, and a parent who taps "pay" twice on the school app must still pay only once. The analogy breaks down on speed and distance: the "bank statement" comes from a provider you don't control, and its letters can arrive twice or in the wrong order.

### Why This Exists

**Problem.** Money bugs are silent. A float adds 0.1 + 0.2 and gets 0.30000000000000004; a `balance` column that is overwritten keeps no trace of why it changed; a retried "Pay" charges a student twice; the provider's message that a payment was refunded arrives before the one saying it was paid.

**Fix.** Store whole cents. Record every movement as entries that sum to zero, never edit them, and derive balances by adding entries up. Give each charge one idempotency key that the provider also sees. Handle provider messages by event id and only ever move a payment forward. Every morning, match your ledger row by row against the provider's report.

**When not to use it.** A club collecting £5 subs in cash once a term needs a spreadsheet, not a ledger service. Even with a provider, a small shop can lean on the provider's dashboard until it must answer "where did this cent go?"

*(≈ 145 words.)*

### Follow One Request (StepTrace)

Toy setup: Ana's $15.00 T-shirt, order 41.

| # | label | detail |
|---|---|---|
| 1 | Create intent | The shop saves order 41 and asks the provider for a payment intent of **1,500** cents (an integer, never `15.0`), sending idempotency key `order-41`. Ledger: **0** entries; nothing has moved yet. |
| 2 | Authorize | Ana enters her card. The provider checks it with her bank and puts a **1,500¢** hold on her card. She sees "pending"; the shop still has **$0**. Ledger: still **0** entries. |
| 3 | Capture | The T-shirt ships, so the shop captures. The provider takes 1,500¢ and keeps a 40¢ fee, then calls the shop's webhook (event `evt_9`). One transaction writes 4 entries: customers **−1,500**, provider_balance **+1,500**, provider_balance **−40**, fees **+40**. Sum: **0**. |
| 4 | Same event again | The provider didn't get the shop's "OK" in time and resends `evt_9`. The shop finds `evt_9` already recorded and skips it: **0** new entries, provider_balance stays **1,460**. |
| 5 | Settle and tick | 2 days later the provider pays **1,460¢** into the bank: provider_balance **−1,460**, bank **+1,460**, so provider_balance is **0**. Next morning's reconciliation finds the capture, the fee and the payout in the provider's report: **3** rows matched, **0** mismatches. |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **Money is whole cents, never floats**
   - *definition:* Store every amount as an integer count of the currency's <Term def="The smallest unit a currency is counted in, such as the cent for dollars or the penny for pounds; money is stored as a whole number of these (1,500 cents), never as a decimal float.">minor unit</Term>: $15.00 is `1500` cents in a `BIGINT` column. A float (floating-point number) stores binary fractions, and most decimal amounts like 0.1 can't be written exactly in binary, so every sum is very slightly off.
   - *example:* `0.1 + 0.2` gives **0.30000000000000004**, so `0.1 + 0.2 === 0.3` is **false**. Adding 0.1 a thousand times gives **99.9999999999986**, not 100. Convert $0.29 to cents with `Math.floor(0.29 * 100)`: 0.29 × 100 is **28.999999999999996**, so you charge **28¢**. In cents: 10 + 20 = 30, 1,000 × 10 = 100,000, and 29 is 29.
   - *gotcha:* Dividing still needs a rule. Split $10.00 three ways: 1,000 ÷ 3 = 333 remainder 1, so the shares are **333, 333 and 334**, adding back to exactly 1,000. And not every currency has 100 minor units (the yen has none, some have 1,000; named only), so store the currency next to the amount.

2. **Double-entry: every movement written twice**
   - *definition:* A <Term def="A ledger where every movement of money is written as two or more entries in different accounts that add up to zero (money leaves one account and arrives in another), so a missing or extra line shows up as a total that isn't zero.">double-entry ledger</Term> records each movement as a group of entries in different accounts that sum to zero: money leaves one account (−) and arrives in another (+). Accountants call the two sides debit and credit; this chapter uses − and + to keep the arithmetic plain.
   - *example:* Ana's capture: customers −1,500, provider_balance +1,500, provider_balance −40, fees +40 → −1,500 + 1,500 − 40 + 40 = **0**. Write all 4 entries in one local transaction (F18) so none is ever saved alone. Add up every entry in the ledger: always **0**. If someone's code writes only the +1,500, the total becomes **+1,500** and an alarm can say so.
   - *gotcha:* Zero proves the entries balance, not that they are right. Posting the same capture twice adds two balanced groups: the total is still 0 but you think you have twice the money. That is what reconciliation (card 8) catches.

3. **Balances are sums; mistakes get a reversing entry**
   - *definition:* An account's balance is never stored as the truth; it is derived: `SELECT SUM(amount) FROM entries WHERE account = 'provider_balance'`. Entries are append-only. A mistake is fixed with a <Term def="A new ledger entry group that exactly undoes an earlier wrong one (same accounts, opposite signs); the wrong entries stay in the history and the correct ones are added after it.">reversing entry</Term>: a new group with the opposite signs, followed by the correct one. You never run `UPDATE` or `DELETE` on entries.
   - *example:* Staff posted Ana's shirt as 1,050 instead of 1,500: group G7 = customers −1,050, provider_balance +1,050. Fix: G8 = customers +1,050, provider_balance −1,050 (the reversal), then G9 = customers −1,500, provider_balance +1,500. provider_balance = 1,050 − 1,050 + 1,500 = **1,500**, and the **6** rows show what went wrong and when. An `UPDATE` to 1,500 would give the same number with **0** rows of history.
   - *gotcha:* Summing millions of entries on every page view is slow, so real systems also keep a cached balance per account, updated in the same transaction as the entries (F18). The cache is a convenience; the entries stay the truth, and the cache can be rebuilt from them.

4. **The provider, the payment intent, and authorize vs capture**
   - *definition:* You can't take money from a card yourself; a <Term def="A company (Stripe, Adyen, PayPal Braintree, Square) that talks to card networks and banks for you: it checks cards, moves the money, keeps a fee and pays the rest into your bank account later.">payment provider</Term> does, the way F15's notification provider delivers pushes. You start with a <Term def="The provider's record of one payment you intend to take (amount in minor units, currency, your order id); it moves through states such as authorized, captured and refunded.">payment intent</Term>, the provider's record of one payment. <Term def="The card's bank approving a payment and holding the amount on the card; no money has moved to you yet, and an unused hold expires after some days.">Authorization</Term> checks the card and holds the money; <Term def="Telling the provider to actually take an authorized amount; only now does money move towards you (and the fee is charged).">capture</Term> actually takes it.
   - *example:* A pre-order for a $15.00 shirt that ships in 3 days: authorize **1,500¢** today (the hold), capture when it ships. If it turns out to be out of stock, cancel the authorization: the hold disappears, **0** money moved, **0¢** fee, nothing to refund. Capture immediately and cancel later, and you must refund 1,500¢ and (with this toy provider) still lose the **40¢** fee.
   - *gotcha:* A hold doesn't last forever: unused authorizations expire after some days (often about 7, indicative), so capture soon or authorize again. And "authorized" is not "paid": ship only after capture succeeds.

5. **Settlement, refunds and fees as their own entries**
   - *definition:* After capture the money sits with the provider. <Term def="The provider paying the money it collected for you, minus its fees and refunds, into your bank account, usually a day or more after capture, together with a report listing what each payout contains.">Settlement</Term> is the provider paying it into your bank, minus fees and refunds, days later, with a settlement report listing every row. A refund sends captured money back to the customer. Each is its own entry group, and a fee is never hidden inside another number.
   - *example:* Day 1: three shirts captured, 3 × 1,500 = 4,500¢, fees 3 × 40 = 120¢; one is refunded the same day (−1,500¢; this toy provider keeps its 40¢ fee). Payout on day 3: 4,500 − 120 − 1,500 = **2,880¢**. Entries for the payout: provider_balance −2,880, bank +2,880. If you recorded only sales, you would expect **3,000¢** and wonder where **120¢** went.
   - *gotcha:* Fee rules differ: some providers keep the fee on a refund, some fees depend on the card, and some are charged monthly. Take the fee from the provider's event or report, not from your own formula, and post it as its own entry.

6. **An idempotency key on "charge"**
   - *definition:* F19's idempotency key, made once per order and reused on every retry, protects your own database. For a payment the same key is **also sent to the provider** (Stripe's `Idempotency-Key` header). The provider stores it with the result, so a second "charge 1,500¢" with key `order-41` returns the first charge instead of making a new one, even if your server crashed before saving the first reply.
   - *example:* Ana taps Pay, the phone times out after 10 s and the app resends; she then taps Pay again: **3** requests. No key: up to **3** charges, 4,500¢. A new key per tap: the resend is caught, the second tap isn't: **2** charges. Key `order-41` on all three: **1** charge of 1,500¢, and the other two get the same answer.
   - *gotcha:* Checking "does order 41 already have a payment?" in your database first is not enough: two requests can both check before either saves (F19's race), and a crash after the provider charged but before you saved leaves no row to find. Providers also forget keys after a while (about 24 hours at Stripe, indicative), so a retry days later counts as new.

7. **Webhooks: late, twice, or out of order**
   - *definition:* The provider tells you what happened by calling your server: a <Term def="An HTTP request the provider sends to your server when something happens (payment captured, refunded); it is retried until you answer OK, so it can arrive late, more than once, or out of order.">webhook</Term>. It retries until you answer `200 OK`, so the same event can arrive twice (at least once, F14), and two events can arrive in either order. Handle each event once by its event id (a dedupe key, F15), and let a payment's state only move forward: created → authorized → captured → refunded.
   - *example:* Order 9 ($6.00) is captured, then refunded a minute later. Deliveries: `refunded`, then `captured`. A naive handler that ignores a refund for an order it hasn't seen captured drops the refund, then marks the order **captured**: the shop thinks it is owed **600¢** more and the order shows "paid". The safe handler records both events (both moved money) and keeps the state at **refunded**, since captured comes before refunded.
   - *gotcha:* Answer the webhook fast and do slow work afterwards (F06): a handler that takes 30 s gets the event resent while it is still working. Some providers resend for days (about 3 at Stripe, indicative), so keep processed event ids at least that long.

8. **Reconciliation: tick every line against the provider**
   - *definition:* <Term def="Comparing your own ledger, row by row, with an outside record (the provider's report or the bank statement) and flagging every difference: a row missing on one side, a row counted twice, or an amount that differs.">Reconciliation</Term> is the treasurer ticking lines against the bank statement. Every morning, match each row of the provider's report to your ledger by payment id and flag three kinds of mismatch: **missing** (on one side only), **duplicate** (counted twice), **amount differs**. Someone then fixes each with a new entry.
   - *example:* Yesterday's 10 captures:

     | Order | Provider report | Your ledger | Result |
     |---|---|---|---|
     | 1, 2, 4, 6, 7, 9, 10 | 1,500 · 435 · 1,200 · 115 · 800 · 600 · 60 | same | 7 matched |
     | 3 | 28 | 29 | amount differs by 1¢ |
     | 5 | 250 | 250, 250 | duplicate |
     | 8 | 320 | — | missing (webhook lost) |

     Provider total 5,308¢; ledger total 5,239¢: off by **69¢** (= −320 + 250 + 1). The total alone can't tell you which orders; the rows find **3** mismatches.
   - *gotcha:* Matching only daily or monthly totals hides errors that cancel out: a $6.00 order posted twice and another $6.00 order never posted give identical totals. Match row by row, and do it daily: a student charged twice notices within days, not at month end.

### Common Beginner Myths

- **Myth: "Use a float for money and round when you display it."** The rounding happens too late: code that turns $0.29 into cents with `Math.floor(0.29 * 100)` charges 28¢, and in the sandbox three such prices leave your books 3¢ away from the provider's. Store integers in cents from the start.
- **Myth: "When the provider says 'payment succeeded', the money is in the bank."** It is captured at the provider. It reaches your bank days later, minus fees and refunds: Ana's $15.00 arrives as **$14.60**, two days later.
- **Myth: "Each webhook arrives once, in the order things happened."** Webhooks are retried until you answer, so duplicates are normal, and a refund can arrive before the capture it undoes. In the sandbox a naive handler double-counts one $2.50 order and loses one $6.00 refund: 835¢ off.
- **Myth: "If our total matches the provider's total, our books are right."** Errors can cancel: one order posted twice and another never posted give the same total. Only matching row by row finds both.

---

## Tab 2: Play

### Concept: "ClubHub shop's Friday"

You choose how amounts are stored, how the books are kept, how the Pay button's idempotency key is made, and how the webhook handler treats repeated and out-of-order events. The sandbox replays the **same fixed day of 10 orders** and shows what the provider actually charged and pays out, what your books think you are owed, how many customers were charged twice, whether the ledger still sums to zero, each order's final state, and what the next morning's reconciliation finds.

The sandbox (plain divs) shows:
- **Order strip:** 10 order chips. A chip is `emerald` when correct; `rose` with `charged ×2` for a double charge; `amber` with `28¢ sent for 29¢` for a float truncation; `rose` with `shows captured · refunded at provider` for a wrong state.
- **Webhook stream:** the 12–14 deliveries of the day in arrival order as small boxes (`evt_c5`, `evt_r9` …). Under the safe handler a repeated id is drawn `zinc` and labelled `skipped (seen)`; under the naive handler it is `rose` and labelled `posted again`. The early refund for order 9 is labelled `dropped` (naive) or `posted · state stays refunded` (safe).
- **Books panel:** Double-entry: a 4-column table (`customers`, `provider_balance`, `fees`, `bank`) with each account's derived balance and the grand total. Balance column: a single `balance` box.
- **Reconciliation table:** one row per provider report row, ticked `emerald` or flagged `rose` with its mismatch class; under Balance column, one row "day total" only.
- **Metrics row** (6, below) and **Events** (one line per notable thing, saying what happened and why).

One idea: **cents, double entries, one key per order and a forward-only webhook handler each remove one class of money bug, and reconciliation is how you find whichever one you forgot.**

### The scripted day (stated in the sandbox description; fixed, no randomness)

Fee per captured charge, in integer cents (indicative): `fee(A) = floor((2 × A + 50) / 100) + 10` (2% rounded to the nearest cent, halves up, plus 10¢). The provider keeps the fee when an order is refunded. The payout is sent the next business day; the sandbox shows the day's settlement report.

| Order | Item | Price | Cents | `Math.floor(price × 100)` | Fee | What happens |
|---|---|---|---|---|---|---|
| 1 | T-shirt | $15.00 | 1,500 | 1,500 | 40 | normal |
| 2 | Badge set | $4.35 | 435 | **434** | 19 | normal |
| 3 | Sticker | $0.29 | 29 | **28** | 11 | normal |
| 4 | Event ticket | $12.00 | 1,200 | 1,200 | 34 | the request times out; the HTTP library resends the same request once |
| 5 | Tote bag | $2.50 | 250 | 250 | 15 | its `captured` webhook is delivered twice |
| 6 | Keyring | $1.15 | 115 | **114** | 12 | normal |
| 7 | Mug | $8.00 | 800 | 800 | 26 | the customer double-taps Pay (two taps) |
| 8 | Notebook | $3.20 | 320 | 320 | 16 | normal |
| 9 | Poster | $6.00 | 600 | 600 | 22 | refunded in full the same day; its `refunded` webhook arrives before its `captured` one |
| 10 | Pin | $0.60 | 60 | 60 | 11 | normal |
| | **Total** | | **5,309** | **5,306** | **206** | |

(Float × 100 values, checked in Node: 4.35 × 100 = 434.99999999999994; 0.29 × 100 = 28.999999999999996; 1.15 × 100 = 114.99999999999999; the other seven are exact. The three truncated amounts keep the same fee: 434 → 19, 28 → 11, 114 → 12.)

**Webhook delivery order** (one `captured` event per provider charge, one `refunded` event; extra charges `4b`, `7b` exist only when the key setting lets them through):

`c1, c2, c3, c4, [c4b], c5, c6, c5 (repeat), c7, [c7b], c8, r9, c9, c10`

### Controls (4)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Money type | Segmented | `Float dollars` / `Integer cents` | `Integer cents` | Store prices as decimal floats (and convert with `Math.floor(price × 100)` when charging) or as whole cents. |
| Bookkeeping | Segmented | `Balance column (UPDATE)` / `Double-entry ledger` | `Double-entry ledger` | One `balance` number updated per payment (fees not recorded), or entries that sum to zero with fees as their own entries. |
| Idempotency key | Segmented | `No key` / `New key per tap` / `One key per order` | `One key per order` | What the app sends to the provider with each charge; a repeat with a known key returns the first charge. |
| Webhook handler | Segmented | `Naive (apply as it arrives)` / `Dedupe by event id + forward-only` | `Dedupe by event id + forward-only` | How your server treats repeated and out-of-order provider events. |

### Model (pure `simulate()`, no randomness)

Constants (all **indicative**):

```
PRICES_D = [15.00, 4.35, 0.29, 12.00, 2.50, 1.15, 8.00, 3.20, 6.00, 0.60]   // JS number literals
PRICES_C = [1500, 435, 29, 1200, 250, 115, 800, 320, 600, 60]
REFUNDED = 9
fee(A)   = floor((2 × A + 50) / 100) + 10          // integer cents
STATE    = { created: 0, captured: 1, refunded: 2 }
```

Derived inputs (an unknown option falls back to the default):

```
float  = money == 'float'
ledger = book == 'double' ? 'double' : 'column'
key    ∈ { 'none', 'tap', 'order' }                // default 'order'
safe   = hook != 'naive'
```

**1. What the provider does (always integer cents)**

```
sent(i)   = float ? Math.floor(PRICES_D[i] × 100) : PRICES_C[i]
charges   = one per order, plus 4b if key == 'none', plus 7b if key != 'order'
            (each charge: amount A = sent(order), fee = fee(A))
refund    = sent(9)                                   // 600 either way
captures  = Σ A;  fees = Σ fee
payout    = captures − fees − refund                  // what the provider pays out
reportRows= charges.length + 1                        // captures + 1 refund
doubleCharged = charges.length − 10                   // customers charged twice
```

**2. What your server does with each delivery, in delivery order**

```
for each delivery e:
  if safe and seen(e.id): skip;  mark seen(e.id)
  if e is captured (order o, fee f):
     double: post [customers −p(o), provider_balance +p(o)] and [provider_balance −f, fees +f]
     column: balance += p(o)                         // fee ignored
     state[o] = safe ? max(state[o], captured) : captured
  if e is refunded (order 9):
     if safe or state[9] == captured:
        double: post [customers +p(9), provider_balance −p(9)];  column: balance −= p(9)
        state[9] = refunded
     else: ignored ("refund for an order not yet captured")
where p(o) = float ? PRICES_D[o] (our own price, a float) : PRICES_C[o]; f is in cents, posted as f / 100 under float
```

**3. Outputs**

```
books      = double ? Σ provider_balance entries : balance
booksC     = float ? Math.round(books × 100) : books
offC       = booksC − payout                          // + means your books expect more than the provider pays
ledgerSum  = double ? Σ all entries : n/a ("can't check")
wrongState = count of orders whose final state ≠ (9 ? refunded : captured)
recon (double only):
  duplicate = doubleCharged + (provider events posted more than once)
  missing   = provider rows with no ledger row + ledger rows with no provider row
  amount    = provider rows whose cents ≠ Math.round(ledger amount × 100)
recon (column): totals only: one comparison, |offC| cents, rows unknown
```

**Clamps and guards:**
- Inputs come from fixed option lists. Under `Integer cents` every value is an integer and no division occurs except the integer `fee()` formula (divisor 100). Under `Float dollars`, sums are computed as JS doubles **in delivery order**, exactly as listed, so builders get the same bits; compare floats only after `Math.round(x × 100)`, never with `===`.
- Largest values: `captures` 7,309¢, `payout` 6,443¢, `offC` 1,119¢. No rate, so no saturation label. Every displayed number passes `finite()`.
- Formats: money `$45.03` (2 decimals, from integer cents); `offC` as `{n}¢` and, when ≥ 100, `{n}¢ ($x.xx)`; under float the books' raw double (e.g. `45.03000000000001`) appears in the metric hint.
- Under `Balance column`, the ledger-sum metric reads `can't check: one column has no other side` and reconciliation shows totals only.

### Metrics row (6)

| Metric | Value | Tone |
|---|---|---|
| Provider pays out | `${payout}` with hint "captures {captures}¢ − fees {fees}¢ − refund 600¢" | neutral |
| Your books expect | `${booksC} · {offC}¢ off` (or `· matches`); hint shows the raw float under `Float dollars` | ok 0, bad otherwise |
| Customers charged twice | `{doubleCharged}` with orders listed (`order 4, order 7`) | ok 0, bad > 0 |
| Ledger sums to zero | `yes · 0¢` or `no · {n}¢`, or `can't check: one column has no other side` | ok yes, bad no, warn can't check |
| Order states | `10 of 10 correct` or `9 of 10 · order 9 shows captured, refunded at provider` | ok all, bad otherwise |
| Reconciliation | `0 mismatches in {reportRows} provider rows`, or `{d+m+a} mismatches in {reportRows} rows: {d} duplicate · {m} missing · {a} amount`, or `totals only: off by {offC}¢, rows unknown` | ok 0, bad mismatches, warn totals only |

### Presets (3)

Each sets all four controls.

| Name | Money type | Bookkeeping | Idempotency key | Webhook handler |
|---|---|---|---|---|
| Floats and one balance column | Float dollars | Balance column | One key per order | Dedupe + forward-only |
| Retries without a key | Integer cents | Double-entry ledger | No key | Dedupe + forward-only |
| Naive webhook handler | Integer cents | Double-entry ledger | One key per order | Naive |

**1. Floats and one balance column**

| Quantity | Arithmetic | Value |
|---|---|---|
| Provider charges | 10 charges; amounts sent 5,309 − 3 (orders 2, 3, 6 truncated) = 5,306; fees 206 | |
| Provider pays out | 5,306 − 206 − 600 | **$45.00** |
| Your books expect | balance = 15 + 4.35 + 0.29 + 12 + 2.5 + 1.15 + 8 + 3.2 + 6 + 0.6 − 6 = 47.09 (double: `47.09`) → 4,709¢; 4,709 − 4,500 | **$47.09 · 209¢ ($2.09) off** (bad): 206¢ of unrecorded fees + 3¢ of truncation |
| Customers charged twice | one key per order | **0** |
| Ledger sums to zero | single column | **can't check** (warn) |
| Order states | safe handler | **10 of 10 correct** |
| Reconciliation | column | **totals only: off by 209¢, rows unknown** (warn) |

**2. Retries without a key**

| Quantity | Arithmetic | Value |
|---|---|---|
| Provider charges | 12: orders 1–10 + 4b (1,200¢, fee 34) + 7b (800¢, fee 26); captures 5,309 + 2,000 = 7,309; fees 206 + 60 = 266 | |
| Provider pays out | 7,309 − 266 − 600 | **$64.43** |
| Your books expect | each capture event posted once, including 4b and 7b: provider_balance = 7,309 − 266 − 600 = 6,443 | **$64.43 · matches** (ok) |
| Customers charged twice | 12 − 10 | **2** (order 4, order 7) (bad) |
| Ledger sums to zero | every group balanced | **yes · 0¢** |
| Order states | | **10 of 10 correct** |
| Reconciliation | 13 report rows; orders 4 and 7 each have 2 captures | **2 mismatches in 13 rows: 2 duplicate · 0 missing · 0 amount** (bad) |

**3. Naive webhook handler**

| Quantity | Arithmetic | Value |
|---|---|---|
| Provider charges | 10 charges, 5,309¢, fees 206 | |
| Provider pays out | 5,309 − 206 − 600 | **$45.03** |
| Your books expect | captures posted 5,309 + 250 (c5 twice) = 5,559; fees posted 206 + 15 = 221; refund r9 ignored (order 9 not yet captured) → 5,559 − 221 = 5,338; 5,338 − 4,503 = 835 = (250 − 15) + 600 | **$53.38 · 835¢ ($8.35) off** (bad) |
| Customers charged twice | | **0** |
| Ledger sums to zero | every posted group balanced | **yes · 0¢** (the bug is invisible to this check) |
| Order states | r9 ignored, then c9 sets captured | **9 of 10 · order 9 shows captured, refunded at provider** (bad) |
| Reconciliation | 11 report rows; c5 in ledger twice; r9 in report, not in ledger | **2 mismatches in 11 rows: 1 duplicate · 1 missing · 0 amount** (bad) |

Default state (no preset): Integer cents, Double-entry, One key per order, Dedupe + forward-only → provider pays **$45.03**, books **$45.03 · matches**, charged twice **0**, ledger **yes · 0¢**, states **10 of 10 correct**, reconciliation **0 mismatches in 11 provider rows**.

Full outcome table (all 24 combinations; "pays" and "books" in cents; recon = duplicate / missing / amount, or T = totals only):

| Money | Books | Key | Handler | Pays | Books | Off | ×2 | States wrong | Recon | Rows |
|---|---|---|---|---|---|---|---|---|---|---|
| cents | double | none | naive | 6,443 | 7,278 | 835 | 2 | 1 | 3 / 1 / 0 | 13 |
| cents | double | none | safe | 6,443 | 6,443 | 0 | 2 | 0 | 2 / 0 / 0 | 13 |
| cents | double | tap | naive | 5,277 | 6,112 | 835 | 1 | 1 | 2 / 1 / 0 | 12 |
| cents | double | tap | safe | 5,277 | 5,277 | 0 | 1 | 0 | 1 / 0 / 0 | 12 |
| cents | double | order | naive | 4,503 | 5,338 | 835 | 0 | 1 | 1 / 1 / 0 | 11 |
| cents | double | order | safe | 4,503 | 4,503 | 0 | 0 | 0 | 0 / 0 / 0 | 11 |
| cents | column | none | naive | 6,443 | 7,559 | 1,116 | 2 | 1 | T | 13 |
| cents | column | none | safe | 6,443 | 6,709 | 266 | 2 | 0 | T | 13 |
| cents | column | tap | naive | 5,277 | 6,359 | 1,082 | 1 | 1 | T | 12 |
| cents | column | tap | safe | 5,277 | 5,509 | 232 | 1 | 0 | T | 12 |
| cents | column | order | naive | 4,503 | 5,559 | 1,056 | 0 | 1 | T | 11 |
| cents | column | order | safe | 4,503 | 4,709 | 206 | 0 | 0 | T | 11 |
| float | double | none | naive | 6,440 | 7,278 | 838 | 2 | 1 | 3 / 1 / 3 | 13 |
| float | double | none | safe | 6,440 | 6,443 | 3 | 2 | 0 | 2 / 0 / 3 | 13 |
| float | double | tap | naive | 5,274 | 6,112 | 838 | 1 | 1 | 2 / 1 / 3 | 12 |
| float | double | tap | safe | 5,274 | 5,277 | 3 | 1 | 0 | 1 / 0 / 3 | 12 |
| float | double | order | naive | 4,500 | 5,338 | 838 | 0 | 1 | 1 / 1 / 3 | 11 |
| float | double | order | safe | 4,500 | 4,503 | 3 | 0 | 0 | 0 / 0 / 3 | 11 |
| float | column | none | naive | 6,440 | 7,559 | 1,119 | 2 | 1 | T | 13 |
| float | column | none | safe | 6,440 | 6,709 | 269 | 2 | 0 | T | 13 |
| float | column | tap | naive | 5,274 | 6,359 | 1,085 | 1 | 1 | T | 12 |
| float | column | tap | safe | 5,274 | 5,509 | 235 | 1 | 0 | T | 12 |
| float | column | order | naive | 4,500 | 5,559 | 1,059 | 0 | 1 | T | 11 |
| float | column | order | safe | 4,500 | 4,709 | 209 | 0 | 0 | T | 11 |

Ledger sum is `0` in every double-entry row (also under float, because each group's + and − cancel exactly as they are added in order; see Open questions); "can't check" in every column row. Raw float books (double-entry, safe): `64.42999999999999`, `52.77000000000001`, `45.03000000000001`. The builder should unit-test every row of this table.

### Try This in 60 Seconds (3 missions)

1. Load **Floats and one balance column**: your books expect **$47.09** but the provider pays **$45.00**: **209¢** off, and reconciliation can only say "totals differ". Switch Money type to `Integer cents`: **206¢** off, exactly the day's fees. Switch Bookkeeping to `Double-entry ledger`: **0¢**, the ledger sums to **0** and reconciliation ticks all **11** rows.
2. Load **Retries without a key**: books and provider agree (**$64.43**), yet **2** customers were charged twice; only reconciliation's **2 duplicates** reveal it. Set the key to `New key per tap`: **1** (the double-tapped order 7; the library's resend reused its key). Set `One key per order`: **0**, and the payout drops to **$45.03**.
3. Load **Naive webhook handler**: **835¢** off and order 9 shows "captured" although it was refunded. Switch the handler to `Dedupe by event id + forward-only`: **0¢**, **10 of 10** states. Now switch Money type to `Float dollars`: the provider pays **$45.00**, your books say **45.03000000000001**, **3¢** off, and reconciliation flags **3** amount mismatches (orders 2, 3, 6).

Arithmetic for the missions: rows of the full outcome table. (1) float/column/order/safe 4,709 − 4,500 = 209; cents/column/order/safe 4,709 − 4,503 = 206 = Σ fees; cents/double/order/safe 4,503 − 4,503 = 0. (2) cents/double/tap/safe: charges 11, payout 5,309 + 800 − (206 + 26) − 600 = 5,277; double-charged 1. order: 4,503. (3) cents/double/order/safe: 0; float/double/order/safe: payout 5,306 − 206 − 600 = 4,500, books round(45.03000000000001 × 100) = 4,503, off 3.

### Explain why (events, one line each)

- `float`: "Prices are floats: 4.35 × 100 = 434.99999999999994, 0.29 × 100 = 28.999999999999996 and 1.15 × 100 = 114.99999999999999, so `Math.floor` sent 434¢, 28¢ and 114¢: three customers charged 1¢ less than your records say."
- `float` and double: "Your ledger holds 45.03000000000001-style doubles: never compare them with ===; round to cents first, or better, store cents."
- column: "One balance column added each sale's price but the provider kept {fees}¢ in fees before paying out; nothing in a single column records them, so the books expect {fees}¢ too much."
- column: "With one number there is nothing to match row by row: reconciliation can only say the day is {offC}¢ off, not which orders."
- double: "Every movement was written as entries that sum to zero, with fees as their own entries: the ledger total is 0 and each account balance is a sum of its entries."
- `key == 'none'`: "No idempotency key: the library's resend for order 4 and the second tap on order 7 each became a new charge. 2 customers paid twice; the provider and your books agree, so only reconciliation notices."
- `key == 'tap'`: "A new key per tap caught the library's resend of order 4 (same tap, same key) but not the second tap on order 7 (new tap, new key): 1 customer paid twice."
- `key == 'order'`: "One key per order, sent to the provider on every attempt: the resend and the second tap returned the first charge. 0 double charges."
- naive, always: "The captured event for order 5 arrived twice and was posted twice: your books count $2.50 (minus a 15¢ fee) that you never received."
- naive, always: "The refund for order 9 arrived before its capture; the naive handler ignored a refund for an order it hadn't seen captured, then marked it captured. 600¢ refunded at the provider is missing from your books, and the order shows paid."
- safe, always: "Order 5's repeated event id was skipped. Order 9's refund was posted when it arrived and its later capture was posted too, but the state stayed refunded: states only move forward."
- double and any mismatch: "Next morning's reconciliation matched {reportRows} provider rows and flagged {d} duplicate, {m} missing and {a} amount mismatches; each is fixed with a new entry, never an UPDATE."
- double, `ledgerSum = 0` and `offC ≠ 0`: "The ledger sums to zero but is still wrong: a balanced group posted twice is still balanced. Zero proves no one-sided entry, not that every entry is real."
- all correct: "Cents, double entries, one key per order and a forward-only handler: books match the provider to the cent and every report row is ticked."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. Store money as integer minor units with a currency, record every movement as entries that sum to zero in one local transaction, and fix mistakes with reversing entries, never `UPDATE`.
2. Authorize when the customer pays, capture when you deliver, send one idempotency key per order to the provider, and treat webhooks as possibly repeated and out of order: dedupe by event id, move states only forward.
3. Reconcile row by row against the provider's report every day, record fees and refunds as their own entries, and give every mismatch an owner.

### Mainstream tools (indicative; from memory, not verified against sources)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| Stripe (managed) | Payment provider with PaymentIntents (authorize, capture, refund), an `Idempotency-Key` header and signed webhooks | Clear API and docs; separate authorize and capture; test mode; daily payout reports | Keys may be forgotten after about 24 h; webhooks are retried for days and not guaranteed in order; amounts are integers in minor units |
| Adyen / PayPal Braintree (managed) | Payment providers popular with larger merchants and marketplaces | Many countries and payment methods; detailed settlement reports | Different names for the same steps; notification and key rules differ from Stripe's, so read their docs rather than assume |
| Square (managed) | Payments for in-person and online sellers, card readers included | Cafés and shops with physical tills plus online orders | Fees and payout timing depend on plan and country; reconcile in-person and online together |
| TigerBeetle (oss) | A database built only for double-entry accounting: accounts and transfers that always balance | Very high transfer rates; balance checks and idempotent transfer ids built in | Not a general database: store order details elsewhere; a new system for the team to run |
| Modern Treasury / Formance (managed / oss) | Ledger services you call over an API, with reconciliation tools | Double-entry ledgers without building your own; payment and bank matching | Another vendor in the money path; you still design accounts and fix mismatches yourself |
| PostgreSQL `BIGINT` cents (oss) | Your own entries table: `(group_id, account, amount_cents BIGINT, currency, created_at)` | Fits the database you already run; one local transaction per entry group; `NUMERIC` if you need fractions of a cent | Nothing stops an `UPDATE` unless you revoke it; summing millions of entries needs a cached balance; never `REAL` / `DOUBLE PRECISION` for money |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-18-payments-ledger`

| Plain-English intuition | Mastery term |
|---|---|
| "Write every £20 twice so the page sums to zero" | Double-entry journal: lines per journal entry sum to zero; clearing accounts that must return to zero |
| "Never rub out; add a correcting line" | Append-only immutable journal; reversing entries; balances derived or cached with a version |
| "Tapping Pay twice charges once" | Purchase-scoped idempotency key, PSP key retention window, unknown outcome as an explicit state |
| "The provider's letters can come twice or out of order" | At-least-once, unordered webhooks; dedupe by event id; monotonic payment state machine |
| "Hold now, take the money when it ships" | Authorize at checkout, capture at the pivot (M17's ordering, applied) |
| "Tick each line against the bank statement" | Per-transaction reconciliation; three-way match ledger ↔ PSP report ↔ bank settlement; categorised breaks with owners |

What changes at massive scale (`changes`, exactly 3):

1. One account (the shop's provider balance) receives every sale, so it becomes a hot row; real ledgers split it into sub-accounts or batch postings.
2. A timeout leaves the charge's outcome unknown, so "unknown" becomes a real payment state that a sweeper resolves by asking the provider with the same key, before the provider forgets it.
3. Reconciliation runs hourly against both the provider's report and the bank's settlement, with categorised breaks, aged-break alerts and an owner for every one.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f27-payments-ledger-101-`)

**`f27-payments-ledger-101-q1` (scenario).** A campus café app stores prices as JavaScript numbers in dollars and sends `Math.floor(price * 100)` to its payment provider. Finance finds that a $1.15 muffin is often charged as **$1.14**, and the daily total in the app never exactly equals the provider's. What is the best fix?
- A. Use `Math.round(price * 100)` instead of `Math.floor` and keep prices as floats.
- B. Store prices and every amount as integer cents (`115`) end to end, converting to dollars only for display. **(correct)**
- C. Store prices with more decimal places, such as 1.150000, so the float is more exact.
- D. Allow a 1¢ tolerance per order when comparing the app's total with the provider's.
- *Hint:* Can 1.15 be stored exactly as a binary fraction? What can be stored exactly?
- *Explanation:* Integers are exact, so 115 + 435 is always 550 and nothing is lost on the way to the provider (B). A fixes this truncation, but sums of floats still drift (1,000 × 0.1 = 99.9999999999986) and every comparison needs care. C changes nothing: 1.15 and 1.150000 are the same double. D hides the bug and also hides real 1¢ mismatches that reconciliation should find.

**`f27-payments-ledger-101-q2` (scenario).** The café's checkout calls the provider's "charge" endpoint. On a slow network the app times out after 10 s, shows "Try again", and the student taps Pay again. Some students are charged twice. Which change makes the charge happen once?
- A. When the app times out, mark the payment as failed so the student can safely pay again.
- B. Before charging, check your database for an existing payment for the order and skip the call if there is one.
- C. Create one idempotency key when the order is created, save it with the order, and send it to the provider on every charge attempt for that order. **(correct)**
- D. Create a new idempotency key for each tap of Pay.
- *Hint:* Who knows whether the first charge went through, and what must stay the same across both attempts?
- *Explanation:* The provider stores the key with the first charge, so any later request with the same key returns that charge instead of making a new one, even if your server never saw the first reply (C). A is the classic trap: a timeout means "unknown", and the first charge may have succeeded. B races (two requests can both find nothing) and fails when the first charge succeeded but was never saved. D gives each tap a new key, so the provider sees two different charges.

**`f27-payments-ledger-101-q3` (scenario).** A $6.00 order is captured and refunded a minute later. Afterwards the order page says "Paid", and the shop's books expect $6.00 more than the provider pays out. The logs show the `refunded` webhook arrived before the `captured` one, and the handler sets `status = event.type`. What is the best fix?
- A. Ask the provider to send webhooks strictly in order.
- B. Record each event once by its event id, post its ledger entries, and only move the status forward (created → captured → refunded), never backward. **(correct)**
- C. Sort events by their timestamp before applying them, then process them in a single worker.
- D. Ignore webhooks and only read the provider's settlement report the next day.
- *Hint:* Which order of states is possible for a payment? What should a "captured" event do to a refunded order?
- *Explanation:* Both events describe real money movements, so both are posted once, and a forward-only status keeps the later state (B). A: providers retry deliveries and don't promise order, so you can't rely on it. C still fails when the earlier event arrives after you've processed the later one, and timestamps can be coarse (one-second resolution) or equal. D makes the shop wait a day to learn a payment succeeded and still needs the same handling for the report.

**`f27-payments-ledger-101-q4` (scenario).** A café pre-order app takes payment when a student orders at 08:00 for pickup at 12:30. About **5%** of orders are cancelled by the café (sold out) before pickup, and the provider keeps its fee when a captured payment is refunded. When should the app take the money?
- A. Capture at 08:00; refund the 5% that are cancelled.
- B. Authorize at 08:00 (hold the amount on the card); capture when the order is handed over; cancel the authorization if the café cancels. **(correct)**
- C. Don't contact the provider until 12:30, then charge the card when the student collects.
- D. Authorize at 08:00 and treat the authorization as payment received; never capture.
- *Hint:* Which step actually moves money and triggers the fee, and which one only reserves it?
- *Explanation:* Authorizing checks the card and holds the money at order time; capturing at pickup takes it; a cancelled order just drops the hold, with no refund and no fee (B). A works but pays a fee on every cancelled order and makes students wait days for refunds. C risks a declined card after the food is made. D never takes the money: an authorization expires after some days and nothing reaches your bank.

### Mini-design prompt (`defend`-style, id `f27-payments-ledger-101-design`)

**Prompt.** "QuadCafé" is a campus café pre-order app with **10,000** users today and a plan for **1,000,000** (many campuses). Students pay by card through a payment provider. Design the ledger accounts and entries for a purchase, its fee and a refund; the idempotency key; webhook handling; and the daily reconciliation. Compute ledger rows per day and storage per year at both sizes, and expected duplicate webhooks per day. Show the arithmetic.

**Numbers (indicative).** **0.4** orders per user per day; average order **$5.00 = 500¢**; provider fee **2% + 10¢** (500 × 2% = 10 + 10 = **20¢** per order); **2%** of orders refunded; **2** webhook events per order (`authorized`, `captured`) plus **1** per refund; **1%** of webhook deliveries are duplicates; one payout per day; one ledger entry row ≈ **100 B**; 40% of orders in the lunch hour. 1 MB = 1,000,000 B (F08).

**Walkthrough answer.**
1. **Volumes.** 10,000 × 0.4 = **4,000** orders/day, $20,000 of sales, fees 4,000 × 20¢ = **$800/day**, refunds 2% = **80**/day. At 1,000,000: **400,000** orders/day, 8,000 refunds, $80,000 of fees/day. Lunch peak: 0.4 × 4,000 ÷ 3,600 = **0.44** orders/s today; 160,000 ÷ 3,600 = **44.4/s** at 1M.
2. **Accounts.** `customers`, `provider_balance`, `fees`, `bank` (an accountant would also split revenue and sales tax; named only). Every amount is a `BIGINT` in cents with a currency column.
3. **Entries.** Purchase captured: customers −500, provider_balance +500. Fee: provider_balance −20, fees +20. Refund: customers +500, provider_balance −500 (fee kept). Payout: provider_balance −N, bank +N. Each group is written in **one** local transaction (F18) together with the order's status; entries are never updated, and corrections are reversing entries.
4. **Authorize and capture.** Authorize at order time, capture at pickup, cancel the authorization for café-cancelled orders (no refund, no fee).
5. **Idempotency key.** `order_id` is created when the order is placed and saved with it; every authorize and capture call sends it to the provider; a unique constraint on `(order_id, step)` in your payments table catches your own repeats too (F19).
6. **Webhooks.** Verify the provider's signature, insert the event id into `processed_events` (unique) in the same transaction as its entries, answer `200` fast, and move order states only forward. Keep event ids at least as long as the provider retries (days). Events/day: 4,000 × 2 + 80 = **8,080**; duplicates at 1% ≈ **81**/day. At 1M: 808,000 events, ≈ **8,080** duplicates/day, every one skipped.
7. **Ledger rows.** Per order 4 rows (2 purchase + 2 fee); per refund 2; payout 2 per day. Today: 4,000 × 4 + 80 × 2 + 2 = **16,162** rows/day × 100 B = **1.62 MB/day**, × 365 ≈ **590 MB/year**. At 1M: 400,000 × 4 + 8,000 × 2 + 2 = **1,616,002** rows/day ≈ **161.6 MB/day** ≈ **59 GB/year**: still one PostgreSQL database, with a cached balance per account.
8. **Reconciliation.** Every morning, load the provider's report (today ≈ 4,000 captures + 80 refunds + 1 payout ≈ **4,081** rows; at 1M ≈ **408,001**), match each row to ledger entries by provider payment id, and flag missing, duplicate and amount-differs rows to a named person. Check that the payout equals captures − fees − refunds for that day. Fix each mismatch with a new entry.
9. **At 1M users.** `provider_balance` gets 2 groups per order: at 44.4 orders/s that is about 89 writes/s to one account's cached balance at lunch; fine for now, and splitting it into sub-accounts is M18. Reconciliation moves from "a script" to a job with alerts.

**Self-check rubric.**
- You stored every amount as integer cents and wrote each movement (purchase, fee, refund, payout) as entries that sum to zero, in one local transaction.
- You kept entries append-only and named reversing entries as the only way to fix a mistake.
- You authorized at order time and captured at pickup, and said what a café cancellation costs (nothing) versus a refund (the fee).
- Your idempotency key is made per order, saved, and sent to the provider on every attempt; webhooks are deduped by event id with forward-only states.
- You computed ledger rows/day and storage/year at both sizes and expected duplicate webhooks/day, and described a daily row-by-row reconciliation with the three mismatch classes.

### Glossary (10 terms; every `<Term>` used in the chapter appears here, text identical to the `def`)

| Term | Plain-English definition |
|---|---|
| Minor unit | The smallest unit a currency is counted in, such as the cent for dollars or the penny for pounds; money is stored as a whole number of these (1,500 cents), never as a decimal float. |
| Double-entry ledger | A ledger where every movement of money is written as two or more entries in different accounts that add up to zero (money leaves one account and arrives in another), so a missing or extra line shows up as a total that isn't zero. |
| Reversing entry | A new ledger entry group that exactly undoes an earlier wrong one (same accounts, opposite signs); the wrong entries stay in the history and the correct ones are added after it. |
| Payment provider | A company (Stripe, Adyen, PayPal Braintree, Square) that talks to card networks and banks for you: it checks cards, moves the money, keeps a fee and pays the rest into your bank account later. |
| Payment intent | The provider's record of one payment you intend to take (amount in minor units, currency, your order id); it moves through states such as authorized, captured and refunded. |
| Authorization | The card's bank approving a payment and holding the amount on the card; no money has moved to you yet, and an unused hold expires after some days. |
| Capture | Telling the provider to actually take an authorized amount; only now does money move towards you (and the fee is charged). |
| Settlement | The provider paying the money it collected for you, minus its fees and refunds, into your bank account, usually a day or more after capture, together with a report listing what each payout contains. |
| Webhook | An HTTP request the provider sends to your server when something happens (payment captured, refunded); it is retried until you answer OK, so it can arrive late, more than once, or out of order. |
| Reconciliation | Comparing your own ledger, row by row, with an outside record (the provider's report or the bank statement) and flagging every difference: a row missing on one side, a row counted twice, or an amount that differs. |

---

## Open questions

1. **Float model is a stated bug pattern.** `Float dollars` means two specific, common mistakes: amounts sent with `Math.floor(price × 100)`, and the ledger posting our own float price rather than the provider's cents. A careful float user would `Math.round` and get 0 truncation on this day, but still drift on long sums (card 1's 1,000 × 0.1). The sandbox description should say "this is how float money bugs typically look".
2. **Float ledger still sums to exactly zero.** Because each group's + and − are added back to back in delivery order, the doubles cancel exactly and the sum-to-zero metric shows 0 under floats too. The float lesson therefore shows in the books vs payout (3¢) and in reconciliation's 3 amount mismatches, not in the zero check. A builder who sums entries in a different order may see a residue like 1e-15; keep the stated order.
3. **Balance column ignores fees by definition.** The single-column option models the first version people usually write (`balance += amount` on each captured webhook). A column that also subtracted fees would match the payout; its remaining weaknesses (no history, totals-only reconciliation, no zero check) are shown in metrics and events. Stated in the control's help.
4. **Naive handler behaviour is one specific bug.** It posts every delivery and ignores a refund for an order not yet captured (a `WHERE status = 'captured'` guard). Other naive handlers fail differently (posting the refund, then overwriting status). Chosen because it produces both a duplicate and a missing row on one day.
5. **One provider event per charge.** Authorization events are not modelled in the sandbox (only `captured` and `refunded`); the mini-design counts 2 events per order. Payout is shown as a number, not as entries; StepTrace step 5 and card 5 teach its entries.
6. **Key options are a simplification.** `New key per tap` assumes the HTTP library's automatic resend reuses the request's headers, so it is caught. The provider's key-expiry window (about 24 h, indicative) and the "unknown outcome" state after a timeout are named only (card 6 gotcha, bridge); both are M18.
7. **Reconciliation compares cents.** Amount checks use `Math.round(ledger × 100)` against the provider's integer; a duplicate charge counts as one duplicate per extra charge. Ledger rows that the provider doesn't have would count as missing but never occur in this day. Three-way matching with the bank is in the bridge only.
8. **Indicative and from memory.** Fee 2% + 10¢ (real ~2.9% + 30¢), the provider keeping fees on refunds, authorizations expiring after about 7 days, Stripe's ~24 h key retention and ~3-day webhook retries, TigerBeetle, Modern Treasury and Formance feature descriptions, and 100 B per entry row were not checked against current sources in this session (M18's spec marks Stripe's figures as verified there).
9. **Cross-references.** F01/F20 (ClubHub), F02/F06 (idempotent, answer fast then work in the background), F08 (decimal MB, lunch-hour peak), F14 (at-least-once), F15 (dedupe key; "webhook" was inline there, wrapped here with the same meaning; notification provider ↔ payment provider), F18 (one local transaction per entry group, cached balance in the same transaction), F19 (idempotency key, its race in card 6's gotcha, refunds after an expired hold), F26 (sagas named only; not yet written when this spec was drafted, so no wording was aligned), M17/M18 named in the bridge. The analogy (school-trip treasurer) differs from F18's flatmates' budget book: it is about writing each payment twice, correcting lines and ticking against a statement, not about two people overwriting a total. Myths do not repeat F01–F25's.
