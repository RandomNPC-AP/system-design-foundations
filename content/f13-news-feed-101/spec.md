---
slug: f13-news-feed-101
id: F13
title: "News Feed 101"
phase: 1
bridges_to: mastery-04-news-feed
---

# F13: News Feed 101

Summary line for the chapter header: *Build a home feed three ways (pull at open, push at post, or a hybrid), count the work each one does, and see why one account with a million followers changes the design.*

All latencies, worker speeds and sizes are **indicative** toy constants (stated in Tab 2), chosen so the arithmetic is easy to check by hand. Real feeds vary widely.

**Batch scope.** F13 owns what a home feed is (the newest posts from people you follow, merged), the naive SQL version and why it gets slow, fan-out on read (pull: cost per feed open grows with followees), fan-out on write (push: a background worker, F06, appends the post id to each follower's feed list; cost per post grows with followers), the push-vs-pull total-work arithmetic, the celebrity problem, the hybrid (push normal accounts, pull celebrities at read time and merge), feed lists as short id lists kept in a cache and hydrated on read, and cursor vs offset pagination. Ranking is **named only**; feeds here are chronological. It does **not** re-teach caching, TTL, eviction or hit ratio (F12: "the lists live in a cache, see F12"), queues, Kafka or delivery guarantees (F14: "a background worker picks up the job", F06), sharding the feed store (F10: one reference), id generation, snowflake ids or clocks (F16: "assume ids grow over time, see F16"), push notifications (F15), chat (F17), or ML ranking, threshold tuning and capacity math at Mastery depth (M04). F05's denormalisation is referenced (push *is* denormalisation) but not re-taught. F08's Term "fan-out" (one request calling many backends) is reused with a note that here it names *one post copied to many feeds* or *one open reading many sources*.

### Terms used (wrap the first use in `<Term>`; all 10 are in the glossary)

Home feed · Fan-out on read · Fan-out on write · Feed list · Celebrity problem · Hybrid fan-out · Hydration · Offset pagination · Cursor pagination · Ranking

"Write amplification", "merge", "threshold", "burst" and "backlog" are explained inline in plain words, not wrapped in `<Term>`, to keep distinct Terms at 10. "Background worker" (F06), "hot key" (F10), "denormalisation" (F05), "cache" (F12) and "fan-out tail" (F08) are earlier chapters' terms and are used unwrapped with a pointer.

### Toy dataset (used across Learn)

Maya follows **3** accounts: Ana, Ben and Chen. Post ids grow over time (assume so; how to make ids like that is F16), so a bigger id is a newer post. Feed lists keep the newest **5** ids in Learn (800 in Play).

| Author | Post ids | Followers |
|---|---|---|
| Ana | 101, 104, 109 | Maya, Dev |
| Ben | 102, 107 | Maya, Dev, Eli, Fay (4) |
| Chen | 103, 105, 106, 108, 110 | Maya |

Maya's feed, newest first: **110 (Chen), 109 (Ana), 108 (Chen), 107 (Ben), 106 (Chen)**. Her feed list before Ben posts again: `[110, 109, 108, 107, 106]`.

---

## Tab 1: Learn

### Before You Start

1. From F04: a join matches rows from two tables, `ORDER BY … LIMIT 20` sorts and keeps the top 20, and an index on `(author_id, created_at)` finds one author's newest posts fast.
2. From F06: a background worker picks a slow job up after the user already has a reply; jobs can pile up if they arrive faster than workers finish them.
3. From F08: if one request waits on many reads, it is as slow as the slowest one (the fan-out tail), and a day is 86,400 s.

### Everyday Analogy

In a school mailroom, when a club prints its newsletter the staff can drop a copy into every member's pigeonhole (push): lots of work at print time, but each student just glances into one pigeonhole. Or nobody delivers, and each student walks round every club's shelf each morning to collect the latest issues (pull): no work at print time, but a long walk for a student in 12 clubs. The student council's newsletter goes to all 3,000 students, so stuffing 3,000 pigeonholes takes all morning, and the chess club's newsletter waits behind it. The analogy breaks down on what gets copied: the mailroom copies whole newsletters, but a feed copies only an 8-byte post id and looks the post up when you read it.

### Why This Exists

**Problem.** Your home feed is the newest posts from everyone you follow, merged into one list. Done naively, every app open joins `follows` to `posts` and sorts: 300 followees means up to 300 lookups, 20 times a day, for every user. At a million users that is billions of lookups a day just to show 20 posts each time.

**Fix.** Decide *when* the merge happens: pull builds the feed when you open the app. Push copies each new post's id into every follower's ready-made feed list when it is posted, so opening is one read. Most big apps push for normal accounts and pull the few huge ones.

**When not to use it.** A club app or a 10,000-user campus app can run the plain SQL query with an index for a long time. Ready-made feeds add workers, a cache and delivery delays: build them when the arithmetic says so.

*(≈ 140 words.)*

### Follow One Request (StepTrace)

Toy setup: push (fan-out on write), feed lists keep the newest 5 ids. Ben posts post **111**.

| # | label | detail |
|---|---|---|
| 1 | Ben posts | `INSERT` post 111 into `posts`: **1** write. Ben gets "Posted" at once; a fan-out job for post 111 is left for a background worker (F06). |
| 2 | Find followers | The worker reads Ben's follower list: **4** ids (Maya, Dev, Eli, Fay). |
| 3 | Write 4 feed lists | It puts 111 at the front of each of the 4 lists: **4** writes. Maya's list `[110, 109, 108, 107, 106]` becomes `[111, 110, 109, 108, 107]`; 106 is trimmed (newest 5 only). |
| 4 | Maya opens the app | **1** read of her list gives 5 ids, then 1 batched read fetches the 5 posts' text: **2** reads, no sorting. Pull would read Ana's, Ben's and Chen's lists (**3** reads) and merge them on every open. |
| 5 | The price | The student council has **3,000** followers. One post = **3,000** writes; at 100 writes/s (indicative) the last follower sees it after 3,000 ÷ 100 = **30 s**, and Ben's next post waits behind it. |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **The home feed and the naive query**
   - *definition:* A <Term def="The list you see when you open the app: the newest posts from everyone you follow, merged into one list, newest first.">home feed</Term> is the newest posts from everyone you follow, merged into one list. The naive version is one SQL query (F04): `SELECT p.* FROM follows f JOIN posts p ON p.author_id = f.followee_id WHERE f.follower_id = :me ORDER BY p.id DESC LIMIT 20`.
   - *example:* Maya follows 3 accounts with 10 posts between them: the join gathers 10 rows, sorts them and keeps 5: 110, 109, 108, 107, 106. A student following 300 accounts, with an index on `posts(author_id, id)`, still needs 300 index lookups and up to 300 × 20 = **6,000** rows read to show 20.
   - *gotcha:* The query is correct and fine for a small app; the cost is that it runs again on **every** open. 1,000,000 users × 20 opens × 300 lookups = **6,000,000,000** lookups a day, mostly re-finding posts the user saw an hour ago.

2. **Fan-out on read (pull)**
   - *definition:* <Term def="Building a feed when someone opens the app: read the recent posts of each account they follow and merge them, newest first. Cost per open grows with followees.">Fan-out on read</Term>, or pull, builds the feed at open time: read each followee's newest post ids and merge them, newest first, like the merge step of merge sort. Nothing happens when someone posts. (F08's fan-out was one request calling many backends; here it is one open reading many followees.)
   - *example:* Maya opens: read Ana `[109, 104, 101]`, Ben `[107, 102]`, Chen `[110, 108, 106, 105, 103]`; merge → 110, 109, 108, 107, 106. That's **3** reads per open; 10 opens a day = **30** reads. With 400 followees read 10 at a time at 5 ms a round (indicative): 40 × 5 = **200 ms** before the post text is even fetched.
   - *gotcha:* Reading in parallel doesn't escape F08's fan-out tail: if each read is slow 1% of the time, an open with 100 reads hits a slow one 1 − 0.99¹⁰⁰ ≈ **63.4%** of the time. Cost per open grows with followees, and people open feeds far more often than they post.

