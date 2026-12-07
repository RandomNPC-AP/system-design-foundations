import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  rta: 'Turning a stream of events (clicks, views, purchases) into counts and totals that people can see within seconds, rather than in tomorrow\'s report.',
  hotRow:
    'One database row that receives far more updates than the rest, such as a viral ad\'s click count; each update holds the row\'s lock, so the row handles only about 1 / lock time updates per second however big the database is.',
  preagg:
    'Counting events in memory per key and time slot (such as per ad per minute) and writing one total row when the slot ends, instead of one database write per event.',
  window:
    'How long a worker remembers click ids it has already counted; a repeat inside the window is dropped, a repeat that arrives later slips through, and memory grows with event rate × window length.',
  salting:
    'Splitting one hot key into k sub-keys (42#0 … 42#3) by adding a small random or rotating suffix, so its events spread over several workers or rows; readers add the k results back together.',
  partial:
    'One piece of a total, counted by one worker for one sub-key (or one worker\'s share of a key); the true total is the sum of all the pieces.',
  distinct:
    'The number of different ids behind a set of events, such as how many different students clicked an ad, as opposed to how many clicks there were; exact distinct counts must remember every id seen.',
  hll: 'A small fixed-size sketch (about 12 KB in Redis) that estimates a distinct count within about 1% (indicative) without storing the ids; sketches from different workers can be merged.',
  recon:
    'Comparing the fast streaming totals with an exact batch recount of the same raw events (for example nightly) and using the recount, plus the difference, to correct bills and dashboards.',
  lambda:
    'A design with two paths over the same events: a fast streaming path for fresh, approximate numbers and a slower batch path that recomputes exact results from the raw data and overrides the fast ones.',
} as const;

type DefKey = keyof typeof DEFS;

function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const code = (s: string) => <code className="font-mono text-xs">{s}</code>;
const b = (s: ReactNode) => <strong className="font-medium text-zinc-100">{s}</strong>;

export const SUMMARY =
  'Count thousands of clicks a second fast enough to show and bill them within seconds: why one UPDATE per click jams a single row, how counting in memory and writing one row per ad per minute fixes it, and how to drop duplicate clicks, split a viral ad across workers, and keep fast approximate numbers apart from the exact count you bill.';

export const PREREQS: ReactNode[] = [
  <>
    From F18: {code('UPDATE … SET clicks = clicks + 1')} is atomic because it locks the row until {code('COMMIT')}; two updates of the same row wait in
    line for that lock.
  </>,
  'From F14 and F10: a queue delivers each message at least once, so a crash or retry can deliver it twice; messages with the same key go to the same partition, and one very popular key (a hot key) overloads the shard or partition that holds it.',
  <>
    CS basics: a hash map from key to count ({code('counts[(ad, minute)] += 1')}) and a hash set for &quot;have I seen this id?&quot;, plus SQL{' '}
    {code('GROUP BY ad')} with {code('SUM')}.
  </>,
];

export const TOY_NOTE: ReactNode = (
  <>
    All capacities, duplicate rates, memory sizes, prices and error rates are {b('indicative')} toy constants (stated in the Play tab), chosen so the
    arithmetic is easy to check by hand. The single-row ceiling (about 1 ms of row lock per {code('UPDATE')}, so about 1,000 updates/s) reuses F18&apos;s
    mini-design. Real databases, stream processors and networks vary widely.
  </>
);

export const ANALOGY: ReactNode =
  'On election night every polling station counts its own ballots and phones the centre with one total per hour, instead of calling for every single ballot. A ballot posted twice is caught by its serial number, and the giant city-centre station splits its pile across 4 counting tables and adds the 4 tables\' totals together. The TV shows a fast estimate tonight; the official certified count, which decides who wins, comes days later. The analogy breaks down on speed: a station phones in once an hour, a click worker writes once a minute.';

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: (
      <>
        An ad network must show advertisers &quot;clicks per ad per minute&quot; within seconds and bill them exactly. The obvious design,{' '}
        {code('UPDATE ads SET clicks = clicks + 1')} per click, sends thousands of writes a second at the database and piles a viral ad&apos;s clicks onto
        one locked row. Retries add clicks that never happened.
      </>
    ),
  },
  {
    label: 'Fix',
    body: 'Count in memory on each worker and write one row per ad per minute. Drop repeats by click id, split a viral ad\'s count across several workers and add the parts back up, and bill from an exact nightly recount while dashboards show fast numbers.',
  },
  {
    label: 'When not to use it',
    body: 'At a few clicks a second (a 10,000-user app at 23/s), store each raw click with a unique click id and run GROUP BY for the dashboard. One database does it.',
  },
];

/* ---------- Toy setup, trace, tables (Learn) ---------- */

export interface ToyTable {
  title: string;
  note?: ReactNode;
  head: string[];
  rows: ReactNode[][];
}

export const TOY_SETUP: ReactNode = (
  <>
    Toy setup: {b('AdBoard')}, a campus ad network, shows promoted posts in student apps and charges advertisers {b('$0.10 per click')} (indicative). There
    are {b('1,000')} ordinary ads plus ad {b('#42')}, which has just gone viral.
  </>
);

export const TOY_FACTS: ReactNode[] = [
  <>
    Each time an ad is {b('shown')}, the server mints a {b('click id')} for that one view ({code('c-7f3')}); a click carries it. A retry, a re-delivery or
    a double-click on the same view therefore repeats the {b('same')} id.
  </>,
  <>
    {b('4,000')} click events per second arrive at peak; {b('2%')} of them are repeats (indicative).
  </>,
  <>
    {b('8 workers')} count clicks; each can process {b('1,000')} events/s (indicative). Clicks reach a worker by ad id.
  </>,
  <>
    The main database handles {b('5,000')} row writes/s in total, and one row takes at most {b('1,000')} updates/s, because each {code('UPDATE')} holds
    that row&apos;s lock about {b('1 ms')} (F18&apos;s mini-design).
  </>,
];

