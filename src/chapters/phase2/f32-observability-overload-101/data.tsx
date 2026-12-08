import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  slog: "One line per event (usually JSON) with named fields such as time, request id, route, status and duration, so you can search and filter it; not F14's broker log.",
  trace:
    "The record of one request's path through every service it touched, as timed pieces called spans that share one trace id, so you can see where the time went.",
  golden:
    'Latency, traffic, errors and saturation: the four numbers to watch for every service, because together they show how users are served and how close it is to full.',
  sli: 'Service level indicator: a measured share of good events, such as successful registration requests answered within 1 s ÷ all registration requests, measured where users meet the system.',
  slo: 'Service level objective: the target for an SLI over a window, such as 99.9% of requests good over 30 days; deliberately below 100%.',
  budget:
    'The failures an SLO allows over its window, such as 0.1% of 1,000,000 requests = 1,000 bad requests, or 43.2 minutes of full outage in 30 days; spend it on deploys and experiments, and slow down when it runs out.',
  storm:
    'Failures triggering retries at several layers at once, multiplying load on a struggling service (3 attempts at each of 3 layers = up to 27 calls per user action), which makes it fail more.',
  deadline:
    "The time by which a request's answer is useless (say 1,000 ms after it arrived); each service passes the time left to the calls it makes and skips work once it has run out; F25 used the same idea for jobs.",
  shedding:
    'Rejecting excess requests at the front door with a fast error (a 503 in about 1 ms) once the server is near capacity, so the requests it accepts stay fast; it protects the server itself, unlike per-client rate limits (F33).',
  breaker:
    'A switch around calls to a dependency: closed (calls go through) until N failures in a row, then open (fail instantly with a fallback) for a while, then half-open (let one probe call through; success closes it, failure opens it again).',
} as const;

type DefKey = keyof typeof DEFS;

function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const code = (s: string) => <code className="font-mono text-xs">{s}</code>;
const b = (s: ReactNode) => <strong className="font-medium text-zinc-100">{s}</strong>;

export const SUMMARY =
  'See what your system is doing with metrics, logs and traces, promise users a number (an SLO) and spend its error budget on purpose, and survive more traffic than you can handle: why latency explodes near 100% busy, how retries multiply load, and how timeouts, load shedding and circuit breakers keep the requests you accept fast.';

export const PREREQS: ReactNode[] = [
  'From F03: a server has a capacity in requests per second, utilisation = load ÷ capacity, and you plan to stay at or below 80% busy, with a spare.',
  'From F08: p99 is the value only the slowest 1% of requests exceed, and latency is how long one request takes from start to finish.',
  'From F06 and F23: requests in flight = rate × time held (Little\'s law), and a metric is a number per time series, sampled every few seconds and queried as a rate.',
];

export const TOY_NOTE: ReactNode = (
  <>
    All capacities, service times, timeouts, traffic figures and alert thresholds are {b('indicative')} toy constants (stated in the Play tab), chosen so
    the arithmetic is easy to check by hand. The latency curve L = S ÷ (1 − ρ) is the textbook single-queue shape, used here as an indicative model, not
    a measurement of any real server. It reuses F08&apos;s latency, percentiles and decimal units, F03&apos;s capacity and utilisation, and F06&apos;s
    thread pools and Little&apos;s law.
  </>
);

export const ANALOGY: ReactNode =
  "At a theme park, the sign at the ride says \"45 min wait from here\" (a metric), the staff radio log says what happened when (logs), and you could follow one family's day from gate to ride to café (a trace). When the queue is so long that newcomers would wait 3 hours, staff close the line and tell them now, \"come back later\", instead of letting everyone wait and leave angry; people who leave and immediately rejoin only make it longer. If the ride keeps breaking, staff stop sending people to it for 10 minutes, then test it with one empty car before reopening. The analogy breaks down on speed: a park line changes over an hour, a server's queue can go from fine to hopeless in a few seconds.";

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: 'At 09:00 registration opens and 120 requests/s hit a server that finishes 100/s. Nobody can see why things are slow, the queue grows every second, every request waits past its timeout, clients retry and make it worse, and the server ends up working flat out on answers nobody is waiting for.',
  },
  {
    label: 'Fix',
    body: (
      <>
        Measure what users feel (latency, errors) and promise a number, an <T k="slo">SLO</T>, so you know when to act. Follow slow requests with{' '}
        <T k="trace">traces</T>. Give every call a timeout and a <T k="deadline">deadline</T>, retry at one layer only, reject excess work early with a
        fast 503 so the work you accept stays fast, stop calling a broken dependency for a while, and switch off nice-to-have features.
      </>
    ),
  },
  {
    label: 'When not to use it',
    body: 'A class project with 5 users needs a log file and an uptime check, not SLOs, tracing and breakers.',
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
    Toy setup: {b('CampusReg')}, the campus course-registration API (F03&apos;s 09:00 rush), runs {code('POST /register')} on {b('one')} app server. At
    09:00:00, {b('120')} requests arrive this second; the server admits at most {b('80')} per second (80% of its 100/s) and rejects the rest with a fast
    503.
  </>
);

export const TOY_CONSTANTS: ToyTable = {
  title: 'CampusReg constants (indicative)',
  head: ['Thing', 'Value'],
  rows: [
    ['Server capacity C', '100 requests/s'],
    ['Work per request when nothing waits (S)', '20 ms'],
    ['Typical latency at utilisation ρ', 'L = S ÷ (1 − ρ): 80% busy → 20 ÷ 0.2 = 100 ms'],
    ['Client timeout', '1 s'],
    ['Downstream call', 'payments (lab fees), usually 120 ms'],
    ['SLO', '99.9% of registration requests succeed within the 1 s timeout, over 30 days'],
    ['Monthly volume (Learn examples)', '1,000,000 requests → 1,000 may fail'],
  ],
};