3. **Fan-out on write (push)**
   - *definition:* <Term def="Doing the feed work when someone posts: a background worker adds the new post's id to every follower's feed list, so opening the app is one read. Cost per post grows with followers.">Fan-out on write</Term>, or push, does the work at post time: a background worker (F06) adds the new post's id to every follower's <Term def="A short, ready-made list of post ids for one user's feed, newest first, trimmed to the newest N (e.g. 800) and kept in a cache.">feed list</Term>. Opening the app is one read of your own list. It is F05's denormalisation: the same id is copied into many places.
   - *example:* Ben (4 followers) posts → **4** writes; Maya's open → **1** list read. Each post becomes as many writes as its author has followers; that multiplying of one write into many is called write amplification.
   - *gotcha:* The writes happen for every follower, including ones who won't open the app this week. And the post appears in feeds only after the worker reaches that follower's list, not at the moment it was posted.

4. **Push vs pull: count the work**
   - *definition:* Per day, push does about **posts × followers** list writes (plus 1 list read per open); pull does about **opens × followees** list reads. With the same average follows, the winner is whichever is smaller: posts or opens.
   - *example:* A club app: 1,000 users, 2 posts and 20 opens per user per day, 50 follows each. Push: 2,000 posts × 50 = 100,000 writes + 20,000 opens × 1 = 20,000 reads → **120,000**. Pull: 20,000 opens × 50 = **1,000,000** reads. Opens outnumber posts 10 to 1, so push does **8.3×** less work.
   - *gotcha:* Flip the ratio and pull wins: if most stored feeds are never read (many inactive users) or accounts post far more than people read, push copies ids nobody looks at. Count before choosing.

5. **The celebrity problem**
   - *definition:* The <Term def="With push, one account with a huge follower count turns a single post into that many feed writes, so its last follower sees it late and other posts queued behind it wait too.">celebrity problem</Term>: with push, one account with a huge follower count turns a single post into that many writes, arriving all at once (a burst). Its last follower sees it late, and every post queued behind it waits too.
   - *example:* Student council, 3,000 followers, workers doing 100 writes/s: 3,000 ÷ 100 = **30 s**. A city account with 1,000,000 followers and workers doing 10,000 writes/s: 1,000,000 ÷ 10,000 = **100 s**, during which Ben's 4-write post sits in the line too.
   - *gotcha:* The daily average looks harmless (4 posts a day is 4,000,000 writes, ≈ **46/s**), but they arrive in 4 bursts of 1,000,000. Adding workers shortens the burst only in proportion; a 100,000,000-follower account would still take 10,000 s at 10,000 writes/s.

6. **Hybrid fan-out**
   - *definition:* <Term def="Push for normal accounts, but pull accounts above a follower threshold at read time and merge their posts into the ready-made feed list.">Hybrid fan-out</Term>: push for normal accounts, and for accounts above a follower threshold (say 10,000, indicative) skip the push; when you open the app, read your feed list plus those few accounts' newest posts and merge.
   - *example:* Maya follows 300 normal accounts and 2 celebrities. Her open: 1 list read + 2 celebrity reads, merged → **3** reads instead of pull's **302**. The celebrities' posts cost **0** feed writes and show up on the next open.
   - *gotcha:* Pick the threshold with arithmetic. Set it below a normal account's follower count and every account counts as a celebrity: you are back to pull. And a celebrity's recent-posts list is now read by all of its followers on every open, a hot key (F10): keep it in a cache (F12).

