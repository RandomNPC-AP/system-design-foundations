import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

const ID = 'f03-scaling-and-load-balancers';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  lb: 'The front door that receives every request and forwards each one to one of several servers.',
  capacity: 'The most requests per second (rps) a server can finish (100 rps in our toy setup).',
  utilisation: 'How much of its capacity a server is using: load ÷ capacity (80 of 100 rps = 80%).',
  vertical: 'Handling more load by replacing a server with a bigger one.',
  horizontal: 'Handling more load by adding more servers behind a load balancer.',
  spof: 'One part whose failure takes the whole system down (one server, or one load balancer).',
  nplus1:
    "Running one more server than peak needs, so losing any one still leaves enough capacity. Unrelated to F04's \"N+1 query problem\".",
  stateless: 'A server that keeps no user data in its own memory between requests, so any server can answer any request.',
  sticky: 'A load-balancer setting that always sends the same user to the same server.',
  health: 'A regular "are you OK?" request from the load balancer; enough misses in a row and the server gets no traffic.',
} as const;

type DefKey = keyof typeof DEFS;

function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const code = (s: string) => <code className="font-mono text-xs">{s}</code>;

export const PREREQS: ReactNode[] = [
  <>You know from F01 that a request reaches a program at an IP address and port, and the server sends back an HTTP response.</>,
  <>You know a program&apos;s variables live in RAM and vanish when the process restarts.</>,
  <>You can compute a percentage (80 of 100 = 80%) and round a division up (240 / 100 = 2.4, rounded up = 3).</>,
];

export const ANALOGY: ReactNode = (
  <>
    A supermarket with one very fast cashier can only scan so quickly; opening more lanes lets more shoppers through at once, and a
    greeter at the front sends each shopper to the shortest lane. If your loyalty stamps are kept in one cashier&apos;s drawer, you must
    queue at that lane every time, and if that cashier goes home your stamps are gone; a central desk that every till can reach fixes
    both. The analogy breaks down because a real greeter handles thousands of shoppers a second and cannot see the lanes; it guesses from
    counters it keeps.
  </>
);

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: (
      <>
        One server can finish only so many requests per second. When more arrive, it slows down and then fails some, and if that one
        server crashes, everyone is offline.
      </>
    ),
  },
  {
    label: 'Fix',
    body: (
      <>
        First buy a bigger server (<T k="vertical">vertical scaling</T>). When that hits a price or size ceiling, run several identical
        servers (<T k="horizontal">horizontal scaling</T>) behind a <T k="lb">load balancer</T> that spreads requests and skips broken
        servers. Keep user data such as carts out of server memory so any server can answer any request.
      </>
    ),
  },
  {
    label: 'When not to use it',
    body: (
      <>
        If one modest server runs below about half its capacity and a few minutes of downtime is acceptable (a class project, an internal
        tool), one box is simpler. Adding servers also won&apos;t fix a slow database: they all wait on the same thing.
      </>
    ),
  },
];

