import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  gateway:
    'One server (usually several copies) in front of many services that every client calls: it routes each request by its path, checks the token once, applies rate limits and quotas, and passes the request on.',
  key: 'What a rate limiter counts by: an API key (one app), a user id from the token, or an IP address; each key gets its own counter or bucket.',
  quota:
    'A cap on the total requests a key may make in a long period, such as 5,000 a day, reset at a fixed time; a rate limit shapes requests per second or minute, a quota caps the day or month.',
  log: 'A rate limiter that stores the timestamp of every allowed request in the last window and allows a new one only if fewer than the limit remain: exact, but memory grows with the limit.',
  counter:
    "A rate limiter that keeps only this window's count and the previous window's, and estimates the last 60 s as previous × (share of the previous window still inside) + current.",
  bucket:
    'A rate limiter per key holding up to b tokens; tokens refill at a steady rate r, each request takes one, and a request finding no token is rejected; it allows bursts up to b and an average of r.',
  burst:
    'The most tokens a token bucket can hold, b: how many requests a quiet client may send at once before the steady refill rate limits it.',
  leaky:
    "A rate limiter that puts requests in a fixed-size queue and lets them out at a steady rate; requests that find the queue full are rejected. Unrelated to F21's bucket-and-hose analogy for a video buffer.",
  retry:
    'An HTTP response header telling the client how many seconds to wait (or until what time) before trying again, sent with a 429 or 503.',
  shared:
    'One counter (or bucket) per key in a store every gateway copy reaches, such as Redis, updated atomically on every request so all copies enforce one limit; costs about one round trip per request.',
} as const;

type DefKey = keyof typeof DEFS;

function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const code = (s: string) => <code className="font-mono text-xs">{s}</code>;
const b = (s: ReactNode) => <strong className="font-medium text-zinc-100">{s}</strong>;

export const SUMMARY =
  'Put one front door in front of many services: route by path, check the token once, and give every API key a token bucket, a steady rate plus a small burst. Then replay the same requests through four limiters and see who gets a 429, what 2× the limit looks like, and what sharing one counter across gateway copies costs.';

export const PREREQS: ReactNode[] = [
  'From F07: the server checks who you are (a session or a signed JWT), and a fixed-window rate limit counts attempts per clock minute and refuses the rest with 429, letting up to 2× through across a minute boundary.',
  'From F03: a load balancer spreads requests over identical stateless servers, and any one box everything depends on is a single point of failure.',
  'From F12: Redis is a shared in-memory store about 1 ms away, and a key can carry a TTL so it deletes itself.',
];

export const TOY_NOTE: ReactNode = (
  <>
    All latencies, capacities, limits and traffic figures are {b('indicative')} toy constants (stated in the Play tab), chosen so the arithmetic is easy
    to check by hand. Real gateways and networks vary widely.
  </>
);

export const ANALOGY: ReactNode =
  "An office building's reception desk is the one front door: every visitor checks in there, the receptionist looks at their badge once and tells them which floor to go to. Each visiting company gets a pot of 10 visitor passes that refills by 1 every 6 minutes, so a team of 10 can arrive at once, but a company that turns up at 10:00 with 30 people sends 10 upstairs and is told \"come back at 10:06\" for the next one. With three reception desks, they either phone one shared pass tally for every visitor, or each desk gets a third of the passes, and a company that always uses the north entrance runs out early. The analogy breaks down on speed: a receptionist handles a visitor a minute, a gateway thousands of requests a second.";

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: (
      <>
        The Campus API has 3 services and 200 student apps. Without one front door, every service repeats TLS, token checks and limits, and every app needs
        3 addresses. And one buggy app calling {code('GET /v1/timetable')} in a loop 100 times a second eats the capacity the other 199 share.
      </>
    ),
  },
  {
    label: 'Fix',
    body: (
      <>
        Put an <T k="gateway">API gateway</T> in front: one address that terminates TLS, checks the token once, routes by path and gives each API key a{' '}
        <T k="bucket">token bucket</T>, a steady rate plus a small burst. Requests over the limit get {code('429')} with a{' '}
        <T k="retry">Retry-After</T>. Run several gateway copies that share one counter.
      </>
    ),
  },
  {
    label: 'When not to use it',
    body: "One service with one client of your own needs a load balancer, not a gateway. And a rate limit is not overload protection: if every app stays under its limit and the servers still drown, that is F32's load shedding.",
  },
];

/* ---------- Toy setup and tables (Learn) ---------- */

export const TOY_SETUP: ReactNode = (
  <>
    Toy setup: the university runs a public {b('Campus API')} for student-built apps. Three services sit behind it: {b('timetable')}, {b('rooms')} and{' '}
    {b('grades')}. Each app gets an API key; the toy app is {b('StudyBuddy')}, key {code('sb-123')}. Its plan: a token bucket of {b('10')} tokens (burst
    size b = 10) that refills {b('1 token every 6 s')} (10 a minute), plus a quota of {b('5,000 requests a day')}. One call to the shared counter in
    Redis costs {b('1 ms')} (F12&apos;s toy round trip); checking a JWT&apos;s signature takes microseconds (F07).
  </>
);

export interface ToyTable {
  title: string;
  note?: ReactNode;
  head: string[];
  rows: ReactNode[][];
}

export const ROUTES_TABLE: ToyTable = {
  title: 'The gateway routing table',
  head: ['Path prefix', 'Goes to', 'Notes'],
  rows: [
    [<>{code('/v1/timetable/*')}</>, 'timetable service (2 copies)', 'public data for a logged-in student'],
    [<>{code('/v1/rooms/*')}</>, 'rooms service (2 copies)', <>{code('GET /v1/rooms')} cached at the gateway for 30 s</>],
    [<>{code('/v1/grades/*')}</>, 'grades service (2 copies)', <>needs the {code('grades.read')} scope (F07)</>],
    ['anything else', <>{code('404')} from the gateway</>, <>internal paths such as {code('/admin/*')} are never exposed</>],
  ],
};

