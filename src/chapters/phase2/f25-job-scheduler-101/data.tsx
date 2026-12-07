import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  cron: "Five fields (minute, hour, day of month, month, day of week) describing when a recurring job runs, with * meaning 'every'; 0 7 * * * means 07:00 every day.",
  delayed:
    "A job that runs once at a time worked out from an event, such as 'send Maya a reminder 24 h before her exam', rather than right away.",
  jobTable:
    'A database table with one row per scheduled run: what to do, next_run_at, status (pending, running, done, dead), attempts and a lease; any worker can run any due row.',
  poll: "How often each worker asks the job table 'anything due?'; a job can start up to one poll interval after its time, and shorter intervals mean more database queries all day.",
  claim:
    "Taking a job in one database statement that succeeds for exactly one worker, such as UPDATE … WHERE id = 41 AND status = 'pending' (1 row = yours, 0 = someone else's) or FOR UPDATE SKIP LOCKED.",
  lease:
    'A claim on a job that expires at a set time (lease_until); finish and mark it done before then, or the job becomes claimable again by another worker.',
  alo: 'A job runs one or more times, never zero: a worker that dies or overruns its lease leaves the job to be run again, so its effect may already have happened.',
  idem: 'A unique key for one intended effect, such as reminder:maya:cs101:2026-12-15, stored with a unique constraint when the effect happens and checked first, so a repeat finds it and does nothing.',
  herd: 'Very many jobs or requests becoming due at the same moment, so they queue far longer than if they were spread out; here caused by everyone scheduling at 00:00.',
  jitter:
    "Moving each job's run time by its own offset within a window so they don't all fall due at once; a stable offset (from a hash of the id) keeps each job at the same time every day.",
} as const;

type DefKey = keyof typeof DEFS;

function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const code = (s: string) => <code className="font-mono text-xs">{s}</code>;
const b = (s: ReactNode) => <strong className="font-medium text-zinc-100">{s}</strong>;

export const SUMMARY =
  'Run work at a time instead of right now: keep every schedule as a row in a job table, let any worker poll for due rows and claim one with a lease, make jobs safe to run twice, and do the arithmetic for the midnight rush, poll intervals and how late the last job starts.';

export const PREREQS: ReactNode[] = [
  'From F06: a background worker is a separate process that picks slow jobs from a job table and runs them after the user already has a reply; a job that may run twice must be idempotent.',
  <>
    From F19 (and F18): a conditional update ({code("UPDATE … WHERE id = 41 AND status = 'pending'")}) changes 1 row for exactly one caller and 0 for
    everyone else, and {code('FOR UPDATE SKIP LOCKED')} lets each caller skip rows another is taking.
  </>,
  'From F14 and F15: a crashed worker\'s work is handed out again (at-least-once), retries wait longer each time (1 s, 2 s, 4 s …), and messages that keep failing are parked for a person to look at.',
];

export const TOY_NOTE: ReactNode = (
  <>
    All job durations, worker counts, poll intervals, lease lengths, database budgets and email figures are {b('indicative')} toy constants (stated in the
    Play tab), chosen so the arithmetic is easy to check by hand. Real schedulers vary widely.
  </>
);

export const ANALOGY: ReactNode =
  "A hospital ward keeps a medication chart: each row says which patient needs which medicine at what time, any nurse on shift checks it every 10 minutes, and she initials a due row before giving the dose so two nurses never both give it. If she is called away and hasn't ticked the dose done within 15 minutes, her initials stop counting and another nurse takes the row, which is why every dose is checked against the patient's record first, so nobody gets it twice. When every patient is due at 08:00, the round swamps the shift and the last patient waits an hour. The analogy breaks down on scale: a ward chart has 30 rows, a job table can hold millions, and workers check it every few seconds.";

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: "Some work must happen at a time, not right now: a 07:00 timetable email, a 02:00 backup, an exam reminder 24 h before. Cron on one server silently misses the 02:00 job if that server is down then, and the same crontab on a second server runs everything twice. And when everyone picks midnight, 30,000 jobs fall due in the same second.",
  },
  {
    label: 'Fix',
    body: (
      <>
        Store every scheduled run as a row in a <T k="jobTable">job table</T> with its next run time. Any worker polls for due rows, claims one with a{' '}
        <T k="lease">lease</T>, runs it and marks it done; if the worker dies, the lease runs out and another worker re-runs it, so jobs must be safe to run
        twice. Spread jobs that don&apos;t need an exact minute over a window.
      </>
    ),
  },
  {
    label: 'When not to use it',
    body: 'One nightly backup can stay in a crontab with a "did it run?" alert; multi-step pipelines want a workflow engine (Airflow, Temporal).',
  },
];

/* ---------- Toy tables (Learn) ---------- */

export interface ToyTable {
  title: string;
  note?: ReactNode;
  head: string[];
  rows: ReactNode[][];
}

export const TOY_SETUP: ReactNode = (
  <>
    Toy setup: the campus app keeps one {code('jobs')} table in its PostgreSQL database. {b('3')} workers, {b('W1')}, {b('W2')}, {b('W3')}, each poll it
    every {b('10 s')} and run {b('one job at a time')}. A claim carries a {b('5-minute')} lease. Each email job takes {b('2 s')}.
  </>
);

export const TOY_SCHEMA = `jobs(id, kind, run_key, payload, next_run_at, status, attempts, max_attempts, locked_by, lease_until, last_error)
-- status: pending → running → done (or back to pending for a retry; dead after max_attempts)
-- index on (status, next_run_at)`;

