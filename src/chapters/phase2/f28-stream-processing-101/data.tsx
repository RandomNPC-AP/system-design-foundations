import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import { LATE_TAP_IDS, TAPS, fmtClock, type SimInput } from './sim';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  batch:
    'Running a job over a finished, bounded set of data, such as yesterday\'s file, at a set time (say 02:00); results arrive hours after the events.',
  stream:
    'Running a job continuously over an unbounded stream of events, updating results as each event arrives, so answers come seconds after the events.',
  stateful:
    "A step in a stream job that remembers something between events, such as a running count per student; that memory (its state) must be saved so a crash doesn't lose it.",
  window:
    'A time bucket a stream job groups events into before counting them, such as 10:00–10:01; tumbling windows don\'t overlap, sliding ones do, and session windows end after a gap with no events.',
  eventTime:
    "When the event actually happened, as stamped by the device that made it (the phone's tapped_at); the right time to put an event in a window.",
  processingTime:
    'When the stream job happens to receive or handle the event; it depends on network delays, outages and restarts, not on when the event happened.',
  watermark:
    "The stream job's running estimate that \"I have now seen every event up to time T\", usually the newest event time seen minus a fixed delay; when it passes a window's end, the window's first result is sent.",
  lateness:
    "How long after a window's watermark has passed its end the job keeps the window's count so a late event can still be added and a corrected result sent; events later than that are dropped.",
  checkpoint:
    "A saved copy of a stream job's state (its counters) together with its offset in every partition, taken every few seconds or minutes; after a crash the job restores both and replays the log from that offset.",
  backpressure:
    'When a slow step (often the sink) makes the steps before it slow down and read less, so unprocessed events wait in the log as lag instead of piling up in memory.',
} as const;

type DefKey = keyof typeof DEFS;

function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const code = (s: string) => <code className="font-mono text-xs">{s}</code>;
const b = (s: ReactNode) => <strong className="font-medium text-zinc-100">{s}</strong>;

export const SUMMARY =
  'Process each event as it arrives: count taps per minute in windows, decide which clock a tap belongs to, wait just long enough for late taps, and survive a crash without counting anything twice.';

export const PREREQS: ReactNode[] = [
  'From F14: a Kafka topic is a log split into partitions; a key picks the partition, each consumer keeps an offset (bookmark), and a crash before a commit means some messages are processed again.',
  <>
    From F25: a <T k="batch">batch job</T> is a job a scheduler runs at a time (&quot;every day at 02:00&quot;) over everything that piled up since the last
    run.
  </>,
  <>
    CS basics: SQL {code('GROUP BY')} counts rows per group; a hash map of key → count does the same in a loop, one row at a time.
  </>,
];

export const TOY_NOTE: ReactNode = (
  <>
    All delays, checkpoint intervals, worker speeds, state sizes and event rates are {b('indicative')} toy constants (stated in the Play tab), chosen so the
    arithmetic is easy to check by hand. The sandbox replays one fixed list of 20 taps, so every window count is exact. Real engines (Flink, Kafka Streams,
    Spark) differ in defaults and details.
  </>
);

export const ANALOGY: ReactNode =
  "A motorway toll counter reports cars per 5 minutes. Each car's ticket is stamped with the time it entered the motorway (event time), but the counter only sees it when it reaches the booth (processing time); a car stuck behind a breakdown arrives 8 minutes late, after the 10:00–10:05 total has already been sent. So the counter waits 2 extra minutes before closing each bucket, sends a corrected total if a straggler still turns up, and writes its running totals on a whiteboard every hour so a new attendant can carry on after a shift change. The analogy breaks down on speed and scale: a stream job does this for millions of events a second, across many booths at once.";

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: (
      <>
        A nightly <T k="batch">batch job</T> counts yesterday&apos;s library taps at 2 am, so &quot;how busy is the library now?&quot; is answered 16 hours
        late. Counting each tap when it arrives is fast, but taps arrive late and out of order, and a crashed counter forgets its totals.
      </>
    ),
  },
  {
    label: 'Fix',
    body: (
      <>
        <T k="stream">Stream processing</T>: read the log (F14) continuously, keep running counts per key in memory, group them into time{' '}
        <T k="window">windows</T> by when each tap <em>happened</em> (<T k="eventTime">event time</T>), wait a little for stragglers using a{' '}
        <T k="watermark">watermark</T>, and save counts plus the log position together in regular <T k="checkpoint">checkpoints</T> so a restart neither
        loses nor double-counts.
      </>
    ),
  },
  {
    label: 'When not to use it',
    body: 'If a result can be an hour old (monthly reports, invoices, yesterday\'s totals), a batch job or a SQL GROUP BY is simpler, cheaper and easier to fix. At 10,000 users, a query every minute often does the job.',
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
    Toy setup: {b('TapIn')}, a campus app. Students tap their phone on the library door reader, the phone sends {code('{student, tapped_at}')} to a Kafka
    topic keyed by student (F14), and a stream job counts {b('taps per minute')} per student and in total. Times are written {code('mm:ss')} after 10:00:00
    where it helps (01:52 = 10:01:52). &quot;Event time&quot; = when the tap happened (the phone&apos;s stamp); &quot;arrival&quot; = when the job received
    it. The sandbox replays the 20 taps below in {b('arrival')} order.
  </>
);

const amber = (s: string) => <span className="text-amber-400">{s}</span>;

const TAP_ROWS: ReactNode[][] = TAPS.map((t) => {
  const late = LATE_TAP_IDS.includes(t.id);
  const delay = t.at - t.et;
  return [
    String(t.id),
    t.user,
    fmtClock(t.et),
    late ? amber(fmtClock(t.at)) : fmtClock(t.at),
    late ? amber(`${delay} s`) : `${delay} s`,
    t.note,
  ];
});

