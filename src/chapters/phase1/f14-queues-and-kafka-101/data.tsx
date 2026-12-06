import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

const ID = 'f14-queues-and-kafka-101';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  producer:
    "The program that sends messages to the broker, such as the order service writing 'order o5 placed'. The program that reads them is the consumer.",
  broker:
    'A server that stores messages from producers and hands them to consumers later, so neither side has to wait for the other or even be running at the same time.',
  queue:
    'A broker that hands each message to one consumer and deletes it once that consumer acknowledges it, so workers share the work and nothing can be re-read.',
  log:
    "An append-only, numbered list of messages that the broker keeps for a retention period (say 7 days) whether or not anyone has read them; Kafka works this way. Not the same as an app's text log file.",
  offset:
    "The position number of a message in a partition (0, 1, 2, …). A consumer group's committed offset is its bookmark: the next message it will read.",
  partition:
    'One slice of a topic: its own append-only log with its own offsets. Messages with the same key go to the same partition, so order is kept within a partition but not across partitions.',
  group:
    "A set of consumers that share one topic's partitions, each partition read by at most one consumer in the group. Every group gets every message and keeps its own offsets.",
  lag:
    'How far a consumer group is behind the newest message: newest offset minus committed offset, summed over partitions. It grows by (arrival rate − drain rate) every second.',
  atLeastOnce:
    'Every message is processed one or more times: the consumer commits its offset after doing the work, so a crash before the commit means some messages are processed again.',
  dlq:
    'A separate queue where messages that keep failing are parked after a few tries, so the rest of the stream keeps flowing and a person can inspect them later.',
} as const;

type DefKey = keyof typeof DEFS;

function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const code = (s: string) => <code className="font-mono text-xs">{s}</code>;
const b = (s: ReactNode) => <strong className="font-medium text-zinc-100">{s}</strong>;

export const SUMMARY =
  'Put a broker between the code that sends work and the code that does it, see how a queue differs from a log like Kafka, and do the arithmetic for partitions, consumer lag and the duplicates a crash leaves behind.';

export const PREREQS: ReactNode[] = [
  <>
    From F06: a background worker picks up a slow job after the user already has a reply, jobs can be retried, and a retried job must be
    idempotent (safe to run twice).
  </>,
  <>From F10: {code('hash(key) mod N')} sends every row with the same key to the same shard, and changing N moves most keys.</>,
  <>From F08: rates times time give counts (150 messages/s × 300 s = 45,000 messages), and a day is 86,400 s.</>,
];

export const ANALOGY: ReactNode = (
  <>
    At a busy bakery the counter writes each order on the next numbered line of an order book and goes straight back to serving, so the queue at
    the counter keeps moving even when the ovens are full. The book is split into stacks of pages, each baker owns a stack and keeps a bookmark
    at the last order they finished, and the book is kept for a week, so the cake decorators can read the very same orders later with their own
    bookmark. If a baker drops out mid-cake, the next baker starts from that bookmark and may bake the last cake twice. The analogy breaks down
    on speed and size: a broker writes hundreds of thousands of lines a second, and a week of them can fill many disks.
  </>
);

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: (
      <>
        When the code that receives work calls the code that does it directly, the sender waits, and a lunch-rush burst of 300 orders/s into a
        kitchen that handles 200/s turns 100 orders a second into errors. If the kitchen is down, every order fails.
      </>
    ),
  },
  {
    label: 'Fix',
    body: (
      <>
        Put a <T k="broker">message broker</T> in between. The sender writes a message and gets &quot;saved&quot; in milliseconds; consumers read
        at their own pace, and the backlog waits safely on disk. A <T k="log">log</T> like Kafka also keeps every message for days, so several
        teams can read the same orders independently and re-read them.
      </>
    ),
  },
  {
    label: 'When not to use it',
    body: (
      <>
        If the caller needs the answer right now (&quot;is this seat free?&quot;), a queue only adds delay. At 10,000 users a jobs table (F06) is
        often enough, and a broker is one more system to run and watch.
      </>
    ),
  },
];

export const TOY_CAPTION =
  'Toy dataset: a campus bakery app. Topic orders has 2 partitions, P0 and P1; the key is the customer and the partition is hash(key) mod 2 (Ana goes to P0; Ben and Chen to P1). Each message has a unique id (assume so; see F16). Messages are kept for 7 days.';

export const TOY_TABLE: { order: string; customer: string; partition: string; offset: string }[] = [
  { order: 'o1', customer: 'Ana', partition: 'P0', offset: '0' },
  { order: 'o2', customer: 'Ben', partition: 'P1', offset: '0' },
  { order: 'o3', customer: 'Ana', partition: 'P0', offset: '1' },
  { order: 'o4', customer: 'Chen', partition: 'P1', offset: '1' },
  { order: 'o5', customer: 'Ben', partition: 'P1', offset: '2' },
  { order: 'o6', customer: 'Ana', partition: 'P0', offset: '2' },
];