export const TOY_TABLES: ToyTable[] = [
  TOY_CONSTANTS,
  {
    title: 'One log line and one trace (card 1)',
    note: 'The log line is Maya\'s request (req-7f3). The trace is a slow one, req-9a1: the 900 ms in payments is why the p99 metric jumped from 180 ms to 1,000 ms.',
    head: ['Signal', 'What it shows', 'Contents'],
    rows: [
      ['Metric', 'something is slow', 'p99 of /register: 180 ms → 1,000 ms'],
      ['Structured log', 'which requests', '{"req":"req-7f3","route":"/register","status":200,"ms":220}'],
      ['Trace span 1', 'front door', '10 ms'],
      ['Trace span 2', 'auth', '20 ms'],
      ['Trace span 3', 'seats database', '40 ms'],
      ['Trace span 4', 'payments', '900 ms (the slow one)'],
      ['Trace span 5', 'reply', '30 ms · total 10 + 20 + 40 + 900 + 30 = 1,000 ms'],
    ],
  },
  {
    title: 'Error budget and burn rate (cards 3 and 4)',
    note: '30 days = 30 × 24 × 60 = 43,200 min; × 0.1% = 43.2 min of full outage; 1,000,000 × 0.1% = 1,000 requests may fail. Burn rate = error share ÷ allowed share (0.1%). Toy rule used in Play: page above 15×, ticket above 1×.',
    head: ['Situation', 'Error share', 'Burn', 'Budget gone in', 'Action'],
    rows: [
      ['Bad deploy fails 600 requests', '600 of 1,000 allowed', '60% of the month spent', '—', 'one more like it ends the budget: pause risky launches'],
      ['Slow leak', '0.5%', '5×', '30 ÷ 5 = 6 days', 'open a ticket'],
      ['Real outage', '2%', '20×', '30 ÷ 20 = 1.5 days = 36 h', 'page now'],
      ['CPU 95% for 2 min, errors 0.02%', '0.02%', '0.2×', 'lasts the month', 'no alert'],
      ['03:00, 2 requests/s, 1 failure in a minute', '0.83%', '8.3×', 'meaningless', 'also require at least 50 bad requests'],
    ],
  },
  {
    title: 'The latency curve L = 20 ÷ (1 − ρ) (card 5)',
    note: 'Going from 80% to 90% doubles the time. At 120 arriving vs 100 finishing per second the line grows by 20/s; after 60 s, 1,200 wait and a newcomer waits 1,200 ÷ 100 = 12 s, past any timeout.',
    head: ['Server busy (ρ)', 'Typical latency L', 'Waiting part'],
    rows: [
      ['50%', '20 ÷ 0.5 = 40 ms', '20 ms'],
      ['80%', '20 ÷ 0.2 = 100 ms', '80 ms'],
      ['90%', '20 ÷ 0.1 = 200 ms', '180 ms'],
      ['95%', '20 ÷ 0.05 = 400 ms', '380 ms'],
      ['99%', '20 ÷ 0.01 = 2,000 ms', '1,980 ms'],
      ['≥ 100%', 'queue grows forever', 'every answer after the timeout'],
    ],
  },
  {
    title: 'Retry multiplication (card 6)',
    note: 'app → gateway → registration → database, each layer making 3 attempts: 3 × 3 × 3 = 27 database calls per click. 100 clicks/s become 2,700/s against a database that does 300/s.',
    head: ['Layers that retry (3 attempts each)', 'Database calls per click', 'At 100 clicks/s'],
    rows: [
      ['0 (nobody retries)', '1', '100/s'],
      ['1 (client only)', '3', '300/s'],
      ['2', '3 × 3 = 9', '900/s'],
      ['3', '3 × 3 × 3 = 27', '2,700/s'],
    ],
  },
  {
    title: 'Circuit breaker states (card 8)',
    note: 'payments dies for 2 minutes; registration calls it 50 times/s with a 2 s timeout. No breaker: 50 × 2 s = 100 threads stuck waiting (Little\'s law, F06), the whole pool, and 50 × 120 = 6,000 calls hit a dead service. Breaker (open after 5 failures, 30 s open): 5 slow failures, then instant "lab fee pending" replies; probes at about 30, 60, 90 and 120 s: about 9 calls reach payments.',
    head: ['State', 'What calls do', 'Moves to'],
    rows: [
      ['Closed', 'go through to payments; failures are counted', 'Open, after 5 failures in a row'],
      ['Open (30 s)', 'fail instantly with the fallback "lab fee pending"; payments is not called', 'Half-open, after 30 s'],
      ['Half-open', 'one probe call goes through', 'Closed if it succeeds; Open again if it fails'],
    ],
  },
];