export const TOY_TABLES: ToyTable[] = [
  {
    title: 'The 20 taps (listed by tap id)',
    note: 'Per student: ana 9 taps (1, 4, 7, 8, 10, 11, 14, 17, 20), ben 4 (5, 13, 16, 19), chen 7 (2, 3, 6, 9, 12, 15, 18). All 20 arrival times are distinct, so the replay order is unambiguous. Amber rows are the three late taps.',
    head: ['Tap', 'Student', 'Event time', 'Arrival', 'Delay', 'Note'],
    rows: TAP_ROWS,
  },
  {
    title: 'True taps per minute vs counted by arrival (card 5)',
    note: 'True = by event time. A window 10:00–10:01 includes 10:00:00 and excludes 10:01:00. By arrival, 5 of 20 taps land in the wrong minute: taps 5, 7, 10, 12, 17.',
    head: ['Window', 'True taps (event time)', 'Taps', 'Counted by arrival', 'Arrival taps'],
    rows: [
      ['10:00–10:01', '7', '1–7', '5', '1, 2, 3, 4, 6'],
      ['10:01–10:02', '5', '8–12', '4', '7, 8, 9, 11'],
      ['10:02–10:03', '5', '13–17', '5', '12, 13, 14, 15, 16'],
      ['10:03–10:04', '2', '18, 19', '4', '5, 17, 18, 19'],
      ['10:04–10:05', '1', '20', '2', '10, 20'],
    ],
  },
  {
    title: 'Tumbling vs sliding windows, by event time (card 4)',
    note: 'Sliding windows are 2 minutes long and start every minute, so each tap lands in 2 of them: 40 in all, 7 + 5 + 5 + 2 + 1 = 20 taps counted twice.',
    head: ['Sliding window', 'True taps'],
    rows: [
      ['09:59–10:01', '7'],
      ['10:00–10:02', '12'],
      ['10:01–10:03', '10'],
      ['10:02–10:04', '7'],
      ['10:03–10:05', '3'],
      ['10:04–10:06', '1'],
    ],
  },
  {
    title: 'Session windows by hand: ana\'s first five taps, 30 s gap (card 4)',
    note: 'A session ends when the next tap comes 30 s or more after the last. The gap to tap 7 is 33 s, so a new session starts there: 2 visits. Sessions are taught, not simulated: you only know a session has ended once the gap has passed.',
    head: ['Tap', 'Event time', 'Gap since previous tap', 'Session'],
    rows: [
      ['1', '10:00:05', '—', 'session 1'],
      ['4', '10:00:25', '20 s (under 30 s: same session)', 'session 1: {10:00:05, 10:00:25}'],
      ['7', '10:00:58', '33 s (30 s or more: new session)', 'session 2'],
      ['8', '10:01:05', '7 s', 'session 2'],
      ['10', '10:01:10', '5 s', 'session 2: {10:00:58, 10:01:05, 10:01:10}'],
    ],
  },
];

