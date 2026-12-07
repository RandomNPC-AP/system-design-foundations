import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  sample:
    "One measurement in a metrics system: a metric name, a set of labels, a timestamp and one number, such as http_requests_total{endpoint='/events'} = 1,042 at 10:00:15.",
  label:
    "A key=value pair attached to a metric, such as status='500' or server='web-1', so you can filter and group by it; every distinct value creates separate series.",
  series: 'All the samples of one exact metric name + label combination, stored as a list of (timestamp, value) pairs in time order.',
  counter:
    'A metric that only goes up (requests served, bytes sent) and resets to 0 when the process restarts; you look at how fast it rises, its rate, not its value.',
  gauge: 'A metric that goes up and down and is read as it is right now, such as memory in use, queue length or temperature.',
  histogram:
    'A metric that counts observations into fixed ranges (buckets), such as requests that took at most 50, 100 or 250 ms, plus their sum and count, so percentiles can be estimated later and added up across servers.',
  cardinality:
    'The number of distinct series a metric has: the product of the number of distinct values of each of its labels, such as 5 endpoints × 4 status codes × 20 servers = 400.',
  scrape:
    "When the monitoring server fetches a target's current metric values over HTTP (GET /metrics) every scrape interval, instead of the target sending them; also called pull.",
  tsdb: 'A database built for time series: it appends each series\' samples in time order, compresses neighbouring samples to a byte or two, and deletes old data by dropping whole time blocks.',
  downsampling:
    'Replacing old detailed samples with one summary point per longer window (for example min, max, sum and count per 5 minutes), so long time ranges take less space and are faster to chart.',
} as const;

type DefKey = keyof typeof DEFS;

function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const code = (s: string) => <code className="font-mono text-xs">{s}</code>;
const b = (s: ReactNode) => <strong className="font-medium text-zinc-100">{s}</strong>;

export const SUMMARY =
  'Follow one number from a server memory into a time-series store: counters, gauges and histograms, why every new label value multiplies your series, how a store squeezes 16-byte samples into about 2 bytes, and how 5-minute rollups make a year of history cheap to keep and fast to chart.';

export const PREREQS: ReactNode[] = [
  'From F08: p99 is the value only the slowest 1% of requests exceed, found by sorting; and you can\'t average two servers\' p99s to get the p99 of both.',
  'From F22: an LSM tree collects writes in RAM and writes them out as sorted files that are never edited; old data leaves only when files are merged or dropped.',
  'CS basics and F16: a timestamp is a count of milliseconds since the epoch (8 bytes), a double is 8 bytes, and two numbers that are almost equal share most of their bits.',
];

export const TOY_NOTE: ReactNode = (
  <>
    All bytes per sample, RAM per series, node capacities, row sizes and rollup sizes are {b('indicative')} toy constants (stated in the Play tab), chosen so the arithmetic is easy to
    check by hand. They reuse F08&apos;s day of 86,400 s and decimal units (1 KB = 1,000 B). Real stores (Prometheus, InfluxDB, …) differ in every constant. Word clashes: a histogram
    &quot;bucket&quot; is a counting range, not F20&apos;s storage bucket; &quot;push&quot; here is an app sending its own metrics, not F15&apos;s push notification; &quot;logs&quot; means
    F32&apos;s request log lines, not F14&apos;s broker Log.
  </>
);

export const ANALOGY: ReactNode =
  'A school weather station has 3 rooftop sensors, and every minute a student writes down temperature, wind and rain for each one: 3 sensors × 3 measurements = 9 columns in the logbook, each its own running list. Writing "same as last, +0.1" is much shorter than copying out "18.4 °C" again, and after a month the teacher keeps only hourly averages and highs, so the shelf doesn\'t fill up. If someone decides to log the temperature separately for every student who walks past, there\'s a new column per student and the logbook explodes. The analogy breaks down on scale: a real store fills millions of "columns" every 15 seconds.';

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: '"Is /login slower than yesterday?" "Which server is running out of memory?" Answering needs numbers from every server every few seconds, kept for months: millions of tiny writes a day that are never changed and are read back as time ranges. A plain SQL table spends about 70 bytes and an index entry on each 16-byte number.',
  },
  {
    label: 'Fix',
    body: 'Keep each number as a time series: one list per name + label combination, appended in time order. A time-series database compresses neighbouring samples to about 2 bytes each, keeps recent data close at hand, and turns old detail into 5-minute summaries.',
  },
  {
    label: 'When not to use it',
    body: 'Questions about one user or one request ("why was Ana\'s checkout slow?") belong in logs and traces (F32), not in metric labels.',
  },
];

export const TOY_SETUP: ReactNode = (
  <>
    {b('ClubHub')}, F01&apos;s school clubs site, now runs on {b('20')} app servers, {code('web-1')} … {code('web-20')}, behind a load balancer (F03). One monitoring server collects
    numbers from all of them. Series per server = 5 × 4 × 10 + 50 = {b('250')}; for 20 servers, {b('5,000')}. The request counter alone is 5 × 4 × 20 = {b('400')} series.
  </>
);

export interface ToyTable {
  title: string;
  head: string[];
  rows: ReactNode[][];
  note?: ReactNode;
}

