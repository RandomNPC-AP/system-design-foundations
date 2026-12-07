---
slug: f28-stream-processing-101
id: F28
title: "Stream Processing 101"
phase: 2
bridges_to: mastery-19-stream-processing
---

# F28: Stream Processing 101

Summary line for the chapter header: *Process each event as it arrives instead of yesterday's file at 2 am: count taps per minute in windows, decide which clock a tap belongs to, wait just long enough for late taps, and survive a crash without counting anything twice.*

All delays, checkpoint intervals, worker speeds, state sizes and event rates are **indicative** toy constants (stated in Tab 2), chosen so the arithmetic is easy to check by hand. The sandbox replays one fixed list of 20 taps, so every window count is exact. Real engines (Flink, Kafka Streams, Spark) differ in defaults and details.

**Batch scope.** F28 owns batch (process yesterday's file at 2 am) vs stream (process each event as it arrives, results in seconds); a stream as an unbounded log (F14's log, referenced: partitions, offsets, consumer groups and at-least-once are not re-taught); stateless steps (filter, map) vs stateful steps (count per key, memory that must survive crashes); windows: **tumbling** (fixed, non-overlapping 1-min buckets), **sliding / hopping** (overlapping 2-min windows every 1 min) and **session** (gap-based) on a toy tap list; **event time vs processing time** and why counting by arrival puts taps in the wrong bucket; late events and **watermarks** at intuition level ("I believe I've now seen everything up to 10:01: close that window"); **allowed lateness** and what happens after it (dropped, or fixed later by a batch recount); **checkpoints** for recovery and why exactly-once *results* need checkpoint + replay from the saved offset + an idempotent (upsert) or transactional sink (named, intuition only); parallelism per partition and keying by user so one user's state lives on one worker (F14/F10 in one line); **backpressure** named with one toy. It does **not** re-teach Kafka basics, consumer groups, consumer lag or at-least-once delivery (F14), clocks, skew or NTP (F16: one line, "event time comes from the phone's clock, which can be off, see F16 and F17"), metric rollups or time-series storage (F23: referenced once), real-time analytics at scale, ad-click dedupe or lambda / kappa architecture (F29: named only), OLAP warehouses (F30), or Mastery depth (M19): Chandy–Lamport snapshots, barrier alignment, two-phase-commit sinks, `read_committed`, idle-partition watermark stalls, stream–table joins and CDC are named at most.

### Terms used (wrap the first use in `<Term>`; all 10 are in the glossary)

Batch processing · Stream processing · Stateful operator · Window · Event time · Processing time · Watermark · Allowed lateness · Checkpoint · Backpressure

"Unbounded", "stateless step", "filter", "map", "key", "tumbling window", "sliding (hopping) window", "session window", "gap", "late event", "first result", "correction", "final result", "sink", "append sink", "upsert", "idempotent sink", "transactional sink", "replay", "exactly-once results", "end of stream" and "state" are explained inline in plain words, not wrapped in `<Term>`, to keep distinct Terms at 10. "Log", "Offset", "Partition", "Consumer group", "Consumer lag" and "At-least-once delivery" (F14), "Idempotent" and "background worker" (F06), "hash(key) mod N" and "hot key" (F10), "clock skew" (F16), "client message id" (F17), "Idempotency key" and "cron expression" (F25), "Downsampling" (F23), "LSM tree" (F22) and "object storage" (F20) are earlier chapters' terms and are used unwrapped with a pointer. Two word clashes are called out in the text: (a) F14's **At-least-once delivery** is about messages; here card 8 says "exactly-once *results*" means the numbers in the output, not how often the code ran. (b) "Window" here is a time bucket; it has nothing to do with F01's TCP window, and card 4 never uses that sense.

### Toy setup (used across Learn and Play)

