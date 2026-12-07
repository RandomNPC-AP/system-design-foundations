import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  dtx: 'A change that must happen in several databases or services as one all-or-nothing unit, such as charging a wallet in one database and reserving stock in another.',
  dual: 'Writing the same fact to two separate systems one after the other (say, the database and then the message broker) with no transaction covering both, so a crash in between leaves them disagreeing.',
  twopc:
    "A protocol where a coordinator first asks every participant to prepare (do the work, save it durably, lock the rows and promise it can commit), and only if all vote yes tells them all to commit; any 'no' makes everyone abort.",
  prepare:
    "The first phase of 2PC: a participant does its part, writes it to its log, keeps the rows locked and votes 'yes, I can commit'; after that it may not change its mind on its own.",
  indoubt:
    "A participant's state in 2PC after it voted yes but before it hears commit or abort: it must keep its locks and wait, because deciding alone could disagree with the others.",
  saga: 'A multi-step change run as a chain of local transactions, one per service, where each step has a compensating action; if a later step fails, the finished steps are compensated in reverse order.',
  comp: 'A new transaction that semantically undoes an earlier, already-committed step, such as refunding a charge or releasing reserved stock; it is a business action, not a rollback.',
  orch: "A saga style where one central service (the orchestrator) calls each step in turn, records the saga's progress and runs compensations on failure.",
  choreo: "A saga style with no central service: each service listens for the previous service's event, does its step and publishes its own event.",
  outbox:
    'An outbox table in the service\'s own database: the event row is inserted in the same local transaction as the business change, and a separate relay later publishes unsent rows to the broker and marks them sent.',
} as const;

type DefKey = keyof typeof DEFS;

function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const code = (s: string) => <code className="font-mono text-xs">{s}</code>;
const b = (s: ReactNode) => <strong className="font-medium text-zinc-100">{s}</strong>;

export const SUMMARY =
  'When one checkout touches three services, each with its own database, one BEGIN … COMMIT cannot cover it: see how a crash between two writes leaves them disagreeing, how two-phase commit gets everyone to vote and then pays in held locks, how a saga undoes finished steps with compensations, and how an outbox keeps the order placed event from getting lost.';

export const PREREQS: ReactNode[] = [
  'From F18: inside one database, BEGIN … COMMIT makes several writes all-or-nothing, and a row lock is held until COMMIT, so other transactions wanting that row wait.',
  'From F14: a broker delivers each message at least once, so a consumer may see the same message twice and must be idempotent (skip a message id it has already processed).',
  'From F19: an idempotency key lets a server recognise a repeated request and return the first result instead of doing the work again.',
];

export const TOY_NOTE: ReactNode = (
  <>
    Every outcome in this chapter comes from {b('fixed, fully written-out checkout timelines')} (Play tab), so each number can be checked by hand.
    Round-trip times, commit times, timeouts, relay delays and failure rates are {b('indicative')} toy constants, chosen so the arithmetic is easy to
    check by hand. Real services, networks and databases vary widely.
  </>
);

export const ANALOGY: ReactNode =
  'At a wedding, the officiant asks "Do you?" and waits for "I do", asks the other person and waits again, and only then says "I now pronounce you…": nobody is married until everyone has agreed, but if the officiant faints right after the second "I do", everyone stands there frozen, unable to leave or to marry themselves. Booking a holiday yourself works differently: you book the flight, then the hotel, then the car, and if the car is sold out you cancel the hotel and the flight, perhaps paying a cancellation fee. The analogy breaks down on speed and count: a checkout runs these steps in milliseconds, thousands of times an hour, and the "guests" are databases that can crash at any line.';

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: "A checkout writes to three databases that belong to three services. F18's transaction only covers one database, so a crash between \"charge Ana\" and \"reserve the hoodie\" leaves her charged with nothing reserved, and \"save the order, then publish the event\" can lose the event.",
  },
  {
    label: 'Fix',
    body: (
      <>
        Either make every database vote first and commit together (<T k="twopc">two-phase commit</T>), or run each step as its own local transaction and
        undo the finished ones with <T k="comp">compensations</T> if a later step fails (a <T k="saga">saga</T>). Write events into the same local
        transaction as the change (a <T k="outbox">transactional outbox</T>) and let a relay publish them.
      </>
    ),
  },
  {
    label: 'When not to use it',
    body: 'If all the data fits in one database, keep it there and use one transaction. Splitting a 10,000-user app into services just to need this is a cost, not a feature.',
  },
];

/* ---------- Toy setup (Learn) ---------- */

export interface ToyTable {
  title: string;
  note?: ReactNode;
  head: string[];
  rows: ReactNode[][];
}

export const TOY_SETUP: ReactNode = (
  <>
    Toy setup: {b('Union Shop')}, the campus merch app. One checkout touches three services, each with {b('its own database')}, plus a broker. Toy
    constants (indicative): one call between services = {b('r = 10 ms')} round trip (it includes the other side&apos;s processing); one local
    transaction with its commit flush = {b('c = 5 ms')}; publishing to the broker = one round trip, {b('r')}.
  </>
);

export const TOY_TABLES: ToyTable[] = [
  {
    title: 'The services before Ana\'s checkout',
    head: ['Service', 'Its data (before Ana\'s checkout)', 'Its step'],
    rows: [
      ['Orders (runs the checkout)', 'orders: empty; next id 501', 'create order 501 (Ana, 1 hoodie, $25)'],
      ['Payments (a black box; how it moves money is F27)', "Ana's wallet $40", 'charge $25 / refund $25'],
      [
        'Inventory',
        'stock: hoodie = 3',
        "reserve 1 (UPDATE stock SET qty = qty - 1 WHERE item = 'hoodie' AND qty >= 1, F19's conditional update) / release 1",
      ],
      ['Broker (F14) → Email service', '—', '"OrderConfirmed 501" → email "Thanks, Ana"'],
    ],
  },
];