export const TOY_TABLES: ToyTable[] = [
  {
    title: 'Toy setup (indicative)',
    head: ['Thing', 'Value'],
    rows: [
      ['Endpoints (route templates)', <>5: {code('/events')}, {code('/clubs/:id')}, {code('/login')}, {code('/search')}, {code('/posters')}</>],
      ['Status codes seen', '4: 200, 404, 500, 503'],
      [
        'Metrics per endpoint and status code',
        <>10 series: {code('http_requests_total')} (counter), {code('http_response_bytes_total')} (counter), {code('http_request_duration_seconds')} (histogram: 6 buckets + sum + count = 8)</>,
      ],
      ['Machine metrics per server', '50 series (CPU, memory, disk, network, …)'],
      ['Scrape interval', 'every 15 s'],
      ['One raw sample', '16 B: 8 B timestamp (milliseconds since the epoch, F16) + 8 B number (a 64-bit float)'],
    ],
  },
];

export const TRACE_TITLE =
  'Toy setup: ClubHub. One request to GET /events on web-1 at 10:00:10, then the 10:00:15 scrape, then a dashboard five minutes later.';

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Count in RAM',
    detail: (
      <>
        web-1 answers GET /events with 200 in 42 ms. In its own memory, the counter {code('http_requests_total{endpoint="/events", status="200"}')} goes 1,041 → 1,042, and the latency
        histogram&apos;s &quot;at most 50 ms&quot; bucket (and every larger one) gains 1. Nothing is sent anywhere yet.
      </>
    ),
  },
  {
    label: 'Scrape',
    detail: (
      <>
        At 10:00:15 the monitoring server sends {code('GET http://web-1/metrics')}. The reply is a text page with one line per series: 250 lines, about 20 KB. Each line becomes one sample:
        name + labels, time 10:00:15, value 1,042.
      </>
    ),
  },
  {
    label: 'Find the series',
    detail: (
      <>
        The store adds {code('server="web-1"')} and looks up the full label set in its series index: it is series #17, which already exists, so no new memory. It appends (10:00:15, 1,042)
        to the end of #17&apos;s current chunk. A label set it had never seen would create a new series (about 4 KB of RAM).
      </>
    ),
  },
  {
    label: 'Compress',
    detail:
      'The last two timestamps were 09:59:45 and 10:00:00: gaps of 15 s and 15 s, so "same gap as last time" is stored in 1 bit. The value 1,042 is stored as its difference from 1,030 (only the bits that changed). The sample costs about 2 B instead of 16.',
  },
  {
    label: 'Query',
    detail:
      'At 10:05:15 a dashboard asks "requests per second to /events over the last 5 minutes": the counter read 1,042 at 10:00:15 and 1,342 at 10:05:15 → (1,342 − 1,042) ÷ 300 s = 1.0 request/s. An alert rule is the same kind of query run every minute with a threshold; what to alert on is F32.',
  },
];

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: '1. Samples, labels and series',
    definition: (
      <>
        A <T k="sample">metric sample</T> is a name, some <T k="label">labels</T>, a timestamp and one number. Each unique name + label combination is one{' '}
        <T k="series">time series</T>: a list of (timestamp, value) pairs that only ever grows at the end.
      </>
    ),
    example: (
      <>
        {code('http_requests_total{server="web-1", endpoint="/events", status="200"}')} = 1,042 at 10:00:15. The same name with {code('status="500"')} is a different series. On web-1 alone this
        one metric is 5 endpoints × 4 status codes = 20 series. One sample is 16 B raw (8 B time + 8 B value); the name and labels (about 60 B) are stored once per series, not with every sample.
      </>
    ),
    gotcha:
      'A metric is a number, not an event: after counting, the store no longer knows which 1,042 requests these were. And changing any label value (a server renamed, a new version tag on each deploy) starts a brand-new series; the old one just stops.',
  },
  {
    title: '2. Counters and gauges',
    definition: (
      <>
        A <T k="counter">counter</T> only goes up, so you look at its rate: the increase over a window ÷ the window&apos;s length. A <T k="gauge">gauge</T> goes up and down (memory in use, queue
        length); you read its value as it is.
      </>
    ),
    example:
      "Counter 1,042 at 10:00:15 and 1,342 at 10:05:15: 300 ÷ 300 s = 1.0/s. If web-1 restarts at 10:03 after reaching 1,200, the counter starts again from 0 and reads 60 at 10:05:15: increase = (1,200 − 1,042) + 60 = 218, rate 0.73/s. The query tool treats any drop as a restart. Gauge memory_used: 1.2 GB, 1.5 GB, 1.1 GB; you graph those values directly.",
    gotcha:
      'The two classic mistakes: graphing a raw counter (a line that only climbs and tells you nothing about traffic) and taking the rate of a gauge (memory going from 1.2 to 1.5 GB is not "0.02 GB per second of memory").',
  },
  {
    title: '3. Histograms: count now, estimate p99 later',
    definition: (
      <>
        A <T k="histogram">histogram</T> counts each request into fixed ranges called buckets (&quot;took at most 50 ms&quot;, &quot;at most 100 ms&quot;, …), plus a sum and a count. Each bucket is a
        counter. (Not F20&apos;s storage bucket: here a bucket is one counting range.)
      </>
    ),
    example:
      'Last 5 minutes on /events, 300 requests: at most 25 ms 180 · 50 ms 270 · 100 ms 291 · 250 ms 298 · 1,000 ms 300 · all 300. p99 is the request at position ⌈0.99 × 300⌉ = 297 (F08\'s rule): more than 291, at most 298, so it falls between 100 and 250 ms. Assuming those 7 are evenly spread, 100 + (297 − 291) ÷ (298 − 291) × 150 ≈ 229 ms.',
    gotcha:
      'The answer is only as sharp as the bucket edges: if p99 sits in the 250–1,000 ms bucket, all you know is "somewhere in there", so put edges near your target. One histogram is 6 buckets + sum + count = 8 series per label set. To get the p99 of all 20 servers, add their bucket counts first, then estimate; never average their p99s (F08).',
  },
  {
    title: '4. Cardinality: labels multiply',
    definition: (
      <>
        <T k="cardinality">Cardinality</T> is how many series a metric has: multiply the number of distinct values of each label. A bounded label has a small fixed set of values (status code,
        endpoint, server); an unbounded one grows with your users or traffic (user id, request id, email, a raw URL like {code('/clubs/8812')}).
      </>
    ),
    example:
      'http_requests_total: 5 endpoints × 4 status codes × 20 servers = 400 series. Add user_id with 10,000 active users: 400 × 10,000 = up to 4,000,000 series. At about 4 KB of RAM per series (indicative): 1.6 MB → 16 GB, for one metric. Scraped every 15 s: 400 ÷ 15 = 26.7 samples/s → 266,667/s.',
    gotcha:
      'Series cost RAM and storage whether or not anyone ever queries them. Label endpoints by route template (/clubs/:id, 1 value) rather than raw URL (/clubs/8812, one value per club), and put per-user or per-request detail in logs and traces (F32).',
  },
  {
    title: '5. Scrape (pull) or push, and the ingest rate',
    definition: (
      <>
        To <T k="scrape">scrape</T> is to pull: the monitoring server sends {code('GET /metrics')} to every server every scrape interval and stores what comes back. Push is the other way round: the
        app sends its numbers to a collector (not F15&apos;s push notifications; this is your app reporting its own metrics). Either way, the ingest rate is samples/s = series ÷ scrape interval.
      </>
    ),
    example: (
      <>
        20 servers every 15 s = 20 ÷ 15 = 1.33 scrapes/s, bringing 5,000 ÷ 15 = 333 samples/s. If web-7 doesn&apos;t answer, the store records {code('up{server="web-7"} = 0')}: a free
        &quot;is it alive&quot; check. A nightly import job that runs for 40 s can finish between two 60 s scrapes and never be seen; it should push its final counts before it exits.
      </>
    ),
    gotcha:
      'With push, a dead server just goes quiet, which looks the same as "nothing to report". And after an outage, agents that buffered samples send them all at once. Scraping every 5 s instead of 15 s triples the samples; it doesn\'t change the number of series.',
  },
  {
    title: '6. Why not a normal SQL table?',
    definition: (
      <>
        You could store one row per sample: {code('(series_id, ts, value)')}. Every insert is a row with a header plus an index entry (F04), old data is removed with DELETE, and the query
        &quot;web-1&apos;s /events for the last hour&quot; picks 240 rows out of millions interleaved from 5,000 series.
      </>
    ),
    example:
      '5,000 series × 5,760 scrapes a day = 28,800,000 rows/day, 333 inserts/s. At about 70 B per row including its index entry (indicative), that is 28,800,000 × 70 = 2.02 GB/day, against 57.6 MB in a time-series store at 2 B/sample: 35× more. With F22\'s B-tree, each insert may also rewrite a 4 KB page.',
    gotcha:
      'It works at small scale; TimescaleDB is PostgreSQL with time-partitioned tables and compression. The pain grows with series: the user_id label from card 4 means 266,667 inserts/s, and dropping last month means deleting 864,000,000 rows one by one (tombstones and clean-up, F11 and F22) instead of deleting a few files.',
  },
  {
    title: '7. The time-series database: append and compress',
    definition: (
      <>
        A <T k="tsdb">time-series database</T> (TSDB) keeps each series&apos; samples together in time order: the newest chunk in RAM, older chunks written out every couple of hours as files that are
        never edited (F22&apos;s idea of immutable files, cut by time). Gorilla compression (from Facebook&apos;s Gorilla paper) stores each timestamp as the change in the gap (&quot;delta-of-delta&quot;)
        and each value XOR&apos;d with the previous one, so only changed bits are kept.
      </>
    ),
    example:
      'Times 10:00:00, :15, :30, :45 → gaps 15, 15, 15 → changes in gap 0, 0 → 1 bit each. Values 1,042, 1,042, 1,043: an unchanged value XORs to 0 → 1 bit; a changed one keeps only the differing bits. Facebook reported about 1.37 B per sample (indicative); this chapter uses 2 B: 28,800,000 samples/day × 16 B = 460.8 MB raw vs × 2 B = 57.6 MB, 8× smaller.',
    gotcha:
      "It works because neighbours are alike: jittery scrape times or a value that jumps randomly every time compress far worse. And you can't change a sample in the middle of a compressed chunk; that's fine because metrics are never edited.",
  },
  {
    title: '8. Retention and downsampling',
    definition: (
      <>
        Retention is how long you keep samples; old data leaves by deleting whole time blocks, not row by row. <T k="downsampling">Downsampling</T> (rollups) replaces old detail with one summary point
        per window: here, one point per 5 minutes holding min, max, sum and count (about 8 B, indicative).
      </>
    ),
    example:
      'One series at 15 s for a year: 5,760 × 365 = 2,102,400 samples × 2 B = 4,204,800 B ≈ 4.2 MB. Plan: 15 days raw (86,400 × 2 B = 172,800 B) + 5-minute rollups for a year (288 × 365 = 105,120 points × 8 B = 840,960 B) = 1,013,760 B ≈ 1.0 MB, 4.1× less. A year-long chart reads 105,120 points instead of 2,102,400 (20× fewer). For ClubHub\'s 5,000 series: 21.0 GB vs 5.07 GB.',
    gotcha:
      "A 5-minute average hides a 20-second spike, which is why the rollup keeps max and min too. And p99 can't be rebuilt from averaged p99s (F08): roll up a histogram by adding its bucket counts per window.",
  },
];