export const TRACE_TITLE = 'Toy setup: 09:00:00, 120 requests arrive this second; the server admits at most 80 per second and sheds the rest with a fast 503.';

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Front door',
    detail: (
      <>
        Maya&apos;s {code('POST /register')} gets request id {code('req-7f3')} and a {b('1,000 ms')} <T k="deadline">deadline</T>. She is the {b('61st')}{' '}
        request this second, under the 80 limit, so she is admitted. Request 81 gets a {code('503')} in about {b('1 ms')}.
      </>
    ),
  },
  {
    label: 'Wait, then work',
    detail: (
      <>
        The server is 80% busy, so a request typically takes 20 ÷ (1 − 0.8) = {b('100 ms')}: about 80 ms waiting in line, 20 ms of work. {b('900 ms')} of
        her deadline are left.
      </>
    ),
  },
  {
    label: 'Call payments',
    detail: (
      <>
        Registration calls {code('payments')} with timeout min(300 ms, 900 ms left) = {b('300 ms')}. The <T k="breaker">circuit breaker</T> is closed (0
        recent failures); payments answers in {b('120 ms')}.
      </>
    ),
  },
  {
    label: 'Reply and record',
    detail: (
      <>
        {code('200 OK')} at {b('220 ms')}. One log line {code('{"req":"req-7f3","route":"/register","status":200,"ms":220}')}, one trace with 3 spans (front
        door 220 ms, registration 100 ms, payments 120 ms), and the request counter and latency histogram tick by 1 (F23).
      </>
    ),
  },
  {
    label: 'Count against the SLO',
    detail: (
      <>
        This second: {b('80')} good, {b('40')} fast 503s = 40 bad. The month allows 1,000,000 × 0.1% = {b('1,000')} bad, so this one second spent{' '}
        {b('4%')} of it; 25 seconds like it spend it all.
      </>
    ),
  },
];

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: '1. Metrics, logs and traces',
    definition: (
      <>
        Metrics (F23) are numbers over time: &quot;requests/s&quot;, &quot;p99 latency&quot;. A <T k="slog">structured log</T> is one line per event with
        named fields, always including the request id (not F14&apos;s broker log). A <T k="trace">trace</T> is one request&apos;s path across services:
        timed pieces called spans, linked by a trace id that every call passes on in a header.
      </>
    ),
    example: (
      <>
        The p99 metric for {code('/register')} jumps from {b('180 ms')} to {b('1,000 ms')} (<em>something</em> is slow). Searching logs for{' '}
        {code('status=500')} finds {code('req-9a1')} (<em>which</em> requests). Its trace: front door 10 ms → auth 20 ms → seats database 40 ms →{' '}
        {b('payments 900 ms')} → reply 30 ms = {b('1,000 ms')}, so the time is in payments.
      </>
    ),
    gotcha: (
      <>
        Tracing every request is expensive, so most systems keep a sample: keep 1% and 10,000 requests leave {b('100')} traces, and the one slow request
        you care about is probably not among them. Keep every error and every slow trace on top of the sample. A service that forgets to pass the trace id
        on breaks the trace in two.
      </>
    ),
  },
  {
    title: '2. The four golden signals',
    definition: (
      <>
        For each service, put four things on its dashboard, the <T k="golden">golden signals</T>: latency (p50 and p99, F08), traffic (requests/s), errors
        (share that failed) and saturation (how full the busiest resource is: CPU, threads, connections, queue).
      </>
    ),
    example: (
      <>
        {code('/register')} over the last 100 s: latency p50 {b('60 ms')}, p99 {b('180 ms')}; traffic {b('80')} requests/s (8,000 requests); errors 4 of
        8,000 = {b('0.05%')}; saturation {b('80%')} busy, {b('3')} requests waiting.
      </>
    ),
    gotcha: (
      <>
        Saturation means the <em>fullest</em> resource, not CPU. CPU can sit at 30% while all 20 database connections are in use and every new request
        waits for one (F06). Count fast 503s and timeouts as errors too, or shedding makes your error graph look healthy.
      </>
    ),
  },
  {
    title: '3. SLI → SLO → error budget',
    definition: (
      <>
        An <T k="sli">SLI</T> is a measured share of good events: good requests ÷ all requests, counted where users meet the system (the load balancer,
        F03). An <T k="slo">SLO</T> is the target: 99.9% good over 30 days. The <T k="budget">error budget</T> is the rest: what you&apos;re allowed to
        fail.
      </>
    ),
    example: (
      <>
        30 days = 30 × 24 × 60 = {b('43,200 min')}; × 0.1% = {b('43.2 min')} of full outage. By requests: 1,000,000 × 0.1% = {b('1,000')} may fail. A bad
        deploy that fails {b('600')} requests spends {b('60%')} of the month&apos;s budget; one more like it and the budget is gone, so the team pauses
        risky launches and fixes reliability.
      </>
    ),
    gotcha: (
      <>
        100% is the wrong target: it leaves no room for any deploy, and users&apos; own Wi-Fi fails more often than that. Each extra nine is 10× stricter:
        99.99% allows {b('4.3 min')} a month, less than one rollback. And the SLI must count what users see: a fast 503 is a failure even though the server
        &quot;chose&quot; it.
      </>
    ),
  },
  {
    title: '4. Alert on symptoms and burn rate',
    definition: (
      <>
        Page a person only when users are hurt, measured by how fast the budget is burning. Burn rate = error share ÷ allowed share: at 1× the budget lasts
        exactly 30 days, at 15× it is gone in 30 ÷ 15 = 2 days. Alerts on causes (CPU, one server down) belong on dashboards; paging on them causes alert
        fatigue, where people learn to ignore pages.
      </>
    ),
    example: (
      <>
        SLO 99.9% (allowed 0.1%). Errors at {b('0.5%')} → 5× → budget gone in {b('6 days')}: open a ticket. Errors at {b('2%')} → 20× → gone in{' '}
        {b('36 h')}: page now. CPU at {b('95%')} for 2 minutes with errors at {b('0.02%')} (0.2×): no alert. Toy rule used in Play: {b('page above 15×, ticket above 1×')}.
      </>
    ),
    gotcha: (
      <>
        At 03:00 with 2 requests/s, 1 failure in a minute is {b('0.83%')} (8.3×) and means nothing: also require a minimum count (say at least 50 bad
        requests). And 40 CPU pages a week that need no action train people to mute the one that matters.
      </>
    ),
  },
  {
    title: '5. Why latency explodes near 100% busy',
    definition: (
      <>
        Requests arrive unevenly, so even below capacity some wait behind others. A simple, widely used curve (indicative) for the typical time in the
        system is {code('L = S ÷ (1 − ρ)')}, where S is the work time and ρ the utilisation (F03): the wait part, {code('S × ρ ÷ (1 − ρ)')}, blows up as
        ρ nears 1. At ρ ≥ 1, more arrives than leaves and the queue grows forever.
      </>
    ),
    example: (
      <>
        S = 20 ms: 50% busy → {b('40 ms')}; 80% → {b('100 ms')}; 90% → {b('200 ms')}; 95% → {b('400 ms')}; 99% → {b('2,000 ms')}. Going from 80% to 90%
        doubles the time. At {b('120')} arriving vs {b('100')} finishing per second, the line grows by {b('20')}/s; after 60 s, {b('1,200')} wait and a
        newcomer waits 1,200 ÷ 100 = {b('12 s')}, past any timeout.
      </>
    ),
    gotcha: (
      <>
        At that point the server still finishes 100/s (throughput) but every answer arrives after its caller gave up: goodput, answers delivered in time to
        be used, is {b('0')}. This is why F03 plans for ≤ 80% busy. Servers with many workers have a sharper, later knee, but the cliff is the same.
      </>
    ),
  },
  {
    title: '6. Timeouts, deadlines and retry storms',
    definition: (
      <>
        Every call needs a timeout, or one stuck dependency holds a thread forever (F06). Better, give the whole request a <T k="deadline">deadline</T> at
        the front door and pass the time left down every call (F25 gave jobs the same idea; there it was a <em>job</em> useless after a time, here it is a{' '}
        <em>request</em> and its downstream calls). Retrying at every layer causes a <T k="storm">retry storm</T>: the attempts multiply.
      </>
    ),
    example: (
      <>
        Deadline 1,000 ms: front door uses 10 ms and passes {b('990')}; registration waits and works 100 ms and gives payments min(300, 890) ={' '}
        {b('300 ms')}. A request that waited {b('1,200 ms')} in a queue has −200 ms left, so the server skips it instead of doing work nobody will read.
        Storm: app → gateway → registration → database, each making 3 attempts: 3 × 3 × 3 = {b('27')} database calls per click; 100 clicks/s become{' '}
        {b('2,700')}/s against a database that does 300/s.
      </>
    ),
    gotcha: (
      <>
        Retry at one layer only (usually the client), with F15&apos;s backoff and F25&apos;s jitter, only for idempotent requests (F06, with F19&apos;s
        idempotency key), and cap retries at about 10% of traffic (a retry budget). A timeout longer than the caller&apos;s own is pointless: the caller
        has already left.
      </>
    ),
  },
  {
    title: '7. Load shedding and backpressure',
    definition: (
      <>
        <T k="shedding">Load shedding</T> rejects excess work early, before doing any of it, with a fast {code('503')} and a {code('Retry-After')} hint,
        so the requests you accept stay fast. Backpressure is the same idea between parts of a system: a full stage tells the one before it to slow down
        instead of buffering forever.
      </>
    ),
    example: (
      <>
        120 requests/s, capacity 100. No shedding: the queue grows, every request times out, goodput {b('0')}/s. Shed above 80/s: 80 admitted at{' '}
        {b('100 ms')}, 40 get a 503 in 1 ms: goodput {b('80')}/s and 40 users told &quot;try again&quot; at once. At 200 requests/s goodput is still{' '}
        {b('80')}/s.
      </>
    ),
    gotcha: (
      <>
        Shedding is not rate limiting: per-client limits and {code('429')}s are F33; shedding protects the server from <em>total</em> load, whoever sends
        it. A queue is fine for short bursts, but one that drains slower than the client timeout only adds waiting. F19&apos;s waiting room is shedding
        made polite: excess users wait in order instead of retrying.
      </>
    ),
  },
  {
    title: '8. Circuit breakers and graceful degradation',
    definition: (
      <>
        A <T k="breaker">circuit breaker</T> wraps calls to a dependency: closed (calls go through) until N failures, then open (fail instantly with a
        fallback) for a while, then half-open: one probe call; success closes it, failure opens it again. Graceful degradation means switching off
        nice-to-have features (with a feature flag) so the core keeps working.
      </>
    ),
    example: (
      <>
        {code('payments')} dies for 2 minutes; registration calls it {b('50')} times/s with a 2 s timeout. No breaker: 50 × 2 s = {b('100')} threads
        stuck waiting (Little&apos;s law, F06), the whole pool, and {b('6,000')} calls hit a dead service. Breaker (open after 5 failures, 30 s open): 5
        slow failures, then instant &quot;lab fee pending&quot; replies; probes at about 30, 60, 90 and 120 s: about {b('9')} calls reach payments in 2
        minutes.
      </>
    ),
    gotcha: (
      <>
        A breaker counts failures, so a dependency that is slow but never fails won&apos;t trip it until a timeout turns slowness into failures: set the
        timeout first. Decide the fallback in advance: hide &quot;students also took&quot; recommendations and cached seat counts, but keep add/drop
        course and login.
      </>
    ),
  },
];