export const TRACE_TITLE = 'Toy setup: ad #42 gets 10,000 clicks between 12:00:00 and 12:00:59 (about 167/s), all counted on worker 3.';

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Click arrives',
    detail: (
      <>
        Click id {code('c-7f3')} for ad {b('#42')} at 12:00:07 reaches {b('worker 3')} (ad #42&apos;s worker). Nothing is written to the database yet.
      </>
    ),
  },
  {
    label: 'Dedupe check',
    detail: (
      <>
        Worker 3&apos;s seen-id set doesn&apos;t hold {code('c-7f3')}, so it adds it. The app&apos;s retry of the same click arrives 300 ms later:{' '}
        {code('c-7f3')} {b('is')} in the set → dropped. Ad #42 is counted {b('once')}.
      </>
    ),
  },
  {
    label: 'Count in memory',
    detail: (
      <>
        {code('counts[(42, 12:00)]')} goes from 9,999 to {b('10,000')} in a hash map in RAM: about a microsecond, no lock, no disk.
      </>
    ),
  },
  {
    label: 'Minute ends: 1 row',
    detail: (
      <>
        At 12:01:00 worker 3 writes {b('one')} row, {code('(ad 42, 12:00) → 10,000')}, as an upsert. {b('10,000 clicks → 1 row')}; with {code('UPDATE')}{' '}
        per click it would have been 10,000 row writes.
      </>
    ),
  },
  {
    label: 'Dashboard reads',
    detail: (
      <>
        The advertiser&apos;s chart of the last hour reads {b('60')} summary rows for ad #42, not the {b('600,000')} raw clicks behind them (60 minutes ×
        10,000).
      </>
    ),
  },
];

