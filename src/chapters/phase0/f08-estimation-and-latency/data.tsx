import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

const ID = 'f08-estimation-and-latency';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  latency: 'How long one operation takes from start to finish, e.g. 0.5 ms for a round trip inside one datacenter.',
  throughput: 'How many operations finish per unit of time, e.g. 80 requests per second.',
  estimate: 'A quick estimate done with round numbers and powers of ten, accurate to within about 2–3×, to decide things like 1 server vs. 100.',
  dau: 'Daily active users: how many different people use the app on a typical day, e.g. 4,000 of 10,000 students.',
  qps: "Queries (requests) per second arriving at a system; the same thing as F03's rps.",
  peak: 'How many times busier the busiest moment is than the daily average, e.g. 10× on a campus at 9 pm; an assumption you state.',
  bandwidth: 'How many bytes per second flow over a link, usually quoted in bits per second: QPS × bytes per response.',
  percentile: 'pX is the value that X% of measurements are at or below; p50 is the median, p99 the value only the slowest 1% exceed.',
  tail: 'The slow end of the latency distribution, described by high percentiles like p99 and p99.9.',
  fanout: 'One request that sends calls to several backends and must wait for all of them, so it is as slow as the slowest call.',
} as const;

type DefKey = keyof typeof DEFS;

function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const strong = (s: string) => <strong className="font-medium text-zinc-100">{s}</strong>;

export const PREREQS: ReactNode[] = [
  <>From F01: a round trip is a message going to the other side and the reply coming back. Here you&apos;ll see how long one takes inside a building versus across an ocean.</>,
  <>From F03: one server can finish a certain number of requests per second, and you add servers (plus a spare) when one isn&apos;t enough. This chapter produces the &quot;requests per second&quot; you feed into that.</>,
  <>Powers of ten: 10^3 = 1,000, 10^6 = 1,000,000, and multiplying adds the exponents (10^3 × 10^3 = 10^6). Sorting a list of numbers from small to large.</>,
];

export const ANALOGY: ReactNode = (
  <>
    Your daily commute takes 20 minutes on most days, but about 1 day in 20 something goes wrong and it takes 60. You don&apos;t plan an
    important exam around the &quot;average&quot; 22 minutes; you plan for the bad day. And if your trip needs 5 bus transfers, each late
    1 time in 20, you almost always hit at least one late bus: 1 − 0.95^5 = 22.6%, roughly 1 trip in 4.
  </>
);

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: (
      <>
        Before you build anything you need rough answers: how many requests per second, how much disk, will pages feel fast? Guess wrong
        by 10× and you either buy far too many servers or fall over on launch day. And &quot;average 50 ms&quot; can hide users who wait 2
        seconds.
      </>
    ),
  },
  {
    label: 'Fix',
    body: (
      <>
        Do quick multiplications with powers of ten: users → requests per second → bytes stored → bandwidth. Keep a ladder of latency
        numbers in your head so you know what&apos;s expensive. Describe speed with percentiles (p50, p99), especially when one page waits
        on many calls.
      </>
    ),
  },
  {
    label: 'When not to use it',
    body: (
      <>
        Estimates guide decisions; they don&apos;t replace measuring. Once the system runs, load-test it and read real percentiles. And
        stop estimating once the answer is obvious: if you need 1 server with 100× to spare, three-digit precision changes nothing.
      </>
    ),
  },
];