export const MYTHS: { myth: string; truth: ReactNode }[] = [
  {
    myth: 'Retries make the system more reliable.',
    truth: (
      <>
        Only when failures are rare and there is spare capacity: at 90% busy, a client retry turns 0.67% failed into almost none. When failures come from
        overload, every retry is more load: in Play&apos;s <em>Retry storm at 90%</em> preset, 3 layers × 3 attempts with a 0.5 s timeout turn 90
        requests/s into {b('2,430')}/s and nothing succeeds.
      </>
    ),
  },
  {
    myth: 'Never reject a request: a big enough queue absorbs the spike.',
    truth: (
      <>
        At 120 arriving and 100 finishing per second the queue grows by 20 every second; within a minute the wait is 12 s and everyone times out, so
        goodput is {b('0')}. Shedding the 40 extra keeps {b('80')}/s answered in 100 ms.
      </>
    ),
  },
  {
    myth: 'More alerts mean fewer missed problems.',
    truth: (
      <>
        40 CPU pages a week that need no action teach people to mute pages, so the one real outage is missed. Page on user-visible errors burning the
        budget fast; put causes on dashboards.
      </>
    ),
  },
  {
    myth: 'Aim for 100% availability.',
    truth: (
      <>
        100% leaves no budget for any deploy or experiment, and users&apos; phones and Wi-Fi fail more often than that anyway. 99.9% gives you{' '}
        {b('43.2 min')} a month to spend on purpose.
      </>
    ),
  },
];

/* ---------- Play ---------- */

export const CONCEPT =
  "The 09:00 rush. You set how much traffic hits the registration server (as a share of its capacity), how clients retry, how long they wait before giving up, and whether the server sheds load above 80% busy. The sandbox shows the load the server really sees once retries are counted, how busy it is, how long a request typically takes, how many answers arrive in time (goodput), what share of users fail, and how fast that burns the month's error budget.";

export const IDEA: ReactNode =
  'near 100% busy the queue makes every request slow, retries pile more load on exactly then, and turning extra requests away early keeps the ones you accept fast.';

export const WORKLOAD: ReactNode[] = [
  <>
    One server, capacity {b('C = 100')} requests/s; a request needs {b('S = 20 ms')} of work when nothing waits.
  </>,
  <>
    Users send {b('B')} requests/s (the load slider × 100). The model is a steady state: the numbers you would see after a minute at this load.
  </>,
  <>
    Latency: typical time in the system at utilisation ρ &lt; 1 is {b('L = S ÷ (1 − ρ)')}; times are spread out like an exponential with that average, so
    the share slower than the timeout T is {b('e^(−T ÷ L)')}. At ρ ≥ 1 the queue grows every second, so after a short while every request waits longer
    than any timeout.
  </>,
  <>
    Timeouts: a request not answered within T has failed; its client has left, but the server still finishes it (wasted work).
  </>,
  <>
    Retries: a failed attempt (timed out or shed) is retried until the layer&apos;s attempts run out; with 3 layers, each layer retries a failed call to
    the layer below. Attempts fail independently with the same probability f. Retries happen instantly (backoff is F15&apos;s; it delays retries but
    doesn&apos;t remove them).
  </>,
  <>
    Shedding: when on, the front door admits at most {b('80')} requests/s (80% busy) and answers the rest with a 503 in about 1 ms, using no server
    capacity. Shed attempts count as failures and are retried like timeouts.
  </>,
  <>
    SLI: a user request is good if one of its attempts is answered within the timeout; retried attempts don&apos;t count twice. SLO {b('99.9%')}, so the
    allowed failure share is {b('0.1%')}. &quot;Budget gone in&quot; assumes this traffic for the whole 30 days (43,200 min).
  </>,
];