7. **Ids only, then hydrate**
   - *definition:* A feed list stores only post ids (8 bytes each), keeps the newest N (say 800, indicative) and drops older ones, and lives in a cache for fast reads (F12). <Term def="Turning the post ids you are about to show into full posts (text, author, photo link) with one batched read from the posts store.">Hydration</Term> turns the ids you are about to show into full posts with one batched read.
   - *example:* 800 ids × 8 B = **6.4 KB** per user; 1,000,000 users → **6.4 GB**, which fits in one cache machine's memory (indicative). Storing 1 KB posts instead: 800 KB per user → **800 GB**. Opening the app hydrates 20 ids, not 800.
   - *gotcha:* Hydration is also where deletes and edits are handled: a deleted post's id is still in 1,000 lists, but hydration finds it marked deleted and skips it. A list that was dropped from the cache, or a user scrolling past 800, is rebuilt with a pull.

8. **Cursor vs offset pagination**
   - *definition:* <Term def="Asking for the next page by position: 'skip the first 20, give me the next 20'. New posts at the top shift every position, so pages repeat or skip posts.">Offset pagination</Term> asks by position ("skip 3, give me 3"). <Term def="Asking for the next page relative to the last item you saw: 'give me 20 posts older than post id X'. New posts at the top don't change the answer.">Cursor pagination</Term> asks relative to the last item seen ("3 older than post 109"), which needs ids that grow over time (F16).
   - *example:* Maya's feed: 111, 110, 109, 108, 107, 106, …. Page 1 (offset 0, size 3) → 111, 110, 109. Then 112 and 113 arrive. Page 2 by offset 3 → **110, 109, 108**: two repeats. By cursor "older than 109" → **108, 107, 106**: no repeats, none missed.
   - *gotcha:* Offset also gets slower deep in a list, because the database must step over every skipped row (F04). Feeds sorted by a score instead of time, called <Term def="Ordering feed posts by a predicted-interest score instead of newest first; real apps do it, this chapter stays chronological.">ranking</Term>, need cursors that remember the ranked order; that is M04's topic.

### Common Beginner Myths

- **Myth: "Precompute everyone's feed and you're done."** Push makes opens cheap, but a 1,000,000-follower account's post is 1,000,000 writes: at 10,000 writes/s the last follower waits 100 s, and every post behind it waits too.
- **Myth: "Pull is simpler, so it's fine at any scale."** With 400 followees each open is 40 rounds of reads (205 ms in the sandbox), and 1,000,000 users do 8,000,000,000 reads a day versus 820,000,000 operations for push.
- **Myth: "Hybrid is chosen because it does the least work."** In the sandbox it does slightly *more* than push (240 M vs 224 M operations a day): each open reads one extra source. Its job is removing the celebrity's burst, not cutting total work.
- **Myth: "Page 2 is just `OFFSET 20`."** When 2 new posts arrive between page 1 and page 2, every position shifts by 2 and the user sees 2 posts twice. Ask for "20 older than the last id I saw" instead.

---

## Tab 2: Play

### Concept: "Build a feed for 1,000,000 users"

You pick the strategy, how many accounts a typical user follows, how many followers one big account has, and (for Hybrid) the follower threshold above which an account is pulled. The sandbox counts feed writes per day, the time to open a feed, how long the big account's post takes to reach its last follower, total feed work, and feed-list memory.

The sandbox (plain divs + SVG) shows:
- **Two lanes.** *When someone posts:* author → background worker → feed lists, the edge labelled `{writes/s}`; a second, thicker arrow from the big account labelled `{C} writes per post` when it is pushed, or `0 (pulled at read)`. *When you open the app:* you → your feed list (`1 read`) and/or followee lists (`{k} reads, 10 at a time`) → merge → hydrate 20. Edges the current strategy doesn't use are drawn `zinc` (idle); used edges `sky`.
- **Work bars:** three horizontal bars, total feed operations per day for Pull, Push and Hybrid **at the current settings** (computed with the same `simulate()` per strategy); the selected strategy is outlined `sky`.
- **Metrics row** (5, below).
- **Events:** one line per notable thing, saying what happened and why.

One idea: **push pays per follower when someone posts, pull pays per followee when someone opens, and one huge account breaks push.**

### Fixed workload (stated in the sandbox description; all indicative)

