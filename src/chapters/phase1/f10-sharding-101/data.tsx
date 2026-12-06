import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

const ID = 'f10-sharding-101';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  shard: "One slice of a table's rows, stored on its own machine; together the shards hold every row exactly once (before any replicas).",
  shardKey: "The column whose value decides which shard a row lives on (student_id); the same idea as F05's partition key, now picking a machine.",
  range: 'Giving each shard a continuous range of shard-key values (IDs 0-419, 420-839, …), so neighbouring keys live on the same shard.',
  hash: 'Scrambling the shard key with a hash and taking the remainder (hash(key) mod N) to pick a shard, so keys spread evenly but neighbours scatter.',
  hotKey: 'One key, or one narrow range like "today", that gets far more traffic than the rest and overloads the shard holding it.',
  scatter: 'Sending one query to every shard and merging the answers; it finishes only when the slowest shard replies.',
  consistent: 'Placing shards and keys on a circle and giving each key to the next shard clockwise, so adding a shard moves only about 1/(N+1) of the keys.',
  vnode: "One of many positions a single server takes on the consistent-hash ring, so each server's share evens out (explained in M01).",
  routing: 'The code or service that maps a key to its shard and the shard to a machine address, so the app never hard-codes where data lives.',
  rebalancing: 'Moving rows between shards when you add or remove one, by copying data while still serving traffic.',
} as const;

type DefKey = keyof typeof DEFS;

function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const code = (s: string) => <code className="font-mono text-xs">{s}</code>;
const b = (s: ReactNode) => <strong className="font-medium text-zinc-100">{s}</strong>;

export const PREREQS: ReactNode[] = [
  <>From F09: a replica is a full copy of the database. Every replica stores all the rows and applies every write.</>,
  <>
    From F05 and F04: a partition key decides where a row lives, and a range query ({code('WHERE id BETWEEN 4 AND 7')}) asks for
    neighbouring keys.
  </>,
  <>
    Modulo and F08&apos;s fan-out: {code('17 mod 5 = 2')}, and a request that waits on several servers finishes only when the slowest one
    replies.
  </>,
];

export const ANALOGY: ReactNode = (
  <>
    One exam hall can&apos;t seat 3,000 students, so the university splits them across halls: surnames A-F in Hall 1, G-M in Hall 2, and
    so on, until the hall for &quot;S&quot; overflows because so many surnames start with S (<T k="range">range</T>). Seating by the last
    digit of the student ID spreads everyone evenly (<T k="hash">hash</T>), but now a list &quot;by surname&quot; needs a runner to visit
    every hall. And if seats were assigned by &quot;ID mod 3&quot; and a 4th hall opens, the new rule &quot;ID mod 4&quot; sends most
    students to a different hall. The analogy breaks down on cost: students walk over in minutes, but moving a database&apos;s rows means
    copying terabytes while the halls stay open for exams.
  </>
);

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: (
      <>
        One database machine has a ceiling: its disk fills up, and it can only apply so many writes per second. Replicas (F09) don&apos;t
        help with either, because every copy holds all the data and applies every write.
      </>
    ),
  },
  {
    label: 'Fix',
    body: (
      <>
        Split the rows. Each <T k="shard">shard</T> holds a slice of them on its own machine, and a <T k="shardKey">shard key</T>{' '}
        (F05&apos;s partition key, now picking a machine) decides which slice a row belongs to. Three shards each hold about a third of the
        data and take about a third of the writes.
      </>
    ),
  },
  {
    label: 'When not to use it',
    body: (
      <>
        If one machine, maybe a bigger one (F03), still fits your data and writes with room to spare, don&apos;t shard. Queries that need
        several shards get slower, and transactions across shards are hard (F26). At 10,000 users one database is almost always enough.
      </>
    ),
  },
];