export const TOY_TABLES: ToyTable[] = [
  ROUTES_TABLE,
  {
    title: 'Fixed window: 2× across the boundary (card 4)',
    note: 'Limit 20 a minute. Apps A, B and C each send 30 requests at 10:00:50 to :59 and 30 at 10:01:00 to :09. The backend is sized for 3 × 20 = 60 a minute and gets 120 in 17 s (Play preset 1).',
    head: ['Clock minute', 'One app sends', 'Counter allows', 'Three apps together'],
    rows: [
      ['10:00 (counter 0 → 20)', '30 in :50 to :59', '20', '60'],
      ['10:01 (counter reset to 0 at :00)', '30 in :00 to :09', '20', '60'],
      ['Any 60 s span (the 17 s from :50 to 10:01:06)', '60 sent', '20 + 20 = 40 (2× the limit)', '120 reach the backend in 17 s'],
    ],
  },
  {
    title: 'Sliding window log vs sliding window counter vs fixed window (card 5)',
    note: (
      <>
        Counter at 10:01:15 (15 s into the window), limit 20: previous 18, current 5. Estimate 18 × 45 ÷ 60 + 5 = 13.5 + 5 = {b('18.5')}; one more makes
        19.5 ≤ 20, so {b('allowed')}. Memory (indicative): log 10,000 keys × 1,000 timestamps × 8 B = {b('80 MB')}; counters 10,000 × 2 × 8 B ={' '}
        {b('160 KB')}.
      </>
    ),
    head: ['Limiter', 'Stores per key', 'Allowed in the boundary burst, per app', 'Exact?'],
    rows: [
      ['Fixed window', 'one counter', '40', 'no: 2× at the boundary'],
      ['Sliding window log', 'one timestamp per allowed request', '20', 'yes'],
      ['Sliding window counter', 'two counts (previous, current)', '23', 'no: assumes the last minute was even'],
    ],
  },
  {
    title: 'Token bucket refill, StudyBuddy (card 6 and the trace)',
    note: 'b = 10, 1 token every 6 s. Tokens = min(b, tokens + seconds × r). Quiet for 2 minutes the bucket is full at 10, not 20, because it is capped; then 15 requests at once: 10 pass, 5 get 429, then 1 per 6 s. In any 60 s at most b + 10 = 20.',
    head: ['Time', 'What happens', 'Tokens after'],
    rows: [
      ['10:00:00', 'start', '3'],
      ['10:00:06', 'refill +1', '4'],
      ['10:00:12', 'refill +1, then one request takes 1', '5 → 4'],
      ['10:00:13', '8 requests at once: bucket 4 + 1/6 ≈ 4.17, so 4 pass and 4 get 429', '0.17'],
      ['10:00:18', 'next whole token (Retry-After: 5 from :13)', '1'],
    ],
  },
];

export const TRACE_TITLE = 'Toy setup: StudyBuddy (sb-123) had 3 tokens left at 10:00:00; plan b = 10, 1 token every 6 s.';

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Front door',
    detail: (
      <>
        At {b('10:00:12')} {code('GET /v1/timetable/42')} arrives at {code('api.campus.example')} over HTTPS. The gateway ends TLS (F01), checks the
        JWT&apos;s signature and expiry in microseconds (F07), and adds {code('X-Request-ID: req-7f3a')} so every service logs the same id (F32).
      </>
    ),
  },
  {
    label: 'Check the bucket',
    detail: (
      <>
        Key {code('sb-123')}: 3 tokens at 10:00:00, plus 1 at :06 and 1 at :12 = {b('5')}. One request costs 1 → {b('4')} left. One script call to the
        shared counter in Redis: {b('1 ms')}.
      </>
    ),
  },
  {
    label: 'Route by path',
    detail: (
      <>
        {code('/v1/timetable/*')} matches the timetable route, so the gateway forwards it to one of the 2 timetable copies through a load balancer (F03).{' '}
        {code('/v1/admin/*')} would get {code('404')} here, never reaching a service.
      </>
    ),
  },
  {
    label: 'Reply',
    detail: (
      <>
        Timetable answers {code('200')} in 30 ms. The gateway adds {code('X-RateLimit-Remaining: 4')} (header names vary, indicative) and replies: about{' '}
        {b('2 ms')} of the 32 ms total was the gateway.
      </>
    ),
  },
  {
    label: 'Too many',
    detail: (
      <>
        At {b('10:00:13')} a bug in StudyBuddy fires {b('8')} requests. The bucket has 4 + 1/6 ≈ 4.17 tokens: {b('4')} go through, {b('4')} get{' '}
        {code('429 Too Many Requests')} with {code('Retry-After: 5')}, because the next whole token appears at 10:00:18.
      </>
    ),
  },
];