export const TOY_TABLES: ToyTable[] = [
  {
    title: 'The jobs table at the start',
    head: ['id', 'kind', 'schedule', 'next_run_at', 'status', 'attempts'],
    rows: [
      ['41', 'exam_reminder (Maya, CS 101 exam Dec 15 09:00)', 'once', 'Dec 14 09:00:00', 'pending', '0'],
      ['42', 'nightly_backup', '0 2 * * *', 'Dec 15 02:00:00', 'pending', '0'],
      ['43', 'exam_reminder (Ben, CS 101)', 'once', 'Dec 14 09:00:00', 'pending', '0'],
    ],
  },
  {
    title: 'Poll interval vs lateness vs queries (card 4)',
    note: 'A job due at 09:00:00 whose worker last asked at 08:59:57 starts at 09:00:07 with a 10 s poll. Queries/s = 10 workers ÷ poll interval.',
    head: ['Poll interval', 'Worst lateness', 'Average lateness', 'Queries/s', 'Queries a day'],
    rows: [
      ['10 s', '10 s', '5 s', '1', '86,400'],
      ['0.1 s', '0.1 s', '0.05 s', '100', '8,640,000'],
    ],
  },
  {
    title: 'Retries and backoff (card 7)',
    note: 'Max 5 attempts, waits of 1, 2, 4 and 8 min: a window of 1 + 2 + 4 + 8 = 15 min. A provider outage from 09:00 to 09:10 ends before try 5, so no reminder goes dead.',
    head: ['Attempt', 'Time', 'Wait before it', 'Provider down 09:00 to 09:10?'],
    rows: [
      ['1', '09:00', '—', 'fails'],
      ['2', '09:01', '1 min', 'fails'],
      ['3', '09:03', '2 min', 'fails'],
      ['4', '09:07', '4 min', 'fails'],
      ['5', '09:15', '8 min', 'succeeds: 0 jobs go dead'],
    ],
  },
  {
    title: 'The midnight herd vs a spread (card 8)',
    note: '10 workers do 10 × 60 ÷ 2 = 300 jobs/min. Same 10 workers, same 10,000 jobs: only the due times differ.',
    head: ['Due times', 'Due rate', 'Workers do', 'Last job starts'],
    rows: [
      ['All at 00:00', '10,000 at once', '300/min', '10,000 ÷ 300 = 33.3 min: about 00:33:20 (plus up to one poll)'],
      ['Spread over 60 min', '10,000 ÷ 60 = 167/min', '300/min', 'every job within one poll of its own time'],
    ],
  },
];