export const TRACE_TITLE = 'Toy setup: the 12 students, hash rule id mod 3. Request R1: GET /students/7.';

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Request arrives',
    detail: <>The app needs student 7. The 12 rows are split: S0 holds 0, 3, 6, 9; S1 holds 1, 4, 7, 10; S2 holds 2, 5, 8, 11. No machine has all 12.</>,
  },
  {
    label: 'Read the shard key',
    detail: (
      <>
        The <T k="routing">routing layer</T> looks at the shard key in the request: {code('student_id = 7')}.
      </>
    ),
  },
  {
    label: 'Compute the shard',
    detail: (
      <>
        {code('7 mod 3 = 1')} → {b('S1')}. A small table says S1 lives on machine {code('db-b')}.
      </>
    ),
  },
  {
    label: 'One shard answers',
    detail: (
      <>
        {code('db-b')} searches its {b('4')} rows (not 12) and returns 1 row. S0 and S2 never see the request.
      </>
    ),
  },
  {
    label: 'The price',
    detail: (
      <>
        &quot;Students with surname starting S&quot; has no shard key, so all {b('3')} shards are asked. If they reply in 5, 6 and 40 ms,
        you wait {b('40 ms')}: <T k="scatter">scatter-gather</T> waits for the slowest.
      </>
    ),
  },
];

/** Toy dataset: 12 students on 3 shards, range rule vs hash rule. */
export const TOY_TABLE: { shard: string; range: string; hash: string }[] = [
  { shard: 'S0', range: '0, 1, 2, 3', hash: '0, 3, 6, 9' },
  { shard: 'S1', range: '4, 5, 6, 7', hash: '1, 4, 7, 10' },
  { shard: 'S2', range: '8, 9, 10, 11 (and every newer ID)', hash: '2, 5, 8, 11' },
];