export const TRACE_TITLE =
  "Toy setup (the sandbox's default): a feed page calls 5 backend services in parallel (profile, photos, likes, comments, ads). Each call takes 10 ms when fast, which includes one same-datacenter round trip of about 0.5 ms (indicative); about 1 call in 100 (s = 1%) hits a slow moment and takes 500 ms.";

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Send 5 calls',
    detail: <>t = 0 ms: the page server sends all 5 calls at the same time. It can&apos;t show the page until all 5 have answered.</>,
  },
  {
    label: 'Four answer fast',
    detail: <>t = 10 ms: profile, photos, likes and ads are back (10 ms each). The page is still waiting.</>,
  },
  {
    label: 'One call is slow',
    detail: <>The comments service hits its 1-in-100 slow moment (a pause, a slow disk): its answer takes 500 ms.</>,
  },
  {
    label: 'Wait for the slowest',
    detail: (
      <>
        t = 500 ms: the page is ready. Page time = the slowest call = max(10, 10, 10, 10, 500) = {strong('500 ms')}, not the 108 ms
        average of the five calls.
      </>
    ),
  },
  {
    label: 'Count the odds',
    detail: (
      <>
        All 5 are fast with probability 0.99^5 = 0.951, so 1 − 0.951 = {strong('4.9%')} of pages are slow, almost 5× one call&apos;s 1%.
        With 100 calls it&apos;s 1 − 0.99^100 = {strong('63.4%')}.
      </>
    ),
  },
];

const LADDER: { op: string; lat: string; vs: string }[] = [
  { op: 'Read from RAM', lat: '~100 ns', vs: '–' },
  { op: 'Random read from an SSD', lat: '~100 µs (= 100,000 ns)', vs: '1,000× slower' },
  { op: 'Round trip inside one datacenter', lat: '~0.5 ms (= 500 µs)', vs: '5×' },
  { op: 'Disk (spinning) seek', lat: '~10 ms', vs: '20×' },
  { op: 'Round trip across a continent or ocean', lat: '~150 ms', vs: '15×' },
];