/* ---------- Building blocks ---------- */

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: '1. The one front door: routing by path',
    definition: (
      <>
        An <T k="gateway">API gateway</T> is a reverse proxy, a server that receives requests meant for others and forwards them, with a routing table:
        each path prefix (a route) goes to one service. Apps learn one address; services sit privately behind it.
      </>
    ),
    example: (
      <>
        Without a gateway, 200 apps each store 3 service addresses: moving the rooms service means {b('200')} app updates. With one, apps store{' '}
        {code('api.campus.example')}, and the move is {b('1')} changed route. Unknown paths ({code('/admin/*')}) get {code('404')} at the door, so internal
        endpoints are never reachable from outside.
      </>
    ),
    gotcha:
      'A gateway is not a load balancer, though it often contains one: the load balancer (F03) spreads requests over identical copies of one service; the gateway decides which service, then hands off. Many products do both.',
  },
  {
    title: '2. Do it once at the door, and keep the door thin',
    definition:
      'Jobs every service would otherwise repeat move to the gateway: TLS termination (F01), checking the token (F07), adding a request ID for tracing (F32), limits and quotas (cards 3 to 8), and sometimes a response cache for public, rarely changing answers.',
    example: (
      <>
        {code('GET /v1/rooms')} (the room list, same for everyone) is cached at the gateway for {b('30 s')}. At {b('50')} requests/s, the rooms service sees 1
        request per 30 s per gateway copy: with 3 copies, {b('0.1')}/s instead of 50/s. The token is checked once at the door instead of once in each of 3
        services.
      </>
    ),
    gotcha:
      'Every request now passes through the gateway, so one copy is a single point of failure for all 3 services: run at least 3 copies in different zones behind a load balancer (F03), each ≤ 80% busy. And keep it thin: business rules ("a student can\'t book more than 2 rooms") belong in the service; in the gateway, every team\'s change redeploys everyone\'s front door.',
  },
  {
    title: '3. What to count by: keys and quotas',
    definition: (
      <>
        The <T k="key">rate-limit key</T> is what the counter belongs to: an API key (one app), a user id from the token, or an IP address. A{' '}
        <T k="quota">quota</T> caps the total over a long period, such as 5,000 a day; the rate limit shapes the seconds and minutes.
      </>
    ),
    example: (
      <>
        StudyBuddy&apos;s plan allows 10/min, which is up to 10 × 1,440 = {b('14,400')} a day; its quota caps the day at {b('5,000')}, about 35% of that.
        Keyed by IP instead: a residence hall&apos;s {b('2,000')} students share one public address through NAT (the router gives all of them one outside
        address), so a per-IP limit of 100/min leaves each student 100 ÷ 2,000 = {b('0.05')}/min: one request every 20 minutes.
      </>
    ),
    gotcha: (
      <>
        An attacker with {b('50')} cloud addresses gets 50 × any per-IP limit, while one dorm gets throttled. Key on the API key or user id{' '}
        <em>after</em> the token check; keep per-IP limits for requests that have no token yet, such as {code('/login')} (F07&apos;s per-IP login limit).
      </>
    ),
  },
  {
    title: '4. The fixed window, one level deeper',
    definition: (
      <>
        F07&apos;s fixed-window rate limit is one counter per key per clock minute, such as {code('rl:sb-123:10:01')}, increased on each request (Redis{' '}
        {code('INCR')}) and given a TTL so it deletes itself (F12). It is cheap, one number per key, which is why it is everywhere. F07 showed one account
        slipping 10 attempts past a limit of 5 within 2 s at the minute boundary.
      </>
    ),
    example: (
      <>
        Look at any 60 s span, not the clock minute. Limit 20/min: apps A, B and C each send 30 requests at 10:00:50 to :59 and 30 at 10:01:00 to :09. Each
        gets 20 + 20 = {b('40')} through in {b('17 s')}, so the backend, sized for 3 × 20 = 60 a minute, gets {b('120')} in 17 s (Play preset 1).
      </>
    ),
    gotcha:
      "Every key's window resets at the same :00, so bursts from different apps line up on the same second. Starting each key's window at its own offset spreads the resets, but each key can still get 2× its limit across its own boundary; the fixes are the next two cards.",
  },
  {
    title: '5. Sliding windows: an exact log or a weighted counter',
    definition: (
      <>
        A <T k="log">sliding window log</T> keeps the time of every allowed request in the last 60 s and allows a new one only if fewer than L are left:
        exact. A <T k="counter">sliding window counter</T> keeps just two counts and estimates the last 60 s as previous × (share of the previous window
        still inside the span) + current.
      </>
    ),
    example: (
      <>
        Counter, limit 20, at 10:01:15 (15 s into the window): previous 18, current 5. Estimate 18 × 45 ÷ 60 + 5 = 13.5 + 5 = {b('18.5')}; one more makes
        19.5 ≤ 20, so {b('allowed')}. Log memory: 10,000 keys × 1,000 timestamps × 8 B = {b('80 MB')}; counters: 10,000 × 2 × 8 B = {b('160 KB')}{' '}
        (indicative).
      </>
    ),
    gotcha: (
      <>
        The counter assumes last minute&apos;s requests were spread evenly. In Play&apos;s boundary burst they were all bunched at the end, so it lets{' '}
        {b('23')} through per app where the exact log allows {b('20')}: approximate, but far from the fixed window&apos;s 40. Cloudflare reported about
        0.003% wrong decisions on real traffic (indicative).
      </>
    ),
  },
  {
    title: '6. Token bucket (and its cousin, the leaky bucket)',
    definition: (
      <>
        A <T k="bucket">token bucket</T> holds up to b tokens, refills at a steady rate r (the refill rate), and each request takes one; no token,{' '}
        {code('429')}. The <T k="burst">burst size</T> b is how many a quiet client may send at once. Store just two numbers per key, tokens and last update
        time, and add the refill on each request: tokens = min(b, tokens + seconds × r).
      </>
    ),
    example: (
      <>
        StudyBuddy (b 10, 1 token per 6 s) is quiet for 2 minutes: the bucket is full at {b('10')}, not 20, because it is capped. It sends 15 at once:{' '}
        {b('10')} pass, {b('5')} get {code('429')}; after that, 1 per 6 s. In any 60 s it gets at most b + 10 = {b('20')}.
      </>
    ),
    gotcha: (
      <>
        b is a promise your backend must keep: 200 apps × b 10 = {b('2,000')} requests that may arrive in the same second. Its cousin the{' '}
        <T k="leaky">leaky bucket</T> (unrelated to F21&apos;s bucket-and-hose picture of a video buffer) queues requests and releases them at a fixed rate:
        queue 5, one every 6 s, 8 arrive → 5 released at 0, 6, 12, 18 and 24 s, 3 rejected. Smooth for the backend, but requests wait (NGINX&apos;s{' '}
        {code('limit_req')} works this way, indicative).
      </>
    ),
  },
  {
    title: '7. Saying no: 429 and Retry-After',
    definition: (
      <>
        Over the limit, the gateway answers {code('429 Too Many Requests')} with a <T k="retry">Retry-After</T> header: seconds until a retry can succeed.
        Good clients wait that long, and back off further on repeated {code('429')}s (F15&apos;s exponential backoff with jitter). A {code('429')} says
        &quot;you, slow down&quot;; F32&apos;s {code('503')} says &quot;the server is overloaded, everyone&quot;.
      </>
    ),
    example: (
      <>
        Step 5: {code('Retry-After: 5')}. A client that ignores it and retries every 100 ms gets {b('50')} more {code('429')}s in those 5 s, each still
        costing the gateway a counter check; one that waits sends {b('1')} retry, which succeeds. A daily quota that ran out at 15:00 gets{' '}
        {code('Retry-After')} until the reset at 00:00 UTC: {b('32,400')} s.
      </>
    ),
    gotcha:
      'Rejected requests are not free: the gateway still ends TLS, checks the token and asks the counter. That is why the limit sits at the gateway, before any service, and why a client that hammers through its 429s needs a stricter key, not more capacity.',
  },
  {
    title: '8. Many gateway copies: one shared counter or a slice each',
    definition: (
      <>
        With 3 gateway copies, a key&apos;s requests land on all of them. A <T k="shared">shared counter</T> keeps one count per key in Redis that every
        copy updates: exact, about {b('1 ms')} extra per request. The alternative is a local limit: each copy enforces L ÷ N in its own memory, free but
        blind to the others.
      </>
    ),
    example: (
      <>
        Limit 20/min, 3 copies. Shared: every request is one Redis call, rejected ones too: Play preset 2 makes {b('330')} calls for 330 requests. Local:
        each copy allows ⌊20 ÷ 3⌋ = {b('6')}/min. An app at 15/min whose keep-alive connections send 60% of its requests to copy 1 puts 9/min there, so it
        gets {code('429')}s while under its plan: {b('18')} unfair {code('429')}s in Play preset 3.
      </>
    ),
    gotcha: (
      <>
        The shared update must be one atomic step (Redis {code('INCR')}, or a small Lua script that checks and updates together): two copies that both read
        19 and both write 20 let 21 through, F06&apos;s race condition. And decide what happens if Redis is down: allow anyway (fail open) or reject (fail
        closed); M24 covers choosing per limit.
      </>
    ),
  },
];