export const TRACE_TITLE =
  'Toy setup: servers A, B, C behind one load balancer using round robin; C crashed a minute ago; a student\'s request is the 7th the balancer has seen (counting from 0). The cart lives in a shared session store.';

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Reach the balancer',
    detail: <>{code('POST /cart/add')} arrives at the load balancer&apos;s one public address. The student never learns there are 3 servers.</>,
  },
  {
    label: 'Skip the broken one',
    detail: (
      <>
        C failed 3 <T k="health">health checks</T> in a row (one every 5 s), so the pool is just A and B: 2 servers.
      </>
    ),
  },
  {
    label: 'Pick a server',
    detail: <>Round robin: request number 7, {code('7 mod 2 = 1')}, so the second server in the pool, B, gets it.</>,
  },
  {
    label: 'Do the work, statelessly',
    detail: <>B holds no cart in its own memory. It reads session {code('s-42')} from the shared store (2 books), adds a third, writes it back: 3 books.</>,
  },
  {
    label: 'Next click, other server',
    detail: <>Request 8: {code('8 mod 2 = 0')}, so A answers. A reads {code('s-42')} from the same store and shows 3 books. The cart survived switching servers.</>,
  },
];

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: 'Capacity and utilisation',
    definition: (
      <>
        <T k="capacity">Capacity</T> is the most requests per second (rps) a server can finish. <T k="utilisation">Utilisation</T> is how
        much of it you use: {code('load ÷ capacity')}. Headroom is what&apos;s left: {code('capacity − load')}.
      </>
    ),
    example: <>Capacity 100 rps, load 80 rps: utilisation 80 / 100 = 80%, headroom 20 rps. At 120 rps: 120%, and 120 − 100 = 20 rps cannot be served.</>,
    gotcha: <>A server at 95% is not &quot;fine with 5% spare&quot;. Near 100% every request waits longer; F08 shows why with numbers.</>,
  },
  {
    title: 'Vertical scaling (scale up)',
    definition: <>Replace your server with a bigger one: more CPU cores, more RAM.</>,
    example: <>Doubling the box (4 → 8 cores) takes you from 100 rps to at most 200 rps. In practice a bit less, say 180, because some work does not split across cores (indicative).</>,
    gotcha: (
      <>
        There is a largest box you can buy, the price grows faster than the capacity near the top (indicative), resizing usually needs a
        restart, and it is still <strong className="font-medium text-zinc-100">one</strong> machine: if it dies, you&apos;re down.
      </>
    ),
  },
  {
    title: 'Horizontal scaling (scale out)',
    definition: <>Run several identical servers and put a load balancer in front to spread requests over them.</>,
    example: <>3 servers × 100 rps = 300 rps of capacity. 240 rps arrives; round robin gives each 240 / 3 = 80 rps, 80% utilisation.</>,
    gotcha: (
      <>
        The load balancer is now the single front door, so it must be a redundant pair (one active, one standby that takes over the same
        address), or you&apos;ve just moved the <T k="spof">single point of failure</T>. Servers must also be interchangeable (see card 5).
      </>
    ),
  },
  {
    title: 'Headroom and N+1',
    definition: (
      <>
        <T k="nplus1">N+1</T> means: the number of servers you need for peak (N), plus one spare, so losing any one server still leaves
        enough. (Not to be confused with the &quot;N+1 query problem&quot; in F04, which is about database queries.)
      </>
    ),
    example: (
      <>
        240 rps, 100 rps per server, aim for ≤ 80% busy: N = ⌈240 / 80⌉ = 3, so run 4. Healthy: 60 rps each (60%). Lose one: 240 / 3 = 80
        each (80%), nothing dropped. With only 3: lose one, 240 / 2 = 120 each, 20 over per server,{' '}
        <strong className="font-medium text-zinc-100">40 rps dropped</strong>.
      </>
    ),
    gotcha: <>Planned work also spends the spare. If you update servers one at a time during peak and another crashes, 4 servers become 2: 120 rps each again.</>,
  },
  {
    title: 'Stateless servers and sessions',
    definition: (
      <>
        A <T k="stateless">stateless server</T> keeps nothing about you in its own memory between requests; your session (login, cart)
        lives in a shared session store that every server can reach, found by a session id in your cookie.
      </>
    ),
    example: (
      <>
        The lost-cart bug. Request 1 goes to A, which puts a book in a cart held in A&apos;s RAM. Round robin sends request 2 to B, whose
        RAM has no cart: the student sees 0 items. With the cart under {code('s-42')} in the shared store, A, B or C all read 1 item.
      </>
    ),
    gotcha: (
      <>
        <T k="sticky">Sticky sessions</T> (always send a user to the same server) hide the bug instead of fixing it. Users are uneven, so
        load is too (2:1:1 at 240 rps is 120 / 60 / 60, and the busy one drops 20 rps), and when that server dies its carts die with it.
      </>
    ),
  },
  {
    title: 'Round robin and weighted round robin',
    definition: (
      <>
        Round robin hands requests to servers in turn: request {code('k')} goes to server {code('k mod n')}. Weighted round robin gives
        bigger servers proportionally more turns.
      </>
    ),
    example: (
      <>
        3 servers, requests 0 to 5 go to A, B, C, A, B, C. Weighted: capacities 200 / 100 / 100 with weights 2 : 1 : 1, so A gets 2 of every
        4 requests; at 240 rps that is 120 / 60 / 60, every server at 60%.
      </>
    ),
    gotcha: <>Round robin counts requests, not work. If one server slows to half speed (50 rps), it still gets 80 of 240 rps: 160% busy while the others sit at 80%.</>,
  },
  {
    title: 'Least connections',
    definition: <>Send each new request to the server with the fewest requests in progress: the shortest checkout line.</>,
    example: (
      <>
        In progress right now: A 5, B 2, C 3, so the next request goes to B. If A is half speed, its requests finish slower, its line stays
        longer, and it gets fewer new ones. At 240 rps over capacities 50 / 100 / 100 it settles near 48 / 96 / 96 (in proportion to
        capacity), all at 96%.
      </>
    ),
    gotcha: <>A server that fails instantly (returns an error in 1 ms) always has an empty line, so least connections sends it <em>more</em> traffic. Health checks must catch it.</>,
  },
  {
    title: 'Health checks',
    definition: (
      <>
        The load balancer asks every server &quot;are you OK?&quot; every few seconds; after a set number of misses in a row it stops
        sending it traffic, and after some passes it lets it back in.
      </>
    ),
    example: (
      <>
        Check every 5 s, mark down after 3 misses: up to 5 × 3 = 15 s to notice a crash. At 80 rps to that server, that is 80 × 15 = 1,200
        failed requests. Every 2 s × 3 misses: 6 s, 480 requests.
      </>
    ),
    gotcha: (
      <>
        What you check matters. A layer-4 check only opens a TCP connection (&quot;is the port open?&quot;) and passes while the app returns{' '}
        {code('500')}s; a layer-7 check sends {code('GET /health')} and expects {code('200')}. Checking too aggressively (every 1 s, 1
        miss) throws healthy servers out on a single hiccup.
      </>
    ),
  },
];