export const TRACE_TITLE = 'Toy setup: Union Shop, saga with an outbox, r = 10 ms, c = 5 ms. Ana buys 1 hoodie for $25.';

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Create order',
    detail: (
      <>
        Orders inserts order {b('501')} with status {code('pending')} in its own database: one local transaction, done at {b('5 ms')}.
      </>
    ),
  },
  {
    label: 'Charge',
    detail: (
      <>
        Orders calls Payments with idempotency key {code('ord-501')}: Ana&apos;s wallet {b('$40 → $15')}, committed in Payments&apos; database. Done at 5 +
        10 + 5 = {b('20 ms')}.
      </>
    ),
  },
  {
    label: 'Reserve',
    detail: (
      <>
        Orders calls Inventory: hoodie {b('3 → 2')}, committed in Inventory&apos;s database. Done at {b('35 ms')}. Three databases, three separate
        commits, no shared {code('BEGIN')}.
      </>
    ),
  },
  {
    label: 'Confirm + outbox',
    detail: (
      <>
        One local transaction in Orders: order 501 → {code('confirmed')} {b('and')} a row {code('event 9001: OrderConfirmed 501')} in the{' '}
        {code('outbox')} table. Ana sees &quot;Order confirmed&quot; at {b('40 ms')}.
      </>
    ),
  },
  {
    label: 'Relay publishes',
    detail: (
      <>
        The relay checks the outbox every second; at {b('1,040 ms')} it publishes event 9001, the Email service sends {b('1')} email, and the row is
        marked sent. For {b('1,020 ms')} (20 → 1,040) the services did not all agree yet: the consistency window.
      </>
    ),
  },
];

/* ---------- Cards ---------- */

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: '1. One checkout, three databases',
    definition: (
      <>
        A <T k="dtx">distributed transaction</T> is a change that must land in several databases as one unit. F18&apos;s {code('BEGIN … COMMIT')} only
        reaches inside one database: Orders can&apos;t roll back a commit that already happened in Payments&apos; database.
      </>
    ),
    example: (
      <>
        Orders inserts order 501, Payments charges $25 (wallet $40 → $15, committed), and Orders crashes before calling Inventory. Result: order 501 says
        confirmed, Ana has paid {b('$25')}, stock is still {b('3')}, and nothing in any one database is &quot;half done&quot;, so no database will undo
        anything on restart.
      </>
    ),
    gotcha:
      "Each service's own transaction still matters (the charge itself is all-or-nothing inside Payments). What's missing is a promise that spans them, and every fix in this chapter trades something for it.",
  },
  {
    title: '2. The dual-write problem',
    definition: (
      <>
        A <T k="dual">dual write</T> is saving the same fact in two places one after the other: commit the order in the database, then publish
        &quot;OrderConfirmed&quot; to the broker. A crash in the gap leaves one done and the other not.
      </>
    ),
    example: (
      <>
        Commit at {b('40 ms')}, publish would finish at {b('50 ms')}; a deploy kills the process at {b('45 ms')}. Order 501 is confirmed, Ana is charged,
        and the Email service never hears of it. Reverse the order (publish, then commit) and a failed commit gives an email for an order that
        doesn&apos;t exist. At 10,000 orders a day and 1 crash in that gap per 10,000 (indicative), that is {b('1')} lost event a day, {b('365')} a year.
      </>
    ),
    gotcha:
      '"Retry the publish if it fails" needs a process that is still alive to retry. A crash forgets the retry, and nothing in the database records that a publish was owed (card 8 fixes this).',
  },
  {
    title: '3. Two-phase commit: vote, then commit',
    definition: (
      <>
        <T k="twopc">Two-phase commit (2PC)</T> has a coordinator (here the Orders service; F11&apos;s coordinator is a different job with the same name:
        same word, different job) and participants (the databases). Phase 1: every participant must <T k="prepare">prepare</T>: do its work, write it to
        its log, keep its rows locked and vote yes or no. The coordinator writes its decision to its own log. Phase 2: it tells everyone
        &quot;commit&quot; (or &quot;abort&quot; if anyone said no).
      </>
    ),
    example: (
      <>
        r = 10, c = 5, prepares sent in parallel: phase 1 = 10 + 5 = 15 ms, decision written = 5 ms, phase 2 = 10 + 5 = 15 ms: {b('35 ms')} = 2 round
        trips + 3 writes, then 10 ms to publish = {b('45 ms')}. The hoodie&apos;s stock row stays locked from its prepare to its commit: 5 + 5 + 5 + 10 ={' '}
        {b('25 ms')}, against {b('5 ms')} for one local transaction. Out of stock: Inventory votes no, everyone aborts, Ana is {b('never')} charged.
      </>
    ),
    gotcha:
      "Every participant must speak the prepare protocol. A card network, an email provider or a Kafka broker can't be asked to \"prepare and wait\", so the event publish in the sandbox is still a dual write even with 2PC.",
  },
  {
    title: '4. The blocking problem: frozen at the altar',
    definition: (
      <>
        A participant that voted yes is in an <T k="indoubt">in-doubt transaction</T> until it hears the decision. It can&apos;t commit alone (someone
        else may have voted no) and can&apos;t abort alone (the others may already have committed), so it waits, holding its locks.
      </>
    ),
    example: (
      <>
        The coordinator writes &quot;commit 501&quot; and crashes before telling anyone; it is down for {b('60 s')}. The hoodie row stays locked 60,000 +
        25 = {b('60,025 ms')}. At {b('2')} hoodie checkouts per second, 2 × 60.025 = {b('120')} other buyers wait on that row and time out. Down 10
        minutes: {b('1,200')}.
      </>
    ),
    gotcha:
      "2PC is not consensus (F24): when its coordinator dies it blocks instead of electing a new one. Real systems replicate the coordinator's log so another machine can finish the job (M17); a single coordinator on one machine is the classic outage.",
  },
  {
    title: '5. Saga: local steps plus compensations',
    definition: (
      <>
        A <T k="saga">saga</T> runs each step as its own local transaction and commits it at once. Each step has a{' '}
        <T k="comp">compensating action</T>: refund for charge, release for reserve. If step 3 fails, compensate steps 2 and 1 in reverse.
      </>
    ),
    example: (
      <>
        The last hoodie is gone (stock {b('0')}). Create order 501 pending (5 ms), charge $25 (done at {b('20 ms')}, wallet $15), reserve fails with 0 rows
        (35 ms), refund $25 (50 ms, wallet back to {b('$40')}), mark order cancelled ({b('55 ms')}). {b('1')} compensation; locks only ever held for 5 ms
        inside each local transaction.
      </>
    ),
    gotcha: (
      <>
        A compensation must succeed eventually, so it is retried until it does, and it must be idempotent: refund with key {code('ord-501-refund')} sent
        twice = {b('1')} refund. A timeout is not a &quot;no&quot;: if the charge call times out, the charge may have happened, so the saga sends the
        refund (keyed) anyway.
      </>
    ),
  },
  {
    title: '6. What a saga gives up',
    definition:
      'A saga has no isolation across services: between steps, other users and screens see the in-between state (charged, order still pending). And a compensation is a new action, not an undo: anything visible outside (an email, a statement line, a fee) stays.',
    example: (
      <>
        In the out-of-stock run, for {b('35 ms')} (20 → 55) Ana&apos;s wallet shows {b('$15')} with no hoodie; a $20 coffee she buys in that window is
        refused. If the orchestrator crashes for 60 s right after the charge, that window lasts {b('60.0 s')}. Holiday version: the flight refund keeps a
        fee. Ordering helps: reserve stock first, then charge, and an out-of-stock checkout needs {b('0')} refunds (the sandbox keeps charge first, to
        show the refund).
      </>
    ),
    gotcha:
      'Put the steps most likely to fail, and cheapest to undo, first; put the step hardest to undo (charging money, sending an email) last. Show "pending" honestly in the UI rather than "confirmed" until the last step commits.',
  },
  {
    title: '7. Who runs the saga: orchestration vs choreography',
    definition: (
      <>
        In <T k="orch">orchestration</T> one service (here Orders) calls each step, records progress and runs the compensations. In{' '}
        <T k="choreo">choreography</T> nobody is in charge: each service reacts to the previous one&apos;s event and publishes its own.
      </>
    ),
    example: (
      <>
        Choreographed checkout: Orders publishes {code('OrderPlaced')} → Payments charges and publishes {code('PaymentDone')} → Inventory reserves and
        publishes {code('StockReserved')} → Orders confirms: {b('3')} events, {b('0')} central calls. If {code('PaymentDone')} is lost, order 501 sits{' '}
        {code('pending')} forever and no service knows it was waiting. Orchestrated: Orders&apos; row for 501 says &quot;charged, reserve next&quot;, so
        a restart (or a &quot;pending for over 1 minute&quot; query) finds it.
      </>
    ),
    gotcha:
      'Choreography is simpler for 2–3 steps; past that, "where is order 501 stuck?" has no single place to look. Either way, every hop that writes and publishes is a dual write unless it uses an outbox.',
  },
  {
    title: '8. The transactional outbox and the consistency window',
    definition: (
      <>
        A <T k="outbox">transactional outbox</T> puts the event in the same local transaction as the change: order 501 → confirmed {b('and')} an{' '}
        {code('outbox')} row, one {code('COMMIT')}. A relay (a small process that polls the table, or reads the write-ahead log, called change data
        capture) publishes unsent rows and then marks them sent. Both or neither are saved, so the event can&apos;t be lost.
      </>
    ),
    example: (
      <>
        Commit at {b('40 ms')}, relay polls every 1 s, event published at {b('1,040 ms')}: the consistency window (F11&apos;s eventual consistency,
        between services) is {b('1,020 ms')}. The relay publishes event 9001, then crashes before marking it sent; restarted 60 s later it publishes 9001{' '}
        {b('again')}. The Email service runs {code('INSERT INTO processed(event_id) VALUES (9001)')} with a unique key, the second insert fails, it skips:{' '}
        {b('1')} email (F14&apos;s idempotent consumer).
      </>
    ),
    gotcha: (
      <>
        The outbox gives at-least-once, never exactly-once: consumers {b('must')} dedupe by event id. And the relay is now on everyone&apos;s path:
        stopped for 10 minutes at 5 events/s, {b('3,000')} events wait in the table (delivered late, not lost).
      </>
    ),
  },
];