export const MYTHS: { myth: string; truth: ReactNode }[] = [
  {
    myth: 'Labels are free, so add user_id and we can slice by anything.',
    truth: 'Each distinct value copies every series of that metric: 400 series become up to 4,000,000, and 1.6 MB of RAM becomes 16 GB, spent whether or not anyone ever filters by user.',
  },
  {
    myth: 'Graph http_requests_total to see the traffic.',
    truth:
      'A counter only climbs: 1,000,000 → 1,036,000 over an hour looks like "growth" but is a flat 36,000 ÷ 3,600 = 10 requests/s, and each restart looks like a crash to 0. Graph its rate.',
  },
  {
    myth: 'A 5-minute average shows you the worst moment.',
    truth: 'CPU at 30% for 280 s and 100% for 20 s averages (8,400 + 2,000) ÷ 300 = 34.7%. Keep the max in rollups, and use histograms for latency.',
  },
  {
    myth: "Scrape more often and you'll catch everything.",
    truth:
      'Every 5 s instead of 15 s triples the samples (333 → 1,000/s) and the storage (57.6 → 172.8 MB/day), yet a queue-length gauge that spikes for 2 s between scrapes is still invisible. A counter can\'t miss events: it counts every one, and the interval only sets how finely you see them.',
  },
];