export const WORKLOAD_NOTE =
  'All figures indicative. Default state: 80% load, no retries, 1 s timeout, shedding off. There is no breaker, deadline or degradation control here; those are taught in cards 6 and 8 and the mini-design.';

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'Spike, no defences', input: { load: 120, retries: 'client', timeoutMs: 1000, shed: false } },
  { name: 'Retry storm at 90%', input: { load: 90, retries: 'layers', timeoutMs: 500, shed: false } },
  { name: 'Shed at 80%', input: { load: 120, retries: 'client', timeoutMs: 1000, shed: true } },
];

export const PRESET_TABLES: { name: string; rows: [string, string, string][] }[] = [
  {
    name: 'Spike, no defences (120% / Client: 3 attempts / 1 s / off)',
    rows: [
      ['Regime', '!shed and 120 ≥ 100', 'SATURATED'],
      ['Load the server sees', '120 × 3 = 360', '360/s · 3× your users\' 120/s (bad)'],
      ['Server busy', '', '100% · queue growing (saturated) (bad)'],
      ['Typical latency', '', '>5 s (saturated) (bad)'],
      ['Goodput', 'every answer arrives after its caller left', '0/s answered in time · 100/s finished (bad)'],
      ['Users failed', '1 − 0 ÷ 120', '100% · SLO allows 0.1% (bad)'],
      ['Error budget', '1 ÷ 0.001 = 1,000; 43,200 ÷ 1,000 = 43.2 min = 2,592 s', '1,000× burn · gone in 43 min 12 s (bad, page)'],
    ],
  },
  {
    name: 'Retry storm at 90% (90% / 3 layers × 3 attempts / 0.5 s / off)',
    rows: [
      [
        'Pass 1',
        'late(90) = e^(−500 × 0.1 ÷ 20) = e^(−2.5) = 0.08208; amp = (1 + 0.08208 + 0.00674)(1 + 0.000553 + …)(1 + …) = 1.08943; next = 90 × 1.08943 = 98.05 < 100',
        '98.05: keep going',
      ],
      [
        'Pass 2',
        'late(98.05) = e^(−500 × 0.01952 ÷ 20) = e^(−0.488) = 0.6139; amp(0.6139) = 2.5900; next = 90 × 2.5900 = 233.1 ≥ 100',
        '233.1: SATURATED',
      ],
      ['Load the server sees', '90 × 3³ = 90 × 27', '2,430/s · 27× your users\' 90/s (bad)'],
      ['Server busy', '', '100% · queue growing (saturated) (bad)'],
      ['Typical latency', '', '>5 s (saturated) (bad)'],
      ['Goodput', '', '0/s answered in time · 100/s finished (bad)'],
      ['Users failed', '', '100% · SLO allows 0.1% (bad)'],
      ['Error budget', 'as preset 1', '1,000× burn · gone in 43 min 12 s (bad, page)'],
    ],
  },
  {
    name: 'Shed at 80% (120% / Client: 3 attempts / 1 s / on)',
    rows: [
      ['Regime', 'shed and 120 > 80', 'SHED'],
      ['Late among admitted', 'late(80) = e^(−1,000 × 0.2 ÷ 20) = e^(−10) = 0.0000454', ''],
      ['Good answers', 'c = 80 × (1 − 0.0000454) = 79.9964', ''],
      ['Per-attempt failure', 'f = (1 − 79.9964 ÷ 120)^(1/3) = 0.333364^(1/3) = 0.69338', ''],
      ['Load the server sees', '79.9964 ÷ (1 − 0.69338) = 260.899; ÷ 120 = 2.1742', '260.9/s · 2.17× your users\' 120/s (bad)'],
      ['Server busy', 'shed 260.899 − 80 = 180.899', '80% · shedding 180.9/s with fast 503s (ok)'],
      ['Typical latency', '20 ÷ (1 − 0.8)', '100 ms (ok)'],
      ['Goodput', 'wasted 80 × 0.0000454 = 0.0036/s', '80/s answered in time · 80/s finished (warn)'],
      ['Users failed', '1 − 79.9964 ÷ 120 = 0.333364', '33.34% · SLO allows 0.1% (bad)'],
      ['Error budget', '0.333364 ÷ 0.001 = 333.36; 43,200 ÷ 333.36 = 129.59 min → 130 min', '333.4× burn · gone in 2 h 10 min (bad, page)'],
    ],
  },
];

export const DEFAULT_NOTE =
  'Default state (no preset): load 80%, no retries, 1 s, off → QUEUE: 80/s · 1×, 80% busy, 100 ms, goodput 80 × (1 − e^(−10)) = 79.996 → 80/s answered in time · 80/s finished, users failed e^(−10) = 0.0045% → <0.01%, burn 0.0454 → 0.05× burn · lasts the month (ok).';

export const MISSIONS: ReactNode[] = [
  <>
    From the default (80%, no retries, 1 s), drag Incoming load: {b('50%')} → {b('40 ms')}, &lt;0.01% fail; {b('80%')} → {b('100 ms')}; {b('90%')} →{' '}
    {b('200 ms')}, {b('0.67%')} fail, {b('6.74×')} (a ticket: budget gone in {b('4 d 11 h')}); {b('95%')} → {b('400 ms')}, {b('8.21%')}, {b('82.1×')}{' '}
    (page: {b('8 h 46 min')}); {b('100%')} → {b('saturated')}, {b('1,000×')}. The last 20% of capacity costs far more than the first 80%.
  </>,
  <>
    Load <em>Retry storm at 90%</em>: {b('2,430/s')}, nothing succeeds. Set Retries to <em>None</em>: {b('90/s')}, {b('200 ms')}, {b('8.21%')} fail (the 0.5
    s timeout is too tight). Set timeout to <em>1 s</em>: {b('0.67%')}. Now set Retries back to <em>3 layers × 3 attempts</em>: {b('91/s (1.01×)')},{' '}
    {b('223 ms')}, {b('<0.01%')} fail. Set timeout to <em>0.5 s</em> again: {b('2,430/s')}, saturated. With headroom, retries hide rare failures; near
    capacity with a tight timeout they multiply load 27×.
  </>,
  <>
    Load <em>Spike, no defences</em>: goodput {b('0/s')}. Turn Load shedding on: {b('80/s')} answered in {b('100 ms')}, {b('33.34%')} of users told
    &quot;try again&quot; ({b('333.4×')}, budget gone in {b('2 h 10 min')}). Set Retries to <em>None</em>: load drops from {b('260.9/s')} to{' '}
    {b('120/s')}, shedding from {b('180.9/s')} to {b('40/s')}, goodput still {b('80/s')}. Drag load to {b('200%')}: goodput still {b('80/s')},{' '}
    {b('60%')} fail, budget gone in {b('1 h 12 min')}. Shedding can&apos;t create capacity, but it keeps what you have useful.
  </>,
];