export const TOY_CAPTION = 'Toy dataset: 12 students (IDs 0-11) on 3 shards. R1 "get student 7"; R2 "list students 4-7".';

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: "Why one machine isn't enough",
    definition: (
      <>
        A single database machine has a fixed disk and a fixed number of writes it can apply per second. When your data or your write rate
        passes either limit, you must split the data, because adding copies doesn&apos;t add room.
      </>
    ),
    example: (
      <>
        One machine (indicative): 2 TB disk, 5,000 writes/s. Your app: 3 TB of data, 8,000 writes/s. With 2 replicas, each still needs 3 TB
        and must apply all 8,000 writes/s. With 3 shards: 3 ÷ 3 = {b('1 TB')} and 8,000 ÷ 3 ≈ {b('2,667 writes/s')} each, both under the
        limits.
      </>
    ),
    gotcha: (
      <>
        Sharding and replication solve different problems and are usually combined: each shard is usually also replicated (see F09). Below
        the limits, a bigger machine (F03) is far simpler.
      </>
    ),
  },
  {
    title: 'Shard and shard key',
    definition: (
      <>
        A shard is one slice of a table&apos;s rows, stored on its own machine. The shard key is the column whose value picks the slice: the
        same idea as F05&apos;s partition key, now deciding which machine holds the row.
      </>
    ),
    example: (
      <>
        Shard key {code('student_id')}, rule {code('id mod 3')}: student 7 → 7 mod 3 = 1 → S1; student 9 → 0 → S0. The 12 students split{' '}
        {b('4 / 4 / 4')}, and every row lives on exactly one shard.
      </>
    ),
    gotcha: (
      <>
        The shard key is very hard to change later: a new key means moving almost every row. And any query that doesn&apos;t name the key
        must ask every shard.
      </>
    ),
  },
  {
    title: 'Range sharding',
    definition: (
      <>
        <T k="range">Range sharding</T> gives each shard a continuous range of shard-key values, like surnames A-F in Hall 1. Neighbouring
        keys live together, so a range query reads one shard.
      </>
    ),
    example: (
      <>
        S0 = IDs 0-3, S1 = 4-7, S2 = 8 and up. R2 &quot;students 4-7&quot; → {b('1')} shard (S1). But new students get IDs 12, 13, 14, …
        and all of them land on S2: {b('100%')} of new sign-ups go to 1 of 3 shards.
      </>
    ),
    gotcha: (
      <>
        Any key that grows over time (IDs, timestamps, &quot;today&quot;) makes the newest range the hot range. Surnames have the same
        problem in the analogy: the &quot;S&quot; hall fills first.
      </>
    ),
  },
  {
    title: 'Hash sharding',
    definition: (
      <>
        <T k="hash">Hash sharding</T> scrambles the shard key with a hash function and takes the remainder: shard = hash(key) mod N. Keys
        spread evenly, and neighbouring keys land on different shards.
      </>
    ),
    example: (
      <>
        With hash = the ID itself and N = 3: S0 {'{0, 3, 6, 9}'}, S1 {'{1, 4, 7, 10}'}, S2 {'{2, 5, 8, 11}'}: {b('4 / 4 / 4')}. New
        sign-ups 12, 13, 14 go to S0, S1, S2 in turn, so new writes spread too. (Real systems scramble the ID first; this toy uses the ID
        itself so you can do the arithmetic.)
      </>
    ),
    gotcha: (
      <>
        R2 &quot;students 4-7&quot;: 4 → S1, 5 → S2, 6 → S0, 7 → S1, so all {b('3')} shards must answer. Even spread costs you cheap range
        queries.
      </>
    ),
  },
  {
    title: 'Scatter-gather',
    definition: (
      <>
        When a query can&apos;t be tied to one shard, the router sends it to every shard and merges the answers (scatter-gather). It
        finishes only when the slowest shard replies.
      </>
    ),
    example: (
      <>
        &quot;Surname starts with S&quot; on 3 shards: replies in 5, 6 and 40 ms → {b('40 ms')}. F08&apos;s fan-out tail: if each shard is
        slow 1% of the time, a 10-shard query is slow 1 − 0.99<sup>10</sup> ≈ {b('9.6%')} of the time.
      </>
    ),
    gotcha: (
      <>
        More shards make scatter-gather worse, not better: more replies to wait for. Pick the shard key so your most common query names it
        and hits one shard.
      </>
    ),
  },
  {
    title: 'Hot keys and skew',
    definition: (
      <>
        Skew means some shards get far more traffic than their fair share (1/N). The extreme case is a <T k="hotKey">hot key</T>: one key,
        such as a celebrity&apos;s profile, that is so popular its shard overloads no matter how many shards you have.
      </>
    ),
    example: (
      <>
        1,000 reads/s, 3 shards, one key gets 40%. Its shard: 400 + 600 ÷ 3 = {b('600/s')} vs a fair 333/s ({b('1.8×')}). With 6 shards: 400
        + 600 ÷ 6 = {b('500/s')} vs a fair 167/s ({b('3.0×')}). If a shard serves 400/s (indicative), both are over.
      </>
    ),
    gotcha: (
      <>
        Adding shards shrinks everyone else&apos;s share but never splits one key. Fixes target that key: keep copies of it in a cache (F12)
        or split it into several keys (M01).
      </>
    ),
  },
  {
    title: 'The mod-N trap and the consistent-hash ring',
    definition: (
      <>
        With hash mod N, changing N changes almost every key&apos;s remainder, so most keys move. <T k="consistent">Consistent hashing</T>{' '}
        puts shards and keys on a circle and gives each key to the next shard clockwise, so a new shard takes keys only from its one
        neighbour.
      </>
    ),
    example: (
      <>
        12 keys, mod 3 → mod 4: a key stays only if both remainders match, which holds for keys 0, 1, 2 only: {b('9 of 12 move (75%)')}.
        Ring of positions 0-11 with A at 3, B at 7, C at 11 (A owns 0-3, B 4-7, C 8-11). Add D at 6: D takes 4, 5, 6 from B:{' '}
        {b('3 of 12 move (25%)')}.
      </>
    ),
    gotcha: (
      <>
        With few shards the ring is lumpy: after D joins, B owns just key 7 while A and C own 4 each. Real rings give each server many
        positions, called <T k="vnode">virtual nodes</T>, to even this out (details in M01).
      </>
    ),
  },
  {
    title: 'Routing layer and rebalancing',
    definition: (
      <>
        The routing layer turns a key into a shard and a shard into a machine address, so the app never hard-codes where data lives.{' '}
        <T k="rebalancing">Rebalancing</T> is moving rows between shards when you add or remove one, while still serving traffic.
      </>
    ),
    example: (
      <>
        Rule {code('id mod 3')} plus a table {'{S0: db-a, S1: db-b, S2: db-c}'}: id 7 → S1 → db-b. Moving 3 TB from 3 to 4 shards at 100
        MB/s (indicative): mod-N moves 75% = 2.25 TB → 22,500 s ≈ {b('6.25 h')}; a ring moves 25% = 0.75 TB → 7,500 s ≈ {b('2.1 h')}.
      </>
    ),
    gotcha: (
      <>
        While rows are being copied, the router must know which copy is current, or a request goes to the old machine and misses the row.
        That is why the shard table is changed carefully, in steps.
      </>
    ),
  },
];