export const TOY_TABLES: ToyTable[] = [
  {
    title: 'One database write per click vs one row per minute (card 3)',
    note: 'Indicative. Rows per minute assume every ad gets at least one click each minute (an upper bound).',
    head: ['Design', 'Writes for ad #42, 12:00 minute', 'All ads, 4,000 clicks/s'],
    rows: [
      ['UPDATE per click', '10,000 row writes', '4,000 writes/s (80% of 5,000/s)'],
      ['Pre-aggregate', '1 upserted row', '1,001 rows/min ÷ 60 = 16.7 writes/s (about 240× fewer)'],
    ],
  },
  {
    title: 'The busiest worker, before and after salting (card 5)',
    note: 'Each worker handles 1,000 events/s. Ad #42 takes 50% of 4,000/s = 2,000/s; the other ads add 2,000 ÷ 8 = 250/s to every worker.',
    head: ['Design', 'Ad #42 per worker', 'Busiest worker', 'Dashboard reads (hour)'],
    rows: [
      ['Unsalted (1 key)', '2,000/s on one worker', '2,000 + 250 = 2,250/s (225%, saturated)', '60 rows'],
      ['Salted into 4', '500/s on each of 4 workers', '500 + 250 = 750/s (75%)', '240 rows'],
    ],
  },
  {
    title: 'Exact vs approximate distinct count (card 6)',
    note: 'Ad #42 had 2,000,000 different viewers today. 40 B per exact id; HyperLogLog about 12 KB (indicative).',
    head: ['Method', 'Memory, ad #42', 'Memory, 1,001 ads', 'Answer'],
    rows: [
      ['Exact set of ids', '2,000,000 × 40 B = 80 MB', 'tens of GB', '2,000,000'],
      ['HyperLogLog', '12 KB', 'about 12 MB', 'about 2,013,000 (0.65% high)'],
    ],
  },
  {
    title: 'Stream total vs nightly recount (card 7)',
    note: 'The invoice uses the recount, which dedupes over the whole day. The gap is 1,300 (0.02%).',
    head: ['Source', 'Ad #42 clicks, 6 December', 'Used for'],
    rows: [
      ['Live stream total', '5,760,200', 'dashboard'],
      ['Nightly recount (raw click archive)', '5,758,900', 'invoice'],
    ],
  },
];

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: '1. The job: count fast for two readers',
    definition: (
      <>
        <T k="rta">Real-time analytics</T> turns a stream of events into counts people can see within seconds. AdBoard has two readers: dashboards want
        &quot;clicks per ad per minute&quot; now, and billing wants &quot;valid clicks per ad per day&quot; exactly.
      </>
    ),
    example: (
      <>
        4,000 click events/s = {b('240,000')} a minute over 1,001 ads. A dashboard asks &quot;how did ad #42 do in the last hour?&quot;; the invoice asks
        &quot;how many real clicks did ad #42 get on 6 December?&quot;. Same events, different deadlines (seconds vs next morning) and different accuracy
        (close enough vs to the click).
      </>
    ),
    gotcha:
      'Trying to serve both readers from one number pulls you two ways: exact and instant at thousands of events a second is the expensive corner. The rest of this chapter separates them.',
  },
  {
    title: '2. Why one UPDATE per click collapses',
    definition: (
      <>
        A <T k="hotRow">hot row</T> is one row that gets far more updates than the rest. Each {code('UPDATE')} holds that row&apos;s lock about {b('1 ms')}{' '}
        (F18), so one row takes at most {b('1,000')} updates/s, whatever the machine.
      </>
    ),
    example: (
      <>
        4,000 clicks/s with ad #42 at 50%: {b('2,000')} updates/s on one row. 1,000 get through each second and the other 1,000 join the lock queue:{' '}
        {b('60,000')} waiting after a minute, and every click request waits behind them. At 20% ({b('800')}/s) the row is 80% busy: fine until the next
        spike.
      </>
    ),
    gotcha: (
      <>
        The rest of the database is no better off: 4,000 single-row writes/s is {b('80%')} of its 5,000/s budget, spent on clicks alone. Inserting one raw
        row per click avoids the lock, but it is still 4,000 writes/s, {b('345.6 million')} rows a day (4,000 × 86,400), and every dashboard refresh must{' '}
        {code('GROUP BY')} millions of them.
      </>
    ),
  },
  {
    title: '3. Pre-aggregation: count in memory, write once a minute',
    definition: (
      <>
        <T k="preagg">Pre-aggregation</T> means each worker keeps {code('counts[(ad, minute)]')} in a hash map and, when the minute ends, writes one row per
        key to a small summary table (a pre-aggregated table). Which minute a late or out-of-order click belongs to is F28&apos;s topic (windows); here
        &quot;the 12:00 minute&quot; is enough.
      </>
    ),
    example: (
      <>
        Ad #42: 10,000 clicks in the 12:00 minute → {b('1')} row. All ads: 1,001 rows a minute ÷ 60 = {b('16.7')} writes/s instead of {b('4,000')}/s: about{' '}
        {b('240×')} fewer.
      </>
    ),
    gotcha: (
      <>
        Counts live in RAM until the flush, so a crash loses up to 60 s of them; the worker re-reads those clicks from the log (F14 offsets, F28
        checkpoints). Write each row as an upsert (insert, or replace if the key exists), {code('(42, 12:00) → 10,000')}: written twice it is still 10,000,
        whereas {code('clicks = clicks + 10,000')} twice gives {b('20,000')}. Dashboards are now up to 60 s behind.
      </>
    ),
  },
  {
    title: '4. Duplicates and the dedupe window',
    definition: (
      <>
        Repeats come from app retries after a timeout (F02), at-least-once re-delivery after a crash (F14) and double-clicks on the same ad view. Each
        worker keeps a seen-id set of the click ids it counted recently; the <T k="window">dedupe window</T> is how long it remembers them (10 minutes
        here). Not F15&apos;s dedupe key, which skips a repeated notification; same idea, applied to counting.
      </>
    ),
    example: (
      <>
        2% repeats at 4,000/s = {b('80')}/s, {b('4,800')} clicks a minute billed twice: {b('$480')} a minute at $0.10. A 10-minute window holds 4,000 × 600 s
        = {b('2,400,000')} ids × 40 B (16 B id plus hash-set overhead, indicative) = {b('96 MB')}, 12 MB on each of 8 workers. A 1-hour window:{' '}
        {b('576 MB')}.
      </>
    ),
    gotcha:
      'A repeat that arrives after the window (a phone that retries 20 minutes later) is counted again; the nightly recount (card 7) catches it. Don\'t use a bloom filter (F22) for this set if the count is billed: its false "seen" would throw away about 1% of real clicks.',
  },
  {
    title: '5. A viral ad: split the key, add the parts',
    definition: (
      <>
        Clicks reach workers split by ad id, as F14&apos;s partitions are by key, so all of a hot key&apos;s clicks (F10) land on one worker.{' '}
        <T k="salting">Key salting</T> splits ad #42 into k sub-keys ({code('42#0 … 42#3')}); each sub-key&apos;s worker writes its own{' '}
        <T k="partial">partial count</T>, and readers add them.
      </>
    ),
    example: (
      <>
        8 workers × 1,000/s. Ad #42 at 50% of 4,000/s = 2,000/s on {b('one')} worker, plus that worker&apos;s share of the other ads (2,000 ÷ 8 = 250):{' '}
        {b('2,250/s')}, 225% busy. Salted into 4: each sub-key gets 500/s, busiest worker 500 + 250 = {b('750/s')}. The 12:00 row for #42 is now 2,600 +
        2,450 + 2,480 + 2,470 = {b('10,000')}.
      </>
    ),
    gotcha: (
      <>
        Every read of ad #42 now reads k rows (60 → {b('240')} for an hour), and with 8 workers, salting into 16 spreads no further than 8. Salt only the
        ads you have {b('measured')} as hot. The same trick fixes the hot row in card 2: 4 rows of 500 updates/s each (F18 split a balance row the same
        way).
      </>
    ),
  },
  {
    title: '6. Exact vs approximate: counting distinct users',
    definition: (
      <>
        Total clicks is easy to count exactly: add numbers. A <T k="distinct">distinct count</T> (&quot;how many different students clicked?&quot;) must
        remember every id. A <T k="hll">HyperLogLog</T> estimates it from a fixed ~{b('12 KB')} sketch, within about {b('1%')} (indicative). Same idea as
        F23&apos;s cardinality (&quot;how many different values&quot;), applied to ids.
      </>
    ),
    example: (
      <>
        Ad #42 had {b('2,000,000')} different viewers today. Exact: 2,000,000 × 40 B = {b('80 MB')} for one ad, one day. HyperLogLog: {b('12 KB')},
        reporting something like {b('2,013,000')} (0.65% high). For 1,001 ads: about {b('12 MB')} instead of tens of GB.
      </>
    ),
    gotcha:
      'Approximate numbers are fine on a dashboard and never on an invoice. A HyperLogLog only adds ids: you can merge 8 workers\' sketches, but you can\'t remove one user from it or subtract one sketch from another.',
  },
  {
    title: '7. Late clicks and the nightly recount',
    definition: (
      <>
        A late click is one that reaches a worker after its minute was written, such as a phone that was offline in a tunnel.{' '}
        <T k="recon">Reconciliation</T> recounts the day exactly from the raw click archive (every click kept in object storage, F20) and compares it with
        the stream&apos;s totals.
      </>
    ),
    example: (
      <>
        A click from 12:00:50 arrives at 12:03:10: worker 3 rewrites {code('(42, 12:00)')} from 10,000 to {b('10,001')} (how long to keep a minute open is
        F28&apos;s watermark topic). Overnight, the stream says ad #42 had {b('5,760,200')} clicks; the recount, deduping over the whole day, finds{' '}
        {b('5,758,900')}. The invoice uses {b('5,758,900')}; the gap is 1,300 (0.02%).
      </>
    ),
    gotcha:
      'You can only recount what you kept: write every raw click to the archive before counting it. If the stream and the recount disagree by more than a small threshold, that is a bug alarm, not something to average away.',
  },
  {
    title: '8. Two paths, and small tables for serving',
    definition: (
      <>
        The <T k="lambda">lambda architecture</T> runs a fast streaming path for dashboards and a slow batch path for exact results over the same events.
        Dashboards read only the small summary tables.
      </>
    ),
    example: (
      <>
        An hour of all ads: {b('60,060')} summary rows (1,001 × 60) vs {b('14,400,000')} raw clicks (4,000 × 3,600). The advertiser&apos;s &quot;last hour
        of ad #42&quot; chart reads {b('60')} rows.
      </>
    ),
    gotcha:
      'Two paths means the same counting logic written twice, and the two copies drift apart. Many teams run one streaming job and use the batch only as a check and for billing (M20 calls the alternative Kappa).',
  },
];

