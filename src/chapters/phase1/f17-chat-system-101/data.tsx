import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  chatServer:
    "A server whose main job is holding many phones' open connections (WebSockets) and passing messages to and from them; each online phone is connected to exactly one.",
  registry:
    'A shared lookup table from user to the chat server holding their open connection (Ben → CS3), updated when a phone connects or disconnects; no entry means the user is offline.',
  history:
    'The stored, numbered list of every message in one conversation or group, kept on disk; phones read from it, and it is written once per message no matter how many members there are.',
  seq: "A number the server gives each message in a conversation, 1, 2, 3, … in the order it stores them; everyone sorts that conversation by it, whatever the phones' clocks say.",
  clientId:
    'An id the phone makes when you tap send (a-1042) and repeats on every retry, so the server can spot a resend and store the message only once.',
  ack: 'A short reply meaning "I got it": the server acks the sender once the message is stored, and the recipient\'s phone acks the server once the message is on the phone.',
  status:
    'What the sender sees about one message: sent ✓ (stored on the server), delivered ✓✓ (the recipient\'s phone acked it), read (the recipient opened the conversation past it).',
  sync: 'When a phone reconnects, it sends the last sequence number it has for each conversation and gets every newer message back, so nothing missed while offline is lost.',
  presence:
    'Showing whether a contact is online now, or when they were last seen, based on whether their phone is still sending heartbeats.',
  heartbeat:
    'A tiny "still here" message a phone sends every H seconds over its connection; after a set number of missed heartbeats the user is marked offline.',
} as const;

type DefKey = keyof typeof DEFS;

function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const code = (s: string) => <code className="font-mono text-xs">{s}</code>;
const b = (s: ReactNode) => <strong className="font-medium text-zinc-100">{s}</strong>;

export const SUMMARY =
  "Follow one message from Ana's phone to Ben's: an open connection to a chat server, a registry that says which server Ben is on, a numbered history stored before the ✓, sync for phones that were offline, and the heartbeats behind \"online\".";

export const PREREQS: ReactNode[] = [
  'From F02: a WebSocket is one connection that stays open, so the server can send to the phone at any moment without the phone asking; every open socket costs the server memory, even when silent.',
  'From F16: every machine\'s clock is a little off, so two events closer together than the skew can sort in the wrong order; a counter carried with the conversation fixes that.',
  'From F13 and F15: a cursor asks "give me what\'s after X" so new items never shift the answer, and a push notification reaches a phone whose app is closed, through Apple\'s or Google\'s service.',
];

export const TOY_NOTE: ReactNode = (
  <>
    All latencies, per-server connection counts, store capacities, message rates and sizes in this chapter are {b('indicative')} toy constants, chosen
    so the arithmetic is easy to check by hand. Real chat systems vary widely.
  </>
);

export const ANALOGY: ReactNode =
  "An old telephone exchange has several operators, each with a switchboard, and every caller is plugged into exactly one board; a big wall chart shows which operator each person is plugged into, so an operator holding a note for Ben looks him up and passes it to the right board. If Ben isn't plugged in, the note goes into his pigeonhole, numbered, and he collects every note after the last one he read when he comes back. A small light on each board shows who is on the line, and it only goes dark when the operator notices the caller has stopped answering. The analogy breaks down on scale: an operator handles a few lines, but one chat server holds tens of thousands of open connections (indicative).";

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: "Ana sends \"Lunch at 1?\" and expects Ben's phone to show it within a fraction of a second. Asking the server every few seconds (F02) is slow and wasteful, Ana and Ben are usually connected to different servers, Ben's phone may be off, and phone clocks disagree, so messages can't be ordered by when the phone says they were sent.",
  },
  {
    label: 'Fix',
    body: 'Every online phone keeps one open connection to some chat server. A registry records which server each user is on, so server 1 can pass a message to server 3. Every message is stored and numbered in its conversation\'s history before Ana sees ✓; phones that were offline ask for "everything after number 17".',
  },
  {
    label: 'When not to use it',
    body: 'A class forum where replies can wait a minute is fine with ordinary requests and polling. Open connections, registries and presence are worth it when people expect replies in under a second.',
  },
];

export const TOY_CAPTION =
  'Toy setup: a campus chat app runs 3 chat servers, CS1, CS2 and CS3, in one data center.';

export const TOY_TABLE: { person: string; phone: string; server: string }[] = [
  { person: 'Ana', phone: 'online', server: 'CS1' },
  { person: 'Ben', phone: 'online', server: 'CS3' },
  { person: 'Chen', phone: 'online', server: 'CS2' },
  { person: 'Dev, Eli', phone: 'offline (app closed)', server: 'none' },
];

export const TOY_BULLETS: ReactNode[] = [
  <>
    Conversation {code('c42')} (Ana and Ben) has messages with sequence numbers {b('1 … 17')}; Ben&apos;s phone has seen all 17.
  </>,
  <>
    Group {code('g7')} (&quot;Study group&quot;: Ana, Ben, Chen, Dev, Eli: {b('5')} members) has messages {b('1 … 40')}.
  </>,
  <>
    Toy timings (indicative, the same 25 ms one-way phone delay as F02): phone &harr; chat server {b('25 ms')} each way, append to the history{' '}
    {b('5 ms')}, registry lookup {b('1 ms')}, chat server &rarr; chat server {b('2 ms')}.
  </>,
];

