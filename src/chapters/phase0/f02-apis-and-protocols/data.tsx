import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

const ID = 'f02-apis-and-protocols';

export const SUMMARY =
  'How an app asks a server for things, and how it hears about changes: by asking again, or by being told.';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  api: 'The agreed list of requests a server accepts and what each one returns, like a menu of functions you can call over the network.',
  rest: 'An API style where URLs name things (/matches/42) and HTTP methods (GET, POST, PUT, DELETE) say what to do with them.',
  idempotent: 'Safe to repeat: sending the request twice leaves the server the same as sending it once (PUT the score 2–0 twice).',
  grpc: 'A framework that makes a call to another server look like a local function call, sending compact binary messages over HTTP/2.',
  protobuf: 'The schema language and binary format gRPC uses; both sides agree on numbered fields, so a 33-byte JSON message can shrink to 6 bytes.',
  graphql: 'An API style with one endpoint where the client writes a query naming exactly the fields it wants.',
  shortPoll: 'Asking the server on a fixed timer ("any news?") and getting an answer right away, even if it is empty.',
  longPoll: 'Asking the server, which holds the question until there is news or a timeout, then asking again right after each answer.',
  sse: 'One HTTP response the server keeps open and writes updates into; news flows only from server to client.',
  websocket: 'A connection that starts as HTTP and becomes a two-way pipe where either side can send a message at any time.',
} as const;

type DefKey = keyof typeof DEFS;

/** Inline jargon: dotted underline + tooltip. */
function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const C = ({ children }: { children: ReactNode }) => <code className="font-mono text-xs">{children}</code>;

export const PREREQS: ReactNode[] = [
  <>
    <strong className="font-medium text-zinc-100">F01: How a Request Travels.</strong> You know a request is <C>GET /path</C> answered by
    a status code and a body, and that one round trip costs 50 ms in our toy network.
  </>,
  <>
    You know what a function call with arguments and a return value is: an <T k="api">API</T> is the same idea, but the function runs on
    another computer.
  </>,
  <>
    You have seen JSON: <C>{'{"home": 2, "away": 1}'}</C> is text that a program can turn into a hash map.
  </>,
];

export const ANALOGY: ReactNode = (
  <>
    You are waiting for a parcel. You can call the courier every minute to ask &quot;any news?&quot; (<T k="shortPoll">short polling</T>),
    stay on hold until they have news (<T k="longPoll">long polling</T>), sign up for text-message updates (
    <T k="sse">Server-Sent Events</T>), or get a two-way walkie-talkie with the driver (a <T k="websocket">WebSocket</T>). The analogy
    breaks down on cost: on hold, the courier only keeps one phone line busy for you, but a server keeps one open connection for{' '}
    <em>every</em> watcher at once.
  </>
);

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: (
      <>
        An app and a server must agree on how to ask for things and how to hear about changes. Without a shared shape, every screen
        invents its own URLs, an automatic retry can count a goal twice, and a phone can only learn about news by asking again and again.
      </>
    ),
  },
  {
    label: 'Fix',
    body: (
      <>
        Pick a style for asking: <T k="rest">REST</T> (resources over plain HTTP), <T k="grpc">gRPC</T> (fast typed function calls between
        services) or <T k="graphql">GraphQL</T> (the client chooses the fields). Pick a style for hearing about changes: polling (ask on
        a timer), SSE (server pushes one way) or WebSockets (both sides talk any time).
      </>
    ),
  },
  {
    label: 'When not to use it',
    body: (
      <>
        Don&apos;t hold connections open for data that changes a few times an hour: poll. Don&apos;t add GraphQL or gRPC to a small app
        with three screens: plain REST is easier to cache and debug.
      </>
    ),
  },
];