export const MYTHS: { myth: string; truth: ReactNode }[] = [
  {
    myth: 'Clicks time out because the database is too small; buy a bigger one.',
    truth: (
      <>
        The limit is one row&apos;s lock, not the machine: at about 1 ms per {code('UPDATE')}, ad #42&apos;s row takes about 1,000 updates/s on any
        hardware. 2,000/s on that row queues 1,000 more every second while the CPU sits mostly idle.
      </>
    ),
  },
  {
    myth: 'Pre-aggregating throws data away, so the numbers get worse.',
    truth:
      'The minute total is exactly the sum of its clicks: 10,000 clicks → one row that says 10,000. The raw clicks are still kept in the archive for the recount; only the dashboard\'s copy is summarised.',
  },
  {
    myth: 'Every number must be exact or it\'s wrong.',
    truth:
      'A dashboard showing 2,013,000 unique viewers instead of 2,000,000 changes no decision, and costs 12 KB instead of 80 MB. Exactness is needed where money moves: the invoice.',
  },
  {
    myth: 'The live count is the bill.',
    truth:
      'The live count misses clicks later than the open minute and repeats older than the dedupe window. Bills come from the nightly recount (5,758,900 in card 7, not the live 5,760,200).',
  },
];

/* ---------- Play ---------- */

export const CONCEPT =
  'Count the viral ad. You pick how many click events arrive per second, how they are counted, how much of the traffic one viral ad takes, and how many sub-keys that ad is split into. The sandbox shows where the load lands: the database, the hottest row, the busiest worker, how many clicks are billed twice, and how many rows a dashboard reads.';

export const IDEA: ReactNode =
  'write one row per ad per minute instead of one per click, drop repeats by click id, and split the one hot ad across workers; the database, the busiest worker and the bill each tell you which of the three you skipped.';

export const WORKLOAD: ReactNode[] = [
  <>
    Ad {b('#42')} takes the hottest-ad share {b('h')} of all events; the other {b('1 − h')} is spread evenly over {b('1,000')} other ads. Every ad with
    any share gets at least one click every minute.
  </>,
  <>
    {b('2%')} of arriving events repeat a click id already seen, and every repeat arrives within 10 minutes of the original. The slider counts{' '}
    {b('arriving events, repeats included')}. Price: {b('$0.10')} per billed click.
  </>,
  <>
    Database: {b('5,000')} row writes/s in total; one row takes at most {b('1,000')} updates/s (about 1 ms of row lock each, F18).{' '}
    {code('UPDATE per click')} does one row write per event and has no dedupe step.
  </>,
  <>
    Workers (pre-aggregate strategies): {b('8')}, each processing {b('1,000')} events/s. The 1,000 other ads are split evenly (125 each). Ad #42&apos;s k
    sub-keys are dealt round-robin over the workers, so they reach {code('min(k, 8)')} different workers equally. Each worker writes one row per (key,
    minute) at the end of each minute.
  </>,
  <>
    Salting: only ad #42 is salted. Under {code('UPDATE per click')}, k splits ad #42&apos;s row into k rows picked at random.
  </>,
  <>
    Dedupe ({code('Pre-aggregate + dedupe')}): each worker keeps the click ids of the last {b('10 minutes')} (600 s), {b('40 B')} per id.
  </>,
  <>Dashboard: &quot;the last hour of ad #42&quot; reads one summary row per (sub-key, minute).</>,
];

export const WORKLOAD_NOTE =
  'All figures indicative. Default state: 4,000 events/s, UPDATE per click, hottest ad 20%, 1 salt key.';

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'Viral ad, one UPDATE per click', input: { rate: 4000, strategy: 'click', share: 50, salt: 1 } },
  { name: 'Pre-aggregate, viral ad unsalted', input: { rate: 4000, strategy: 'pre', share: 50, salt: 1 } },
  { name: 'Salted and deduped', input: { rate: 4000, strategy: 'dedupe', share: 50, salt: 16 } },
];