// ---------------------------------------------------------------- Play

export const CONCEPT =
  "You pick how many app servers there are, which extra label goes on every endpoint metric, how often the store scrapes, and how long it keeps detail. The sandbox works out how many series exist (up to: every label combination is counted as present), how many samples arrive per second, how much RAM the series index needs, how many bytes a day arrive raw vs compressed, how much disk the retention plan takes, and how many points a year-long chart of one series must read.";

export const IDEA: ReactNode =
  'series = the product of label values, and they set your RAM; series ÷ scrape interval sets your ingest; samples × ~2 B × retention sets your disk; rollups make the year cheap to read.';

export const WORKLOAD: ReactNode[] = [
  'Each app server exports 5 endpoints × 10 series (a request counter, a bytes counter and an 8-series latency histogram) for each value of the extra label, plus 50 machine series. With None the endpoint metrics carry no extra label.',
  'The extra label is added to the endpoint metrics only, one label at a time. The model counts every combination as present (the worst case: over a retention window, users reach every server through the load balancer).',
  'One raw sample is 16 B; compressed, 2 B. One 5-minute rollup point (min, max, sum, count) is 8 B.',
  'One TSDB node has 32 GB of RAM for the series index at 4 KB per active series (so 8,000,000 series), and appends 500,000 samples/s.',
  'Retention plans: Raw 15 days; Raw 1 year; Raw 15 d + 5-min 1 yr (rollups cover the whole year; the 15 raw days are kept alongside). 1 KB = 1,000 B, 1 GB = 10⁹ B, 1 TB = 10¹² B (F08).',
];

export const WORKLOAD_NOTE =
  'All figures indicative. Default state: 20 servers, no extra label, 15 s scrape, Raw 15 d + 5-min 1 yr.';

export const CONTROL_HELP = {
  servers: 'Machines being scraped; each exports 5 endpoints × 10 series per label value + 50 machine series.',
  label: 'A label added to every endpoint metric; each distinct value makes another copy of those series.',
  interval: "How often the store fetches every server's metrics; sets samples per second, not series.",
  plan: 'How long full detail is kept, and whether older data survives as 5-minute summaries.',
} as const;

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'Sensible labels', input: { servers: 20, label: 'status', interval: 15, plan: 'rollup' } },
  { name: 'Someone adds user_id', input: { servers: 20, label: 'user', interval: 15, plan: 'rollup' } },
  { name: 'Fast scrape, raw for a year', input: { servers: 100, label: 'status', interval: 5, plan: 'raw365' } },
];