export const TOY_GROUPS: ReactNode = (
  <>
    Two consumer groups read the topic: {code('kitchen')} (K1 owns P0, K2 owns P1) and {code('receipts')} (one consumer R1 owns both). Before
    o5 arrives, {code('kitchen')}&apos;s bookmark on P1 is {b('2')} (it has done offsets 0 and 1) and {code('receipts')}&apos; bookmark on P1 is{' '}
    {b('1')}.
  </>
);

export const TRACE_TITLE = 'Toy setup: the bakery dataset. Ben places order o5.';

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Producer appends',
    detail: (
      <>
        The order service sends o5 with key {code('Ben')}: {code('hash(Ben) mod 2 = 1')} → {b('P1')}. The broker appends it at offset {b('2')}{' '}
        and says &quot;saved&quot; in about 2 ms (indicative). Ben sees &quot;Order placed&quot; without waiting for any baker.
      </>
    ),
  },
  {
    label: 'Broker keeps it',
    detail: (
      <>
        P1 now holds offsets {b('0, 1, 2')} (o2, o4, o5). Nothing is deleted when someone reads it; all three stay for 7 days.
      </>
    ),
  },
  {
    label: 'Kitchen reads',
    detail: (
      <>
        K2 owns P1 in group {code('kitchen')}; its bookmark is {b('2')}, so it reads offset 2 (o5), bakes it, then commits bookmark {b('3')}.
      </>
    ),
  },
  {
    label: 'Receipts reads too',
    detail: (
      <>
        R1&apos;s bookmark on P1 is still {b('1')}: it is 3 − 1 = {b('2')} messages behind. It sends o4&apos;s receipt, then o5&apos;s. The
        kitchen&apos;s bookmark doesn&apos;t move R1&apos;s.
      </>
    ),
  },
  {
    label: 'The price',
    detail: (
      <>
        If K2 crashes after baking o5 but before committing 3, its replacement starts from bookmark {b('2')} and bakes o5 a {b('second')} time,
        unless the consumer first checks &quot;is o5 already baked?&quot;
      </>
    ),
  },
];

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: 'Producer, broker, consumer: why decouple',
    definition: (
      <>
        A <T k="producer">producer</T> writes messages; a <T k="broker">message broker</T> stores them; a consumer reads them later and does the
        work. The producer only waits for &quot;saved&quot;, never for the work itself. F06&apos;s background worker reading a jobs table is the
        home-made version of this.
      </>
    ),
    example: (
      <>
        Lunch rush: 300 orders/s for 60 s; the kitchen handles 200/s. Called directly, (300 − 200) × 60 = {b('6,000')} orders fail. Through a
        broker, the same 6,000 wait in line; when orders drop to 50/s they drain at 200 − 50 = 150/s, in 6,000 ÷ 150 = {b('40 s')}.
      </>
    ),
    gotcha: (
      <>
        A broker absorbs bursts; it doesn&apos;t add capacity. If messages arrive faster than consumers finish <em>on average</em>, the backlog
        grows forever. And &quot;saved&quot; is not &quot;done&quot;: the user&apos;s order is accepted before anyone has baked it.
      </>
    ),
  },
  {
    title: 'The classic queue: done means deleted',
    definition: (
      <>
        In a <T k="queue">message queue</T> (RabbitMQ, Amazon SQS) each message goes to one consumer; when that consumer acknowledges it
        (&quot;ack&quot;: &quot;I&apos;m done&quot;), the broker deletes it. Several consumers on one queue split the work between them, called
        competing consumers.
      </>
    ),
    example: (
      <>
        6 orders, 3 workers at the same speed: each takes {b('2')}, acks them, and the queue is empty ({b('0')} messages). An analytics job that
        starts now finds nothing to read. If worker 2 dies holding o4 without acking, the broker hands o4 to another worker after a timeout.
      </>
    ),
    gotcha: (
      <>
        No replay: a second team needs its own copy of every message (its own queue). And with competing consumers there is no order: o3 can
        finish before o1 if o1&apos;s worker is slower.
      </>
    ),
  },
  {
    title: 'The log: append, keep, bookmark',
    definition: (
      <>
        A <T k="log">log</T> (Kafka) only ever appends to the end, numbers each message, and keeps it for a retention period whether or not it
        has been read. Each reader keeps an <T k="offset">offset</T>, its bookmark: the number of the next message it will read. Reading means
        moving the bookmark, not deleting.
      </>
    ),
    example: (
      <>
        P1 holds offsets 0–2. Kitchen&apos;s bookmark is 3, receipts&apos; is 1: same messages, two positions. Retention sizing: 100 messages/s ×
        1 KB = 100 KB/s × 86,400 s = {b('8.64 GB/day')}; 7 days = {b('60.48 GB')} (before F09-style copies, usually 3).
      </>
    ),
    gotcha: (
      <>
        Retention is a deadline, not just a disk bill. A consumer that is stopped for longer than 7 days comes back to find its unread messages
        already deleted.
      </>
    ),
  },
  {
    title: 'Partitions: parallelism and order',
    definition: (
      <>
        A topic is split into <T k="partition">partitions</T>, each its own log with its own offsets: the same idea as F10&apos;s shard, applied
        to a stream of messages. A message&apos;s key picks its partition with F10&apos;s {code('hash(key) mod N')}, so every message with the
        same key lands in the same partition, in the order it was sent.
      </>
    ),
    example: (
      <>
        Key = customer: Ana&apos;s o1, o3, o6 sit in P0 at offsets 0, 1, 2 and are always baked in that order. With no key (spread round-robin),
        o3 could land in P1 and be baked before o1. Across P0 and P1 there is no order at all: o2 (P1, offset 0) may be baked after o6 (P0,
        offset 2).
      </>
    ),
    gotcha: (
      <>
        Choose the count with headroom up front. Going from 4 to 5 partitions re-maps most keys (F10&apos;s mod-N trap), so for a while one
        customer&apos;s new messages and old messages sit in different partitions and can be read out of order.
      </>
    ),
  },
  {
    title: 'Consumer groups: one reader per partition',
    definition: (
      <>
        A <T k="group">consumer group</T> is a team of consumers sharing a topic. Each partition is read by {b('at most one')} consumer in the
        group, so its order is kept. Different groups each get every message, with their own bookmarks.
      </>
    ),
    example: (
      <>
        4 partitions and 6 consumers in {code('kitchen')}: {b('4')} work and {b('2')} sit idle. With 3 consumers, one owns 2 partitions and does
        twice the others&apos; share. Group {code('receipts')} also reads all 4 partitions; it doesn&apos;t take anything away from{' '}
        {code('kitchen')}.
      </>
    ),
    gotcha: (
      <>
        A group&apos;s parallelism is capped by the partition count. More consumers than partitions is wasted money; when a consumer joins or
        leaves, partitions are handed around again (a rebalance) and reading pauses briefly.
      </>
    ),
  },
  {
    title: 'Consumer lag: the backlog arithmetic',
    definition: (
      <>
        <T k="lag">Consumer lag</T> is how far a group is behind: newest offset − its committed offset. It grows by {b('(in − out)')} every
        second, and shrinks by {b('(out − in)')} once arrivals slow down.
      </>
    ),
    example: (
      <>
        In 450 messages/s, out 300/s for a 5-minute rush: (450 − 300) × 300 s = {b('45,000')} behind. Afterwards arrivals drop to 60/s, so it
        drains at 300 − 60 = 240/s: 45,000 ÷ 240 = {b('187.5 s')}.
      </>
    ),
    gotcha: (
      <>
        A count alone doesn&apos;t say how late you are: 45,000 is 2.5 minutes at 300/s but 12.5 hours at 1/s. Watch how old the oldest unread
        message is, and whether lag is still rising.
      </>
    ),
  },
  {
    title: 'Delivery guarantees: commit timing',
    definition: (
      <>
        A consumer processes messages, then commits its offset every few seconds. Commit <em>after</em> processing and a crash redoes the
        uncommitted messages: <T k="atLeastOnce">at-least-once delivery</T>. Commit <em>before</em> and a crash skips them: at-most-once, which
        loses work silently. &quot;Exactly-once&quot; exists only with extra machinery (M05 and later).
      </>
    ),
    example: (
      <>
        A consumer does 75 messages/s and commits every 5 s. It crashes just before a commit: 75 × 5 = {b('375')} messages were done but not
        committed. At-least-once: the replacement redoes all {b('375')} (duplicates). At-most-once: those 375 were committed before processing and
        are {b('lost')}.
      </>
    ),
    gotcha: (
      <>
        You can&apos;t avoid the duplicates, so make them harmless. Give each message a unique id (F16) and make the consumer idempotent (F02,
        F06): {code('INSERT INTO processed(msg_id) …')} with a unique constraint, and skip the message if the insert fails; or{' '}
        {code("UPDATE orders SET status = 'baked' WHERE id = 'o5' AND status = 'paid'")}, which changes {b('0')} rows the second time.
      </>
    ),
  },
  {
    title: 'Poison messages and the dead-letter queue',
    definition: (
      <>
        A poison message fails every time it is processed (a missing field, a price of {code('"abc"')}). Retrying it forever blocks its
        partition, because the bookmark can&apos;t move past it. A <T k="dlq">dead-letter queue</T> (DLQ) is where you park it after a few
        tries, then commit and move on.
      </>
    ),
    example: (
      <>
        P1 gets 75 messages/s. A poison message at the front, retried for 10 minutes: 75 × 600 = {b('45,000')} messages stuck behind it in P1,
        while P0 is fine. With &quot;3 tries, then DLQ&quot; (indicative) the stall lasts seconds and {b('1')} message waits for a human.
      </>
    ),
    gotcha: (
      <>
        Only park messages that will <em>never</em> succeed. If the database is down, every message fails, and a DLQ rule would dump the whole
        stream there: retry those with growing pauses instead. A DLQ nobody watches is data loss with extra steps.
      </>
    ),
  },
];