- **1,000,000 users.** Every normal account follows exactly F accounts and has exactly F followers (one "average" account stands for all).
- Each user makes **2 posts/day** (2,000,000 posts/day) and opens the feed **20 times/day** (20,000,000 opens/day). Traffic is spread evenly over the day (F08's peak factor is left out to keep numbers checkable).
- One extra **big account** has C followers and posts **4 times/day**. A user who follows it reads it as one more source.
- One list write or one list read counts as **1 feed operation**.
- Workers: a pool doing **10,000 list writes/s** in total (10 workers × 1,000/s), taking jobs in order (first in, first out).
- Feed open: read your feed list (1 ms, from the cache, F12), then read followee lists **10 at a time, 5 ms per round**, then hydrate 20 posts in one batched read (5 ms). Steps run one after another.
- Feed lists keep the newest **800** ids of **8 B** each.

### Controls (4)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Strategy | Segmented | `Pull` / `Push` / `Hybrid` | `Push` | When the feed is built: at open (pull), at post (push), or push with big accounts pulled. |
| Followees per user (F) | Slider | 10 to 500, step 10 | 100 | How many accounts a typical user follows (and how many followers a normal account has). |
| Big account's followers (C) | Slider | 0 to 1,000,000, step 10,000 | 0 | Followers of one extra account that posts 4 times a day; 0 means no big account. |
| Celebrity threshold (T) | Segmented | `100` / `1,000` / `10,000` / `100,000` | `10,000` | Hybrid only: accounts with at least this many followers are pulled at read time. |

`Segmented` has no `disabled` prop: in Pull and Push the threshold control stays visible and its `ControlField` `value` reads `only used in Hybrid`; the stored value is kept.

### Model (pure `simulate()`, no randomness)

Constants (all **indicative**):

```
U            = 1000000     // users
POSTS_DAY    = 2000000     // 2 posts per user per day (normal accounts)
OPENS_DAY    = 20000000    // 20 feed opens per user per day
BIG_POSTS    = 4           // posts per day by the big account
DAY_S        = 86400
WORKER_CAP   = 10000       // list writes per second, whole worker pool
LIST_MS      = 1           // read your own feed list from the cache
BATCH        = 10          // followee lists read in parallel per round
ROUND_MS     = 5           // one round of parallel followee-list reads
HYDRATE_MS   = 5           // fetch the 20 shown posts in one batched read
OPEN_GOAL_MS = 200         // feed-open target
LIST_LEN     = 800         // ids kept per feed list
ID_BYTES     = 8
POST_BYTES   = 1000        // a full post, for the comparison event only
T_OPTIONS    = [100, 1000, 10000, 100000]
```

Derived inputs:

```
mode = one of 'pull' | 'push' | 'hybrid'           // anything else → 'push'
F    = clamp(round(f / 10) × 10, 10, 500)
C    = clamp(round(c / 10000) × 10000, 0, U)
T    = T_OPTIONS includes t ? t : 10000
```

Who is pushed and who is pulled:

```
normalPushed = mode == 'push' || (mode == 'hybrid' && F < T)
normalPulled = !normalPushed
hasBig       = C > 0
bigPushed    = hasBig && (mode == 'push' || (mode == 'hybrid' && C < T))
bigPulled    = hasBig && !bigPushed
usesList     = normalPushed || bigPushed           // feed lists exist and are read on open
```

**1. Fan-out writes**

```
writesDay   = (normalPushed ? POSTS_DAY × F : 0) + (bigPushed ? BIG_POSTS × C : 0)
writesPerS  = writesDay / DAY_S
workerUtil  = writesPerS / WORKER_CAP
saturated   = writesPerS > WORKER_CAP
```

**2. Reads and total work**

```
readsPerOpen = (usesList ? 1 : 0) + (normalPulled ? F : 0) + (bigPulled ? C / U : 0)   // average over all opens
readsDay     = OPENS_DAY × readsPerOpen
totalDay     = writesDay + readsDay
```

**3. Feed open time** (for a user who follows the big account, if there is one)

```
k       = (normalPulled ? F : 0) + (bigPulled ? 1 : 0)     // sources pulled at open
rounds  = ceil(k / BATCH)                                  // k = 0 → 0
openMs  = (usesList ? LIST_MS : 0) + rounds × ROUND_MS + HYDRATE_MS
slowOpen = openMs > OPEN_GOAL_MS
```

**4. Big account's post reaches its last follower**

```
if !hasBig:          label 'no big account'
else if bigPulled:   bigDelayS = 0, label '0 s · merged at read'
else if saturated:   label 'never · backlog (saturated)'
else:                bigDelayS = C / WORKER_CAP              // FIFO: the burst gets the whole pool;
                                                             // posts queued behind it wait the same time
```

**5. Feed-list memory and the hot source**

```
listMemB   = usesList ? U × LIST_LEN × ID_BYTES : 0        // 6.4e9 B = 6.4 GB
fullPostB  = U × LIST_LEN × POST_BYTES                     // 8e11 B = 800 GB (event only)
hotReadsS  = bigPulled ? OPENS_DAY × (C / U) / DAY_S : 0   // reads/s of the big account's recent-posts list
```

**6. Work bars.** Run steps 1–2 three times with `mode` set to `pull`, `push` and `hybrid` (same F, C, T) and draw each `totalDay`.

**Clamps and guards:**
- `F` rounded and clamped 10 … 500; `C` rounded to the slider step and clamped 0 … U; `T` from a fixed list. All divisors (`DAY_S`, `WORKER_CAP`, `U`, `BATCH`) are non-zero constants.
- `ceil(0 / 10) = 0`, so Push (k = 0) has 0 rounds. Largest `openMs` = 50 × 5 + 5 = 255 ms (Pull, F = 500, C = 0) or 51 rounds → 260 ms with a big account (k = 501). Largest `bigDelayS` = 1,000,000 / 10,000 = 100 s. Largest `totalDay` = 20,000,000 × 501 = 1.002 × 10¹⁰.
- Saturation: when `saturated`, the Fan-out writes metric reads `{writesPerS}/s · backlog (saturated)` instead of a utilisation above 100%, and the big-post metric reads `never · backlog (saturated)` instead of a number.
- Every displayed number passes `finite()`. Formats: operations/day ≥ 10⁹ as `X.XX B`, ≥ 10⁶ as whole `M` (`224 M`); writes/s as whole numbers with commas (`2,315/s`); utilisation 1 decimal; time in whole ms or whole s (1 decimal if under 10 s); memory 1 decimal GB.

### Metrics row (5)

| Metric | Value | Tone |
|---|---|---|
| Feed open time | `{openMs} ms` with hint "list 1 ms + {rounds} rounds × 5 ms + hydrate 5 ms" | ok ≤ 100, warn ≤ 200, bad above |
| Fan-out writes | `{writesDay}/day · {writesPerS}/s · {workerUtil}% of workers`, `0 · workers idle`, or the saturated label | ok ≤ 70%, warn ≤ 100%, bad saturated |
| Big account's post reaches last follower | `{bigDelayS} s`, `0 s · merged at read`, `no big account`, or `never · backlog (saturated)` | ok ≤ 5 s, warn ≤ 60 s, bad above or saturated; neutral when no big account |
| Feed work per day | `{totalDay} ops` with hint "writes {writesDay} + reads {readsDay}" | neutral |
| Feed-list memory | `{listMemB} GB (ids only)` or `0 GB (no feed lists)` | neutral |

### Presets (3)

Each sets all four controls.

| Name | Strategy | Followees (F) | Big account (C) | Threshold (T) |
|---|---|---|---|---|
| Pull for everyone | Pull | 400 | 0 | 10,000 |
| The celebrity posts | Push | 100 | 1,000,000 | 10,000 |
| Threshold too low | Hybrid | 300 | 500,000 | 100 |

**1. Pull for everyone**

| Quantity | Arithmetic | Value |
|---|---|---|
| Who is pulled | Pull: all normal accounts; no big account | k = 400 |
| Fan-out writes | nothing pushed | **0 · workers idle** |
| Reads | 20,000,000 × 400 | 8,000,000,000 |
| Feed work per day | 0 + 8,000,000,000 | **8.00 B ops** |
| Feed open time | 0 + ceil(400/10) = 40 rounds × 5 + 5 | **205 ms** (bad, over 200) |
| Big account's post | C = 0 | **no big account** |
| Feed-list memory | no lists | **0 GB** |
| Work bars | Pull 8.00 B · Push 800 M + 20 M = 820 M · Hybrid (400 < 10,000, so all pushed) 820 M | |

**2. The celebrity posts**

| Quantity | Arithmetic | Value |
|---|---|---|
| Fan-out writes | 2,000,000 × 100 + 4 × 1,000,000 = 204,000,000; ÷ 86,400 = 2,361.1/s; ÷ 10,000 | **204 M/day · 2,361/s · 23.6%** |
| Reads | 20,000,000 × 1 | 20,000,000 |
| Feed work per day | 204 M + 20 M | **224 M ops** |
| Feed open time | 1 + 0 + 5 | **6 ms** |
| Big account's post | 1,000,000 ÷ 10,000 | **100 s** (bad) |
| Feed-list memory | 1,000,000 × 800 × 8 B | **6.4 GB** |
| Work bars | Pull 20,000,000 × (100 + 1) = 2.02 B · Push 224 M · Hybrid 240 M | |

**3. Threshold too low**

| Quantity | Arithmetic | Value |
|---|---|---|
| Who is pulled | F = 300 ≥ T = 100 → normal accounts pulled; C = 500,000 ≥ 100 → big account pulled; no lists | k = 300 + 1 = 301 |
| Fan-out writes | nothing pushed | **0 · workers idle** |
| Reads | 20,000,000 × (300 + 500,000/1,000,000) = 20,000,000 × 300.5 | 6,010,000,000 |
| Feed work per day | | **6.01 B ops** |
| Feed open time | ceil(301/10) = 31 rounds × 5 + 5 | **160 ms** (warn) |
| Big account's post | pulled | **0 s · merged at read** |
| Feed-list memory | no lists | **0 GB** |
| Work bars | Pull 6.01 B · Push 600 M + 2 M writes + 20 M reads = 622 M · Hybrid 6.01 B (same as Pull) | |

Default state (no preset): Push, F 100, C 0, T 10,000 → writes **200 M/day · 2,315/s · 23.1%**, feed work **220 M ops** (200 M + 20 M), open **6 ms**, big post **no big account**, memory **6.4 GB**; bars Pull 2.00 B · Push 220 M · Hybrid 220 M.

### Try This in 60 Seconds (3 missions)

1. Load **Pull for everyone**: each open takes **205 ms** and the app does **8.00 B** operations a day. Switch Strategy to `Push`: open drops to **6 ms** and work to **820 M** (9.8× less), but workers are **92.6%** busy (9,259 writes/s). Now raise Followees to 500: writes hit **11,574/s**, more than the pool's 10,000/s: **backlog (saturated)**. Push cost grows with followers.
2. Load **The celebrity posts**: the big account's post reaches its last follower after **100 s**, and normal posts queued behind it wait as long. Switch to `Hybrid`: **0 s · merged at read**, writes fall to **200 M/day (23.1%)**, but feed open rises from **6 to 11 ms** and total work from **224 M to 240 M**. Hybrid removes the burst; it doesn't cut work.
3. Load **Threshold too low**: with T = 100, every 300-follower account counts as a celebrity, so Hybrid has become Pull: **0** writes, **6.01 B** ops, **160 ms** opens. Set T to `10,000`: only the big account is pulled; open **11 ms**, work **630 M**, writes **6,944/s (69.4%)**.

Arithmetic for the missions: (1) Push, F 400: writes 2,000,000 × 400 = 800,000,000 ÷ 86,400 = 9,259.26/s = 92.6%; reads 20 M; total 820 M; 8,000 ÷ 820 = 9.76. F 500: 1,000,000,000 ÷ 86,400 = 11,574.07/s > 10,000 → saturated; total 1.02 B. (2) Hybrid, T 10,000: C = 1,000,000 ≥ T → pulled; writes 200,000,000 ÷ 86,400 = 2,314.8/s = 23.1%; reads 20,000,000 × (1 + 1) = 40 M; total 240 M; open 1 + ceil(1/10) × 5 + 5 = 11 ms. (3) T 10,000: 300 < 10,000 → normal pushed; 500,000 ≥ 10,000 → big pulled; writes 2,000,000 × 300 = 600,000,000 ÷ 86,400 = 6,944.4/s = 69.4%; reads 20,000,000 × (1 + 0.5) = 30 M; total 630 M; open 1 + 5 + 5 = 11 ms; memory 6.4 GB.

### Explain why (events, one line each)

- Slow open (`slowOpen`): "Each open pulls {k} followee lists, 10 at a time: {rounds} rounds × 5 ms + 5 ms to hydrate = {openMs} ms, over the 200 ms goal. Pull's cost per open grows with followees."
- Push or hybrid, `workerUtil > 0.7` and not saturated: "Workers are {workerUtil}% busy: {writesDay} feed writes a day ({F} followers × 2,000,000 posts) leave little room for a burst."
- `saturated`: "Fan-out needs {writesPerS} writes/s but the workers manage 10,000/s. The backlog grows every second, so new posts reach feeds later and later. Push's cost grows with followers."
- Big account pushed, not saturated: "The big account's post becomes {C} feed writes. At 10,000 writes/s the last follower sees it after {bigDelayS} s, and every post queued behind it waits as long."
- Big account pulled: "The big account ({C} followers, at or above the threshold) is pulled: its post costs 0 feed writes and shows up on each follower's next open, for {OPENS_DAY × C/U} extra reads a day."
- Big account pulled (hot source): "Its recent-posts list is read about {hotReadsS}/s, all on one key: a hot key (F10). Keep it in a cache (F12)."
- Hybrid with `normalPulled`: "Threshold {T} is at or below a normal account's {F} followers, so every account counts as a celebrity and is pulled: Hybrid has turned into Pull."
- Hybrid with `!hasBig` and `normalPushed`: "No big account and normal accounts are below the threshold, so Hybrid does exactly what Push does."
- Pull mode: "Pull keeps no feed lists (0 GB) and does no work when someone posts, but every one of 20,000,000 daily opens reads {readsPerOpen} lists."
- `usesList`: "Feed lists hold ids only: 1,000,000 × 800 × 8 B = 6.4 GB. Storing full 1 KB posts would need 800 GB; hydration fetches just the 20 shown."
- Always (work comparison): "Push does {pushTotal} operations a day and Pull {pullTotal}: {ratio}× apart, because opens (20,000,000/day) outnumber posts (2,000,000/day) 10 to 1."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. Compare posts × followers (push) with opens × followees (pull): when people open feeds far more often than they post, push does less work.
2. Never push an account with a huge follower count: pull it at read time and merge (hybrid), with the threshold set well above a normal account's followers.
3. Keep feeds as short lists of post ids in a cache, hydrate only the 20 you show, and page with a cursor ("older than id X"), never an offset.

### Mainstream tools and real systems (indicative; from memory, not verified against sources)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| PostgreSQL / MySQL pull query (oss) | The naive feed: `WHERE author_id = ANY(:followees) ORDER BY id DESC LIMIT 20` with an index on `(author_id, id)` | Small apps: no workers, no cache, always fresh, deletes just work | Cost per open grows with followees and runs on every open; it is the first thing to outgrow |
| Redis / Valkey lists or sorted sets (oss) | In-memory store; one list per user (`LPUSH` + `LTRIM` to keep the newest N) or a sorted set scored by post id | Fast feed-list reads and writes; trimming to N on every write | Everything lives in RAM, so ids-only and active-users-only matter; large sorted sets use noticeably more memory per entry than small ones |
| Apache Cassandra / ScyllaDB (oss) | Wide-column stores (F05); one partition per user, rows sorted by post id, newest first | Durable feed lists with heavy write traffic; reading "newest 20" is one partition read | Deleting old rows leaves tombstones that slow reads; expire rows with a TTL instead of deleting |
| Stream (getstream.io) (commercial) | Hosted "feeds as a service" API: you add posts and follows, it builds the feeds | Push/pull fan-out, pagination and aggregated feeds without building workers | Vendor lock-in and per-usage pricing; your feed data lives in someone else's system |
| Twitter/X home timeline (published design, 2012–2013 talks) | Push of post ids into Redis feed lists of about 800 entries, 3 copies, for active users; very large accounts merged at read | Serving hundreds of thousands of feed reads per second from memory | Their talks reported very large accounts' posts taking minutes to reach every follower before the hybrid |
| Instagram / Facebook feeds | Ranked feeds: candidates from people you follow are ordered by a predicted-interest score, not by time (Instagram moved away from chronological in 2016) | Showing what you are most likely to care about first | Ranking re-orders posts, so pagination needs a cursor that remembers the ranked order; the ranking itself is M04 and beyond |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-04-news-feed`

| Plain-English intuition | Mastery term |
|---|---|
| "Copy the post id into every follower's list when it's posted" | Fan-out on write: materialised home timelines; write amplification = posts/s × followers × active fraction |
| "Gather from everyone you follow when you open the app" | Fan-out on read: read fan-in k, with read p99 set by the slowest of k calls |
| "The student council's newsletter takes all morning" | Mega-account burst in a FIFO fan-out queue; feed freshness as a consumer-lag target |
| "Push for most accounts, pull the famous few" | Hybrid fan-out with a celebrity threshold T, chosen on a write-vs-read frontier |
| "Keep only ids, look the posts up when shown" | IDs-only timeline cache with hydration multiget; caching only active users |
| "Give me 20 older than this one" | Cursor (keyset) pagination over a ranked snapshot |

What changes at massive scale (`changes`, exactly 3):

1. The celebrity threshold is tuned from measured follower counts and read rates, and accounts move between push and pull with a gap (hysteresis) so they don't flip back and forth.
2. Freshness becomes a written target on the fan-out pipeline (for example, posts in feeds within 5 s), with separate lanes so one huge post can't delay everyone else's.
3. Feeds are ranked by models from a bounded set of candidates, and deletes, blocks and unfollows are enforced at read time, because millions of precomputed copies can't be cleaned up fast enough.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f13-news-feed-101-`)