export const TRACE_TITLE =
  'Toy setup: one phone opens match 42 for 60 s; the score changes 6 times (every 10 s). Round trip 50 ms, one-way 25 ms.';

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Load the match',
    detail: (
      <>
        <C>GET /matches/42</C> returns <C>200 OK</C> with <C>{'{"home":1,"away":0}'}</C>. One round trip, as in F01: 50 ms plus server time.
      </>
    ),
  },
  {
    label: 'Subscribe',
    detail: (
      <>
        The phone sends <C>GET /matches/42/stream</C> (SSE). The server answers but never closes the response: 1 connection is now held
        open.
      </>
    ),
  },
  {
    label: 'Score changes',
    detail: (
      <>
        At t = 10 s the server writes <C>{'data: {"home":2,"away":0}'}</C> into that open response. The phone sent nothing to trigger it.
      </>
    ),
  },
  {
    label: 'Phone updates',
    detail: 'The update arrives 25 ms later (one-way). After 60 s: 6 updates, 0 extra requests, each 25 ms late.',
  },
  {
    label: 'Compare: polling',
    detail:
      'Asking every 2 s instead: 60 / 2 = 30 requests, only 6 carry news, 24 come back empty, and each update waits about 1 s (half the interval) before the next ask.',
  },
];

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: 'REST: resources and verbs',
    definition: (
      <>
        A <T k="rest">REST</T> API names things (resources) with URLs made of nouns and uses HTTP methods as the verbs: <C>GET</C> reads,{' '}
        <C>POST</C> creates, <C>PUT</C> replaces, <C>DELETE</C> removes. An <T k="api">API</T> is the agreed list of these requests a
        server accepts.
      </>
    ),
    example: (
      <>
        <C>GET /matches/42</C> reads match 42. <C>POST /matches/42/goals</C> with <C>{'{"team":"home"}'}</C> adds a goal and returns{' '}
        <C>201 Created</C> (a new thing exists). <C>DELETE /matches/42/goals/7</C> removes goal 7. Four actions, one noun family, no new
        URL per action.
      </>
    ),
    gotcha: (
      <>
        Verbs in the URL (<C>/getMatch?id=42</C>, <C>/deleteGoal</C>) work but throw away what HTTP already knows, such as &quot;
        <C>GET</C> is safe to cache and retry&quot;.
      </>
    ),
  },
  {
    title: 'Idempotent methods and retries',
    definition: (
      <>
        A request is <T k="idempotent">idempotent</T> when sending it twice leaves the server in the same state as sending it once.{' '}
        <C>GET</C>, <C>PUT</C> and <C>DELETE</C> are meant to be; <C>POST</C> is not. <C>GET</C> is also <em>safe</em>: it changes
        nothing at all.
      </>
    ),
    example: (
      <>
        Score is 2&ndash;0. The phone sends <C>POST /matches/42/goals</C>, the reply is lost, the app retries: the server now has 3&ndash;0.
        Sending <C>{'PUT /matches/42/score {"home":2,"away":0}'}</C> twice leaves 2&ndash;0 both times.
      </>
    ),
    gotcha: (
      <>
        Networks lose replies, so clients retry automatically. Idempotency is a promise your server code must keep; a common fix for{' '}
        <C>POST</C> is a unique request id the server remembers and ignores on repeat.
      </>
    ),
  },
  {
    title: 'Pagination with limit and cursor',
    definition: (
      <>
        Returning a long list in pages. <C>limit</C> says how many per page; a <em>cursor</em> says &quot;continue after this item&quot;
        instead of &quot;skip N items&quot; (offset).
      </>
    ),
    example: (
      <>
        95 matches (ids 100 down to 6), <C>limit=20</C>: 5 pages of 20, 20, 20, 20, 15. Page 1 ends at id 81. Then match 101 is added at
        the top. <C>offset=20</C> now returns ids 81..62, so 81 appears twice. <C>cursor=81</C> returns 80..61: no duplicate.
      </>
    ),
    gotcha: (
      <>
        Offset paging also gets slower deep in the list (the database still walks past every skipped row). Cursors can&apos;t jump
        straight to &quot;page 4&quot;.
      </>
    ),
  },
  {
    title: 'RPC and gRPC',
    definition: (
      <>
        RPC (remote procedure call) makes a request look like calling a function: <C>GetScore(match_id=42)</C>. <T k="grpc">gRPC</T> is a
        popular RPC framework where both sides share a schema written in <T k="protobuf">Protocol Buffers</T>, and messages travel as
        compact binary.
      </>
    ),
    example: (
      <>
        The JSON <C>{'{"match_id":42,"home":2,"away":1}'}</C> is 33 bytes. The same message in Protocol Buffers is 6 bytes (3 fields x
        1-byte tag + 1-byte value). At 1,000 calls/s that is 33 KB/s vs 6 KB/s.
      </>
    ),
    gotcha: (
      <>
        gRPC needs HTTP/2 (a newer HTTP that carries many requests at once on one connection), and browsers cannot call it directly; you
        need a proxy (gRPC-Web). Binary is not human-readable when debugging. It shines between your own services.
      </>
    ),
  },
  {
    title: 'GraphQL: the client picks the fields',
    definition: (
      <>
        <T k="graphql">GraphQL</T> exposes one endpoint (<C>POST /graphql</C>); the client sends a query naming exactly the fields it
        wants, possibly across several related things.
      </>
    ),
    example: (
      <>
        Over-fetching: REST <C>GET /matches/42</C> returns 2,000 bytes (lineups, referee, venue) but the phone needs only the score; the
        GraphQL reply <C>{'{"data":{"match":{"home":2,"away":1}}}'}</C> is 38 bytes. Under-fetching: a scoreboard needs the match, 2 team
        names and the venue: REST takes 4 requests (2 round trips, 100 ms, since team ids come from the first reply); GraphQL takes 1
        request (1 round trip, 50 ms).
      </>
    ),
    gotcha: (
      <>
        The work moves to the server: each field needs code to fetch it, which can fire many small database queries (see F04). Every
        query is a <C>POST</C> to the same URL, so ordinary HTTP caching by URL no longer helps.
      </>
    ),
  },
  {
    title: 'Short polling vs long polling',
    definition: (
      <>
        <T k="shortPoll">Short polling</T>: the client asks on a fixed timer and the server answers at once, news or not.{' '}
        <T k="longPoll">Long polling</T>: the server holds the request open until there is news (or a timeout, say 30 s), then answers;
        the client immediately asks again.
      </>
    ),
    example: (
      <>
        60 s, 6 updates. Short poll every 2 s: 30 requests, 6 with news, 24 empty (80% wasted), each update seen on average 1 s + 25 ms =
        1,025 ms late. Long poll: 6 requests, 0 empty, each update seen 25 ms late.
      </>
    ),
    gotcha: (
      <>
        Halving the short-poll interval doubles requests but only halves the wait. Long polling still needs a new request after every
        answer, and in a quiet minute (1 update) half its answers are empty 30 s timeouts.
      </>
    ),
  },
  {
    title: 'Server-Sent Events (SSE)',
    definition: (
      <>
        <T k="sse">Server-Sent Events</T>: the client makes one ordinary HTTP request and the server keeps the response open, writing a
        text line each time there is news. One way only: server to client.
      </>
    ),
    example: (
      <>
        6 score changes in 60 s = 6 <C>data:</C> lines on 1 connection, 0 extra requests, each 25 ms late. If the connection drops, the
        browser reconnects by itself and sends the id of the last event it saw, so the server can resend what was missed.
      </>
    ),
    gotcha: (
      <>
        The phone cannot talk back on the same stream; sending a &quot;cheer&quot; needs a separate <C>POST</C>. On HTTP/1.1 a browser
        allows only about 6 connections per site (indicative), and each open SSE tab uses one.
      </>
    ),
  },
  {
    title: 'WebSockets',
    definition: (
      <>
        A <T k="websocket">WebSocket</T> starts as an HTTP request asking to &quot;upgrade&quot;, then becomes a two-way pipe: either
        side may send a message at any moment until someone closes it.
      </>
    ),
    example: (
      <>
        During the match the server pushes 6 score updates and the phone sends 20 cheers, all on 1 connection: 26 messages, 0 new
        requests. With REST + SSE you would need the stream plus 20 separate <C>POST</C>s.
      </>
    ),
    gotcha: (
      <>
        After the upgrade it is no longer request/response HTTP, so HTTP caches and many debugging tools can&apos;t see inside. You must
        build reconnecting and &quot;what did I miss?&quot; yourself, and every open socket is memory held on the server even when
        silent.
      </>
    ),
  },
];