export const TRACE_TITLE =
  'Toy setup: TapIn, tumbling 1-minute windows by event time, watermark = newest event time seen − 10 s, allowed lateness 2 min. Follow ben\'s tap 5, made on the metro.';

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Tap with no signal',
    detail: (
      <>
        Ben taps at {b('10:00:30')} (event time). His phone has no signal, so it keeps the tap and retries. It reaches the topic at {b('10:03:00')}:{' '}
        {b('150 s')} late.
      </>
    ),
  },
  {
    label: 'Window already sent',
    detail: (
      <>
        The job sent &quot;10:00–10:01: {b('6')} taps&quot; at 10:01:16, when the watermark passed 10:01:00 (newest event time 10:01:15 − 10 s = 10:01:05).
        Ben&apos;s tap wasn&apos;t in it.
      </>
    ),
  },
  {
    label: 'Check the watermark',
    detail: (
      <>
        Now the newest event time seen is 10:02:45, so the watermark is {b('10:02:35')}. The 10:00–10:01 window ended at 10:01:00, so this tap is{' '}
        {b('late')}.
      </>
    ),
  },
  {
    label: 'Within allowed lateness',
    detail: (
      <>
        The window is kept until the watermark passes 10:01:00 + 2 min = {b('10:03:00')}. 10:02:35 is earlier, so the tap is added and a corrected result
        goes out: {b('7')} taps. With 30 s of lateness the window would have closed at 10:01:30 and the tap would be {b('dropped')}.
      </>
    ),
  },
  {
    label: 'Checkpoint',
    detail: (
      <>
        At 10:04:00 the job saves its open counters ({b('7')} right now, one per student per open window: 10:01 ×2, 10:02 ×3, 10:03 ×2) and its offset in
        each partition. If it crashes, it restarts from that saved point instead of from zero.
      </>
    ),
  },
];

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: '1. Batch vs stream',
    definition: (
      <>
        <T k="batch">Batch processing</T> runs over a finished pile of data at a set time. <T k="stream">Stream processing</T> reads an unbounded log (F14&apos;s
        log, with no last line) and updates results as each event arrives.
      </>
    ),
    example: (
      <>
        Tap 1 happens at 10:00:05. A batch job at 02:00 the next night reports it about {b('16 h')} later (15 h 59 min 55 s). The stream job reports it at
        10:01:16 with the 10:00–10:01 count: {b('71 s')} later.
      </>
    ),
    gotcha:
      'Batch is easier to get right: the data is complete when the job starts, and a bug fix is "run it again". A stream job never sees "all the data", so every result is "as far as I know so far". Many teams run both: a stream for now, a nightly batch to correct the history (F29 names this pattern).',
  },
  {
    title: '2. Stateless vs stateful steps',
    definition: (
      <>
        A stateless step looks at one event at a time and needs no memory: a filter (drop test taps) or a map (turn a door id into a building name). A{' '}
        <T k="stateful">stateful operator</T> remembers something between events, such as a count per student.
      </>
    ),
    example: (
      <>
        Filter out the 2 taps from a test door: 20 in, {b('18')} out, and a restart can begin on any event. Count per student after all 20 taps: a small hash
        map, {code('{ana: 9, ben: 4, chen: 7}')}. Lose the map and the counts restart at 0.
      </>
    ),
    gotcha:
      'The state is the hard part. It lives in RAM (or on local disk) on one worker, it grows with the number of keys, and it must survive crashes (card 8). A stateless job can simply be restarted; a stateful one must be restored.',
  },
  {
    title: '3. Keys, parallelism and backpressure',
    definition: (
      <>
        A stream job runs one worker per partition (F14), and the topic&apos;s key decides which partition, and so which worker, sees an event (F10&apos;s{' '}
        {code('hash(key) mod N')}). Key by whatever the state is about, so one student&apos;s counter lives on one worker.{' '}
        <T k="backpressure">Backpressure</T> is what happens when a later step is slower: earlier steps slow down too.
      </>
    ),
    example: (
      <>
        3 partitions keyed by student: ana → P0, ben → P1, chen → P2. All {b('9')} of ana&apos;s taps reach worker 0, which alone holds her count. Sent
        round-robin instead, her taps split about 3 / 3 / 3 over three workers and no worker knows she tapped 9 times. Backpressure: the job could produce 80
        results/s but the database sink accepts 50/s, so the job reads only 50/s and the other {b('30/s')} wait in Kafka as consumer lag (F14): {b('1,800')}{' '}
        after a minute, safe on disk, not in RAM.
      </>
    ),
    gotcha:
      "A key that gets far more events than others (one door, one celebrity: F10's hot key) pins one worker however many you add. And backpressure only buys time: if the sink is slower on average, lag grows until retention deletes unread events (F14).",
  },
  {
    title: '4. Windows: tumbling, sliding, session',
    definition: (
      <>
        A <T k="window">window</T> is a time bucket. Tumbling windows are fixed and don&apos;t overlap (10:00–10:01, 10:01–10:02). Sliding (or hopping) windows
        overlap: 2 minutes long, starting every 1 minute, so each tap lands in {b('2')}. Session windows are per key and end after a gap with no events (here
        30 s).
      </>
    ),
    example: (
      <>
        Tumbling, by event time: {b('7, 5, 5, 2, 1')} (20 in all). Sliding 2 min every 1 min: 09:59–10:01 {b('7')}, 10:00–10:02 {b('12')}, 10:01–10:03{' '}
        {b('10')}, 10:02–10:04 {b('7')}, 10:03–10:05 {b('3')}, 10:04–10:06 {b('1')}: {b('40')} in all, each tap counted twice. Session, 30 s gap, ana&apos;s
        first five taps (10:00:05, :25, :58, 10:01:05, :10): {b('{:05, :25}')} then a 33 s gap, then {b('{:58, 1:05, 1:10}')}: 2 visits.
      </>
    ),
    gotcha:
      'Pick the window by the question. "Taps per minute" is tumbling; "taps in the last 2 minutes, updated every minute" is sliding (and costs 2 counters per tap); "how long was each visit?" is a session, whose end you only know once the gap has passed.',
  },
  {
    title: '5. Event time vs processing time',
    definition: (
      <>
        <T k="eventTime">Event time</T> is when the tap happened. <T k="processingTime">Processing time</T> is when the job sees it. Counting by processing
        time is simpler and never waits, but every delay moves taps into the wrong window.
      </>
    ),
    example: (
      <>
        By arrival minute: {b('5, 4, 5, 4, 2')} instead of 7, 5, 5, 2, 1. {b('5')} of 20 taps land in the wrong minute (taps 5, 7, 10, 12, 17). Only
        10:02–10:03 shows the right count, {b('5')}, and by luck: it lost tap 17 to 10:03 and gained tap 12 from 10:01.
      </>
    ),
    gotcha:
      "Event time comes from the phone's clock, which can be off by seconds or minutes (F16, F17). It is still the better default: a wrong clock misplaces one phone's taps, while processing time misplaces every delayed tap, and a replay after a crash puts all replayed events into \"now\" (Play, mission 2).",
  },
  {
    title: '6. Watermarks and late events',
    definition: (
      <>
        A <T k="watermark">watermark</T> is the job saying &quot;I believe I&apos;ve now seen everything up to time T, so I can close windows that end before
        T&quot;. The simplest rule: newest event time seen − a fixed delay (10 s here). An event whose window has already closed is a late event.
      </>
    ),
    example: (
      <>
        Tap 9 arrives at 10:01:16 with event time 10:01:15 → watermark {b('10:01:05')} ≥ 10:01:00, so 10:00–10:01 is sent with {b('6')} (ben&apos;s metro tap
        isn&apos;t in yet). Tap 12 (event time 10:01:52) arrives at 10:02:15, when the watermark is 10:02:02: its window 10:01–10:02 closed {b('2 s')}{' '}
        earlier, so it is late.
      </>
    ),
    gotcha:
      'The delay is a bet. Too short (0 s) and normal 6 s delays become late events; too long (10 min) and every result waits 10 min. A watermark is a guess, not a guarantee: tap 10 shows up 200 s late whatever you pick.',
  },
  {
    title: '7. Allowed lateness: corrections, then drop',
    definition: (
      <>
        <T k="lateness">Allowed lateness</T> keeps a window&apos;s count for a while after its first result, so a late event can still be added and a corrected
        result sent. After that the count is thrown away and later events are dropped (or saved to one side for a batch recount).
      </>
    ),
    example: (
      <>
        Lateness 0 s: {b('3')} taps dropped (5, 10, 12), results final {b('10 s')} after each minute ends, at most {b('3')} counters held. 30 s: {b('2')}{' '}
        dropped, tap 12 added as a correction, final after {b('40 s')}, {b('5')} counters. 2 min: {b('1')} dropped (tap 10, 200 s late), taps 5 and 12 added,
        final after {b('130 s')}, {b('8')} counters.
      </>
    ),
    gotcha:
      'Lateness costs memory and finality: every extra minute keeps another minute of counters per key, and readers must accept that a number can still change. Events later than any sensible lateness (tap 10) need a separate fix: send them to one side and let a nightly batch job recount the history.',
  },
  {
    title: '8. Checkpoints and exactly-once results',
    definition: (
      <>
        A <T k="checkpoint">checkpoint</T> saves the job&apos;s counters <strong className="font-medium text-zinc-100">and</strong> its offset in every
        partition together. After a crash the job restores both and replays the log from that offset (F14), so every event is counted once in the state. The
        output is right only if the sink also ignores repeats: an upsert (&quot;set 10:01 to 4&quot;, keyed by student and window) or a transactional sink
        (writes become visible only with the next checkpoint, M19). &quot;Exactly-once <em>results</em>&quot; means the numbers in the output, not how often
        the code ran.
      </>
    ),
    example: (
      <>
        Crash at 10:02:50. No checkpoint: the only safe restart is offset 0, so all {b('14')} taps are replayed and the {b('10')} taps already reported are
        reported again: the 10:00 minute shows {b('13')}. Checkpoint at 10:02:00: replay {b('5')} taps; an append sink receives the 10:01 rows sent since then
        a second time ({b('4')} taps double-counted, 10:01 shows {b('8')}); an upsert sink overwrites them with the same values: {b('0')} double-counted.
      </>
    ),
    gotcha:
      '"Exactly-once" here means the numbers come out as if each event counted once; the code still ran twice. Anything else the job did between checkpoint and crash, like sending an email, happens again unless it carries an idempotency key (F25). Checkpointing more often shrinks the replay but writes the state more often.',
  },
];