export const TRACE_TITLE = 'Toy setup: Ana (on CS1) sends "Lunch at 1?" in conversation c42; Ben is on CS3.';

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Ana taps send',
    detail: (
      <>
        Her phone gives the message a client message id {code('a-1042')} and sends it over its open WebSocket to CS1: arrives after {b('25 ms')}.
      </>
    ),
  },
  {
    label: 'Store, then ✓',
    detail: (
      <>
        CS1 appends it to {code('c42')}&apos;s history as seq {b('18')} (the last was 17): {b('5 ms')}. Only then does it reply &quot;stored as 18&quot;;
        Ana sees {b('✓')} at 25 + 5 + 25 = {b('55 ms')}.
      </>
    ),
  },
  {
    label: 'Find Ben',
    detail: (
      <>
        CS1 asks the registry where Ben is: {code('Ben → CS3')}, {b('1 ms')}. It passes the message to CS3: {b('2 ms')}.
      </>
    ),
  },
  {
    label: "Ben's phone",
    detail: (
      <>
        CS3 writes it down Ben&apos;s WebSocket: it arrives at 25 + 5 + 1 + 2 + 25 = {b('58 ms')}. His phone acks &quot;got 18&quot;, which travels back
        25 + 2 + 25 = 52 ms: Ana sees {b('✓✓')} at {b('110 ms')}.
      </>
    ),
  },
  {
    label: 'If Ben were offline',
    detail: (
      <>
        No registry entry: seq 18 just waits in the history, and a push notification goes out (F15). When Ben reconnects, his phone asks &quot;
        {code('c42')} after 17&quot; and gets message 18 in {b('1')} request.
      </>
    ),
  },
];

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: '1. One open line per phone',
    definition: (
      <>
        A <T k="chatServer">chat server</T> holds open connections: every online phone keeps one WebSocket (F02) to exactly one chat server, picked by a
        load balancer (F03) when it connects. The server can then send to that phone at any moment.
      </>
    ),
    example: (
      <>
        9 online students, 3 servers: {b('3')} connections each. If an idle connection costs about 10 KB of memory (indicative), 50,000 connections on one
        server use 50,000 &times; 10 KB = {b('500 MB')} before a single message is sent.
      </>
    ),
    gotcha:
      "Unlike F03's stateless web servers, a chat server is not interchangeable: it holds these phones' connections. When it crashes, all of its users are cut off at once and all reconnect within seconds, a reconnect storm that M08 treats in depth.",
  },
  {
    title: '2. The connection registry: who is on which server',
    definition: (
      <>
        A <T k="registry">connection registry</T> is a shared table, user &rarr; chat server, kept in a fast store (a cache-like key-value store, F12).
        A phone connecting writes its entry; disconnecting deletes it. To deliver, the sender&apos;s server looks up the recipient and passes the message
        to that server.
      </>
    ),
    example: (
      <>
        Ana &rarr; CS1, Ben &rarr; CS3, Chen &rarr; CS2. Users land on servers at random, so the recipient is on the same server as the sender 1 time in
        3: 2 &divide; 3 = {b('66.7%')} of deliveries need a hop to another server. With 10 servers it is 9 &divide; 10 = {b('90%')}. In general:
        (servers &minus; 1) &divide; servers.
      </>
    ),
    gotcha:
      "Entries go stale. If Ben's phone reconnects to CS2 but the old Ben → CS3 entry is read first, CS3 finds no Ben. That's survivable only because the message was stored first (card 3): Ben's phone picks it up on its next sync.",
  },
  {
    title: '3. Store first, then ✓',
    definition: (
      <>
        Every conversation has a <T k="history">conversation history</T>: every message, in order, on disk. The chat server appends the message there{' '}
        <em>before</em> replying to the sender, so &#10003; means &quot;safely stored&quot;.
      </>
    ),
    example: (
      <>
        {code('c42')} holds messages 1&ndash;17; &quot;Lunch at 1?&quot; becomes {b('18')}: 1 append, 5 ms, then &#10003;. At 200 B per stored message
        (text + ids + timestamps, indicative), 10,000 users &times; 40 messages a day = 400,000 messages &times; 200 B = {b('80 MB/day')},{' '}
        {b('29.2 GB/year')} (&times; 3 copies with F09 replication).
      </>
    ),
    gotcha: (
      <>
        If Ana&apos;s &#10003; is lost in a tunnel, her phone resends. Without care that stores the message twice. So the phone stamps each message with a{' '}
        <T k="clientId">client message id</T> when you tap send, and the server, seeing {code('a-1042')} already stored as 18, just answers
        &quot;stored as 18&quot; again: the send becomes idempotent (F02).
      </>
    ),
  },
  {
    title: '4. Order with a per-conversation sequence number',
    definition: (
      <>
        A <T k="seq">sequence number</T> (seq) is handed out by the server, one counter per conversation, in the order messages are stored. Every phone
        sorts the conversation by seq, never by the phone&apos;s own clock (F16).
      </>
    ),
    example: (
      <>
        Ana&apos;s phone clock is {b('2 minutes fast')}. She asks &quot;Lunch?&quot; at true 12:00:00 (her phone stamps 12:02:00); Ben answers
        &quot;Sure&quot; at true 12:00:30 (stamped 12:00:30). Sorted by phone time, the answer comes {b('first')}. Sorted by seq: &quot;Lunch?&quot;{' '}
        {b('18')}, &quot;Sure&quot; {b('19')}: correct.
      </>
    ),
    gotcha:
      "One counter per conversation, not one for the whole app: a single global counter would be one bottleneck for every message (F16's auto-increment). And two messages sent in the same instant get whichever order the server stored them in; that's fine, because everyone sees the same order.",
  },
  {
    title: '5. Acks: "I got it"',
    definition: (
      <>
        An <T k="ack">ack</T> is a short &quot;I got it&quot; reply. Two acks drive the ticks: the server acks Ana when the message is stored; Ben&apos;s
        phone acks when the message is actually on his phone, and that ack is passed back to Ana&apos;s server.
      </>
    ),
    example: (
      <>
        Ana &#10003; at {b('55 ms')} (step 2), &#10003;&#10003; at {b('110 ms')} (step 4). If Ben&apos;s phone never acks, Ana&apos;s stays at &#10003;
        and nothing is lost: the message is in the history.
      </>
    ),
    gotcha:
      "CS3 writing the bytes into Ben's connection is not delivery: his phone may have just entered a tunnel and the bytes are lost on the way. Only the phone's own ack counts, and a missed message is fetched on the next sync (card 7).",
  },
  {
    title: '6. Sent ✓, delivered ✓✓, read',
    definition: (
      <>
        The <T k="status">delivery status</T> is what the sender sees: sent &#10003; (stored), delivered &#10003;&#10003; (recipient&apos;s phone acked),
        read (recipient opened the chat past that message). Unlike F15&apos;s delivery receipt, which comes from Apple or Google about a push, these come
        from your own app.
      </>
    ),
    example: (
      <>
        Ben opens {code('c42')} with messages 18&ndash;29 unread: his phone sends {b('one')} &quot;read up to 29&quot; (a watermark), not 12 separate
        receipts, and Ana&apos;s 12 messages all turn &quot;read&quot;. In group {code('g7')}, Ana&apos;s message is &#10003;&#10003; only when all{' '}
        {b('4')} other members&apos; phones have acked it.
      </>
    ),
    gotcha:
      'Statuses only move forward: a late "delivered 18" arriving after "read up to 29" must not turn 18 back from read to delivered. Keeping "highest seq delivered" and "highest seq read" per member makes that automatic.',
  },
  {
    title: '7. Offline: wait in the history, then sync',
    definition: (
      <>
        When the registry has no entry for Ben, nothing is sent to him: the message just stays in the history, and the notification service sends him a
        push (F15) as a hint. <T k="sync">Offline sync</T>: when he reconnects, his phone sends the last seq it has per conversation (&quot;
        {code('c42')} after 17&quot;) and gets everything newer, the cursor idea from F13.
      </>
    ),
    example: (
      <>
        Ben is offline for 3 h; 4 messages (18&ndash;21) arrive in {code('c42')} and 8 (41&ndash;48) in {code('g7')}. On reconnect: {b('1')} sync request
        listing 2 cursors, {b('12')} messages back, 12 &times; 200 B = {b('2.4 KB')}. Downloading both histories whole would be (21 + 48) &times; 200 B =
        13.8 KB, and far more for older chats.
      </>
    ),
    gotcha:
      'The push is a hint, not the delivery: pushes can be delayed, merged or dropped by the provider (F15), so the app always syncs from the history. A seq jump also exposes a gap: a phone holding 18 that receives 20 knows 19 is missing and fetches it.',
  },
  {
    title: '8. Presence with heartbeats',
    definition: (
      <>
        <T k="presence">Presence</T> (&quot;online&quot;, &quot;last seen 12:04&quot;) is built from a <T k="heartbeat">heartbeat</T>: a tiny
        &quot;still here&quot; message the phone sends every <b>H</b> seconds over its open connection. After <b>3</b> missed beats the user is marked
        offline, the same idea F09 used to notice a dead leader.
      </>
    ),
    example: (
      <>
        H = 30 s: Ben&apos;s phone dies right after a beat, so he still shows &quot;online&quot; for up to 30 &times; 3 = {b('90 s')}. 10,000 online
        phones &divide; 30 s = {b('333')} heartbeats/s; at H = 5 s, {b('2,000/s')} and a dead phone is noticed within {b('15 s')}. If each phone sends a
        message a minute, 10,000 &divide; 60 = 167 messages/s: at H = 5 s heartbeats are {b('12×')} the messages.
      </>
    ),
    gotcha:
      'A phone that loses signal never says goodbye, so without heartbeats it would show online forever. Too short an H floods the presence store and makes people on shaky networks flicker online/offline; too long leaves dead phones "online". And each status change in a 50-member group is 49 updates to send; big channels are M08\'s problem.',
  },
];