export const PRESET_TABLES: { name: string; rows: [string, string, string][] }[] = [
  {
    name: 'Viral ad, one UPDATE per click (4,000/s / UPDATE per click / 50% / k 1)',
    rows: [
      ['Database writes', '4,000 ÷ 5,000 = 80%', '4,000/s of 5,000/s (warn)'],
      [
        'Hottest row',
        '4,000 × 50 ÷ (100 × 1) = 2,000; (2,000 − 1,000) × 60 = 60,000',
        '2,000/s on one row · max 1,000/s (hot row locked, saturated, +60,000 waiting per minute) (bad)',
      ],
      ['Busiest worker', '', 'not used: app servers UPDATE the database directly'],
      ['Counted twice', '0.02 × 4,000 × 60 = 4,800; × $0.10', '+4,800/min (2% of events) · $480/min over-billed (bad)'],
      ['Dashboard read', '60 × 1; raw 3,600 × 4,000 × 0.5 = 7,200,000', '60 rows (raw 7,200,000) (ok)'],
    ],
  },
  {
    name: 'Pre-aggregate, viral ad unsalted (4,000/s / Pre-aggregate / 50% / k 1)',
    rows: [
      ['Database writes', 'rowsMin = 1,000 + 1 = 1,001; 1,001 ÷ 60 = 16.68', '16.7/s (1,001 rows/min) of 5,000/s (ok)'],
      ['Hottest row', '', '1 row for ad 42, written once a minute (ok)'],
      [
        'Busiest worker',
        'hotPart = 4,000 × 50 ÷ 100 = 2,000; evenPart = 4,000 × 50 ÷ 800 = 250; busy 2,250; (2,250 − 1,000) × 60 = 75,000',
        '2,250/s · max 1,000/s (saturated, +75,000 behind per minute) (bad); other workers 250/s',
      ],
      ['Counted twice', 'as preset 1', '+4,800/min (2% of events) · $480/min over-billed (bad)'],
      ['Dashboard read', '60 × 1', '60 rows (raw 7,200,000) (ok)'],
    ],
  },
  {
    name: 'Salted and deduped (4,000/s / Pre-aggregate + dedupe / 50% / k 16)',
    rows: [
      ['Database writes', 'rowsMin = 1,000 + 16 = 1,016; 1,016 ÷ 60 = 16.93', '16.9/s (1,016 rows/min) of 5,000/s (ok)'],
      ['Hottest row', '', '16 rows for ad 42, written once a minute (ok)'],
      ['Busiest worker', 'spread = min(16, 8) = 8; hotPart = 2,000 ÷ 8 = 250; evenPart 250; busy 500', '500/s of 1,000/s (ok); every worker 500/s'],
      ['Counted twice', 'memB = 4,000 × 600 × 40 = 96,000,000 B; ÷ 8 = 12 MB', '0 · seen ids 96 MB (12 MB per worker, 10 min) (ok)'],
      ['Dashboard read', '60 × 16 = 960', '960 rows (raw 7,200,000) (warn)'],
    ],
  },
];

export const DEFAULT_NOTE =
  'Default state (no preset): 4,000/s, UPDATE per click, 20%, k 1 → database 4,000/s of 5,000/s (80%, warn); hottest row 4,000 × 20 ÷ 100 = 800/s of 1,000/s (80%, warn); busiest worker not used; counted twice +4,800/min · $480/min; dashboard 60 rows (raw 3,600 × 4,000 × 0.2 = 2,880,000).';

export const MISSIONS: ReactNode[] = [
  <>
    Load {b('Viral ad, one UPDATE per click')}: ad #42&apos;s row needs {b('2,000/s')} against a 1,000/s ceiling, {b('+60,000')} waiting per minute. Set
    Salt keys to <em>4</em>: {b('500/s')} per row. Now drag clicks to {b('6,000')}: each row is fine at {b('750/s')}, but the database needs{' '}
    {b('6,000/s of 5,000')} (saturated). Switch to <em>Pre-aggregate</em>: {b('16.7')} writes/s, but the busiest worker hits {b('1,125/s')} (saturated);
    set Salt keys to <em>16</em>: {b('750/s')}.
  </>,
  <>
    Load {b('Pre-aggregate, viral ad unsalted')}: one worker carries {b('2,250/s')} while seven carry {b('250/s')}. Set Salt keys <em>4</em>: busiest{' '}
    {b('750/s')}, dashboard {b('60 → 240')} rows. <em>16</em>: {b('500/s')}, {b('960')} rows. Push Hottest ad share to {b('80%')}: still {b('500/s')},
    because 16 sub-keys over 8 workers already make every worker equal (4,000 ÷ 8). Back to k <em>1</em>: {b('3,300/s')}.
  </>,
  <>
    Load {b('Salted and deduped')}: nothing is billed twice and the seen ids take {b('96 MB')}. Switch to <em>Pre-aggregate</em>: {b('+4,800')} clicks a
    minute billed twice, {b('$480/min')} ($28,800 an hour). Switch back and drag clicks to {b('20,000')}: the seen ids grow to {b('480 MB')}, and every
    worker needs {b('2,500/s')}: salting spreads load, but 8 × 1,000 = 8,000/s is all the workers can do. You need at least 20.
  </>,
];