export const MYTHS: { myth: string; truth: ReactNode }[] = [
  {
    myth: 'Sharding makes every query faster.',
    truth: (
      <>
        A lookup by the shard key gets faster because it asks one smaller shard. A query without the shard key gets slower: it must ask
        every shard and wait for the slowest, so on 10 shards that are each slow 1% of the time it is slow 1 − 0.99<sup>10</sup> ≈ 9.6% of
        the time (F08&apos;s fan-out tail).
      </>
    ),
  },
  {
    myth: 'More shards fix a hot shard.',
    truth:
      'They lower the average, not the hottest key. With 40% of 1,000 reads/s on one key, going from 3 to 6 shards takes its shard from 600/s to 500/s, still over a 400/s machine.',
  },
  {
    myth: "Start with hash mod N; we'll just add servers later.",
    truth:
      'Going from 3 to 4 shards moves 75% of all rows; from 8 to 9, about 89%. Choose a scheme that moves little (a ring, or many more slices than machines) before you need to grow.',
  },
  {
    myth: 'Big companies shard, so I should shard from day one.',
    truth:
      'Sharding costs you cross-shard queries, harder transactions (F26) and data moves. A campus app with 10,000 users fits on one machine for years.',
  },
];

export const CONCEPT: ReactNode = (
  <>
    The sandbox splits 1,680 students (IDs 0-1,679, handed out in sign-up order, so a higher ID is a newer student) across 2-8 shards.
    Pick how keys are split, optionally add one more shard, and make one key popular. It counts keys per shard, traffic on the busiest
    shard, keys that move, and how many shards a range query has to ask. The hash value is{' '}
    <code className="font-mono text-xs">p(k) = (23 × k) mod 1680</code>, which shuffles 0-1,679 so every value is used once; it stands in
    for a real hash. The next sign-ups will be 1,680, 1,681, … All capacities (1,000 reads/s in total, 400/s per shard) are indicative toy
    numbers.
  </>
);

export const RULES: { strategy: string; before: string; after: string }[] = [
  {
    strategy: 'Range',
    before: 'b = 1680 / N; S_i owns IDs [i·b, (i+1)·b); the last shard also owns every new ID ≥ 1,680.',
    after: 'Split the newest range in half: S_N takes IDs [1680 − b/2, 1680) and all new IDs; nothing else moves.',
  },
  {
    strategy: 'Hash mod N',
    before: 'shard = p(k) mod N.',
    after: 'shard = p(k) mod (N+1).',
  },
  {
    strategy: 'Hash ring',
    before:
      'Shard S_i sits at ring position 0, 840, 420, 1260, 210, 1050, 630, 1470, 105 (i = 0 to 8). A key goes clockwise to the first position ≥ p(k); if there is none, it wraps to S0.',
    after: 'S_N appears at its position; existing positions do not move.',
  },
];