export const MYTHS: { myth: string; truth: ReactNode }[] = [
  {
    myth: 'A group message is copied into every member\'s inbox.',
    truth: (
      <>
        It is stored {b('once')} in the group&apos;s history (1 write) and delivered once per other member: 29 deliveries in a 30-member group. Offline
        members read the same history when they sync; nothing is copied per member.
      </>
    ),
  },
  {
    myth: '✓✓ means Ben read it.',
    truth: (
      <>
        &#10003;&#10003; means his phone acked it: the message is on the phone, maybe in his pocket. &quot;Read&quot; is a separate signal, sent when he
        opens the chat (&quot;read up to 29&quot;).
      </>
    ),
  },
  {
    myth: 'Sort the chat by the time each phone says it sent the message.',
    truth: (
      <>
        Phone clocks can be minutes off (F16): with Ana&apos;s phone 2 minutes fast, Ben&apos;s reply 30 s later sorts above her question. The
        server&apos;s per-conversation sequence number is the order.
      </>
    ),
  },
  {
    myth: 'A shorter heartbeat just makes presence more accurate.',
    truth: (
      <>
        It also multiplies traffic: 600,000 online phones beating every 5 s send {b('120,000')} heartbeats/s, 12&times; the messages and over a
        50,000/s presence store (Play: Nervous presence).
      </>
    ),
  },
];