export const TRACE_TITLE = "Toy setup: Maya's exam reminder, job 41, due Dec 14 09:00:00.";

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Schedule it',
    detail: (
      <>
        Maya registers for the CS 101 exam (Dec 15 09:00). The app inserts row 41 with {code('next_run_at')} = 09:00 − 24 h = {b('Dec 14 09:00:00')}, status{' '}
        {code('pending')}: {b('1')} row, about 1 ms. Nothing else happens for a day.
      </>
    ),
  },
  {
    label: 'Poll',
    detail: (
      <>
        W2 last asked at 08:59:57 and asks again 10 s later, at {b('09:00:07')}: &quot;pending jobs with {code('next_run_at ≤ now()')}, oldest
        first&quot;. It finds 41 (and 43): the job is already {b('7 s')} late.
      </>
    ),
  },
  {
    label: 'Claim with a lease',
    detail: (
      <>
        {code("UPDATE jobs SET status = 'running', locked_by = 'W2', lease_until = '09:05:07', attempts = 1 WHERE id = 41 AND status = 'pending'")} →{' '}
        {b('1 row')}. W3, polling the same second, tries 41 too and gets {b('0 rows')}, so it takes 43.
      </>
    ),
  },
  {
    label: 'Run, then done',
    detail: (
      <>
        W2 checks key {code('reminder:maya:cs101:2026-12-15')}: not used yet. It sends the email ({b('2 s')}), records the key, and sets 41 to{' '}
        {code('done')} at {b('09:00:09')}: one email, 9 s after its time.
      </>
    ),
  },
  {
    label: 'If W2 had died',
    detail: (
      <>
        Say W2 crashed at 09:00:08, after recording the key but before marking {code('done')}. Nobody unlocks 41; at {b('09:05:07')} its lease runs out,
        W1&apos;s poll at 09:05:10 claims it (attempt {b('2')}), finds the key and just marks it done: still {b('1')} email, finished {b('5 min 10 s')}{' '}
        late.
      </>
    ),
  },
];

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: '1. Jobs that run at a time: cron and delayed jobs',
    definition: (
      <>
        Repeating work is written as a <T k="cron">cron expression</T>: five fields, minute, hour, day of month, month, day of week, where {code('*')}{' '}
        means &quot;every&quot;. One-off work is a <T k="delayed">delayed job</T>: run once at a time worked out from an event.
      </>
    ),
    example: (
      <>
        {code('0 7 * * *')} = 07:00 every day: {b('365')} runs a year. {code('*/15 * * * *')} = every 15 minutes: 4 × 24 = {b('96')} runs a day.{' '}
        {code('0 9 * * 1')} = Mondays at 09:00. Maya&apos;s exam is Dec 15 09:00, so her reminder is a delayed job at Dec 15 09:00 − 24 h ={' '}
        {b('Dec 14 09:00')}, created the moment she registers.
      </>
    ),
    gotcha: (
      <>
        A cron line runs in some time zone, often the server&apos;s (F16). On the spring night clocks jump from 02:00 to 03:00 in New York, a{' '}
        {code('30 2 * * *')} job has no 02:30 to run at, and in autumn 01:30 happens twice; tools differ on what they do (indicative). Store run times in
        UTC and convert only for display, or name the zone on every schedule.
      </>
    ),
  },
  {
    title: '2. The single cron box',
    definition: (
      <>
        The simplest scheduler is cron on one server: a file of cron lines (a crontab) that the server checks every minute. That server is a single point
        of failure (F03), and a quiet one: if it&apos;s down at 02:00 the 02:00 job simply doesn&apos;t run, and classic cron doesn&apos;t run it later
        (indicative). Copying the crontab to a second server &quot;for safety&quot; runs every job twice.
      </>
    ),
    example: (
      <>
        The campus VM reboots for patches from 06:55 to 07:10: {b('10,000')} students get no 07:00 timetable email, and no error is raised anywhere. Same
        crontab on 2 VMs: {b('20,000')} emails every morning, 2 per student.
      </>
    ),
    gotcha:
      "Another fix is one scheduler process at a time, picked by leader election (F24), that reads the schedules and hands due jobs to a queue (F14). It works, but you must run the election; the job table below lets the database's claim do the coordinating instead.",
  },
  {
    title: '3. The job table',
    definition: (
      <>
        A <T k="jobTable">job table</T> keeps every scheduled run as a row: what to do, {code('next_run_at')}, {code('status')} (pending, running, done,
        dead), {code('attempts')}. The schedule lives in the database, which is already replicated (F09), not in one machine&apos;s file, so any worker on
        any machine can run any job. When a recurring job finishes, it gets its next {code('next_run_at')} from its cron expression.
      </>
    ),
    example: (
      <>
        Rows 41 and 43 are delayed jobs for Dec 14 09:00; row 42 ({code('0 2 * * *')}) runs at Dec 15 02:00, then gets Dec 16 02:00. With an index on{' '}
        {code('(status, next_run_at)')} (F04), asking for due jobs in a {b('1,000,000')}-row table where {b('10,000')} are due reads about 10,000 index
        entries, not 1,000,000 rows.
      </>
    ),
    gotcha: (
      <>
        Compute the next run from the schedule, not from &quot;finished + 1 day&quot;. A backup that finishes at 02:00:40 and sets {code('now() + 1 day')}{' '}
        drifts 40 s a day: 40 × 365 = {b('14,600 s')}, about {b('4 h')} a year.
      </>
    ),
  },
  {
    title: '4. Poll, then claim atomically',
    definition: (
      <>
        Each worker asks the table every <T k="poll">poll interval</T>: &quot;any pending jobs with {code('next_run_at ≤ now()')}?&quot; It then makes an{' '}
        <T k="claim">atomic claim</T>: one statement that makes the job its own only if nobody else has, F19&apos;s conditional update (
        {code("… WHERE id = 41 AND status = 'pending'")}: 1 row means yours) or {code('FOR UPDATE SKIP LOCKED')}, which skips rows other workers are
        taking.
      </>
    ),
    example: (
      <>
        Poll every 10 s: a job due at 09:00:00 whose worker last asked at 08:59:57 starts at 09:00:07, {b('7 s')} late; worst case {b('10 s')},{' '}
        {b('5 s')} on average. Cost: 10 workers ÷ 10 s = {b('1')} query/s, 86,400 a day, almost all answering &quot;nothing due&quot;. Poll every 0.1 s:{' '}
        {b('100')} queries/s, 8,640,000 a day.
      </>
    ),
    gotcha:
      "Skip the claim and W2 and W3 both see job 41 due at 09:00:07 and both send: Maya gets 2 reminders, F19's check-then-book race in job form. And polling faster than anyone can notice only spends database work: a 07:00 email that arrives at 07:00:10 is on time.",
  },
  {
    title: '5. Leases: when a worker dies holding a job',
    definition: (
      <>
        A worker can crash while holding a job, so a claim must not last forever. A <T k="lease">lease</T> is a claim with an expiry,{' '}
        {code('lease_until = now() + 5 min')}: finish in time and mark it done; if the lease passes and the job isn&apos;t done, the poll treats it as due
        again ({code("… OR (status = 'running' AND lease_until < now())")}). It is F19&apos;s hold, applied to a job.
      </>
    ),
    example: (
      <>
        W2 claims job 41 at 09:00:07 (lease until 09:05:07) and dies a second later. At 09:05:07 the lease runs out; W1&apos;s poll at 09:05:10 claims it as
        attempt 2: {b('5 min 10 s')} late, and nobody had to notice that W2 died.
      </>
    ),
    gotcha: (
      <>
        The lease must outlast the job. A 12-minute report on a 5-minute lease looks abandoned while still running: a second worker starts it at 5 min, a
        third at 10 min, so it runs {b('3')} times at once. Make the lease longer than the slowest normal run, or have the worker renew it every minute
        while it works (like F17&apos;s heartbeat).
      </>
    ),
  },
  {
    title: '6. At-least-once, so make every job idempotent',
    definition: (
      <>
        Leases and retries mean a job can run more than once: <T k="alo">at-least-once execution</T>, F14&apos;s at-least-once delivery seen from the
        job&apos;s side. You can&apos;t prevent the second run (the first worker may have died an instant after the email left), so make it harmless. Give
        each job&apos;s effect an <T k="idem">idempotency key</T> built from the job and its scheduled time, record it with a unique constraint when the
        effect happens, and check it first.
      </>
    ),
    example: (
      <>
        W2 sends Maya&apos;s reminder, records {code('reminder:maya:cs101:2026-12-15')}, then dies before marking 41 done. W1 re-runs it 5 minutes later,
        finds the key and only marks it done: {b('1')} email instead of {b('2')}. Daily timetable emails keyed {code('timetable:{student}:{date}')} for
        10,000 students: 10,000 keys × about 50 B = {b('500 KB')} a day (indicative).
      </>
    ),
    gotcha: (
      <>
        Build the key from the job and its <em>scheduled</em> time, never from the attempt or &quot;now&quot;: {code('timetable:maya:2026-12-14')} is the
        same on every retry, {code('timetable:maya:09:05:10')} isn&apos;t. This is F19&apos;s checkout key and F15&apos;s dedupe key again. A crash
        between &quot;email sent&quot; and &quot;key recorded&quot; can still send twice: duplicates become rare, not impossible.
      </>
    ),
  },
  {
    title: '7. Retries, backoff and the dead state',
    definition: (
      <>
        A failed job (the email provider is down) isn&apos;t deleted: {code('attempts')} goes up, the error goes in {code('last_error')}, and{' '}
        {code('next_run_at')} moves later by F15&apos;s exponential backoff. After {code('max_attempts')} the job is marked {code('dead')}, the job
        table&apos;s version of F14&apos;s dead-letter queue, and someone is alerted.
      </>
    ),
    example: (
      <>
        Max {b('5')} attempts with waits of 1, 2, 4 and 8 min: tries at 09:00, 09:01, 09:03, 09:07 and 09:15, a window of 1 + 2 + 4 + 8 = {b('15 min')},
        then {code('dead')}. If the provider is down from 09:00 to 09:10, the 09:00 reminders succeed on try 5 at 09:15 and {b('0')} go dead.
      </>
    ),
    gotcha: (
      <>
        Some jobs go stale: &quot;your exam is tomorrow&quot; retried after the exam started is worse than nothing. Give such jobs a deadline (
        {code('not after Dec 15 09:00')}) and mark them dead once it passes. And retrying on every poll with no backoff hammers a provider that is already
        down (F15).
      </>
    ),
  },
  {
    title: '8. The midnight herd, throughput and jitter',
    definition: (
      <>
        Throughput is plain arithmetic: workers × 60 ÷ job seconds jobs per minute. When many more jobs fall due at once than that, they queue and the last
        starts very late: a <T k="herd">thundering herd</T>, here because everyone picked 00:00. <T k="jitter">Jitter</T> spreads jobs over a window with
        a stable offset per job, such as {code('00:00 + (hash(student_id) mod 60) min')}.
      </>
    ),
    example: (
      <>
        10,000 jobs at 00:00, 2 s each, 10 workers: 10 × 60 ÷ 2 = {b('300')} jobs/min, so 10,000 ÷ 300 = 33.3 min: the last starts at about{' '}
        {b('00:33:20')} (plus up to one poll). Spread over 60 min: 10,000 ÷ 60 = {b('167')}/min, under 300, so every job starts within one poll of its own
        time, with the same 10 workers.
      </>
    ),
    gotcha: (
      <>
        Use a stable offset, not a fresh random time each night, so Maya&apos;s email arrives at the same 00:41 every day; keep the few jobs that truly need
        00:00 (closing exam submissions) separate. In a backlog the poll&apos;s {code('ORDER BY')} decides who waits: {code('ORDER BY priority, next_run_at')}{' '}
        lets a password reset jump 10,000 newsletters (priority), and fair share (taking turns per club) stops one club&apos;s 5,000 jobs starving everyone
        else.
      </>
    ),
  },
];