export const MYTHS: { myth: string; truth: ReactNode }[] = [
  {
    myth: 'Counting by arrival time is fine; the delays even out.',
    truth: (
      <>
        In the toy, {b('5')} of 20 taps land in the wrong minute and only 1 of 5 minutes is right, by luck. After a crash it gets worse: a replay under
        processing time puts {b('14')} taps into 10:02–10:03, whose true count is 5.
      </>
    ),
  },
  {
    myth: 'Stream results are final the moment they appear.',
    truth: (
      <>
        The first result appears once the watermark passes the window (10 s after the minute here); corrections can follow for as long as the allowed lateness
        (2 min). And a tap later than that (200 s) is never in the live number at all.
      </>
    ),
  },
  {
    myth: 'A longer allowed lateness is free safety.',
    truth: (
      <>
        It keeps more counters (3 → 8 in the toy, and per key in production), and every result can change for longer (final after 130 s instead of 10 s). It
        still drops anything later than it.
      </>
    ),
  },
  {
    myth: 'Turn on checkpoints and you get exactly-once results.',
    truth: (
      <>
        A checkpoint makes the <em>state</em> right after a replay. An append-only sink still receives the rows sent since the checkpoint twice ({b('4')} taps
        double-counted in the toy); the sink must upsert by key and window, or commit together with the checkpoint.
      </>
    ),
  },
];

/* ---------- Play ---------- */

export const CONCEPT =
  'Taps per minute, by which clock? You choose the window type, which clock decides a tap\'s window, how long the job keeps windows open for late taps, and whether the job crashes at 10:02:50 and how it recovers. The sandbox replays the same 20 taps every time and shows each window\'s counted total next to its true total.';

export const IDEA: ReactNode =
  'count by event time, wait a little with a watermark, keep windows open as long as late taps matter, and checkpoint state + offset together with an upsert sink so a crash changes nothing.';

export const WORKLOAD: ReactNode[] = [
  <>
    The {b('20 taps')} in the Learn table, processed in {b('arrival')} order. Keyed by student; counters are per (student, window); the table shows totals over
    students.
  </>,
  <>
    Windows aligned to whole minutes. Tumbling = {b('60 s')}. Sliding = {b('120 s')} long, starting every 60 s (each tap belongs to 2 windows).
  </>,
  <>
    Watermark (Event time only) = newest event time seen so far − {b('10 s')}; it only moves when a tap arrives. Processing time = arrival time; the
    job&apos;s clock closes a processing-time window exactly at its end, before handling a tap arriving at that same second.
  </>,
  <>
    Checkpoints every {b('60 s')} at 10:01:00, 10:02:00, …; a checkpoint at the same second as an arrival is taken first.
  </>,
  <>
    Crash at {b('10:02:50')}; the restart is instant. Replayed taps are handled at 10:02:50, so under Processing time they count as arriving at 10:02:50.
  </>,
  <>
    At {b('10:05:00')} the run ends (the source signals &quot;no more taps&quot;): every window still open is sent as final.
  </>,
];

export const WORKLOAD_NOTE =
  'All figures indicative. Event time is trusted: phone clocks are assumed correct here (clock skew is F16 and F17). Session windows are taught by hand in Learn, not simulated.';

export const PRESETS: { name: string; blurb: string; input: SimInput }[] = [
  {
    name: 'Count by arrival time',
    blurb: 'Tumbling 1 min · Processing time · 0 s (unused) · No crash',
    input: { window: 'tumbling', basis: 'processing', lateness: '0', crash: 'none' },
  },
  {
    name: 'Wait for stragglers',
    blurb: 'Tumbling 1 min · Event time · 2 min · No crash',
    input: { window: 'tumbling', basis: 'event', lateness: '120', crash: 'none' },
  },
  {
    name: 'Crash with no checkpoint',
    blurb: 'Tumbling 1 min · Event time · 2 min · No checkpoint',
    input: { window: 'tumbling', basis: 'event', lateness: '120', crash: 'noCkpt' },
  },
];

export interface PresetTable {
  name: string;
  intro?: ReactNode;
  windowHead: string[];
  windowRows: ReactNode[][];
  metricRows: [string, string, string][];
}

