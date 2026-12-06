import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

const ID = 'f01-internet-request';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  ip: 'The number that identifies a machine on a network, like 192.0.2.10.',
  port: 'The number that picks which program on a machine gets the packet, like 443 for HTTPS.',
  dns: 'The system that turns a name like club.example into an IP address.',
  ttl: 'How long, in seconds, an answer may be reused before asking again (300 s = 5 minutes).',
  rtt: 'The time for a message to reach the other side and for the reply to come back (50 ms in our toy setup).',
  tcp: 'The protocol that delivers data reliably and in order, at the cost of a handshake and waiting for resends.',
  udp: 'The protocol that just sends packets with no handshake, retry, or ordering. Used for live games and video.',
  tls: "The protocol that encrypts a connection and proves the server's identity with a certificate.",
  http: 'The request/response format for asking for pages and data: GET /events returns 200 OK.',
} as const;

type DefKey = keyof typeof DEFS;

/** Inline jargon: dotted underline + tooltip. */
function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

export const PREREQS: ReactNode[] = [
  <>You have used a browser and a URL like <code className="font-mono text-xs">https://club.example/events</code>. No earlier module needed.</>,
  <>You know reading a number from memory takes nanoseconds, but waiting for another computer takes milliseconds. RAM vs. disk intuition is enough.</>,
  <>You know a function call has arguments and a return value; a request is the same idea across a network.</>,
];

export const ANALOGY: ReactNode = (
  <>
    Mailing a letter to a friend you only know by name. First you look up their street address in a phone book, then you knock to confirm
    someone is home, then you agree on a secret code so the postman can&apos;t read it, then you hand over the letter. The analogy breaks
    down because every step here is a separate message that has to cross the wire and come back, not a one-time chore.
  </>
);

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: (
      <>
        Your laptop and a server are strangers on a network of millions of machines. Humans use names, but the network only moves packets
        between numbers. Packets can also be lost, reordered, or read by anyone along the way.
      </>
    ),
  },
  {
    label: 'Fix',
    body: (
      <>
        Layers, each solving one problem: <T k="dns">DNS</T> turns a name into an address, an <T k="ip">IP address</T> says where to
        deliver, <T k="tcp">TCP</T> makes delivery reliable and ordered, <T k="tls">TLS</T> makes it private, and <T k="http">HTTP</T> says
        what you want.
      </>
    ),
  },
  {
    label: 'When not to use it',
    body: (
      <>
        Skip TCP when late data is worthless (live video frames, game positions); use <T k="udp">UDP</T>. Skip a fresh connection per
        request: reuse one.
      </>
    ),
  },
];

export const TRACE_TITLE = 'One HTTPS request, toy setup: round trip 50 ms, server work 20 ms, TLS 1.3, nothing cached';

export const TRACE_STEPS: TraceStep[] = [
  { label: 'Name to number', detail: 'Ask DNS for club.example, get 192.0.2.10. One round trip: 50 ms.' },
  { label: 'Connect', detail: 'TCP handshake: SYN, SYN-ACK, ACK. Data can flow after one round trip: 50 ms.' },
  { label: 'Make it private', detail: 'TLS 1.3 agrees a key and proves the server owns the name. One round trip: 50 ms.' },
  { label: 'Ask and answer', detail: 'GET /events, then 20 ms of server work, then 200 OK. 50 + 20 = 70 ms.' },
  { label: 'Click again', detail: 'Steps 1 to 3 are skipped (name cached, connection open). Only 70 ms instead of 220 ms.' },
];