const ladderTable = (
  <div className="space-y-2">
    <p>The ladder (all indicative; units: 1 s = 1,000 ms, 1 ms = 1,000 µs, 1 µs = 1,000 ns):</p>
    <div className="overflow-x-auto rounded-md border border-zinc-800">
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="text-zinc-500">
            <th className="p-1.5 font-medium">Operation</th>
            <th className="p-1.5 font-medium">Latency</th>
            <th className="p-1.5 font-medium">vs. the row above</th>
          </tr>
        </thead>
        <tbody className="text-zinc-300">
          {LADDER.map((r) => (
            <tr key={r.op} className="border-t border-zinc-800">
              <td className="p-1.5">{r.op}</td>
              <td className="p-1.5 font-mono tabular-nums">{r.lat}</td>
              <td className="p-1.5 font-mono tabular-nums">{r.vs}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    <p>
      One cross-continent round trip (150 ms) costs as much time as 150 ms ÷ 100 ns = {strong('1,500,000 RAM reads')}.
    </p>
  </div>
);

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: 'The latency ladder',
    definition: (
      <>
        <T k="latency">Latency</T> is how long one thing takes, start to finish. Operations differ by factors of thousands, so memorise the
        ladder by order of magnitude (powers of ten), not exact values.
      </>
    ),
    example: ladderTable,
    gotcha: (
      <>
        The exact values change with hardware every few years; the gaps don&apos;t. Network and disk dominate: a handler doing 1,000 RAM
        reads (0.1 ms) and one cross-continent call (150 ms) spends 99.9% of its time on the call.
      </>
    ),
  },
  {
    title: 'Latency vs. throughput: the highway',
    definition: (
      <>
        Latency is how long one trip takes; <T k="throughput">throughput</T> is how many finish per second (or per hour). On a highway,
        latency is your travel time and throughput is cars per hour.
      </>
    ),
    example: (
      <>
        A one-lane road: the trip takes 30 min and a car passes every 3 s, so 3,600 ÷ 3 = 1,200 cars/hour. Build 3 more lanes: 4 × 1,200
        = 4,800 cars/hour, and the trip still takes 30 min. A server where each request takes 100 ms and 8 run at once finishes 8 ÷ 0.1 =
        80 requests/s (F06&apos;s &quot;in flight = rate × time held&quot;, turned around).
      </>
    ),
    gotcha: (
      <>
        Improving one doesn&apos;t improve the other. Batching (saving up 10 writes to send together) raises throughput but makes each
        write wait longer. And as traffic nears what the system can handle, latency climbs sharply; why that happens is F32.
      </>
    ),
  },
  {
    title: 'Powers of ten and rounding',
    definition: (
      <>
        A <T k="estimate">back-of-the-envelope estimate</T> uses round numbers and powers of ten to get within about 2–3× of the truth in
        a minute. Sizes: 1 KB = 10^3 bytes, 1 MB = 10^6, 1 GB = 10^9, 1 TB = 10^12 (2^10 = 1,024 ≈ 10^3, only 2.4% off).
      </>
    ),
    example: (
      <>
        A day has 24 × 60 × 60 = {strong('86,400 s ≈ 10^5')}. So 3 million requests a day ≈ 3 × 10^6 ÷ 10^5 = {strong('30 per second')}{' '}
        (exact: 3,000,000 ÷ 86,400 = 34.7). Multiply by adding exponents: 2 × 10^3 × 3 × 10^6 = 6 × 10^9.
      </>
    ),
    gotcha: (
      <>
        The 10^5 shortcut makes every rate about 14% too low (100,000 ÷ 86,400 = 1.157), which is fine for a decision but say so. The big
        mistakes are units: bits vs. bytes (×8), ms vs. s (×1,000), per day vs. per second. Write the unit at every step.
      </>
    ),
  },
  {
    title: 'Users → requests per second → peak',
    definition: (
      <>
        Start from <T k="dau">DAU</T>, multiply by requests each makes per day, divide by 86,400 to get the average <T k="qps">QPS</T>,
        then multiply by a <T k="peak">peak factor</T> because traffic isn&apos;t spread evenly over 24 hours.
      </>
    ),
    example: (
      <>
        10,000 DAU × 20 requests = 200,000 requests/day. 200,000 ÷ 86,400 = {strong('2.3 QPS')} average (shortcut: 200,000 ÷ 10^5 = 2).
        Everyone is online at 9 pm, so take a peak factor of 10: {strong('23 QPS')} at peak. With F03&apos;s toy server of 100 rps,
        that&apos;s one server plus a spare.
      </>
    ),
    gotcha: (
      <>
        Size for the peak, never the average. The peak factor is a guess, so write it down where others can challenge it. And split reads
        from writes: reads often outnumber writes 10 to 100 times (indicative), and they cost different things.
      </>
    ),
  },
  {
    title: 'Storage and bandwidth math',
    definition: (
      <>
        Storage per day = new items per day × bytes each × copies kept (copies protect against a lost disk; F09 explains them).{' '}
        <T k="bandwidth">Bandwidth</T> = QPS × bytes per response, quoted in bits per second.
      </>
    ),
    example: (
      <>
        1,000 photos/day × 2 MB = 2,000 MB = 2 GB/day; × 3 copies = 6 GB/day; × 365 = 2,190 GB ≈ {strong('2.2 TB/year')}. Bandwidth: 20
        QPS × 200 KB = 4,000 KB/s = 4 MB/s; × 8 bits = {strong('32 Mbit/s')}.
      </>
    ),
    gotcha: (
      <>
        Network speeds are in {strong('bits')}, file sizes in {strong('bytes')}: a &quot;100 Mbit/s&quot; link carries only 12.5 MB/s.
        Storage only grows: after 3 years you hold 3 × 2.2 = 6.6 TB, so estimate per year and total.
      </>
    ),
  },
  {
    title: 'Percentiles (nearest rank)',
    definition: (
      <>
        A <T k="percentile">percentile</T> pX is the value that X% of measurements are at or below. Exact rule (nearest rank): sort the n
        values from smallest to largest; pX is the value at position ⌈X ÷ 100 × n⌉, counting from 1. p50 is the median.
      </>
    ),
    example: (
      <>
        10 response times, sorted (ms): 11, 11, 12, 12, 13, 14, 14, 15, 16, 300. p50: position ⌈0.5 × 10⌉ = 5 → {strong('13 ms')}. p90:
        ⌈9⌉ = 9 → {strong('16 ms')}. p99: ⌈9.9⌉ = 10 → {strong('300 ms')}. Average: 418 ÷ 10 = {strong('41.8 ms')}, slower than 9 of the
        10 requests.
      </>
    ),
    gotcha: (
      <>
        With only 10 values, p95 (⌈9.5⌉ = 10) and p99 are both just the maximum. You need at least 100 measurements for a meaningful p99
        and 1,000 for p99.9. And you can&apos;t average percentiles: the mean of two servers&apos; p99s is not the p99 of all their
        requests.
      </>
    ),
  },
  {
    title: 'Tail latency: why the average lies',
    definition: (
      <>
        <T k="tail">Tail latency</T> is the slow end, described by p99 or p99.9. A few very slow requests drag the average up while the
        median doesn&apos;t move, so the average describes almost nobody.
      </>
    ),
    example: (
      <>
        100 requests: 98 take 10 ms and 2 take 2,000 ms. Average = (98 × 10 + 2 × 2,000) ÷ 100 = (980 + 4,000) ÷ 100 = {strong('49.8 ms')},
        a time no request actually took. p50 = position 50 → {strong('10 ms')}; p99 = position 99 → {strong('2,000 ms')}. With only 1 slow
        request in 100, p99 is position 99 → 10 ms: that one is the maximum, past p99.
      </>
    ),
    gotcha: (
      <>
        &quot;1% of requests&quot; is not &quot;1% of users&quot;. Someone loading 20 pages has a 1 − 0.99^20 = {strong('18.2%')} chance of
        seeing at least one p99-or-worse page, and your most active users load the most pages.
      </>
    ),
  },
  {
    title: 'Fan-out: waiting for the slowest',
    definition: (
      <>
        <T k="fanout">Fan-out</T> is one request calling N backends in parallel and waiting for all of them. If each call is slow with
        probability s, independently, all N are fast with probability (1 − s)^N, so {strong('P(page slow) = 1 − (1 − s)^N')}.
      </>
    ),
    example: (
      <>
        s = 1%: N = 1 → 1%; N = 5 → 1 − 0.951 = {strong('4.9%')}; N = 20 → 1 − 0.818 = {strong('18.2%')}; N = 100 → 1 − 0.366 ={' '}
        {strong('63.4%')}, so the page&apos;s median is slow although each backend&apos;s p99 is fast. The commute: 5 transfers at 5% → 1 −
        0.95^5 = {strong('22.6%')}.
      </>
    ),
    gotcha: (
      <>
        Don&apos;t just add: 5 × 1% = 5% is close, but 100 × 1% = 100% is wrong (it&apos;s 63.4%), because pages with two slow calls get
        counted twice. To keep the page&apos;s p99 fast with 100 calls, each call may be slow only 1 − 0.99^(1/100) = {strong('0.01%')} of
        the time. Calls made one after another are worse still: their times add (5 × 10 = 50 ms even when all are fast).
      </>
    ),
  },
];

export const MYTHS: { myth: string; truth: string }[] = [
  {
    myth: 'The average response time tells you how fast the site feels.',
    truth: '98 requests at 10 ms and 2 at 2,000 ms average 49.8 ms, a time nobody experienced. Look at p50 for the typical user and p99 for the unlucky ones.',
  },
  {
    myth: 'If every backend meets its p99, the page meets its p99 too.',
    truth: "A page that waits on 5 backends, each slow 1% of the time, is slow 4.9% of the time; with 100 backends, 63.4%. The page's tail is much fatter than any one backend's.",
  },
  {
    myth: 'High throughput means low latency.',
    truth: "Adding lanes carries more cars per hour but doesn't shorten anyone's trip. Batching even trades latency away to get throughput.",
  },
  {
    myth: 'An estimate is useless unless the numbers are exact.',
    truth: 'Using 10^5 instead of 86,400 s is 14% off, and a guessed peak factor may be off 2×; neither changes "1 server" into "100 servers". What matters is stating every assumption so someone can correct it.',
  },
];

export const CONCEPT =
  'One page waits for N backend calls. Left: the page and its calls. Right: 100 page loads as dots, with a bar showing where p50, p95 and p99 land. One idea: a page that waits for N calls is slow whenever any one of them is, so its tail grows fast with N.';

export const MODEL_FOOTNOTE =
  "Exact steady-state model, no randomness. Assumptions: calls are independent; a page is slow if and only if at least one call is slow, and then it takes exactly the slow value (calls run in parallel and the page waits for the slowest; the page's own work and network time are folded into the 10 ms).";

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'The average lies', input: { sTenths: 20, n: 1, slowMs: 2000 } },
  { name: 'Five bus transfers', input: { sTenths: 50, n: 5, slowMs: 500 } },
  { name: 'Tail at scale', input: { sTenths: 10, n: 100, slowMs: 500 } },
];