export const RING_NOTE =
  'The positions halve the gaps in order (½, ¼, ¾, ⅛, …), so the ring is perfectly even at N = 2, 4 and 8 and lumpy in between, on purpose: that is what virtual nodes fix.';

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'Open a 4th hall (mod-N)', input: { strategy: 'mod', shards: 3, add: true, hotPct: 0 } },
  { name: 'Seat by sign-up order', input: { strategy: 'range', shards: 4, add: false, hotPct: 0 } },
  { name: 'The celebrity', input: { strategy: 'ring', shards: 4, add: false, hotPct: 40 } },
];

export const MISSIONS: string[] = [
  'Load Open a 4th hall (mod-N): 1,260 of 1,680 keys move (75%). Switch Strategy to Hash ring: only 420 (25%) move, to the same 420 / 420 / 420 / 420 layout. Now turn Add one shard off: the 3-shard ring is lumpy (840 / 420 / 420), S0 carries 50% of reads, 500/s, over capacity, imbalance 1.50×; that lumpiness is why real rings use virtual nodes.',
  'Load Seat by sign-up order: the range query asks 1 shard, but 100% of new sign-ups land on S3. Switch to Hash mod N: the range query now asks 4 shards and new sign-ups drop to 25% per shard. Switch back to Range and turn Add one shard on: only 210 keys (12.5%) move, yet new sign-ups are still 100% on the new S4.',
  "Load The celebrity: S0 is at 550/s, saturated, imbalance 2.20×. Raise Shards to 8: S0 is still 475/s, saturated (0.4 + 0.6 × 210/1680 = 0.475), and imbalance gets worse, 3.80×. Now set Hot-key share to 0%: 125/s · 31.3%, imbalance 1.00×. Shards can't split one key.",
];

export const RULE_OF_THUMB: ReactNode[] = [
  "Don't shard until one machine (even a bigger one) can't hold your data or your writes with room to spare.",
  'Pick the shard key your most common query names, so it hits one shard; hash it for even spread, use ranges only if range queries matter more than new-key hot spots.',
  <>
    Never use plain {code('hash mod N')} if N will change: use a ring or many more slices than machines, and plan for hot keys separately.
  </>,
];

export const TOOLS_NOTE = 'Indicative; written from memory, not checked against vendor docs.';