export const MYTHS: { myth: string; truth: string }[] = [
  {
    myth: 'Just buy a bigger server; that scales forever.',
    truth: 'There is a largest box, its price grows faster than its capacity near the top (indicative), and it is still one machine that can fail.',
  },
  {
    myth: 'Twice the servers means twice the capacity, automatically.',
    truth: 'Only if servers are stateless and the load balancer spreads evenly. Sticky sessions at 2:1:1 drop 20 of 240 rps while two servers sit at 60%.',
  },
  {
    myth: '80% busy means 20% of the money is wasted.',
    truth: 'That 20% is what absorbs a spike or a lost server. Four servers at 60% is exactly what lets three run at 80% after one dies.',
  },
  {
    myth: "The load balancer can't go down.",
    truth: 'It is software on machines like any other. Run it as a redundant pair, or use a managed one that does that for you.',
  },
];

export const CONCEPT =
  'A load balancer sends traffic down to 1 to 6 servers. Each bar fills to utilisation (track = 0 to 200%, dashed line = 100%). The failure always hits server 1. The sandbox shows the state after health checks removed a down server.';

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'Calm day', input: { load: 240, servers: 3, algorithm: 'rr', failure: 'none' } },
  { name: 'One server down', input: { load: 240, servers: 3, algorithm: 'rr', failure: 'down' } },
  { name: 'Slow server', input: { load: 240, servers: 3, algorithm: 'rr', failure: 'slow' } },
];