// ---------------------------------------------------------------- Play

export const CONCEPT =
  "You pick how many users are online at peak, how many open connections one chat server holds, how often phones send heartbeats, and how big a typical conversation is. The sandbox works out how many chat servers you need, how many deliveries must hop between servers, how much heartbeat traffic presence costs and how stale \"online\" can get, how many deliveries happen live vs wait for sync, and how much message storage a day and a year takes.";

export const IDEA =
  'Connections set the number of servers, the registry makes cross-server delivery cheap, storage grows with messages (not group size), and heartbeats trade traffic against how stale "online" can be.';

export const WORKLOAD: string[] = [
  'U users are online at peak (the control). Each one sends 1 message a minute at peak.',
  'For storage, each of those U users sends 40 messages a day, and a stored message is 200 B (text, ids, sequence number, timestamps). One stored copy; real systems keep 3 (F09).',
  'Users land on chat servers at random (the load balancer spreads new connections), so a recipient is on any given server with equal chance.',
  'Each message goes to G − 1 other members. Half of them have the app open (live delivery); the other half get it from the history when they sync, plus a push via F15.',
  'Delivery time to an online recipient: phone → server 25 ms + store 5 ms + registry lookup 1 ms + (cross-server hop 2 ms) + server → phone 25 ms.',
  'Presence: one heartbeat = one update to the presence store, which handles 50,000 updates/s. A user is marked offline after 3 missed heartbeats.',
];

export const WORKLOAD_NOTE =
  'All figures are indicative. Peak sending (1 message a minute per online user) and daily storage (40 messages per user) both use U, so every number derives from the one control.';

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'Campus evening', input: { u: 60_000, k: 50_000, h: 30, g: 2 } },
  { name: 'Nervous presence', input: { u: 600_000, k: 100_000, h: 5, g: 2 } },
  { name: 'Study-group crunch', input: { u: 120_000, k: 10_000, h: 60, g: 30 } },
];

export const PRESET_TABLES: { name: string; rows: [string, string, string][] }[] = [
  {
    name: 'Campus evening (60,000 / 50,000 / 30 s / G 2)',
    rows: [
      ['Chat servers', 'ceil(60,000 ÷ 50,000) = 2; 60,000 ÷ 2', '2 servers · 30,000 connections each'],
      ['Cross-server', '(2 − 1) ÷ 2 = 50%; live 500 × 0.5 = 250/s; 56 + 2 × 0.5', '50.0% · 250/s · avg 57.0 ms'],
      ['Heartbeats', '60,000 ÷ 30 = 2,000/s; ÷ 50,000; 60 ÷ 30 = 2× the 1,000 messages/s', '2,000/s · 4.0% of presence store (ok)'],
      ['Stale "online"', '30 × 3', 'up to 90 s (warn)'],
      ['Deliveries', '60,000 ÷ 60 = 1,000/s; × (2 − 1) = 1,000; × 0.5', '1,000 sent/s → 1,000/s · 500 live · 500 wait for sync'],
      ['Storage', '60,000 × 40 × 200 = 480,000,000 B; × 365 = 175,200,000,000 B', '1,000 writes/s · 480 MB/day · 175.2 GB/year'],
    ],
  },
  {
    name: 'Nervous presence (600,000 / 100,000 / 5 s / G 2)',
    rows: [
      ['Chat servers', 'ceil(600,000 ÷ 100,000) = 6', '6 servers · 100,000 connections each'],
      ['Cross-server', '5 ÷ 6 = 83.3%; live 5,000 × 5/6 = 4,166.7 → 4,167/s; 56 + 2 × 5/6 = 57.67', '83.3% · 4,167/s · avg 57.7 ms'],
      ['Heartbeats', '600,000 ÷ 5 = 120,000/s > 50,000 (240%); 60 ÷ 5 = 12× the 10,000 messages/s', '120,000/s · over capacity (saturated) (bad)'],
      ['Stale "online"', '5 × 3', 'up to 15 s (ok)'],
      ['Deliveries', '600,000 ÷ 60 = 10,000/s; × 1; × 0.5', '10,000 sent/s → 10,000/s · 5,000 live · 5,000 wait for sync'],
      ['Storage', '600,000 × 8,000 = 4,800,000,000 B; × 365 = 1,752,000,000,000 B', '10,000 writes/s · 4.8 GB/day · 1.75 TB/year'],
    ],
  },
  {
    name: 'Study-group crunch (120,000 / 10,000 / 60 s / G 30)',
    rows: [
      ['Chat servers', 'ceil(120,000 ÷ 10,000) = 12', '12 servers · 10,000 connections each'],
      ['Cross-server', '11 ÷ 12 = 91.7%; live 29,000 × 11/12 = 26,583.3 → 26,583/s; 56 + 2 × 11/12 = 57.83', '91.7% · 26,583/s · avg 57.8 ms'],
      ['Heartbeats', '120,000 ÷ 60 = 2,000/s; ÷ 50,000; 60 ÷ 60 = 1× the 2,000 messages/s', '2,000/s · 4.0% of presence store (ok)'],
      ['Stale "online"', '60 × 3', 'up to 180 s (bad)'],
      ['Deliveries', '120,000 ÷ 60 = 2,000/s; × 29 = 58,000; × 0.5 = 29,000', '2,000 sent/s → 58,000/s · 29,000 live · 29,000 wait for sync'],
      ['Storage', '120,000 × 8,000 = 960,000,000 B; × 365 = 350,400,000,000 B', '2,000 writes/s · 960 MB/day · 350.4 GB/year'],
    ],
  },
];