**`f13-news-feed-101-q1` (scenario).** A study-group app has 5,000 users. Each posts once a day, opens the feed 30 times a day and follows 50 accounts (so a normal account has about 50 followers). Which way of building the feed does the least work per day?
- A. Pull: it does no work at all when someone posts.
- B. Push. **(correct)**
- C. Hybrid with a celebrity threshold of 20 followers.
- D. It doesn't matter: both do the same total work, just at different times.
- *Hint:* Push ≈ posts × followers + 1 read per open; pull ≈ opens × followees. Work out both.
- *Explanation:* Push: 5,000 posts × 50 = 250,000 writes + 150,000 opens × 1 read = **400,000**. Pull: 150,000 opens × 50 = **7,500,000** reads, about 19× more (B). A is right that pull does nothing at post time, but opens outnumber posts 30 to 1, so it pays far more at open time. C's threshold (20) is below a normal account's 50 followers, so every account is pulled: it is pull under another name. D is wrong: the totals scale with different counts (posts vs opens), so they are only equal when posts and opens are.

**`f13-news-feed-101-q2` (scenario).** A campus radio account has 40,000 followers. The app pushes every post, and the fan-out workers together write 2,000 feed entries per second, taking jobs first in, first out. The radio posts. What happens?
- A. Every follower sees it almost instantly, because the workers write in parallel.
- B. The last follower sees it after about 20 s, and posts from other accounts queued behind it are delayed about 20 s too; pulling this account at read time removes the burst. **(correct)**
- C. The last follower sees it after about 20 s, but only the radio's followers are affected; other posts flow normally.
- D. The last follower sees it after about 20 minutes.
- *Hint:* Writes needed ÷ writes per second. And what does "first in, first out" mean for the next post?
- *Explanation:* 40,000 ÷ 2,000 = **20 s**, and in a first-in-first-out line every later post waits behind those 40,000 writes (B). A forgets that the 2,000 writes/s already *is* all the parallel workers together. C ignores the shared line: other accounts' posts sit behind the burst. D mixes up seconds and minutes; 20 minutes would need workers doing only about 33 writes/s.