export const MYTHS: { myth: string; truth: ReactNode }[] = [
  {
    myth: '2PC makes three databases behave like one, so it is always safe.',
    truth: (
      <>
        It is all-or-nothing, but a coordinator that dies after prepare leaves the participants holding locks: down 60 s, the hoodie row is locked{' '}
        {b('60.0 s')} and {b('120')} buyers are blocked. And services that can&apos;t prepare (a card network, an email provider, a broker) can&apos;t take
        part at all.
      </>
    ),
  },
  {
    myth: 'A compensation is an undo, so a failed saga leaves no trace.',
    truth: (
      <>
        The refund is a second transaction: Ana&apos;s wallet read {b('$15')} for 35 ms, a purchase in that window was refused, and a &quot;Thanks for your
        order&quot; email can only be followed by a &quot;Sorry&quot; email.
      </>
    ),
  },
  {
    myth: 'Commit to the database, then publish; if the publish fails, just retry it.',
    truth: (
      <>
        The retry lives in the process&apos;s memory. A crash in the gap forgets it: in the sandbox&apos;s <em>Crash before publish</em> runs, Naive, Saga
        and 2PC all end with a confirmed, paid order and {b('no')} email, forever. The outbox makes the owed event a row in the database.
      </>
    ),
  },
  {
    myth: "Choreography is simpler because there's no central service.",
    truth:
      'It is simpler to start. When one event is lost, the order stays pending and no service knows it was waiting for something; with an orchestrator, one query finds every order stuck in the middle.',
  },
];

/* ---------- Play ---------- */

export const CONCEPT =
  'Ana\'s hoodie, four ways. You pick how the checkout is coordinated, what goes wrong, how slow each call between services is, and how long a crashed process stays down. The sandbox replays a fixed, step-by-step timeline of the checkout and shows each service\'s final state, whether they agree (now, later, or never), how long Ana waits, how long the hoodie\'s stock row is locked and how many other buyers that blocks, how many compensations ran and how many duplicate events arrived.';

export const IDEA: ReactNode =
  '2PC keeps everyone in step by holding locks and waiting for the coordinator; a saga never waits but lets others see, and must undo, the in-between state; the outbox is how either one stops losing the event.';