export const MYTHS: { myth: string; truth: ReactNode }[] = [
  {
    myth: 'Cron on one dependable server is good enough.',
    truth: (
      <>
        It is a single point of failure that fails silently: down at 02:00 means no 02:00 run and no error. The obvious backup, the same crontab on a
        second server, sends each of 10,000 students two emails every day.
      </>
    ),
  },
  {
    myth: 'A job scheduled for 09:00 starts at 09:00.',
    truth: (
      <>
        It starts at the next poll and only when a worker is free. With a 60 s poll it may start at 09:01:00, and behind 10,000 midnight jobs on 10 workers
        the last starts about {b('33 min 30 s')} late (Play&apos;s default).
      </>
    ),
  },
  {
    myth: 'Once a worker claims a job, it runs exactly once.',
    truth: (
      <>
        The claim is a lease: if the worker dies, or the job outlives its lease, another worker runs it again. Schedulers are at-least-once, so the
        job&apos;s effect needs an idempotency key.
      </>
    ),
  },
  {
    myth: 'Midnight is a harmless default for "once a day".',
    truth: (
      <>
        Everyone else picked it too: 30,000 jobs due in the same second keep 20 workers busy for {b('50 min')}. Spread over an hour, the same 20 workers
        start every job within {b('10 s')} of its time (Play: Everyone at midnight vs Spread over an hour).
      </>
    ),
  },
];

/* ---------- Play ---------- */

export const CONCEPT =
  "Tonight's midnight jobs. You set how many jobs are scheduled for midnight, how many workers run them, how widely the jobs are spread after 00:00, and how often each worker polls the job table. The sandbox shows how fast the workers get through the jobs, how long the batch takes, how late the worst and the average job start, how many \"anything due?\" queries the database answers all day, and what one crashed worker costs.";

export const IDEA: ReactNode =
  'workers finish W × 60 ÷ job seconds jobs a minute, so jobs that all fall due at once wait in a backlog, spreading them fixes that for free, and the poll interval trades seconds of lateness against queries per second all day.';

export const WORKLOAD: ReactNode[] = [
  <>
    {b('N')} jobs are scheduled for tonight; with Spread = 0 they are all due at {b('00:00:00')}, otherwise their due times are spread evenly over the
    first {b('S')} minutes (a stable hash offset per job).
  </>,
  <>
    Every job takes {b('2 s')} (build and send one email), and each worker runs {b('one job at a time')}, so a worker finishes {b('30')} jobs a minute.
  </>,
  <>
    A worker with nothing to do sleeps one poll interval {b('P')}, then asks again; a busy worker asks again the moment it finishes. Worst case for
    lateness: all workers have just polled when a job falls due, so it waits up to {b('P')}.
  </>,
  <>
    Jobs start in due order (oldest first). The model is a smooth flow of jobs, not one-by-one: it ignores the last job&apos;s own 2 s run time.
  </>,
  <>
    The database can spare {b('500')} queries/s for &quot;anything due?&quot; polling (the rest serves the app).
  </>,
  <>
    Every claim carries a {b('5-minute')} lease. A worker that crashes holds exactly the {b('1')} job it was running.
  </>,
];

export const WORKLOAD_NOTE =
  'All figures indicative. Lateness and polling are worst-case: all workers poll in step, and during a backlog adding P to the backlog is an upper bound. Default state: 10,000 jobs, 10 workers, spread 0 min, poll every 10 s.';

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'Everyone at midnight', input: { jobs: 30000, workers: 20, spreadMin: 0, pollMs: 10000 } },
  { name: 'Spread over an hour', input: { jobs: 30000, workers: 20, spreadMin: 60, pollMs: 10000 } },
  { name: 'Impatient pollers', input: { jobs: 10000, workers: 100, spreadMin: 5, pollMs: 100 } },
];