export const PRESET_TABLES: { name: string; rows: [string, string, string][] }[] = [
  {
    name: 'Sensible labels',
    rows: [
      ['Active series', '50 × 20 × (4 + 1) = 5,000; extra 20 × 50 × 3 = 3,000', '5,000 series · +3,000 from the status code label (ok)'],
      ['Ingest', '5,000 ÷ 15 = 333.3; ÷ 500,000 = 0.067%', '333/s · <0.1% of one node (ok)'],
      ['Series memory', '5,000 × 4,000 = 20,000,000 B; ÷ 32 × 10⁹ = 0.0625%', '20.0 MB of 32 GB (<0.1%) (ok)'],
      ['Bytes per day', '5,000 × 5,760 = 28,800,000 samples; × 16 = 460,800,000; × 2 = 57,600,000', '461 MB raw → 57.6 MB compressed (8×)'],
      ['Stored', '57.6 MB × 15 = 864 MB; 5,000 × 840,960 = 4,204,800,000; total 5,068,800,000 B', '5.07 GB (raw 864 MB + rollups 4.20 GB)'],
      ['Year chart', '365 × 288', '105,120 points read (ok)'],
    ],
  },
  {
    name: 'Someone adds user_id',
    rows: [
      ['Active series', '50 × 20 × 100,001 = 100,001,000; extra 20 × 50 × 99,999 = 99,999,000', '100,001,000 series · +99,999,000 from the user id label (bad)'],
      ['Ingest', '100,001,000 ÷ 15 = 6,666,733.3; ÷ 500,000 = 1,333%', '6,666,733/s · one node appends 500,000/s (saturated) (bad)'],
      [
        'Series memory',
        '× 4,000 = 400,004,000,000 B (1,250% of 32 GB); nodes max(ceil(12.5001), ceil(13.33)) = 14',
        '400 GB needed · one node has 32 GB (saturated); hint "nodes needed: 14" (bad)',
      ],
      ['Bytes per day', '100,001,000 × 5,760 = 576,005,760,000 samples; × 16 = 9.216 × 10¹²; × 2 = 1.152 × 10¹²', '9.22 TB raw → 1.15 TB compressed (8×)'],
      [
        'Stored',
        '1.152 TB × 15 = 17,280,172,800,000; 100,001,000 × 840,960 = 84,096,840,960,000; total 101,377,013,760,000 B',
        '101 TB (raw 17.3 TB + rollups 84.1 TB)',
      ],
      ['Year chart', '365 × 288', '105,120 points read (ok: one series is still cheap to chart)'],
    ],
  },
  {
    name: 'Fast scrape, raw for a year',
    rows: [
      ['Active series', '50 × 100 × 5 = 25,000; extra 100 × 50 × 3 = 15,000', '25,000 series · +15,000 from the status code label (ok)'],
      ['Ingest', '25,000 ÷ 5 = 5,000; ÷ 500,000', '5,000/s · 1.0% of one node (ok)'],
      ['Series memory', '25,000 × 4,000 = 100,000,000 B; 0.3125%', '100 MB of 32 GB (0.3%) (ok)'],
      ['Bytes per day', '25,000 × 17,280 = 432,000,000 samples; × 16 = 6,912,000,000; × 2 = 864,000,000', '6.91 GB raw → 864 MB compressed (8×)'],
      ['Stored', '864 MB × 365 = 315,360,000,000 B', '315 GB (raw 315 GB + rollups 0 B)'],
      ['Year chart', '365 × 86,400 ÷ 5', '6,307,200 points read (bad)'],
    ],
  },
];

export const DEFAULT_NOTE =
  'Default state (no preset): S 20, None, 15 s, rollups gives 2,000 series (no extra label); 133/s, <0.1%; 8.00 MB of 32 GB (<0.1%); 2,000 × 5,760 = 11,520,000 samples, 184 MB raw → 23.0 MB compressed; stored 23.04 MB × 15 = 345.6 MB + 2,000 × 840,960 = 1,681,920,000, so 2.03 GB (raw 346 MB + rollups 1.68 GB); 105,120 points read.';

export const MISSIONS: ReactNode[] = [
  <>
    Load {b('Sensible labels')}: {b('5,000')} series, {b('20.0 MB')} of RAM. Switch Extra label to Customer id (1,000): {b('1,001,000')} series, {b('66,733/s')} (13.3%), {b('4.00 GB')} (12.5%), still one
    node. Switch to User id (100,000): {b('100,001,000')} series, {b('400 GB')} needed ({b('saturated')}, 14 nodes). Back on Customer id, drag App servers to 200: {b('10,010,000')} series,{' '}
    {b('40.0 GB')} needed ({b('saturated')}). One label choice moved RAM 20,000×.
  </>,
  <>
    Load {b('Sensible labels')} and set Scrape interval to 5 s: ingest {b('1,000/s')}, {b('173 MB/day')} compressed, stored {b('6.80 GB')}. Set it to 60 s: {b('83/s')}, {b('14.4 MB/day')},{' '}
    {b('4.42 GB')}. Series memory stays {b('20.0 MB')} throughout: the interval changes samples, not series.
  </>,
  <>
    Load {b('Fast scrape, raw for a year')}: {b('315 GB')} stored and {b('6,307,200')} points for one year-long chart. Switch Retention plan to Raw 15 d + 5-min 1 yr: {b('34.0 GB')} and{' '}
    {b('105,120')} points (60× fewer). Now set Scrape interval to 60 s: {b('22.1 GB')}; switch back to Raw 1 year: {b('26.3 GB')} and {b('525,600')} points. At slow scrapes rollups save little
    disk (1.2×) but still make the chart 5× cheaper.
  </>,
];

export const MISSION_ARITHMETIC =
  'Arithmetic for the missions: (1) customer, S 20: 50 × 20 × 1,001 = 1,001,000; ÷ 15 = 66,733.3 (13.35%); × 4,000 = 4,004,000,000 B (12.51%); stored 11,531,520,000 × 15 + 1,001,000 × 840,960 = 172,972,800,000 + 841,800,960,000 = 1.01 TB. User id: as preset 2. Customer, S 200: 50 × 200 × 1,001 = 10,010,000; × 4,000 = 40,040,000,000 B (125.1%); nodes max(ceil(1.25), ceil(1.33)) = 2. (2) 5 s: 5,000 ÷ 5 = 1,000/s; 5,000 × 17,280 × 2 = 172,800,000 B/day; stored 172.8 MB × 15 + 4,204,800,000 = 2,592,000,000 + 4,204,800,000 = 6,796,800,000. 60 s: 83.3/s; 5,000 × 1,440 × 2 = 14,400,000 B/day; 216,000,000 + 4,204,800,000 = 4,420,800,000. (3) rollups at 5 s: 864 MB × 15 = 12,960,000,000 + 25,000 × 840,960 = 21,024,000,000 → 33,984,000,000; 6,307,200 ÷ 105,120 = 60. At 60 s: compDay 25,000 × 1,440 × 2 = 72,000,000; rollups 1,080,000,000 + 21,024,000,000 = 22,104,000,000; raw 1 year 72,000,000 × 365 = 26,280,000,000; 26.28 ÷ 22.10 = 1.19; 525,600 ÷ 105,120 = 5.';