export const CONSTANTS: ReactNode[] = [
  <>
    {b('c = 5 ms')} per local transaction (statement + commit flush, F18); {b('T = 1,000 ms')} timeout before a caller gives up on a silent service;{' '}
    {b('RELAY = 1,000 ms')} from an outbox commit to its publish (the relay polls once a second; the model uses the worst case); {b('2')} other
    checkouts per second want the hoodie&apos;s stock row.
  </>,
  <>
    {b('r')} (the control) is one call&apos;s round trip, including the other side&apos;s work. A step counts as done (and its change visible) when its
    reply arrives: the model rounds to whole steps and ignores half-round-trip differences.
  </>,
  <>Only a confirmed order produces an event; a failed checkout shows Ana an error on screen and sends no email. All figures indicative.</>,
];

export const SCRIPTS: { approach: string; happy: string; failed: string }[] = [
  {
    approach: 'Naive calls',
    happy: 'N1 insert order confirmed (c) · N2 charge (r + c) · N3 reserve (r + c) · N4 publish OrderConfirmed (r)',
    failed: 'Return an error to Ana; do nothing else',
  },
  {
    approach: '2PC',
    happy:
      "P1 prepare: Payments, Inventory in parallel, plus Orders' own row; each does its work, logs it, locks, votes (r + c) · P2 coordinator logs its decision (c) · P3 commit to all, in parallel (r + c) · P4 publish (r)",
    failed: 'Any "no" or timeout → decision abort (c) → abort to all (r + c); nothing was ever visible',
  },
  {
    approach: 'Saga',
    happy: 'S1 insert order pending (c) · S2 charge, key ord-501 (r + c) · S3 reserve, key ord-501 (r + c) · S4 order confirmed (c) · S5 publish (r)',
    failed: 'Compensate finished steps in reverse (refund r + c), then order cancelled (c)',
  },
  {
    approach: 'Saga + outbox',
    happy: 'S1–S3 as Saga · S4 order confirmed + outbox row, one local transaction (c) → reply · relay publishes RELAY later',
    failed: 'As Saga',
  },
];

export const FAILURE_RULES: { failure: string; what: string }[] = [
  { failure: 'None', what: 'Every step succeeds.' },
  {
    failure: 'Out of stock',
    what: 'Hoodie stock is 0: the reserve step changes 0 rows (it costs r + c and fails); under 2PC, Inventory votes no.',
  },
  {
    failure: 'Payment down',
    what: 'Payments never answers (its server is off, so nothing is charged); the caller waits T and treats it as failed.',
  },
  {
    failure: 'Crash mid-checkout',
    what: 'The coordinating process crashes. Naive / Saga / Saga + outbox: right after the charge commits, before the reserve. 2PC: after all votes are yes and the decision commit is logged, before phase 2 is sent. It restarts after D. On restart: Naive has no record and does nothing; a saga finds order 501 still pending and replays the saga from the top with the same keys (Payments recognises ord-501 and does not charge again); 2PC reads its log and sends commit.',
  },
  {
    failure: 'Crash before publish',
    what: 'Naive / Saga / 2PC: the process crashes after its last database commit, before publishing; on restart nothing records that a publish was owed. Saga + outbox: the order service is fine; the relay publishes, then crashes before marking the row sent, and republishes it when it restarts after D.',
  },
];

export const CONTROL_HELP = {
  approach: 'How the checkout keeps three databases (and the email) in step.',
  failure:
    'What goes wrong during Ana\'s checkout. Crashes hit Naive, Saga and Saga + outbox right after the charge; 2PC after its commit decision is logged.',
  rtt: 'Time for one call to another service and back, including its work (indicative: nearby zones about 10 ms, other regions about 100 ms).',
  down: 'How long a crashed coordinator, orchestrator or relay stays down before it restarts.',
} as const;

export const DOWN_UNUSED = 'only used by the two crash failures';

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'Commit, then publish: crash', input: { approach: 'saga', failure: 'crashpub', rtt: 10, down: '1min' } },
  { name: 'Coordinator faints', input: { approach: '2pc', failure: 'crashmid', rtt: 10, down: '1min' } },
  { name: 'Last hoodie sold out', input: { approach: 'saga', failure: 'oos', rtt: 10, down: '1min' } },
];

export const PRESET_TABLES: { name: string; steps: string; rows: [string, string, string][] }[] = [
  {
    name: 'Commit, then publish: crash (Saga / Crash before publish / 10 ms / 1 min)',
    steps: 'S1 5 · S2 20 · S3 35 · S4 confirmed at 40 · crash before S5',
    rows: [
      ['Final state', 'nothing records the owed publish; recovery only looks at pending orders', 'Order confirmed · Wallet $15 · Stock 2 · Email none'],
      ['Services agree?', '', 'no: order confirmed, no email (bad)'],
      ['Ana waits', '2 × 10 + 4 × 5', '40 ms · "connection dropped" (bad)'],
      ['Everything settled after', '', '40 ms'],
      ['Hoodie row locked', 'c; floor(2 × 0.005) = 0', '5 ms · 0 other buyers blocked (ok)'],
      ['Compensations · duplicates', '', '0 · 0'],
    ],
  },
  {
    name: 'Coordinator faints (2PC / Crash mid-checkout / 10 ms / 1 min)',
    steps: 'P1 prepared at 15 · decision commit logged at 20 · crash · restart at 60,020 · commit at 60,035 · publish at 60,045',
    rows: [
      ['Final state', 'recovery reads "commit 501" and finishes', 'Order confirmed · Wallet $15 · Stock 2 · Email sent'],
      ['Services agree?', 'databases flip together at 60,035; email at 60,045: W = r', 'temporarily · window 10 ms (ok)'],
      ['Ana waits', 'r + 2c = 20', '20 ms · "connection dropped" (bad)'],
      ['Everything settled after', '60,000 + 30 + 15 = 60,045 → Math.round(600.45) / 10', '60.0 s (warn)'],
      ['Hoodie row locked', '60,000 + 10 + 15 = 60,025; floor(2 × 60.025) = 120', '60.0 s · in doubt: coordinator down, 120 buyers blocked (bad)'],
      ['Compensations · duplicates', '', '0 · 0'],
    ],
  },
  {
    name: 'Last hoodie sold out (Saga / Out of stock / 10 ms / 1 min)',
    steps: 'S1 5 · charge at 20 (wallet $15) · reserve fails at 35 · refund at 50 · cancelled at 55',
    rows: [
      ['Final state', '', 'Order cancelled · Wallet $40 (refunded) · Stock 0 · Email none'],
      ['Services agree?', '55 − 20 = 35 = 2r + 3c', 'temporarily · window 35 ms (ok)'],
      ['Ana waits', '3 × 10 + 5 × 5', '55 ms · "Out of stock, refunded" (warn)'],
      ['Everything settled after', '', '55 ms'],
      ['Hoodie row locked', 'no reserve committed', '0 ms · 0 other buyers blocked (ok)'],
      ['Compensations · duplicates', '', '1 · 0 (warn)'],
    ],
  },
];