export const PRESET_TABLES: { name: string; rows: [string, string, string][] }[] = [
  {
    name: 'Everyone at midnight (30,000 jobs / 20 workers / 0 min / 10 s)',
    rows: [
      ['Due vs throughput', '20 × 60 ÷ 2 = 600/min; all due at once', '30,000 due at 00:00:00 · workers do 600/min (bad)'],
      ['Midnight batch takes', 'busyS = 30,000 × 2 ÷ 20 = 3,000 s; max(3,000, 0)', '50 min'],
      ['Worst lateness', 'backlog max(0, 3,000 − 0) = 3,000; + 10 = 3,010 s', '50 min 10 s (bad)'],
      ['Average lateness', '3,000 ÷ 2 + 10 ÷ 2 = 1,505 s', '25 min 5 s (bad)'],
      ['Polling load', '20 × 1000 ÷ 10,000 = 2; 2 ÷ 500', '2 queries/s · 0.4% of 500 (ok)'],
      ['If one worker crashes', '300 + 10 = 310 s', '1 job re-runs · up to 5 min 10 s late'],
    ],
  },
  {
    name: 'Spread over an hour (30,000 jobs / 20 workers / 60 min / 10 s)',
    rows: [
      ['Due vs throughput', '30,000 ÷ 60 = 500/min; 500 ÷ 600 = 83.3%', '500/min due · workers do 600/min (83.3%) (warn)'],
      ['Midnight batch takes', 'busyS 3,000; max(3,000, 60 × 60 = 3,600)', '1 h'],
      ['Worst lateness', 'backlog max(0, 3,000 − 3,600) = 0; + 10', '10 s (ok)'],
      ['Average lateness', '0 + 10 ÷ 2', '5 s (ok)'],
      ['Polling load', 'as preset 1', '2 queries/s · 0.4% of 500 (ok)'],
      ['If one worker crashes', '300 + 10', '1 job re-runs · up to 5 min 10 s late'],
    ],
  },
  {
    name: 'Impatient pollers (10,000 jobs / 100 workers / 5 min / 0.1 s)',
    rows: [
      ['Due vs throughput', '100 × 30 = 3,000/min; 10,000 ÷ 5 = 2,000/min; 2,000 ÷ 3,000 = 66.7%', '2,000/min due · workers do 3,000/min (66.7%) (ok)'],
      ['Midnight batch takes', 'busyS = 10,000 × 2 ÷ 100 = 200 s; max(200, 300)', '5 min'],
      ['Worst lateness', 'backlog max(0, 200 − 300) = 0; + 0.1', '100 ms (ok)'],
      ['Average lateness', '0 + 0.1 ÷ 2 = 0.05 s', '50 ms (ok)'],
      ['Polling load', '100 × 1000 ÷ 100 = 1,000 > 500 (200%)', '1,000 queries/s · database overloaded (saturated) (bad)'],
      ['If one worker crashes', '300 + 0.1 = 300.1 s → 300 s', '1 job re-runs · up to 5 min late'],
    ],
  },
];

export const DEFAULT_NOTE =
  'Default state (no preset): 10,000 jobs, 10 workers, spread 0 min, poll 10 s → 10,000 due at 00:00:00 · workers do 300/min; batch 10,000 × 2 ÷ 10 = 2,000 s = 33 min 20 s; worst 2,000 + 10 = 33 min 30 s; average 1,000 + 5 = 16 min 45 s; polling 10 ÷ 10 = 1 query/s · 0.2% of 500; crash up to 5 min 10 s late; workers needed for 15 min = ceil(20,000 ÷ 890) = 23.';

export const MISSIONS: ReactNode[] = [
  <>
    Load {b('Everyone at midnight')}: the last job starts {b('50 min 10 s')} late. Set Spread to <em>5 min</em>: still {b('45 min 10 s')}, because
    6,000/min fall due against 600/min of workers. <em>30 min</em>: {b('20 min 10 s')}. <em>60 min</em>: {b('10 s')}, with the same 20 workers at 83.3%. A
    spread helps fully once due-per-minute drops below the workers&apos; rate.
  </>,
  <>
    Load {b('Everyone at midnight')} and raise Workers to 40: {b('25 min 10 s')}; to 100: {b('10 min 10 s')}. Try 67: {b('15 min 6 s')}; 68:{' '}
    {b('14 min 52 s')}, the fewest that start every job within 15 minutes with no spread. Mission 1&apos;s 60-minute spread with the original 20 workers
    beat all of them.
  </>,
  <>
    Load {b('Impatient pollers')}: {b('1,000')} queries/s, double what the database can spare ({b('saturated')}), to keep jobs {b('100 ms')} late. Set
    Poll interval to <em>1 s</em>: {b('100/s (20%)')}, worst {b('1 s')}. <em>10 s</em>: {b('10/s (2%)')}, worst {b('10 s')}. <em>60 s</em>:{' '}
    {b('1.7/s (0.3%)')}, worst {b('1 min')}, average {b('30 s')}. Pick the longest interval your users won&apos;t notice.
  </>,
];

export const MISSION_ARITHMETIC =
  'Mission 1: S 5: busy 3,000 − 300 = 2,700 + 10 = 2,710 s; due 30,000 ÷ 5 = 6,000/min (1,000%). S 30: 3,000 − 1,800 = 1,200 + 10 = 1,210 s; due 1,000/min (166.7%). S 60 as preset 2. Mission 2: W 40: 60,000 ÷ 40 = 1,500 + 10 = 1,510 s; W 100: 600 + 10 = 610 s, polling 10/s. W 67: 60,000 ÷ 67 = 895.52 + 10 = 905.52 → 906 s; W 68: 882.35 + 10 = 892.35 → 892 s; needW = ceil(60,000 ÷ 890) = ceil(67.42) = 68. Mission 3: P 1 s: 100 × 1000 ÷ 1,000 = 100; 100 ÷ 500 = 20%; worst 0 + 1; avg 0.5 s → 500 ms. P 10 s: 10/s; avg 5 s. P 60 s: 100 × 1000 ÷ 60,000 = 1.67 → 1.7/s; 0.33% → 0.3%; worst 60 s → 1 min; avg 30 s.';