export const MYTHS: { myth: string; truth: ReactNode }[] = [
  {
    myth: 'Adding a queue makes the system faster.',
    truth:
      "It makes the producer's reply faster; the work still takes as long. If 450 messages/s arrive and consumers finish 300/s, the backlog grows by 150/s: 540,000 messages after one hour.",
  },
  {
    myth: 'Lag is growing, so add more consumers.',
    truth:
      'Only up to the partition count. With 3 partitions, consumers 4, 5 and 6 sit idle and the lag keeps growing at the same rate (Play: Too many bakers).',
  },
  {
    myth: 'Kafka processes each message exactly once.',
    truth:
      'By default consumers commit every few seconds after processing, so a crash redoes everything since the last commit: 375 messages in the toy example. Assume duplicates and make consumers idempotent.',
  },
  {
    myth: 'Kafka keeps all my messages in order.',
    truth:
      'Only inside one partition. Two messages with different keys can be read in either order, so put everything that must stay in order under one key.',
  },
];

// ---------- Play ----------

export const CONCEPT: ReactNode = (
  <>
    You set how many order messages arrive per second during a 5-minute lunch rush, how many partitions the topic has, how many consumers are in
    the kitchen group, and whether one consumer crashes. The sandbox shows which consumers own which partitions, how fast the group drains, how
    far behind it falls, how long it takes to catch up after the rush, and how many messages get processed twice after a crash. One idea:{' '}
    {b('a group drains at most one consumer per partition, so lag grows by (in − out) every second, and a crash redoes everything since the last commit.')}
  </>
);

