---
slug: f15-notifications-101
id: F15
title: "Notifications 101"
phase: 1
bridges_to: mastery-06-notification-system
---

# F15: Notifications 101

Summary line for the chapter header: *Follow one event from "class cancelled" to a buzz on a phone: preferences, channels, device tokens, provider limits, retries, duplicates, priority and the gap between "sent" and "seen".*

All provider limits, failure rates, delivery and open rates are **indicative** toy constants (stated in Tab 2), chosen so the arithmetic is easy to check by hand. Real providers and apps vary widely.

**Batch scope.** F15 owns the notification pipeline end to end at intuition level: an event → the notification service → the user's preferences and opt-outs → channels (mobile push, SMS, email, in-app) → a template → a per-channel queue (F14) → a third-party provider (APNs / FCM for push, an SMS gateway, an email provider). It owns device tokens (one per phone, they go stale, remove on "unregistered"), provider rate limits and broadcast time (recipients ÷ send rate), retries with exponential backoff on temporary errors and giving up to a dead-letter list, why at-least-once delivery causes double notifications and the fix (a dedupe key per user and event, checked before sending), user-side limits (frequency caps, quiet hours, digests), delivery tracking (sent vs delivered vs opened), and priority (separate queues so a login code never waits behind a marketing blast). It does **not** re-teach queue or log internals, partitions, offsets or consumer groups (F14: "the queue hands each message to a worker, at least once, see F14"), feed fan-out push vs pull (F13: cited once as a contrast), WebSockets or live chat delivery (F02, F17: in-app messages are "shown when the app is open, see F02"), rate-limiter algorithms (F07 basic, F33: here "the provider allows X per second"), unique id generation (F16), or Mastery depth such as quota reservation, multi-region, exactly-once claims and provider failover (M06: named only).

### Terms used (wrap the first use in `<Term>`; all 10 are in the glossary)

Channel · Push notification · Device token · Notification provider · Exponential backoff · Dedupe key · Frequency cap · Quiet hours · Priority lane · Delivery receipt

"Template", "opt-out", "digest", "broadcast", "permanent error", "temporary error" and "jitter" are explained inline in plain words, not wrapped in `<Term>`, to keep distinct Terms at 10. "At-least-once delivery" and "dead-letter queue" (F14), "idempotent" (F02, F06), "background worker" (F06), "rate limit" and `429` (F07), "webhook" (explained inline as "the provider calls your server back") and "fan-out" (F08, F13) are earlier chapters' terms and are used unwrapped with a pointer.

### Toy dataset (used across Learn)

A campus app. At 07:30 the timetable service reports that **CS 101 at 10:00 is cancelled**. **40** students are enrolled. We follow **Maya**:

| Setting | Maya's value |
|---|---|
| Channels on for "class updates" | push **on**, email **on**, SMS **off** |
| Quiet hours | 22:00–07:00 |
| Phones with the app | **2** (phone A, used daily; phone B, app deleted last month) |
| Marketing cap | at most **3** club pushes a day |