export const DEFAULT_NOTE =
  'Default state (no preset): Naive calls, None, 10 ms, 1 min → Order confirmed · Wallet $15 · Stock 2 · Email sent; agree temporarily · window 25 ms (45 − 20); Ana waits 45 ms · "Order confirmed"; settled after 45 ms; lock 5 ms · 0 blocked; 0 · 0. r = 10, c = 5, D = 60,000 throughout the presets.';

export const MISSIONS: ReactNode[] = [
  <>
    Load {b('Coordinator faints')}: the hoodie row is locked {b('60.0 s')} and {b('120')} buyers are blocked. Set Down for to {code('10 min')}:{' '}
    {b('600.0 s')} and {b('1,200')} blocked. Switch Approach to {code('Saga')}: the lock drops to {b('5 ms')} and {b('0')} blocked, but now Ana sits
    charged with order 501 {code('pending')} for a {b('600.0 s')} window, and nothing stopped others from seeing it.
  </>,
  <>
    Load {b('Commit, then publish: crash')}: services agree {b('no')}, the email never goes. Switch Approach to {code('Saga + outbox')}: email sent at{' '}
    {b('1,040 ms')}, {b('1')} duplicate delivery skipped by the consumer, and Ana gets her reply at {b('40 ms')} instead of a dropped connection. Set
    Failure to {code('None')} and compare windows: Saga + outbox {b('1,020 ms')}, Saga {b('30 ms')}: never losing the event costs a longer wait for it.
  </>,
  <>
    Load {b('Last hoodie sold out')}: {b('55 ms')}, {b('1')} refund. Switch to {code('2PC')}: {b('35 ms')}, {b('0')} compensations, Ana is never charged.
    Set Failure to {code('Payment down')}: 2PC waits {b('1,020 ms')} with the hoodie row locked {b('1,010 ms')} ({b('2')} buyers blocked), while{' '}
    {code('Saga')} answers in {b('1,010 ms')} with {b('0 ms')} locked. Then set Failure to {code('None')} and drag Call round trip to 100: 2PC&apos;s lock
    grows from {b('25')} to {b('115 ms')}, the saga&apos;s stays {b('5 ms')}.
  </>,
];

export const MISSION_ARITHMETIC =
  'Mission 1: 2PC D = 600,000: L = 600,000 + 10 + 15 = 600,025 → 600.0 s, B = floor(2 × 600.025) = 1,200. Saga D = 600,000: W = 600,000 + 30 + 10 = 600,040 → 600.0 s, F = 600,060 → 600.1 s. Mission 2: outbox relay crash: U = 20 + 20 = 40, F = 40 + 1,000 = 1,040, dup 1. Saga none W = 2 × 10 + 2 × 5 = 30; outbox W = 10 + 10 + 1,000 = 1,020. Mission 3: 2PC out of stock 2 × 10 + 15 = 35. 2PC payment down U = 1,000 + 10 + 10 = 1,020, L = 1,000 + 10 = 1,010, B = floor(2.02) = 2; Saga payment down U = 1,000 + 10 = 1,010. r = 100: 2PC L = 100 + 15 = 115.';

/** Every combination as formulas (spec outcome table). */
export const FORMULA_HEAD = ['Approach', 'Failure', 'U (Ana)', 'F (settled)', 'W (window)', 'Agree', 'L (lock)', 'comp · dup', 'Final: order · wallet · stock · email'];
export const FORMULAS: string[][] = [
  ['Naive', 'None', '3r + 3c', '3r + 3c', '2r + c', 'temporarily', 'c', '0 · 0', 'confirmed · $15 · 2 · sent'],
  ['Naive', 'Out of stock', '2r + 3c (error)', '2r + 3c', 'never', 'no', '0', '0 · 0', 'confirmed · $15 · 0 · none'],
  ['Naive', 'Payment down', 'c + T (error)', 'c + T', 'never', 'no', '0', '0 · 0', 'confirmed · $40 · 3 · none'],
  ['Naive', 'Crash mid-checkout', 'r + 2c (dropped)', 'r + 2c', 'never', 'no', '0', '0 · 0', 'confirmed · $15 · 3 · none'],
  ['Naive', 'Crash before publish', '2r + 3c (dropped)', '2r + 3c', 'never', 'no', 'c', '0 · 0', 'confirmed · $15 · 2 · none'],
  ['2PC', 'None', '3r + 3c', '3r + 3c', 'r', 'temporarily', 'r + 3c', '0 · 0', 'confirmed · $15 · 2 · sent'],
  ['2PC', 'Out of stock', '2r + 3c (out of stock)', '2r + 3c', '0', 'yes', '0', '0 · 0', 'none (aborted) · $40 · 0 · none'],
  ['2PC', 'Payment down', 'T + r + 2c (error)', 'T + r + 2c', '0', 'yes', 'T + 2c', '0 · 0', 'none (aborted) · $40 · 3 · none'],
  ['2PC', 'Crash mid-checkout', 'r + 2c (dropped)', 'D + 3r + 3c', 'r', 'temporarily (in doubt for D)', 'D + r + 3c', '0 · 0', 'confirmed · $15 · 2 · sent (late)'],
  ['2PC', 'Crash before publish', '2r + 3c (dropped)', '2r + 3c', 'never', 'no', 'r + 3c', '0 · 0', 'confirmed · $15 · 2 · none'],
  ['Saga', 'None', '3r + 4c', '3r + 4c', '2r + 2c', 'temporarily', 'c', '0 · 0', 'confirmed · $15 · 2 · sent'],
  ['Saga', 'Out of stock', '3r + 5c (out of stock, refunded)', '3r + 5c', '2r + 3c', 'temporarily', '0', '1 · 0', 'cancelled · $40 (refunded) · 0 · none'],
  ['Saga', 'Payment down', 'T + 2c (error)', 'T + 2c', '0', 'yes', '0', '0 · 0', 'cancelled · $40 · 3 · none'],
  ['Saga', 'Crash mid-checkout', 'r + 2c (dropped)', 'D + 4r + 4c', 'D + 3r + 2c', 'temporarily', 'c', '0 · 0', 'confirmed · $15 (charged once) · 2 · sent (late)'],
  ['Saga', 'Crash before publish', '2r + 4c (dropped)', '2r + 4c', 'never', 'no', 'c', '0 · 0', 'confirmed · $15 · 2 · none'],
  ['Saga + outbox', 'None', '2r + 4c', '2r + 4c + R', 'r + 2c + R', 'temporarily', 'c', '0 · 0', 'confirmed · $15 · 2 · sent'],
  ['Saga + outbox', 'Out of stock', '3r + 5c (out of stock, refunded)', '3r + 5c', '2r + 3c', 'temporarily', '0', '1 · 0', 'cancelled · $40 (refunded) · 0 · none'],
  ['Saga + outbox', 'Payment down', 'T + 2c (error)', 'T + 2c', '0', 'yes', '0', '0 · 0', 'cancelled · $40 · 3 · none'],
  ['Saga + outbox', 'Crash mid-checkout', 'r + 2c (dropped)', 'D + 3r + 4c + R', 'D + 2r + 2c + R', 'temporarily', 'c', '0 · 0', 'confirmed · $15 (charged once) · 2 · sent (late)'],
  ['Saga + outbox', 'Crash before publish', '2r + 4c', '2r + 4c + R', 'r + 2c + R', 'temporarily', 'c', '0 · 1 (0 applied twice)', 'confirmed · $15 · 2 · sent once'],
];