export const MYTHS: { myth: string; truth: string }[] = [
  {
    myth: 'WebSockets are always best for anything live.',
    truth:
      'For a one-way feed, SSE gives the same freshness over plain HTTP with automatic reconnect; for data that changes every few minutes, polling is simpler and holds no connections.',
  },
  {
    myth: 'Polling faster makes the app real-time for free.',
    truth:
      'Polling every 1 s instead of 2 s doubles requests (30 to 60 per minute per phone) but only cuts the average wait from about 1 s to 0.5 s, and most extra answers are empty.',
  },
  {
    myth: 'GraphQL is faster than REST.',
    truth:
      'It saves the client bytes and round trips, but the server does more work per query and caching gets harder; a well-shaped REST endpoint can be just as fast.',
  },
  {
    myth: 'If a request fails, just retry it.',
    truth:
      'Only idempotent requests are safe to repeat; retrying a POST that actually succeeded creates a duplicate (a 2–0 score becomes 3–0).',
  },
];

// ---- Play ----

export const PLAY_DEFAULTS: SimInput = { mode: 'short', interval: 2, updatesPerMin: 6, clients: 1 };

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'One phone, one match', input: { mode: 'short', interval: 2, updatesPerMin: 6, clients: 1 } },
  { name: 'Campus refresh storm', input: { mode: 'short', interval: 1, updatesPerMin: 6, clients: 10000 } },
  { name: 'Campus on SSE', input: { mode: 'sse', interval: 2, updatesPerMin: 6, clients: 10000 } },
];