The other 39 students have their own settings; across all 40, **28** have the app (one phone each, except Maya's 2) and **5** turned email off for class updates.

---

## Tab 1: Learn

### Before You Start

1. From F06: a background worker does slow jobs after the user already has a reply, and a job that may run twice must be idempotent (safe to repeat).
2. From F14: a queue hands each message to a worker **at least once**: if the worker crashes before saying "done", the message is handed out again, and messages that keep failing can be parked in a dead-letter queue.
3. From F07 and F08: a service can limit you to so many requests per second (a rate limit, refusing the rest with `429`), and time = work ÷ rate (10,000 jobs at 100/s = 100 s).

### Everyday Analogy

The school office keeps a card for each family saying "text, email or call" and "not after 9 pm", and when snow closes the school it must reach 3,000 families with only two phone lines: at 30 s a call that is 4 calls a minute, so 750 minutes, most of a day. If a line drops mid-call, they ring that family back later, waiting a bit longer each time, and tick each name on the list so nobody is called twice. When a lockdown alert comes in, it jumps ahead of the bake-sale reminder. The analogy breaks down on speed: providers send hundreds or thousands of messages a second, but the limit still exists and still turns a big list into minutes.

### Why This Exists

**Problem.** Your app needs to tell people things when they are not looking at it: a class is cancelled, a login code, a weekly digest. You can't reach a phone directly; Apple, Google, SMS gateways and email providers do the last step, each with its own limits and failures. Done naively, people get messages twice, at 3 am, or a login code arrives after it expired.

**Fix.** One notification service turns each event into messages: it checks preferences and quiet hours, picks channels, fills a template, and hands messages to per-channel queues. Workers send to providers at their allowed rate, retry temporary errors with growing waits, skip anything already sent, and put urgent messages in their own lane.

**When not to use it.** A club app sending a few emails a day can call an email provider straight from a background worker (F06).

*(≈ 145 words.)*

### Follow One Request (StepTrace)

Toy setup: the CS 101 cancellation, following Maya.

| # | label | detail |
|---|---|---|
| 1 | Event arrives | 07:30: the timetable service sends one event, `class_cancelled(cs101, 2026-12-07)`. The notification service looks up the **40** enrolled students; we follow Maya. |
| 2 | Check her settings | Push on, email on, SMS off: **2** channels. 07:30 is outside her quiet hours (22:00–07:00). The dedupe key `maya:class_cancelled:cs101:2026-12-07` is not in the sent table, so go on. |
| 3 | Fill and queue | Template `"{course} at {time} is cancelled"` → "CS 101 at 10:00 is cancelled". Maya has **2** device tokens, so **2** messages go to the push queue and **1** to the email queue: **3** messages from 1 event. |
| 4 | Hand to providers | Phone A: accepted. Phone B: "unregistered" (app deleted), so its token is deleted and **not** retried. Email: "try again later", retried after **1 s**: accepted. **4** sends, **2** accepted. |
| 5 | Track it | Phone A reports delivered at 07:30:01 and opened at 07:42; the email is delivered but never opened. Accepted **2**, delivered **2**, opened **1**: sent is not seen. |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **From event to messages**
   - *definition:* Other services don't send notifications themselves; they report an event ("class cancelled") to one notification service. It finds who should hear, reads each person's preferences and opt-outs, picks each <Term def="A way to reach a person: mobile push, SMS, email, or an in-app message shown next time they open the app.">channel</Term> (push, SMS, email, in-app), fills a template (fixed text with blanks like `{course}`) and puts one message per channel into that channel's queue (F14).
   - *example:* CS 101 cancelled, 40 students. 28 have the app on 29 phones (Maya has 2) → **29** push messages. 40 − 5 who turned email off for class updates → **35** emails. One event → 29 + 35 = **64** messages, and no SMS because nobody turned it on.
   - *gotcha:* If every team calls the providers directly, every team must re-implement opt-outs, quiet hours and templates, and someone forgets. Keep them in one place. Some messages can't be switched off (a login code, a security alert); marketing must always honour "unsubscribe".

2. **Push, device tokens and providers**
   - *definition:* A <Term def="A short message that pops up on a phone even when your app is closed, delivered by Apple's or Google's push service.">push notification</Term> can't go straight to a phone: Apple (APNs) or Google (FCM) keeps the connection to every phone. Your app gets a <Term def="An id issued for one app on one phone, used as the address for push notifications; it changes or dies when the app is reinstalled or removed.">device token</Term> per phone and sends to that token through a <Term def="A third-party service that does the last step of delivery for one channel: APNs or FCM for push, an SMS gateway, an email service. It has its own rate limit and error codes.">notification provider</Term>. SMS and email work the same way through an SMS gateway or an email service.
   - *example:* 10,000 students, 7,000 with the app, 1.2 phones each on average → 7,000 × 1.2 = **8,400** tokens. If 5% go stale in a year (indicative: reinstalls, new phones) that is **420** tokens that answer "unregistered" on every broadcast.
   - *gotcha:* "Unregistered" is a permanent error: the token will never work again, so delete it at once. Retrying 420 dead tokens 4 times each wastes **1,680** sends per broadcast of your provider limit, and providers may slow down senders that keep hitting dead tokens.

3. **Provider limits and broadcast time**
   - *definition:* Each provider accepts only so many messages per second from your account (a rate limit, F07). Sending to everyone at once (a broadcast) therefore takes time = recipients ÷ send rate, however fast your own workers are.
   - *example:* 8,400 tokens at 100/s = **84 s** for the last student. A snow-day text to 3,000 families through an SMS gateway allowing 10/s (indicative) = **300 s** = 5 minutes. Your 4 workers can do 400/s, but with the provider at 100/s, 300/s of that sits idle.
   - *gotcha:* Adding workers past the provider's limit only produces `429 Too Many Requests` replies. To go faster, ask the provider for a higher limit ahead of time, or send to fewer people at once. Compare F13: there the bottleneck was your own feed writes; here it is someone else's limit.

4. **Retries with growing waits, then a dead-letter list**
   - *definition:* A temporary error (timeout, "try again later", `429`) is retried; a permanent one (dead token, invalid email address) is not. <Term def="Retrying after waits that double each time (1 s, 2 s, 4 s …), up to a cap, so a struggling provider gets breathing room.">Exponential backoff</Term> waits longer before each retry, 1 s, 2 s, 4 s, and stops after a fixed number of attempts; what still fails goes to a dead-letter list (F14's dead-letter queue) for a person or a later job.
   - *example:* 10,000 sends, 10% fail on each try: **1,000** retried after 1 s, **100** after 2 s, **10** after 4 s, and **1** fails all 4 attempts → dead-letter list. Total sends: 10,000 + 1,000 + 100 + 10 = **11,110**; waiting adds 1 + 2 + 4 = **7 s**.
   - *gotcha:* Retrying instantly in a loop hammers a provider that is already struggling, and every retry spends your rate limit. Real systems also add a little randomness to each wait (jitter) so retries don't all land in the same second; overload and retry storms are F32.

5. **Double notifications and the dedupe key**
   - *definition:* Queues deliver at least once (F14), and callers retry, so the same message can reach a worker twice. A <Term def="A key built from who and what, such as user + event (+ channel), recorded once a message is sent and checked before every send, so a repeat is skipped.">dedupe key</Term> built from the user and the event (`maya:snow_day:2026-12-07`) is checked before sending and recorded right after the provider accepts. A message whose key is already there is skipped: the send becomes idempotent (F06).
   - *example:* A worker sends a batch of **200** snow-day pushes, recording each key as it goes, then crashes before telling the queue "done". The queue hands the batch out again. Without keys: **200** students get it twice. With keys: all 200 are found and skipped, **0** duplicates and 200 fewer sends. 10,000 keys × about 50 B ≈ **500 KB** (indicative), kept for a week.
   - *gotcha:* Build the key from the event, not a random id made when the message was queued: if the timetable service times out and reports the event again, a new random id never matches. And a crash in the instant between "provider accepted" and "key recorded" can still send one message twice; dedupe makes duplicates rare, not impossible.

6. **Frequency caps, quiet hours and digests**
   - *definition:* A <Term def="A per-user limit on how many notifications of a kind you send in a period, such as 3 club pushes a day; the rest are dropped or saved for a digest.">frequency cap</Term> limits how many notifications of one kind a person gets per day. <Term def="A per-user time window (say 22:00–07:00) when non-urgent notifications are held and sent afterwards.">Quiet hours</Term> hold non-urgent messages overnight. A digest bundles many small updates into one message.
   - *example:* Maya is in **12** clubs, each posting once a day: 12 pushes. With a cap of 3: **3** pushes + **9** updates in one evening digest = **4** notifications instead of 12. A club post at 23:10 is held until 07:00, **7 h 50 min** later.
   - *gotcha:* Urgent messages (login codes, a campus lockdown) skip caps and quiet hours. And if every held message is released at exactly 07:00, you've built a new broadcast: 8,400 tokens at 100/s = 84 s of everyone else's sending, so spread the release over a few minutes.

7. **Priority lanes**
   - *definition:* Messages wait in the queue in arrival order, so a login code behind a 10,000-message digest waits for all of it. A <Term def="A separate queue for urgent messages that workers always empty first, so an urgent message never waits behind a big low-priority batch.">priority lane</Term> is a separate queue for urgent messages that workers always check first.
   - *example:* A 10,000-push digest is queued at 0 s; sending at 100/s it finishes at 100 s. A login code arrives at 10 s. One queue: it waits 100 − 10 = **90 s**, but the code expires after 60 s. Its own lane: it takes the next free send slot, 1 ÷ 100 = **0.01 s**.
   - *gotcha:* A "priority: high" field on messages in the same queue does nothing; workers still take the oldest first. And both lanes share the provider's one limit, so very large systems also reserve part of that limit for urgent traffic (M06).

8. **Sent, delivered, opened**
   - *definition:* "Sent" means the provider accepted the message. Later the provider calls your server back (a webhook) with a <Term def="A message from the provider, arriving later, saying what happened to one notification: delivered to the device, bounced, or opened.">delivery receipt</Term>: delivered, bounced, opened. Each step loses people, so track all three.
   - *example:* **10,000** accepted → about 90% reach a phone = **9,000** delivered → about 10% of those opened = **900** (both rates indicative). A push to a phone that is off for a week may expire on the way and never arrive.
   - *gotcha:* Receipts arrive late and can arrive twice (they are at-least-once too), so count each (notification, status) pair once. Email "opened" relies on a tiny image loading, which many mail apps block, so treat it as a rough signal.

### Common Beginner Myths

- **Myth: "Sent means the student saw it."** In the sandbox's snow-day preset, 9,999 are accepted, about 8,999 reach a phone and about 900 are opened. "Sent" is the provider saying "got it", not a person reading it.
- **Myth: "More workers will send the broadcast faster."** With the provider at 100/s, 10,000 pushes take 100 s whether you run 4 workers or 40. Past the provider's limit, extra workers only collect `429` replies.
- **Myth: "Mark the login code `priority: high` and it will jump the line."** In one queue, workers take the oldest message first, so the code still waits behind the broadcast (92 s in the sandbox). Urgent messages need their own queue.
- **Myth: "To be safe, send every notification on every channel."** 10,000 students × 3 channels = 30,000 messages; at about 1 cent per SMS (indicative) that's $100 per alert in texts alone, and people who get everything three times mute the app or unsubscribe.

---

## Tab 2: Play

### Concept: "Send the snow-day alert to everyone"

You pick how many students get a broadcast, how many messages per second the push provider allows, how often a send fails with a temporary error, and which safeguards are on. The sandbox works out how long the broadcast takes, the retry waves and dead letters, how many students get it twice after a worker crash, how long an urgent login code waits, and the sent → delivered → opened funnel.

The sandbox (plain divs + SVG) shows:
- **Pipeline diagram:** `Snow-day alert ({N} students, at 0 s)` and `Login code (1 student, at 10 s)` → `Notification service` (with a small `Sent table (dedupe keys)` box, drawn `zinc` when dedupe is off) → queue(s) → `4 send workers (400/s)` → `Push provider ({R}/s)` → `Phones`. Without priority lanes there is **one** queue box labelled `1 queue, oldest first`; with lanes there are **two**: `Urgent lane` above `Broadcast lane`. A `Dead-letter list ({dead})` box hangs off the workers. The worker → provider edge is labelled `{S}/s` and drawn `amber` when the provider is throttling; flowing edges are `sky`.
- **Timeline bar:** a horizontal bar from 0 to `totalS` with each send wave as a `sky` block (wave 1 wide, retry waves thinner) and backoff gaps as empty space; a `rose` tick for the worker crash at 5 s; an `amber` tick for the login code at 10 s with a bracket to when it was sent.
- **Metrics row** (6, below).
- **Events:** one line per notable thing, saying what happened and why.

One idea: **the provider's limit sets how long a broadcast takes; retries, duplicates and urgent messages all compete for that same limit.**

### Fixed workload (stated in the sandbox description; all indicative)

- One broadcast, push only, one device token per student, all queued at **t = 0 s**. No quiet hours, caps or stale tokens apply (they are taught in cards 2 and 6).
- **4 send workers** together can send **400/s**; the provider allows **R/s**. Actual send rate `S = min(R, 400)`. Workers pace themselves to the provider's limit, so there are no `429` errors in the model.
- Temporary errors are an exact share, not random: in every wave, exactly `f` of the sends (rounded to whole messages) fail with "try again later" and are retried.
- Retries: at most **4 attempts** per message. Waits before attempts 2, 3 and 4: **1 s, 2 s, 4 s** (doubling, capped at 4 attempts). Each retry wave starts after the previous wave has finished plus its wait. Messages that fail attempt 4 go to the dead-letter list.
- **Worker crash:** at **t = 5 s** a worker crashes after the provider accepted a batch of **200** messages but before it told the queue "done". The worker records each message's dedupe key right after the provider accepts it, and acknowledges the batch to the queue (F14) only at the end. The queue hands the 200 out again; they rejoin wave 1, which therefore has N + 200 sends without dedupe. Redelivered sends always succeed.
- **Login code:** one urgent message arrives at **t = 10 s**. It expires after **60 s**; the goal is under **5 s**.
- Funnel: about **90%** of accepted notifications reach a phone, and about **10%** of those are opened.

### Controls (4)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Recipients (N) | Slider | 1,000 to 50,000, step 1,000 | 10,000 | How many students get the broadcast (one phone each). |
| Provider limit (R) | Segmented | `50/s` / `100/s` / `200/s` / `500/s` | `100/s` | How many pushes per second the provider accepts from you; your workers can do 400/s. |
| Temporary failures (f) | Slider | 0 to 50 %, step 5 | 0 % | Share of sends in every attempt that fail with "try again later" and are retried. |
| Safeguards | Segmented | `None` / `Dedupe key` / `Priority lanes` / `Both` | `None` | Skip messages already sent, give urgent messages their own queue, or both. |

### Model (pure `simulate()`, no randomness)

Constants (all **indicative**):

```
WORKER_CAP     = 400          // 4 send workers × 100 sends/s
R_OPTIONS      = [50, 100, 200, 500]
MAX_ATTEMPTS   = 4
BACKOFF_S      = [1, 2, 4]    // wait before attempt 2, 3, 4
CRASH_AT_S     = 5            // worker crash time
CRASH_BATCH    = 200          // messages accepted by the provider but not acknowledged to the queue
URGENT_AT_S    = 10           // login code arrives
URGENT_GOAL_S  = 5
CODE_TTL_S     = 60           // login code expires
BROADCAST_GOAL_S = 60
DEVICE_PCT     = 90           // accepted → reaches a phone
OPEN_PCT       = 10           // reached a phone → opened
```

Derived inputs:

```
N      = clamp(round(n / 1000) × 1000, 1000, 50000)
R      = R_OPTIONS includes r ? r : 100
f      = clamp(round(fp / 5) × 5, 0, 50) / 100
mode   = one of 'none' | 'dedupe' | 'lanes' | 'both'      // anything else → 'none'
dedupe = mode == 'dedupe' || mode == 'both'
lanes  = mode == 'lanes'  || mode == 'both'
```

**1. Send rate**

```
S         = min(R, WORKER_CAP)          // 50 … 400, never 0
throttled = R < WORKER_CAP              // the provider, not your workers, is the limit
```

**2. Duplicates from the crash**

```
redelivered = min(CRASH_BATCH, N, S × CRASH_AT_S)     // always 200 within the ranges (S × 5 ≥ 250, N ≥ 1000)
dup         = dedupe ? 0 : redelivered                // sent a second time
skipped     = dedupe ? redelivered : 0                // found in the sent table, not sent
```

**3. Retry waves** (rounded to whole messages at each step)

```
F[0] = N
F[k] = round(F[k−1] × f)        for k = 1 … 4          // failures after attempt k
retries = F[1] + F[2] + F[3]
dead    = F[4]                                         // failed all 4 attempts
accepted = N − dead                                    // unique notifications the provider took
attempts = N + dup + retries                           // provider sends used
```

**4. Timing**

```
wave 1: start = 0, count = N + dup, end = count / S
wave k (k = 2 … 4): only if F[k−1] > 0 (stop at the first k where it is 0)
        start = end of wave k−1 + BACKOFF_S[k−2]
        count = F[k−1]
        end   = start + count / S
totalS     = end of the last wave
firstPassS = N / S                                     // hint only: the part set by the provider limit
```

**5. The urgent login code**

```
if lanes:      urgentWaitS = 0                         // own lane, next free send slot (≤ 1/S s, shown as 0)
else:          find the wave with start ≤ URGENT_AT_S < end
               urgentWaitS = that wave's end − URGENT_AT_S     // FIFO: behind the rest of that wave
               aheadOfCode = urgentWaitS × S                   // messages still in front of it
               if no such wave (it arrived in a gap or after the end): urgentWaitS = 0
expired = urgentWaitS > CODE_TTL_S
```

**6. Funnel**

```
delivered = round(accepted × DEVICE_PCT / 100)          // integer arithmetic first, then round half up
opened    = round(delivered × OPEN_PCT / 100)
```

**Clamps and guards:**
- `N` rounded to the slider step and clamped 1,000 … 50,000; `R` from a fixed list; `f` rounded to 5% and clamped 0 … 0.5; unknown `mode` → `none`.
- The only divisor is `S`, and `S ≥ 50`. `f = 0` gives `F[1] = 0`, so there is one wave and `totalS = (N + dup) / S`.
- Largest values: `totalS` = 1,886 s (N 50,000, R 50, f 50%, None: wave 1 ends at 50,200 ÷ 50 = 1,004 s; waves end 1,505, 1,757, 1,886 s); `urgentWaitS` = 994 s (same settings); `attempts` = 93,950; `dead` = 3,125.
- Every displayed number passes `finite()`. Formats: times in seconds with 1 decimal, plus `(≈ X.X min)` when ≥ 120 s; counts as whole numbers with commas; percentages 1 decimal.
- **Saturation label:** when `throttled`, the Send rate metric reads `{S}/s · provider throttled (saturated)` and its hint says "your workers could do 400/s". When not throttled it reads `400/s · worker-limited`.

### Metrics row (6)

| Metric | Value | Tone |
|---|---|---|
| Time to send everything | `{totalS} s` with hint "first pass {N} ÷ {S} = {firstPassS} s, then retries and waits" | ok ≤ 60 s, warn ≤ 300 s, bad above |
| Send rate | `{S}/s · provider throttled (saturated)` or `400/s · worker-limited` | warn when throttled, ok otherwise |
| Retries and dead letters | `{retries} retries · {dead} dead-lettered` with hint "waves {F1}, {F2}, {F3} after 1, 2, 4 s" | ok if dead = 0; warn if dead ≤ 0.1% of N; bad above |
| Duplicate notifications | `{dup}` or `0 · {skipped} skipped by dedupe key` | bad if > 0, ok otherwise |
| Login code waits | `{urgentWaitS} s`, `0 s · own lane`, or `{urgentWaitS} s · expired (60 s code)` | ok ≤ 5 s, warn ≤ 60 s, bad above |
| Funnel | `{accepted} sent · {delivered} delivered · {opened} opened` | neutral |

### Presets (3)

Each sets all four controls.

| Name | Recipients (N) | Provider limit (R) | Failures (f) | Safeguards |
|---|---|---|---|---|
| Snow day, one queue | 10,000 | 100/s | 10 % | None |
| Flaky provider | 20,000 | 200/s | 30 % | Both |
| Festival blast, fast provider | 50,000 | 500/s | 10 % | Dedupe key |

**1. Snow day, one queue**

| Quantity | Arithmetic | Value |
|---|---|---|
| Send rate | min(100, 400) = 100; 100 < 400 | **100/s · provider throttled (saturated)** |
| Duplicates | min(200, 10,000, 100 × 5 = 500) = 200; dedupe off | **200** |
| Retry waves | 10,000 × 0.1 = 1,000; × 0.1 = 100; × 0.1 = 10; × 0.1 = 1 | **1,110 retries · 1 dead-lettered** (warn: 0.01%) |
| Waves | 1: 0 → 10,200 ÷ 100 = 102 s · 2: 103 → 103 + 10 = 113 s · 3: 115 → 116 s · 4: 120 → 120.1 s | |
| Time to send everything | | **120.1 s (≈ 2.0 min)** (warn); first pass 10,000 ÷ 100 = 100 s |
| Login code | arrives at 10 s inside wave 1 (0–102 s): 102 − 10 = 92 s; 92 × 100 = 9,200 messages ahead | **92 s · expired (60 s code)** (bad) |
| Funnel | accepted 10,000 − 1 = 9,999; × 90 / 100 = 8,999.1 → 8,999; × 10 / 100 = 899.9 → 900 | **9,999 sent · 8,999 delivered · 900 opened** |
| Provider sends used | 10,000 + 200 + 1,110 | 11,310 |

**2. Flaky provider**

| Quantity | Arithmetic | Value |
|---|---|---|
| Send rate | min(200, 400) = 200 < 400 | **200/s · provider throttled (saturated)** |
| Duplicates | dedupe on | **0 · 200 skipped by dedupe key** |
| Retry waves | 20,000 × 0.3 = 6,000; × 0.3 = 1,800; × 0.3 = 540; × 0.3 = 162 | **8,340 retries · 162 dead-lettered** (bad: 0.81%) |
| Waves | 1: 0 → 20,000 ÷ 200 = 100 s · 2: 101 → 131 s · 3: 133 → 142 s · 4: 146 → 146 + 2.7 = 148.7 s | |
| Time to send everything | | **148.7 s (≈ 2.5 min)** (warn); first pass 100 s |
| Login code | own lane | **0 s · own lane** (ok) |
| Funnel | accepted 20,000 − 162 = 19,838; × 0.9 = 17,854.2 → 17,854; × 0.1 = 1,785.4 → 1,785 | **19,838 sent · 17,854 delivered · 1,785 opened** |
| Provider sends used | 20,000 + 0 + 8,340 | 28,340 |

**3. Festival blast, fast provider**

| Quantity | Arithmetic | Value |
|---|---|---|
| Send rate | min(500, 400) = 400; 500 ≥ 400 | **400/s · worker-limited** (ok) |
| Duplicates | dedupe on; min(200, 50,000, 2,000) = 200 | **0 · 200 skipped by dedupe key** |
| Retry waves | 50,000 × 0.1 = 5,000; 500; 50; 5 | **5,550 retries · 5 dead-lettered** (warn: 0.01%) |
| Waves | 1: 0 → 50,000 ÷ 400 = 125 s · 2: 126 → 138.5 s · 3: 140.5 → 141.75 s · 4: 145.75 → 145.875 s | |
| Time to send everything | | **145.9 s (≈ 2.4 min)** (warn); first pass 125 s |
| Login code | no lanes; inside wave 1 (0–125 s): 125 − 10 = 115 s; 115 × 400 = 46,000 ahead | **115 s · expired (60 s code)** (bad) |
| Funnel | accepted 49,995; × 90 / 100 = 44,995.5 → 44,996; × 10 / 100 = 4,499.6 → 4,500 | **49,995 sent · 44,996 delivered · 4,500 opened** |
| Provider sends used | 50,000 + 0 + 5,550 | 55,550 |

Default state (no preset): N 10,000, R 100/s, f 0%, None → send rate **100/s · provider throttled (saturated)**; duplicates **200**; **0 retries · 0 dead-lettered**; one wave 10,200 ÷ 100 = **102.0 s**; login code 102 − 10 = **92 s · expired (60 s code)**; funnel **10,000 sent · 9,000 delivered · 900 opened**.

### Try This in 60 Seconds (3 missions)

1. Load **Snow day, one queue**: the login code waits **92 s** behind 9,200 broadcast messages and expires, and **200** students get the alert twice. Switch Safeguards to `Priority lanes`: the code waits **0 s**, but the 200 duplicates stay. Now pick `Both`: duplicates **0**, and the broadcast finishes in **118.1 s** instead of 120.1 s, because 200 repeat sends no longer use the provider's limit.
2. Load **Festival blast, fast provider**: the provider allows 500/s but your workers manage 400/s (**worker-limited**), so 50,000 take **145.9 s**. Set Provider limit to `100/s`: the label flips to **provider throttled (saturated)**, time jumps to **562.5 s** (≈ 9.4 min) and the login code, still in one queue, waits **490 s**. Broadcast time is recipients ÷ the slower of the two limits.
3. Load **Flaky provider**: 30% failures mean **8,340** retries and **162** students dead-lettered. Drop Temporary failures to 10%: **2,220** retries, **2** dead-lettered, and the time falls from **148.7 s** to **118.1 s**. Each retry wave is f times the one before, so dead letters are N × f⁴.

Arithmetic for the missions: (1) Lanes: urgent wait 0; everything else unchanged (120.1 s, 200 duplicates). Both: wave 1 = 10,000 ÷ 100 = 100 s; wave 2 101 → 111 s; wave 3 113 → 114 s; wave 4 118 → 118.1 s; provider sends 10,000 + 1,110 = 11,110 (was 11,310). (2) R 100: S = 100; wave 1 = 50,000 ÷ 100 = 500 s; wave 2 501 → 551 s; wave 3 553 → 558 s; wave 4 562 → 562.5 s; urgent 500 − 10 = 490 s. (3) f 10%, N 20,000, S 200: waves 2,000, 200, 20; dead 2; retries 2,220; wave 1 100 s; wave 2 101 → 111 s; wave 3 113 → 114 s; wave 4 118 → 118.1 s; funnel 19,998 sent · 17,998 delivered · 1,800 opened.

### Explain why (events, one line each)

- `throttled`: "The provider accepts {R}/s and your workers could send 400/s, so the provider is the bottleneck: {N} ÷ {R} = {firstPassS} s for the first pass. More workers won't help; a higher provider limit would."
- Not throttled: "The provider would take 500/s, but your 4 workers send 400/s: now your workers are the limit, and adding one would help."
- `dup > 0`: "A worker crashed at 5 s after the provider accepted 200 messages but before it told the queue 'done'. The queue handed them out again (at least once, F14), so 200 students got the alert twice. A dedupe key per (user, event) would skip them."
- `skipped > 0`: "The crashed worker's 200 messages were handed out again, but each (user, event) key was already in the sent table, so all 200 were skipped: 0 duplicates and 200 fewer provider sends."
- `F[1] > 0`: "{f}% of sends failed with 'try again later' on every attempt: retry waves of {F1}, {F2} and {F3} after waits of 1 s, 2 s and 4 s, spending {retries} extra sends of the provider's limit."
- `dead > 0`: "{dead} notifications failed all 4 attempts and went to the dead-letter list, to be checked by a person or retried later instead of looping forever."
- `f == 0`: "No temporary failures: every send was accepted on the first try, so there are no retry waves."
- Not `lanes`, `urgentWaitS > CODE_TTL_S`: "The login code arrived at 10 s behind {aheadOfCode} broadcast messages in the same queue and waited {urgentWaitS} s, past its 60 s expiry. A separate priority lane lets it go next."
- Not `lanes`, `URGENT_GOAL_S < urgentWaitS ≤ CODE_TTL_S`: "The login code waited {urgentWaitS} s behind {aheadOfCode} broadcast messages: it still works, but the student stared at the login screen far longer than 5 s."
- Not `lanes`, `urgentWaitS == 0`: "The broadcast's queue was empty when the login code arrived at 10 s, so it went straight out; with a bigger broadcast it would have waited."
- `lanes`: "The login code has its own lane that workers always check first, so it took the next free send slot instead of waiting behind the broadcast."
- `totalS > BROADCAST_GOAL_S`: "The last student got the broadcast after {totalS} s: recipients ÷ send rate = {firstPassS} s, plus {totalS − firstPassS} s of retries, waits{dup > 0 ? ' and duplicates' : ''}."
- Always (funnel): "{accepted} accepted, about 90% reach a phone ({delivered}) and about 10% of those are opened ({opened}): 'sent' is not 'seen' (indicative rates)."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. Before promising "everyone gets it at once", work out recipients ÷ the provider's per-second limit: that limit, not your own workers, usually sets how long a broadcast takes.
2. Assume every message can be sent twice: check a dedupe key built from (user, event) before sending, retry only temporary errors with doubling waits and a cap, then dead-letter what's left.
3. Give urgent messages their own queue, hold everything else to quiet hours and frequency caps, and measure delivered and opened, not just sent.

### Mainstream tools (indicative; from memory, not verified against sources unless marked)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| Firebase Cloud Messaging (FCM) | Google's push service for Android (and iOS and web via its SDK); you send to a device token or a topic | Free push at high volume; topics let one call reach many devices; a default limit of about 600,000 messages a minute per project (checked in M06, Dec 2026) | Replies `UNREGISTERED` for dead tokens: delete them; messages to a phone that stays offline can expire before delivery |
| Apple Push Notification service (APNs) | Apple's push service, the only way to push to an iPhone | Reliable delivery to iOS with a priority setting (send now vs save battery) | Answers `410 Unregistered` for a dead token; while a phone is offline it may keep only the latest notification for your app (indicative) |
| Amazon SNS | A managed publish/subscribe service that can deliver to push (via APNs/FCM), SMS, email and queues | One API for several channels, and fan-out of one message to many subscribers | Push still goes through APNs/FCM limits underneath; SMS has account spending limits and per-country rules |
| Twilio (SMS) | An SMS and voice API; you pay per message | Reaching people without the app; delivery status callbacks for each text | Costs about a cent or more per text (indicative); each sending number has a low per-second rate and carrier registration rules, so big SMS broadcasts are slow |
| Amazon SES / SendGrid (email) | Email-sending services with bounce, complaint and open tracking | Cheap bulk email, templates, delivery receipts by webhook | New accounts start with low sending limits; too many bounces or spam complaints and the provider pauses your sending |
| OneSignal (or similar) | A hosted service on top of APNs/FCM/email/SMS with segments, scheduling and dashboards | Getting push, in-app and email running without building a pipeline; built-in delivery and open stats | Vendor lock-in and per-user pricing at scale; your users' tokens and preferences live in someone else's system |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-06-notification-system`

| Plain-English intuition | Mastery term |
|---|---|
| "Each phone has its own address, and it goes stale" | Device-token lifecycle: prune on `410 Unregistered` / `UNREGISTERED` |
| "The provider only takes so many a second" | Provider quota Q as the bottleneck; blast duration = N ÷ (Q − reserved share) |
| "Tick the list so nobody gets it twice" | Idempotency key derived from the business event (user, event, channel, template version); the duplicate floor |
| "The lockdown alert jumps the queue" | Traffic-class isolation: transactional vs promotional lanes plus a quota reservation |
| "Wait longer each time it fails, then give up" | Backoff honouring `Retry-After` against a shared quota; DLQ |
| "Sent isn't seen" | Delivery funnel built from at-least-once webhooks, deduplicated by (notification id, event type) |

What changes at massive scale (`changes`, exactly 3):

1. Priority has to exist at the provider too: both lanes spend the same provider limit, so a share of it is reserved for urgent messages, or urgent traffic uses a separate provider account.
2. A broadcast to tens of millions takes minutes even at high limits, so it is planned: the limit is raised in advance, sending is spread by time zone or segment, and messages that would arrive too late are dropped instead of sent.
3. Every hop (caller, queue, provider, receipts) delivers at least once, so dedupe keys come from the business event, delivery counts are deduplicated separately, and a small, measured duplicate rate is accepted rather than "exactly once" being promised.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f15-notifications-101-`)

**`f15-notifications-101-q1` (scenario).** A university sends a "campus closed" push to 60,000 phones. The push provider accepts 500 messages per second from your account, and your send workers could do 2,000 per second. Ignoring failures, how long until the last phone's message is sent?
- A. 30 s, because the workers send 2,000 a second.
- B. 120 s. **(correct)**
- C. 24 s, because the workers and the provider together handle 2,500 a second.
- D. Almost instantly: push is asynchronous, so the provider queues everything for you.
- *Hint:* Time = recipients ÷ send rate. Which of the two rates actually limits you?
- *Explanation:* The slower limit wins: 60,000 ÷ 500 = **120 s** (B). A uses the workers' rate, but the provider refuses everything above 500/s with `429`, so the extra 1,500/s achieve nothing. C adds two limits that are in a chain, not side by side; every message must pass both. D is wrong: the provider's limit applies to what it accepts from you, so it won't take 60,000 in one go; you must pace sending yourself.

**`f15-notifications-101-q2` (scenario).** Students report getting the "exam room changed" push twice. Logs show two things: the exam service timed out calling the notification service and reported the same event again, and a send worker restarted in the middle of a batch. What is the best fix?
- A. Before sending, check a dedupe key built from (user, exam-change event, channel), and record it right after the provider accepts the message. **(correct)**
- B. Have workers delete each message from the queue before sending it, so it can never be handed out twice.
- C. Give each message a random id when it is queued and skip any id already sent.
- D. Add more retries with exponential backoff so sends succeed the first time.
- *Hint:* Which of these still matches when the *same event* is reported twice and gets queued twice?
- *Explanation:* A key built from the user and the event is the same however many times the event is reported or the message is handed out, so both repeats are skipped (A). B trades duplicates for losses: a worker that crashes after deleting but before sending loses the message for good. C catches the worker restart (the queue hands out the same message with the same id) but not the exam service's second report, which creates a new message with a new random id. D is unrelated: backoff spaces out retries of failed sends; it doesn't stop a successful send from being repeated.

**`f15-notifications-101-q3` (scenario).** Every Monday at 09:00 a 20,000-push events digest goes out through a provider allowing 200/s. Students who log in on Monday morning complain that their 2-step login codes arrive minutes late and expire. What is the best fix?
- A. Add `priority: high` to login-code messages in the existing queue.
- B. Put login codes in their own queue that workers always empty first. **(correct)**
- C. Add more send workers.
- D. When a login code hasn't arrived in 30 s, automatically send it again.
- *Hint:* The digest takes 20,000 ÷ 200 = 100 s. Where does a code that arrives at 09:00:20 sit?
- *Explanation:* A code queued at 09:00:20 sits behind the remaining 16,000 digest messages, about 80 s at 200/s; its own lane lets it take the next free send slot (B). A does nothing because workers still take the oldest message first in one queue. C can't help: the provider's 200/s limit, not the workers, is full. D adds more messages to the same slow queue, and the student may end up with two different codes, one of which no longer works.

**`f15-notifications-101-q4` (scenario).** A year after launch, 15% of your 10,000 push sends per broadcast come back "unregistered". Your workers treat that like any failure and retry 3 more times with backoff. Your provider allows 500/s. What should change?
- A. Delete the token on the first "unregistered" and don't retry it. **(correct)**
- B. Keep retrying, but with longer waits: 10 s, 20 s, 40 s.
- C. Automatically switch those students to SMS for every future notification.
- D. Nothing: the provider rejects them for free, so they cost you nothing.
- *Hint:* Is "unregistered" a temporary or a permanent error? Count the sends it uses.
- *Explanation:* "Unregistered" is permanent: the app was deleted or the token replaced, so it will never work (A). B still spends 1,500 × 3 = 4,500 wasted sends per broadcast, now spread over more time. C sends paid texts to people who never agreed to SMS and may have simply uninstalled the app. D is wrong: 1,500 first tries + 4,500 retries = 6,000 sends, which is 12 s of your 500/s limit on every broadcast, and providers may slow senders that keep hitting dead tokens.

### Mini-design prompt (`defend`-style, id `f15-notifications-101-design`)

**Prompt.** "CampusPing" sends two kinds of notification to students: **class-cancellation alerts** (urgent: a class has up to 300 students, and they must hear within **10 s**) and a **weekly events digest** (marketing). It has **10,000** users today and plans for **1,000,000**. **70%** of users have the app, with **1.2** phones each on average; everyone has an email address. The digest goes by email to the **80%** who haven't unsubscribed, and by push to the **50%** of app phones that opted in to digest pushes. Class alerts go by push to every app phone of an enrolled student and by email to enrolled students without the app. Choose channels, queues and priorities, the dedupe key, the retry policy, quiet hours and caps, and compute how long the 1,000,000-user digest takes and how long an urgent alert waits.

**Numbers (indicative).** Your push provider plan allows **1,000 pushes/s**; your email provider plan allows **100 emails/s**. Quiet hours are 22:00–07:00. A dedupe key with its timestamp takes about 50 B.

**Walkthrough answer.**
1. **Channels and counts.** Phones: 10,000 × 0.7 × 1.2 = **8,400** today, 1,000,000 × 0.7 × 1.2 = **840,000** at scale. Digest: push to 50% of phones (4,200 → **420,000**) and email to 80% of users (8,000 → **800,000**). A class alert for 300 students: 210 with the app × 1.2 = **252** pushes, and **90** emails for the 90 without it. No SMS: it costs money per text and nobody needs it for these two message types.
2. **Today (10,000 users).** Digest push 4,200 ÷ 1,000 = **4.2 s**; digest email 8,000 ÷ 100 = **80 s**. Even in one queue an alert waits at most 80 s; one background worker per channel (F06) is enough, but set up the lanes now so growth doesn't break alerts.
3. **At 1,000,000 with one queue per channel.** The push digest takes 420,000 ÷ 1,000 = **420 s (7 min)**; an alert arriving just after it starts waits up to 7 minutes: far over 10 s. Email is worse: 800,000 ÷ 100 = **8,000 s (≈ 2.2 h)**.
4. **Priority lanes, and leave room at the provider.** Each channel gets an urgent lane and a digest lane; workers always empty the urgent lane first. Because both lanes share one provider limit, cap the digest at 800 pushes/s and 80 emails/s, leaving 200/s and 20/s for alerts. Alert: 252 ÷ 200 = **1.26 s** for pushes, 90 ÷ 20 = **4.5 s** for emails: both under 10 s.
5. **Digest time with the cap.** Push: 420,000 ÷ 800 = **525 s (8.75 min)**. Email: 800,000 ÷ 80 = **10,000 s (≈ 2.8 h)**. Start at 07:00 when quiet hours end; email finishes around 09:47. If that's too slow, ask the email provider for a higher limit ahead of time.
6. **Dedupe key.** `(user_id, event_id, channel)`, e.g. `u42:class_cancelled:cs101:2026-12-07:push` and `u42:digest:2026-w50:email`, built from the event (never a random id made when queuing), checked before each send, recorded right after the provider accepts, kept 7 days. Weekly digest keys: 420,000 + 800,000 = 1,220,000 × 50 B ≈ **61 MB**, plus alerts.
7. **Retries.** Temporary errors (timeout, `429`, "try again later"): digest up to 5 attempts with waits of 1, 2, 4, 8 s, then the dead-letter list. Alerts: 3 attempts (waits 1 s, 2 s), because a late alert is useless; if a push fails, fall back to email. Permanent errors: delete the token on "unregistered", mark an email address bad after a hard bounce, and never retry them.
8. **Quiet hours, caps and digests.** The digest and club pushes respect quiet hours and a cap of 3 club pushes a day; extra club updates roll into the digest. Class alerts skip both caps and quiet hours. Held messages are released gradually from 07:00, not all at 07:00:00.
9. **Snow day stretch.** If every class is cancelled, don't send up to 4 class alerts per student: send **one** "campus closed" per student (key `user:campus_closed:date`). 840,000 pushes at the full 1,000/s (pause the digest) = **840 s (14 min)**; email to everyone at 100/s would take 10,000 s, so push first and ask for a temporary limit increase.
10. **Tracking.** Record sent, delivered and opened per type from receipts, counted once per (notification, status). Watch alert time from event to provider acceptance (goal < 10 s), dead-letter counts, and the share of "unregistered" tokens.

**Self-check rubric.**
- You turned users into phones, pushes and emails with the stated percentages at both 10,000 and 1,000,000 users.
- You computed broadcast time as recipients ÷ provider limit for each channel, and showed why one queue breaks the 10 s alert goal at scale.
- You gave alerts their own lane **and** left part of the provider limit free for them, with the alert time worked out.
- Your dedupe key comes from (user, event, channel), and you said when it is checked and when it is recorded.
- You separated temporary errors (backoff, cap, dead-letter list) from permanent ones (delete the token), and applied quiet hours and caps only to non-urgent messages.

### Glossary (10 terms; every `<Term>` used in the chapter appears here)

| Term | Plain-English definition |
|---|---|
| Channel | A way to reach a person: mobile push, SMS, email, or an in-app message shown next time they open the app. |
| Push notification | A short message that pops up on a phone even when your app is closed, delivered by Apple's or Google's push service. |
| Device token | An id issued for one app on one phone, used as the address for push notifications; it changes or dies when the app is reinstalled or removed. |
| Notification provider | A third-party service that does the last step of delivery for one channel: APNs or FCM for push, an SMS gateway, an email service. It has its own rate limit and error codes. |
| Exponential backoff | Retrying after waits that double each time (1 s, 2 s, 4 s …), up to a cap, so a struggling provider gets breathing room. |
| Dedupe key | A key built from who and what, such as user + event (+ channel), recorded once a message is sent and checked before every send, so a repeat is skipped. |
| Frequency cap | A per-user limit on how many notifications of a kind you send in a period, such as 3 club pushes a day; the rest are dropped or saved for a digest. |
| Quiet hours | A per-user time window (say 22:00–07:00) when non-urgent notifications are held and sent afterwards. |
| Priority lane | A separate queue for urgent messages that workers always empty first, so an urgent message never waits behind a big low-priority batch. |
| Delivery receipt | A message from the provider, arriving later, saying what happened to one notification: delivered to the device, bounced, or opened. |

---

## Open questions

1. **Analogy overlap with F09.** F09's analogy is a school office pinning notices on boards; this one is a school office phoning parents (assigned by the batch contract). Different activity and lesson, but the same setting; switch to e.g. a sports club's phone tree if the repeat feels too close.
2. **Push only in the sandbox.** One channel, one token per student, no stale tokens, quiet hours or caps, to keep 4 controls and hand-checkable numbers. Stale tokens, SMS/email and user-side limits are taught in cards 2, 3, 6, the StepTrace, q4 and the mini-design.
3. **Exact-share failures and wave timing.** Each wave fails exactly `round(count × f)`, and a retry wave starts only after the previous whole wave ends plus its wait (real retries are per message, so they interleave with the first pass). This overstates total time slightly but keeps every number checkable. Redelivered duplicates are assumed to succeed and are not subject to `f`.
4. **No `429`s in the model.** Workers pace themselves to `min(R, 400)`; a real sender that over-sends gets `429` replies that themselves need backoff. The "provider throttled (saturated)" label stands in for that.
5. **Crash scenario is fixed.** One crash at 5 s, batch of 200, so duplicates are always 200 without dedupe within the ranges. The tiny "accepted but key not yet recorded" window (at most 1 message) is ignored in the model and taught in card 5's gotcha.
6. **Priority lane is strict and free.** With lanes, the code takes the next send slot (≤ 1/S s, shown as 0 s); the shared provider limit and quota reservation are named in card 7 and the bridge, and only used in the mini-design (step 4). The urgent code is assumed not to fail.
7. **Funnel rates are fixed and indicative** (90% delivered, 10% opened). Real rates vary hugely by app, channel and platform.
8. **Tool facts are from memory** except FCM's default of about 600,000 messages a minute per project, which M06's spec marks as verified Dec 2026. APNs `410 Unregistered`, FCM `UNREGISTERED`, APNs keeping only the latest notification while offline, SMS at about a cent per text, Twilio per-number throughput, SES/SendGrid starting limits and pause-on-complaints behaviour, and OneSignal's features are indicative and were not checked against current sources.
9. **Cross-references.** F02 (WebSockets/in-app, idempotent), F06 (background worker, idempotent jobs), F07 (rate limit, `429`), F08 (time = work ÷ rate), F13 (fan-out contrast in card 3), F14 (at-least-once queues, dead-letter queue, per-channel queues), F16 (not needed: dedupe keys are built from event ids the caller already has), F32 (retry storms, jitter named only), M06 (quota reservation, duplicate floor) are referenced, not re-taught. "Dead-letter queue" is F14's Term; here it is called a dead-letter list and pointed at F14 rather than re-wrapped.