export const TRACE_TOTAL: ReactNode = (
  <>
    First visit: 50 + 50 + 50 + 70 = <span className="font-mono tabular-nums text-sky-400">220 ms</span>. Second click:{' '}
    <span className="font-mono tabular-nums text-emerald-400">70 ms</span>.
  </>
);

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: 'IP address and port',
    definition: (
      <>
        An <T k="ip">IP address</T> is the number that identifies a machine on a network; a <T k="port">port</T> is the number that
        identifies which program on that machine should get the packet.
      </>
    ),
    example: (
      <>
        <code className="font-mono text-xs">192.0.2.10:443</code> is machine 192.0.2.10, program listening on port 443 (the usual HTTPS
        port). 10 apps on one server need 10 different ports.
      </>
    ),
    gotcha: <>An IP address names a network position, not a physical box. Your phone&apos;s address changes when you move from Wi-Fi to mobile data.</>,
  },
  {
    title: 'DNS lookup',
    definition: <>The phone book of the internet: it maps a name to one or more IP addresses.</>,
    example: (
      <>
        <code className="font-mono text-xs">club.example</code> has an answer valid for a <T k="ttl">TTL</T> of 300 s. Your laptop reuses
        it for 5 minutes, so 60 page loads in 5 minutes cost 1 lookup, not 60.
      </>
    ),
    gotcha: <>A long TTL makes lookups cheap but changes slow: if you move the server, some users keep going to the old address until their cached answer expires.</>,
  },
  {
    title: 'TCP handshake',
    definition: <><T k="tcp">TCP</T> makes a network behave like a reliable, ordered pipe; its handshake agrees both sides are ready before data flows.</>,
    example: (
      <>
        Send 3 chunks A, B, C. If B is lost, TCP notices the gap, asks for B again, and delivers A, B, C in order. The handshake costs 1{' '}
        <T k="rtt">round trip</T> = 50 ms in our toy setup.
      </>
    ),
    gotcha: <>&quot;Reliable&quot; means retried, not instant. One lost packet makes everything behind it wait (a typical first retransmission timer is around 1 s, indicative).</>,
  },
  {
    title: 'TLS handshake',
    definition: <><T k="tls">TLS</T> encrypts the connection and proves, using a certificate, that you are talking to the real owner of the name.</>,
    example: (
      <>
        TLS 1.3 needs 1 round trip (50 ms); TLS 1.2 needs 2 (100 ms). Over TCP, the first HTTPS request on TLS 1.3 waits 1 + 1 = 2 round
        trips before it is even sent.
      </>
    ),
    gotcha: <>Encrypted is not the same as trustworthy. A scam site can have a perfectly valid certificate for its own name.</>,
  },
  {
    title: 'HTTP request and response',
    definition: <><T k="http">HTTP</T> is the agreed format for asking for something (method + path) and getting an answer (status code + body).</>,
    example: (
      <>
        <code className="font-mono text-xs">GET /events</code> returns <code className="font-mono text-xs">200 OK</code> plus the page;{' '}
        <code className="font-mono text-xs">GET /nope</code> returns <code className="font-mono text-xs">404 Not Found</code>; a crash on
        the server returns <code className="font-mono text-xs">500</code>.
      </>
    ),
    gotcha: <>Status codes describe the request, not whether the user is happy. A 200 can still carry an error message in the body.</>,
  },
  {
    title: 'UDP',
    definition: <><T k="udp">UDP</T> is a bare-bones alternative to TCP: you send a packet and hope; there is no handshake, no retry, no ordering.</>,
    example: (
      <>
        A game sends your position 60 times a second. If packet 41 is lost, packet 42 (16 ms later) makes it irrelevant, so waiting for a
        resend would be worse.
      </>
    ),
    gotcha: <>&quot;No guarantees&quot; means the application must handle loss itself if it cares. DNS also uses UDP: if no answer arrives, the client asks again.</>,
  },
  {
    title: 'Connection reuse (keep-alive)',
    definition: <>Keeping the same TCP + TLS connection open and sending several requests over it.</>,
    example: (
      <>
        A page needs 10 files. New connection each time, one after another: 10 x (50 + 50 + 70) = 1,700 ms. One reused connection: 50 +
        50 + 10 x 70 = 800 ms.
      </>
    ),
    gotcha: <>An open connection holds memory on the server for as long as it stays open; thousands of idle users cost something.</>,
  },
];

export const MYTHS: { myth: string; truth: string }[] = [
  { myth: 'The internet finds a site by its name.', truth: 'The network only moves packets between IP addresses; names are translated once by DNS before the first packet.' },
  { myth: 'HTTPS means the site is safe.', truth: 'It means the connection is private and the server owns that name. It says nothing about whether the owner is honest.' },
  { myth: 'UDP is just a worse TCP.', truth: 'UDP trades guarantees for speed. For live video or game state it is the better choice because a late packet is useless.' },
  { myth: 'Faster internet (more bandwidth) fixes slow small pages.', truth: 'A small page is dominated by round trips (latency), not by how many megabits per second fit on the wire.' },
];

// ---- Play ----

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'Cold first visit', input: { rtt: 50, loss: 0, dnsCached: false, connection: 'new12' } },
  { name: 'Warm repeat visit', input: { rtt: 50, loss: 0, dnsCached: true, connection: 'reused' } },
  { name: 'Bad mobile network', input: { rtt: 200, loss: 5, dnsCached: false, connection: 'new13' } },
];