export const PRESET_TABLES: PresetTable[] = [
  {
    name: '1. Count by arrival time (Processing time: windows by arrival minute)',
    windowHead: ['Window', 'True', 'Counted', 'Taps counted (by arrival)', 'Sent at'],
    windowRows: [
      ['10:00–10:01', '7', '5 (−2)', '1, 2, 3, 4, 6', '10:01:00'],
      ['10:01–10:02', '5', '4 (−1)', '7, 8, 9, 11', '10:02:00'],
      ['10:02–10:03', '5', '5', '12, 13, 14, 15, 16', '10:03:00'],
      ['10:03–10:04', '2', '4 (+2)', '5, 17, 18, 19', '10:04:00'],
      ['10:04–10:05', '1', '2 (+1)', '10, 20', '10:05:00'],
    ],
    metricRows: [
      ['Windows right', 'only 10:02 (5 = 5, but tap 12 in and tap 17 out)', '1 of 5 (bad)'],
      ['Wrong window', 'taps 5 (00:30 → 03:00), 7 (00:58 → 01:04), 10 (01:10 → 04:30), 12 (01:52 → 02:15), 17 (02:57 → 03:03)', '5 of 20 (bad)'],
      ['Late taps', '', 'not used: nothing is ever late, only misplaced'],
      ['Result final after', 'processing time never waits', '0 s after each window ends (ok)'],
      ['Double-counted', '', 'off'],
      ['State held', 'at most 3 students in one minute', '3 counters'],
    ],
  },
  {
    name: '2. Wait for stragglers (Event time, watermark − 10 s, lateness 2 min)',
    intro:
      'Watermark walk (newest event time − 10 s, at each arrival): 01:16 → 01:05 sends 10:00–10:01 = 6; 02:13 → 02:02 sends 10:01–10:02 = 3 (taps 8, 9, 11); 02:15 tap 12 late (window end 02:00 ≤ 02:02; 02:00 + 2:00 = 04:00 > 02:02) → corrected 4; 03:00 tap 5 late (end 01:00 ≤ wm 02:35; 01:00 + 2:00 = 03:00 > 02:35) → corrected 7; 03:11 → 03:00 sends 10:02–10:03 = 5; 04:16 → 04:05 sends 10:03–10:04 = 2; 04:30 tap 10: end 02:00 + 2:00 = 04:00 ≤ wm 04:05 → dropped; 05:00 end of stream sends 10:04–10:05 = 1.',
    windowHead: ['Window', 'True', 'Counted', 'First result', 'Corrections'],
    windowRows: [
      ['10:00–10:01', '7', '7', '6 at 10:01:16', '+1 (tap 5) at 10:03:00'],
      ['10:01–10:02', '5', '4 (−1)', '3 at 10:02:13', '+1 (tap 12) at 10:02:15; tap 10 dropped at 10:04:30'],
      ['10:02–10:03', '5', '5', '5 at 10:03:11', ''],
      ['10:03–10:04', '2', '2', '2 at 10:04:16', ''],
      ['10:04–10:05', '1', '1', '1 at 10:05:00 (end)', ''],
    ],
    metricRows: [
      ['Windows right', 'all but 10:01', '4 of 5 (warn)'],
      ['Wrong window', 'event time', '0 · placed by event time (ok)'],
      ['Late taps', 'dropped: 10; added late: 12, 5', '1 dropped · 2 added late (warn)'],
      ['Result final after', '10 + 120', '130 s after each window ends'],
      ['Double-counted', '', 'off'],
      ['State held', 'at 10:03:00: 10:00 window (ana, chen, ben) 3 + 10:01 (ana, chen) 2 + 10:02 (ben, ana, chen) 3', '8 counters'],
    ],
  },
  {
    name: '3. Crash with no checkpoint (as preset 2, crash at 10:02:50, re-read from offset 0, append sink)',
    intro:
      'Before the crash the sink received: 10:00 = 6 (3 ana + 3 chen) at 10:01:16; 10:01 = 3 at 10:02:13; 10:01 +1 at 10:02:15: 10 taps\' worth of rows. The 14 taps that arrived before 10:02:50 (all but 5, 17, 18, 19, 20, 10) are replayed in the same order, the watermark rebuilds the same way, and those same rows are sent again.',
    windowHead: ['Window', 'True', 'Counted', 'Why'],
    windowRows: [
      ['10:00–10:01', '7', '13 (+6)', '6 + 6 again + 1 (tap 5 after the restart)'],
      ['10:01–10:02', '5', '8 (+3)', '(3 + 1) twice; tap 10 still dropped'],
      ['10:02–10:03', '5', '5', 'first sent at 10:03:11, after the crash'],
      ['10:03–10:04', '2', '2', ''],
      ['10:04–10:05', '1', '1', ''],
    ],
    metricRows: [
      ['Windows right', '10:02, 10:03, 10:04', '3 of 5 (warn)'],
      ['Late taps', 'as preset 2', '1 dropped · 2 added late'],
      ['Result final after', '', '130 s after each window ends'],
      ['Double-counted', 'Σ counted 29 − 19', '10 · 14 taps replayed (bad)'],
      ['State held', '', '8 counters'],
    ],
  },
];

export const DEFAULT_NOTE =
  'Default state (no preset): Tumbling, Event time, 30 s, No crash → counted 6, 4, 5, 2, 1 vs 7, 5, 5, 2, 1: 3 of 5 right (warn); taps 5 and 10 are dropped (the 10:00 window is thrown away once the watermark passes 01:30, long before tap 5 arrives at 03:00; the 10:01 window once it passes 02:30, before tap 10 arrives at 04:30) and tap 12 is added late (02:00 + 0:30 > wm 02:02) → 2 dropped · 1 added late (bad); final after 40 s; 5 counters peak (at 10:02:31: 10:01 ana, chen + 10:02 ben, ana, chen); crash off.';

export const MISSIONS: ReactNode[] = [
  <>
    Load {b('Count by arrival time')}: {b('5 of 20')} taps in the wrong minute, {b('1 of 5')} windows right. Switch Time basis to <em>Event time</em>{' '}
    (lateness 0 s): {b('0')} misplaced, {b('3 of 5')} right, but {b('3')} taps dropped as late. Set lateness to <em>30 s</em>: {b('2')} dropped, tap 12 added
    late, state 3 → {b('5')}. Set <em>2 min</em>: {b('1')} dropped, {b('4 of 5')} right, but results are final only after {b('130 s')} and state is{' '}
    {b('8')} counters.
  </>,
  <>
    Load {b('Crash with no checkpoint')}: 10:00 shows {b('13')} (true 7), {b('10')} double-counted, {b('14')} replayed. Pick <em>Checkpoint + append</em>:
    replay {b('5')}, 10:00 back to {b('7')}, but 10:01 shows {b('8')}: {b('4')} double-counted. Pick <em>Checkpoint + upsert</em>: {b('0')}, the same table
    as Wait for stragglers. Finally pick <em>No checkpoint</em> and Time basis <em>Processing time</em>: 10:02–10:03 jumps to {b('14')}: every replayed tap
    is stamped 10:02:50.
  </>,
  <>
    Load {b('Wait for stragglers')}, then set Window to <em>Sliding 2 min, every 1 min</em>: 6 windows, each tap counted twice, {b('5 of 6')} right. Tap 10
    (10:01:10) is too late for 10:00–10:02 (shows {b('11')} of 12) but still in time for 10:01–10:03 ({b('10')} of 10), because that window ends a minute
    later. State grows {b('8 → 12')} counters. Switch to <em>Processing time</em>: {b('0 of 6')} right.
  </>,
];