export const WORKLOAD: string[] = [
  'The orders topic gets IN messages/s for a 300 s lunch rush, then 60 messages/s afterwards.',
  'Keys are spread evenly, so each partition gets exactly IN ÷ P messages/s.',
  'Each consumer handles 100 messages/s (10 ms per message, one at a time).',
  "Partitions are handed out like Kafka's default: as evenly as possible by count, never by load. With A active consumers, P mod A of them own one extra partition.",
  'Consumers commit their offset every 5 s, after processing (at-least-once).',
  'The crash (when on): consumer 1, which owns the most partitions, crashes at the end of the rush just before its next commit (the worst case). A replacement restarts from its last committed offset.',
  'The sandbox starts with no backlog.',
];

export const WORKLOAD_NOTE =
  'All figures are indicative toy numbers chosen so the arithmetic is easy to check by hand. Real brokers vary widely.';

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'Too many bakers', input: { inRate: 600, p: 3, c: 6, crash: false } },
  { name: 'Lunch rush', input: { inRate: 450, p: 6, c: 3, crash: false } },
  { name: 'Crash before commit', input: { inRate: 300, p: 4, c: 4, crash: true } },
];

export const PRESET_TABLES: { name: string; rows: [string, string, string][] }[] = [
  {
    name: 'Too many bakers',
    rows: [
      ['Active / idle', 'min(6, 3) = 3; 6 − 3', '3 active · 3 idle'],
      ['Ownership', '3 mod 3 = 0 → 1 partition each', 'kHi = 1, nHi = 3, nLo = 0'],
      ['Busiest consumer', '600 × 1 / 3 = 200/s > 100', '200/s of 100 · falling behind (saturated)'],
      ['Drain rate', '3 × min(200, 100)', '300 of 300 msg/s · 3 idle'],
      ['Lag growth', '600 − 300', '+300/s · falling behind'],
      ['Backlog', '3 × (200 − 100) × 300', '90,000 messages'],
      ['Time to drain', 'dHi = 100 − 60 × 1/3 = 80; 30,000 ÷ 80', '375 s (bad)'],
      ['Duplicates', 'crash off', 'off'],
    ],
  },
  {
    name: 'Lunch rush',
    rows: [
      ['Active / idle', 'min(3, 6) = 3', '3 active · 0 idle'],
      ['Ownership', '6 mod 3 = 0 → 2 partitions each', 'kHi = 2, nHi = 3, nLo = 0'],
      ['Busiest consumer', '450 × 2 / 6 = 150/s > 100', '150/s of 100 · falling behind (saturated)'],
      ['Drain rate', '3 × 100', '300 of 300 msg/s · 0 idle'],
      ['Lag growth', '450 − 300', '+150/s · falling behind'],
      ['Backlog', '3 × 50 × 300', '45,000 messages'],
      ['Time to drain', 'dHi = 100 − 60 × 2/6 = 80; 15,000 ÷ 80 (check: 45,000 ÷ (300 − 60) = 187.5)', '187.5 s (warn)'],
      ['Duplicates', 'crash off', 'off'],
    ],
  },
  {
    name: 'Crash before commit',
    rows: [
      ['Active / idle', 'min(4, 4) = 4', '4 active · 0 idle'],
      ['Busiest consumer', '300 × 1 / 4 = 75/s', '75/s of 100 · 75% (warn)'],
      ['Drain rate', '4 × min(75, 100) = 300', '300 of 400 msg/s · 0 idle'],
      ['Lag growth', '300 − 300', '0 · keeping up'],
      ['Backlog / time to drain', 'nothing behind', '0 messages · 0 s'],
      ['Duplicates', '75 × 5', '375 redone'],
    ],
  },
];