**`f13-news-feed-101-q3` (scenario).** A 50,000-user app uses hybrid fan-out. Normal accounts have about 200 followers; 3 accounts have over 40,000. The team set the celebrity threshold to 100 followers, and now feed opens are slow. What is the best fix?
- A. Raise the threshold well above a normal account's followers (say 10,000), so only the 3 big accounts are pulled: each open reads 1 feed list plus at most 3 sources. **(correct)**
- B. Lower the threshold to 10, so more accounts are treated as celebrities.
- C. Switch to pure push for everyone.
- D. Add more fan-out workers.
- *Hint:* With a threshold of 100, which accounts are pulled at open time?
- *Explanation:* Every 200-follower account is above 100, so every account is pulled and each open reads about 200 sources: hybrid has become pull. A threshold of 10,000 pulls only the 3 big accounts (A). B pulls even more accounts and changes nothing, since all of them are already pulled. C fixes opens but brings back the celebrity problem: each big-account post becomes 40,000+ writes that delay everyone queued behind it. D can't help: almost nothing is being pushed, so the workers are idle; the slow part is the read side.

**`f13-news-feed-101-q4` (scenario).** Your feed API pages with `?offset=20&limit=20`. Users say page 2 sometimes repeats posts they just saw on page 1, usually right after friends post. Why, and what is the fix?
- A. The feed cache is serving an old copy (F12); shorten how long it keeps entries.
- B. New posts arrived at the top and shifted every position, so offset 20 now points at posts from page 1; page with a cursor: "20 posts older than the last id on page 1". **(correct)**
- C. Page 2 was read from a database follower that lags behind (F09); read from the leader.
- D. 20 per page is too small; use 100 so users rarely reach page 2.
- *Hint:* If 3 new posts arrive between page 1 and page 2, what is at position 20 now?
- *Explanation:* With 3 new posts on top, old position 17 becomes position 20, so page 2 starts with the last 3 posts of page 1 (B); a cursor asks "older than id X", which new posts can't shift. A stale cache would show *older* data, not repeats triggered by new posts. Replica lag (C) would hide new posts, not duplicate old ones. D only hides the bug until someone reaches page 2, and makes every page load 5× more posts.