**TapIn**, a campus app: students tap their phone on the library door reader, the phone sends `{student, tapped_at}` to a Kafka topic keyed by student (F14), and a stream job counts **taps per minute** per student and in total. Times are written `mm:ss` after 10:00:00 where it helps (01:52 = 10:01:52). "Event time" = when the tap happened (the phone's stamp); "arrival" = when the job received it.

The 20 taps, listed by tap id (the sandbox replays them in **arrival** order):

| Tap | Student | Event time | Arrival | Delay | Note |
|---|---|---|---|---|---|
| 1 | ana | 10:00:05 | 10:00:06 | 1 s | |
| 2 | chen | 10:00:12 | 10:00:13 | 1 s | |
| 3 | chen | 10:00:20 | 10:00:22 | 2 s | |
| 4 | ana | 10:00:25 | 10:00:26 | 1 s | |
| 5 | ben | 10:00:30 | **10:03:00** | **150 s** | on the metro, no signal |
| 6 | chen | 10:00:50 | 10:00:52 | 2 s | |
| 7 | ana | 10:00:58 | 10:01:04 | 6 s | crosses a minute boundary |
| 8 | ana | 10:01:05 | 10:01:06 | 1 s | |
| 9 | chen | 10:01:15 | 10:01:16 | 1 s | |
| 10 | ana | 10:01:10 | **10:04:30** | **200 s** | phone in flight mode |
| 11 | ana | 10:01:40 | 10:01:41 | 1 s | |
| 12 | chen | 10:01:52 | **10:02:15** | **23 s** | weak Wi-Fi |
| 13 | ben | 10:02:05 | 10:02:06 | 1 s | |
| 14 | ana | 10:02:12 | 10:02:13 | 1 s | |
| 15 | chen | 10:02:30 | 10:02:31 | 1 s | |
| 16 | ben | 10:02:45 | 10:02:47 | 2 s | |
| 17 | ana | 10:02:57 | 10:03:03 | 6 s | crosses a minute boundary |
| 18 | chen | 10:03:10 | 10:03:11 | 1 s | |
| 19 | ben | 10:03:20 | 10:03:21 | 1 s | |
| 20 | ana | 10:04:15 | 10:04:16 | 1 s | |

Per student: ana **9** taps (1, 4, 7, 8, 10, 11, 14, 17, 20), ben **4** (5, 13, 16, 19), chen **7** (2, 3, 6, 9, 12, 15, 18). All 20 arrival times are distinct, so the replay order is unambiguous.

**True taps per minute** (by event time): 10:00–10:01 **7** (taps 1–7), 10:01–10:02 **5** (8–12), 10:02–10:03 **5** (13–17), 10:03–10:04 **2** (18, 19), 10:04–10:05 **1** (20). Total 20. A window `10:00–10:01` includes 10:00:00 and excludes 10:01:00.

---

## Tab 1: Learn

### Before You Start

1. From F14: a Kafka topic is a log split into partitions; a key picks the partition, each consumer keeps an offset (bookmark), and a crash before a commit means some messages are processed again.
2. From F25: a batch job is a job a scheduler runs at a time ("every day at 02:00") over everything that piled up since the last run.
3. CS basics: SQL `GROUP BY` counts rows per group; a hash map of key → count does the same in a loop, one row at a time.

### Everyday Analogy

A motorway toll counter reports cars per 5 minutes. Each car's ticket is stamped with the time it entered the motorway (event time), but the counter only sees it when it reaches the booth (processing time); a car stuck behind a breakdown arrives 8 minutes late, after the 10:00–10:05 total has already been sent. So the counter waits 2 extra minutes before closing each bucket, sends a corrected total if a straggler still turns up, and writes its running totals on a whiteboard every hour so a new attendant can carry on after a shift change. The analogy breaks down on speed and scale: a stream job does this for millions of events a second, across many booths at once.

### Why This Exists

**Problem.** A nightly batch job counts yesterday's library taps at 2 am, so "how busy is the library now?" is answered 16 hours late. Counting each tap when it arrives is fast, but taps arrive late and out of order, and a crashed counter forgets its totals.

**Fix.** Stream processing: read the log (F14) continuously, keep running counts per key in memory, group them into time windows by when each tap *happened*, wait a little for stragglers using a watermark, and save counts plus the log position together in regular checkpoints so a restart neither loses nor double-counts.

**When not to use it.** If a result can be an hour old (monthly reports, invoices, yesterday's totals), a batch job or a SQL `GROUP BY` is simpler, cheaper and easier to fix. At 10,000 users, a query every minute often does the job.

*(≈ 140 words.)*

### Follow One Request (StepTrace)

Toy setup: TapIn, tumbling 1-minute windows by event time, watermark = newest event time seen − 10 s, allowed lateness 2 min. Follow ben's tap 5, made on the metro.

| # | label | detail |
|---|---|---|
| 1 | Tap with no signal | Ben taps at **10:00:30** (event time). His phone has no signal, so it keeps the tap and retries. It reaches the topic at **10:03:00**: **150 s** late. |
| 2 | Window already sent | The job sent "10:00–10:01: **6** taps" at 10:01:16, when the watermark passed 10:01:00 (newest event time 10:01:15 − 10 s = 10:01:05). Ben's tap wasn't in it. |
| 3 | Check the watermark | Now the newest event time seen is 10:02:45, so the watermark is **10:02:35**. The 10:00–10:01 window ended at 10:01:00, so this tap is **late**. |
| 4 | Within allowed lateness | The window is kept until the watermark passes 10:01:00 + 2 min = **10:03:00**. 10:02:35 is earlier, so the tap is added and a corrected result goes out: **7** taps. With 30 s of lateness the window would have closed at 10:01:30 and the tap would be **dropped**. |
| 5 | Checkpoint | At 10:04:00 the job saves its open counters (**7** right now, one per student per open window: 10:01 ×2, 10:02 ×3, 10:03 ×2) and its offset in each partition. If it crashes, it restarts from that saved point instead of from zero. |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **Batch vs stream**
   - *definition:* <Term def="Running a job over a finished, bounded set of data, such as yesterday's file, at a set time (say 02:00); results arrive hours after the events.">Batch processing</Term> runs over a finished pile of data at a set time. <Term def="Running a job continuously over an unbounded stream of events, updating results as each event arrives, so answers come seconds after the events.">Stream processing</Term> reads an unbounded log (F14's log, with no last line) and updates results as each event arrives.
   - *example:* Tap 1 happens at 10:00:05. A batch job at 02:00 the next night reports it about **16 h** later (15 h 59 min 55 s). The stream job reports it at 10:01:16 with the 10:00–10:01 count: **71 s** later.
   - *gotcha:* Batch is easier to get right: the data is complete when the job starts, and a bug fix is "run it again". A stream job never sees "all the data", so every result is "as far as I know so far". Many teams run both: a stream for now, a nightly batch to correct the history (F29 names this pattern).

2. **Stateless vs stateful steps**
   - *definition:* A stateless step looks at one event at a time and needs no memory: a filter (drop test taps) or a map (turn a door id into a building name). A <Term def="A step in a stream job that remembers something between events, such as a running count per student; that memory (its state) must be saved so a crash doesn't lose it.">stateful operator</Term> remembers something between events, such as a count per student.
   - *example:* Filter out the 2 taps from a test door: 20 in, **18** out, and a restart can begin on any event. Count per student after all 20 taps: a small hash map, `{ana: 9, ben: 4, chen: 7}`. Lose the map and the counts restart at 0.
   - *gotcha:* The state is the hard part. It lives in RAM (or on local disk) on one worker, it grows with the number of keys, and it must survive crashes (card 8). A stateless job can simply be restarted; a stateful one must be restored.

3. **Keys, parallelism and backpressure**
   - *definition:* A stream job runs one worker per partition (F14), and the topic's key decides which partition, and so which worker, sees an event (F10's `hash(key) mod N`). Key by whatever the state is about, so one student's counter lives on one worker. <Term def="When a slow step (often the sink) makes the steps before it slow down and read less, so unprocessed events wait in the log as lag instead of piling up in memory.">Backpressure</Term> is what happens when a later step is slower: earlier steps slow down too.
   - *example:* 3 partitions keyed by student: ana → P0, ben → P1, chen → P2. All **9** of ana's taps reach worker 0, which alone holds her count. Sent round-robin instead, her taps split about 3 / 3 / 3 over three workers and no worker knows she tapped 9 times. Backpressure: the job could produce 80 results/s but the database sink accepts 50/s, so the job reads only 50/s and the other **30/s** wait in Kafka as consumer lag (F14): **1,800** after a minute, safe on disk, not in RAM.
   - *gotcha:* A key that gets far more events than others (one door, one celebrity: F10's hot key) pins one worker however many you add. And backpressure only buys time: if the sink is slower on average, lag grows until retention deletes unread events (F14).

4. **Windows: tumbling, sliding, session**
   - *definition:* A <Term def="A time bucket a stream job groups events into before counting them, such as 10:00–10:01; tumbling windows don't overlap, sliding ones do, and session windows end after a gap with no events.">window</Term> is a time bucket. Tumbling windows are fixed and don't overlap (10:00–10:01, 10:01–10:02). Sliding (or hopping) windows overlap: 2 minutes long, starting every 1 minute, so each tap lands in **2**. Session windows are per key and end after a gap with no events (here 30 s).
   - *example:* Tumbling, by event time: **7, 5, 5, 2, 1** (20 in all). Sliding 2 min every 1 min: 09:59–10:01 **7**, 10:00–10:02 **12**, 10:01–10:03 **10**, 10:02–10:04 **7**, 10:03–10:05 **3**, 10:04–10:06 **1**: **40** in all, each tap counted twice. Session, 30 s gap, ana's first five taps (10:00:05, :25, :58, 10:01:05, :10): **{:05, :25}** then a 33 s gap, then **{:58, 1:05, 1:10}**: 2 visits.
   - *gotcha:* Pick the window by the question. "Taps per minute" is tumbling; "taps in the last 2 minutes, updated every minute" is sliding (and costs 2 counters per tap); "how long was each visit?" is a session, whose end you only know once the gap has passed.

5. **Event time vs processing time**
   - *definition:* <Term def="When the event actually happened, as stamped by the device that made it (the phone's tapped_at); the right time to put an event in a window.">Event time</Term> is when the tap happened. <Term def="When the stream job happens to receive or handle the event; it depends on network delays, outages and restarts, not on when the event happened.">Processing time</Term> is when the job sees it. Counting by processing time is simpler and never waits, but every delay moves taps into the wrong window.
   - *example:* By arrival minute: **5, 4, 5, 4, 2** instead of 7, 5, 5, 2, 1. **5** of 20 taps land in the wrong minute (taps 5, 7, 10, 12, 17). Only 10:02–10:03 shows the right count, **5**, and by luck: it lost tap 17 to 10:03 and gained tap 12 from 10:01.
   - *gotcha:* Event time comes from the phone's clock, which can be off by seconds or minutes (F16, F17). It is still the better default: a wrong clock misplaces one phone's taps, while processing time misplaces every delayed tap, and a replay after a crash puts all replayed events into "now" (Play, mission 2).

6. **Watermarks and late events**
   - *definition:* A <Term def="The stream job's running estimate that 'I have now seen every event up to time T', usually the newest event time seen minus a fixed delay; when it passes a window's end, the window's first result is sent.">watermark</Term> is the job saying "I believe I've now seen everything up to time T, so I can close windows that end before T". The simplest rule: newest event time seen − a fixed delay (10 s here). An event whose window has already closed is a late event.
   - *example:* Tap 9 arrives at 10:01:16 with event time 10:01:15 → watermark **10:01:05** ≥ 10:01:00, so 10:00–10:01 is sent with **6** (ben's metro tap isn't in yet). Tap 12 (event time 10:01:52) arrives at 10:02:15, when the watermark is 10:02:02: its window 10:01–10:02 closed **2 s** earlier, so it is late.
   - *gotcha:* The delay is a bet. Too short (0 s) and normal 6 s delays become late events; too long (10 min) and every result waits 10 min. A watermark is a guess, not a guarantee: tap 10 shows up 200 s late whatever you pick.

7. **Allowed lateness: corrections, then drop**
   - *definition:* <Term def="How long after a window's watermark has passed its end the job keeps the window's count so a late event can still be added and a corrected result sent; events later than that are dropped.">Allowed lateness</Term> keeps a window's count for a while after its first result, so a late event can still be added and a corrected result sent. After that the count is thrown away and later events are dropped (or saved to one side for a batch recount).
   - *example:* Lateness 0 s: **3** taps dropped (5, 10, 12), results final **10 s** after each minute ends, at most **3** counters held. 30 s: **2** dropped, tap 12 added as a correction, final after **40 s**, **5** counters. 2 min: **1** dropped (tap 10, 200 s late), taps 5 and 12 added, final after **130 s**, **8** counters.
   - *gotcha:* Lateness costs memory and finality: every extra minute keeps another minute of counters per key, and readers must accept that a number can still change. Events later than any sensible lateness (tap 10) need a separate fix: send them to one side and let a nightly batch job recount the history.

8. **Checkpoints and exactly-once results**
   - *definition:* A <Term def="A saved copy of a stream job's state (its counters) together with its offset in every partition, taken every few seconds or minutes; after a crash the job restores both and replays the log from that offset.">checkpoint</Term> saves the job's counters **and** its offset in every partition together. After a crash the job restores both and replays the log from that offset (F14), so every event is counted once in the state. The output is right only if the sink also ignores repeats: an upsert ("set 10:01 to 4", keyed by student and window) or a transactional sink (writes become visible only with the next checkpoint, M19).
   - *example:* Crash at 10:02:50. No checkpoint: the only safe restart is offset 0, so all **14** taps are replayed and the **10** taps already reported are reported again: the 10:00 minute shows **13**. Checkpoint at 10:02:00: replay **5** taps; an append sink receives the 10:01 rows sent since then a second time (**4** taps double-counted, 10:01 shows **8**); an upsert sink overwrites them with the same values: **0** double-counted.
   - *gotcha:* "Exactly-once" here means the *numbers* come out as if each event counted once; the code still ran twice. Anything else the job did between checkpoint and crash, like sending an email, happens again unless it carries an idempotency key (F25). Checkpointing more often shrinks the replay but writes the state more often.

### Common Beginner Myths

- **Myth: "Counting by arrival time is fine; the delays even out."** In the toy, **5** of 20 taps land in the wrong minute and only 1 of 5 minutes is right, by luck. After a crash it gets worse: a replay under processing time puts **14** taps into 10:02–10:03, whose true count is 5.
- **Myth: "Stream results are final the moment they appear."** The first result appears once the watermark passes the window (10 s after the minute here); corrections can follow for as long as the allowed lateness (2 min). And a tap later than that (200 s) is never in the live number at all.
- **Myth: "A longer allowed lateness is free safety."** It keeps more counters (3 → 8 in the toy, and per key in production), and every result can change for longer (final after 130 s instead of 10 s). It still drops anything later than it.
- **Myth: "Turn on checkpoints and you get exactly-once results."** A checkpoint makes the *state* right after a replay. An append-only sink still receives the rows sent since the checkpoint twice (**4** taps double-counted in the toy); the sink must upsert by key and window, or commit together with the checkpoint.

---

## Tab 2: Play

### Concept: "Taps per minute, by which clock?"

You choose the window type, which clock decides a tap's window, how long the job keeps windows open for late taps, and whether the job crashes at 10:02:50 and how it recovers. The sandbox replays the same 20 taps every time and shows each window's counted total next to its true total.

The sandbox (plain divs + SVG) shows:
- **Timeline:** a horizontal axis 10:00–10:05 with one dot per tap on an *event time* row and its arrival on an *arrival* row, joined by a thin line (long lines = late taps; taps 5, 10, 12 drawn `amber`). Window boundaries are vertical dashed lines. Under Processing time, dots are grouped by the arrival row; under Event time, by the event-time row. A dropped tap is a hollow `rose` dot; a tap added as a correction gets an `amber` ring.
- **Watermark marker** (Event time only): a `sky` line on the event-time row labelled `watermark = newest − 10 s`, shown at its final position; hovering a tap shows the watermark at its arrival.
- **Window table:** one row per window: `Window · True · Counted · Sent at (first result) · Corrections`. Counted equals True → `emerald`; differs → `rose` with the difference (`+6`, `−1`).
- **Crash strip** (when a crash option is on): `crash 10:02:50 → restore {from} → replay {replayed} taps`, with re-sent rows marked `rose` in the table.
- **Metrics row** (6, below) and **Events** (one line per notable thing, saying what happened and why).

One idea: **count by event time, wait a little with a watermark, keep windows open as long as late taps matter, and checkpoint state + offset together with an upsert sink so a crash changes nothing.**

### Fixed workload (stated in the sandbox description; all indicative)

- The 20 taps in the Toy setup table, processed in **arrival** order. Keyed by student; counters are per (student, window); the table shows totals over students.
- Windows aligned to whole minutes. Tumbling = 60 s. Sliding = 120 s long, starting every 60 s (each tap belongs to 2 windows).
- Watermark (Event time only) = newest event time seen so far − **10 s**; it only moves when a tap arrives.
- Processing time = arrival time; the job's clock closes a processing-time window exactly at its end, before handling a tap arriving at that same second.
- Checkpoints every **60 s** at 10:01:00, 10:02:00, …; a checkpoint at the same second as an arrival is taken first.
- Crash at **10:02:50**; the restart is instant. Replayed taps are handled at 10:02:50, so under Processing time they count as arriving at 10:02:50.
- At **10:05:00** the run ends (the source signals "no more taps"): every window still open is sent as final.

### Controls (4)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Window | Segmented | `Tumbling 1 min` / `Sliding 2 min, every 1 min` | `Tumbling 1 min` | Fixed one-minute buckets, or overlapping two-minute buckets so each tap counts in two. |
| Time basis | Segmented | `Processing time` / `Event time` | `Event time` | Put each tap in the window of when the job received it, or of when the student tapped. |
| Allowed lateness | Segmented | `0 s` / `30 s` / `2 min` | `30 s` | How long a window stays open for late taps after its first result is sent. |
| Crash at 10:02:50 | Segmented | `No crash` / `No checkpoint` / `Checkpoint + append` / `Checkpoint + upsert` | `No crash` | Whether the job crashes, whether it saved a checkpoint, and whether the sink adds rows or overwrites them. |

Under `Processing time`, the Allowed lateness `ControlField` `value` reads `not used: processing time never waits`; the stored value is kept.

### Model (pure `simulate()`, no randomness)

Constants (all **indicative**):

```
TAPS        = the 20 rows of the Toy setup table   // {id, user, et, at} in seconds after 10:00:00
WM_DELAY    = 10        // s: watermark = newest event time − 10 s
CKPT_EVERY  = 60        // s: checkpoints at 60, 120, 180, …
CRASH_AT    = 170       // s: 10:02:50; restart is instant
END_AT      = 300       // s: 10:05:00, end of stream
LATENESS    = { '0': 0, '30': 30, '120': 120 }      // s
```

Derived inputs:

```
win    = 'sliding' if chosen else 'tumbling'
pt     = basis == 'processing'
L      = pt ? 0 : LATENESS[lateness] ?? 30
D      = pt ? 0 : WM_DELAY
crash  = one of 'none' | 'noCkpt' | 'ckptAppend' | 'ckptUpsert'  (else 'none')
upsert = crash == 'ckptUpsert'
windowsOf(t): s = floor(t / 60) × 60
              tumbling → [ [s, s + 60) ];  sliding → [ [s − 60, s + 60), [s, s + 120) ]
```

**1. Replay loop.** Moments in time order: every arrival, every checkpoint, the crash (if any). A checkpoint at the same second as an arrival goes first.

```
state = map (user, window) → { count, sent, written }; wm = −∞; maxEt = −∞; offset = 0
on each moment at time t:
  if pt: wm = t; fireAndPurge(t)                       // the job's clock closes windows
  checkpoint: snapshot = copy(state, wm, maxEt, offset)
  tap e:
    ts = pt ? (replaying ? CRASH_AT : e.at) : e.et
    for each window w in windowsOf(ts):
      if w.end + L ≤ wm:   drop e from w                // too late: window already thrown away
      else: counter(user, w).count += 1
            if w.end ≤ wm: correction → emit(w)         // late but allowed: send a corrected result
    offset += 1
    if not pt: maxEt = max(maxEt, e.et); wm = maxEt − D; fireAndPurge(t)
  crash (t = CRASH_AT):
    noCkpt: state = {}, wm = maxEt = −∞, offset = 0     // nothing saved: re-read from the start
    ckpt*:  restore snapshot taken at 10:02:00
    replay taps[offset .. all arrived before CRASH_AT] at t = CRASH_AT, as above
end of stream (END_AT): wm = +∞; fireAndPurge

fireAndPurge(t): every counter with w.end ≤ wm and not yet sent → emit (first result)
                 every sent counter with w.end + L ≤ wm → delete (final)
emit(c): append sink → write row (c.count − c.written);  upsert sink → write c.count keyed (user, w)
         c.written = c.count; c.sent = true
```

**2. Outputs.**

```
counted[w] = Σ over users of (append: sum of rows for (user, w); upsert: last row for (user, w))
true[w]    = taps whose event time is in w                       // fixed; tumbling 7,5,5,2,1
right      = windows with counted == true, of all windows with true > 0 or counted > 0
wrongWin   = pt ? taps with windowsOf(at) ≠ windowsOf(et) : 0    // 5 under pt: taps 5, 7, 10, 12, 17
dropped    = taps dropped from at least one window
corrected  = taps added to at least one window after its first result
finalAfter = pt ? 0 : D + L                                      // s after a window's end
peakState  = largest number of live counters after any moment
doubled    = Σ counted − Σ counted of the same settings with crash = none
replayed   = taps re-processed after the crash (noCkpt: all 14 arrived before 10:02:50; ckpt: 5 since 10:02:00)
```

**Clamps and guards:**
- Every input comes from a fixed list; unknown values fall back to the defaults. There are no divisions; every output is a count of a fixed 20-tap list, so the largest values are bounded: `Σ counted` ≤ 20 × 2 × 2 = 80, `peakState` ≤ 20 × 2 = 40, `doubled` ≤ 40.
- Every displayed number still passes `finite()`. Times show as `10:mm:ss`; durations as `{s} s` (`130 s`, with `· 2 min 10 s` when ≥ 60 s); counts as plain integers; differences with a sign (`+6`, `−1`).
- No saturation in this sandbox: the unbounded thing in a real stream is state, and allowed lateness is what bounds it. The State metric hint says so.
- With `No crash`, the sink type doesn't matter (append and upsert give the same totals); the crash metric reads `off`.
- Under `Processing time` the Late taps metric reads `not used: nothing is ever late, only misplaced`.

### Metrics row (6)

| Metric | Value | Tone |
|---|---|---|
| Windows right | `{right} of {N}` with hint "counted total equals the true event-time total" | ok N of N, warn ≥ half, bad below |
| Taps in the wrong window | `{wrongWin} of 20` (Processing time) or `0 · placed by event time` | ok 0, bad > 0 |
| Late taps | `{dropped} dropped · {corrected} added late` or the processing-time label | ok 0 dropped, warn 1, bad ≥ 2 |
| Result final after | `{finalAfter} s after each window ends` with hint "first result after {D} s, corrections for {L} s more" | ok ≤ 10 s, warn ≤ 60 s, neutral above |
| Double-counted after crash | `off`, or `{doubled} · {replayed} taps replayed` | ok 0, bad > 0 |
| State held (peak) | `{peakState} counters` with hint "one per student per open window; allowed lateness keeps windows open longer" | neutral |

### Presets (3)

Each sets all four controls.

| Name | Window | Time basis | Allowed lateness | Crash |
|---|---|---|---|---|
| Count by arrival time | Tumbling 1 min | Processing time | 0 s (unused) | No crash |
| Wait for stragglers | Tumbling 1 min | Event time | 2 min | No crash |
| Crash with no checkpoint | Tumbling 1 min | Event time | 2 min | No checkpoint |

**1. Count by arrival time** (Processing time: windows by arrival minute)

| Window | True | Counted | Taps counted (by arrival) | Sent at |
|---|---|---|---|---|
| 10:00–10:01 | 7 | **5** (−2) | 1, 2, 3, 4, 6 | 10:01:00 |
| 10:01–10:02 | 5 | **4** (−1) | 7, 8, 9, 11 | 10:02:00 |
| 10:02–10:03 | 5 | **5** | 12, 13, 14, 15, 16 | 10:03:00 |
| 10:03–10:04 | 2 | **4** (+2) | 5, 17, 18, 19 | 10:04:00 |
| 10:04–10:05 | 1 | **2** (+1) | 10, 20 | 10:05:00 |

| Metric | Arithmetic | Value |
|---|---|---|
| Windows right | only 10:02 (5 = 5, but tap 12 in and tap 17 out) | **1 of 5** (bad) |
| Wrong window | taps 5 (00:30 → 03:00), 7 (00:58 → 01:04), 10 (01:10 → 04:30), 12 (01:52 → 02:15), 17 (02:57 → 03:03) | **5 of 20** (bad) |
| Late taps | | **not used: nothing is ever late, only misplaced** |
| Result final after | pt | **0 s after each window ends** (ok) |
| Double-counted | | **off** |
| State held | at most 3 students in one minute | **3 counters** |

**2. Wait for stragglers** (Event time, watermark − 10 s, lateness 2 min)

Watermark walk (newest event time − 10 s, at each arrival): 01:16 → 01:05 sends 10:00–10:01 = **6**; 02:13 → 02:02 sends 10:01–10:02 = **3** (taps 8, 9, 11); 02:15 tap 12 late (window end 02:00 ≤ 02:02; 02:00 + 2:00 = 04:00 > 02:02) → corrected **4**; 03:00 tap 5 late (end 01:00 ≤ wm 02:35; 01:00 + 2:00 = 03:00 > 02:35) → corrected **7**; 03:11 → 03:00 sends 10:02–10:03 = **5**; 04:16 → 04:05 sends 10:03–10:04 = **2**; 04:30 tap 10: end 02:00 + 2:00 = 04:00 ≤ wm 04:05 → **dropped**; 05:00 end of stream sends 10:04–10:05 = **1**.

| Window | True | Counted | First result | Corrections |
|---|---|---|---|---|
| 10:00–10:01 | 7 | **7** | 6 at 10:01:16 | +1 (tap 5) at 10:03:00 |
| 10:01–10:02 | 5 | **4** (−1) | 3 at 10:02:13 | +1 (tap 12) at 10:02:15; tap 10 dropped at 10:04:30 |
| 10:02–10:03 | 5 | **5** | 5 at 10:03:11 | |
| 10:03–10:04 | 2 | **2** | 2 at 10:04:16 | |
| 10:04–10:05 | 1 | **1** | 1 at 10:05:00 (end) | |

| Metric | Arithmetic | Value |
|---|---|---|
| Windows right | all but 10:01 | **4 of 5** (warn) |
| Wrong window | event time | **0 · placed by event time** (ok) |
| Late taps | dropped: 10; added late: 12, 5 | **1 dropped · 2 added late** (warn) |
| Result final after | 10 + 120 | **130 s after each window ends** |
| Double-counted | | **off** |
| State held | at 10:03:00: 10:00 window (ana, chen, ben) 3 + 10:01 (ana, chen) 2 + 10:02 (ben, ana, chen) 3 | **8 counters** |

**3. Crash with no checkpoint** (as preset 2, crash at 10:02:50, re-read from offset 0, append sink)

Before the crash the sink received: 10:00 = 6 (3 ana + 3 chen) at 10:01:16; 10:01 = 3 at 10:02:13; 10:01 +1 at 10:02:15: **10** taps' worth of rows. The 14 taps that arrived before 10:02:50 (all but 5, 17, 18, 19, 20, 10) are replayed in the same order, the watermark rebuilds the same way, and those same rows are sent again.

| Window | True | Counted | Why |
|---|---|---|---|
| 10:00–10:01 | 7 | **13** (+6) | 6 + 6 again + 1 (tap 5 after the restart) |
| 10:01–10:02 | 5 | **8** (+3) | (3 + 1) twice; tap 10 still dropped |
| 10:02–10:03 | 5 | **5** | first sent at 10:03:11, after the crash |
| 10:03–10:04 | 2 | **2** | |
| 10:04–10:05 | 1 | **1** | |

| Metric | Arithmetic | Value |
|---|---|---|
| Windows right | 10:02, 10:03, 10:04 | **3 of 5** (warn) |
| Late taps | as preset 2 | **1 dropped · 2 added late** |
| Result final after | | **130 s after each window ends** |
| Double-counted | Σ counted 29 − 19 | **10 · 14 taps replayed** (bad) |
| State held | | **8 counters** |

Default state (no preset): Tumbling, Event time, 30 s, No crash → counted **6, 4, 5, 2, 1** vs 7, 5, 5, 2, 1: **3 of 5** right (warn); taps 5 and 10 are dropped (the 10:00 window is thrown away once the watermark passes 01:30, long before tap 5 arrives at 03:00; the 10:01 window once it passes 02:30, before tap 10 arrives at 04:30) and tap 12 is added late (02:00 + 0:30 > wm 02:02) → **2 dropped · 1 added late** (bad); final after **40 s**; **5 counters** peak (at 10:02:31: 10:01 ana, chen + 10:02 ben, ana, chen); crash **off**.

### Try This in 60 Seconds (3 missions)

1. Load **Count by arrival time**: **5 of 20** taps in the wrong minute, **1 of 5** windows right. Switch Time basis to `Event time` (lateness 0 s): **0** misplaced, **3 of 5** right, but **3** taps dropped as late. Set lateness to `30 s`: **2** dropped, tap 12 added late, state 3 → **5**. Set `2 min`: **1** dropped, **4 of 5** right, but results are final only after **130 s** and state is **8** counters.
2. Load **Crash with no checkpoint**: 10:00 shows **13** (true 7), **10** double-counted, **14** replayed. Pick `Checkpoint + append`: replay **5**, 10:00 back to **7**, but 10:01 shows **8**: **4** double-counted. Pick `Checkpoint + upsert`: **0**, the same table as Wait for stragglers. Finally pick `No checkpoint` and Time basis `Processing time`: 10:02–10:03 jumps to **14**: every replayed tap is stamped 10:02:50.
3. Load **Wait for stragglers**, then set Window to `Sliding 2 min, every 1 min`: 6 windows, each tap counted twice, **5 of 6** right. Tap 10 (10:01:10) is too late for 10:00–10:02 (shows **11** of 12) but still in time for 10:01–10:03 (**10** of 10), because that window ends a minute later. State grows **8 → 12** counters. Switch to `Processing time`: **0 of 6** right.

Arithmetic for the missions: (1) lateness 0: window gone as soon as sent: tap 12 (end 02:00 ≤ wm 02:02), tap 5 (end 01:00 ≤ 02:35), tap 10 (end 02:00 ≤ 04:05) all dropped; counted 6, 3, 5, 2, 1 → 10:02, 10:03, 10:04 right = 3 of 5; peak 3 counters. 30 s: tap 12 kept (02:00 + 0:30 = 02:30 > 02:02), tap 5 dropped (01:30 ≤ 02:35), tap 10 dropped (02:30 ≤ 04:05); counted 6, 4, 5, 2, 1. (2) Checkpoint at 10:02:00 holds the 9 taps that arrived by then (1, 2, 3, 4, 6, 7, 8, 9, 11); replay 13, 14, 12, 15, 16 = 5; rows sent between 10:02:00 and 10:02:50 = 10:01 "3" at 02:13 + "+1" at 02:15 = 4 → 10:01 = 4 + 4 = 8; Σ 23 − 19 = 4. Upsert rewrites (ana, 10:01) = 2, (chen, 10:01) = 1 then 2: unchanged. Processing time + no checkpoint: 10:02–10:03 = 14 replayed taps (the 5 that arrived in that minute, lost with the state, plus 9 from earlier minutes), so 5 → 14; double-counted 9 (Σ 29 − 20). (3) Sliding true: 7, 12, 10, 7, 3, 1 (Σ 40); counted 7, 11, 10, 7, 3, 1 (Σ 39). Tap 10's windows: 10:00–10:02 ends 02:00, +2:00 = 04:00 ≤ wm 04:05 → dropped; 10:01–10:03 ends 03:00, +2:00 = 05:00 > 04:05 → added late. Processing-time sliding counts 5, 9, 9, 9, 6, 2: none equal.

### Explain why (events, one line each)

- `pt`, always: "Taps are counted in the minute they **arrived**: {wrongWin} of 20 landed in a different minute from when they were tapped (taps {ids}), so {N − right} of {N} windows are off."
- `pt` and a window is right with different taps (10:02 in tumbling): "10:02–10:03 shows the right count, 5, by luck: it gained tap 12 from 10:01 and lost tap 17 to 10:03."
- `!pt`, per first result: "The watermark reached {wm} (newest event time {maxEt} − 10 s), so {window} was sent with {count} taps."
- `!pt`, per drop: "Tap {id} (tapped {et}, arrived {at}, {delay} s late) belongs to {window}, which was thrown away when the watermark passed {end + L}: dropped. A nightly batch recount would catch it."
- `!pt`, per correction: "Tap {id} arrived after {window} was sent, but within the allowed lateness ({L} s), so a corrected count of {count} was sent."
- `!pt` and `L = 120`: "Keeping windows open 2 extra minutes saves {corrected} late taps but holds up to {peakState} counters and makes every result final only {finalAfter} s after its minute ends."
- `!pt` and `L = 0`: "With no allowed lateness, each window is final the moment it is sent: fast and small ({peakState} counters), but {dropped} late taps are lost."
- `sliding`: "Each tap belongs to 2 overlapping windows, so the job keeps about twice the counters ({peakState}) and a late tap can miss one window but make the next."
- `noCkpt`: "The job saved nothing, so it re-read all {replayed} taps from offset 0. Its counts are rebuilt correctly, but the append sink receives the {doubled} taps already reported a second time."
- `ckptAppend`: "Restored the 10:02:00 checkpoint (counters + offsets) and replayed {replayed} taps. The state is right, but rows sent between 10:02:00 and the crash were appended again: {doubled} taps double-counted."
- `ckptUpsert`: "Restored the 10:02:00 checkpoint and replayed {replayed} taps; the sink overwrote each (student, window) row with the same count, so nothing is double-counted: checkpoint + replay from the saved offset + an idempotent sink."
- `pt` and crash ≠ none: "Replayed taps are handled at 10:02:50, so under processing time they all land in {windows containing 10:02:50}: another reason to count by event time." (When `ckpt*` and no window ended between 10:02:00 and 10:02:50: "No window closed between the checkpoint and the crash, so nothing was re-sent.")
- `!pt`, always: "10:04–10:05 is sent only at 10:05:00, when the stream ends: with no newer taps, the watermark can't move past it."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. Use batch when a result may be hours old (yesterday's totals, invoices, monthly reports); use a stream when someone acts on the answer within seconds or minutes.
2. Window by event time, set the watermark delay a little above the usual delay, size allowed lateness from how late your stragglers really are, and send anything later to one side for a batch recount.
3. Key by whatever the state is about, checkpoint state and offsets together, and make the sink upsert by key + window before you promise exactly-once results.

### Mainstream tools (indicative; from memory, not verified against sources)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| Apache Flink (oss; managed as Amazon Managed Service for Apache Flink, Confluent Cloud) | A stream-processing engine: keyed state, event-time windows, watermarks, allowed lateness, periodic checkpoints to object storage | Large state (kept in RocksDB, F22's LSM tree), exactly-once state, low latency | A cluster to run and tune; checkpoint size and interval, watermark settings and state growth need watching |
| Kafka Streams / ksqlDB (oss) | A Java library (and a SQL layer on top) that runs stream jobs inside your own app, reading and writing Kafka topics | No separate cluster; state backed up to Kafka topics; windows and grace periods (its name for allowed lateness) | Kafka-to-Kafka only; restoring big state after a crash can take minutes; parallelism capped by partitions (F14) |
| Spark Structured Streaming (oss; Databricks) | Spark's streaming mode: runs small batches every few seconds over a stream, with the same DataFrame / SQL code as batch | Teams that already use Spark for batch; one codebase for both | Latency is seconds rather than milliseconds (micro-batches); watermarks are per query and coarse |
| Google Cloud Dataflow (Apache Beam) (gcp) | Managed runner for Beam pipelines, whose model introduced event time, watermarks, triggers and allowed lateness as first-class ideas | Nothing to run, autoscaling; the same pipeline code for batch and streaming | Beam's trigger model is a lot to learn; exactly-once mode costs more (Dataflow also offers an at-least-once mode, indicative) |
| Materialize / RisingWave (managed and oss) | Streaming databases: you write SQL views (`GROUP BY` over a stream) and they keep the results up to date incrementally | Plain SQL instead of code; results you can query like a table | Less control over late data and state than Flink; best when the logic fits SQL |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-19-stream-processing`

| Plain-English intuition | Mastery term |
|---|---|
| "The ticket is stamped when the car entered, not when it reached the booth" | Event time vs processing time; bounded-out-of-orderness watermark |
| "Wait 2 extra minutes, then send a corrected total" | Allowed lateness and late-data side outputs; early, on-time and late results per consumer |
| "Write the running totals on the whiteboard every hour" | Periodic checkpoints (barrier snapshots, Chandy–Lamport); state backend; recovery = restore + replay |
| "Recounting the same cars must not change the total" | Effectively-once via deterministic upserts keyed by (key, window); exactly-once via transactional (two-phase-commit) sinks and `read_committed` readers |
| "Each lane's cars go to the same counter" | Keyed state partitioned by key; parallelism bounded by source partitions |
| "The queue at the booth backs up onto the motorway" | Backpressure: bounded buffers inside the job, consumer lag at the log boundary; with CDC, retained WAL on the source database |

What changes at massive scale (`changes`, exactly 3):

1. Watermarks are tracked per partition and the slowest one wins, so one idle or lagging partition holds back every window; jobs add idleness timeouts and route data later than allowed lateness to a side output that a batch job reconciles.
2. Exactly-once becomes a priced choice: a transactional sink makes output visible only when a checkpoint commits (up to one checkpoint interval of extra delay), so many teams run at-least-once with idempotent upserts and event-id dedup instead.
3. State reaches gigabytes or terabytes per job, kept on local disk and checkpointed incrementally to object storage (F20); recovery time = download the state + replay since the checkpoint, and it is planned like any other outage budget.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f28-stream-processing-101-`)

**`f28-stream-processing-101-q1` (scenario).** TapIn counts library taps per minute by when the server receives them. Campus Wi-Fi goes down from 10:00 to 10:05; phones keep their taps and upload all **300** at 10:05:30. The dashboard shows 0 taps for 10:00–10:05 and **300** for 10:05–10:06. What is the best fix?
- A. Add more stream workers so the 300 taps are processed faster.
- B. Count each tap in the window of its own `tapped_at` (event time), with a watermark and enough allowed lateness to cover outages you want to fix live. **(correct)**
- C. Drop any tap that arrives more than 60 s after it was made, so spikes can't happen.
- D. Switch to 5-minute windows so the spike is spread over a longer bucket.
- *Hint:* Which clock put the taps into 10:05–10:06: the student's, or the server's?
- *Explanation:* The taps happened during 10:00–10:05; only their arrival was late. Counting by event time puts each back in its own minute, and allowed lateness keeps those windows open long enough to send corrected counts (B); an outage longer than that goes to a batch recount. More workers (A) process them sooner but still by arrival time, so the spike stays. Dropping late taps (C) hides the spike by throwing away 300 real taps: the dashboard would still say 0 for 10:00–10:05. Bigger windows (D) only blur the problem: 10:05–10:10 would hold 300 taps from 10:00–10:05.

**`f28-stream-processing-101-q2` (scenario).** Your taps arrive like this: **99%** within 5 s, **0.9%** within 2 minutes (phones in lifts), **0.1%** hours later (phones switched off). The live dashboard wants a number within about 15 s of each minute; the monthly report must be complete. What do you set?
- A. Watermark delay 3 hours, so every tap is in before any window closes.
- B. Watermark delay 10 s for a fast first result, allowed lateness 2 min to send corrections, and a nightly batch recount for the 0.1% that arrive later. **(correct)**
- C. Watermark delay 0 s and allowed lateness 0 s: late taps are rare enough to ignore.
- D. Processing time for the dashboard and event time for the report, both from the same stream job.
- *Hint:* Which setting decides when the *first* result appears, and which decides how long it can still be *corrected*?
- *Explanation:* The watermark delay sets the first result (10 s covers the 99%), allowed lateness sets how long corrections flow (2 min covers 99.9%), and the batch job fixes history for the rest, so the monthly report is complete (B). A 3-hour watermark (A) makes the dashboard 3 hours late and holds 3 hours of counters per key. Zero and zero (C) drops normal 1–5 s stragglers too: well over 1% of taps, every minute. D gives the dashboard wrong buckets (Myth 1) and still doesn't say what happens to taps hours late.

**`f28-stream-processing-101-q3` (scenario).** A stream job checkpoints every **60 s** and, after each window, appends a row `(door, minute, +count)` to a table that the dashboard sums. After a crash, some minutes show more taps than the door sensor's own log. What is the best fix?
- A. Checkpoint every 5 s instead of every 60 s.
- B. Write `(door, minute) → count` as an upsert, so re-sending a window after a replay overwrites the row with the same number. **(correct)**
- C. Turn checkpoints off and re-read the topic from the start after every crash.
- D. Commit offsets before processing each tap so nothing is ever processed twice.
- *Hint:* After restoring the checkpoint, the job replays the taps since then and sends their windows again. What does the table do with a row it has already seen?
- *Explanation:* Replay from the saved offset makes the job's counts right, but rows sent between the checkpoint and the crash are sent again, and an append table adds them twice; an upsert keyed by (door, minute) makes the repeat harmless (B), which is the third leg of exactly-once results. Checkpointing more often (A) shrinks the duplicates (from up to 60 s of rows to 5 s) but never to zero, and costs more state writes. Re-reading from the start (C) re-sends *everything*, the toy's 10 double-counted taps instead of 4. Committing before processing (D) is F14's at-most-once: a crash then loses taps instead of repeating them.

**`f28-stream-processing-101-q4` (scenario).** A job tracks "students in the library now": each door event sets that student's state to `in` or `out`, and the job sums the `in`s. Events are spread **round-robin** over 4 workers. Some students are counted as inside for hours after they left. Why, and what is the best fix?
- A. One worker is overloaded; add 4 more workers.
- B. A student's `in` and `out` land on different workers, so each worker holds a different half of their state; key the topic by `student_id` so every event for a student reaches the one worker that holds their state. **(correct)**
- C. Keep all students' state in one shared database row per student, locked on every event, and keep round-robin.
- D. Use 1-minute tumbling windows so each student's state resets every minute.
- *Hint:* Which worker sees ana's `out` event, and which one remembers her `in`?
- *Explanation:* With round-robin, worker 1 can hold ana's `in` while her `out` goes to worker 3, which never saw her come in, so worker 1 still counts her (B). Keying by `student_id` sends all her events to one partition and one worker (F14, F10), so her state lives in one place and is checkpointed with that partition's offset. More workers (A) only spreads the split wider. A locked shared row (C) works, but every event becomes a database round trip and lock, which is exactly the cost keyed local state avoids. A 1-minute window (D) forgets who is inside every minute: occupancy needs state that lasts as long as the visit.

### Mini-design prompt (`defend`-style, id `f28-stream-processing-101-design`)

**Prompt.** "TapIn" shows two live numbers on the library screen and in the campus app: **students in the library right now** and **taps per minute** at each door. It has **10,000** students today and plans for **1,000,000** (all campuses). Events come from door sensors (`in` / `out`) and from phone taps. Choose the processing approach, window types, time basis and watermark delay, allowed lateness and what happens to later events, the key, checkpoint interval, number of workers and partitions, and the sink. Compute event rates, state size, checkpoint cost, replay after a crash and how late each number is. Show the arithmetic.

**Numbers (indicative).** **20** events per student per day (door events + taps), **200 B** each. Peak = 10× the daily average (F08). Lateness profile: **99%** within 5 s, **0.9%** within 2 min, **0.1%** hours later. **20** doors; the main door gets **40%** of taps. Per-student state: **50 B** (`student_id`, `in`/`out`, event time of the last change). One worker handles **2,000** events/s; run it at ≤ 70%. Recovery: a worker restart takes about **30 s**.

**Walkthrough answer.**
1. **Rates.** Today: 10,000 × 20 = **200,000** events/day ÷ 86,400 = 2.3/s, peak ≈ **23/s**, 40 MB/day. At 1,000,000: **20,000,000**/day = 231.5/s, peak ≈ **2,315/s**, 4 GB/day.
2. **Batch or stream.** "Right now" and "per minute" are acted on within a minute, so a stream for the live numbers. Today, a single small job (or even a SQL query every minute) is enough; the design below is what 1M needs. Yesterday's totals and the monthly report stay a nightly batch job (F25) over the same log.
3. **Windows.** Taps per minute per door: **tumbling 1-min** windows keyed by `door_id`. "In the library now" is **not** a window: per-student state that lasts the whole visit (a window would forget students every minute, q4). Visit length, if wanted later: **session** windows per student with a 30-min gap.
4. **Time basis and watermark.** **Event time** (`tapped_at` / sensor time). Watermark delay **10 s** (above the 5 s that covers 99%): the first per-minute count appears 10 s after each minute. Occupancy updates on each event; an older event for a student than the one already applied is ignored (compare event times), so a late `in` can't undo a newer `out`.
5. **Lateness.** Allowed lateness **2 min** (covers 99.9%): results final **130 s** after each minute. Later events: 0.1% × 20,000,000 = **20,000/day** at 1M (200/day today) go to a side table; the nightly batch recount fixes yesterday's per-minute history. Missed `out` events: mark a student `out` after 6 h without events (the library closes anyway).
6. **Keys and parallelism.** Occupancy keyed by `student_id` (one worker holds each student, F14/F10). Taps per minute keyed by `door_id`: the main door at peak is 0.4 × 2,315 = **926/s**, under one worker's 1,400/s budget (2,000 × 0.7), so the hot key fits. Workers: 2,315 ÷ 1,400 = 1.65 → **2** at 1M (1 today). Partitions: **8**, so the job can grow to 8 workers (16,000/s, about 7× peak) without re-keying (F14).
7. **State size.** Occupancy: 10,000 × 50 B = **0.5 MB** today; 1,000,000 × 50 B = **50 MB** at 1M. Taps per minute: 20 doors × about 4 open windows (1 current + 130 s of lateness ≈ 2.2 more, rounded up) = **80** counters: tiny.
8. **Checkpoints and crash cost.** Every **30 s**, to object storage (F20): 50 MB ÷ 30 s ≈ **1.7 MB/s** at 1M (every 10 s would be 5 MB/s). After a crash at 1M peak: up to 30 s since the checkpoint + 30 s restart = 60 s × 2,315 = **138,900** events to catch up; 2 workers do 4,000/s while 2,315/s keep arriving, so 1,685/s spare → 138,900 ÷ 1,685 ≈ **82 s** during which both numbers are behind (the backlog waits in Kafka as lag, F14).
9. **Sink and exactly-once results.** Upsert `(door, minute) → count` and `(partition) → students_in`; the screen sums the 8 partition rows. Checkpoint + replay from the saved offsets + upserts = a crash changes no number. Nothing else (no emails, no alerts) is sent from inside the job without an idempotency key (F25).
10. **Backpressure.** If the dashboard database slows, the job reads more slowly and the gap waits as Kafka lag; alert when lag passes about 1 minute of events (139,000 at 1M peak), long before retention matters.

**Self-check rubric.**
- You chose stream for the live numbers and kept batch for history and late corrections, with a reason, not a fashion.
- You picked window types by question (tumbling for per-minute, keyed state for occupancy, session for visits) and used event time with a stated watermark delay.
- You sized allowed lateness from the lateness profile, gave the first-result and final-result delays (10 s, 130 s), and said where events later than that go.
- You keyed state by student (and doors by `door_id`), checked the hot door against one worker's budget, and sized workers and partitions with headroom.
- You computed state size, checkpoint write rate and crash catch-up time, and made the sink idempotent with upserts.

### Glossary (10 terms; every `<Term>` used in the chapter appears here)

| Term | Plain-English definition |
|---|---|
| Batch processing | Running a job over a finished, bounded set of data, such as yesterday's file, at a set time (say 02:00); results arrive hours after the events. |
| Stream processing | Running a job continuously over an unbounded stream of events, updating results as each event arrives, so answers come seconds after the events. |
| Stateful operator | A step in a stream job that remembers something between events, such as a running count per student; that memory (its state) must be saved so a crash doesn't lose it. |
| Window | A time bucket a stream job groups events into before counting them, such as 10:00–10:01; tumbling windows don't overlap, sliding ones do, and session windows end after a gap with no events. |
| Event time | When the event actually happened, as stamped by the device that made it (the phone's `tapped_at`); the right time to put an event in a window. |
| Processing time | When the stream job happens to receive or handle the event; it depends on network delays, outages and restarts, not on when the event happened. |
| Watermark | The stream job's running estimate that "I have now seen every event up to time T", usually the newest event time seen minus a fixed delay; when it passes a window's end, the window's first result is sent. |
| Allowed lateness | How long after a window's watermark has passed its end the job keeps the window's count so a late event can still be added and a corrected result sent; events later than that are dropped. |
| Checkpoint | A saved copy of a stream job's state (its counters) together with its offset in every partition, taken every few seconds or minutes; after a crash the job restores both and replays the log from that offset. |
| Backpressure | When a slow step (often the sink) makes the steps before it slow down and read less, so unprocessed events wait in the log as lag instead of piling up in memory. |

---

## Open questions

1. **Session windows are taught, not simulated.** The brief suggested a third Window option (`session 30 s gap`). Prototyping it showed that under processing time every session boundary shifts by each tap's delay, so no session lines up with a true session and the window table stops being readable; late taps can also merge two already-sent sessions, which needs retract-and-replace output (M19 depth). Sessions are worked by hand in card 4 (ana's 2 visits) and used in the mini-design instead. Deliberate deviation, recorded here.
2. **Watermark delay is fixed at 10 s**, not a control, so the four controls can cover window, clock, lateness and crash. Card 6's gotcha and q2 teach the delay trade-off in words; a builder could swap the window control for a delay control if sliding windows prove less useful.
3. **Crash semantics are a stated simplification.** `No checkpoint` re-reads from offset 0 (the only place a job with no saved state can rebuild counts from). The other naive behaviour, resuming from F14's committed offset with empty counters, *loses* counts instead; it is named in card 8's spirit but not simulated. Restart is instant, and replayed taps get processing time 10:02:50, which is why processing time + checkpoint shows 0 double-counted (no window ended between 10:02:00 and 10:02:50).
4. **Sink semantics.** Append rows carry the change since the last row for that (student, window), and readers add them; upsert rows carry the full count and readers keep the latest. "Double-counted" = Σ counted − Σ counted of the same settings without a crash, in window-counts (a sliding tap counts in two windows). Transactional sinks are named only.
5. **Per-event late counters.** Under sliding windows one tap can be dropped from one window and added late to the other (tap 10 in mission 3), so it appears in both "dropped" and "added late"; the metric hint says "taps dropped from (added to) at least one window".
6. **Event time is trusted.** Phone clocks are assumed correct in the sandbox; F16/F17's skewed phone clocks are referenced in card 5's gotcha only.
7. **All 72 control combinations were replayed in a prototype** (tumbling and sliding × 2 bases × 3 latenesses × 4 crash options); preset and mission figures above come from that run and were re-derived by hand. Sliding results for combinations not in the missions (e.g. sliding + no checkpoint = 16 double-counted at 2 min) should be checked by the builder against the same algorithm.
8. **Tool facts from memory.** Flink's RocksDB state backend and checkpoints, Kafka Streams' "grace period" naming and topic-backed state, Spark's micro-batch latency, Dataflow's at-least-once mode (also stated in M19 as verified) and Materialize / RisingWave positioning are indicative and were not checked against current docs. All rates, sizes and worker speeds are indicative.
9. **Cross-references.** F04 (`GROUP BY`), F06 (idempotent), F08 (86,400 s, peak factor), F10 (`hash(key) mod N`, hot key), F14 (log, partitions, offsets, lag, at-least-once, commit-before = at-most-once), F16 / F17 (phone clocks), F20 (checkpoints in object storage), F22 (RocksDB is an LSM tree), F23 (per-minute rollups in a TSDB are the storage side of the same counts, not re-taught), F25 (nightly batch job, idempotency key) are referenced, not re-taught. F29 owns real-time analytics at scale, stream + batch reconciliation (lambda / kappa, named only) and ad-click dedupe. The analogy (motorway toll counter) does not repeat F01–F27's.