export const DEFAULT_NOTE =
  'Default state (200 msg/s, 4 partitions, 4 consumers, crash off): drain 200 of 400 msg/s · 0 idle, busiest 50/s of 100 · 50% (ok), lag 0 · keeping up, backlog 0, drain 0 s, duplicates off.';

export const MISSIONS: string[] = [
  'Load Too many bakers: 3 of 6 consumers are idle and lag grows +300/s (90,000 behind, 375 s to drain). Raise Consumers to 12: nothing changes except 9 idle. Now raise Partitions to 12: all 12 consumers work at 50/s (50%) and lag is 0. Partitions, not consumers, set the ceiling.',
  'Load Lunch rush: +150/s, 45,000 behind, 187.5 s to drain. Set Consumers to 4: drain rises to 350/s and the backlog falls to 30,000, but time to drain stays 187.5 s, because 6 partitions over 4 consumers leaves two consumers with 2 partitions at 150/s each. Set Consumers to 6: 450 of 600, busiest 75/s (75%), lag 0.',
  'Load Crash before commit: the replacement redoes 375 messages. Set Partitions and Consumers both to 6: each consumer does 50/s, so a crash redoes 250. Fewer, never zero: the fix is an idempotent consumer, not a luckier crash.',
];

export const MISSION_ARITHMETIC =
  '(1) P 3, C 12: A = 3, same as the preset, idle 9. P 12, C 12: A = 12, load 600 ÷ 12 = 50/s, out 600, capacity 1,200. (2) C 4: A = 4, 6 mod 4 = 2 → nHi = 2 own 2 partitions (450 × 2/6 = 150/s), nLo = 2 own 1 (75/s); out = 2 × 100 + 2 × 75 = 350; lag 100/s; backlog 2 × 50 × 300 = 30,000; dHi = 100 − 60 × 2/6 = 80; 15,000 ÷ 80 = 187.5 s. C 6: 450 ÷ 6 = 75/s, out 450 of 600. (3) 300 ÷ 6 = 50/s × 5 s = 250.';

// ---------- Compare & Bridge ----------

export const RULE_OF_THUMB: ReactNode[] = [
  'Use a queue when each message is one job for one worker and then done; use a log when several teams read the same events, or you need replay or per-key order.',
  "Size partitions from peak rate ÷ one consumer's rate with headroom, key by whatever must stay in order, and never run more consumers than partitions in one group.",
  'Assume every message can arrive twice: make consumers idempotent, watch lag as time behind, and park messages that always fail in a dead-letter queue.',
];

export const TOOLS_NOTE = 'Indicative; from memory, not verified against sources.';