export const MISSION_ARITHMETIC =
  'Mission 1: k 4: 4,000 × 50 ÷ 400 = 500. E 6,000: hotRow 6,000 × 50 ÷ 400 = 750; dbW 6,000 > 5,000 → +60,000 queued per minute. Pre-aggregate, k 4: rowsMin 1,004 ÷ 60 = 16.73; hotPart 6,000 × 0.5 ÷ 4 = 750, evenPart 6,000 × 0.5 ÷ 8 = 375, busy 1,125 → +7,500 behind per minute. k 16: 6,000 × 0.5 ÷ 8 + 375 = 375 + 375 = 750. Mission 2: k 4: 2,000 ÷ 4 + 250 = 750; k 16: 2,000 ÷ 8 + 250 = 500; h 80%, k 16: 4,000 × 0.8 ÷ 8 + 4,000 × 0.2 ÷ 8 = 400 + 100 = 500; k 1: 3,200 + 100 = 3,300. Mission 3: 4,800 × $0.10 = $480; × 60 = $28,800. E 20,000: 20,000 × 600 × 40 = 480,000,000 B; busy 20,000 × 0.5 ÷ 8 + 20,000 × 0.5 ÷ 8 = 1,250 + 1,250 = 2,500; 20,000 ÷ 1,000 = 20 workers.';

/* ---------- Compare & Bridge ---------- */

export const RULE_OF_THUMB: string[] = [
  'Never UPDATE one row per event once a key gets more than a few hundred a second: count in memory per (key, minute) and write one row per minute as an upsert, not an increment.',
  'Drop repeats by an id minted once per event and size the window (rate × window × ~40 B); salt only keys you\'ve measured as hot, and check the busiest worker = rate × (h ÷ k + (1 − h) ÷ workers).',
  'Dashboards get fast, approximate or slightly late numbers; bills come from an exact recount of raw events you kept.',
];

export const TOOLS_NOTE = 'Indicative; from memory, not verified against sources.';