/* ---------- Compare & Bridge ---------- */

export const RULE_OF_THUMB: string[] = [
  'Keep schedules as rows in a job table (next_run_at, status, attempts, lease_until), not in one machine\'s crontab, and let any worker take a due row with an atomic claim.',
  'Assume every job runs twice sooner or later: key its effect by job + scheduled time, give claims a lease longer than the job, and retry with backoff up to a limit, then mark it dead and alert.',
  'Size workers from jobs due per minute ÷ (60 ÷ job seconds), spread anything that doesn\'t need the exact minute with a stable offset, and poll as slowly as your users can tolerate.',
];

export const TOOLS_NOTE = 'Indicative; from memory, not verified against sources.';

export const TOOLS: { tool: string; kind: ReactNode; good: ReactNode; watch: ReactNode }[] = [
  {
    tool: 'cron / systemd timers (oss)',
    kind: 'The built-in Unix schedulers: crontab lines, or systemd timer units, on one machine',
    good: 'Zero setup for a few jobs on one server; systemd can run a missed timer at next boot (Persistent=true, indicative)',
    watch: 'One machine: a job due while it is down is missed (classic cron) or run late; the same crontab on two machines runs everything twice; no retries or history',
  },
  {
    tool: 'Kubernetes CronJob (oss)',
    kind: 'Creates a Kubernetes Job from a cron expression',
    good: 'Runs on any node of the cluster; concurrencyPolicy (Allow / Forbid / Replace) decides what happens if the last run is still going',
    watch: 'Documented as roughly once per scheduled time: a run can be created twice or not at all, so jobs must be idempotent; many missed runs → only the latest is started (indicative)',
  },
  {
    tool: 'Quartz Scheduler, clustered JDBC mode (oss)',
    kind: 'A Java scheduling library that keeps its triggers in database tables, shared by several app nodes',
    good: 'Cron and one-off triggers inside a Java app with no extra service; nodes coordinate through database row locks; per-trigger "misfire" rules for late runs',
    watch: 'The nodes\' clocks must agree (indicative); every node polls the same tables, so the database is the bottleneck as nodes grow',
  },
  {
    tool: 'Sidekiq scheduled jobs / Celery beat (oss)',
    kind: 'Background-job libraries (F06) with delayed jobs (perform_in, apply_async(eta=…)) and periodic tasks, usually on Redis',
    good: 'Delayed one-off jobs with automatic retries and backoff in a few lines (Sidekiq retries about 25 times by default, indicative)',
    watch: 'Celery beat is one process: run two and every periodic task runs twice, and ticks missed while it is down are not caught up (indicative)',
  },
  {
    tool: 'AWS EventBridge Scheduler (managed)',
    kind: 'A managed service for cron, rate and one-time schedules that calls a target (a function, a queue)',
    good: 'Millions of schedules with nothing to run; a flexible time window spreads invocations (built-in jitter); retries and a dead-letter queue',
    watch: 'At-least-once delivery: the target must dedupe on schedule + time; you pay per invocation (indicative)',
  },
  {
    tool: 'Temporal / Apache Airflow (oss)',
    kind: 'Workflow engines: schedules that start multi-step workflows (Temporal) or task graphs (Airflow DAGs)',
    good: 'Long pipelines with steps, dependencies, retries per step and history; explicit policies for runs missed during an outage',
    watch: 'Far more machinery than "send an email at 07:00"; each has its own servers and database to run',
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-16-job-scheduler',
  translations: [
    { intuition: '"The ward chart any nurse can read"', mastery: 'Durable schedule store and run ledger; a Postgres job table claimed with FOR UPDATE SKIP LOCKED' },
    { intuition: '"Initials stop counting after 15 minutes"', mastery: "Lease with a TTL; a fencing term so the run ledger rejects a deposed leader's late launches" },
    { intuition: '"Check the patient\'s record before every dose"', mastery: 'At-least-once launch with side effects keyed by (job_id, scheduled_time)' },
    {
      intuition: '"Don\'t give every patient their dose at 08:00"',
      mastery: 'Launch spread sized from downstream capacity, W ≥ h·N·D·q / C_db; stable hash offset vs random jitter',
    },
    {
      intuition: '"What about doses missed while the ward was closed?"',
      mastery: 'Catch-up policy: run every missed, latest only, or skip with a starting deadline',
    },
    { intuition: '"One head nurse hands out the rounds"', mastery: 'Leader-elected scheduler that records launch intent before launching (consensus, F24 / M15)' },
  ],
  changes: [
    'One table polled by every worker stops scaling, so launching is split across shards or a leader-elected scheduler that writes "launching job@time" before each launch, so a new leader looks up what happened instead of guessing.',
    'A scheduler outage leaves hours of missed runs, so every job class needs an explicit catch-up policy (run every missed, latest only, or skip), because "run them all" turns a 24-hour outage into 24 midnight herds at once.',
    'The spread window is sized from what the downstream database can take, not from how many workers you can add, and exact-time jobs get their own small budget, with clock skew between scheduler machines handled explicitly.',
  ],
};

/* ---------- Practice ---------- */

const Q = 'f25-job-scheduler-101-q';

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${Q}1`,
    kind: 'scenario',
    question:
      'The campus app sends each of 10,000 students a 07:00 timetable email from a crontab line on one VM. Last Monday the VM rebooted for patches from 06:55 to 07:10 and nobody got an email; nothing alerted. A teammate proposes copying the crontab to a second VM. What is the best fix?',
    options: [
      { id: 'a', text: 'A. Copy the crontab to a second VM so one of them is always up at 07:00.' },
      {
        id: 'b',
        text: 'B. Move the schedule into a job table; workers on any machine poll for due rows, claim each atomically, and key every email by student + date.',
        correct: true,
      },
      { id: 'c', text: 'C. Add a second crontab line at 07:15 that runs the job again in case 07:00 was missed.' },
      { id: 'd', text: 'D. Move cron to a bigger, more reliable VM.' },
    ],
    hint: 'What happens on a normal day, when both copies (or both lines) work?',
    explanation:
      'With the job table, any worker on any machine can run the 07:00 jobs, the atomic claim stops two workers taking the same row, and the key makes a re-run harmless (B). A runs the job on both VMs every normal morning: 20,000 emails, 2 per student. C sends a second batch at 07:15 every day the 07:00 run worked, which is almost every day. D is still one machine: the next patch reboot at 07:00 misses the run just as silently.',
  },
  {
    id: `${Q}2`,
    kind: 'scenario',
    question:
      'Workers claim "build and email the semester report" jobs with a 5-minute lease. A report usually takes 12 minutes. Students start receiving the same report two or three times. What is happening, and what is the best fix?',
    options: [
      {
        id: 'a',
        text: 'A. The lease is shorter than the job: at 5 and 10 minutes the running job looks abandoned and other workers start it again. Make the lease longer than the slowest normal run (say 20 min) or renew it every minute while working, and key the email by report + date.',
        correct: true,
      },
      { id: 'b', text: 'B. The database is losing claims under load; move the job table to a different database.' },
      { id: 'c', text: 'C. Workers poll too often; poll every 60 s instead of every 10 s.' },
      { id: 'd', text: 'D. Remove leases: once claimed, a job stays claimed until its worker marks it done.' },
    ],
    hint: 'At minute 6, what does a polling worker see in lease_until for a report that is still being built?',
    explanation:
      'lease_until passed at 5 min, so the poll treats the job as due again while the first worker is still working; at 10 min a third starts (A). A longer or renewed lease stops the overlap, and the key catches any duplicate that still slips through. B: the claims worked exactly as written; the lease told everyone the job was free. C only delays each extra start by up to a minute; the second and third copies still run. D fixes the overlap but a worker that crashes mid-report leaves the job claimed forever, and no student gets a report.',
  },
  {
    id: `${Q}3`,
    kind: 'scenario',
    question:
      '12,000 reminder jobs are all due at 20:00:00. Each takes 3 s, and 10 workers each run one job at a time, polling every 10 s. In the worst case, when does the last reminder start?',
    options: [
      { id: 'a', text: 'A. About 20:00:10: workers poll every 10 s, so every job starts within 10 s.' },
      { id: 'b', text: 'B. About 21:00:10.', correct: true },
      { id: 'c', text: 'C. About 06:00:10 the next morning.' },
      { id: 'd', text: 'D. About 20:06:10.' },
    ],
    hint: 'Jobs per minute = workers × 60 ÷ job seconds; then add one poll interval.',
    explanation:
      "Each worker finishes 60 ÷ 3 = 20 jobs a minute, so 10 workers do 200/min; 12,000 ÷ 200 = 60 min of backlog, plus up to 10 s for the first poll: 21:00:10 (B). Spreading the reminders over 19:00–20:00 at 200/min would keep up exactly (100% busy), so 90 minutes or 15 workers would leave headroom. A counts only the poll wait and forgets that 10 workers can't start 12,000 jobs at once. C adds up all the work (12,000 × 3 s = 10 h) as if one worker did it. D divides by the workers twice (12,000 ÷ (10 × 200)).",
  },
  {
    id: `${Q}4`,
    kind: 'scenario',
    question:
      "200 workers poll the job table every 0.5 s. At 03:00, when almost nothing is due, the database is busy answering \"nothing due\" and the app's own queries slow down. The jobs are reminders and reports, where a few seconds late is fine. What is the best fix?",
    options: [
      { id: 'a', text: 'A. Poll every 5 s: 40 queries/s instead of 400, and jobs start at most 5 s late.', correct: true },
      { id: 'b', text: 'B. Send the polling queries to a read replica (F09) so the primary is left alone.' },
      { id: 'c', text: 'C. Add 200 more workers so jobs finish faster.' },
      { id: 'd', text: 'D. Drop the index on (status, next_run_at) so claims write less.' },
    ],
    hint: 'Polling load is workers ÷ poll interval. Who needs a job to start within half a second?',
    explanation:
      "200 ÷ 0.5 = 400 queries/s, almost all empty; 200 ÷ 5 = 40/s, 10× less, and 5 s of lateness doesn't matter for reminders or reports (A). B moves the reads, but the claim is a write and must go to the primary, and a lagging replica (F09) shows rows that were already claimed, so claims fail more often. C doubles the polling to 800/s. D makes every poll scan the whole table instead of a small index range, so each of those 400 queries/s gets far more expensive.",
  },
];

export const DESIGN: { prompt: ReactNode; numbers: ReactNode; walkthrough: ReactNode[]; rubric: string[] } = {
  prompt: (
    <>
      &quot;CampusDay&quot; sends every student a {b('daily timetable email')} in the morning and an {b('exam reminder 24 h before')} each exam. It has{' '}
      {b('10,000')} users today and plans for {b('1,000,000')}. Design the job table, the workers, the poll interval, the lease length, the spread window,
      retries and the idempotency key. Compute how long the morning batch takes at 1,000,000 users if every email is due at 07:00 sharp, how many workers
      keep every email within 15 minutes, and how a spread window changes that. Show the arithmetic.
    </>
  ),
  numbers: (
    <>
      Each email job takes {b('1 s')} (render, then hand to the email provider). Each worker process runs {b('10')} jobs at once (F06&apos;s async I/O), so
      it finishes 10 × 60 ÷ 1 = {b('600')} jobs a minute. Workers poll every {b('5 s')}. The database can spare {b('500')} queries/s for polling. In exam
      weeks each student has {b('1')} exam a day, half at 09:00 and half at 14:00. Run workers at ≤ {b('80%')} busy. All figures indicative.
    </>
  ),
  walkthrough: [
    <>
      {b('Table.')} {code('jobs(id, kind, run_key, payload, next_run_at, status, attempts, max_attempts, locked_by, lease_until, last_error)')}, index on{' '}
      {code('(status, next_run_at)')} (F04). Each student has one recurring {code('daily_timetable')} row; each exam registration inserts one delayed{' '}
      {code('exam_reminder')} row with {code('next_run_at')} = exam time − 24 h. After a timetable job runs, its next {code('next_run_at')} comes from the
      schedule (tomorrow, same offset), not from {code('now() + 1 day')}.
    </>,
    <>
      {b('Today, 07:00 sharp.')} 10,000 ÷ 600 = 16.7 min for 1 worker: the last email starts {b('16 min 45 s')} late (1,000 s + 5 s), over 15 min. With{' '}
      {b('2')} workers: 500 + 5 = {b('8 min 25 s')}. Run 2 anyway, on different machines, so one crash doesn&apos;t stop the batch.
    </>,
    <>
      {b('1,000,000 at 07:00 sharp.')} W workers start the last email after 1,000,000 ÷ (600 × W) min + 5 s. 111 workers: 1,000,000 ÷ 66,600 = 15.02 min
      + 5 s = {b('15 min 6 s')}; {b('112')} workers: 1,000,000 ÷ 67,200 = 14.88 min + 5 s = {b('14 min 58 s')}. So 112 worker processes, busy 15 minutes a
      day and idle the other 23 h 45 min, and about 67,200 × 2 ÷ 60 = {b('2,240')} database writes/s (claim + done per job) during those 15 minutes.
    </>,
    <>
      {b('Spread instead (jitter).')} Promise &quot;your timetable arrives between 06:30 and 07:00&quot; and set{' '}
      {code('next_run_at = 06:30 + (hash(student_id) mod 1,800) s')}. Due rate 1,000,000 ÷ 30 = {b('33,333')}/min ÷ 600 = 55.6 workers at 100%; at ≤ 80%,
      33,333 ÷ 480 = 69.4 → {b('70')} workers. Each email starts within one poll (≤ 5 s) of its own slot, every one is out by 07:00, and database writes drop
      to 33,333 × 2 ÷ 60 = {b('1,111/s')}. A 60-minute window (06:00–07:00) needs 16,667 ÷ 480 = 34.7 → {b('35')}.
    </>,
    <>
      {b('Exam reminders.')} 500,000 reminders fall due at 09:00 and 500,000 at 14:00: two more herds. Spread each over the half hour before (08:30–09:00 and
      13:30–14:00; still about 24 h ahead): 500,000 ÷ 30 = {b('16,667')}/min, so the same 70 workers (42,000/min) are {b('39.7%')} busy. Give each reminder a
      deadline of the exam start: past it, mark it {code('dead')} instead of sending.
    </>,
    <>
      {b('Polling.')} 70 workers ÷ 5 s = {b('14')} queries/s, {b('2.8%')} of the 500/s budget. Today&apos;s 2 workers: 0.4/s. A 0.1 s poll with 70 workers
      would be 700/s, over budget, to save at most 5 s on an email nobody reads that fast.
    </>,
    <>
      {b('Claims and leases.')} Claim with {code("UPDATE … WHERE id = ? AND status = 'pending'")} or {code('SELECT … LIMIT 10 FOR UPDATE SKIP LOCKED')}{' '}
      (F19). Lease {b('2 min')}: far longer than a 1 s job and longer than the email provider&apos;s 30 s timeout (indicative). A worker that dies holds up
      to 10 jobs; they are re-claimed within 2 min + 5 s, still before 07:00 for anything claimed before 06:57:55.
    </>,
    <>
      {b('Idempotency.')} {code('run_key')} = {code('timetable:{student_id}:{date}')} or {code('reminder:{student_id}:{exam_id}')}, stored in a{' '}
      {code('sent')} table with a unique constraint right after the provider accepts, checked before sending, and also passed to the provider as its
      idempotency key if it supports one (indicative). 1,000,000 keys × about 50 B = {b('50 MB')} a day; keep 7 days, {b('350 MB')}.
    </>,
    <>
      {b('Retries.')} On a temporary error: {code('attempts + 1')}, {code('next_run_at')} += 1, 2, 4, 8 min (F15), max {b('5')} attempts (a 15-minute
      window), then {code('dead')} with an alert. A 10-minute provider outage at 06:30 delays those emails but sends none twice and kills none.
    </>,
    <>
      {b('Why not one scheduler box.')} A single cron VM misses the morning if it&apos;s down at the wrong minute, and a leader-elected scheduler (F24)
      needs election machinery you don&apos;t otherwise run; the job table plus atomic claims lets any of the 70 workers do the work.
    </>,
  ],
  rubric: [
    'You stored schedules as rows (recurring and delayed), with an index for "due now", and computed the next run from the schedule.',
    'You claimed jobs atomically with a lease longer than the job, and said what happens when a worker dies.',
    'You keyed each email by student + date (or exam) and explained why the key must not include the attempt time.',
    'You computed the 07:00-sharp batch time and the workers it needs (112 at 1,000,000), then showed how a spread window cuts that (70 at 80%).',
    'You chose a poll interval from tolerable lateness vs queries per second, and set max attempts, backoff, a deadline for reminders and a dead state with an alert.',
  ],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'Cron expression', def: DEFS.cron },
  { term: 'Delayed job', def: DEFS.delayed },
  { term: 'Job table', def: DEFS.jobTable },
  { term: 'Poll interval', def: DEFS.poll },
  { term: 'Atomic claim', def: DEFS.claim },
  { term: 'Lease', def: DEFS.lease },
  { term: 'At-least-once execution', def: DEFS.alo },
  { term: 'Idempotency key', def: DEFS.idem },
  { term: 'Thundering herd', def: DEFS.herd },
  { term: 'Jitter', def: DEFS.jitter },
];