### Mini-design prompt (`defend`-style, id `f13-news-feed-101-design`)

**Prompt.** "QuadFeed" is a campus social app with **10,000** users today and a plan for **1,000,000** (every campus in the country). Each user posts **3** times a day, opens the feed **15** times a day and follows **150** accounts on average. One official account, followed by **every** user, posts **5** times a day. Choose pull, push or hybrid at both sizes with the arithmetic, the celebrity threshold, the feed-list length and its memory, how pages are requested, and how long the official account's post takes to reach everyone.

**Numbers (indicative).** One fan-out worker writes 1,000 feed entries/s; run workers at ≤ 70% of capacity at peak. Peak is 10× the daily average (F08). A post id is 8 B; a full post is 1 KB. Pull reads followee lists 10 at a time at 5 ms a round; a feed-list read is 1 ms; hydrating 20 posts is 5 ms.

**Walkthrough answer.**
1. **Today (10,000 users).** Posts 10,000 × 3 = 30,000/day; opens 10,000 × 15 = 150,000/day. Pull: 150,000 × (150 + 1 official) = **22,650,000** reads/day ≈ 262/s, peak ≈ **2,622/s** of indexed lookups. Push: 30,000 × 150 + 5 × 10,000 = **4,550,000** writes/day ≈ 53/s, plus 150,000 list reads. Both fit one database; start with the naive SQL pull query plus an index on `posts(author_id, id)` and no workers.
2. **At 1,000,000 users: total work.** Posts 3,000,000/day; opens 15,000,000/day. Pull: 15,000,000 × 151 = **2,265,000,000** reads/day (≈ 26,000/s average, ≈ 262,000/s at peak), and each open takes ceil(151/10) = 16 rounds × 5 + 5 = **85 ms**. Push: 3,000,000 × 150 = 450,000,000 + 5 × 1,000,000 = 5,000,000 → **455,000,000** writes + 15,000,000 reads = **470 M**: about **4.8×** less. Push for normal accounts.
3. **The official account.** Pushed, each post is **1,000,000** writes. Workers: normal writes 450,000,000 ÷ 86,400 = 5,208/s, peak **52,083/s**; at ≤ 70% of 1,000/s per worker: 52,083 ÷ 700 = 74.4 → **75 workers** (75,000 writes/s). One official post still takes 1,000,000 ÷ 75,000 = **13.3 s** of the whole pool at peak, while every other post waits behind it. Pull it instead.
4. **Hybrid and the threshold.** Threshold **10,000 followers**: far above a normal account's ~150, so only the official account (and any future campus celebrities) is pulled. Writes 450 M/day; reads 15,000,000 × 2 = 30 M; total **480 M**. Each open: 1 list read + 1 round + hydrate = 1 + 5 + 5 = **11 ms**. The official post costs 0 writes and appears on each user's next open: **0 s** delay.
5. **The hot source.** The official account's recent-posts list is read on every open: 15,000,000 ÷ 86,400 ≈ **174/s**, ≈ **1,736/s** at peak, all on one key (F10's hot key). Keep it in the cache (F12) on several machines.
6. **Feed lists.** Keep the newest **800** ids: 800 × 8 B = 6.4 KB per user; 1,000,000 users → **6.4 GB**, in a cache (F12) and split across machines if needed (F10). Full 1 KB posts would be **800 GB**. Hydrate only the 20 shown; skip ids whose post is marked deleted. A user scrolling past 800, or whose list was dropped, gets a pull rebuild.
7. **Pagination and order.** `GET /feed?before=<post_id>&limit=20`, newest first by post id (ids grow over time, F16). New posts never shift a page; "pull to refresh" asks for posts newer than the first id shown. Order is chronological; ranking is a later step (M04).