export const FORMULA_NOTE =
  'Blocked buyers B = floor(2 × L ÷ 1000). Windows run from the first commit in a service other than Orders to F. 2PC lock: Inventory prepares (c), its vote travels back (r/2), decision (c), commit travels (r/2), commit (c) = r + 3c. Saga crash: restart at r + 2c + D, replay = charge (r, recognised by key, no write) + reserve (r + c) + confirm (c) + publish (r). Outbox relay crash: event first published at 2r + 4c + R, republished at 2r + 4c + R + D and skipped by the consumer.';

/* ---------- Compare ---------- */

export const RULE_OF_THUMB: ReactNode[] = [
  'If the data can live in one database, keep it there and use one transaction (F18); reach for 2PC only inside one system that owns and replicates the coordinator (a distributed database), and use a saga across services and external APIs.',
  'For a saga, write down each step\'s compensation, run the steps most likely to fail (and cheapest to undo) first and the hardest to undo last, make every step and compensation idempotent with a key, and show "pending" until the last step commits.',
  'Never commit and then publish: write the event to an outbox in the same local transaction, let a relay publish it, and make every consumer dedupe by event id.',
];

export const TOOLS_NOTE = 'Indicative; from memory, not verified against sources.';

export const TOOLS: { tool: string; kind: ReactNode; good: ReactNode; watch: ReactNode }[] = [
  {
    tool: 'PostgreSQL PREPARE TRANSACTION / XA via Java JTA (oss)',
    kind: "Database-level 2PC: a transaction manager (in Java, a JTA implementation) prepares each database's part, then commits them",
    good: 'Real all-or-nothing across several relational databases you own',
    watch: (
      <>
        A prepared transaction left behind by a dead manager keeps its locks and blocks cleanup; PostgreSQL ships with prepared transactions switched off (
        {code('max_prepared_transactions = 0')}); brokers and HTTP APIs can&apos;t join
      </>
    ),
  },
  {
    tool: 'Temporal (oss / managed)',
    kind: 'A workflow engine: you write the saga as ordinary code and it records every step, so a crashed orchestrator resumes where it stopped',
    good: 'Orchestrated sagas with retries, timers and compensations; "where is order 501?" is one lookup',
    watch: 'Another system to run; workflow code must be deterministic so it can be replayed',
  },
  {
    tool: 'AWS Step Functions (aws)',
    kind: 'Managed state machines that call services step by step, with retry and catch branches',
    good: 'Orchestration without running servers; a visual history of each run',
    watch: 'Defined in JSON (Amazon States Language), priced per state transition (indicative); compensations are still yours to write',
  },
  {
    tool: 'Debezium (oss)',
    kind: "Change data capture: reads a database's write-ahead log and publishes changes, including outbox rows, to Kafka",
    good: 'An outbox relay with no polling and low lag; ships an outbox event router',
    watch: 'Delivers at least once, so consumers dedupe; a stalled connector makes the database keep its log, filling the disk',
  },
  {
    tool: 'Kafka transactions (oss)',
    kind: 'Lets a producer write to several Kafka topics (and commit consumer offsets) all-or-nothing',
    good: 'Exactly-once processing inside Kafka (read, process, write back)',
    watch: "Does not cover your database or an email: it doesn't fix the dual write between them (M19)",
  },
  {
    tool: 'Google Spanner / CockroachDB (gcp / oss + managed)',
    kind: 'Distributed SQL databases that run 2PC internally across machines, with each participant and coordinator replicated by consensus',
    good: (
      <>
        One {code('BEGIN … COMMIT')} across shards and regions; a dead machine is replaced by an election, not left in doubt
      </>
    ),
    watch: 'Commits that span regions pay cross-region round trips; it only helps if all the data lives in that one database',
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-17-distributed-transactions',
  translations: [
    { intuition: '"Everyone says \'I do\' before the pronouncement"', mastery: "Atomic commit (2PC / XA): prepare votes, the coordinator's durable decision record is the commit point" },
    {
      intuition: '"Frozen at the altar when the officiant faints"',
      mastery: 'In-doubt participants blocking on coordinator failure; 2PC over consensus groups (Spanner, CockroachDB); 3PC named',
    },
    {
      intuition: '"Cancel the hotel and the flight, maybe pay a fee"',
      mastery: 'Saga compensations, ordered around a pivot step; semantic locks (PENDING) to limit visible intermediate states',
    },
    {
      intuition: '"Write the letter in the same book entry as the change"',
      mastery: 'Transactional outbox relayed by CDC on the WAL; inbox table keyed by event id for consumer dedupe',
    },
    {
      intuition: '"One wedding planner vs everyone watching the group chat"',
      mastery: 'Orchestration (saga log / workflow engine) vs choreography (event-driven, needs saga timeouts and reconciliation)',
    },
    { intuition: '"The 1-second gap before the email arrives"', mastery: 'Eventual consistency window = relay lag; lost and phantom events under dual write' },
  ],
  changes: [
    '2PC survives only with a replicated coordinator: Spanner and CockroachDB put every participant and the decision record on consensus groups, so a dead machine means an election and a short pause, and per-participant round trips become the latency budget.',
    'Sagas need explicit isolation countermeasures and ownership: semantic locks (PENDING states others must respect), the irreversible step placed as the pivot, a "stuck sagas" dashboard, and compensations that are themselves retried and idempotent.',
    'The outbox relay becomes critical infrastructure: CDC lag is the consistency window for every downstream team, a stalled connector retains log on the primary, and every consumer runs an inbox table to absorb duplicates.',
  ],
};

/* ---------- Practice ---------- */

const Q = 'f26-distributed-txns-101-q';

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${Q}1`,
    kind: 'scenario',
    question:
      'The campus shop\'s order service runs COMMIT on the order, then publishes OrderConfirmed to Kafka. About 3 orders a week end up confirmed and paid but never get a confirmation email, always around deploys. What is the best fix?',
    options: [
      { id: 'a', text: 'A. Retry the publish up to 3 times before giving up.' },
      { id: 'b', text: 'B. Publish OrderConfirmed first, then commit the order.' },
      {
        id: 'c',
        text: 'C. Insert the event into an outbox table in the same transaction as the order, and let a relay publish unsent rows; make the email consumer dedupe by event id.',
        correct: true,
      },
      { id: 'd', text: 'D. Put the publish inside the BEGIN … COMMIT block so the database rolls it back if needed.' },
    ],
    hint: 'What happens to a retry that lives in the memory of a process a deploy just killed?',
    explanation:
      "The outbox makes the owed event a row committed with the order, so a crash can't separate them, and the relay publishes it whenever it next runs (C); at-least-once delivery means the consumer must skip duplicates. A retry (A) dies with the process, which is exactly what happens during deploys. Publishing first (B) swaps lost events for phantom ones: a commit that then fails leaves an email for an order that doesn't exist. Kafka isn't part of the database's transaction (D): the publish happens immediately and a rollback can't take it back.",
  },
  {
    id: `${Q}2`,
    kind: 'scenario',
    question:
      'A checkout uses 2PC across the orders, payments and inventory databases. The coordinator crashed 5 minutes ago, just after every participant voted yes. Inventory shows a prepared transaction holding the lock on the hoodie row, and every new hoodie checkout times out. What should happen?',
    options: [
      { id: 'a', text: 'A. Inventory should commit on its own: it voted yes, so the answer must have been commit.' },
      { id: 'b', text: 'B. Inventory should abort on its own after a timeout, to free the row.' },
      {
        id: 'c',
        text: 'C. Bring the coordinator (or its log) back and let it send the decision it recorded; until then the participants must wait.',
        correct: true,
      },
      { id: 'd', text: 'D. Restart the inventory database; that clears prepared transactions and their locks.' },
    ],
    hint: 'A yes vote is a promise. Does Inventory know what the other participants voted, or what the coordinator decided?',
    explanation:
      'Only the coordinator\'s log says whether the decision was commit or abort; a participant deciding alone could disagree with the others, so 2PC blocks until the decision is recovered (C). This is why real systems replicate the coordinator. Committing alone (A) is wrong if another participant voted no or the coordinator logged abort. Aborting alone (B) breaks atomicity if the coordinator logged commit and Payments already committed. A prepared transaction is written to the log so it survives restarts (D): the lock comes back with it.',
  },
  {
    id: `${Q}3`,
    kind: 'scenario',
    question:
      'A saga runs charge → reserve stock → confirm. Of 1,000 checkouts a day, about 2% fail at the reserve step (out of stock), so the shop issues about 20 refunds a day; each refund shows on the student\'s statement and generates complaints. Wallet failures (1%) happen at the charge step. What change helps most?',
    options: [
      { id: 'a', text: 'A. Switch to 2PC so the card network can prepare the charge.' },
      {
        id: 'b',
        text: 'B. Reorder the saga to reserve stock → charge → confirm: out-of-stock checkouts then fail before any charge, and a wallet failure only releases stock, which nobody sees.',
        correct: true,
      },
      { id: 'c', text: 'C. Retry the reserve step until stock appears.' },
      { id: 'd', text: 'D. Skip the compensation and let support refund the students who complain.' },
    ],
    hint: 'Which step is cheapest to undo, and which one does the student see?',
    explanation:
      "With reserve first, the 2% out-of-stock checkouts fail at step 1 with nothing to undo, and the compensations left are stock releases for wallet failures: 0.98 × 1% × 1,000 ≈ 10 a day, invisible to students, instead of ~20 refunds (B). Payment networks and wallets outside your control can't take part in 2PC (A). Retrying the reserve (C) holds the student's money while waiting for stock that may never come. Skipping compensations (D) makes the inconsistency permanent for everyone who doesn't complain.",
  },
  {
    id: `${Q}4`,
    kind: 'scenario',
    question:
      'The outbox relay publishes a batch of events, then crashes before marking them sent. After it restarts, 37 students receive their "Order confirmed" email twice. What is the right fix?',
    options: [
      { id: 'a', text: 'A. Have the relay mark rows sent before publishing them.' },
      {
        id: 'b',
        text: 'B. Make the email consumer record each event id in a processed-events table with a unique key, in the same transaction as recording the email to send, and skip ids it has seen.',
        correct: true,
      },
      { id: 'c', text: 'C. Turn on Kafka transactions so delivery becomes exactly-once.' },
      { id: 'd', text: 'D. Make the relay poll less often, so crashes hit fewer events.' },
    ],
    hint: 'Can the relay ever know for sure whether its last publish got through before it crashed?',
    explanation:
      "The outbox gives at-least-once delivery, so duplicates are expected; the consumer makes them harmless by deduping on the event id (B), as in F14. Marking first (A) turns duplicates into lost emails if it crashes between marking and publishing. Kafka transactions (C) cover writes inside Kafka, not the relay's database row or the email the consumer sends. Polling less often (D) only changes the batch size, and makes every email later.",
  },
];

export const DESIGN: { prompt: ReactNode; numbers: ReactNode; walkthrough: ReactNode[]; rubric: string[] } = {
  prompt: (
    <>
      &quot;CampusMart&quot; is a student marketplace with {b('10,000')} users today and a plan for {b('1,000,000')}. A checkout touches three services
      with their own databases: Orders, Wallet (F18&apos;s CampusWallet; treat a charge and a refund as one call each, details are F27) and Inventory.
      After a checkout the Email and Search services must hear about it. Choose 2PC or a saga, list the steps and compensations in order, add an outbox,
      and compute peak checkouts/s, end-to-end latency, compensations per day and the cost of a coordinator outage during a merch drop, at both sizes.
      Show the arithmetic.
    </>
  ),
  numbers: (
    <>
      {b('0.2')} checkouts per user per day; peak = {b('10×')} the daily average (F08). Call round trip {b('r = 10 ms')}, local transaction{' '}
      {b('c = 5 ms')}, relay polls every {b('1 s')}. {b('2%')} of checkouts find the item out of stock; {b('1%')} of wallet charges fail (not enough
      money). During a merch drop, assume every peak checkout wants the same hoodie row. An outage of the coordinating process lasts {b('60 s')}. Each
      outbox row is about {b('500 B')}. All figures indicative.
    </>
  ),
  walkthrough: [
    <>
      {b('Volumes.')} 10,000 users: 2,000 checkouts/day ÷ 86,400 = 0.023/s, peak ≈ {b('0.23/s')}. 1,000,000 users: 200,000/day ÷ 86,400 = 2.31/s, peak ≈{' '}
      {b('23.1/s')}.
    </>,
    <>
      {b('Choose a saga, orchestrated by Orders.')} Wallet and Inventory are separate services, and Email and Search can&apos;t take part in 2PC anyway.
      Orchestration gives one place (order row status) that says where each checkout is.
    </>,
    <>
      {b('Steps and compensations.')} S1 insert order {code('pending')} · S2 reserve stock ({code('… AND qty >= 1')}; compensation: release 1) · S3 charge
      wallet with key {code('ord-{id}')} (compensation: refund with key {code('ord-{id}-refund')}) · S4 order {code('confirmed')} + outbox row in one local
      transaction. Reserve first: it fails most often (2%) and is invisible to undo; the charge, the step students see, goes last.
    </>,
    <>
      {b('Latency.')} c + (r + c) + (r + c) + c = 2r + 4c = {b('40 ms')} until &quot;Order confirmed&quot;; Email and Search hear within {b('1 s')} (the
      window, ≈ 1,020 ms from the first remote commit, as in the sandbox).
    </>,
    <>
      {b('Compensations per day.')} Reserve first: 2% fail at S2 with nothing to undo; of the 98% reserved, 1% fail the charge → 0.98% need a stock
      release: 2,000 × 0.0098 = {b('19.6/day')} today, 200,000 × 0.0098 = {b('1,960/day')} at 1M, all invisible. Charge first would need refunds: 99%
      charged × 2% out of stock = 1.98% → {b('39.6/day')} and {b('3,960/day')}, each on a student&apos;s statement.
    </>,
    <>
      {b('Why not 2PC (the merch drop).')} 2PC holds the hoodie row r + 3c = {b('25 ms')} per checkout: at 23.1/s that is 23.1 × 0.025 = {b('58%')} of
      every second the row is locked, versus 23.1 × 0.005 = {b('11.6%')} for the saga&apos;s 5 ms local transaction. A 60 s coordinator outage after
      prepare would leave the row in doubt: 23.1 × 60 ≈ {b('1,389')} checkouts blocked. With the saga the same outage strands only the checkouts in
      flight at the moment of the crash, about 23.1 × 0.04 s ≈ {b('1')} order left {code('pending')} (reserved, maybe charged), and the restarted
      orchestrator replays it with its keys; no row stays locked.
    </>,
    <>
      {b('Outbox and relay.')} One event per checkout: 200,000 rows/day × 500 B = {b('100 MB/day')} at 1M; delete sent rows after 7 days ({b('700 MB')}).
      Relay down 10 minutes at peak: 23.1 × 600 ≈ {b('13,900')} events wait in the table, delivered late, not lost. A relay crash re-sends at most one
      poll&apos;s worth: about {b('23')} duplicates at peak, which Email and Search skip with a processed-events table keyed by event id.
    </>,
    <>
      {b('Stuck checkouts.')} A job every minute finds orders {code('pending')} for over 1 minute and replays the saga with the same keys (Wallet and
      Inventory recognise them), so a crashed orchestrator never strands a paid order. At 10,000 users this is the whole design, run from one database
      per service; at 1M nothing changes but the counts.
    </>,
  ],
  rubric: [
    'You explained why one transaction (F18) can\'t span the three databases, and why 2PC can\'t include Email, Search or an external wallet provider.',
    'You listed steps with a compensation each, put the most-likely-to-fail, cheapest-to-undo step first and the money step last, and keyed every step and compensation for idempotency.',
    'You computed peak checkouts/s, the 40 ms latency and the ~1 s window, and compensations/day for both step orders at both sizes.',
    "You costed 2PC's lock time and an in-doubt outage on a hot row, not just \"2PC is slow\".",
    'You added an outbox with a relay, sized it, and made consumers dedupe by event id; you had a plan for checkouts stuck pending.',
  ],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'Distributed transaction', def: DEFS.dtx },
  { term: 'Dual write', def: DEFS.dual },
  { term: 'Two-phase commit (2PC)', def: DEFS.twopc },
  { term: 'Prepare', def: DEFS.prepare },
  { term: 'In-doubt transaction', def: DEFS.indoubt },
  { term: 'Saga', def: DEFS.saga },
  { term: 'Compensating action', def: DEFS.comp },
  { term: 'Orchestration', def: DEFS.orch },
  { term: 'Choreography', def: DEFS.choreo },
  { term: 'Transactional outbox', def: DEFS.outbox },
];