export const MYTHS: { myth: string; truth: ReactNode }[] = [
  {
    myth: 'A rate limiter protects my servers from overload.',
    truth: (
      <>
        It protects apps from <em>each other</em>. 1,000 apps each politely under 20/min still send 20,000/min, and if the backend handles 5,000/min it
        drowns with no {code('429')} anywhere. Size limits against capacity, and use F32&apos;s load shedding for overload.
      </>
    ),
  },
  {
    myth: "Limit by IP address; it's simple and fair.",
    truth: (
      <>
        A residence hall&apos;s 2,000 students can share one public IP through NAT, so a per-IP limit throttles all of them together, while an attacker
        with 50 addresses gets 50 × the limit. Key on the API key or user id once the token is checked.
      </>
    ),
  },
  {
    myth: "A limit of 20 a minute means never more than 20 in any minute.",
    truth: (
      <>
        A fixed window lets {b('40')} through in 17 s across a boundary, and a token bucket allows up to b + 20 in any 60 s (39 with b = 20 in Play). Read
        &quot;20 a minute&quot; as an average, and choose the burst on purpose.
      </>
    ),
  },
  {
    myth: "With 3 gateway copies, give each a third of the limit and you're done.",
    truth: (
      <>
        Traffic is rarely split evenly: long-lived connections stick to one copy. An app at 15/min under a 20/min plan gets {b('18')} {code('429')}s over
        2 minutes in Play&apos;s &quot;Split limits&quot; preset. Share one counter, or accept and measure the unfairness.
      </>
    ),
  },
];

/* ---------- Play ---------- */

export const CONCEPT =
  'Replay the same requests through every limiter. You pick the limiter, the token bucket\'s burst size, a traffic pattern and how many gateway copies count. The sandbox replays one fixed, 2-minute list of request arrivals through that setup, request by request, and shows exactly which got through and which got 429, the busiest 60 s for one app against its limit, the backend\'s busiest minute against its capacity, the cost of the shared counter, and the 429s caused only by splitting the limit across copies.';

export const IDEA: ReactNode =
  'the algorithm decides the shape of what gets through (a fixed window can let 2× slip across a boundary; a token bucket allows exactly b at once, then a steady rate), and where the counter lives decides the price (a shared counter costs a round trip per request; a slice per copy is free but unfair when traffic is uneven).';

export const WORKLOAD: ReactNode[] = [
  <>
    Every app (API key) has the same plan: {b('L = 20 requests per 60 s')}. For the token bucket that is a refill of 20 ÷ 60 = 1 token every {b('3 s')},
    with bucket size b (the Burst control); the bucket starts full at t = 0.
  </>,
  <>
    The {b('backend')} behind the gateway handles {b('80 requests per 60 s')} in total.
  </>,
  <>
    Time runs from {b('t = 0 to t = 119 s')}; fixed windows are {b('[0, 60)')} and {b('[60, 120)')}. All arrivals are at whole seconds; requests in the
    same second are processed in the order {b('A, B, C, H')}, and in list order within an app.
  </>,
  <>
    Routing across 3 copies (both 3-gateway options): an app&apos;s i-th request (i = 0, 1, 2, … counted per app) goes to {code('ROUTE[i mod 10]')} with{' '}
    {code('ROUTE = [G1, G1, G2, G1, G1, G2, G1, G3, G1, G2]')}: 6 of every 10 requests to G1, 3 to G2, 1 to G3. This stands in for keep-alive connections
    (F01) that stick to one copy. With 1 gateway, routing doesn&apos;t matter.
  </>,
  <>
    {b('Shared counter:')} one counter per app in Redis, used by all 3 copies; every checked request (allowed or rejected) costs {b('1')} call of{' '}
    {b('1 ms')}. {b('Local ÷ 3:')} each copy keeps its own counter per app with limit ⌊20 ÷ 3⌋ = {b('6')} per 60 s (token bucket: refill 6 per 60 s, 1
    token every 10 s; bucket max(1, ⌊b ÷ 3⌋), starting full).
  </>,
];

export const ARRIVAL_TABLE: ToyTable = {
  title: 'Arrival patterns (fixed lists)',
  head: ['Pattern', 'App', 'Arrival times (s)', 'Requests'],
  rows: [
    ['Steady', 'A', '0, 4, 8, …, 116 (1 every 4 s)', '30'],
    ['', 'B', '1, 5, 9, …, 117', '30'],
    ['', 'C', '2, 6, 10, …, 118', '30'],
    ['', 'total', '15 per app per minute, under the limit of 20', '90'],
    ['Burst at a window boundary', 'A, B, C', 'each sends 3 requests at every second t = 50, 51, …, 69 (nothing else)', '60 each, 180'],
    ['One heavy app among many', 'A, B, C', 'as Steady', '90'],
    ['', 'H', '2 requests at every second t = 0, 1, …, 119 (120 a minute)', '240'],
    ['', 'total', '', '330'],
  ],
};

export const WORKLOAD_NOTE =
  'All figures indicative. Default state: Fixed window, b 5, Steady, 1 gateway.';

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'Fixed window at the boundary', input: { limiter: 'fixed', burst: 5, pattern: 'boundary', gw: 'one' } },
  { name: 'Heavy app, shared token bucket', input: { limiter: 'token', burst: 5, pattern: 'heavy', gw: 'shared' } },
  { name: 'Split limits, uneven traffic', input: { limiter: 'fixed', burst: 5, pattern: 'steady', gw: 'local' } },
];