export const MISSION_ARITHMETIC =
  'Mission 1: lateness 0: window gone as soon as sent: tap 12 (end 02:00 ≤ wm 02:02), tap 5 (end 01:00 ≤ 02:35), tap 10 (end 02:00 ≤ 04:05) all dropped; counted 6, 3, 5, 2, 1 → 10:02, 10:03, 10:04 right = 3 of 5; peak 3 counters. 30 s: tap 12 kept (02:00 + 0:30 = 02:30 > 02:02), tap 5 dropped (01:30 ≤ 02:35), tap 10 dropped (02:30 ≤ 04:05); counted 6, 4, 5, 2, 1. Mission 2: Checkpoint at 10:02:00 holds the 9 taps that arrived by then (1, 2, 3, 4, 6, 7, 8, 9, 11); replay 13, 14, 12, 15, 16 = 5; rows sent between 10:02:00 and 10:02:50 = 10:01 "3" at 02:13 + "+1" at 02:15 = 4 → 10:01 = 4 + 4 = 8; Σ 23 − 19 = 4. Upsert rewrites (ana, 10:01) = 2, (chen, 10:01) = 1 then 2: unchanged. Processing time + no checkpoint: 10:02–10:03 = 14 replayed taps (the 5 that arrived in that minute, lost with the state, plus 9 from earlier minutes), so 5 → 14; double-counted 9 (Σ 29 − 20). Mission 3: sliding true: 7, 12, 10, 7, 3, 1 (Σ 40); counted 7, 11, 10, 7, 3, 1 (Σ 39). Tap 10\'s windows: 10:00–10:02 ends 02:00, + 2:00 = 04:00 ≤ wm 04:05 → dropped; 10:01–10:03 ends 03:00, + 2:00 = 05:00 > 04:05 → added late. Processing-time sliding counts 5, 9, 9, 9, 6, 2: none equal.';

/* ---------- Compare & Bridge ---------- */

export const RULE_OF_THUMB: string[] = [
  'Use batch when a result may be hours old (yesterday\'s totals, invoices, monthly reports); use a stream when someone acts on the answer within seconds or minutes.',
  'Window by event time, set the watermark delay a little above the usual delay, size allowed lateness from how late your stragglers really are, and send anything later to one side for a batch recount.',
  'Key by whatever the state is about, checkpoint state and offsets together, and make the sink upsert by key + window before you promise exactly-once results.',
];

export const TOOLS_NOTE = 'Indicative; from memory, not verified against sources.';