export const MISSIONS: string[] = [
  'Load One phone, one match, raise Poll interval from 2 s to 10 s: requests drop 30 → 6/min and waste 80% → 0% (6 polls, 6 updates), but staleness climbs 1,025 → 5,025 ms.',
  'Load Campus refresh storm, switch Mode to Long poll: requests fall 600,000 → 60,000/min, load 500% → 50%, waste 90% → 0%, staleness 525 → 25 ms, while connections held jump 0 → 10,000.',
  'Load Campus on SSE, switch Mode to WebSocket: every number stays the same (60,000 pushes/min, 25 ms, 10,000 connections) because this feed only flows one way; WebSocket only pays off when phones also send.',
];

// ---- Compare & Bridge ----

export const RULE_OF_THUMB: string[] = [
  'Default to REST with JSON for browser and public APIs; use gRPC between your own services and GraphQL when many screens need differently shaped data.',
  'Rare updates or seconds of delay are fine: poll. Frequent one-way updates: SSE. Both sides talk: WebSocket.',
  'Before choosing, compute requests per minute (N x 60 / interval) against connections held (N).',
];

export const TOOLS_NOTE = 'Indicative; from memory, not verified against sources.';

export const TOOLS: { tool: string; kind: string; good: string; watch: string }[] = [
  {
    tool: 'OpenAPI / Swagger (oss)',
    kind: 'A standard file format describing a REST API, plus tools that read it',
    good: 'Generating docs, client code and request validation from one file',
    watch: 'The file drifts from the real server unless it is generated or tested in CI',
  },
  {
    tool: 'gRPC + Protocol Buffers (oss)',
    kind: 'RPC framework with a shared binary schema',
    good: 'Small, typed, fast calls between backend services; code generation in many languages',
    watch: 'Needs HTTP/2; browsers need a gRPC-Web proxy; binary is hard to eyeball',
  },
  {
    tool: 'Apollo GraphQL (oss/commercial)',
    kind: 'GraphQL server and client libraries',
    good: 'Letting each screen ask for exactly the fields it needs in one request',
    watch: 'Expensive queries and harder caching; you must limit query depth and cost',
  },
  {
    tool: 'Socket.IO (oss)',
    kind: 'Library for real-time messaging over WebSockets with fallbacks',
    good: 'Rooms, automatic reconnect, falls back to long polling if WebSockets are blocked',
    watch: "Uses its own protocol: a plain WebSocket client can't talk to it",
  },
  {
    tool: 'Browser EventSource (built in)',
    kind: "The browser's SSE client",
    good: 'One-way live feeds with automatic reconnect and last-event id in a few lines',
    watch: "One-way only; counts against the browser's per-site connection limit on HTTP/1.1",
  },
  {
    tool: 'Postman (commercial, free tier)',
    kind: 'App for sending and saving API requests',
    good: 'Trying endpoints by hand, sharing request collections, simple test scripts',
    watch: 'Easy to test only the happy path; it does not prove retries are idempotent',
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-08-chat-system',
  translations: [
    { intuition: 'Keep a line open so the server can speak first', mastery: 'Long-lived connection on a gateway (WebSocket / SSE); connections are state' },
    { intuition: 'Send each new score to everyone watching', mastery: 'Fan-out to online connections' },
    { intuition: 'Show who is watching right now', mastery: 'Presence, an N² broadcast in big channels' },
    { intuition: 'The phone reconnects and asks what it missed', mastery: 'Resume from a cursor; per-channel sequence numbers' },
    { intuition: 'Everyone reconnects at once after a restart', mastery: 'Reconnect storm; connection admission' },
    { intuition: 'A retried send must not post twice', mastery: 'Idempotent send with a client message id (dedupe)' },
  ],
  changes: [
    "One server can't hold every connection, so a fleet of gateways each holds tens to hundreds of thousands (indicative), and a crash or deploy drops all of them at once.",
    "One update to a big audience becomes millions of pushes, and the system must route each one to whichever gateway holds that watcher's connection.",
    'Phones drop and return constantly, so every message carries a sequence number and clients resume from a cursor instead of trusting the open connection.',
  ],
};

// ---- Practice & Glossary ----

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${ID}-q1`,
    kind: 'scenario',
    question: (
      <>
        A scorekeeper&apos;s app records a goal with <C>POST /matches/42/goals</C>. On bad Wi-Fi the reply is lost and the app retries
        automatically; the scoreboard shows 3&ndash;0 when the real score is 2&ndash;0. What is the best fix?
      </>
    ),
    options: [
      { id: 'a', text: <>Change the request to <C>GET /matches/42/goals?add=home</C> so it is safe to retry.</> },
      { id: 'b', text: 'Make the write idempotent: the app sends a unique request id with the goal, and the server ignores a repeat of an id it has already applied.', correct: true },
      { id: 'c', text: 'Turn off retries completely.' },
      { id: 'd', text: 'Send goals over a WebSocket instead of HTTP.' },
    ],
    hint: 'The retry is fine; the problem is that doing the same thing twice changes the result twice.',
    explanation: (
      <>
        B keeps retries (needed on lossy networks) while making a repeat harmless. A is wrong: <C>GET</C> must not change data, and
        caches or link previews may call it unexpectedly. C trades a duplicate for a lost goal whenever a request really did fail. D
        changes the pipe, not the problem: a resent WebSocket message is also applied twice unless it carries an id.
      </>
    ),
  },
  {
    id: `${ID}-q2`,
    kind: 'scenario',
    question: (
      <>
        A phone scoreboard needs only the score plus the two team names. Today it calls <C>GET /matches/42</C> (2,000 bytes, mostly
        lineups), then <C>GET /teams/7</C> and <C>GET /teams/9</C>. Which change fixes both the wasted bytes and the extra requests in
        one step?
      </>
    ),
    options: [
      { id: 'a', text: <>Add <C>limit</C> and <C>cursor</C> parameters to <C>/matches</C>.</> },
      { id: 'b', text: "Call the backend with gRPC directly from the phone's browser." },
      { id: 'c', text: 'Switch the screen to long polling.' },
      { id: 'd', text: <>One GraphQL query asking for <C>match(id: 42) {'{ home away homeTeam { name } awayTeam { name } }'}</C>.</>, correct: true },
    ],
    hint: 'The problem is the shape of the data: too much in one reply, too little to avoid more requests.',
    explanation:
      "D fixes over-fetching (only named fields come back, tens of bytes) and under-fetching (1 request instead of 3). A is pagination, which splits long lists; this is one item. B makes messages smaller, but browsers can't call gRPC without a proxy and it still needs 3 calls. C changes how fresh the data is, not its shape.",
  },
  {
    id: `${ID}-q3`,
    kind: 'scenario',
    question:
      '300 screens around campus show free library seats. The count changes about every 5 minutes, and being 30 s late is fine. Which approach is simplest and good enough?',
    options: [
      { id: 'a', text: 'Short poll every 30 s.', correct: true },
      { id: 'b', text: 'A WebSocket per screen so screens can also send data.' },
      { id: 'c', text: 'Short poll every 1 s.' },
      { id: 'd', text: "gRPC streaming straight from each screen's browser." },
    ],
    hint: 'Work out requests per second, and ask whether anything has to flow from the screen to the server.',
    explanation:
      'A: 300 x 2 = 600 requests/min = 10/s, trivial for one server; average delay 15 s, worst 30 s, within the goal, and no connections held. B holds 300 connections and adds two-way machinery nobody uses. C sends 18,000 requests/min (300/s) to cut a delay nobody needed cut, and about 99% of answers are empty. D needs HTTP/2 and a gRPC-Web proxy in browsers: far more moving parts.',
  },
  {
    id: `${ID}-q4`,
    kind: 'scenario',
    question:
      'At half-time, 2,000 fans join a live quiz: the host sends a question to every phone, each phone sends an answer within 10 s, and the host shows a live tally. You want one connection per phone that carries both questions and answers. Which fits?',
    options: [
      { id: 'a', text: 'Server-Sent Events.' },
      { id: 'b', text: 'WebSocket.', correct: true },
      { id: 'c', text: 'Long polling.' },
      { id: 'd', text: 'Short polling every 5 s.' },
    ],
    hint: 'Which option lets both sides send whenever they want on the same connection?',
    explanation: (
      <>
        B is a two-way pipe: questions go out and answers come back on one connection. A only flows server&rarr;phone, so answers need
        separate <C>POST</C>s. C delivers questions quickly but every answer, and every re-ask after an answer, is a new request. D
        leaves each question about 2.5 s late on average (half of 5 s) out of a 10 s window, and still needs separate requests for
        answers.
      </>
    ),
  },
];

export const DESIGN = {
  id: `${ID}-design`,
  prompt: (
    <>
      Design live scores for <strong className="font-medium text-zinc-100">&quot;IntraLeague&quot;</strong>, a campus intramural sports
      app with 10,000 registered students. On finals Saturday, 2,000 phones are watching at peak, spread over 8 matches at once; each
      match produces about 3 updates per minute (scores, fouls, clock). Fans should see an update within 2 s on average. You have one
      small server (indicative: about 2,000 requests or pushes per second and 20,000 open connections). Choose how phones load data and
      how they hear about changes, and show the numbers.
    </>
  ),
  requirements: [
    '10,000 registered students; 2,000 phones watching at peak',
    '8 matches at once, about 3 updates per minute each',
    'Average update delay within 2 s',
    'One small server: about 2,000 requests or pushes per second, 20,000 open connections (indicative)',
  ],
  walkthrough: [
    'Loading data (REST). GET /matches?status=live&limit=20 lists live matches (8 fit on one page; a cursor handles longer days). GET /matches/42 loads one match. Writes by scorekeepers use PUT or POST with a request id so retries are idempotent.',
    'Each phone watches one match: 3 updates per minute per phone.',
    'Short poll every 2 s: 2,000 x 60/2 = 60,000 requests/min = 1,000/s → 50% of the server. Wasted: (30 − 3)/30 = 90%. Average staleness 1 s + 25 ms: meets 2 s. Every 1 s instead: 2,000/s = 100%, saturated.',
    'Long poll: 2,000 x 3 = 6,000 requests/min = 100/s → 5%; 2,000 connections held; staleness about 25 ms; 0% waste (gaps are 20 s, under the 30 s timeout).',
    'SSE: 0 requests after connecting; 6,000 pushes/min = 100/s → 5%; 2,000 connections = 10% of budget; staleness about 25 ms; browser EventSource reconnects by itself and sends its last event id so the server can resend missed updates.',
    'WebSocket: same numbers as SSE, but nothing flows phone→server here, so it adds custom reconnect and catch-up logic for no gain.',
    'Choice: SSE. Stress check, all 10,000 students watching: SSE = 10,000 connections (50% of budget) and 30,000 pushes/min = 500/s (25%); 2 s short polling would be 10,000 x 30 = 300,000 requests/min = 5,000/s (250%, saturated).',
    "Fallback and watch. If a campus network cuts long-lived streams, fall back to long polling. Watch open connections against the budget, pushes per second, and the time from a scorekeeper's write to a phone receiving it.",
  ] as string[],
  rubric: [
    'You used REST for loading and a separate choice for live updates, and said why.',
    'You computed requests per second for polling and connections held for push, at peak and at 10,000.',
    'You compared staleness against the stated 2 s goal with a number, not "real-time".',
    'You said why WebSocket is unnecessary for a one-way feed, and named a fallback.',
    'You made scorekeeper writes safe to retry.',
  ],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'API', def: DEFS.api },
  { term: 'REST', def: DEFS.rest },
  { term: 'Idempotent', def: DEFS.idempotent },
  { term: 'gRPC', def: DEFS.grpc },
  { term: 'Protocol Buffers', def: DEFS.protobuf },
  { term: 'GraphQL', def: DEFS.graphql },
  { term: 'Short polling', def: DEFS.shortPoll },
  { term: 'Long polling', def: DEFS.longPoll },
  { term: 'Server-Sent Events (SSE)', def: DEFS.sse },
  { term: 'WebSocket', def: DEFS.websocket },
];