export const PRESET_TABLES: { name: string; rows: [string, string, string][] }[] = [
  {
    name: '1. Fixed window at the boundary (Fixed window / b 5 / Burst at a window boundary / 1 gateway)',
    rows: [
      ['Window [0, 60)', '3/s at t = 50–55 = 18, t = 56: 2 more = 20; the 3rd at 56 and all 9 at 57–59 rejected', '20 allowed, 10 rejected'],
      ['Window [60, 120)', 'counter back to 0 at t = 60: same again (60–65: 18, 66: 2)', '20 allowed, 10 rejected'],
      ['Allowed / 429', '3 × 40 = 120; 3 × 20 = 60', '120 allowed · 60 got 429 (warn)'],
      ['Busiest 60 s for one app', 't = 50–56 and 60–66 all fit in one 60 s span: 20 + 20', '40 (app A) vs limit 20 · 2× (bad)'],
      ['Backend busiest minute', '3 × 40 = 120; 120 ÷ 80 = 150%', '120 in its busiest minute · backend saturated (150%) (bad)'],
      ['Limit check cost', 'one copy, counter in its memory', 'in memory · ~0 ms'],
      ['Unfair 429s', 'one counter per app', '0 (one counter per app)'],
      ['First 429', "A's 3rd request at t = 56; next window starts at 60", 'app A at t = 56 s · Retry-After: 4 s'],
    ],
  },
  {
    name: '2. Heavy app, shared token bucket (Token bucket / b 5 / One heavy app among many / 3 · shared counter)',
    rows: [
      ['A, B, C', '1 request per 4 s vs 1 token per 3 s, starting with 5: the bucket never empties', '30 each allowed, 0 rejected'],
      ['H', 'starts with 5; 2 arrive each second, 1 token per 3 s: allowed = floor(5 + 119 ÷ 3) = floor(44.67) = 44 of 240', '44 allowed, 196 rejected'],
      ['Allowed / 429', '90 + 44 = 134; 196', '134 allowed · 196 got 429 (warn)'],
      ['Busiest 60 s for one app', 'H in [0, 60): floor(5 + 59 ÷ 3) = floor(24.67) = 24; 24 ÷ 20', '24 (app H) vs limit 20 · 1.2× (warn)'],
      ['Backend busiest minute', '[0, 60): A, B, C 15 each = 45, + H 24 = 69; 69 ÷ 80 = 86.25%', '69 of 80/min (86.3%) (warn)'],
      ['Limit check cost', 'one Redis call per request, the 196 rejected ones included', '+1 ms per request · 330 Redis calls'],
      ['Unfair 429s', 'shared counter', '0 (one counter per app)'],
      ['First 429', 't = 0: 5 → 3; t = 1: 3.33 → 1.33; t = 2: 1.67, 1st allowed → 0.67, 2nd rejected; needs 0.33 more = 1 s', 'app H at t = 2 s · Retry-After: 1 s'],
    ],
  },
  {
    name: '3. Split limits, uneven traffic (Fixed window / b 5 / Steady / 3 · local limit ÷ 3)',
    rows: [
      ['Window [0, 60)', 'i = 0–14; G1 gets i = 0, 1, 3, 4, 6, 8, 10, 11, 13, 14 (10 > 6): i = 10, 11, 13, 14 rejected; G2 gets 2, 5, 9, 12 (4); G3 gets 7 (1)', '11 allowed, 4 rejected'],
      ['Window [60, 120)', 'i = 15–29; G1 gets 16, 18, 20, 21, 23, 24, 26, 28 (8 > 6): 2 rejected; G2 5, G3 2', '13 allowed, 2 rejected'],
      ['Allowed / 429', '3 × 24 = 72; 3 × 6 = 18', '72 allowed · 18 got 429 (warn)'],
      ['Busiest 60 s for one app', 'window [60, 120)', '13 (app A) vs limit 20 · 0.65× (ok)'],
      ['Backend busiest minute', '3 × 13 = 39; 39 ÷ 80 = 48.75%', '39 of 80/min (48.8%) (ok)'],
      ['Limit check cost', 'each copy counts in its own memory', 'in memory · ~0 ms'],
      ['Unfair 429s', 'a shared counter allows all 90 (15 per minute < 20), so all 18 are unfair; A 6, B 6, C 6', '18 a shared counter wouldn\'t send (bad)'],
      ['First 429', "A's i = 10 at t = 40 is G1's 7th in this window; G1's next window starts at 60", 'app A at t = 40 s on G1 · Retry-After: 20 s'],
    ],
  },
];

export const DEFAULT_NOTE =
  'Default state (no preset): Fixed window, b 5, Steady, 1 gateway → 90 allowed · 0 got 429; busiest app 15 (app A) vs limit 20 · 0.75×; backend 3 × 15 = 45 → 45 of 80/min (56.3%); in memory · ~0 ms; 0 unfair; first 429 none. All four limiters give the same result here: apps under their limit never see a 429.';

export const MISSIONS: ReactNode[] = [
  <>
    Load {b('Fixed window at the boundary')}: {b('120')} allowed, one app gets {b('40')} in 60 s ({b('2×')}), backend {b('150% saturated')}. Switch Limiter
    to <em>Sliding window counter</em>: {b('69')} allowed, {b('23')} per app (1.15×), backend {b('86.3%')}. <em>Token bucket</em> (b 5): {b('33')},{' '}
    {b('11')} per app, {b('41.3%')}. Drag b to 20: {b('78')}, {b('26')} per app, {b('97.5%')}. <em>No limit</em>: {b('180')}, {b('225%')}. Same requests,
    five very different backends.
  </>,
  <>
    Load {b('Heavy app, shared token bucket')}: H gets {b('196')} {code('429')}s, A, B and C get {b('0')}, backend {b('86.3%')}. Switch Limiter to{' '}
    <em>No limit</em>: H&apos;s 120 a minute all go through and the backend hits {b('165')} in a minute ({b('206.3%, saturated')}), hurting A, B and C
    too. Back to <em>Token bucket</em> and drag b to 20: H&apos;s busiest 60 s rises 24 → {b('39')} and the backend {b('84 (105%, saturated)')}. The
    burst size is a promise the backend must keep.
  </>,
  <>
    Load {b('Split limits, uneven traffic')}: {b('18')} {code('429')}s for apps that stayed under their plan, the first at t = 40 on G1. Switch Gateways
    to <em>3 · shared counter</em>: {b('0')} {code('429')}s, at the price of {b('+1 ms')} on each of {b('90')} requests. Back to{' '}
    <em>3 · local limit ÷ 3</em> with <em>Token bucket</em>: {b('27')} unfair {code('429')}s (b 5 gives each copy a bucket of 1); drag b to 20: {b('3')}.
  </>,
];

export const MISSION_ARITHMETIC =
  'Arithmetic for the missions: (1) Sliding counter per app: window [0, 60) as fixed, 20; in [60, 120) prev = 20, allowed only when 20 × (60 − e) + 60 × (curr + 1) ≤ 1,200, i.e. at e = 3, 6, 9 (t = 63, 66, 69) → 3; 23 × 3 = 69; 69 ÷ 80 = 86.25%. Token b 5: t = 50: 3 allowed (5 → 2); t = 51: 2.33 → 2 allowed; then 1 per 3 s at t = 53, 56, 59, 62, 65, 68 → 6; 3 + 2 + 6 = 11; × 3 = 33 → 41.25%. b 20: floor(20 + 19 ÷ 3) = floor(26.33) = 26; × 3 = 78 → 97.5%. No limit: 180 ÷ 80 = 225%. (2) No limit: 45 + 120 = 165 → 206.25%. b 20: H in [0, 60) = floor(20 + 59 ÷ 3) = 39; 45 + 39 = 84 → 105%; H allowed over 2 min = floor(20 + 119 ÷ 3) = 59, 181 rejected. (3) Shared: every app is at 15 per 60 s < 20 → 0 rejected; 90 calls. Local token, b 5: each copy\'s bucket max(1, ⌊5 ÷ 3⌋) = 1, refill 1 per 10 s; replay gives 9 429s per app = 27, 63 allowed. b 20: bucket ⌊20 ÷ 3⌋ = 6; 1 per app = 3, 87 allowed.';