// ---------------------------------------------------------------- Compare

export const RULE_OF_THUMB: string[] = [
  'Count with counters and read their rate, snapshot with gauges, time with histograms; never put anything that grows with users or traffic (user id, request id, email, raw URL) in a label.',
  'Size it before you ship a label: series = product of label values (summed over metrics), samples/s = series ÷ scrape interval, RAM ≈ series × a few KB, disk ≈ samples × ~2 B × days kept.',
  'Keep raw detail for days to weeks and 5-minute rollups (min, max, sum, count, histogram buckets) for the year; questions about one user or one request go to logs and traces (F32).',
];

export const TOOLS_NOTE = 'Indicative; from memory, not verified against sources.';

export const TOOLS: { tool: string; kind: ReactNode; good: ReactNode; watch: ReactNode }[] = [
  {
    tool: 'Prometheus (oss)',
    kind: <>Pull-based metrics server: scrapes {code('/metrics')}, stores series in its own TSDB on local disk, queried with PromQL, runs alert rules</>,
    good: <>Counters, gauges, histograms, {code('rate()')}, {code('up')}, histogram-based percentile estimates; one binary to run</>,
    watch:
      'One node\'s RAM and disk; default retention is about 15 days (indicative); a high-cardinality label can run it out of memory; long-term storage needs another system',
  },
  {
    tool: 'Grafana Mimir / Thanos / VictoriaMetrics (oss)',
    kind: "Scale-out and long-term stores that speak Prometheus's query language, keeping blocks in object storage (F20)",
    good: 'Many nodes, months to years of data; Thanos adds 5-minute and 1-hour downsampling (indicative)',
    watch: 'Many moving parts to run; cardinality still costs RAM on every node',
  },
  {
    tool: 'InfluxDB (oss / managed)',
    kind: 'Time-series database that apps and devices push to over HTTP ("line protocol")',
    good: 'Push from devices and short-lived jobs; SQL-like and its own query languages',
    watch: 'Older versions struggled with very high series counts (indicative); product versions (1.x / 2.x / 3) differ a lot',
  },
  {
    tool: 'TimescaleDB (PostgreSQL extension)',
    kind: 'PostgreSQL with tables automatically split by time, column compression and continuous aggregates (rollups)',
    good: 'Plain SQL, joins with your other tables, one database to run',
    watch: 'Each sample starts as a row; heavy ingest needs tuning and compression policies',
  },
  {
    tool: 'Amazon CloudWatch / Datadog (managed)',
    kind: 'Hosted metrics with agents, dashboards and alerts',
    good: 'Nothing to run; built-in integrations',
    watch: 'Billed per custom metric, where each unique name + label combination counts (indicative): cardinality is your bill',
  },
  {
    tool: 'Graphite (oss)',
    kind: (
      <>
        Older metrics store: dotted names like {code('clubhub.web1.events.200.count')} instead of labels, fixed-size files per series with rollups set per name pattern
      </>
    ),
    good: 'Simple; rollups built in from the start',
    watch: 'No labels: every combination is spelled out in the name; files are preallocated per series',
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-14-metrics-tsdb',
  translations: [
    {
      intuition: 'One column in the logbook per sensor × measurement',
      mastery: 'Active series: Σ over metrics of Π label values; RAM = series × bytes per in-memory series',
    },
    {
      intuition: 'Logging every student who walks past',
      mastery: 'High-cardinality labels; per-tenant series limits that drop new series; relabelling at the collector; exemplars linking to traces',
    },
    { intuition: 'Write "same as last, +0.1"', mastery: 'Gorilla compression: delta-of-delta timestamps and XOR\'d float values, ≈1.3 B/sample' },
    {
      intuition: 'Keep the newest page on the desk, file the rest',
      mastery: 'Head block in RAM with a write-ahead log; 2-hour immutable blocks in object storage, compacted and deduplicated',
    },
    {
      intuition: 'After a month, only hourly averages and highs',
      mastery: 'Downsampling tiers (5 m, 1 h) with several aggregates per point; retention = delete whole blocks',
    },
    { intuition: 'Count into buckets, work out p99 later', mastery: 'Histograms vs summaries; quantiles aggregate only from bucket counts' },
  ],
  changes: [
    'Recent data lives in RAM on a ring of ingesters hashed by label set, so one bad label raises memory on every ingester at once and they all run out together; limits drop new series at the door.',
    'Series churn counts: every restarted pod is a new label value, so a fleet that redeploys hourly holds several times its live series and every long query touches every pod that ever existed.',
    'Alert rules become thousands of queries re-run every 15–60 s, and long-range dashboards hit per-query sample limits, so rule evaluation, query sharding and downsampled tiers are sized like any other workload, and the alerting path must not depend on the system it watches.',
  ],
};

// ---------------------------------------------------------------- Practice

const QID = 'f23-metrics-tsdb-101';

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${QID}-q1`,
    kind: 'scenario',
    question:
      "ClubHub's latency histogram (8 series per label set) covers 5 endpoints on 20 servers: 800 series. To answer \"is it slow for me?\", a developer adds a user_id label; 8,000 students are active. The monitoring server, a 32 GB machine at about 4 KB per series, now keeps running out of memory. What is the best fix?",
    options: [
      { id: 'a', text: 'Move the store to a 128 GB machine.' },
      { id: 'b', text: 'Scrape every 60 s instead of every 15 s.' },
      { id: 'c', text: "Remove the user_id label, keep the histogram per endpoint and server, and record each request's latency with its user id in request logs or traces.", correct: true },
      { id: 'd', text: 'Keep only 1 day of data instead of 15.' },
    ],
    hint: 'How many series does the label create, and which of these options changes the number of series?',
    explanation:
      'The label multiplies 800 series by 8,000 values: up to 6,400,000 series × 4 KB = 25.6 GB of index RAM, growing with every new student; removing it brings back 800 series (3.2 MB), and per-user questions are answered from per-request logs and traces, which are built to be searched by id (C, F32). A bigger machine (A) buys time only until users grow: at 1,000,000 users the same label is 800,000,000 series, 3.2 TB. A slower scrape (B) cuts samples per second 4×, not series, so RAM is unchanged. Shorter retention (D) shrinks the disk, but every active series still sits in RAM.',
  },
  {
    id: `${QID}-q2`,
    kind: 'scenario',
    question:
      'A worker exports a queue_length gauge, scraped every 60 s. Students report 10-second stalls when uploads pile up, but the queue graph stays flat at about 5. What is the best change?',
    options: [
      { id: 'a', text: 'Scrape every 1 s instead of every 60 s.' },
      { id: 'b', text: 'Add counters for items enqueued and finished and a histogram of how long each item waited, and chart their rates and estimated p99.', correct: true },
      { id: 'c', text: 'Average the gauge over 1 hour to smooth out the noise.' },
      { id: 'd', text: 'Add a job_id label to the gauge so each upload gets its own series.' },
    ],
    hint: 'A gauge is a snapshot at scrape time. What kind of metric sees every single item?',
    explanation:
      'Counters and a histogram count every item, so a burst that fills and drains the queue between scrapes still shows as a jump in enqueued rate and a slow wait-time p99 (B). Scraping every second (A) multiplies this series\' samples 60× and still samples a snapshot; a spike shorter than a second, or between two scrapes, is still missed. A 1-hour average (C) hides a 10-second stall even more completely. A job_id label (D) is unbounded: one new series per upload, and it still doesn\'t measure waiting time.',
  },
  {
    id: `${QID}-q3`,
    kind: 'scenario',
    question:
      'A store holds 50,000 series scraped every 15 s, at 2 B per compressed sample. Plan A keeps raw samples for a year. Plan B keeps 15 days raw plus 5-minute rollups (8 B per point) for a year. How much disk does each need?',
    options: [
      { id: 'a', text: 'Plan A ≈ 210 GB; Plan B ≈ 50.7 GB.', correct: true },
      { id: 'b', text: 'Plan A ≈ 1,682 GB; Plan B ≈ 50.7 GB.' },
      { id: 'c', text: 'Plan A ≈ 210 GB; Plan B ≈ 42.0 GB.' },
      { id: 'd', text: 'Plan A ≈ 8.64 GB; Plan B ≈ 50.7 GB.' },
    ],
    hint: 'Per series: 5,760 samples a day. Raw for a year = × 365 × 2 B; rollups = 288 points a day × 365 × 8 B, plus the 15 raw days.',
    explanation:
      'Plan A: 50,000 × 5,760 × 365 × 2 B = 210,240,000,000 B ≈ 210 GB. Plan B: 50,000 × (5,760 × 15 × 2 B + 288 × 365 × 8 B) = 50,000 × (172,800 + 840,960) = 50,688,000,000 B ≈ 50.7 GB (A). B uses 16 B raw samples, ignoring compression. C forgets the 15 days of raw data kept alongside the rollups (50,000 × 840,960 = 42.0 GB). D counts raw samples for 15 days, not a year.',
  },
  {
    id: `${QID}-q4`,
    kind: 'scenario',
    question:
      "A nightly import job starts at 02:00, runs for about 40 s and exits. The store scrapes every 60 s, and the job's rows_imported_total counter usually never shows up at all. What is the best fix?",
    options: [
      { id: 'a', text: 'Scrape every 5 s so the scraper catches the job while it is running.' },
      { id: 'b', text: 'Have the job push its final counts (rows imported, duration, success) to a collector just before it exits.', correct: true },
      { id: 'c', text: "Add a run_id label so each night's run is its own series." },
      { id: 'd', text: 'Make the job sleep for 2 minutes after finishing so a scrape can find it.' },
    ],
    hint: 'Pull only works while there is something to pull from. Who knows the final numbers, and when?',
    explanation:
      "A short-lived job is the classic case for push: it knows its totals at the end and sends them once, and nothing depends on scrape timing (B). Scraping every 5 s (A) catches it most nights, but the last up-to-5 s of counting is lost when the process exits, and it multiplies samples for every other target too. A run_id label (C) adds 365 new series a year and doesn't fix the job not being scraped. Sleeping (D) works until the job crashes before its sleep, exactly the night you need the numbers.",
  },
];

export const DESIGN: { prompt: ReactNode; numbers: ReactNode; walkthrough: ReactNode[]; rubric: string[] } = {
  prompt:
    '"CampusApp" (events, clubs, messages) has 10,000 users today and a plan for 1,000,000. Design its metrics: which metrics each server exports, which labels you allow and which you refuse, pull or push, the scrape interval and the retention plan. Compute series, samples per second, series RAM and storage per year at both sizes, and explain why per-user latency belongs in logs and traces rather than metrics. Show the arithmetic.',
  numbers:
    'Numbers (indicative). 4 app servers today, 100 at 1,000,000 users. 20 endpoints. Per endpoint: a request counter labelled by status class (2xx, 4xx, 5xx: 3 values) and a latency histogram (10 buckets + sum + count = 12 series, no status label). 100 machine series per server. Scrape every 15 s. Sandbox constants: 2 B per compressed sample, 8 B per 5-minute rollup point, 4 KB of RAM per series, one node = 32 GB and 500,000 samples/s. Each user makes about 20 requests a day; a request log line is about 500 B.',
  walkthrough: [
    <>
      {b('Metrics and allowed labels.')} Per server: 20 endpoints × (3 + 12) = 300 endpoint series + 100 machine series = {b('400')}. Allowed labels, all bounded: {code('server')} (4 → 100),{' '}
      {code('endpoint')} as a route template ({code('/clubs/:id')}, never {code('/clubs/8812')}), {code('status_class')} (3), histogram {code('le')} (the bucket edge). Refused: {code('user_id')},{' '}
      {code('request_id')}, {code('email')}, raw URL, {code('club_id')}: each grows with users or content.
    </>,
    <>
      {b('Today.')} 4 × 400 = {b('1,600')} series; ingest 1,600 ÷ 15 = {b('107 samples/s')}; RAM 1,600 × 4 KB = {b('6.4 MB')}. One small node is plenty; run {b('2')} identical ones scraping the same
      servers so a crash doesn&apos;t blind you.
    </>,
    <>
      {b('At 1,000,000 users.')} 100 × 400 = {b('40,000')} series (25× more, because servers grew 25×, not 100× like users); ingest 40,000 ÷ 15 = {b('2,667/s')} (0.5% of a node); RAM {b('160 MB')} (0.5%
      of 32 GB). Still one node per copy.
    </>,
    <>
      {b('Retention.')} Per series: 15 days raw (172,800 B) + 5-minute rollups for a year (840,960 B) = {b('1,013,760 B')}. Today: 1,600 × 1,013,760 = {b('1.62 GB/year')}; at 1M users: 40,000 × 1,013,760
      = {b('40.6 GB/year')}, × 2 copies = 81.1 GB. Raw for a year would be 40,000 × 4,204,800 = {b('168 GB')} per copy and a year-long chart would read 2,102,400 points per series instead of 105,120.
      Rollups keep min, max, sum, count and the histogram&apos;s bucket counts, so year-long p99 estimates still work.
    </>,
    <>
      {b('Pull or push.')} Pull: the store scrapes 100 servers every 15 s (6.7 scrapes/s) and {code('up = 0')} flags a dead one within 15 s. As servers come and go, the scraper needs the current server
      list (service discovery, named only). Nightly jobs and other short-lived work push their final counts before exiting.
    </>,
    <>
      {b('Why per-user latency is not a metric.')} A {code('user_id')} label on the 300 endpoint series, even counting each user once: 300 × 1,000,000 = {b('300,000,000')} series → 1.2 TB of RAM (
      {b('37.5')} nodes) and 20,000,000 samples/s ({b('40')} nodes), for a number you&apos;d look at once per support ticket. Instead, log each request with user id, endpoint, status and latency:
      1,000,000 × 20 = 20,000,000 lines × 500 B = {b('10 GB/day')}, searchable by user, and traces show where the time went (F32).
    </>,
    <>
      {b('Queries and alerts.')} Dashboards chart request rate per endpoint ({code('rate')} of the counter), 5xx share, and p99 estimated from summed histogram buckets across servers. An alert is a rule on
      one of these queries (for example, 5xx share on {code('/login')} above 5% for 5 minutes); what deserves an alert is F32.
    </>,
  ],
  rubric: [
    'You listed counters, gauges and a histogram per endpoint and said why latency is a histogram, not an average.',
    'You computed series as a product of label values at both sizes and noticed series grow with servers, not users.',
    'You computed samples/s, series RAM and storage per year with a rollup plan, and compared it to raw for a year.',
    'You refused unbounded labels by name (user id, request id, raw URL) and showed what one would cost.',
    'You sent per-user and per-request questions to logs and traces with a size estimate, and chose pull with push for short-lived jobs.',
  ],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'Metric sample', def: DEFS.sample },
  { term: 'Label', def: DEFS.label },
  { term: 'Time series', def: DEFS.series },
  { term: 'Counter', def: DEFS.counter },
  { term: 'Gauge', def: DEFS.gauge },
  { term: 'Histogram', def: DEFS.histogram },
  { term: 'Cardinality', def: DEFS.cardinality },
  { term: 'Scrape', def: DEFS.scrape },
  { term: 'Time-series database', def: DEFS.tsdb },
  { term: 'Downsampling', def: DEFS.downsampling },
];