export const MISSIONS: string[] = [
  'Load One server down, then raise Servers from 3 to 4: the survivors go from 120 to 240 / 3 = 80 rps each and Dropped falls from 40 to 0 rps; that\'s N+1.',
  'Load Slow server, then switch Algorithm to Least connections: loads go from 80 / 80 / 80 to 48 / 96 / 96, Dropped falls from 30 to 0 and the busiest server from 160% to 96%.',
  'Load Calm day, then switch Algorithm to Sticky: loads go from 80 / 80 / 80 to 120 / 60 / 60 and Dropped rises from 0 to 20 rps, even though total capacity is unchanged.',
];

export const MISSIONS_FOOTNOTE =
  'Bonus: 240 rps, 4 servers, no failure gives 60 each (60%) and +60 rps (N+1 OK) of spare.';

export const RULE_OF_THUMB: string[] = [
  'Scale up until it hurts (price, size ceiling, or a box you can\'t afford to lose), then scale out behind a redundant load balancer.',
  'Make servers stateless with sessions in a shared store, and size the fleet so it stays ≤ 80% busy with one server gone (N+1).',
  'Prefer least connections when servers or requests differ, avoid sticky sessions, and health-check over HTTP every few seconds.',
];

export const TOOLS_NOTE = 'Indicative; written from memory, not checked against vendor docs.';