export const TOOLS: { tool: string; kind: ReactNode; good: ReactNode; watch: ReactNode }[] = [
  {
    tool: 'Apache Kafka (oss; managed as Confluent Cloud, Amazon MSK)',
    kind: 'The classic log: topics split into partitions, consumer groups with committed offsets, retention 7 days by default (indicative).',
    good: 'Many groups reading the same events, replay, per-key order, very high throughput.',
    watch:
      "Brokers to run and partition counts to plan; a group's parallelism is capped by partitions; duplicates on crash unless consumers are idempotent.",
  },
  {
    tool: 'RabbitMQ (oss)',
    kind: 'A classic message queue: producers publish to exchanges that route into queues; consumers ack each message.',
    good: 'Flexible routing, per-message acks and retries, low latency for job-style work.',
    watch: 'Acked messages are gone (no replay in classic queues); very long backlogs make it slower (indicative).',
  },
  {
    tool: 'Amazon SQS (managed)',
    kind: 'A fully managed queue: a message is hidden while a consumer works on it (visibility timeout) and redelivered if not deleted.',
    good: 'Nothing to run, scales without partitions, built-in dead-letter queue after N receives.',
    watch:
      'Standard queues deliver at least once and only roughly in order (FIFO queues trade throughput for order); messages kept 4 days by default, 14 max (indicative).',
  },
  {
    tool: 'Google Cloud Pub/Sub (managed)',
    kind: 'A managed topic where each subscription gets its own copy of every message.',
    good: 'Several teams reading the same events without running brokers; dead-letter topics.',
    watch: 'At-least-once by default; order only per ordering key, and only when you turn it on.',
  },
  {
    tool: 'Redis Streams (oss)',
    kind: (
      <>
        A log-like data structure inside Redis with consumer groups ({code('XADD')}, {code('XREADGROUP')}, {code('XACK')}).
      </>
    ),
    good: 'Small to medium streams when you already run Redis; very low latency.',
    watch: (
      <>
        Lives in RAM, so you must trim it ({code('MAXLEN')}); durability depends on Redis&apos;s persistence settings.
      </>
    ),
  },
  {
    tool: 'Amazon Kinesis Data Streams (managed)',
    kind: 'A managed log split into shards (its word for partitions).',
    good: 'Kafka-style replay and ordering without running brokers.',
    watch: 'Fixed limits per shard (about 1 MB/s or 1,000 records/s in, indicative); retention 24 h by default.',
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-05-logs-and-queues',
  translations: [
    {
      intuition: '"Write the order on the next numbered line and keep the book a week"',
      mastery: "Append-only log with retention as the replay budget (and the consumer's lag deadline)",
    },
    {
      intuition: '"Each team keeps its own bookmark"',
      mastery: 'Per-consumer-group committed offsets; delivery semantics decided by commit timing',
    },
    {
      intuition: '"Bakers beyond the number of page stacks stand around"',
      mastery: 'Consumer-group parallelism capped by partition count P',
    },
    {
      intuition: '"Orders pile up faster than they\'re baked"',
      mastery: 'Consumer lag, read as age and trend, as the freshness target of everything downstream',
    },
    {
      intuition: '"Baking the same cake twice must be harmless"',
      mastery: 'Idempotent consumer with a dedup key; exactly-once needs transactions (later chapters)',
    },
    {
      intuition: '"One unreadable order blocks its whole stack"',
      mastery: 'Poison message, per-partition head-of-line blocking, DLQ with a max-retry count',
    },
  ],
  changes: [
    "Partition count is chosen from peak rate × time per message ÷ a target utilisation, with 2–4× headroom, because it can't be lowered later and raising it re-maps keys.",
    'Durability becomes a per-topic setting: how many copies (F09) must confirm a write before "saved", trading lost messages against refused writes when copies fall behind.',
    'Consumers joining and leaving trigger rebalances that pause partitions, so deploys, crashes and slow handlers show up as lag spikes, and lag is alerted on as age, not count.',
  ],
};

// ---------- Practice ----------

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${ID}-q1`,
    kind: 'scenario',
    question:
      'A campus ordering app emits an "order placed" event. Three teams need every event: the kitchen display, email receipts, and analytics, which wants to re-run the last 3 days whenever it fixes a bug in its reports. What should carry the events?',
    options: [
      { id: 'a', text: "One queue that all three teams' consumers read from." },
      { id: 'b', text: 'A log (a Kafka topic) with 7-day retention and one consumer group per team.', correct: true },
      { id: 'c', text: 'Three separate queues, with the order service writing each event to all three.' },
      { id: 'd', text: "The order service calls the three teams' APIs directly, one after another." },
    ],
    hint: 'Who gets a message when several consumers share one queue? And what is left in a queue after a message is acked?',
    explanation: (
      <>
        A log gives each group its own bookmark over the same messages and keeps them 7 days, so analytics can move its offset back 3 days and
        re-read (B). One shared queue (A) makes the teams <em>competing</em> consumers: each event goes to only one of them, so the kitchen sees
        about a third of the orders. Three queues (C) gets every event to every team, but acked messages are deleted, so analytics can&apos;t
        replay, and the order service must write 3 times and handle one write failing. Direct calls (D) make every order wait for the slowest
        team, and if email is down, ordering fails.
      </>
    ),
  },
  {
    id: `${ID}-q2`,
    kind: 'scenario',
    question:
      'A topic has 4 partitions and receives 450 messages/s. Its group has 3 consumers, each handling 100 messages/s, and lag keeps growing. The team scales to 8 consumers. What happens?',
    options: [
      { id: 'a', text: 'Lag stops growing: 8 × 100 = 800/s is well above 450/s.' },
      {
        id: 'b',
        text: 'Only 4 consumers get partitions; each gets 112.5/s against a capacity of 100/s, so lag still grows by 50/s while 4 consumers sit idle.',
        correct: true,
      },
      { id: 'c', text: 'Each partition is shared by 2 consumers, so the group handles 800/s.' },
      { id: 'd', text: 'Lag grows faster than before, because 8 consumers spend their time coordinating.' },
    ],
    hint: 'How many consumers in one group can read a single partition?',
    explanation: (
      <>
        At most one consumer per partition, so 4 of 8 work, each with 450 ÷ 4 = 112.5/s; the group finishes 4 × 100 = 400/s and lag grows by 450
        − 400 = 50/s (B). The fix is more partitions, ideally chosen with headroom before you need them. A counts consumers that never receive a
        partition. C is how a classic queue&apos;s competing consumers work, not a log&apos;s consumer group. D is wrong: lag still shrinks from
        150/s (3 consumers finished 300/s) to 50/s; the idle consumers just add nothing.
      </>
    ),
  },
  {
    id: `${ID}-q3`,
    kind: 'scenario',
    question:
      'A receipt consumer handles 20 messages/s, sends an email for each, and commits its offset every 10 s, after processing. It crashes 8 s after its last commit. What happens, and what is the best fix?',
    options: [
      { id: 'a', text: 'Nothing goes wrong: Kafka delivers each message exactly once.' },
      {
        id: 'b',
        text: 'About 160 customers get a second receipt; record each message id as sent (unique constraint) and skip ids already recorded.',
        correct: true,
      },
      { id: 'c', text: 'About 160 customers get a second receipt; fix it by committing the offset before sending each email.' },
      { id: 'd', text: 'About 200 customers get a second receipt; committing every 1 s fixes it completely.' },
    ],
    hint: 'How many emails were sent since the last commit? Where will the replacement start reading?',
    explanation: (
      <>
        20 × 8 = 160 emails were sent but not committed, so the replacement re-reads and re-sends them (B); recording the message id (F16) and
        skipping known ids makes the consumer idempotent, so the redo is harmless. A is wrong: commit-after-processing is at-least-once, and
        duplicates are normal. C swaps duplicates for loss: committed-then-crashed messages are skipped, so up to 160 customers get <em>no</em>{' '}
        receipt (at-most-once). D uses the full 10 s instead of the 8 s that actually passed, and committing every second only shrinks the redo to
        at most 20; it never reaches zero.
      </>
    ),
  },
  {
    id: `${ID}-q4`,
    kind: 'scenario',
    question:
      'One order message has the price "abc". The consumer throws an error, retries it, and throws again, forever. Lag on partition 2 climbs by 75/s while the other partitions are fine. What is the best fix?',
    options: [
      { id: 'a', text: 'Add consumers to the group so partition 2 gets more help.' },
      { id: 'b', text: 'Catch the error and skip the message silently, committing past it.' },
      {
        id: 'c',
        text: 'After a few tries (say 3), send it to a dead-letter queue, commit past it, and alert someone to look at the dead-letter queue.',
        correct: true,
      },
      { id: 'd', text: 'Increase retention to 30 days so nothing is lost while it keeps retrying.' },
    ],
    hint: 'Will this message ever succeed? What is the bookmark of partition 2 waiting for?',
    explanation: (
      <>
        A poison message never succeeds, and partition 2&apos;s offset can&apos;t move past it, so every message behind it waits; parking it in a
        DLQ unblocks the partition and keeps the bad order for a human to fix (C). A can&apos;t help: partition 2 has at most one consumer in the
        group, and that consumer is stuck on the same message. B unblocks the partition but loses the order with no trace. D keeps the stuck
        messages longer but they still aren&apos;t processed: lag keeps growing at 75/s, 6,480,000 messages a day.
      </>
    ),
  },
];

export const DESIGN = {
  id: `${ID}-design`,
  prompt: (
    <>
      &quot;CampusEats&quot; lets students order food from campus restaurants. It has {b('10,000')} users today and plans for{' '}
      {b('1,000,000')}. Every order produces 4 events (placed, paid, ready, picked up). Three consumers need them: the {b('kitchen display')}{' '}
      (all 4 events), {b('email receipts')} (&quot;placed&quot; only) and {b('analytics')} (all events, and must be able to re-read the last week
      after a bug fix). Choose queue vs log, the partition key ({code('order_id')} or {code('restaurant_id')}) and count with headroom, how many
      consumers each group needs, the retention storage, and how duplicates are made harmless. Show the arithmetic, and say what happens if the
      email provider is down for 30 minutes at peak.
    </>
  ),
  requirements: [
    '1 order per user per day. Each event is 1 KB.',
    'Lunch peak is 10× the daily average (F08).',
    'Keep events 7 days, 3 copies (F09).',
    'The biggest restaurant takes 30% of all orders.',
    "Per consumer: kitchen display 5 ms per event (200/s); analytics 1 ms per event (1,000/s); email sends 10 at a time, 100 ms each (F06's async I/O), so 100/s.",
    'Run consumers at ≤ 70% at peak.',
    'All numbers are indicative.',
  ],
  walkthrough: [
    "Today (10,000 users). 10,000 orders × 4 = 40,000 events/day ÷ 86,400 ≈ 0.46/s, peak ≈ 4.6/s; 40 MB/day. A managed service (Pub/Sub, or a small hosted Kafka) is plenty; a jobs table (F06) could carry it too, but analytics' replay need already points to a log.",
    'At 1,000,000 users. 1,000,000 × 4 = 4,000,000 events/day ÷ 86,400 = 46.3/s average, 463/s at peak.',
    "Queue or log. Three groups need the same events and analytics needs a week of replay: a log with one consumer group per team. A queue would need three copies of every event and still couldn't replay.",
    "Partition key. order_id keeps each order's 4 events in order (paid never before placed) and spreads evenly. restaurant_id would put the big restaurant's 30% on one partition: 0.3 × 463 = 139/s, 69% of one kitchen consumer; at 2× growth 278/s, over the 200/s one consumer can do, and that partition can't be split across consumers. Choose order_id.",
    'Consumers per group. Kitchen: 463 ÷ (200 × 0.7) = 3.3 → 4. Email: "placed" is 1 in 4 → 115.7/s ÷ (100 × 0.7) = 1.65 → 2. Analytics: 463 ÷ (1,000 × 0.7) = 0.66 → 1.',
    "Partition count. The biggest group needs 4; adding partitions later re-maps keys (F10), so start at 12: kitchen can grow to 12 consumers (2,400/s, 5× today's peak) without re-partitioning. With 4 kitchen consumers each owns 3 partitions: 463 ÷ 4 = 115.7/s, 58% busy.",
    'Retention storage. 4,000,000 × 1 KB = 4 GB/day; × 7 = 28 GB; × 3 copies = 84 GB. Small: retention is about replay time, not disk.',
    "Duplicates. Commit after processing (at-least-once) and make each group idempotent using the unique event id (F16): the kitchen display upserts the order's status by (order_id, event_type); analytics drops repeated event ids when loading; email records receipt_sent_at on the order and skips if set, and passes the order id to the email provider as an idempotency key (F06). Messages that fail 3 times go to a dead-letter queue that someone is alerted about.",
    'Email provider down 30 min at peak. Lag grows by 115.7/s × 1,800 s = 208,333 messages, far inside 7 days of retention, and kitchen and analytics are untouched (their own offsets). When email returns, 2 consumers drain at 200 − 115.7 = 84.3/s: 2,473 s ≈ 41 min. Scale email to 6 consumers (possible because there are 12 partitions): 600 − 115.7 = 484.3/s → 430 s ≈ 7 min.',
  ],
  rubric: [
    'You chose a log because of multiple readers and replay, and said what a queue would cost.',
    'You picked a partition key by what must stay in order and showed the hot-restaurant arithmetic for the other key.',
    "You sized each group's consumers from peak ÷ per-consumer rate with headroom, and the partition count from the biggest group with room to grow.",
    'You computed retention storage including copies, and used lag arithmetic (in − out, then backlog ÷ (out − in)) for the outage.',
    'You made duplicates harmless per consumer with a concrete key and named a dead-letter queue for messages that always fail.',
  ],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'Producer', def: DEFS.producer },
  { term: 'Message broker', def: DEFS.broker },
  { term: 'Message queue', def: DEFS.queue },
  { term: 'Log', def: DEFS.log },
  { term: 'Offset', def: DEFS.offset },
  { term: 'Partition', def: DEFS.partition },
  { term: 'Consumer group', def: DEFS.group },
  { term: 'Consumer lag', def: DEFS.lag },
  { term: 'At-least-once delivery', def: DEFS.atLeastOnce },
  { term: 'Dead-letter queue', def: DEFS.dlq },
];