export const TOOLS: { tool: string; kind: ReactNode; good: ReactNode; watch: ReactNode }[] = [
  {
    tool: 'Apache Flink (oss; managed as Amazon Managed Service for Apache Flink, Confluent Cloud)',
    kind: 'A stream-processing engine: keyed state, event-time windows, watermarks, allowed lateness, periodic checkpoints to object storage',
    good: "Large state (kept in RocksDB, F22's LSM tree), exactly-once state, low latency",
    watch: 'A cluster to run and tune; checkpoint size and interval, watermark settings and state growth need watching',
  },
  {
    tool: 'Kafka Streams / ksqlDB (oss)',
    kind: 'A Java library (and a SQL layer on top) that runs stream jobs inside your own app, reading and writing Kafka topics',
    good: 'No separate cluster; state backed up to Kafka topics; windows and grace periods (its name for allowed lateness)',
    watch: 'Kafka-to-Kafka only; restoring big state after a crash can take minutes; parallelism capped by partitions (F14)',
  },
  {
    tool: 'Spark Structured Streaming (oss; Databricks)',
    kind: "Spark's streaming mode: runs small batches every few seconds over a stream, with the same DataFrame / SQL code as batch",
    good: 'Teams that already use Spark for batch; one codebase for both',
    watch: 'Latency is seconds rather than milliseconds (micro-batches); watermarks are per query and coarse',
  },
  {
    tool: 'Google Cloud Dataflow (Apache Beam) (gcp)',
    kind: 'Managed runner for Beam pipelines, whose model introduced event time, watermarks, triggers and allowed lateness as first-class ideas',
    good: 'Nothing to run, autoscaling; the same pipeline code for batch and streaming',
    watch: "Beam's trigger model is a lot to learn; exactly-once mode costs more (Dataflow also offers an at-least-once mode, indicative)",
  },
  {
    tool: 'Materialize / RisingWave (managed and oss)',
    kind: 'Streaming databases: you write SQL views (GROUP BY over a stream) and they keep the results up to date incrementally',
    good: 'Plain SQL instead of code; results you can query like a table',
    watch: 'Less control over late data and state than Flink; best when the logic fits SQL',
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-19-stream-processing',
  translations: [
    {
      intuition: '"The ticket is stamped when the car entered, not when it reached the booth"',
      mastery: 'Event time vs processing time; bounded-out-of-orderness watermark',
    },
    {
      intuition: '"Wait 2 extra minutes, then send a corrected total"',
      mastery: 'Allowed lateness and late-data side outputs; early, on-time and late results per consumer',
    },
    {
      intuition: '"Write the running totals on the whiteboard every hour"',
      mastery: 'Periodic checkpoints (barrier snapshots, Chandy–Lamport); state backend; recovery = restore + replay',
    },
    {
      intuition: '"Recounting the same cars must not change the total"',
      mastery:
        'Effectively-once via deterministic upserts keyed by (key, window); exactly-once via transactional (two-phase-commit) sinks and read_committed readers',
    },
    { intuition: '"Each lane\'s cars go to the same counter"', mastery: 'Keyed state partitioned by key; parallelism bounded by source partitions' },
    {
      intuition: '"The queue at the booth backs up onto the motorway"',
      mastery: 'Backpressure: bounded buffers inside the job, consumer lag at the log boundary; with CDC, retained WAL on the source database',
    },
  ],
  changes: [
    'Watermarks are tracked per partition and the slowest one wins, so one idle or lagging partition holds back every window; jobs add idleness timeouts and route data later than allowed lateness to a side output that a batch job reconciles.',
    'Exactly-once becomes a priced choice: a transactional sink makes output visible only when a checkpoint commits (up to one checkpoint interval of extra delay), so many teams run at-least-once with idempotent upserts and event-id dedup instead.',
    'State reaches gigabytes or terabytes per job, kept on local disk and checkpointed incrementally to object storage (F20); recovery time = download the state + replay since the checkpoint, and it is planned like any other outage budget.',
  ],
};

/* ---------- Practice ---------- */

const Q = 'f28-stream-processing-101-q';

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${Q}1`,
    kind: 'scenario',
    question:
      'TapIn counts library taps per minute by when the server receives them. Campus Wi-Fi goes down from 10:00 to 10:05; phones keep their taps and upload all 300 at 10:05:30. The dashboard shows 0 taps for 10:00–10:05 and 300 for 10:05–10:06. What is the best fix?',
    options: [
      { id: 'a', text: 'A. Add more stream workers so the 300 taps are processed faster.' },
      {
        id: 'b',
        text: 'B. Count each tap in the window of its own tapped_at (event time), with a watermark and enough allowed lateness to cover outages you want to fix live.',
        correct: true,
      },
      { id: 'c', text: "C. Drop any tap that arrives more than 60 s after it was made, so spikes can't happen." },
      { id: 'd', text: 'D. Switch to 5-minute windows so the spike is spread over a longer bucket.' },
    ],
    hint: "Which clock put the taps into 10:05–10:06: the student's, or the server's?",
    explanation:
      "The taps happened during 10:00–10:05; only their arrival was late. Counting by event time puts each back in its own minute, and allowed lateness keeps those windows open long enough to send corrected counts (B); an outage longer than that goes to a batch recount. More workers (A) process them sooner but still by arrival time, so the spike stays. Dropping late taps (C) hides the spike by throwing away 300 real taps: the dashboard would still say 0 for 10:00–10:05. Bigger windows (D) only blur the problem: 10:05–10:10 would hold 300 taps from 10:00–10:05.",
  },
  {
    id: `${Q}2`,
    kind: 'scenario',
    question:
      'Your taps arrive like this: 99% within 5 s, 0.9% within 2 minutes (phones in lifts), 0.1% hours later (phones switched off). The live dashboard wants a number within about 15 s of each minute; the monthly report must be complete. What do you set?',
    options: [
      { id: 'a', text: 'A. Watermark delay 3 hours, so every tap is in before any window closes.' },
      {
        id: 'b',
        text: 'B. Watermark delay 10 s for a fast first result, allowed lateness 2 min to send corrections, and a nightly batch recount for the 0.1% that arrive later.',
        correct: true,
      },
      { id: 'c', text: 'C. Watermark delay 0 s and allowed lateness 0 s: late taps are rare enough to ignore.' },
      { id: 'd', text: 'D. Processing time for the dashboard and event time for the report, both from the same stream job.' },
    ],
    hint: 'Which setting decides when the first result appears, and which decides how long it can still be corrected?',
    explanation:
      "The watermark delay sets the first result (10 s covers the 99%), allowed lateness sets how long corrections flow (2 min covers 99.9%), and the batch job fixes history for the rest, so the monthly report is complete (B). A 3-hour watermark (A) makes the dashboard 3 hours late and holds 3 hours of counters per key. Zero and zero (C) drops normal 1–5 s stragglers too: well over 1% of taps, every minute. D gives the dashboard wrong buckets (Myth 1) and still doesn't say what happens to taps hours late.",
  },
  {
    id: `${Q}3`,
    kind: 'scenario',
    question:
      "A stream job checkpoints every 60 s and, after each window, appends a row (door, minute, +count) to a table that the dashboard sums. After a crash, some minutes show more taps than the door sensor's own log. What is the best fix?",
    options: [
      { id: 'a', text: 'A. Checkpoint every 5 s instead of every 60 s.' },
      {
        id: 'b',
        text: 'B. Write (door, minute) → count as an upsert, so re-sending a window after a replay overwrites the row with the same number.',
        correct: true,
      },
      { id: 'c', text: 'C. Turn checkpoints off and re-read the topic from the start after every crash.' },
      { id: 'd', text: 'D. Commit offsets before processing each tap so nothing is ever processed twice.' },
    ],
    hint: 'After restoring the checkpoint, the job replays the taps since then and sends their windows again. What does the table do with a row it has already seen?',
    explanation:
      "Replay from the saved offset makes the job's counts right, but rows sent between the checkpoint and the crash are sent again, and an append table adds them twice; an upsert keyed by (door, minute) makes the repeat harmless (B), which is the third leg of exactly-once results. Checkpointing more often (A) shrinks the duplicates (from up to 60 s of rows to 5 s) but never to zero, and costs more state writes. Re-reading from the start (C) re-sends everything, the toy's 10 double-counted taps instead of 4. Committing before processing (D) is F14's at-most-once: a crash then loses taps instead of repeating them.",
  },
  {
    id: `${Q}4`,
    kind: 'scenario',
    question:
      'A job tracks "students in the library now": each door event sets that student\'s state to in or out, and the job sums the ins. Events are spread round-robin over 4 workers. Some students are counted as inside for hours after they left. Why, and what is the best fix?',
    options: [
      { id: 'a', text: 'A. One worker is overloaded; add 4 more workers.' },
      {
        id: 'b',
        text: "B. A student's in and out land on different workers, so each worker holds a different half of their state; key the topic by student_id so every event for a student reaches the one worker that holds their state.",
        correct: true,
      },
      { id: 'c', text: "C. Keep all students' state in one shared database row per student, locked on every event, and keep round-robin." },
      { id: 'd', text: 'D. Use 1-minute tumbling windows so each student\'s state resets every minute.' },
    ],
    hint: "Which worker sees ana's out event, and which one remembers her in?",
    explanation:
      "With round-robin, worker 1 can hold ana's in while her out goes to worker 3, which never saw her come in, so worker 1 still counts her (B). Keying by student_id sends all her events to one partition and one worker (F14, F10), so her state lives in one place and is checkpointed with that partition's offset. More workers (A) only spreads the split wider. A locked shared row (C) works, but every event becomes a database round trip and lock, which is exactly the cost keyed local state avoids. A 1-minute window (D) forgets who is inside every minute: occupancy needs state that lasts as long as the visit.",
  },
];

export const DESIGN: { id: string; prompt: ReactNode; numbers: ReactNode; walkthrough: ReactNode[]; rubric: string[] } = {
  id: 'f28-stream-processing-101-design',
  prompt: (
    <>
      &quot;TapIn&quot; shows two live numbers on the library screen and in the campus app: {b('students in the library right now')} and{' '}
      {b('taps per minute')} at each door. It has {b('10,000')} students today and plans for {b('1,000,000')} (all campuses). Events come from door sensors (
      {code('in')} / {code('out')}) and from phone taps. Choose the processing approach, window types, time basis and watermark delay, allowed lateness and
      what happens to later events, the key, checkpoint interval, number of workers and partitions, and the sink. Compute event rates, state size, checkpoint
      cost, replay after a crash and how late each number is. Show the arithmetic.
    </>
  ),
  numbers: (
    <>
      Numbers (indicative): {b('20')} events per student per day (door events + taps), {b('200 B')} each. Peak = 10× the daily average (F08). Lateness
      profile: {b('99%')} within 5 s, {b('0.9%')} within 2 min, {b('0.1%')} hours later. {b('20')} doors; the main door gets {b('40%')} of taps.
      Per-student state: {b('50 B')} ({code('student_id')}, in/out, event time of the last change). One worker handles {b('2,000')} events/s; run it at ≤
      70%. Recovery: a worker restart takes about {b('30 s')}.
    </>
  ),
  walkthrough: [
    <>
      {b('Rates.')} Today: 10,000 × 20 = {b('200,000')} events/day ÷ 86,400 = 2.3/s, peak ≈ {b('23/s')}, 40 MB/day. At 1,000,000: {b('20,000,000')}/day =
      231.5/s, peak ≈ {b('2,315/s')}, 4 GB/day.
    </>,
    <>
      {b('Batch or stream.')} &quot;Right now&quot; and &quot;per minute&quot; are acted on within a minute, so a stream for the live numbers. Today, a single
      small job (or even a SQL query every minute) is enough; the design below is what 1M needs. Yesterday&apos;s totals and the monthly report stay a nightly
      batch job (F25) over the same log.
    </>,
    <>
      {b('Windows.')} Taps per minute per door: {b('tumbling 1-min')} windows keyed by {code('door_id')}. &quot;In the library now&quot; is {b('not')} a
      window: per-student state that lasts the whole visit (a window would forget students every minute, q4). Visit length, if wanted later: {b('session')}{' '}
      windows per student with a 30-min gap.
    </>,
    <>
      {b('Time basis and watermark.')} {b('Event time')} ({code('tapped_at')} / sensor time). Watermark delay {b('10 s')} (above the 5 s that covers 99%):
      the first per-minute count appears 10 s after each minute. Occupancy updates on each event; an older event for a student than the one already applied
      is ignored (compare event times), so a late {code('in')} can&apos;t undo a newer {code('out')}.
    </>,
    <>
      {b('Lateness.')} Allowed lateness {b('2 min')} (covers 99.9%): results final {b('130 s')} after each minute. Later events: 0.1% × 20,000,000 ={' '}
      {b('20,000/day')} at 1M (200/day today) go to a side table; the nightly batch recount fixes yesterday&apos;s per-minute history. Missed {code('out')}{' '}
      events: mark a student {code('out')} after 6 h without events (the library closes anyway).
    </>,
    <>
      {b('Keys and parallelism.')} Occupancy keyed by {code('student_id')} (one worker holds each student, F14/F10). Taps per minute keyed by{' '}
      {code('door_id')}: the main door at peak is 0.4 × 2,315 = {b('926/s')}, under one worker&apos;s 1,400/s budget (2,000 × 0.7), so the hot key fits.
      Workers: 2,315 ÷ 1,400 = 1.65 → {b('2')} at 1M (1 today). Partitions: {b('8')}, so the job can grow to 8 workers (16,000/s, about 7× peak) without
      re-keying (F14).
    </>,
    <>
      {b('State size.')} Occupancy: 10,000 × 50 B = {b('0.5 MB')} today; 1,000,000 × 50 B = {b('50 MB')} at 1M. Taps per minute: 20 doors × about 4 open
      windows (1 current + 130 s of lateness ≈ 2.2 more, rounded up) = {b('80')} counters: tiny.
    </>,
    <>
      {b('Checkpoints and crash cost.')} Every {b('30 s')}, to object storage (F20): 50 MB ÷ 30 s ≈ {b('1.7 MB/s')} at 1M (every 10 s would be 5 MB/s). After
      a crash at 1M peak: up to 30 s since the checkpoint + 30 s restart = 60 s × 2,315 = {b('138,900')} events to catch up; 2 workers do 4,000/s while
      2,315/s keep arriving, so 1,685/s spare → 138,900 ÷ 1,685 ≈ {b('82 s')} during which both numbers are behind (the backlog waits in Kafka as lag, F14).
    </>,
    <>
      {b('Sink and exactly-once results.')} Upsert {code('(door, minute) → count')} and {code('(partition) → students_in')}; the screen sums the 8 partition
      rows. Checkpoint + replay from the saved offsets + upserts = a crash changes no number. Nothing else (no emails, no alerts) is sent from inside the job
      without an idempotency key (F25).
    </>,
    <>
      {b('Backpressure.')} If the dashboard database slows, the job reads more slowly and the gap waits as Kafka lag; alert when lag passes about 1 minute of
      events (139,000 at 1M peak), long before retention matters.
    </>,
  ],
  rubric: [
    'You chose stream for the live numbers and kept batch for history and late corrections, with a reason, not a fashion.',
    'You picked window types by question (tumbling for per-minute, keyed state for occupancy, session for visits) and used event time with a stated watermark delay.',
    'You sized allowed lateness from the lateness profile, gave the first-result and final-result delays (10 s, 130 s), and said where events later than that go.',
    'You keyed state by student (and doors by door_id), checked the hot door against one worker\'s budget, and sized workers and partitions with headroom.',
    'You computed state size, checkpoint write rate and crash catch-up time, and made the sink idempotent with upserts.',
  ],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'Batch processing', def: DEFS.batch },
  { term: 'Stream processing', def: DEFS.stream },
  { term: 'Stateful operator', def: DEFS.stateful },
  { term: 'Window', def: DEFS.window },
  { term: 'Event time', def: DEFS.eventTime },
  { term: 'Processing time', def: DEFS.processingTime },
  { term: 'Watermark', def: DEFS.watermark },
  { term: 'Allowed lateness', def: DEFS.lateness },
  { term: 'Checkpoint', def: DEFS.checkpoint },
  { term: 'Backpressure', def: DEFS.backpressure },
];