export const TOOLS: { tool: string; kind: string; good: string; watch: string }[] = [
  {
    tool: 'AWS Elastic Load Balancing: ALB / NLB (aws)',
    kind: 'Managed load balancers: ALB reads HTTP (layer 7), NLB forwards TCP/UDP connections (layer 4)',
    good: 'Redundancy and health checks handled for you; ALB routes by path or host',
    watch: 'Default health-check interval and threshold can take tens of seconds to mark a server down; tune them',
  },
  {
    tool: 'HAProxy (oss)',
    kind: 'Fast software load balancer and proxy',
    good: 'Many algorithms (round robin, least connections, weights), detailed per-server stats',
    watch: 'You run it yourself, so you must also run the redundant pair (e.g. a floating IP with keepalived)',
  },
  {
    tool: 'Envoy (oss)',
    kind: 'Programmable proxy used as an edge or sidecar load balancer',
    good: 'Load-aware algorithms, active and passive health checks, rich metrics',
    watch: 'Large configuration surface; usually driven by a control plane rather than by hand',
  },
  {
    tool: 'Kubernetes Service (oss)',
    kind: 'Built-in way to give a set of pods one stable address',
    good: 'Spreading traffic over pods with zero extra setup; drops pods that fail readiness checks',
    watch: 'Spreads connections, not requests: long-lived connections (HTTP/2, gRPC) can pin to one pod',
  },
  {
    tool: 'Google Cloud Load Balancing (gcp)',
    kind: 'Managed load balancing, including one global address in front of many regions',
    good: 'Global front door, managed health checks and autoscaled backends',
    watch: 'Many separate pieces to configure (forwarding rule, backend service, health check)',
  },
  {
    tool: 'AWS Auto Scaling groups (aws)',
    kind: 'Keeps a fleet at a target size and adds or removes servers by a metric or schedule',
    good: 'Replacing dead servers automatically; scheduled scale-up before a known peak',
    watch: 'New servers take minutes to start, so it cannot rescue a one-minute spike; keep N+1 headroom anyway',
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-23-overload-control',
  translations: [
    { intuition: 'More requests arrive than the servers can finish', mastery: 'Offered load vs. capacity; goodput (useful responses) vs. throughput' },
    { intuition: 'A server near 100% gets slow', mastery: 'Saturation; USE method (utilisation, saturation, errors)' },
    { intuition: 'Send the shopper to the shortest line', mastery: 'Load-aware balancing (least connections) and its blind spots' },
    { intuition: 'Keep one spare server so a crash doesn\'t drop requests', mastery: 'N+1 headroom; capacity planning for a lost zone' },
    { intuition: 'The balancer asks each server if it\'s OK', mastery: 'Health checks; SLI measured at the load balancer' },
    { intuition: 'Requests over capacity are thrown away', mastery: 'Load shedding by criticality (taught in F32)' },
  ],
  changes: [
    'Capacity is lost a data-centre zone at a time (a third of your servers at once), so "N+1 servers" becomes "survive losing a whole zone".',
    'Servers fail by getting slow rather than dying, so they pass health checks while users time out; you judge health by what users experience at the load balancer.',
    'Autoscaling adds servers in minutes but overload builds in seconds, so you need headroom plus a plan to drop low-priority work in between.',
  ],
};

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${ID}-q1`,
    kind: 'scenario',
    question: 'Your bookshop app moved from 1 server to 3 behind a round-robin load balancer. Now students say their carts randomly empty between clicks. What is the most likely cause?',
    options: [
      { id: 'a', text: 'The load balancer is too slow and drops part of each request.' },
      { id: 'b', text: 'Each server keeps carts in its own memory, so the next click lands on a server that has never seen the cart.', correct: true },
      { id: 'c', text: 'The database lost data when the new servers were added.' },
      { id: 'd', text: 'The servers are too small; bigger servers would fix it.' },
    ],
    hint: 'Round robin sends consecutive clicks to different servers. Where does the cart live?',
    explanation: (
      <>
        B: with in-memory sessions, a cart exists only on the server that created it, and round robin sends the next request elsewhere. A
        is wrong: a load balancer forwards whole requests; it doesn&apos;t drop pieces. C is wrong: nothing points at the database, and
        the symptom tracks which server answers. D is wrong: bigger servers still each keep their own memory; the fix is a shared session
        store, not size.
      </>
    ),
  },
  {
    id: `${ID}-q2`,
    kind: 'scenario',
    question: 'You run 4 servers, each able to finish 100 rps, behind round robin. Peak traffic is 330 rps. One server crashes and health checks remove it. At peak, how much traffic is dropped?',
    options: [
      { id: 'a', text: 'None: 4 × 100 = 400 rps of capacity covers 330.' },
      { id: 'b', text: '30 rps.', correct: true },
      { id: 'c', text: '110 rps.' },
      { id: 'd', text: 'All 330 rps: an overloaded fleet serves nothing.' },
    ],
    hint: 'Divide 330 rps over the servers that are left, then compare with 100.',
    explanation: (
      <>
        B: 330 / 3 = 110 rps each, 10 over capacity on each of 3 servers = 30 rps dropped. A uses the capacity before the crash (now 300,
        not 400). C confuses one server&apos;s load (110) with what is dropped. D is wrong because overload here is partial: each server
        still finishes 100 rps, 300 in total.
      </>
    ),
  },
  {
    id: `${ID}-q3`,
    kind: 'scenario',
    question: 'The load balancer health-checks every 10 s and marks a server down after 3 misses in a row. A server crashes right after passing a check. About how long does the balancer keep sending it traffic?',
    options: [
      { id: 'a', text: 'About 3 s.' },
      { id: 'b', text: 'About 10 s.' },
      { id: 'c', text: 'About 30 s.', correct: true },
      { id: 'd', text: 'None: the balancer notices the crash instantly.' },
    ],
    hint: 'Count how many checks must fail and how far apart they are.',
    explanation: (
      <>
        C: misses at 10 s, 20 s and 30 s, so 10 × 3 = 30 s; at 90 rps to that server that is 90 × 30 = 2,700 failed requests. A confuses
        the miss count with seconds. B counts only one miss. D is wrong: the balancer only learns about a crash from failed checks (or
        failed requests), which take time.
      </>
    ),
  },
  {
    id: `${ID}-q4`,
    kind: 'scenario',
    question: 'Three servers sit behind a load balancer. One has a failing disk and now finishes only 50 rps; the others finish 100. 240 rps arrive. Which algorithm keeps every server under 100%?',
    options: [
      { id: 'a', text: 'Round robin.' },
      { id: 'b', text: 'Sticky sessions with users spread 1 : 1 : 1.' },
      { id: 'c', text: 'Weighted round robin with weights 1 : 1 : 1.' },
      { id: 'd', text: 'Least connections.', correct: true },
    ],
    hint: "Which algorithm notices that one server's line is growing?",
    explanation: (
      <>
        D: the slow server&apos;s requests take longer, so its in-progress count stays high and it gets fewer new ones; it settles near 240
        × 50 / 250 = 48 rps (96%) while the others take 96 rps (96%). A gives everyone 80 rps, so the slow one is at 160%. B pins a third
        of the users, 80 rps, to the slow server: also 160%. C with equal weights is just round robin.
      </>
    ),
  },
];

export const DESIGN = {
  id: `${ID}-design`,
  prompt: (
    <>
      Your university&apos;s course-registration site opens at 09:00 for 10,000 students. In the first minute 60% of them are active, and
      each makes about 10 requests that minute (log in, search, add, confirm). Load tests show one app server finishes{' '}
      <strong className="font-medium text-zinc-100">125 rps</strong> (given; indicative for this app). Size the fleet, pick a
      load-balancing algorithm, decide where sessions live, and set health checks.
    </>
  ),
  requirements: [
    'No dropped requests even if one server dies at 09:00.',
    'Servers ≤ 80% busy after that loss.',
    "A student's half-built schedule must never vanish.",
  ] as string[],
  walkthrough: [
    'Peak load: 10,000 × 60% = 6,000 active students; 6,000 × 10 = 60,000 requests in the minute; 60,000 / 60 = 1,000 rps.',
    'Per-server budget at 80%: 125 × 0.8 = 100 rps. Servers needed: ⌈1,000 / 100⌉ = 10. N+1: run 11.',
    'Check: healthy, 1,000 / 11 = 90.9 rps each (90.9 / 125 = 73%). One lost: 1,000 / 10 = 100 each = 80%. Nothing dropped. Without the spare, 10 servers lose one: 1,000 / 9 = 111 each = 89%, uncomfortably close to the edge.',
    'Why not one big box: it would need 1,000 / 0.8 = 1,250 rps of capacity, and its crash at 09:00 would take the whole registration down.',
    'Sessions: stateless servers; the session (login and the half-built schedule) lives in a shared session store under the session id in the cookie. No sticky sessions: they skew load and lose schedules when a server dies.',
    'Algorithm: least connections, because "search" is much heavier than "add", and a server that slows down then gets fewer requests. Round robin would keep feeding it its equal share.',
    'Health checks: layer-7 GET /health every 2 s, down after 3 misses: 2 × 3 = 6 s to detect. Lost during detection ≈ 90.9 × 6 ≈ 545 requests, versus 90.9 × 30 ≈ 2,727 with a 10 s × 3 setting.',
    "Front door: a managed load balancer (or a self-run pair) so the balancer isn't the single point of failure. Start all 11 servers before 09:00 on a schedule; autoscaling takes minutes and the spike is over in one.",
  ] as string[],
  rubric: [
    'You turned "10,000 students" into rps with arithmetic someone can re-check.',
    'You sized for peak with a utilisation target and one spare, and checked the after-loss number.',
    'You moved sessions out of server memory and said why sticky sessions are not the fix.',
    'You chose an algorithm for a reason tied to uneven requests or uneven servers.',
    'You gave health-check numbers and the detection time they imply, and made the load balancer itself redundant.',
  ] as string[],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'Load balancer', def: DEFS.lb },
  { term: 'Capacity', def: DEFS.capacity },
  { term: 'Utilisation', def: DEFS.utilisation },
  { term: 'Vertical scaling', def: DEFS.vertical },
  { term: 'Horizontal scaling', def: DEFS.horizontal },
  { term: 'Single point of failure', def: DEFS.spof },
  { term: 'N+1 (spare server)', def: DEFS.nplus1 },
  { term: 'Stateless server', def: DEFS.stateless },
  { term: 'Sticky session', def: DEFS.sticky },
  { term: 'Health check', def: DEFS.health },
];