export const TOOLS: { tool: string; kind: ReactNode; good: ReactNode; watch: ReactNode }[] = [
  {
    tool: 'Vitess (oss)',
    kind: 'Sharding layer in front of many MySQL servers; a router (VTGate) sends each query to the right shard',
    good: 'Keeping MySQL while growing past one machine; built-in resharding workflows',
    watch: 'Queries across shards are limited and slow; you design the shard key ("vindex") up front',
  },
  {
    tool: 'Citus (oss, PostgreSQL extension)',
    kind: 'Turns PostgreSQL into a sharded database: tables are hash-distributed by a distribution column',
    good: 'Plain SQL on many machines; joins stay fast when tables share the same shard key (co-location)',
    watch: 'Joins on other columns become cross-shard; shard count (default 32, indicative) is chosen per table',
  },
  {
    tool: 'MongoDB sharded clusters (oss)',
    kind: <>MongoDB&apos;s sharding feature: data split into chunks by a ranged or hashed shard key, routed by {code('mongos')}, moved by a balancer</>,
    good: 'Splitting and moving chunks automatically as data grows',
    watch: 'Queries without the shard key go to every shard; a rising key (timestamps, ObjectIds) with ranged sharding sends all inserts to one shard',
  },
  {
    tool: 'CockroachDB (oss / managed)',
    kind: 'Distributed SQL database that splits tables into key-ordered ranges (about 512 MiB each, indicative) and moves them automatically',
    good: 'Automatic splitting and rebalancing; range scans stay ordered',
    watch: 'Sequential primary keys make the newest range hot; it recommends UUIDs or hash-sharded indexes',
  },
  {
    tool: 'Elasticsearch (oss)',
    kind: <>Search engine; each index is split into primary shards, document → shard by {code('hash(_routing) mod shards')}</>,
    good: 'Searching across many machines in parallel',
    watch: 'The primary shard count is fixed at index creation (changing it means split/reindex); most searches are scatter-gather across all shards',
  },
  {
    tool: 'Redis Cluster (oss)',
    kind: <>Redis split into 16,384 hash slots ({code('CRC16(key) mod 16384')}), slots assigned to nodes</>,
    good: 'Moving a few slots to a new node instead of re-hashing every key',
    watch: <>Multi-key commands need all keys in one slot (use {code('{hash tags}')}); one hot key still lives on one node</>,
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-01-partitioning',
  translations: [
    { intuition: '"Which hall a student sits in"', mastery: 'Placement function: key → partition (hash(key) mod N, key-range, consistent hashing)' },
    { intuition: '"The seating chart at the entrance"', mastery: 'Request router reading a versioned partition map (routing map)' },
    {
      intuition: '"Opening a 4th hall makes most students move"',
      mastery: 'Rebalance blast radius: mod-N remaps ≈ 1 − 1/N′ of keys; fixed logical partitions (P ≫ N) move whole partitions instead',
    },
    { intuition: '"One celebrity everyone visits"', mastery: 'Hot partition / hot key; mitigations: salting, split-for-heat, caching the key' },
    { intuition: '"Ask every hall and wait for the slowest"', mastery: 'Scatter-gather fan-out; local vs global secondary indexes' },
    { intuition: '"Each server takes many seats around the circle"', mastery: 'Virtual nodes (vnodes) on the consistent-hash ring' },
  ],
  changes: [
    'Systems create many more slices than machines up front (for example 256 logical partitions on 8 servers), so growing moves whole slices and never re-hashes every key.',
    "Hot keys are detected continuously and fixed one key at a time, for example by splitting a key's writes across several sub-keys, at the price of reading all of them back.",
    "The routing map becomes versioned config: while data moves, some routers hold a stale map, and copying is throttled so it doesn't slow live requests.",
  ],
};

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${ID}-q1`,
    kind: 'scenario',
    question:
      'A campus food-delivery app stores orders on 4 shards. About 80% of reads are "show my orders" (by customer). The busiest canteen takes 30% of all orders, and the canteen dashboard ("today\'s orders for my canteen") is opened a few times an hour. Which shard key fits best?',
    options: [
      { id: 'a', text: 'Range by order_time.' },
      { id: 'b', text: 'Hash of customer_id.', correct: true },
      { id: 'c', text: 'Hash of canteen_id.' },
      { id: 'd', text: 'Hash of order_id.' },
    ],
    hint: 'Which key does the most common query name, and does any single value of that key carry a big slice of traffic?',
    explanation: (
      <>
        B: &quot;show my orders&quot; names the customer, so hashing customer_id sends 80% of reads to exactly one shard, and thousands of
        customers spread evenly; the rare canteen dashboard becomes a 4-shard scatter-gather, which is acceptable a few times an hour. A
        is wrong: range by time puts every new order on the newest range, so 100% of writes hit one shard, and &quot;my orders&quot; spans
        many ranges. C is wrong: canteen_id makes the busy canteen a hot key (30% of all orders on one shard, against a fair share of 25%,
        plus its slice of everything else), and &quot;my orders&quot; would scatter. D is wrong: order_id spreads perfectly, but &quot;my
        orders&quot; doesn&apos;t name an order id, so 80% of reads would ask all 4 shards.
      </>
    ),
  },
  {
    id: `${ID}-q2`,
    kind: 'scenario',
    question: 'A table is split with hash(key) mod 4. You add a 5th shard and change the rule to mod 5. Roughly what share of rows must move?',
    options: [
      { id: 'a', text: '20%' },
      { id: 'b', text: '25%' },
      { id: 'c', text: '50%' },
      { id: 'd', text: '80%', correct: true },
    ],
    hint: 'Try keys 0-19 by hand: which ones have the same remainder mod 4 and mod 5?',
    explanation: (
      <>
        D: a key stays only if k mod 4 = k mod 5. Among keys 0-19 that is true only for 0, 1, 2 and 3, so 4 of 20 stay and 16 of 20 = 80%
        move; in general about N/(N+1) = 4/5. A is wrong: 20% is what a consistent-hash ring would move, about 1/(N+1), only the new
        shard&apos;s arc. B is wrong: 25% is the old per-shard share, 1/4, not the number that moves. C is wrong: 50% is a guess; with
        mod-N the moved share grows toward 100% as N grows.
      </>
    ),
  },
  {
    id: `${ID}-q3`,
    kind: 'scenario',
    question:
      "A social app gets 2,000 reads/s on 5 shards; each shard serves 600 reads/s (indicative). One celebrity's profile key gets 45% of all reads. A teammate proposes going to 10 shards. What happens?",
    options: [
      { id: 'a', text: 'It fixes it: 2,000 ÷ 10 = 200/s per shard, well under 600.' },
      {
        id: 'b',
        text: "It doesn't: that key alone is 900/s on one shard, over 600 at any shard count, so fix the key itself (keep copies of it in a cache, or split it).",
        correct: true,
      },
      { id: 'c', text: 'It fixes it only if you also switch from hash sharding to range sharding.' },
      { id: 'd', text: 'It fixes it only if you also switch from hash mod N to a consistent-hash ring.' },
    ],
    hint: "Work out the hot shard's load at 5 shards and at 10. Which part doesn't shrink?",
    explanation: (
      <>
        B: the hot key&apos;s 0.45 × 2,000 = 900/s always lands on one shard. Today that shard serves 900 + 1,100 ÷ 5 = 1,120/s; with 10
        shards it serves 900 + 1,100 ÷ 10 = 1,010/s, still far over 600. A is wrong: it uses the average and ignores that one key
        can&apos;t be split across shards. C is wrong: range sharding still puts one key on one shard, and adds a newest-range hot spot. D
        is wrong: a ring changes how much data moves when you add shards, not where one key lives.
      </>
    ),
  },
  {
    id: `${ID}-q4`,
    kind: 'scenario',
    question:
      'An activity log is hash-sharded by event_id across 10 shards. "Errors in the last hour" must ask all 10. Each shard usually answers in 10 ms but takes 200 ms 1% of the time, independently. How often is the whole query slow?',
    options: [
      { id: 'a', text: 'About 1% of the time.' },
      { id: 'b', text: 'About 10% of the time.', correct: true },
      { id: 'c', text: 'About 50% of the time.' },
      { id: 'd', text: 'Never: the 10 shards are asked in parallel, so slow replies hide behind fast ones.' },
    ],
    hint: 'Scatter-gather finishes when the slowest reply arrives. What is the chance that all 10 are fast?',
    explanation: (
      <>
        B: all 10 are fast with probability 0.99<sup>10</sup> ≈ 0.904, so at least one is slow ≈ 9.6% of the time, about 10× a single
        shard&apos;s rate (F08&apos;s fan-out tail). A is wrong: 1% is one shard&apos;s rate, true only if you asked one shard. C is wrong:
        50% would need each shard to be slow about 6.7% of the time. D is wrong: parallel requests save you from adding the times together,
        but you still wait for the slowest, so one slow shard makes the query slow.
      </>
    ),
  },
];

export const DESIGN = {
  id: `${ID}-design`,
  prompt: (
    <>
      &quot;CampusSwap&quot; is a campus marketplace where buyers message sellers. It has 10,000 users today and plans for{' '}
      {b('1,000,000')} users within 2 years. Design how the {code('messages')} table is stored: say when one database stops being enough,
      choose a shard key ({code('conversation_id')}, {code('user_id')} or {code('sent_at')}), a strategy and an initial shard count with
      headroom, and name the query that becomes scatter-gather. Show the arithmetic.
    </>
  ),
  requirements: [
    'Each user sends 20 messages/day.',
    'A message row is 1 KB including index overhead.',
    'Messages are kept 2 years (730 days).',
    'Peak traffic is 10× the daily average.',
    'One database machine is comfortable up to 2 TB of data and 5,000 writes/s.',
    'Every conversation is between one buyer and one seller.',
    'All numbers are indicative.',
  ],
  walkthrough: [
    'Today (10,000 users). 10,000 × 20 = 200,000 messages/day × 1 KB = 200 MB/day; × 730 = 146 GB after 2 years. Writes: 200,000 ÷ 86,400 ≈ 2.3/s, peak ≈ 23/s. One database, no sharding.',
    'At 1,000,000 users. 1,000,000 × 20 = 20,000,000/day = 20 GB/day; × 730 = 14,600 GB = 14.6 TB. Writes: 20,000,000 ÷ 86,400 ≈ 231/s, peak ≈ 2,315/s, under 5,000. The reason to shard is disk (14.6 TB vs 2 TB), not writes.',
    'Access patterns. (a) Open a conversation: latest 50 messages (most common). (b) Send a message. (c) My inbox: my conversations with their newest message. (d) Search all my messages for a word (rare).',
    "Shard key. conversation_id: (a) and (b) touch exactly 1 shard. user_id: each message belongs to two users, so either it is written twice (once per user's shard) or (a) may read 2 shards. sent_at (range): every new message lands on the newest range, so 100% of the 2,315/s peak hits one shard, and (a) spans old and new ranges. Choose a hash of conversation_id.",
    'Shard count. Keep each shard at half the comfortable size for headroom: 14.6 TB ÷ 1 TB = 14.6 → 16 shards (rounded up). Per shard: 14.6 ÷ 16 ≈ 0.91 TB and 2,315 ÷ 16 ≈ 145 writes/s at peak. Shard when you approach about 1 TB on the single database, not at 10,000 users.',
    "Strategy. A consistent-hash ring (or a tool with many fixed slots, like Redis Cluster's 16,384): adding a 17th shard moves about 1/17 of the data, 14.6 ÷ 17 ≈ 0.86 TB. With hash mod 16 → mod 17 it would be about 16/17 ≈ 13.7 TB.",
    "Scatter-gather. (c) and (d) don't name a conversation, and a user's conversations are spread over up to 16 shards. Make (c) cheap with a separate inbox table hash-sharded by user_id, updated on every send (2 extra writes per message, one per participant: F05's denormalisation; 2 × 2,315 = 4,630/s at peak, ≈ 289/s per shard over 16 shards). Accept (d) as a 16-shard scatter-gather: it's rare, and you wait for the slowest shard.",
    'Hot keys. A busy seller with 500 conversations is spread over all 16 shards (≈ 31 each) because the key is the conversation, not the seller. A conversation has only two people, so no single conversation becomes a celebrity key. Each shard is usually also replicated (see F09).',
  ],
  rubric: [
    'You did the size and write arithmetic for both 10,000 and 1,000,000 users and said which limit (disk, not writes) forces sharding, and when.',
    'Your shard key is named by the most common query, and you said what the other two candidate keys would cost (double writes, newest-range hot spot).',
    'Your shard count has headroom and comes with per-shard numbers, and you chose a scheme where adding a shard moves about 1/(N+1) of the data, not most of it.',
    'You named the scatter-gather query and either accepted it (rare) or paid for a second, differently keyed table with extra writes.',
  ],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'Shard', def: DEFS.shard },
  { term: 'Shard key', def: DEFS.shardKey },
  { term: 'Range sharding', def: DEFS.range },
  { term: 'Hash sharding', def: DEFS.hash },
  { term: 'Hot key', def: DEFS.hotKey },
  { term: 'Scatter-gather', def: DEFS.scatter },
  { term: 'Consistent hashing', def: DEFS.consistent },
  { term: 'Virtual node', def: DEFS.vnode },
  { term: 'Routing layer', def: DEFS.routing },
  { term: 'Rebalancing', def: DEFS.rebalancing },
];