export const MISSION_ARITHMETIC =
  'Mission 1: B 50: L = 20 ÷ 0.5 = 40; late = e^(−1,000 × 0.5 ÷ 20) = e^(−25) ≈ 1.4 × 10⁻¹¹. B 90: e^(−5) = 0.006738 → 0.67%; burn 6.738; 43,200 ÷ 6.738 = 6,411 min = 106.9 h → 107 h = 4 d 11 h. B 95: L = 20 ÷ 0.05 = 400; e^(−2.5) = 0.082085 → 8.21%; burn 82.08; 43,200 ÷ 82.08 = 526.3 min → 526 min = 8 h 46 min. B 100: B ≥ C → saturated. Mission 2: None, T 500, B 90: e^(−2.5) = 8.21%. T 1,000: e^(−5) = 0.67%. Layers, T 1,000: the loop settles at x = 91.0227 after about 30 passes (late = 0.011236, amp = 1.01136); L = 20 ÷ (1 − 0.910227) = 222.8 → 223 ms; good = 91.0227 × (1 − 0.011236) = 90.000, so users failed = 1 − 90.000 ÷ 90 ≈ 0 → <0.01% (the identity gives f^27 ≈ 10⁻⁵³; floating point shows about 10⁻¹²). Mission 3: Shed, none, B 120: f = 1 − 79.9964 ÷ 120 = 0.33336, offered = 79.9964 ÷ 0.66664 = 120, shed 40; users failed 33.34% as preset 3. B 200: users failed 1 − 79.9964 ÷ 200 = 0.60002 → 60%; burn 600.02; 43,200 ÷ 600.02 = 72.0 min → 1 h 12 min; shed 120/s.';

/* ---------- Compare & Bridge ---------- */

export const RULE_OF_THUMB: string[] = [
  'Measure what users feel (latency, errors at the front door) against an SLO, and page only when the error budget is burning fast; keep CPU and queue graphs on dashboards.',
  "Give every request a deadline and every call a timeout shorter than its caller's, and retry at one layer only, with backoff and a cap.",
  'Plan for ≤ 80% busy, and when traffic still exceeds capacity, shed the excess early with fast 503s, break circuits to dead dependencies and switch off nice-to-have features.',
];

export const TOOLS_NOTE = 'Indicative; from memory, not verified against sources.';