**Self-check rubric.**
- You computed push (posts × followers) and pull (opens × followees) work at both 10,000 and 1,000,000 users and said when the naive query stops being enough.
- You sized the workers from peak writes with headroom and computed the official account's delay if it were pushed.
- Your threshold sits well above a normal account's follower count, and you showed the hybrid open cost (1 list + a few pulled sources).
- You sized the feed lists as ids only, with a length N, and named hydration and the hot official source with a fix.
- You chose cursor pagination and said why offset breaks when new posts arrive.

### Glossary (10 terms; every `<Term>` used in the chapter appears here)

| Term | Plain-English definition |
|---|---|
| Home feed | The list you see when you open the app: the newest posts from everyone you follow, merged into one list, newest first. |
| Fan-out on read | Building a feed when someone opens the app: read the recent posts of each account they follow and merge them, newest first. Cost per open grows with followees. |
| Fan-out on write | Doing the feed work when someone posts: a background worker adds the new post's id to every follower's feed list, so opening the app is one read. Cost per post grows with followers. |
| Feed list | A short, ready-made list of post ids for one user's feed, newest first, trimmed to the newest N (e.g. 800) and kept in a cache. |
| Celebrity problem | With push, one account with a huge follower count turns a single post into that many feed writes, so its last follower sees it late and other posts queued behind it wait too. |
| Hybrid fan-out | Push for normal accounts, but pull accounts above a follower threshold at read time and merge their posts into the ready-made feed list. |
| Hydration | Turning the post ids you are about to show into full posts (text, author, photo link) with one batched read from the posts store. |
| Offset pagination | Asking for the next page by position: "skip the first 20, give me the next 20". New posts at the top shift every position, so pages repeat or skip posts. |
| Cursor pagination | Asking for the next page relative to the last item you saw: "give me 20 posts older than post id X". New posts at the top don't change the answer. |
| Ranking | Ordering feed posts by a predicted-interest score instead of newest first; real apps do it, this chapter stays chronological. |

---

## Open questions

1. **One "average" account.** Every normal account follows exactly F accounts and has exactly F followers, plus one big account. Real follower counts are very skewed (M04 uses a Pareto-shaped distribution and many celebrities). This keeps every number hand-checkable; card 4's gotcha and the bridge say real totals differ.
2. **Feed open time is a fixed-step model.** List read, pull rounds (10 parallel reads, 5 ms each) and hydration run one after another with no slow tail. F08's fan-out tail is taught in card 2's gotcha (1 − 0.99¹⁰⁰ ≈ 63.4%), not simulated. The metric is for a user who follows the big account, if there is one.
3. **Celebrity delay is first-in-first-out with the whole pool.** `bigDelayS = C / 10,000` assumes the burst gets every worker and ignores the normal posts that keep arriving (which would add a little). No separate lane or fair queue is modelled (M04). Load is the daily average, no peak factor; the mini-design adds F08's 10× peak.
4. **Operations counted equally.** A list write and a list read each count as 1. Real writes often cost more than reads; this would favour pull slightly but doesn't change who wins at a 10:1 open-to-post ratio.
5. **Id size.** 8 B per id with no data-structure overhead; M04 uses about 64 B per entry once overhead and the author id are included. Memory is therefore a lower bound, stated as "ids only".
6. **Threshold control.** `T` is a four-option `Segmented` and only matters in Hybrid; `Segmented` has no `disabled` prop, so the `ControlField` value says "only used in Hybrid". With the slider ranges, Hybrid only degenerates to Pull at T = 100 with F ≥ 100.
7. **Pagination, deletes and ranking are not in the sandbox.** They are taught in cards 7–8, myth 4, q4 and the mini-design.
8. **Tool and real-system facts are from memory.** Twitter's 800-entry Redis timelines with 3 copies for active users and minutes-long fan-out for very large accounts (2012–2013 talks), Instagram's 2016 move to a ranked feed, Redis sorted-set memory growth for larger sets, Cassandra tombstones, and Stream's feature set are indicative and were not checked against current sources.
9. **Cross-references.** F04 (join, index), F05 (denormalisation, wide-column), F06 (background worker), F08 (fan-out tail, 86,400 s, peak factor), F10 (hot key, splitting the store), F12 (cache, named only), F16 (ids grow over time) are referenced, not re-taught. F08's Term "Fan-out" is reused with a different meaning, and card 2 says so explicitly. The analogy (school mailroom) does not repeat F01–F12's.