export const TOOLS: { tool: string; kind: ReactNode; good: ReactNode; watch: ReactNode }[] = [
  {
    tool: 'Apache Druid / Apache Pinot (oss)',
    kind: 'Real-time analytics databases that read events straight from Kafka and can roll them up per key and time as they arrive',
    good: 'Sub-second dashboards that filter and group recent events ("clicks per ad per minute, by country"); approximate distinct counts built in',
    watch: 'Many node types to run; Druid\'s ingest-time rollup keeps only the totals, so keep raw events elsewhere for recounts',
  },
  {
    tool: 'ClickHouse (oss)',
    kind: 'A columnar SQL database (F30) that can pre-aggregate on insert with materialized views into summing tables',
    good: 'Very fast GROUP BY over billions of rows on a few machines; ad and product analytics',
    watch: 'Totals are merged in the background, so queries must still SUM; duplicate removal on insert is limited and eventual',
  },
  {
    tool: 'Apache Flink (oss)',
    kind: 'A stream processor that runs the per-(ad, minute) counting job with state and checkpoints',
    good: 'Keyed counting, dedupe sets and late-click handling across many workers (F28 covers how)',
    watch: 'One hot key still lands on one task unless you salt or pre-aggregate; state size grows with the dedupe window',
  },
  {
    tool: 'Redis (oss)',
    kind: 'An in-memory store with atomic counters (INCRBY) and HyperLogLog (PFADD / PFCOUNT, ~12 KB, ~0.81% error)',
    good: 'Live counters and unique-visitor estimates for small apps, in microseconds',
    watch: 'An increment retried after a timeout counts twice; one hot key sits on one node; memory is the limit',
  },
  {
    tool: 'BigQuery APPROX_COUNT_DISTINCT (gcp)',
    kind: 'An approximate distinct-count function (HyperLogLog-based) in a cloud warehouse',
    good: 'Unique users over billions of rows in seconds, much cheaper than an exact COUNT(DISTINCT …)',
    watch: 'Approximate by design; fine for reports, not for invoices; queries are billed by bytes scanned',
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-20-ad-click-aggregation',
  translations: [
    {
      intuition: '"Each polling station phones in one total per hour"',
      mastery: 'Two-stage aggregation: local pre-aggregate per node per flush interval + global merge with associative functions (sum, count, HLL)',
    },
    {
      intuition: '"Catch the ballot posted twice by its serial number"',
      mastery: 'click_id dedup in keyed state with a TTL; state ≈ λ · TTL · ~40 B; duplicates older than the TTL leak into billing',
    },
    {
      intuition: '"Split the city-centre station across 4 counting tables"',
      mastery: 'Hot-key skew in keyed partitioning; throughput ceiling c ÷ (h + (1 − h) ÷ N); salting (M01) vs two-stage aggregation',
    },
    {
      intuition: '"Write the hour\'s total, don\'t add to it"',
      mastery: 'Idempotent upsert keyed (ad_id, window_start) vs non-idempotent increment sinks',
    },
    {
      intuition: '"TV estimate tonight, certified count later"',
      mastery: 'Reconciliation: stream totals vs a batch recompute over the immutable raw archive; invoices from reconciled totals',
    },
    {
      intuition: '"A fast path and a slow path"',
      mastery: 'Lambda vs Kappa: replay from the retained log or archive into a new table, then switch readers atomically',
    },
  ],
  changes: [
    'A viral ad is detected, not guessed: hot keys get two-stage aggregation or salting automatically, because one slow partition backs up the whole job and every ad\'s numbers fall behind.',
    'Fixing a counting bug means replaying days of clicks into a new table and switching readers atomically, so the log\'s retention or a raw archive must cover the oldest bug you might find.',
    'Dedupe windows are sized against lost revenue (bots and re-sends can repeat hours later), invalid traffic is filtered before billing, and stream and batch totals are compared on a schedule with an alert threshold.',
  ],
};

/* ---------- Practice ---------- */

const Q = 'f29-realtime-analytics-101-q';

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${Q}1`,
    kind: 'scenario',
    question:
      'A campus food-festival app shows live "taps per food truck". During the festival 3,000 taps/s arrive and one truck gets 50% of them. Each tap runs UPDATE trucks SET taps = taps + 1 WHERE id = :truck, which holds the row\'s lock about 1 ms. Taps start timing out, yet the database\'s CPU sits at 30%. What is going on?',
    options: [
      { id: 'a', text: 'A. The database is too small; move it to a machine with twice the cores.' },
      {
        id: 'b',
        text: 'B. One truck\'s row gets 1,500 updates/s but a row with a 1 ms lock takes only about 1,000/s, so updates queue for its lock; count in memory and write per minute, or split that row.',
        correct: true,
      },
      { id: 'c', text: 'C. trucks.id has no index, so every update scans the table.' },
      { id: 'd', text: 'D. The isolation level is too weak; switch to Serializable so the updates stop clashing.' },
    ],
    hint: 'How many updates per second can one row take if each holds its lock for 1 ms?',
    explanation:
      '0.5 × 3,000 = 1,500 updates/s on one row, against about 1 ÷ 0.001 = 1,000/s: 500 more join the lock queue every second, while the CPU has little to do (B). Pre-aggregating turns those 1,500/s into one write a minute; splitting the row into 4 gives 375/s each. More cores (A) don\'t make one row\'s lock shorter. id is the primary key, already indexed (C, F04). Serializable (D) keeps the same lock and adds rollbacks and retries on the busiest row (F18).',
  },
  {
    id: `${Q}2`,
    kind: 'scenario',
    question:
      'An advertiser shows that your invoice is about 2% higher than the clicks their own site received. Your counter reads clicks from a queue with at-least-once delivery, and the app retries a click that hasn\'t been acknowledged within 2 s. Each click carries a click id minted when the ad was shown. What is the best fix?',
    options: [
      { id: 'a', text: 'A. Count at most one click per (user, ad) per day.' },
      {
        id: 'b',
        text: 'B. Keep the click ids seen in the last 10 minutes on each worker and drop repeats, and bill from a nightly recount that dedupes over the whole day.',
        correct: true,
      },
      { id: 'c', text: 'C. Switch the queue to at-most-once delivery so nothing is delivered twice.' },
      { id: 'd', text: 'D. Subtract 2% from every invoice.' },
    ],
    hint: 'Which option removes exactly the repeated events and nothing else?',
    explanation:
      'Retries and re-deliveries repeat the same click id, so a seen-id set drops exactly those (B); the nightly recount catches the rare repeat that arrives after 10 minutes. A also drops real clicks: a student who clicks the same ad on two different visits is two billable clicks. C trades over-counting for silently losing clicks whenever a consumer crashes, so you under-bill instead (F14). D is a guess: the repeat rate changes with network quality and crashes, so every invoice would be wrong in a new way.',
  },
  {
    id: `${Q}3`,
    kind: 'scenario',
    question:
      'Click counting runs on 8 workers, each processing 1,500 events/s; clicks reach workers by ad id. A viral ad takes 60% of 10,000 events/s, and one worker is falling further behind every minute. Which change gets every worker under 1,500/s?',
    options: [
      { id: 'a', text: 'A. Double to 16 workers.' },
      {
        id: 'b',
        text: 'B. Salt the viral ad into 8 sub-keys spread over the 8 workers and add the 8 partial counts when reading.',
        correct: true,
      },
      { id: 'c', text: 'C. Move the hot worker to a machine twice as fast (3,000/s).' },
      { id: 'd', text: 'D. Count only 1 in 10 of the viral ad\'s clicks and multiply by 10.' },
    ],
    hint: 'Compute the busiest worker as the hot ad\'s slice plus its share of everyone else.',
    explanation:
      'Today the busiest worker gets 6,000 + 4,000 ÷ 8 = 6,500/s. Salted into 8: 6,000 ÷ 8 + 4,000 ÷ 8 = 750 + 500 = 1,250/s on every worker (B). 16 workers (A) still put the whole ad on one: 6,000 + 4,000 ÷ 16 = 6,250/s. A 3,000/s machine (C) is still far short of 6,500/s. Sampling (D) does cut the load, but turns the bill for the advertiser who pays the most into an estimate; sampling is only acceptable on a dashboard.',
  },
  {
    id: `${Q}4`,
    kind: 'scenario',
    question:
      'Product wants a dashboard tile: "unique students who clicked each ad today", for 10,000 ads, live. A big ad has up to 2,000,000 different viewers; an exact set needs about 40 B per id. Advertisers are billed per click, not per unique viewer. What do you build?',
    options: [
      { id: 'a', text: 'A. An exact set of user ids per ad in RAM, so the tile is always exact.' },
      {
        id: 'b',
        text: 'B. A HyperLogLog per ad (about 12 KB each, around 1% error) for the tile, merged across workers; exact numbers, if ever needed, from the nightly batch.',
        correct: true,
      },
      { id: 'c', text: 'C. Show total clicks per ad; unique viewers and clicks are nearly the same.' },
      { id: 'd', text: 'D. A HyperLogLog per ad, and also use it to bill advertisers per unique viewer from now on.' },
    ],
    hint: 'Who reads this number, and does anyone pay by it?',
    explanation:
      'A dashboard tolerates about 1%, and 10,000 × 12 KB = 120 MB of sketches covers every ad (B). Exact sets (A) cost 80 MB for one 2,000,000-viewer ad alone, and tens of GB across all ads, every day, for a precision nobody acts on. Clicks (C) count repeats: a student who clicks 5 times is 5 clicks but 1 viewer. Billing (D) must be exact; an estimate that can be 1% off is fine on a tile and not on an invoice.',
  },
];

export const DESIGN: { prompt: ReactNode; numbers: ReactNode; walkthrough: ReactNode[]; rubric: string[] } = {
  prompt: (
    <>
      &quot;CampusMart&quot; is a student marketplace with {b('10,000')} users today and a plan for {b('1,000,000')}. Sellers pay {b('$0.05')} per click on
      promoted listings, and see a live dashboard of clicks per listing per minute plus &quot;unique viewers today&quot;. Design the counting: when to
      pre-aggregate, the key and the time slot, how repeats are dropped and the memory that takes, how many workers, how to handle the top listing in a
      flash sale, how bills stay exact while dashboards stay fast, and what you store. Show the arithmetic.
    </>
  ),
  numbers: (
    <>
      Numbers (indicative): {b('20')} promoted-listing clicks per user per day; peak = 10× the daily average (F08). {b('2%')} of click events are repeats
      (retries, re-deliveries, double-clicks). In a flash sale the top listing takes {b('50%')} of clicks. Up to {b('2,000')} promoted listings are clicked
      each minute. Workers process {b('1,000')} events/s each; run them at most about {b('70%')} busy. One database row takes about {b('1,000')} updates/s
      (F18). Dedupe window {b('10 minutes')}, {b('40 B')} per id. A raw click record is {b('200 B')}. HyperLogLog sketch {b('12 KB')}.
    </>
  ),
  walkthrough: [
    <>
      {b('Volumes.')} Today: 10,000 × 20 = {b('200,000')} clicks/day ÷ 86,400 = 2.3/s, peak ≈ {b('23/s')}. At 1M: {b('20,000,000')}/day ÷ 86,400 =
      231.5/s, peak ≈ {b('2,315/s')}.
    </>,
    <>
      {b('Today: keep it simple.')} Insert each raw click into PostgreSQL with a unique constraint on {code('click_id')} (F19): repeats fail the insert, so
      dedupe is free. Dashboards {code('GROUP BY listing, minute')} over 200,000 rows a day. Even the flash-sale listing is 0.5 × 23 = {b('11.6')}{' '}
      updates/s, far under 1,000/s. No stream processor needed.
    </>,
    <>
      {b('At 1M: why the simple design breaks.')} One {code('UPDATE')} per click would put 0.5 × 2,315 = {b('1,157.5/s')} on the top listing&apos;s row:
      over its 1,000/s ceiling. Raw inserts alone would be 2,315 writes/s and 20,000,000 rows a day for dashboards to group.
    </>,
    <>
      {b('Pre-aggregate per (listing, minute).')} Workers count in memory and upsert one row per key per minute: at most 2,000 rows a minute ={' '}
      {b('33.3')} writes/s instead of 2,315/s. Upper bound per day: 2,000 × 1,440 = {b('2,880,000')} summary rows (7× fewer than raw clicks), and older
      days can be rolled up to hourly rows (2,000 × 24 = 48,000/day).
    </>,
    <>
      {b('Workers and the hot listing.')} 2,315 ÷ (0.7 × 1,000) = 3.3 → {b('4')} workers. Unsalted, the top listing&apos;s worker gets 1,157.5 + 1,157.5
      ÷ 4 = {b('1,447/s')}: saturated. Salt the top listing into {b('4')} sub-keys: 1,157.5 ÷ 4 + 1,157.5 ÷ 4 = {b('579/s')} (58%) on every worker; its
      dashboard adds 4 rows per minute. Salt only listings measured as hot.
    </>,
    <>
      {b('Dedupe.')} 2,315 × 600 s = 1,389,000 ids × 40 B = {b('55.6 MB')} at peak, about {b('13.9 MB')} per worker. Without it: 2% × 20,000,000 ={' '}
      {b('400,000')} clicks a day billed twice = {b('$20,000/day')}.
    </>,
    <>
      {b('Exact bills, fast dashboards.')} Write every raw click to object storage (F20) before counting: 20,000,000 × 200 B = {b('4 GB/day')}. Each
      night, recount clicks per listing deduping over the whole day; invoices use the recount, and a stream-vs-recount gap above, say, 0.1% raises an
      alert. Late clicks inside the open minute update the row (F28 sets how long it stays open); later ones are fixed by the recount.
    </>,
    <>
      {b('Unique viewers.')} One HyperLogLog per listing per day: 2,000 × 12 KB = {b('24 MB/day')}, about 1% error, merged across the 4 workers. Never
      billed.
    </>,
  ],
  rubric: [
    'You computed peak click events at both sizes (23/s and 2,315/s) and kept the simple raw-insert design at 10,000 users, with a reason.',
    'You showed the hot-row problem with numbers (1,157.5/s vs 1,000/s) and pre-aggregated per (listing, minute) with upserts, giving writes/s and rows/day.',
    'You sized workers with headroom and salted only the hot listing, with busiest-worker arithmetic before (1,447/s) and after (579/s).',
    'You deduped by a click id minted per view, sized the seen-id memory (55.6 MB), and priced what skipping it costs ($20,000/day).',
    'You billed from an exact nightly recount over kept raw clicks, and used approximate numbers (HyperLogLog, live counts) only on dashboards.',
  ],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'Real-time analytics', def: DEFS.rta },
  { term: 'Hot row', def: DEFS.hotRow },
  { term: 'Pre-aggregation', def: DEFS.preagg },
  { term: 'Dedupe window', def: DEFS.window },
  { term: 'Key salting', def: DEFS.salting },
  { term: 'Partial count', def: DEFS.partial },
  { term: 'Distinct count', def: DEFS.distinct },
  { term: 'HyperLogLog', def: DEFS.hll },
  { term: 'Reconciliation', def: DEFS.recon },
  { term: 'Lambda architecture', def: DEFS.lambda },
];