export const TOOLS: { tool: string; kind: ReactNode; good: ReactNode; watch: ReactNode }[] = [
  {
    tool: 'OpenTelemetry (oss)',
    kind: 'A vendor-neutral standard and SDKs for producing traces, metrics and logs, plus a Collector that receives and forwards them',
    good: 'Instrument once, send to any backend; passes trace ids between services automatically for common frameworks',
    watch: 'It produces and ships data but stores nothing; sampling and Collector setup decide what you keep and what it costs',
  },
  {
    tool: 'Jaeger / Grafana Tempo (oss)',
    kind: 'Trace storage and viewers: search a trace id and see its spans as a timeline',
    good: 'Finding which call made a slow request slow; Tempo stores traces cheaply in object storage (F20)',
    watch: 'Only as good as the sampling: a rare slow request may never have been kept; searching by anything other than trace id is limited (indicative)',
  },
  {
    tool: 'Prometheus + Alertmanager, with Grafana (oss)',
    kind: 'Metrics store and alert rules (F23), Alertmanager for grouping and routing pages, Grafana for dashboards',
    good: 'Golden-signal dashboards and burn-rate alert rules as PromQL queries; silencing and grouping to fight alert fatigue',
    watch: 'Alert rules are easy to write and easy to over-write; the alerting path must not depend on the system it watches',
  },
  {
    tool: 'Grafana Loki / ELK (Elasticsearch, Logstash, Kibana) (oss)',
    kind: 'Log stores: Loki indexes only labels and scans the text; Elasticsearch indexes every field',
    good: 'Searching structured logs by request id, route or status',
    watch: 'Elasticsearch costs RAM and disk for its full index; Loki is cheap to store but slow for wide text searches (indicative); log volume grows with traffic',
  },
  {
    tool: 'Envoy / Resilience4j (oss)',
    kind: 'A proxy (Envoy) and a Java library (Resilience4j) that add timeouts, retries, circuit breaking and concurrency limits around calls',
    good: 'Retry budgets and per-call timeouts in config (Envoy); breakers, bulkheads and fallbacks in code (Resilience4j)',
    watch: 'Default retries in proxies and in app code can stack into a retry storm; Envoy\'s "circuit breaking" is mostly connection and request limits, not the closed/open/half-open breaker (indicative)',
  },
  {
    tool: 'Datadog / Honeycomb (managed)',
    kind: 'Hosted observability: metrics, logs, traces (Datadog) and high-cardinality event queries (Honeycomb)',
    good: 'Nothing to run; SLO and burn-rate alert features built in; Honeycomb slices by any field, such as one user id',
    watch: 'Priced by hosts, events or data ingested: costs grow with traffic and with every field you add (indicative)',
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-23-overload-control',
  translations: [
    {
      intuition: '"The ride sign, the radio log and one family\'s day"',
      mastery: 'RED / USE dashboards, structured logs and distributed tracing with tail-based sampling (keep every slow and failed trace)',
    },
    {
      intuition: '"We may break down 43 minutes a month"',
      mastery: 'SLI = good ÷ valid at the load balancer, SLO, error budget, multi-window multi-burn-rate alerts (e.g. 14.4× over 1 h and 5 min)',
    },
    {
      intuition: '"People who leave the queue and rejoin at once"',
      mastery: 'Retry amplification, retry budgets, metastable failure (the trigger ends but retries keep the system down)',
    },
    {
      intuition: '"Close the line and say \'come back later\' now"',
      mastery: 'Load shedding by criticality, goodput vs throughput, CoDel and adaptive LIFO queues',
    },
    {
      intuition: '"Don\'t let the line be longer than people will wait"',
      mastery: 'Deadline propagation, bounded queues, adaptive concurrency limits from Little\'s law (AIMD / gradient)',
    },
    {
      intuition: '"Stop sending people to the broken ride, test it with one car"',
      mastery: 'Circuit breaker (closed / open / half-open), bulkheads per dependency, fallbacks',
    },
  ],
  changes: [
    'A fixed "admit 80/s" limit goes stale whenever latency changes, so admission becomes an adaptive concurrency limit computed from observed latency (Little\'s law), and shedding drops by criticality: prefetch and analytics first, checkout last.',
    'Overload can outlive its trigger: retries, stale queued work and cold caches keep load above capacity after the spike ends (a metastable failure), so recovery means cutting load deliberately, with retry budgets in every client and deadlines dropping work whose caller has gone.',
    'Thousands of services make single-threshold alerts useless, so paging uses multi-window burn-rate rules per SLO, with low-traffic guards, and traces are kept by tail-based sampling so the slow 1% is always there to explain an incident.',
  ],
};

/* ---------- Practice ---------- */

const Q = 'f32-observability-overload-101-q';

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${Q}1`,
    kind: 'scenario',
    question:
      "CampusReg's SLO is 99.9% of requests successful over 30 days. This month it will serve about 2,000,000 requests. On Tuesday a bad deploy made 1,500 requests fail before it was rolled back. How much error budget is left for the rest of the month?",
    options: [
      { id: 'a', text: 'A. About 1,998,500 requests.' },
      { id: 'b', text: 'B. About 500 failed requests (25% of the budget).', correct: true },
      { id: 'c', text: 'C. None: any failure breaks a 99.9% SLO.' },
      { id: 'd', text: 'D. 43.2 minutes, because the budget is always 43.2 minutes.' },
    ],
    hint: 'Budget = requests × (1 − SLO). Then subtract what Tuesday spent.',
    explanation:
      "2,000,000 × 0.1% = 2,000 failures allowed; 2,000 − 1,500 = 500 left, 25% (B). The team should slow down risky launches until the window rolls on. A subtracts from the total request count, not the allowed failures. C confuses 99.9% with 100%: 0.1% may fail by design. D is the budget in time only for a full outage at steady traffic; Tuesday's partial failures are counted in requests.",
  },
  {
    id: `${Q}2`,
    kind: 'scenario',
    question:
      'The team pages on "CPU above 80% for 1 minute". They got 40 pages last week, almost all at night and needing no action. Last month a slow database made 2% of registrations fail for 6 hours while CPU sat at 30%, and no page fired. What is the best change?',
    options: [
      { id: 'a', text: 'A. Lower the CPU threshold to 60% so problems are caught earlier.' },
      { id: 'b', text: 'B. Add memory and disk alerts next to the CPU one.' },
      {
        id: 'c',
        text: 'C. Page on the error budget burning fast (for example, failed requests above 1.5% of traffic over 5 minutes, at least 50 of them); keep CPU on the dashboard.',
        correct: true,
      },
      { id: 'd', text: 'D. Stop paging at night and check the dashboard each morning.' },
    ],
    hint: 'Which alert would have fired during the database incident, and which would have stayed quiet on the 40 nights?',
    explanation:
      '2% failures against a 0.1% allowance is a 20× burn: the budget gone in 1.5 days, which a burn-rate rule pages on, while busy-but-healthy CPU never does (C). A pages even more often and still misses the 30%-CPU incident. B adds more cause-based noise; the database incident showed no resource alarm at all. D would have left 6 hours of 2% failures until morning.',
  },
  {
    id: `${Q}3`,
    kind: 'scenario',
    question:
      'The mobile app, the API gateway and the registration service each retry a failed call up to 3 attempts. The seats database slows down and every call to it times out. Roughly how many database calls does one student\'s tap now cause, and what is the best fix?',
    options: [
      { id: 'a', text: 'A. 3; retries are harmless because each layer only retries its own call.' },
      { id: 'b', text: "B. 9; remove the app's retries." },
      {
        id: 'c',
        text: 'C. 27; retry at one layer only (the app), with backoff, jitter and a cap on retries, and give the request a deadline that the lower layers respect.',
        correct: true,
      },
      { id: 'd', text: 'D. 27; raise every timeout to 30 s so fewer calls time out.' },
    ],
    hint: 'Each gateway attempt causes a full set of registration attempts, and each of those a full set of database calls.',
    explanation:
      '3 × 3 × 3 = 27 database calls per tap when everything fails, exactly when the database can least take it (C). One retrying layer caps it at 3, backoff and jitter spread them (F15, F25), a retry cap stops the rest, and a deadline stops lower layers working on requests the user has abandoned. A counts one layer. B gets 9 by removing one layer but keeps two stacked retry layers. D keeps 27 attempts and also holds every thread up to 30 s each (F06), so the servers above run out of threads too.',
  },
  {
    id: `${Q}4`,
    kind: 'scenario',
    question:
      'At 09:00, 150 requests/s hit a registration server that finishes 100/s. Requests wait in an unbounded queue; clients time out after 2 s. After a minute, almost no student gets a reply in time. What is the best fix for the next opening?',
    options: [
      { id: 'a', text: 'A. Make the queue bigger so no request is turned away.' },
      {
        id: 'b',
        text: 'B. Admit about 80–90 requests/s and answer the rest at once with a 503 and Retry-After, switch off nice-to-have features such as recommendations, and add capacity or a waiting room (F19) for the rest.',
        correct: true,
      },
      { id: 'c', text: 'C. Raise the client timeout to 30 s so requests have time to finish.' },
      { id: 'd', text: 'D. Have clients retry 3 times so each student gets more chances.' },
    ],
    hint: 'At 150 in and 100 out, how fast does the queue grow, and how long until every request waits past 2 s?',
    explanation:
      'The queue grows by 50 every second; after 4 s, 200 wait and a newcomer waits 2 s, so soon goodput is 0 even though the server is 100% busy. Shedding keeps the admitted requests at ~100–200 ms and goodput near capacity, degradation stretches capacity, and more servers or a waiting room handle the excess honestly (B). A only makes waits longer: the queue already never drains. C just has students stare longer at a spinner while the queue keeps growing, then they still fail. D triples the load to 450/s at the worst moment, a retry storm.',
  },
];

export const DESIGN: { prompt: ReactNode; numbers: ReactNode; walkthrough: ReactNode[]; rubric: string[] } = {
  prompt: (
    <>
      &quot;CampusReg&quot; handles course registration for {b('10,000')} students today and plans for {b('1,000,000')} (many campuses). When registration
      opens at 09:00 traffic jumps {b('20×')} for 10 minutes. Choose SLIs and an SLO, a dashboard and exactly two alerts, how you trace and log, timeouts
      and the retry policy, how you shed or queue excess load, and what you degrade. Compute utilisation, typical latency and error-budget burn at peak
      with and without shedding. Show the arithmetic.
    </>
  ),
  numbers: (
    <>
      {b('Numbers (indicative; Play\'s model).')} Normal daytime {b('40')} requests/s; peak 20 × 40 = {b('800')} requests/s for {b('10 min')} (600 s →{' '}
      {b('480,000')} requests). Each app server finishes {b('100')} requests/s with {b('20 ms')} of work, latency L = S ÷ (1 − ρ), share slower than the
      timeout e^(−T ÷ L). The budget allows {b('8')} servers (800/s). About {b('30,000,000')} requests a month. 5% of registrations call{' '}
      {code('payments')} (p99 {b('200 ms')}). Recommendations and live seat counts are {b('25%')} of the work per request.
    </>
  ),
  walkthrough: [
    <>
      {b('SLI and SLO.')} SLI = registration requests answered {code('2xx')} within {b('1 s')} ÷ all registration requests, measured at the load balancer,
      with 503s and timeouts counted as bad. SLO {b('99.9%')} over 30 days → budget 30,000,000 × 0.1% = {b('30,000')} failed requests (or 43.2 min of
      full outage at average traffic).
    </>,
    <>
      {b('Dashboard.')} Golden signals per route: p50 / p99 latency (F08), requests/s, error share, saturation (server busy %, queue length, database
      connections in use, F06), plus the same four for {code('payments')}, and the budget remaining this month.
    </>,
    <>
      {b('Two alerts.')} Page: failed share above {b('1.5%')} (15× burn, budget gone in 2 days) over 5 minutes, and at least 50 failures. Ticket: failed
      share above {b('0.1%')} (1×) over 6 hours. CPU, one server down and queue length are dashboard-only.
    </>,
    <>
      {b('Tracing and logs.')} OpenTelemetry at the load balancer creates the trace id; every service passes it on and logs one JSON line per request (
      {code('req')}, route, status, ms, user id). Keep 10% of traces plus every error and every request over 1 s. Logs: 30,000,000 × 500 B = {b('15 GB')}{' '}
      a month.
    </>,
    <>
      {b('Without shedding, 8 servers at peak.')} ρ = 800 ÷ 800 = {b('100%')}: the queue grows every second, every request misses 1 s, goodput {b('0')},
      and with 3 client attempts the servers see 800 × 3 = {b('2,400')}/s. Burn {b('1,000×')}; in 10 minutes {b('480,000')} requests fail = {b('16×')}{' '}
      the whole month&apos;s budget.
    </>,
    <>
      {b('Shed at 80% busy.')} Admit 8 × 80 = {b('640')}/s at 20 ÷ 0.2 = {b('100 ms')}; late among them e^(−1,000 ÷ 100) = e^(−10) = 0.0045%. Good{' '}
      {b('639.97')}/s; failed 160.03/s = {b('20.0%')}, burn {b('200×')}; in 10 minutes {b('96,017')} fail = {b('3.2×')} the month&apos;s budget. Far
      better than 480,000, but still over.
    </>,
    <>
      {b('Degrade first.')} At 08:59 a feature flag turns off recommendations and live seat counts: work per request 20 → {b('15 ms')}, so each server
      finishes 2,000 ÷ 15 = {b('133.3')}/s and 8 servers {b('1,066.7')}/s. ρ = 800 ÷ 1,066.7 = {b('75%')}, L = 15 ÷ 0.25 = {b('60 ms')}, late e^(−1,000 ÷ 60) = e^(−16.7) ≈ 6 × 10⁻⁸: about {b('0')} failures
      in 10 minutes, burn ≈ {b('0×')}. Shed above 90% busy (8 × 120 = 960/s) as a safety net; losing one server leaves 7 × 133.3 = 933.3/s, ρ ={' '}
      {b('85.7%')}, L = {b('105 ms')}, late e^(−9.5) = 0.007%, still within the SLO with nothing shed. (Without degrading, F03&apos;s sizing needs ⌈800 ÷
      80⌉ + 1 = {b('11')} servers: ρ = 72.7%, L = {b('73.3 ms')}.)
    </>,
    <>
      {b('Timeouts and retries.')} Deadline 1 s set at the load balancer and passed down. Registration → {code('payments')} timeout {b('300 ms')} (above
      its 200 ms p99, below the time left). Only the mobile app retries: at most 1 retry, after backoff with jitter (F15, F25), honouring{' '}
      {code('Retry-After')}, with an idempotency key on every registration (F19); servers and gateway never retry. Worst case 2× instead of 3 × 3 × 3 =
      27×.
    </>,
    <>
      {b('Circuit breaker on payments.')} Open after 5 failures in a row; stay open 30 s, then one probe. While open, registration completes with
      &quot;lab fee pending&quot; and a background job (F25) charges it later: the course is still reserved.
    </>,
    <>
      {b('At 1,000,000 students (100×).')} Peak 80,000 requests/s: at 75% of 133.3/s (100/s per server) that is {b('800')} servers for 10 minutes.
      Staggered windows by year group (4 slots) cut the peak to 20,000/s → {b('200')} servers, and a waiting room (F19) admits at a fixed rate. Budget:
      3,000,000,000 × 0.1% = {b('3,000,000')} failures a month. At this scale adaptive concurrency limits and criticality-based shedding replace the
      fixed 80/s (M23).
    </>,
  ],
  rubric: [
    'You defined the SLI at the front door with 503s and timeouts counted as bad, and computed the budget (30,000 failures).',
    'You picked one page alert on fast budget burn (with a minimum count) and one ticket on slow burn, and kept CPU and single-server alerts on the dashboard.',
    'You computed utilisation and latency at peak and showed the collapse without shedding (100%, 0 goodput, 480,000 failures) vs shedding (640/s at 100 ms, 96,017 failures).',
    'You degraded nice-to-have features to raise capacity (15 ms → 75%, 60 ms) and kept registration, login and payment working.',
    'You set a deadline and per-call timeouts, retried at one layer with backoff, jitter and an idempotency key, and put a breaker with a fallback on payments.',
  ],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'Structured log', def: DEFS.slog },
  { term: 'Trace', def: DEFS.trace },
  { term: 'Golden signals', def: DEFS.golden },
  { term: 'SLI', def: DEFS.sli },
  { term: 'SLO', def: DEFS.slo },
  { term: 'Error budget', def: DEFS.budget },
  { term: 'Retry storm', def: DEFS.storm },
  { term: 'Deadline', def: DEFS.deadline },
  { term: 'Load shedding', def: DEFS.shedding },
  { term: 'Circuit breaker', def: DEFS.breaker },
];