export const RESULTS_TABLE: { title: string; note: string; head: string[]; rows: string[][] } = {
  title: 'Every limiter on every pattern (b 5 unless stated)',
  note: 'Cells are allowed / rejected · busiest app · backend busiest minute. 51 ÷ 80 = 63.75% rounds half up to 63.8%. Heavy · local · token: H 36 allowed; A, B, C 9 429s each; unfair 62 = H 35 + 27.',
  head: ['Pattern · gateways', 'No limit', 'Fixed', 'Sliding counter', 'Token bucket'],
  rows: [
    ['Steady · 1 or shared', '90 / 0 · peak 15 · 45 (56.3%)', 'same', 'same', 'same'],
    ['Steady · local', '90 / 0', '72 / 18 · unfair 18', '69 / 21 · unfair 21', '63 / 27 · unfair 27'],
    ['Boundary · 1 or shared', '180 / 0 · peak 60 · 225%', '120 / 60 · peak 40 · 150%', '69 / 111 · peak 23 · 86.3%', '33 / 147 · peak 11 · 41.3%'],
    ['Boundary · local', '180 / 0', '90 / 90 · peak 30 · 112.5% · unfair 36', '54 / 126 · peak 18 · 67.5% · unfair 24', '18 / 162 · peak 6 · 22.5% · unfair 27'],
    ['Heavy · 1 or shared', '330 / 0 · peak 120 · 206.3%', '130 / 200 · peak 20 · 81.3%', '129 / 201 · peak 20 · 81.3%', '134 / 196 · peak 24 · 86.3%'],
    ['Heavy · local', '330 / 0', '108 / 222 · peak 18 · 71.3% · unfair 30', '102 / 228 · peak 18 · 63.8% · unfair 43', '99 / 231 · peak 18 · 63.8% · unfair 62'],
  ],
};

/* ---------- Compare & Bridge ---------- */

export const RULE_OF_THUMB: string[] = [
  'Put one thin API gateway (several copies behind a load balancer) in front of your services for routing, TLS, the token check, request IDs and limits; keep business logic in the services.',
  'Default to a token bucket per API key or user id: rate = what a normal busy app needs, burst = what your backend can absorb from everyone at once; add a daily quota for totals, and answer 429 with Retry-After.',
  "With several gateway copies, share one atomic counter (Redis, about 1 ms) when accuracy matters; split the limit per copy only if traffic is spread evenly and you've measured how unfair it gets.",
];

export const TOOLS_NOTE = 'Indicative; from memory, not verified against sources.';