export const DEFAULT_NOTE =
  'Default state (no preset): U 100,000, K 50,000, H 30 s, G 2 gives 2 servers · 50,000 connections each; cross-server 50.0% · 417/s · avg 57.0 ms (live 833.3 × 0.5 = 416.7); heartbeats 100,000 ÷ 30 = 3,333.3 → 3,333/s · 6.7% of presence store; stale up to 90 s; deliveries 100,000 ÷ 60 = 1,666.7 → 1,667 sent/s → 1,667/s · 833 live · 833 wait for sync; storage 100,000 × 8,000 = 800,000,000 B → 1,667 writes/s · 800 MB/day · 292.0 GB/year.';

export const MISSIONS: ReactNode[] = [
  <>
    Load {b('Nervous presence')}: 600,000 phones beating every 5 s send {b('120,000')} heartbeats/s, {b('12×')} the 10,000 messages/s and over the
    presence store&apos;s 50,000/s ({b('saturated')}), all to show &quot;offline&quot; within {b('15 s')}. Switch Heartbeat to <em>30 s</em>:{' '}
    {b('20,000/s (40%)')}, but a dead phone can show &quot;online&quot; for {b('90 s')}. Switch to <em>60 s</em>: {b('10,000/s (20%)')}, the same as
    messages, and up to {b('180 s')} stale. Presence is a trade between traffic and staleness.
  </>,
  <>
    Load {b('Campus evening')}: {b('2')} servers, {b('50.0%')} of live deliveries cross servers, avg {b('57.0 ms')}. Set Connections per server to{' '}
    <em>10,000</em>: {b('6')} servers, {b('83.3%')} cross, avg {b('57.7 ms')}: only 0.7 ms slower. Now raise Online users to 600,000: {b('60')} servers,{' '}
    {b('98.3%')} cross, avg {b('58.0 ms')}. Almost every delivery hops; the registry makes that cheap, so the number that matters is servers, not hops.
  </>,
  <>
    Load {b('Study-group crunch')}: 2,000 messages/s become {b('58,000')} deliveries/s, yet storage stays {b('2,000 writes/s')} and {b('960 MB/day')}.
    Set Group size to 2: deliveries drop to {b('2,000/s')} (29&times; fewer) and storage doesn&apos;t change at all. A group message is stored once and
    delivered once per other member.
  </>,
];

export const MISSION_ARITHMETIC =
  'Mission arithmetic. (1) H 30: 600,000 ÷ 30 = 20,000/s ÷ 50,000 = 40%; stale 30 × 3 = 90 s. H 60: 600,000 ÷ 60 = 10,000/s = 20%; stale 180 s; messages 600,000 ÷ 60 = 10,000/s. (2) K 10,000, U 60,000: ceil(6) = 6 servers; 5 ÷ 6 = 83.3%; 56 + 2 × 5/6 = 57.67 ms; cross 500 × 5/6 = 416.7 → 417/s. U 600,000: 60 servers; 59 ÷ 60 = 98.3%; 56 + 2 × 59/60 = 57.97 → 58.0 ms; cross 5,000 × 59/60 = 4,916.7 → 4,917/s; heartbeats 20,000/s (40%); storage 4.8 GB/day. (3) G 2: 2,000 × 1 = 2,000 deliveries/s; live 1,000, later 1,000; cross 1,000 × 11/12 = 916.7 → 917/s; storage unchanged (2,000 writes/s, 960 MB/day); 58,000 ÷ 2,000 = 29.';

// ---------------------------------------------------------------- Compare & Bridge

export const RULE_OF_THUMB: ReactNode[] = [
  'Size chat servers by open connections (ceil(online ÷ per-server) plus a spare), keep a registry of who is on which server, and expect most deliveries to hop between servers.',
  'Store and number every message in its conversation before the ✓, order by that per-conversation sequence number, and let offline phones sync "everything after seq X"; a push notification is only a hint.',
  'Pick the heartbeat interval with both numbers in front of you: online ÷ H heartbeats per second against H × missed beats of stale "online".',
];

export const TOOLS_NOTE = 'Indicative; from memory, not verified against sources.';