export const MISSIONS: string[] = [
  'Load Five bus transfers, then raise Fan-out N from 5 to 20: Slow pages jumps from 22.6% to 64.2% (23 → 64 of 100) and Page p50 flips from 10 to 500 ms. With enough transfers, the typical trip is the late one.',
  'Load Tail at scale, then lower Slow-call share from 1% to 0.1%: Slow pages falls from 63.4% to 9.5% and p50 drops back to 10 ms, but p95 and p99 stay at 500 ms. With 100 calls, each one must be slow less than 0.010% of the time for a fast page p99.',
  'Load The average lies, then switch Slow call takes from 2,000 to 100 ms: the average falls from 49.8 to 11.8 ms and p99 from 2,000 to 100 ms, while p50 stays at 10 ms. The average tracks how slow the rare requests are, not what most users see.',
];

export const MISSIONS_FOOTNOTE =
  "Bonus: from the default (s 1%, N 5), set N = 1: Slow pages 1.0% and Page p99 = 10 ms, because exactly 1 page in 100 is slow and position 99 of 100 is still fast (card 7's boundary). Raise s to 1.1% and p99 jumps to 500 ms.";

export const RULE_OF_THUMB: string[] = [
  'Estimate with powers of ten: a day is about 10^5 seconds, so 1 million requests a day is about 10 QPS on average; multiply by a stated peak factor before sizing anything.',
  'Describe speed as p50 and p99, never just the average, and set your target on p99.',
  "A page that waits on N calls is slow 1 − (1 − s)^N of the time, so cut N or make each call's slow share far smaller than the page's.",
];