export const MISSIONS: string[] = [
  'Load Cold first visit, then switch Connection to New, TLS 1.3. Total drops from 270 ms to 220 ms: TLS 1.3 needs one round trip instead of two.',
  'Load Warm repeat visit, then raise Round-trip time to 200 ms. Total goes from 70 ms to 220 ms: even with no setup, every remaining round trip pays the full distance.',
  'Reset, then raise Packet loss to 10%. Total jumps from 220 ms to 620 ms: each of the 4 round trips risks a roughly 1 s retransmission wait (4 x 0.10 x 1000 = 400 ms expected).',
];

// ---- Compare & Bridge ----

export const RULE_OF_THUMB: string[] = [
  'Count round trips before optimising anything else: DNS, TCP, TLS and the request are each one or more.',
  'Reuse connections and cache DNS; use TCP unless late data is worthless, then use UDP.',
  "Measure first: open the browser's Network tab and read the timing breakdown for one real request.",
];

export const TOOLS_NOTE = 'Indicative; written from memory, not checked against vendor docs.';

export const TOOLS: { tool: string; kind: string; good: string; watch: string }[] = [
  { tool: 'Amazon Route 53 (aws)', kind: 'Managed authoritative DNS', good: 'Health-checked failover records, tight AWS integration', watch: 'Cached answers keep serving the old IP until the TTL ends' },
  { tool: 'Cloudflare (commercial edge)', kind: 'DNS plus CDN and TLS termination at edge locations', good: 'Terminates TLS close to users, cutting handshake distance', watch: 'You now trust a third party with your traffic path' },
  { tool: 'nginx (oss)', kind: 'Web server and reverse proxy', good: 'TLS termination, keep-alive connections, static files', watch: 'Mis-set keep-alive timeouts hold too many idle connections' },
  { tool: "Let's Encrypt (oss)", kind: 'Free certificate authority', good: 'Automated, short-lived TLS certificates', watch: 'Certificates expire (90 days); renewal must be automated' },
  { tool: 'dig (oss)', kind: 'Command-line DNS query tool', good: 'Seeing the exact answer, TTL and which resolver replied', watch: 'Shows what your resolver says, not what every user sees' },
  { tool: 'Browser DevTools Network tab', kind: 'Built-in request timing viewer', good: 'Splitting a request into DNS, connect, TLS, wait, download', watch: 'Timings include your own machine and network, not only the server' },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-11-object-storage-cdn',
  translations: [
    { intuition: 'The phone book answer stays valid for 5 minutes', mastery: 'DNS TTL; GeoDNS failover window' },
    { intuition: 'Several servers answer to the same number', mastery: 'Anycast (BGP withdrawal vs GeoDNS)' },
    { intuition: 'A nearby copy answers instead of the far server', mastery: 'CDN edge hit ratio; origin offload' },
    { intuition: 'Keep the connection open instead of redialing', mastery: 'Connection reuse; per-connection state' },
    { intuition: 'A server that is up but not answering well', mastery: 'Gray failure; stale-if-error' },
  ],
  changes: [
    'One name maps to many machines in many regions, so DNS answers differ by user and caches disagree about where to go.',
    'Handshake cost is paid by millions of clients at once, so it moves to edge locations near users and connection state becomes a capacity limit.',
    'Failures are partial (one region, one network path), so "is it up?" becomes "who can reach it, and how fast?".',
  ],
};