export const TOOLS: { tool: string; kind: ReactNode; good: ReactNode; watch: ReactNode }[] = [
  {
    tool: 'WhatsApp (Erlang, ejabberd-derived servers)',
    kind: 'Mobile chat built on Erlang, which handles huge numbers of lightweight connections; its engineers publicly described about 2 million connections on one tuned server (2012, indicative)',
    good: 'Very high connection counts per machine; store-and-forward delivery with ✓ / ✓✓ / read ticks',
    watch: 'That figure is a heavily tuned machine, not a sizing target; most apps plan for tens of thousands of connections per server',
  },
  {
    tool: 'Discord',
    kind: 'Chat for communities; publicly described moving its message store from MongoDB to Cassandra (2017) and later to ScyllaDB (2023), keyed by channel and time bucket (indicative)',
    good: 'Reading a channel\'s recent messages in one range read; one stored copy per message however many members there are',
    watch: 'Very large servers make presence and fan-out the expensive part; one busy channel can be a hot partition (F10)',
  },
  {
    tool: 'Slack',
    kind: 'Workplace chat; its engineering blog describes gateway servers holding WebSockets and separate channel servers that own channels (indicative)',
    good: 'Channels with many members across many gateways; presence shown only for people on screen',
    watch: 'A lot of moving parts (gateways, channel servers, routing); far more than a 10,000-user app needs',
  },
  {
    tool: 'Socket.IO (oss)',
    kind: 'A WebSocket library with rooms, acks and automatic reconnect; a Redis adapter passes messages between servers',
    good: 'Getting a multi-server chat prototype running quickly; rooms map naturally to conversations',
    watch: "Its own protocol (a plain WebSocket client can't talk to it); the broadcast adapter sends each room message to every server, and it doesn't store history for you",
  },
  {
    tool: 'Redis pub/sub (oss)',
    kind: 'Publish/subscribe inside Redis: each chat server subscribes to a channel (per server or per user) and others publish to it',
    good: 'Fast cross-server routing, often next to a Redis-based registry and presence keys with expiry',
    watch: "Fire-and-forget: a server that isn't listening at that moment never gets the message, so store first and let sync repair gaps",
  },
  {
    tool: 'XMPP (ejabberd) / Matrix (Synapse)',
    kind: 'Open chat protocols with server software; both support federation between organisations',
    good: 'Standard presence, rosters and message history without inventing a protocol',
    watch: "XMPP features live in optional extensions that clients support unevenly; Matrix's room state and federation add storage and complexity (indicative)",
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-08-chat-system',
  translations: [
    { intuition: 'Each phone keeps one line open to some chat server', mastery: 'Stateful gateway fleet holding long-lived connections; connections are state' },
    { intuition: 'The wall chart of who is plugged in where', mastery: 'Session directory / routing a user or channel to the gateway that owns it' },
    {
      intuition: 'Store it, number it, then say ✓',
      mastery: 'Append to a per-channel log with a server-assigned gapless seq; ack after a durable write',
    },
    {
      intuition: 'Ask for everything after 17',
      mastery: 'Per-device cursor (last_seq per channel), gap detection, at-least-once push deduplicated by seq and client_msg_id',
    },
    {
      intuition: 'One "read up to 29" covers them all',
      mastery: 'Delivery and read receipts as watermarks (last_delivered_seq, last_read_seq)',
    },
    {
      intuition: 'The light goes dark after 3 missed beats',
      mastery: 'Presence via heartbeats with a grace period; presence fan-out grows with N² in big channels',
    },
  ],
  changes: [
    'A gateway crash or deploy drops hundreds of thousands of connections at once, and the reconnect storm hits login, sync and presence together, so reconnects are spread out (drain, jitter) and made cheap (resume from a cursor instead of a full reload).',
    'Presence becomes the biggest traffic source in large channels (one change to N members, N members reconnecting is N² updates), so it is shown only for people on screen, debounced, or switched off above a channel size.',
    'Each user has several devices, each with its own cursor and receipts, end-to-end encryption hides message contents from the servers, and the per-channel log is split by time so one busy channel can\'t grow without bound.',
  ],
};

// ---------------------------------------------------------------- Practice & Glossary

const Q = 'f17-chat-system-101-q';

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${Q}1`,
    kind: 'scenario',
    question:
      'To make ✓ appear faster, a campus chat server replies "sent" as soon as a message arrives and writes it to the history afterwards. One evening the server crashes in between: Ana sees ✓ on "Room changed to B12", but Ben never gets it and it isn\'t in the history. What is the best fix?',
    options: [
      {
        id: 'a',
        text: 'A. Append the message to the conversation history first, and reply "sent" only after the write succeeds.',
        correct: true,
      },
      { id: 'b', text: 'B. Add a second chat server so a crash is less likely to hit this message.' },
      { id: 'c', text: "C. Send ✓ only after Ben's phone acks the message." },
      { id: 'd', text: 'D. Also send every message as a push notification, so Ben gets it even if the server crashes.' },
    ],
    hint: 'What should ✓ promise? And what costs only about 5 ms here?',
    explanation: (
      <>
        &#10003; should mean &quot;safely stored&quot;: write first, then ack, and the message survives any crash after &#10003; (A). The append costs
        about 5 ms on a 55 ms round trip, so &#10003; barely slows. B makes crashes rarer per message but still loses whatever is in that gap when one
        happens. C confuses &#10003; with &#10003;&#10003;: if Ben is offline for 3 hours Ana would see no tick at all, and the message still isn&apos;t
        stored anywhere. D adds a second, unreliable path (pushes can be dropped, F15) and still leaves the history without the message, so Ben&apos;s sync
        can&apos;t find it.
      </>
    ),
  },
  {
    id: `${Q}2`,
    kind: 'scenario',
    question:
      "A study-group chat sorts messages by the timestamp each phone attaches when the user taps send. Chen's phone clock is 90 s slow, so his answers sometimes appear above the questions they reply to. What is the best fix?",
    options: [
      { id: 'a', text: 'A. Ask everyone to turn on automatic time on their phones.' },
      {
        id: 'b',
        text: "B. Have the server give each message the next number in that conversation's counter as it stores it, and sort by that number.",
        correct: true,
      },
      { id: 'c', text: 'C. Sort by the time each chat server received the message instead.' },
      { id: 'd', text: 'D. Give every message in the whole app a number from one global counter.' },
    ],
    hint: 'Which option stops depending on any clock, without making every message in the app pass through one place?',
    explanation: (
      <>
        A per-conversation sequence number is assigned where the message is stored, in the order it is stored, so every member sees the same order
        whatever the clocks say (B). A shrinks the error but never removes it (F16: synced clocks still differ), and users can set their clocks by hand.
        C is closer, but members of one group sit on different chat servers whose clocks differ by milliseconds (F16&apos;s skew), so two messages sent
        close together can still swap. D gives a correct order but puts one counter in front of every message of every conversation, a single bottleneck
        (F16&apos;s auto-increment), when order only matters inside each conversation.
      </>
    ),
  },
  {
    id: `${Q}3`,
    kind: 'scenario',
    question:
      'A chat app has 200,000 phones online at peak. Its presence store handles 20,000 updates/s, each heartbeat is one update, and a user is marked offline after 3 missed heartbeats. Product wants a dead phone to stop showing "online" within 2 minutes. Which heartbeat interval fits?',
    options: [
      { id: 'a', text: 'A. Every 5 s.' },
      { id: 'b', text: 'B. Every 30 s.', correct: true },
      { id: 'c', text: 'C. Every 60 s.' },
      { id: 'd', text: 'D. No heartbeats: mark users offline when their connection closes.' },
    ],
    hint: 'Work out heartbeats per second (online ÷ H) and the worst-case stale time (H × 3) for each.',
    explanation: (
      <>
        30 s gives 200,000 &divide; 30 = 6,667 updates/s (33% of the store) and at most 30 &times; 3 = 90 s of stale &quot;online&quot;, inside 2
        minutes (B). 5 s gives 40,000/s, twice what the store handles (though only 15 s stale). 60 s is cheap (3,333/s) but up to 180 s stale, over the
        2-minute goal. D fails on exactly the case that matters: a phone that loses signal or runs out of battery never closes its connection cleanly, so
        the server may not notice for minutes or longer and the user shows &quot;online&quot; all that time.
      </>
    ),
  },
  {
    id: `${Q}4`,
    kind: 'scenario',
    question:
      "Ben's phone was off for 3 hours. Meanwhile 40 messages arrived across 3 of his conversations, and he got push notifications for some of them. He turns the phone on and the app reconnects. What should happen?",
    options: [
      {
        id: 'a',
        text: 'A. The phone sends the last sequence number it has for each conversation, and the server returns every newer message.',
        correct: true,
      },
      {
        id: 'b',
        text: 'B. The server kept a per-user queue of the 40 messages, replays them over the new connection and deletes each one as it writes it to the socket.',
      },
      { id: 'c', text: 'C. Nothing more: the push notifications already carried the messages.' },
      { id: 'd', text: "D. The phone downloads the full history of every conversation and works out what's new." },
    ],
    hint: 'Which option still works if a push was dropped, or if the phone loses signal again halfway through?',
    explanation: (
      <>
        Syncing &quot;everything after seq X&quot; per conversation is one request, returns exactly the 40 missing messages (40 &times; 200 B = 8 KB), and
        can simply be repeated if it&apos;s interrupted, because the history keeps everything (A). B deletes a message as soon as it&apos;s written to the
        socket, but written is not delivered: if the connection drops again mid-replay, those messages are gone. C treats the push as delivery, but pushes
        can be delayed, merged or dropped (F15) and don&apos;t fill in the conversation. D works but wastes data: 3 conversations of 5,000 messages &times;
        200 B = 3 MB to find 8 KB of new messages.
      </>
    ),
  },
];

export const DESIGN: { prompt: ReactNode; numbers: ReactNode; walkthrough: ReactNode[]; rubric: string[] } = {
  prompt: (
    <>
      &quot;CampusChat&quot; is a messaging app for students with {b('10,000')} users today and a plan for {b('1,000,000')} (every campus in the
      country). Conversations are one-to-one chats and study groups. Size the chat servers, the connection registry, the heartbeat interval, and message
      storage per day and per year at both sizes; describe how a message is ordered, what happens when the recipient is offline, and how a returning
      phone catches up. Show the arithmetic.
    </>
  ),
  numbers: (
    <>
      At peak {b('20%')} of users are online. Each user sends {b('40')} messages a day; at peak each online user sends {b('1')} message a minute.{' '}
      {b('70%')} of messages are one-to-one; {b('30%')} are in study groups averaging {b('20')} members. A stored message is {b('200 B')}; keep{' '}
      {b('3')} copies (F09). One chat server holds {b('50,000')} connections comfortably; run servers at &le; {b('70%')}. The presence store handles{' '}
      {b('50,000')} updates/s; offline after {b('3')} missed heartbeats; product wants a dead phone shown offline within {b('2 minutes')}. About half of
      a message&apos;s recipients have the app open. All figures indicative.
    </>
  ),
  walkthrough: [
    <>
      {b('Deliveries per message.')} 0.7 &times; 1 + 0.3 &times; (20 &minus; 1) = 0.7 + 5.7 = {b('6.4')} deliveries per message on average. Storage is
      still {b('1')} write per message.
    </>,
    <>
      {b('Today (10,000 users).')} Peak online 10,000 &times; 0.2 = {b('2,000')}; one server holds that at 4% (2,000 &divide; 50,000), but run {b('2')} so
      a crash doesn&apos;t take everyone offline. Messages 2,000 &divide; 60 = {b('33.3/s')} at peak &rarr; 33.3 &times; 6.4 = {b('213/s')} deliveries.
      Heartbeats at 30 s: 2,000 &divide; 30 = {b('67/s')}. Storage: 10,000 &times; 40 &times; 200 B = {b('80 MB/day')}, {b('29.2 GB/year')}, &times; 3
      copies = {b('87.6 GB/year')}. One small database and one Redis-style store for registry and presence are plenty.
    </>,
    <>
      {b('Chat servers at 1,000,000.')} Peak online {b('200,000')}. At &le; 70%: 50,000 &times; 0.7 = 35,000 per server &rarr; ceil(200,000 &divide;
      35,000) = ceil(5.71) = {b('6')}, plus {b('1')} spare = {b('7')}: about 28,571 each (57%). If one crashes, the other 6 take 33,333 each (67%), still
      under 70%.
    </>,
    <>
      {b('Registry and routing.')} 200,000 entries &times; about 50 B (indicative) = {b('10 MB')}: one in-memory store, with a copy (F09). With 7
      servers, 6 &divide; 7 = {b('85.7%')} of live deliveries hop to another server. Messages 200,000 &divide; 60 = {b('3,333/s')}; deliveries 3,333
      &times; 6.4 = {b('21,333/s')}; live half {b('10,667/s')}, of which 10,667 &times; 6/7 &asymp; {b('9,143/s')} cross servers, each one lookup plus a
      2 ms hop.
    </>,
    <>
      {b('Heartbeat interval.')} H = 5 s: 200,000 &divide; 5 = 40,000/s (80% of the store) for 15 s staleness. H = 30 s: {b('6,667/s (13%)')} and at most
      30 &times; 3 = {b('90 s')} stale, inside 2 minutes. H = 60 s: 3,333/s but 180 s stale, too long. {b('Choose 30 s')}; &quot;last seen&quot; is the
      time of the last heartbeat.
    </>,
    <>
      {b('Storage at 1,000,000.')} 1,000,000 &times; 40 = 40,000,000 messages/day (average 463/s; the 3,333/s peak is about 7&times; that) &times; 200 B
      = {b('8 GB/day')}; &times; 365 = {b('2.92 TB/year')}; &times; 3 copies = {b('8.76 TB/year')}. Split the history by conversation id (F10) so each
      conversation lives in one place and can be read in one range.
    </>,
    <>
      {b('Order.')} The history shard that owns a conversation gives each stored message the next {b('sequence number')} for that conversation; phones
      sort by it, never by their own clocks (F16). The phone&apos;s {b('client message id')} makes a resend after a lost &#10003; come back as the same
      seq instead of a duplicate.
    </>,
    <>
      {b('Offline recipients.')} About half of the deliveries, {b('10,667/s')} at peak, are for phones without the app open: nothing is sent to them; the
      message waits in the history and the notification service (F15) sends a push, one per conversation rather than one per message, so a busy group
      doesn&apos;t buzz a phone 30 times.
    </>,
    <>
      {b('Catching up.')} Each phone stores the last seq it has per conversation. On reconnect it sends one sync request with those cursors and gets every
      newer message, 50 per page. Ben, back after 8 hours with 40 new messages in 12 conversations: {b('1')} request, 40 &times; 200 B = {b('8 KB')}.
      Read receipts are one &quot;read up to N&quot; per conversation.
    </>,
  ],
  rubric: [
    'You sized chat servers from peak online connections with headroom and a spare, at both 10,000 and 1,000,000 users, and said what happens when one crashes.',
    'You sized the registry and computed the cross-server share as (servers − 1) ÷ servers.',
    'You chose a heartbeat interval with both numbers: heartbeats per second against the store\'s capacity, and H × 3 against the 2-minute goal.',
    'You computed storage per day and per year, including copies, and noticed that group size changes deliveries, not storage.',
    'You ordered messages by a per-conversation sequence number, stored before ✓, and handled offline phones with a push hint plus sync from the last seq.',
  ],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'Chat server', def: DEFS.chatServer },
  { term: 'Connection registry', def: DEFS.registry },
  { term: 'Conversation history', def: DEFS.history },
  { term: 'Sequence number', def: DEFS.seq },
  { term: 'Client message id', def: DEFS.clientId },
  { term: 'Ack', def: DEFS.ack },
  { term: 'Delivery status', def: DEFS.status },
  { term: 'Offline sync', def: DEFS.sync },
  { term: 'Presence', def: DEFS.presence },
  { term: 'Heartbeat', def: DEFS.heartbeat },
];