export const TOOLS: { tool: string; kind: ReactNode; good: ReactNode; watch: ReactNode }[] = [
  {
    tool: 'Kong Gateway (oss)',
    kind: 'An API gateway built on NGINX, configured with routes, services and plugins',
    good: 'Path and host routing, key and JWT auth, and a rate-limiting plugin whose counters can live per node, in the database cluster, or in Redis (indicative)',
    watch:
      'The open-source plugin counts in fixed windows per second / minute / hour / day; sliding windows are in the paid "advanced" plugin (indicative); per-node counting has the local ÷ N problem',
  },
  {
    tool: 'Amazon API Gateway (aws)',
    kind: "AWS's managed gateway in front of Lambda functions and HTTP services",
    good: 'Usage plans per API key: a token bucket (rate + burst) and a daily / weekly / monthly quota with no servers to run; 429 on throttling',
    watch:
      'AWS documents throttling as best effort, not exact; account-wide default limits (around 10,000 requests/s with a 5,000 burst, indicative) apply above your own plans',
  },
  {
    tool: 'NGINX (oss)',
    kind: 'A web server and reverse proxy (F01) often used as a simple gateway',
    good: 'limit_req is a leaky bucket per key (rate=10r/s, a burst queue, nodelay to skip the waiting), cheap and fast',
    watch:
      "Counters live in each server's own shared memory, so 3 NGINX servers enforce 3 separate limits; it returns 503 by default unless you set limit_req_status 429 (indicative)",
  },
  {
    tool: 'Envoy (oss)',
    kind: 'A programmable proxy used as an edge gateway or sidecar (F03)',
    good: "A local rate-limit filter (a token bucket in each copy) and a global rate-limit call to a separate service, often Envoy's ratelimit backed by Redis (indicative)",
    watch: 'The global check adds a network call per request; you choose whether a failed check allows or rejects the request',
  },
  {
    tool: 'Cloudflare rate limiting (managed)',
    kind: "Rate-limit rules applied at Cloudflare's edge before traffic reaches you",
    good: 'Stops floods by IP, header or API key far from your servers; no infrastructure to run',
    watch:
      "Counters are kept per edge data centre, so a client spread over several locations can exceed the rule (indicative); IP-based rules hit shared campus addresses",
  },
  {
    tool: 'Redis (oss)',
    kind: 'The in-memory store (F12) most self-built limiters keep counters in',
    good: 'INCR + EXPIRE for a fixed window, or a short Lua script that refills and takes a token in one atomic step; about 1 ms per call in the same zone (indicative)',
    watch: 'One more system on every request\'s path: plan for its failure (allow or reject?) and for one abusive key becoming its hottest key',
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-24-api-gateway-rate-limiter',
  translations: [
    { intuition: '"Each company\'s pot of 10 passes that refills 1 every 6 minutes"', mastery: 'Token bucket / GCRA per key: rate and burst, one timestamp per key' },
    {
      intuition: '"Three desks phoning one shared pass tally"',
      mastery: 'Central counter store on the request path: added latency, limiter load, and the abusive tenant as the hottest key',
    },
    {
      intuition: '"Each desk gets a third of the passes"',
      mastery: 'Local decisions with async aggregation; false rejections under skew vs overshoot bounded by the sync interval',
    },
    { intuition: '"Come back at 10:06"', mastery: '429 + Retry-After; fail open vs fail closed when the counter store is down' },
    {
      intuition: '"Count visitors, or how long each one stays"',
      mastery: 'Cost-weighted limits and per-tenant concurrency limits for the noisy tenant',
    },
    {
      intuition: '"The receptionist only checks badges and gives directions"',
      mastery: 'Thin data plane; config pushed by a control plane, with last-known-good config (static stability)',
    },
  ],
  changes: [
    'Hundreds of gateway copies in several regions can\'t afford a remote counter call on every request, so each decides locally and syncs counts every 100 ms to 1 s, and the allowed overshoot is written down as a target instead of treated as a bug.',
    'When the counter store fails, each limit needs its own answer: ordinary API limits fail open with a small local backstop, while abuse and cost limits (login codes, paid AI tokens) fail closed; and the heaviest abuser\'s key is cached as "over limit until T" so it can\'t overload the limiter itself.',
    'Requests stop being equal: limits count cost (a big scan or a long AI prompt counts more than a small read), plan changes roll out region by region from a control plane, and billing comes from durable gateway logs, not from counters that expire.',
  ],
};

/* ---------- Practice ---------- */

const Q = 'f33-api-gateway-ratelimit-101-q';

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${Q}1`,
    kind: 'scenario',
    question: (
      <>
        The Campus API limits each <b>IP address</b> to <b>100 requests a minute</b>. On Monday at 09:00 an assignment opens and students in one residence
        hall, about <b>2,000</b> of them on the hall&apos;s Wi-Fi, all get {code('429')}s, while students at home are fine. Every request carries a valid
        student token. What is the best fix?
      </>
    ),
    options: [
      { id: 'a', text: 'A. Raise the per-IP limit to 100,000 a minute so the hall fits.' },
      { id: 'b', text: "B. Block the residence hall's IP address: that much traffic from one address must be an attack." },
      {
        id: 'c',
        text: 'C. Key the limit on the user id from the token (and the app\'s API key), and keep a per-IP limit only for requests without a token, such as /login.',
        correct: true,
      },
      { id: 'd', text: 'D. Switch the per-IP limit from a fixed window to a token bucket.' },
    ],
    hint: 'How many people does one IP address stand for here, and what does the gateway already know about each request?',
    explanation:
      "The hall's router gives all 2,000 students one public address (NAT), so 100/min per IP is 0.05/min per student. Every request already has a checked token, so the gateway can count per student or per app (C), which is fair whatever network they're on. A lets a single attacker with one address send 100,000 a minute. B locks out 2,000 honest students. D changes the shape of the limit but still counts all 2,000 students as one key.",
  },
  {
    id: `${Q}2`,
    kind: 'scenario',
    question: (
      <>
        An API key is limited to <b>100 requests a minute</b> with a fixed window on clock minutes. Logs show the key sent <b>200</b> requests between
        10:00:50 and 10:01:10, all accepted, and the backend stuttered. You want any 60 s span to stay close to 100, while still letting an app send about
        10 at once. Which change does it?
      </>
    ),
    options: [
      { id: 'a', text: 'A. A token bucket with rate 100 a minute and bucket size 100.' },
      { id: 'b', text: 'B. A token bucket with rate 100 a minute and bucket size 10.', correct: true },
      { id: 'c', text: 'C. Keep the fixed window but halve the limit to 50 a minute.' },
      { id: 'd', text: "D. Keep the fixed window but start each key's window at its own random second instead of :00." },
    ],
    hint: 'For a token bucket, the most in any 60 s is b + rate × 60 s.',
    explanation:
      "B allows at most 10 + 100 = 110 in any 60 s, and an idle app can still send 10 at once. A allows 100 at once plus 100 refilled over the next minute: up to 200, the same 2× as the fixed window. C cuts every honest app's limit in half and still allows 2 × 50 = 100 within seconds across a boundary. D spreads different keys' resets apart, but this one key still gets 2× across its own boundary.",
  },
  {
    id: `${Q}3`,
    kind: 'scenario',
    question: (
      <>
        The API runs <b>4</b> gateway copies, and each enforces a local limit of 400 ÷ 4 = <b>100 a minute</b> per key for a plan of <b>400 a minute</b>. A
        customer&apos;s SDK keeps one long-lived connection, so all its requests reach copy 2. At <b>150 a minute</b>, well under its plan, it gets{' '}
        {code('429')}s. What is the best fix?
      </>
    ),
    options: [
      {
        id: 'a',
        text: 'A. Count each key in one shared counter (for example a Redis Lua script) that all 4 copies update atomically, accepting about 1 ms per request.',
        correct: true,
      },
      { id: 'b', text: "B. Set each copy's local limit to the full 400 a minute." },
      { id: 'c', text: 'C. Add 4 more gateway copies to spread the load.' },
      { id: 'd', text: 'D. Tell the customer to retry every 429 immediately so a later request lands on another copy.' },
    ],
    hint: 'Which option makes all copies enforce one number for the key, wherever its requests land?',
    explanation:
      "With one shared counter the customer's 150 a minute is counted against 400, whichever copy it reaches (A); the price is one round trip per request. B lets a client that spreads over all 4 copies get 4 × 400 = 1,600 a minute. C makes it worse: 8 copies at 400 ÷ 8 = 50 each. D doesn't move the connection (it's long-lived, so retries reach the same copy) and every retry is one more rejected request to process.",
  },
  {
    id: `${Q}4`,
    kind: 'scenario',
    question: (
      <>
        A student app gets {code('429 Too Many Requests')} with <b>{code('Retry-After: 30')}</b>. Its code retries every <b>100 ms</b> until a request
        succeeds. What happens, and what should the app do?
      </>
    ),
    options: [
      { id: 'a', text: 'A. Retrying every 100 ms is fine: the first retry after the 30 s will succeed, and the extra requests cost nothing.' },
      {
        id: 'b',
        text: 'B. About 300 retries in those 30 s all get 429, each still costing the gateway a token check and a counter call; the app should wait 30 s, then retry with exponential backoff if it gets another 429.',
        correct: true,
      },
      { id: 'c', text: 'C. The app should switch to a second API key to double its limit.' },
      { id: 'd', text: 'D. 429 is a permanent error, so the app should drop the request and show an error.' },
    ],
    hint: 'What does the gateway do for a request it rejects, and what is Retry-After for?',
    explanation:
      "30 s ÷ 0.1 s = 300 retries, every one rejected, and each still has its TLS, token check and counter call done at the gateway (B); waiting the stated time costs nothing and succeeds, and F15's backoff covers the case where it doesn't. A ignores that rejected requests are real work, often enough to get a client blocked. C breaks the API's terms and limits are often per account anyway. D throws away work: 429 is temporary by definition, and Retry-After says exactly when to come back.",
  },
];

export const DESIGN: { prompt: ReactNode; numbers: ReactNode; walkthrough: ReactNode[]; rubric: string[] } = {
  prompt: (
    <>
      The university opens a public &quot;Campus API&quot; (timetable, rooms, grades) for student-built apps. It has {b('10,000')} users today and plans for{' '}
      {b('1,000,000')} (a national student network). Design the gateway: routes, what you key limits on, each plan&apos;s token-bucket rate and burst,
      daily quotas, the {code('429')} policy, how many gateway copies, and shared vs local counters. Compute the backend&apos;s worst-case load if every
      app runs at its limit, and the Redis calls per second. Show the arithmetic.
    </>
  ),
  numbers: (
    <>
      {b('Numbers (indicative).')} Today {b('200')} API keys: {b('190')} free apps averaging {b('0.5')} req/s each and {b('10')} partner apps (clubs, the
      student union) averaging {b('20')} req/s each; peak = {b('3×')} average (F08). At 1,000,000 users: {b('5,000')} keys, {b('4,900')} free and{' '}
      {b('100')} partners, same per-app averages. Backend capacity: {b('2,000')} req/s today, {b('25,000')} req/s at 1M. One gateway copy handles{' '}
      {b('2,000')} req/s; one Redis node {b('50,000')} ops/s, about {b('1 ms')} per call. Keep everything ≤ {b('80%')} busy.
    </>
  ),
  walkthrough: [
    <>
      {b('Routes.')} {code('/v1/timetable/*')} → timetable, {code('/v1/rooms/*')} → rooms (cache {code('GET /v1/rooms')} 30 s at the gateway),{' '}
      {code('/v1/grades/*')} → grades, only with the {code('grades.read')} scope (F07); anything else {code('404')}. The gateway ends TLS, checks the
      token once, adds a request ID (F32), and does nothing else: no business rules.
    </>,
    <>
      {b('Keys.')} Limit per API key (the app), checked after the token, so a dorm&apos;s shared Wi-Fi address doesn&apos;t matter. Keep a loose per-IP
      limit only on {code('/login')} (F07). Optionally a per-user limit inside big partner apps.
    </>,
    <>
      {b('Traffic today.')} Average 190 × 0.5 + 10 × 20 = 95 + 200 = {b('295')} req/s; peak × 3 = {b('885')} req/s.
    </>,
    <>
      {b('Plans.')} Free: token bucket rate {b('2/s')}, burst {b('10')}, quota {b('100,000/day')} (1.16/s on average). Partner: rate {b('100/s')}, burst{' '}
      {b('200')}, quota {b('2,000,000/day')} (23.1/s on average). A free app&apos;s peak is 0.5 × 3 = 1.5/s &lt; 2; a partner&apos;s 20 × 3 = 60/s &lt;
      100: normal peaks never see a {code('429')}.
    </>,
    <>
      {b('Worst case with limits (today).')} Every key at its rate: 190 × 2 + 10 × 100 = 380 + 1,000 = {b('1,380')} req/s = {b('69%')} of 2,000. Every
      bucket emptied in the same moment adds 190 × 10 + 10 × 200 = {b('3,900')} requests, about 2 s of backend capacity: unlikely all at once, and
      F32&apos;s load shedding is the backstop. Quotas cap the day: one free app can&apos;t exceed 100,000 even at 2/s all day (172,800).
    </>,
    <>
      {b('429 policy.')} {code('429')} with {code('Retry-After')} = seconds until the next token (or until the 00:00 UTC quota reset), plus
      remaining-count headers. Docs tell clients to wait {code('Retry-After')}, then back off exponentially with jitter (F15). {code('503')} is reserved
      for overload (F32).
    </>,
    <>
      {b('Gateway copies (today).')} 885 ÷ 2,000 = 44%: 1 copy would do, but it&apos;s a single point of failure: run {b('3')}, one per zone, behind a
      load balancer (F03). With one down: 885 ÷ 4,000 = {b('22%')}.
    </>,
    <>
      {b('Shared vs local (today).')} Shared Redis counter: one Lua script per request does the token bucket and the daily quota together: 885 calls/s ={' '}
      {b('1.8%')} of one node, {b('+1 ms')} per request. Local ÷ 3 would give a free app 0.67/s and a bucket of ⌊10 ÷ 3⌋ = 3 per copy, and an app whose
      keep-alive pins it to one copy would get a third of its plan. Choose {b('shared')}; if Redis is down, allow requests using a small per-copy limit as
      a backstop (fail open; M24 covers the choice).
    </>,
    <>
      {b('At 1,000,000 users.')} Average 4,900 × 0.5 + 100 × 20 = 2,450 + 2,000 = {b('4,450')} req/s; peak {b('13,350')} req/s. Worst case at the limits:
      4,900 × 2 + 100 × 100 = 9,800 + 10,000 = {b('19,800')} req/s = {b('79.2%')} of 25,000 (on a 20,000 backend it would be 99%: scale the backend or
      lower partner rates). Gateway copies: {b('12')}, 4 per zone: 13,350 ÷ 24,000 = {b('55.6%')}; a whole zone down leaves 8: 13,350 ÷ 16,000 ={' '}
      {b('83.4%')}, tight but serving. Redis: 13,350 calls/s = {b('26.7%')} of one node; use {b('2')} primaries splitting keys by hash (F10), each with a
      replica (F09). Memory: 5,000 keys × about 100 B = {b('500 KB')}.
    </>,
    <>
      {b('One runaway app.')} A free app looping at 1,000 req/s gets 2 through per second and 998 {code('429')}s, but each is still a Redis call on one
      key: 1,000 calls/s on one shard (2% of a node, fine). If it got much worse, the gateway could remember &quot;{code('sb-123')} is over its limit
      until 10:00:18&quot; and reject locally (named; M24).
    </>,
  ],
  rubric: [
    'You routed by path, kept the gateway thin, and ran several copies behind a load balancer rather than one.',
    'You keyed limits on the API key or user id after the token check, and explained why not IP.',
    "You chose a token-bucket rate above each plan's normal peak and a burst on purpose, plus a daily quota, and computed the worst-case backend load with every app at its limit (1,380/s = 69% today; 19,800/s = 79.2% at 1M).",
    'You returned 429 with Retry-After, told clients to back off, and kept 429 (one client) apart from overload (503, F32).',
    'You compared a shared counter (+1 ms, Redis calls/s computed) with local ÷ N (free but unfair under uneven traffic) and said what happens when Redis is down.',
  ],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'API gateway', def: DEFS.gateway },
  { term: 'Rate-limit key', def: DEFS.key },
  { term: 'Quota', def: DEFS.quota },
  { term: 'Sliding window log', def: DEFS.log },
  { term: 'Sliding window counter', def: DEFS.counter },
  { term: 'Token bucket', def: DEFS.bucket },
  { term: 'Burst size', def: DEFS.burst },
  { term: 'Leaky bucket', def: DEFS.leaky },
  { term: 'Retry-After', def: DEFS.retry },
  { term: 'Shared counter', def: DEFS.shared },
];