export const TOOLS_NOTE = 'Indicative; written from memory, not verified against sources.';

export const TOOLS: { tool: string; kind: string; good: string; watch: string }[] = [
  {
    tool: 'k6 (oss)',
    kind: 'Load generator scripted in JavaScript, run from the command line',
    good: 'Realistic user flows, built-in p90/p95 summaries and pass/fail thresholds such as p(99) < 300',
    watch: 'Default virtual users wait for each response before sending the next, so a slow server gets fewer requests and the tail looks better than it is; use an arrival-rate executor to send at a fixed rate',
  },
  {
    tool: 'wrk / wrk2 (oss)',
    kind: 'Tiny C tool that fires HTTP requests from one machine as fast as it can',
    good: 'Huge request rates from a laptop; a quick throughput check',
    watch: 'Plain wrk has the same "waits for responses" flaw; wrk2 adds a fixed request rate (-R) and reports latency percentiles corrected for it',
  },
  {
    tool: 'Apache JMeter (oss)',
    kind: 'Java load-testing tool with a GUI for building test plans',
    good: 'Many protocols (HTTP, JDBC, JMS) and point-and-click test plans',
    watch: 'Each virtual user is a thread, so it needs a lot of memory for big tests; run real tests in non-GUI mode',
  },
  {
    tool: 'Prometheus histogram_quantile (oss) + Grafana (oss)',
    kind: 'Function that estimates percentiles from bucket counts of a latency histogram; Grafana draws them',
    good: 'p50/p95/p99 per endpoint over time, across many servers',
    watch: 'It interpolates inside buckets, so accuracy depends on bucket edges (a p99 inside a 250–500 ms bucket is a guess); sum the buckets across servers first, never average their p99s',
  },
  {
    tool: 'ping / mtr (oss)',
    kind: "Command-line tools that time round trips; mtr shows each network hop's latency and loss",
    good: 'Checking the network part of the ladder (0.5 ms nearby vs. 150 ms across an ocean)',
    watch: 'They measure only the network, not your app; routers often deprioritise or block ICMP, so a "slow hop" may not be slow for real traffic',
  },
  {
    tool: 'Datadog APM (commercial)',
    kind: 'Hosted tracing: follows each request through every service it calls',
    good: 'Seeing which of N fan-out calls made a slow page slow; p50/p99 per endpoint',
    watch: 'Traces are sampled, so a rare slow request may be missing; pricing is per host and per volume ingested, so costs grow with traffic',
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-23-overload-control',
  translations: [
    { intuition: 'The slow 1 in 100 requests is what users remember', mastery: 'Tail latency (p99, p99.9) as the service-level indicator (SLI)' },
    { intuition: 'Our promise: p99 under 300 ms almost all the time', mastery: 'Latency SLO and its error budget' },
    { intuition: 'A page waits for the slowest of N calls', mastery: 'Fan-out tail amplification; hedged requests' },
    { intuition: 'Requests arriving vs. what we planned for', mastery: 'Offered load vs. capacity, with headroom' },
    { intuition: 'Answers that arrive too late to be useful', mastery: 'Goodput (vs. throughput)' },
    { intuition: "Don't trust the average; measure where users are", mastery: 'Percentiles from histograms, measured at the load balancer' },
  ],
  changes: [
    'Percentiles come from histograms merged across thousands of servers, and the target becomes a written SLO with an error budget; teams are paged on how fast the budget is burning, not on a single slow request.',
    'With fan-outs in the hundreds, nobody can make every backend perfect, so the tail is fought with timeouts, hedged requests (send a backup copy if the first is slow) and partial answers.',
    'Estimates become capacity plans with peak, growth and headroom for losing a whole region; when load still exceeds them, the system deliberately sheds work instead of letting latency grow without limit.',
  ],
};

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${ID}-q1`,
    kind: 'scenario',
    question:
      'A study-notes app has 2 million daily active users, each making about 10 requests a day. Traffic peaks in the evening at about 3× the daily average. Roughly what peak QPS should you plan for?',
    options: [
      { id: 'a', text: 'About 230.' },
      { id: 'b', text: 'About 700.', correct: true },
      { id: 'c', text: 'About 17,000.' },
      { id: 'd', text: 'About 60 million.' },
    ],
    hint: 'Requests per day ÷ seconds in a day gives the average; then apply the peak factor.',
    explanation: (
      <>
        B: 2,000,000 × 10 = 20,000,000 requests/day; ÷ 86,400 = 231.5 QPS average; × 3 = 694 ≈ 700 (the 10^5 shortcut gives 200 × 3 =
        600, the same order of magnitude). A is the average: it forgets the peak factor, so you&apos;d fall over every evening. C divides
        by 3,600 (seconds in an hour): 20,000,000 ÷ 3,600 × 3 = 16,667. D multiplies by 3 but never divides by time; 60 million is
        requests per day, not per second.
      </>
    ),
  },
  {
    id: `${ID}-q2`,
    kind: 'scenario',
    question:
      'Your course-registration API\'s dashboard shows: average 120 ms, p50 40 ms, p99 2.1 s. Students say it "sometimes hangs". Which reading is right?',
    options: [
      { id: 'a', text: 'Most requests take about 120 ms, so the API is fine.' },
      {
        id: 'b',
        text: 'Half the requests take 40 ms or less, but about 1 in 100 takes 2.1 s or longer; those slow ones pull the average up to 120 ms.',
        correct: true,
      },
      { id: 'c', text: 'Only 1% of requests are slow, so only 1% of students are affected; ignore it.' },
      { id: 'd', text: 'The average is under a 200 ms target, so the target is met.' },
    ],
    hint: 'What do p50 and p99 each mean, and how can the average sit far above the median?',
    explanation: (
      <>
        B: p50 = 40 ms means half are at or below 40 ms; p99 = 2.1 s means the slowest 1% are at 2.1 s or more, and that slow tail drags
        the average to 3× the median. A is wrong: the average describes almost no request; most are near 40 ms and some take seconds. C
        is wrong: a student loading 20 pages has 1 − 0.99^20 = 18.2% odds of hitting at least one, and the busiest students load the
        most. D is wrong: a target on the average can be met while 1 in 100 requests hangs; set it on p99.
      </>
    ),
  },
  {
    id: `${ID}-q3`,
    kind: 'scenario',
    question:
      'A product page calls 20 backend services in parallel and waits for all of them. Each, independently, takes over 1 s about 1% of the time. Roughly what share of page loads take over 1 s?',
    options: [
      { id: 'a', text: '1%.' },
      { id: 'b', text: 'About 18%.', correct: true },
      { id: 'c', text: '20%.' },
      { id: 'd', text: 'Practically none, since all 20 would have to be slow at once.' },
    ],
    hint: "The page is fast only if every call is fast. What's the chance of that?",
    explanation: (
      <>
        B: all 20 fast = 0.99^20 = 0.818, so 1 − 0.818 = 18.2% of pages wait over 1 s. A is one backend&apos;s rate, which ignores that
        the page waits for the slowest of 20. C adds 20 × 1% and double-counts pages with two or more slow calls; adding only works when
        N × s is small. D computes the chance that all are slow (0.01^20, essentially 0), but one slow call is enough.
      </>
    ),
  },
  {
    id: `${ID}-q4`,
    kind: 'scenario',
    question:
      'One request to your API in Europe does 1,000 lookups in an in-memory hash map, 10 random reads from a local SSD, and 3 calls, one after another, to a service in another continent. Using the latency ladder, what dominates its time?',
    options: [
      { id: 'a', text: 'The 1,000 RAM lookups.' },
      { id: 'b', text: 'The 10 SSD reads.' },
      { id: 'c', text: 'The 3 cross-continent calls.', correct: true },
      { id: 'd', text: "They're all roughly equal." },
    ],
    hint: 'Multiply each count by its ladder value and compare in milliseconds.',
    explanation: (
      <>
        C: 3 × 150 ms = 450 ms, one after another. A is 1,000 × 100 ns = 100,000 ns = 0.1 ms. B is 10 × 100 µs = 1,000 µs = 1 ms. D is
        off by factors of hundreds: 450 vs. 1 vs. 0.1 ms. Fix the calls (one batched call, run them in parallel, or move the service
        closer), not the hash map.
      </>
    ),
  },
];

export const DESIGN = {
  id: `${ID}-design`,
  prompt: (
    <>
      Estimate the load for {strong('CampusSnap')}, a photo-sharing app for a university of {strong('10,000 students')}. Assume: 40% of
      students use it on a typical day; each user opens the feed 10 times and opens 5 full-size photos a day; 1 in 4 users uploads one
      photo a day. An uploaded photo is resized to {strong('2 MB')} and a {strong('30 KB')} thumbnail is made; every file is kept in{' '}
      {strong('3 copies')}. A feed load returns 20 thumbnails (20 × 30 KB = 600 KB) plus 10 KB of JSON. Evenings are 10× the daily
      average. The feed page calls {strong('5 services in parallel')} (profile, follows, photo list, likes, comments). Work out DAU,
      uploads per day, average and peak QPS for reads and writes, storage per year, peak bandwidth, and a p99 target for the feed with
      what it demands of each service.
    </>
  ),
  requirements: [
    'Every number re-checkable by hand.',
    'Every assumption written down.',
    'A feed p99 target you can justify.',
  ] as string[],
  walkthrough: [
    'DAU: 10,000 × 40% = 4,000.',
    'Requests per day: feed loads 4,000 × 10 = 40,000; photo opens 4,000 × 5 = 20,000; reads total 60,000/day. Uploads 4,000 ÷ 4 = 1,000/day (writes).',
    'Average QPS: reads 60,000 ÷ 86,400 = 0.69 QPS (shortcut 0.6); writes 1,000 ÷ 86,400 = 0.012 QPS, about one upload every 86 s.',
    "Peak QPS (× 10): reads 6.9 QPS (feed 4.63 + photos 2.31); writes 0.12 QPS, one upload every 8.6 s. Reads outnumber writes 60:1. By F03's toy figure of 100 rps per server, one server plus a spare is plenty.",
    'Storage per year: per upload 2 MB + 30 KB = 2.03 MB; × 1,000 = 2.03 GB/day; × 3 copies = 6.09 GB/day; × 365 = 2,223 GB ≈ 2.2 TB/year (photos alone 2 × 1,000 × 3 × 365 = 2,190 GB; thumbnails add only 33 GB). After 3 years, ≈ 6.7 TB.',
    "Peak bandwidth out: feed 4.63 QPS × 610 KB = 2,824 KB/s; photos 2.31 QPS × 2,000 KB = 4,630 KB/s; total ≈ 7.45 MB/s × 8 ≈ 60 Mbit/s. Uploads in: 0.12 × 2 MB = 0.23 MB/s ≈ 1.9 Mbit/s. Full-size photos are 62% of the outbound bytes, so they're what you'd optimise first.",
    'Feed p99 target: the feed is ready when the slowest of 5 calls answers (all in the same datacenter, ~0.5 ms round trips, indicative), so choose p99 ≤ 300 ms. If each service is over 300 ms with share s, the page is over it with 1 − (1 − s)^5. For that to be ≤ 1%: s ≤ 1 − 0.99^(1/5) = 0.20%, i.e. each service needs its p99.8 under 300 ms. Check: 0.998^5 = 0.99004, so 0.996% of pages are slow, within 1%.',
    'Sanity check: if each service only met its own p99 at 300 ms (s = 1%), 1 − 0.99^5 = 4.9% of feeds would be slow: the page p99 fails although every service "passes". Calling the 5 in sequence would also add their times (at least 5 × each call), so keep them parallel.',
  ] as string[],
  rubric: [
    'You wrote every assumption (40% daily use, 10 feeds, 5 photos, 1 in 4 uploads, sizes, 3 copies, 10× peak) before computing.',
    "You turned users into average and peak QPS with ÷ 86,400 (or ≈ 10^5, saying it's ~14% low) and kept reads and writes separate.",
    'You computed storage per day, per year with copies, and noticed it keeps growing.',
    'You converted bytes to bits for bandwidth and found which traffic dominates.',
    'You set the feed target on p99, not the average, and showed with 1 − (1 − s)^5 what each of the 5 services must achieve.',
  ] as string[],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'Latency', def: DEFS.latency },
  { term: 'Throughput', def: DEFS.throughput },
  { term: 'Back-of-the-envelope estimate', def: DEFS.estimate },
  { term: 'DAU', def: DEFS.dau },
  { term: 'QPS', def: DEFS.qps },
  { term: 'Peak factor', def: DEFS.peak },
  { term: 'Bandwidth', def: DEFS.bandwidth },
  { term: 'Percentile', def: DEFS.percentile },
  { term: 'Tail latency', def: DEFS.tail },
  { term: 'Fan-out', def: DEFS.fanout },
];
