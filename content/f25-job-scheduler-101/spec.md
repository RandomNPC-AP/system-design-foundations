---
slug: f25-job-scheduler-101
id: F25
title: "Job Scheduler 101"
phase: 2
bridges_to: mastery-16-job-scheduler
---

# F25: Job Scheduler 101

Summary line for the chapter header: *Run work at a time instead of right now: keep every schedule as a row in a job table, let any worker poll for due rows and claim one with a lease, make jobs safe to run twice, and do the arithmetic for the midnight rush, poll intervals and how late the last job starts.*

All job durations, worker counts, poll intervals, lease lengths, database budgets and email figures are **indicative** toy constants (stated in Tab 2), chosen so the arithmetic is easy to check by hand. Real schedulers vary widely.

**Batch scope.** F25 owns jobs that must run at a time rather than right now: recurring jobs written as cron expressions ("every day at 02:00") and delayed one-off jobs ("remind Maya 24 h before her exam"); the single cron box problem (one machine is a single point of failure that misses the 02:00 job when it's down, and running the same crontab on two machines runs everything twice); the durable job table (`next_run_at`, `status`, `attempts`, `lease_until`); workers that poll for due jobs and claim one atomically (F19's conditional update or `FOR UPDATE SKIP LOCKED`, referenced, not re-taught); leases, so a dead worker's job is re-run by someone else, which makes execution at-least-once and jobs idempotent (F14 referenced); retries with F15's backoff, a maximum number of attempts and a `dead` state (F14's dead-letter idea); poll interval vs lateness (a job can start up to one poll late) vs database queries per second; the midnight thundering herd and spreading jobs with a stable jitter offset; throughput as workers × 60 ÷ job seconds per minute and the lateness of a backlog; priority and fair share (named); and the single-leader alternative ("leader election, see F24"). It does **not** re-teach what a background worker, thread or connection pool is (F06), queue or log internals (F14: "a scheduler may hand due jobs to a queue", one line), locking or conditional-update mechanics (F18, F19), backoff arithmetic (F15: reused), clocks and time zones (F16: one gotcha), or consensus and Raft (F24: named only). Workflow engines and DAGs (Airflow, Temporal) are named only; exactly-once claims, catch-up policies after outages, timing wheels, sharded schedulers, launch-intent logs and clock skew between scheduler machines are Mastery depth (M16), named at most.

### Terms used (wrap the first use in `<Term>`; all 10 are in the glossary)

Cron expression · Delayed job · Job table · Poll interval · Atomic claim · Lease · At-least-once execution · Idempotency key · Thundering herd · Jitter

"Cron", "crontab", "recurring job", "`next_run_at`", "status", "attempts", "max attempts", "`dead`", "deadline", "lateness", "backlog", "throughput", "renew", "priority", "fair share" and "workflow engine" are explained inline in plain words, not wrapped in `<Term>`, to keep distinct Terms at 10. "Single point of failure" (F03), "index" (F04), "background worker", "race condition" and "async I/O" (F06), "replication" (F09), "transaction" (F18), "conditional update", "`FOR UPDATE SKIP LOCKED`", "hold" and "check-then-book race" (F19), "queue", "at-least-once delivery", "idempotent consumer" and "dead-letter queue" (F14), "exponential backoff" and "dedupe key" (F15), "heartbeat" (F17), "time zone" and "clock" (F16) and "leader election" (F24) are earlier or parallel chapters' terms and are used unwrapped with a pointer. **Idempotency key** is F19's term; it is re-wrapped here with a general definition (one key per intended effect) that covers F19's "one key per checkout" and F15's dedupe key, and card 6 says so. **At-least-once execution** is F14's at-least-once delivery seen from the job's side; card 6 says so. **Thundering herd** was explained inline in F12 (a cache stampede); here it is wrapped because the midnight rush is this chapter's core, with a matching meaning ("many at the same moment").

### Toy setup (used across Learn)

The campus app keeps one `jobs` table in its PostgreSQL database. **3** workers, **W1**, **W2**, **W3**, each poll it every **10 s** and run **one job at a time**. A claim carries a **5-minute** lease. Each email job takes **2 s**.

```
jobs(id, kind, run_key, payload, next_run_at, status, attempts, max_attempts, locked_by, lease_until, last_error)
-- status: pending → running → done (or back to pending for a retry; dead after max_attempts)
-- index on (status, next_run_at)
```

| id | kind | schedule | next_run_at | status | attempts |
|---|---|---|---|---|---|
| 41 | `exam_reminder` (Maya, CS 101 exam Dec 15 09:00) | once | Dec 14 09:00:00 | pending | 0 |
| 42 | `nightly_backup` | `0 2 * * *` | Dec 15 02:00:00 | pending | 0 |
| 43 | `exam_reminder` (Ben, CS 101) | once | Dec 14 09:00:00 | pending | 0 |

---

## Tab 1: Learn

### Before You Start

1. From F06: a background worker is a separate process that picks slow jobs from a job table and runs them after the user already has a reply; a job that may run twice must be idempotent.
2. From F19 (and F18): a conditional update (`UPDATE … WHERE id = 41 AND status = 'pending'`) changes 1 row for exactly one caller and 0 for everyone else, and `FOR UPDATE SKIP LOCKED` lets each caller skip rows another is taking.
3. From F14 and F15: a crashed worker's work is handed out again (at-least-once), retries wait longer each time (1 s, 2 s, 4 s …), and messages that keep failing are parked for a person to look at.

### Everyday Analogy

A hospital ward keeps a medication chart: each row says which patient needs which medicine at what time, any nurse on shift checks it every 10 minutes, and she initials a due row before giving the dose so two nurses never both give it. If she is called away and hasn't ticked the dose done within 15 minutes, her initials stop counting and another nurse takes the row, which is why every dose is checked against the patient's record first, so nobody gets it twice. When every patient is due at 08:00, the round swamps the shift and the last patient waits an hour. The analogy breaks down on scale: a ward chart has 30 rows, a job table can hold millions, and workers check it every few seconds.

### Why This Exists

**Problem.** Some work must happen at a time, not right now: a 07:00 timetable email, a 02:00 backup, an exam reminder 24 h before. Cron on one server silently misses the 02:00 job if that server is down then, and the same crontab on a second server runs everything twice. And when everyone picks midnight, 30,000 jobs fall due in the same second.

**Fix.** Store every scheduled run as a row in a job table with its next run time. Any worker polls for due rows, claims one with a lease, runs it and marks it done; if the worker dies, the lease runs out and another worker re-runs it, so jobs must be safe to run twice. Spread jobs that don't need an exact minute over a window.

**When not to use it.** One nightly backup can stay in a crontab with a "did it run?" alert; multi-step pipelines want a workflow engine (Airflow, Temporal).

*(≈ 140 words.)*

### Follow One Request (StepTrace)

Toy setup: Maya's exam reminder, job **41**, due Dec 14 09:00:00.

| # | label | detail |
|---|---|---|
| 1 | Schedule it | Maya registers for the CS 101 exam (Dec 15 09:00). The app inserts row 41 with `next_run_at` = 09:00 − 24 h = **Dec 14 09:00:00**, status `pending`: **1** row, about 1 ms. Nothing else happens for a day. |
| 2 | Poll | W2 last asked at 08:59:57 and asks again 10 s later, at **09:00:07**: "pending jobs with `next_run_at ≤ now()`, oldest first". It finds 41 (and 43): the job is already **7 s** late. |
| 3 | Claim with a lease | `UPDATE jobs SET status = 'running', locked_by = 'W2', lease_until = '09:05:07', attempts = 1 WHERE id = 41 AND status = 'pending'` → **1 row**. W3, polling the same second, tries 41 too and gets **0 rows**, so it takes 43. |
| 4 | Run, then done | W2 checks key `reminder:maya:cs101:2026-12-15`: not used yet. It sends the email (**2 s**), records the key, and sets 41 to `done` at **09:00:09**: one email, 9 s after its time. |
| 5 | If W2 had died | Say W2 crashed at 09:00:08, after recording the key but before marking `done`. Nobody unlocks 41; at **09:05:07** its lease runs out, W1's poll at 09:05:10 claims it (attempt **2**), finds the key and just marks it done: still **1** email, finished **5 min 10 s** late. |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **Jobs that run at a time: cron and delayed jobs**
   - *definition:* Repeating work is written as a <Term def="Five fields (minute, hour, day of month, month, day of week) describing when a recurring job runs, with * meaning 'every'; 0 7 * * * means 07:00 every day.">cron expression</Term>: five fields, minute, hour, day of month, month, day of week, where `*` means "every". One-off work is a <Term def="A job that runs once at a time worked out from an event, such as 'send Maya a reminder 24 h before her exam', rather than right away.">delayed job</Term>: run once at a time worked out from an event.
   - *example:* `0 7 * * *` = 07:00 every day: **365** runs a year. `*/15 * * * *` = every 15 minutes: 4 × 24 = **96** runs a day. `0 9 * * 1` = Mondays at 09:00. Maya's exam is Dec 15 09:00, so her reminder is a delayed job at Dec 15 09:00 − 24 h = **Dec 14 09:00**, created the moment she registers.
   - *gotcha:* A cron line runs in some time zone, often the server's (F16). On the spring night clocks jump from 02:00 to 03:00 in New York, a `30 2 * * *` job has no 02:30 to run at, and in autumn 01:30 happens twice; tools differ on what they do (indicative). Store run times in UTC and convert only for display, or name the zone on every schedule.

2. **The single cron box**
   - *definition:* The simplest scheduler is cron on one server: a file of cron lines (a crontab) that the server checks every minute. That server is a single point of failure (F03), and a quiet one: if it's down at 02:00 the 02:00 job simply doesn't run, and classic cron doesn't run it later (indicative). Copying the crontab to a second server "for safety" runs every job twice.
   - *example:* The campus VM reboots for patches from 06:55 to 07:10: **10,000** students get no 07:00 timetable email, and no error is raised anywhere. Same crontab on 2 VMs: **20,000** emails every morning, 2 per student.
   - *gotcha:* Another fix is one scheduler process at a time, picked by leader election (F24), that reads the schedules and hands due jobs to a queue (F14). It works, but you must run the election; the job table below lets the database's claim do the coordinating instead.

3. **The job table**
   - *definition:* A <Term def="A database table with one row per scheduled run: what to do, next_run_at, status (pending, running, done, dead), attempts and a lease; any worker can run any due row.">job table</Term> keeps every scheduled run as a row: what to do, `next_run_at`, `status` (pending, running, done, dead), `attempts`. The schedule lives in the database, which is already replicated (F09), not in one machine's file, so any worker on any machine can run any job. When a recurring job finishes, it gets its next `next_run_at` from its cron expression.
   - *example:* Rows 41 and 43 are delayed jobs for Dec 14 09:00; row 42 (`0 2 * * *`) runs at Dec 15 02:00, then gets Dec 16 02:00. With an index on `(status, next_run_at)` (F04), asking for due jobs in a **1,000,000**-row table where **10,000** are due reads about 10,000 index entries, not 1,000,000 rows.
   - *gotcha:* Compute the next run from the schedule, not from "finished + 1 day". A backup that finishes at 02:00:40 and sets `now() + 1 day` drifts 40 s a day: 40 × 365 = **14,600 s**, about **4 h** a year.

4. **Poll, then claim atomically**
   - *definition:* Each worker asks the table every <Term def="How often each worker asks the job table 'anything due?'; a job can start up to one poll interval after its time, and shorter intervals mean more database queries all day.">poll interval</Term>: "any pending jobs with `next_run_at ≤ now()`?" It then makes an <Term def="Taking a job in one database statement that succeeds for exactly one worker, such as UPDATE … WHERE id = 41 AND status = 'pending' (1 row = yours, 0 = someone else's) or FOR UPDATE SKIP LOCKED.">atomic claim</Term>: one statement that makes the job its own only if nobody else has, F19's conditional update (`… WHERE id = 41 AND status = 'pending'`: 1 row means yours) or `FOR UPDATE SKIP LOCKED`, which skips rows other workers are taking.
   - *example:* Poll every 10 s: a job due at 09:00:00 whose worker last asked at 08:59:57 starts at 09:00:07, **7 s** late; worst case **10 s**, **5 s** on average. Cost: 10 workers ÷ 10 s = **1** query/s, 86,400 a day, almost all answering "nothing due". Poll every 0.1 s: **100** queries/s, 8,640,000 a day.
   - *gotcha:* Skip the claim and W2 and W3 both see job 41 due at 09:00:07 and both send: Maya gets 2 reminders, F19's check-then-book race in job form. And polling faster than anyone can notice only spends database work: a 07:00 email that arrives at 07:00:10 is on time.

5. **Leases: when a worker dies holding a job**
   - *definition:* A worker can crash while holding a job, so a claim must not last forever. A <Term def="A claim on a job that expires at a set time (lease_until); finish and mark it done before then, or the job becomes claimable again by another worker.">lease</Term> is a claim with an expiry, `lease_until = now() + 5 min`: finish in time and mark it done; if the lease passes and the job isn't done, the poll treats it as due again (`… OR (status = 'running' AND lease_until < now())`). It is F19's hold, applied to a job.
   - *example:* W2 claims job 41 at 09:00:07 (lease until 09:05:07) and dies a second later. At 09:05:07 the lease runs out; W1's poll at 09:05:10 claims it as attempt 2: **5 min 10 s** late, and nobody had to notice that W2 died.
   - *gotcha:* The lease must outlast the job. A 12-minute report on a 5-minute lease looks abandoned while still running: a second worker starts it at 5 min, a third at 10 min, so it runs **3** times at once. Make the lease longer than the slowest normal run, or have the worker renew it every minute while it works (like F17's heartbeat).

6. **At-least-once, so make every job idempotent**
   - *definition:* Leases and retries mean a job can run more than once: <Term def="A job runs one or more times, never zero: a worker that dies or overruns its lease leaves the job to be run again, so its effect may already have happened.">at-least-once execution</Term>, F14's at-least-once delivery seen from the job's side. You can't prevent the second run (the first worker may have died an instant after the email left), so make it harmless. Give each job's effect an <Term def="A unique key for one intended effect, such as reminder:maya:cs101:2026-12-15, stored with a unique constraint when the effect happens and checked first, so a repeat finds it and does nothing.">idempotency key</Term> built from the job and its scheduled time, record it with a unique constraint when the effect happens, and check it first.
   - *example:* W2 sends Maya's reminder, records `reminder:maya:cs101:2026-12-15`, then dies before marking 41 done. W1 re-runs it 5 minutes later, finds the key and only marks it done: **1** email instead of **2**. Daily timetable emails keyed `timetable:{student}:{date}` for 10,000 students: 10,000 keys × about 50 B = **500 KB** a day (indicative).
   - *gotcha:* Build the key from the job and its *scheduled* time, never from the attempt or "now": `timetable:maya:2026-12-14` is the same on every retry, `timetable:maya:09:05:10` isn't. This is F19's checkout key and F15's dedupe key again. A crash between "email sent" and "key recorded" can still send twice: duplicates become rare, not impossible.

7. **Retries, backoff and the dead state**
   - *definition:* A failed job (the email provider is down) isn't deleted: `attempts` goes up, the error goes in `last_error`, and `next_run_at` moves later by F15's exponential backoff. After `max_attempts` the job is marked `dead`, the job table's version of F14's dead-letter queue, and someone is alerted.
   - *example:* Max **5** attempts with waits of 1, 2, 4 and 8 min: tries at 09:00, 09:01, 09:03, 09:07 and 09:15, a window of 1 + 2 + 4 + 8 = **15 min**, then `dead`. If the provider is down from 09:00 to 09:10, the 09:00 reminders succeed on try 5 at 09:15 and **0** go dead.
   - *gotcha:* Some jobs go stale: "your exam is tomorrow" retried after the exam started is worse than nothing. Give such jobs a deadline (`not after Dec 15 09:00`) and mark them dead once it passes. And retrying on every poll with no backoff hammers a provider that is already down (F15).

8. **The midnight herd, throughput and jitter**
   - *definition:* Throughput is plain arithmetic: workers × 60 ÷ job seconds jobs per minute. When many more jobs fall due at once than that, they queue and the last starts very late: a <Term def="Very many jobs or requests becoming due at the same moment, so they queue far longer than if they were spread out; here caused by everyone scheduling at 00:00.">thundering herd</Term>, here because everyone picked 00:00. <Term def="Moving each job's run time by its own offset within a window so they don't all fall due at once; a stable offset (from a hash of the id) keeps each job at the same time every day.">Jitter</Term> spreads jobs over a window with a stable offset per job, such as `00:00 + (hash(student_id) mod 60) min`.
   - *example:* 10,000 jobs at 00:00, 2 s each, 10 workers: 10 × 60 ÷ 2 = **300** jobs/min, so 10,000 ÷ 300 = 33.3 min: the last starts at about **00:33:20** (plus up to one poll). Spread over 60 min: 10,000 ÷ 60 = **167**/min, under 300, so every job starts within one poll of its own time, with the same 10 workers.
   - *gotcha:* Use a stable offset, not a fresh random time each night, so Maya's email arrives at the same 00:41 every day; keep the few jobs that truly need 00:00 (closing exam submissions) separate. In a backlog the poll's `ORDER BY` decides who waits: `ORDER BY priority, next_run_at` lets a password reset jump 10,000 newsletters, and fair share (taking turns per club) stops one club's 5,000 jobs starving everyone else.

### Common Beginner Myths

- **Myth: "Cron on one dependable server is good enough."** It is a single point of failure that fails silently: down at 02:00 means no 02:00 run and no error. The obvious backup, the same crontab on a second server, sends each of 10,000 students two emails every day.
- **Myth: "A job scheduled for 09:00 starts at 09:00."** It starts at the next poll and only when a worker is free. With a 60 s poll it may start at 09:01:00, and behind 10,000 midnight jobs on 10 workers the last starts about **33 min 30 s** late (Play's default).
- **Myth: "Once a worker claims a job, it runs exactly once."** The claim is a lease: if the worker dies, or the job outlives its lease, another worker runs it again. Schedulers are at-least-once, so the job's effect needs an idempotency key.
- **Myth: "Midnight is a harmless default for 'once a day'."** Everyone else picked it too: 30,000 jobs due in the same second keep 20 workers busy for **50 min**. Spread over an hour, the same 20 workers start every job within **10 s** of its time (Play: Everyone at midnight vs Spread over an hour).

---

## Tab 2: Play

### Concept: "Tonight's midnight jobs"

You set how many jobs are scheduled for midnight, how many workers run them, how widely the jobs are spread after 00:00, and how often each worker polls the job table. The sandbox shows how fast the workers get through the jobs, how long the batch takes, how late the worst and the average job start, how many "anything due?" queries the database answers all day, and what one crashed worker costs.

The sandbox (plain divs + SVG) shows:
- **Timeline strip** from 00:00 to `max(batchS, S × 60, 60) × 1.1` seconds: the **due** band in `amber` (one tall bar at 00:00 when Spread = 0, otherwise a flat band `{dueRate}/min` over the spread window) and the **started** band in `sky` (`{R}/min` until the batch is done). The gap between them, where jobs are due but not started, is shaded `rose` and labelled `backlog · last job {worstS} late`.
- **Job table → workers:** a `Job table` box (`{N} jobs at 00:00` or `spread over {S} min`) with an arrow to a grid of worker dots (at most 50 drawn, then `+{W − 50} more`), labelled `{W} workers × 30/min`. A dashed `poll every {P}` arrow from the workers back to the table is labelled `{pollQps} queries/s`, drawn `rose` with `database overloaded (saturated)` when saturated.
- **Crash badge:** one worker dot struck through with an `amber` badge `1 job re-runs after the 5-min lease`.
- **Metrics row** (6, below) and **Events** (one line per notable thing, saying what happened and why).

One idea: **workers finish W × 60 ÷ job seconds jobs a minute, so jobs that all fall due at once wait in a backlog, spreading them fixes that for free, and the poll interval trades seconds of lateness against queries per second all day.**

### Fixed workload (stated in the sandbox description; all indicative)

- **N** jobs are scheduled for tonight; with Spread = 0 they are all due at **00:00:00**, otherwise their due times are spread evenly over the first **S** minutes (a stable hash offset per job).
- Every job takes **2 s** (build and send one email), and each worker runs **one job at a time**, so a worker finishes **30** jobs a minute.
- A worker with nothing to do sleeps one poll interval **P**, then asks again; a busy worker asks again the moment it finishes. Worst case for lateness: all workers have just polled when a job falls due, so it waits up to **P**.
- Jobs start in due order (oldest first). The model is a smooth flow of jobs, not one-by-one: it ignores the last job's own 2 s run time.
- The database can spare **500** queries/s for "anything due?" polling (the rest serves the app).
- Every claim carries a **5-minute** lease. A worker that crashes holds exactly the **1** job it was running.

### Controls (4)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Jobs scheduled for tonight (N) | Slider | 1,000 to 50,000, step 1,000 | 10,000 | Jobs whose run time is midnight (or within the spread window after it); each takes 2 s. |
| Workers (W) | Slider | 1 to 100, step 1 | 10 | Worker processes polling the job table; each runs one job at a time, 30 a minute. |
| Spread after midnight (S) | Segmented | `0 min` / `5 min` / `30 min` / `60 min` | `0 min` | Jitter window: each job gets a stable offset after 00:00; 0 means every job is due at 00:00:00. |
| Poll interval (P) | Segmented | `0.1 s` / `1 s` / `10 s` / `60 s` (stored as 100 / 1,000 / 10,000 / 60,000 ms) | `10 s` | How often an idle worker asks the table "anything due?". |

### Model (pure `simulate()`, no randomness)

Constants (all **indicative**):

```
JOB_S      = 2          // seconds one job takes
LEASE_S    = 300        // lease length: 5 minutes
POLL_CAP   = 500        // polling queries/s the database can spare
LATE_OK_S  = 900        // 15 minutes: the "too late" line used in events
S_OPTIONS  = [0, 5, 30, 60]                 // minutes
P_OPTIONS  = [100, 1000, 10000, 60000]      // milliseconds
```

Derived inputs:

```
N   = clamp(round(n / 1000) × 1000, 1000, 50000)
W   = clamp(round(w), 1, 100)
S   = S_OPTIONS includes s ? s : 0
Pms = P_OPTIONS includes p ? p : 10000
P   = Pms / 1000                            // seconds
```

**1. Throughput and due rate**

```
R        = W × 60 / JOB_S                   // jobs/min the workers finish (= 30 × W)
dueRate  = S > 0 ? N / S : null             // jobs/min falling due; null = all at once
util     = S > 0 ? dueRate / R : null       // > 1 means a backlog builds
```

**2. Batch time and lateness**

```
busyS    = N × JOB_S / W                    // seconds of work for the whole fleet
batchS   = max(busyS, S × 60)               // until the last midnight job has started
backlogS = max(0, busyS − S × 60)           // how late the last job is because of the backlog
worstS   = backlogS + P                     // plus waiting for a poll (worst case)
avgS     = backlogS / 2 + P / 2             // jobs' lateness grows evenly from 0 to backlogS
```

With S = 0 every job is due at 00:00 and they start evenly over `busyS`, so the last is `busyS` late and the average `busyS / 2`. With S > 0, if `dueRate ≤ R` the workers keep up and only the poll wait is left; otherwise the job due at the end of the window starts `busyS − S × 60` late.

**3. Polling load**

```
pollQps   = W × 1000 / Pms                  // idle workers asking "anything due?"
pollUtil  = pollQps / POLL_CAP
saturated = pollQps > POLL_CAP
```

**4. One crashed worker**

```
crashJobs  = 1                              // the job it was running
crashLateS = LEASE_S + P                    // lease must expire, then the next poll picks it up
```

**5. Workers needed for "every job starts within 15 minutes"** (used in an event)

```
needW = ceil(N × JOB_S / (LATE_OK_S + S × 60 − P))   // denominator ≥ 900 − 60 = 840 > 0
```

**Clamps and guards:**
- Every input is clamped or picked from a fixed list. All divisors are non-zero: `W ≥ 1`, `JOB_S`, `Pms ≥ 100`, `POLL_CAP`, `S` only when `S > 0`, and `LATE_OK_S + S × 60 − P ≥ 840`. `dueRate` and `util` are `null` when `S = 0` and never displayed as numbers then.
- Store P in milliseconds so `pollQps = W × 1000 / Pms` is exact (100 × 1000 / 100 = 1,000, no float noise).
- Largest values: `busyS` = 50,000 × 2 ÷ 1 = **100,000 s** (27 h 47 min); `pollQps` = 100 × 1000 ÷ 100 = **1,000**/s (200%); `util` = (50,000 ÷ 5) ÷ 30 = **333.3** (33,333%); `needW` = ceil(100,000 ÷ 840) = **120** (above the slider's 100; shown as a number anyway).
- Every displayed number passes `finite()`. **Duration format** `fmtDur(s)`: under 1 s → `{round(s × 1000)} ms` (`100 ms`, `50 ms`); under 60 s → seconds with 1 decimal dropped when `.0` (`10 s`, `5 s`); under 3,600 s → round to whole seconds first, then `{m} min {s} s`, dropping ` 0 s` (`50 min 10 s`, `5 min`); 3,600 s and above → round to whole minutes first, then `{h} h {m} min`, dropping ` 0 min` (`1 h`, `27 h 47 min`). Rates: whole numbers with commas when integral, otherwise 1 decimal (`1.7`); percentages 1 decimal.
- **Saturation:** when `saturated`, the polling metric reads `{pollQps} queries/s · database overloaded (saturated)` instead of a utilisation above 100%.

### Metrics row (6)

| Metric | Value | Tone |
|---|---|---|
| Due vs throughput | S = 0: `{N} due at 00:00:00 · workers do {R}/min`; S > 0: `{dueRate}/min due · workers do {R}/min ({util}%)`; hint "{W} workers × 60 ÷ 2 s" | S = 0: bad; else ok ≤ 80%, warn ≤ 100%, bad above |
| Midnight batch takes | `{batchS}` with hint "max({N} × 2 s ÷ {W} workers, {S} min spread)" | neutral |
| Worst lateness | `{worstS}` with hint "backlog {backlogS} + up to {P} waiting for a poll" | ok ≤ 60 s, warn ≤ 15 min, bad above |
| Average lateness | `{avgS}` | ok ≤ 60 s, warn ≤ 15 min, bad above |
| Polling load (all day) | `{pollQps} queries/s · {pollUtil}% of 500` or the saturated label; hint "{W} workers ÷ {P}" | ok ≤ 50%, warn ≤ 100%, bad saturated |
| If one worker crashes | `1 job re-runs · up to {crashLateS} late` with hint "its 5-min lease must expire, then the next poll (≤ {P}) claims it; it may have half-run, so it checks its idempotency key" | neutral |

### Presets (3)

Each sets all four controls.

| Name | Jobs (N) | Workers (W) | Spread (S) | Poll interval (P) |
|---|---|---|---|---|
| Everyone at midnight | 30,000 | 20 | 0 min | 10 s |
| Spread over an hour | 30,000 | 20 | 60 min | 10 s |
| Impatient pollers | 10,000 | 100 | 5 min | 0.1 s |

**1. Everyone at midnight**

| Quantity | Arithmetic | Value |
|---|---|---|
| Due vs throughput | 20 × 60 ÷ 2 = 600/min; all due at once | **30,000 due at 00:00:00 · workers do 600/min** (bad) |
| Midnight batch takes | busyS = 30,000 × 2 ÷ 20 = 3,000 s; max(3,000, 0) | **50 min** |
| Worst lateness | backlog max(0, 3,000 − 0) = 3,000; + 10 = 3,010 s | **50 min 10 s** (bad) |
| Average lateness | 3,000 ÷ 2 + 10 ÷ 2 = 1,505 s | **25 min 5 s** (bad) |
| Polling load | 20 × 1000 ÷ 10,000 = 2; 2 ÷ 500 | **2 queries/s · 0.4% of 500** (ok) |
| If one worker crashes | 300 + 10 = 310 s | **1 job re-runs · up to 5 min 10 s late** |

**2. Spread over an hour**

| Quantity | Arithmetic | Value |
|---|---|---|
| Due vs throughput | 30,000 ÷ 60 = 500/min; 500 ÷ 600 = 83.3% | **500/min due · workers do 600/min (83.3%)** (warn) |
| Midnight batch takes | busyS 3,000; max(3,000, 60 × 60 = 3,600) | **1 h** |
| Worst lateness | backlog max(0, 3,000 − 3,600) = 0; + 10 | **10 s** (ok) |
| Average lateness | 0 + 10 ÷ 2 | **5 s** (ok) |
| Polling load | as preset 1 | **2 queries/s · 0.4% of 500** (ok) |
| If one worker crashes | 300 + 10 | **1 job re-runs · up to 5 min 10 s late** |

**3. Impatient pollers**

| Quantity | Arithmetic | Value |
|---|---|---|
| Due vs throughput | 100 × 30 = 3,000/min; 10,000 ÷ 5 = 2,000/min; 2,000 ÷ 3,000 = 66.7% | **2,000/min due · workers do 3,000/min (66.7%)** (ok) |
| Midnight batch takes | busyS = 10,000 × 2 ÷ 100 = 200 s; max(200, 300) | **5 min** |
| Worst lateness | backlog max(0, 200 − 300) = 0; + 0.1 | **100 ms** (ok) |
| Average lateness | 0 + 0.1 ÷ 2 = 0.05 s | **50 ms** (ok) |
| Polling load | 100 × 1000 ÷ 100 = 1,000 > 500 (200%) | **1,000 queries/s · database overloaded (saturated)** (bad) |
| If one worker crashes | 300 + 0.1 = 300.1 s → 300 s | **1 job re-runs · up to 5 min late** |

Default state (no preset): N 10,000, W 10, S 0 min, P 10 s → **10,000 due at 00:00:00 · workers do 300/min**; batch 10,000 × 2 ÷ 10 = 2,000 s = **33 min 20 s**; worst 2,000 + 10 = **33 min 30 s**; average 1,000 + 5 = **16 min 45 s**; polling 10 ÷ 10 = **1 query/s · 0.2% of 500**; crash **up to 5 min 10 s late**; needW = ceil(20,000 ÷ 890) = **23**.

### Try This in 60 Seconds (3 missions)

1. Load **Everyone at midnight**: the last job starts **50 min 10 s** late. Set Spread to `5 min`: still **45 min 10 s**, because 6,000/min fall due against 600/min of workers. `30 min`: **20 min 10 s**. `60 min`: **10 s**, with the same 20 workers at 83.3%. A spread helps fully once due-per-minute drops below the workers' rate.
2. Load **Everyone at midnight** and raise Workers to 40: **25 min 10 s**; to 100: **10 min 10 s**. Try 67: **15 min 6 s**; 68: **14 min 52 s**, the fewest that start every job within 15 minutes with no spread. Mission 1's 60-minute spread with the original 20 workers beat all of them.
3. Load **Impatient pollers**: **1,000** queries/s, double what the database can spare (**saturated**), to keep jobs **100 ms** late. Set Poll interval to `1 s`: **100/s (20%)**, worst **1 s**. `10 s`: **10/s (2%)**, worst **10 s**. `60 s`: **1.7/s (0.3%)**, worst **1 min**, average **30 s**. Pick the longest interval your users won't notice.

Arithmetic for the missions: (1) S 5: busy 3,000 − 300 = 2,700 + 10 = 2,710 s; due 30,000 ÷ 5 = 6,000/min (1,000%). S 30: 3,000 − 1,800 = 1,200 + 10 = 1,210 s; due 1,000/min (166.7%). S 60 as preset 2. (2) W 40: 60,000 ÷ 40 = 1,500 + 10 = 1,510 s; W 100: 600 + 10 = 610 s, polling 10/s. W 67: 60,000 ÷ 67 = 895.52 + 10 = 905.52 → 906 s; W 68: 882.35 + 10 = 892.35 → 892 s; needW = ceil(60,000 ÷ 890) = ceil(67.42) = 68. (3) P 1 s: 100 × 1000 ÷ 1,000 = 100; 100 ÷ 500 = 20%; worst 0 + 1; avg 0.5 s → 500 ms. P 10 s: 10/s; avg 5 s. P 60 s: 100 × 1000 ÷ 60,000 = 1.67 → 1.7/s; 0.33% → 0.3%; worst 60 s → `1 min`; avg 30 s.

### Explain why (events, one line each)

- Always (throughput): "{W} workers each finish one 2-second job at a time: {W} × 30 = {R} jobs a minute."
- `S = 0`: "All {N} jobs have next_run_at = 00:00:00, so they fall due in the same second: workers take them one after another for {batchS}, and the last starts {worstS} late. Jobs that don't need the exact minute can be spread over a window for free."
- `S > 0` and `util > 1`: "{N} jobs over {S} min is {dueRate}/min, more than the {R}/min the workers finish: a backlog grows by {dueRate − R} every minute, and the job due at the end of the window starts {backlogS} late."
- `S > 0` and `util ≤ 1`: "Spread over {S} min, {dueRate}/min fall due and workers finish {R}/min: they keep up, so each job waits only for the next poll (up to {P})."
- `S > 0` and `0.8 < util ≤ 1`: "Workers are {util}% busy during the window: a few slow jobs or one crashed worker will start a backlog."
- `worstS > 900`: "The last job starts more than 15 minutes late: you'd need {needW} workers for this spread, or a longer spread with the workers you have."
- `saturated`: "{W} workers each asking every {P} = {pollQps} queries/s, but the database can spare 500/s: overloaded. Every claim slows down and the app's own queries wait. Polling every 1 s would make jobs at most 1 s late."
- Not saturated, `pollUtil > 0.5`: "Polling uses {pollUtil}% of the database's budget just to ask 'anything due?', almost always hearing 'no'. A longer interval costs at most that many seconds of lateness."
- `P = 60 s`: "With a 60 s poll, a job due at 00:00:00 can start at 00:01:00: fine for a nightly report, too late for a 'your class starts in 1 minute' reminder."
- Always (crash): "If a worker dies mid-job, its claim stays until the 5-minute lease runs out; then the next poll hands the job to another worker, up to {crashLateS} late. It may have already sent its email, so the job checks its idempotency key before acting."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. Keep schedules as rows in a job table (`next_run_at`, `status`, `attempts`, `lease_until`), not in one machine's crontab, and let any worker take a due row with an atomic claim.
2. Assume every job runs twice sooner or later: key its effect by job + scheduled time, give claims a lease longer than the job, and retry with backoff up to a limit, then mark it dead and alert.
3. Size workers from jobs due per minute ÷ (60 ÷ job seconds), spread anything that doesn't need the exact minute with a stable offset, and poll as slowly as your users can tolerate.

### Mainstream tools (indicative; from memory, not verified against sources)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| cron / systemd timers (oss) | The built-in Unix schedulers: crontab lines, or systemd timer units, on one machine | Zero setup for a few jobs on one server; systemd can run a missed timer at next boot (`Persistent=true`, indicative) | One machine: a job due while it is down is missed (classic cron) or run late; the same crontab on two machines runs everything twice; no retries or history |
| Kubernetes CronJob (oss) | Creates a Kubernetes Job from a cron expression | Runs on any node of the cluster; `concurrencyPolicy` (Allow / Forbid / Replace) decides what happens if the last run is still going | Documented as roughly once per scheduled time: a run can be created twice or not at all, so jobs must be idempotent; many missed runs → only the latest is started (indicative) |
| Quartz Scheduler, clustered JDBC mode (oss) | A Java scheduling library that keeps its triggers in database tables, shared by several app nodes | Cron and one-off triggers inside a Java app with no extra service; nodes coordinate through database row locks; per-trigger "misfire" rules for late runs | The nodes' clocks must agree (indicative); every node polls the same tables, so the database is the bottleneck as nodes grow |
| Sidekiq scheduled jobs / Celery beat (oss) | Background-job libraries (F06) with delayed jobs (`perform_in`, `apply_async(eta=…)`) and periodic tasks, usually on Redis | Delayed one-off jobs with automatic retries and backoff in a few lines (Sidekiq retries about 25 times by default, indicative) | Celery beat is one process: run two and every periodic task runs twice, and ticks missed while it is down are not caught up (indicative) |
| AWS EventBridge Scheduler (managed) | A managed service for cron, rate and one-time schedules that calls a target (a function, a queue) | Millions of schedules with nothing to run; a flexible time window spreads invocations (built-in jitter); retries and a dead-letter queue | At-least-once delivery: the target must dedupe on schedule + time; you pay per invocation (indicative) |
| Temporal / Apache Airflow (oss) | Workflow engines: schedules that start multi-step workflows (Temporal) or task graphs (Airflow DAGs) | Long pipelines with steps, dependencies, retries per step and history; explicit policies for runs missed during an outage | Far more machinery than "send an email at 07:00"; each has its own servers and database to run |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-16-job-scheduler`

| Plain-English intuition | Mastery term |
|---|---|
| "The ward chart any nurse can read" | Durable schedule store and run ledger; a Postgres job table claimed with `FOR UPDATE SKIP LOCKED` |
| "Initials stop counting after 15 minutes" | Lease with a TTL; a fencing term so the run ledger rejects a deposed leader's late launches |
| "Check the patient's record before every dose" | At-least-once launch with side effects keyed by `(job_id, scheduled_time)` |
| "Don't give every patient their dose at 08:00" | Launch spread sized from downstream capacity, `W ≥ h·N·D·q / C_db`; stable hash offset vs random jitter |
| "What about doses missed while the ward was closed?" | Catch-up policy: run every missed, latest only, or skip with a starting deadline |
| "One head nurse hands out the rounds" | Leader-elected scheduler that records launch intent before launching (consensus, F24 / M15) |

What changes at massive scale (`changes`, exactly 3):

1. One table polled by every worker stops scaling, so launching is split across shards or a leader-elected scheduler that writes "launching job@time" before each launch, so a new leader looks up what happened instead of guessing.
2. A scheduler outage leaves hours of missed runs, so every job class needs an explicit catch-up policy (run every missed, latest only, or skip), because "run them all" turns a 24-hour outage into 24 midnight herds at once.
3. The spread window is sized from what the downstream database can take, not from how many workers you can add, and exact-time jobs get their own small budget, with clock skew between scheduler machines handled explicitly.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f25-job-scheduler-101-`)

**`f25-job-scheduler-101-q1` (scenario).** The campus app sends each of **10,000** students a 07:00 timetable email from a crontab line on one VM. Last Monday the VM rebooted for patches from 06:55 to 07:10 and nobody got an email; nothing alerted. A teammate proposes copying the crontab to a second VM. What is the best fix?
- A. Copy the crontab to a second VM so one of them is always up at 07:00.
- B. Move the schedule into a job table; workers on any machine poll for due rows, claim each atomically, and key every email by student + date. **(correct)**
- C. Add a second crontab line at 07:15 that runs the job again in case 07:00 was missed.
- D. Move cron to a bigger, more reliable VM.
- *Hint:* What happens on a normal day, when both copies (or both lines) work?
- *Explanation:* With the job table, any worker on any machine can run the 07:00 jobs, the atomic claim stops two workers taking the same row, and the key makes a re-run harmless (B). A runs the job on both VMs every normal morning: 20,000 emails, 2 per student. C sends a second batch at 07:15 every day the 07:00 run worked, which is almost every day. D is still one machine: the next patch reboot at 07:00 misses the run just as silently.

**`f25-job-scheduler-101-q2` (scenario).** Workers claim "build and email the semester report" jobs with a **5-minute** lease. A report usually takes **12 minutes**. Students start receiving the same report two or three times. What is happening, and what is the best fix?
- A. The lease is shorter than the job: at 5 and 10 minutes the running job looks abandoned and other workers start it again. Make the lease longer than the slowest normal run (say 20 min) or renew it every minute while working, and key the email by report + date. **(correct)**
- B. The database is losing claims under load; move the job table to a different database.
- C. Workers poll too often; poll every 60 s instead of every 10 s.
- D. Remove leases: once claimed, a job stays claimed until its worker marks it done.
- *Hint:* At minute 6, what does a polling worker see in `lease_until` for a report that is still being built?
- *Explanation:* `lease_until` passed at 5 min, so the poll treats the job as due again while the first worker is still working; at 10 min a third starts (A). A longer or renewed lease stops the overlap, and the key catches any duplicate that still slips through. B: the claims worked exactly as written; the lease told everyone the job was free. C only delays each extra start by up to a minute; the second and third copies still run. D fixes the overlap but a worker that crashes mid-report leaves the job claimed forever, and no student gets a report.

**`f25-job-scheduler-101-q3` (scenario).** **12,000** reminder jobs are all due at **20:00:00**. Each takes **3 s**, and **10** workers each run one job at a time, polling every **10 s**. In the worst case, when does the last reminder start?
- A. About 20:00:10: workers poll every 10 s, so every job starts within 10 s.
- B. About 21:00:10. **(correct)**
- C. About 06:00:10 the next morning.
- D. About 20:06:10.
- *Hint:* Jobs per minute = workers × 60 ÷ job seconds; then add one poll interval.
- *Explanation:* Each worker finishes 60 ÷ 3 = 20 jobs a minute, so 10 workers do 200/min; 12,000 ÷ 200 = 60 min of backlog, plus up to 10 s for the first poll: 21:00:10 (B). Spreading the reminders over 19:00–20:00 at 200/min would keep up exactly (100% busy), so 90 minutes or 15 workers would leave headroom. A counts only the poll wait and forgets that 10 workers can't start 12,000 jobs at once. C adds up all the work (12,000 × 3 s = 10 h) as if one worker did it. D divides by the workers twice (12,000 ÷ (10 × 200)).

**`f25-job-scheduler-101-q4` (scenario).** **200** workers poll the job table every **0.5 s**. At 03:00, when almost nothing is due, the database is busy answering "nothing due" and the app's own queries slow down. The jobs are reminders and reports, where a few seconds late is fine. What is the best fix?
- A. Poll every 5 s: 40 queries/s instead of 400, and jobs start at most 5 s late. **(correct)**
- B. Send the polling queries to a read replica (F09) so the primary is left alone.
- C. Add 200 more workers so jobs finish faster.
- D. Drop the index on `(status, next_run_at)` so claims write less.
- *Hint:* Polling load is workers ÷ poll interval. Who needs a job to start within half a second?
- *Explanation:* 200 ÷ 0.5 = 400 queries/s, almost all empty; 200 ÷ 5 = 40/s, 10× less, and 5 s of lateness doesn't matter for reminders or reports (A). B moves the reads, but the claim is a write and must go to the primary, and a lagging replica (F09) shows rows that were already claimed, so claims fail more often. C doubles the polling to 800/s. D makes every poll scan the whole table instead of a small index range, so each of those 400 queries/s gets far more expensive.

### Mini-design prompt (`defend`-style, id `f25-job-scheduler-101-design`)

**Prompt.** "CampusDay" sends every student a **daily timetable email** in the morning and an **exam reminder 24 h before** each exam. It has **10,000** users today and plans for **1,000,000**. Design the job table, the workers, the poll interval, the lease length, the spread window, retries and the idempotency key. Compute how long the morning batch takes at 1,000,000 users if every email is due at 07:00 sharp, how many workers keep every email within 15 minutes, and how a spread window changes that. Show the arithmetic.

**Numbers (indicative).** Each email job takes **1 s** (render, then hand to the email provider). Each worker process runs **10** jobs at once (F06's async I/O), so it finishes 10 × 60 ÷ 1 = **600** jobs a minute. Workers poll every **5 s**. The database can spare **500** queries/s for polling. In exam weeks each student has **1** exam a day, half at 09:00 and half at 14:00. Run workers at ≤ **80%** busy.

**Walkthrough answer.**
1. **Table.** `jobs(id, kind, run_key, payload, next_run_at, status, attempts, max_attempts, locked_by, lease_until, last_error)`, index on `(status, next_run_at)` (F04). Each student has one recurring `daily_timetable` row; each exam registration inserts one delayed `exam_reminder` row with `next_run_at` = exam time − 24 h. After a timetable job runs, its next `next_run_at` comes from the schedule (tomorrow, same offset), not from `now() + 1 day`.
2. **Today, 07:00 sharp.** 10,000 ÷ 600 = 16.7 min for 1 worker: the last email starts **16 min 45 s** late (1,000 s + 5 s), over 15 min. With **2** workers: 500 + 5 = **8 min 25 s**. Run 2 anyway, on different machines, so one crash doesn't stop the batch.
3. **1,000,000 at 07:00 sharp.** W workers start the last email after 1,000,000 ÷ (600 × W) min + 5 s. 111 workers: 1,000,000 ÷ 66,600 = 15.02 min + 5 s = **15 min 6 s**; **112** workers: 1,000,000 ÷ 67,200 = 14.88 min + 5 s = **14 min 58 s**. So 112 worker processes, busy 15 minutes a day and idle the other 23 h 45 min, and about 67,200 × 2 ÷ 60 = **2,240** database writes/s (claim + done per job) during those 15 minutes.
4. **Spread instead (jitter).** Promise "your timetable arrives between 06:30 and 07:00" and set `next_run_at = 06:30 + (hash(student_id) mod 1,800) s`. Due rate 1,000,000 ÷ 30 = **33,333**/min ÷ 600 = 55.6 workers at 100%; at ≤ 80%, 33,333 ÷ 480 = 69.4 → **70** workers. Each email starts within one poll (≤ 5 s) of its own slot, every one is out by 07:00, and database writes drop to 33,333 × 2 ÷ 60 = **1,111/s**. A 60-minute window (06:00–07:00) needs 16,667 ÷ 480 = 34.7 → **35**.
5. **Exam reminders.** 500,000 reminders fall due at 09:00 and 500,000 at 14:00: two more herds. Spread each over the half hour before (08:30–09:00 and 13:30–14:00; still about 24 h ahead): 500,000 ÷ 30 = **16,667**/min, so the same 70 workers (42,000/min) are **39.7%** busy. Give each reminder a deadline of the exam start: past it, mark it `dead` instead of sending.
6. **Polling.** 70 workers ÷ 5 s = **14** queries/s, **2.8%** of the 500/s budget. Today's 2 workers: 0.4/s. A 0.1 s poll with 70 workers would be 700/s, over budget, to save at most 5 s on an email nobody reads that fast.
7. **Claims and leases.** Claim with `UPDATE … WHERE id = ? AND status = 'pending'` or `SELECT … LIMIT 10 FOR UPDATE SKIP LOCKED` (F19). Lease **2 min**: far longer than a 1 s job and longer than the email provider's 30 s timeout (indicative). A worker that dies holds up to 10 jobs; they are re-claimed within 2 min + 5 s, still before 07:00 for anything claimed before 06:57:55.
8. **Idempotency.** `run_key` = `timetable:{student_id}:{date}` or `reminder:{student_id}:{exam_id}`, stored in a `sent` table with a unique constraint right after the provider accepts, checked before sending, and also passed to the provider as its idempotency key if it supports one (indicative). 1,000,000 keys × about 50 B = **50 MB** a day; keep 7 days, **350 MB**.
9. **Retries.** On a temporary error: `attempts + 1`, `next_run_at` += 1, 2, 4, 8 min (F15), max **5** attempts (a 15-minute window), then `dead` with an alert. A 10-minute provider outage at 06:30 delays those emails but sends none twice and kills none.
10. **Why not one scheduler box.** A single cron VM misses the morning if it's down at the wrong minute, and a leader-elected scheduler (F24) needs election machinery you don't otherwise run; the job table plus atomic claims lets any of the 70 workers do the work.

**Self-check rubric.**
- You stored schedules as rows (recurring and delayed), with an index for "due now", and computed the next run from the schedule.
- You claimed jobs atomically with a lease longer than the job, and said what happens when a worker dies.
- You keyed each email by student + date (or exam) and explained why the key must not include the attempt time.
- You computed the 07:00-sharp batch time and the workers it needs (112 at 1,000,000), then showed how a spread window cuts that (70 at 80%).
- You chose a poll interval from tolerable lateness vs queries per second, and set max attempts, backoff, a deadline for reminders and a dead state with an alert.

### Glossary (10 terms; every `<Term>` used in the chapter appears here)

| Term | Plain-English definition |
|---|---|
| Cron expression | Five fields (minute, hour, day of month, month, day of week) describing when a recurring job runs, with `*` meaning "every"; `0 7 * * *` means 07:00 every day. |
| Delayed job | A job that runs once at a time worked out from an event, such as "send Maya a reminder 24 h before her exam", rather than right away. |
| Job table | A database table with one row per scheduled run: what to do, `next_run_at`, status (pending, running, done, dead), attempts and a lease; any worker can run any due row. |
| Poll interval | How often each worker asks the job table "anything due?"; a job can start up to one poll interval after its time, and shorter intervals mean more database queries all day. |
| Atomic claim | Taking a job in one database statement that succeeds for exactly one worker, such as `UPDATE … WHERE id = 41 AND status = 'pending'` (1 row = yours, 0 = someone else's) or `FOR UPDATE SKIP LOCKED`. |
| Lease | A claim on a job that expires at a set time (`lease_until`); finish and mark it done before then, or the job becomes claimable again by another worker. |
| At-least-once execution | A job runs one or more times, never zero: a worker that dies or overruns its lease leaves the job to be run again, so its effect may already have happened. |
| Idempotency key | A unique key for one intended effect, such as `reminder:maya:cs101:2026-12-15`, stored with a unique constraint when the effect happens and checked first, so a repeat finds it and does nothing. |
| Thundering herd | Very many jobs or requests becoming due at the same moment, so they queue far longer than if they were spread out; here caused by everyone scheduling at 00:00. |
| Jitter | Moving each job's run time by its own offset within a window so they don't all fall due at once; a stable offset (from a hash of the id) keeps each job at the same time every day. |

---

## Open questions

1. **Smooth-flow model.** Jobs are treated as a smooth stream: the last job "starts" at `N × 2 ÷ W` s, ignoring its own 2 s run and rounding to whole jobs per worker. Lateness with a spread is the fluid FIFO result (grows linearly from 0 to `busyS − S × 60`). Every preset and mission is exact under these formulas; a one-by-one simulation would differ by at most one job's 2 s.
2. **Worst-case polling.** `worstS` adds a full poll interval and `avgS` half of one, assuming all workers poll in step (worst case). Workers polling at staggered times would cut the average wait to about P ÷ W; stated in the sandbox description as "worst case". During a backlog busy workers don't sleep, so adding P to the backlog is an upper bound (all workers asleep at 00:00), not a typical value.
3. **Crash metric is nearly constant.** With one job per worker and a fixed 5-minute lease, "1 job re-runs, up to 5 min + P late" changes only with P. A Lease control (and a job-duration control, to show lease < job running twice) was considered, but would make 5 controls; the lease-shorter-than-job lesson is taught in card 5, q2 and the mini-design instead.
4. **Only polling load is checked against the database.** Claims and "done" updates during the batch (2 writes per job) are not counted in the sandbox; the mini-design computes them (2,240 vs 1,111 writes/s). The 500 queries/s polling budget is indicative.
5. **No retries, priority or catch-up in the sandbox.** Backoff, max attempts and deadlines (card 7), priority and fair share (card 8 gotcha) and catch-up after outages (BridgeCard only, M16) are taught outside the sandbox to stay within 4 controls.
6. **Term overlap.** Idempotency key is F19's Term with a checkout-specific definition; here it is re-wrapped with a general definition that covers both. At-least-once execution parallels F14's at-least-once delivery. Lease may also be a Term in F24 (written in parallel) as a *leader's* lease; this chapter's is a lease on a *job*. Align the glossary sentences when both are built. Thundering herd matches F12's inline use.
7. **Tool facts from memory.** systemd `Persistent=true`, classic cron not catching up missed runs, Kubernetes CronJob's "approximately once" wording, `concurrencyPolicy` and the many-missed-runs rule, Quartz clustered JDBC behaviour and clock requirement, Sidekiq's ~25 default retries, Celery beat's single-process behaviour, EventBridge Scheduler's flexible time window, retries and at-least-once delivery, Temporal and Airflow catch-up policies, and the 30 s email-provider timeout are indicative and were not checked against current docs (M16's spec verified several of them in Dec 2026).
8. **Time zones kept to one gotcha.** Daylight-saving skips and repeats (card 1) are named with a New York example; F16 owns clocks, and the sandbox and mini-design use a single zone.
9. **Cross-references.** F03 (single point of failure), F04 (index on `(status, next_run_at)`), F06 (background worker, async I/O for 10 jobs at once, idempotent job), F09 (replicated database, replica lag in q4), F14 (queue named once, at-least-once delivery, idempotent consumer, dead-letter queue), F15 (exponential backoff, dedupe key, retry hammering), F16 (time zones), F17 (heartbeat as lease renewal), F18 / F19 (conditional update, `FOR UPDATE SKIP LOCKED`, holds with expiry, check-then-book race) and F24 (leader election, named only) are referenced, not re-taught. The analogy (hospital ward medication chart) does not repeat F01–F22's or F23's (weather-station logbook) or F24's (club committee minutes). The myths don't repeat earlier chapters' (F15's "more workers" myth is about provider limits; F14's "exactly once" myth is about Kafka commits).