// ---- Practice & Glossary ----

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${ID}-q1`,
    kind: 'scenario',
    question: <>A student types <code className="font-mono text-xs">club.example</code> and the laptop knows nothing else. Before any page data can be requested, what must happen first?</>,
    options: [
      { id: 'a', text: 'The browser opens a TLS connection to club.example.' },
      { id: 'b', text: 'DNS turns club.example into an IP address.', correct: true },
      { id: 'c', text: 'The server sends the HTML page.' },
      { id: 'd', text: 'The laptop sends an HTTP GET.' },
    ],
    hint: 'Packets travel between numbers, not names.',
    explanation: 'Only IP addresses are routable, so the name must be resolved first (B). TLS (A) and HTTP (D) need an address to connect to, and the server (C) cannot send a page nobody has asked for.',
  },
  {
    id: `${ID}-q2`,
    kind: 'scenario',
    question: <>A multiplayer game sends each player&apos;s position 60 times per second. A packet carrying position 41 is lost. What is the best transport choice?</>,
    options: [
      { id: 'a', text: 'TCP, so position 41 is always delivered in order.' },
      { id: 'b', text: 'TCP with a longer timeout.' },
      { id: 'c', text: 'UDP, because position 42 arrives 16 ms later and makes 41 useless.', correct: true },
      { id: 'd', text: 'HTTP polling every second.' },
    ],
    hint: 'Ask whether the lost data is still worth anything by the time a resend would arrive.',
    explanation: 'UDP (C) skips waiting for a resend of data that is already stale. TCP (A, B) would hold back newer positions until the old one is recovered. Polling once a second (D) is far too slow for 60 updates per second.',
  },
  {
    id: `${ID}-q3`,
    kind: 'scenario',
    question: <>On café Wi-Fi someone captures all your traffic to <code className="font-mono text-xs">https://club.example</code>. What does TLS protect you from here?</>,
    options: [
      { id: 'a', text: 'They can read your password in the request.' },
      { id: 'b', text: 'They can still see the content of the page you load.' },
      { id: 'c', text: 'They cannot read the request or response contents, and the certificate shows you reached the real club.example.', correct: true },
      { id: 'd', text: 'They cannot tell that you contacted club.example at all.' },
    ],
    hint: 'TLS protects the content of the conversation and checks who you are talking to.',
    explanation: 'C is right: content is encrypted and the server proves ownership of the name. A and B are false because encryption hides them. D is false: the destination IP address, and usually the name, are still visible to a network observer.',
  },
  {
    id: `${ID}-q4`,
    kind: 'scenario',
    question: 'The round trip to the server is 100 ms. Nothing is cached, you use TLS 1.3, and the server takes 0 ms. How long until the first response byte arrives?',
    options: [
      { id: 'a', text: '100 ms' },
      { id: 'b', text: '200 ms' },
      { id: 'c', text: '300 ms' },
      { id: 'd', text: '400 ms', correct: true },
    ],
    hint: 'Count DNS, TCP, TLS, then the request itself.',
    explanation: 'DNS 1 + TCP 1 + TLS 1.3 1 + HTTP 1 = 4 round trips x 100 ms = 400 ms (D). A counts only the HTTP exchange, B stops after TCP, C forgets one of the four steps.',
  },
];

export const DESIGN = {
  id: `${ID}-design`,
  prompt: (
    <>
      <strong className="font-medium text-zinc-100">ClubHub</strong>, a school clubs site with 10,000 students. About 20% are online at
      lunch, each loading one page per minute; a page needs 10 requests. Students are on campus Wi-Fi with a 30 ms round trip. Say what
      happens on the first load, what you do to keep later loads fast, and what you would watch.
    </>
  ),
  requirements: ['HTTPS only', 'First load under 300 ms of network time', 'One small server is acceptable'],
  walkthrough: [
    'Load estimate: 10,000 x 20% = 2,000 users; 2,000 pages/min / 60 = about 33 pages/s; x 10 requests = about 330 requests/s (indicative; one small server handles this for small pages).',
    'First load, nothing cached, TLS 1.3: DNS 1 + TCP 1 + TLS 1 + HTTP 1 = 4 round trips x 30 ms = 120 ms plus server time. It meets the 300 ms goal.',
    'If the server only offered TLS 1.2: 5 round trips = 150 ms. Turn on TLS 1.3.',
    'Later loads: keep-alive reuses the connection, so each request costs 1 round trip = 30 ms instead of 120 ms. Set the DNS TTL to 300 s so each student looks the name up once per 5 minutes.',
    'Ten files one after another over one reused connection: 10 x (30 + server time). Browsers open several connections or multiplex requests to overlap them; check in DevTools rather than assuming.',
    'Watch: time to first byte in the Network tab, the TLS certificate expiry date (automate renewal), and the open-connection count on the server against its limit.',
  ] as string[],
  rubric: [
    'You counted round trips, not just "fast internet".',
    'You named at least two things to reuse or cache (connection, DNS answer).',
    'You tied each claim to a number you can recompute.',
    'You said what you would measure before changing anything.',
  ],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'IP address', def: DEFS.ip },
  { term: 'Port', def: DEFS.port },
  { term: 'DNS', def: DEFS.dns },
  { term: 'TTL', def: DEFS.ttl },
  { term: 'Round trip (RTT)', def: DEFS.rtt },
  { term: 'TCP', def: DEFS.tcp },
  { term: 'UDP', def: DEFS.udp },
  { term: 'TLS', def: DEFS.tls },
  { term: 'HTTP', def: DEFS.http },
];
