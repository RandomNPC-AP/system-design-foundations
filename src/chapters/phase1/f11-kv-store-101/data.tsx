import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

const ID = 'f11-kv-store-101';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  rf: 'How many nodes keep a copy of each key, written N (3 in this chapter).',
  prefList:
    "The N distinct nodes that hold a key: start at the key's ring position and take the first N different machines clockwise (cart:asha → A, B, C).",
  coordinator:
    "Whichever node receives a request; it finds the key's preference list, sends the request to those copies and counts the replies (the same job as F10's routing layer).",
  leaderless: 'Copying data with no leader: the coordinator writes to every copy directly, and any copy can take writes.',
  quorum:
    'The number of copies that must reply before a write counts as saved (W) or a read returns (R); R + W > N makes every read overlap the latest write.',
  eventual:
    'The promise that copies end up agreeing once a write has reached all of them, while a read in the meantime may return an older value.',
  lww: 'Settling two clashing writes by keeping the one with the larger timestamp and silently dropping the other.',
  siblings:
    'Clashing versions of one key that the store keeps side by side and returns together so the app can merge them.',
  readRepair:
    'Fixing a stale copy during a read: the coordinator sees an older answer and writes the newest version back to that copy.',
  tombstone:
    'A "deleted at time t" marker written in place of a value, so a copy that missed the delete can\'t bring the old value back; purged after a grace period.',
} as const;

type DefKey = keyof typeof DEFS;

function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const code = (s: string) => <code className="font-mono text-xs">{s}</code>;
const b = (s: ReactNode) => <strong className="font-medium text-zinc-100">{s}</strong>;

export const PREREQS: ReactNode[] = [
  <>
    From F10: the consistent-hash ring. A key&apos;s position picks the first node clockwise; virtual nodes give one machine several
    positions.
  </>,
  <>
    From F09: copies on other machines, replication lag and stale reads. In F09 one leader takes every write; this chapter removes that
    leader.
  </>,
  <>
    From F05 and F08: a key-value store only gets, puts and deletes by key, and a request that waits on several servers is as slow as the
    slowest one it waits for.
  </>,
];

export const ANALOGY: ReactNode = (
  <>
    F05&apos;s coat check, now with three attendants who each keep a copy of the ticket book. You hand over a coat and wait until 2 of the 3
    have written it down; to get it back you ask any 2, and because any 2 of 3 share at least one person, someone has the latest entry. If
    two people claim the same ticket at the same moment, the attendants need a rule: the latest time wins, or keep both entries and ask.
  </>
);

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: (
      <>
        F10 spread keys over machines and F09 copied them, but with one leader per shard every write waits on one machine. When it dies,
        writes stop until failover finishes. For carts and logins, staying writable matters more than perfectly fresh reads.
      </>
    ),
  },
  {
    label: 'Fix',
    body: (
      <>
        Store each key on N = 3 nodes from the ring (the <T k="rf">replication factor</T>) and let any of them take writes, with no leader:{' '}
        <T k="leaderless">leaderless replication</T>. A write is done when W copies confirm; a read asks R copies and keeps the newest answer.
        With R + W &gt; N, a <T k="quorum">quorum</T> of copies you read always includes one with the latest write.
      </>
    ),
  },
  {
    label: 'When not to use it',
    body: (
      <>
        For queries by value, joins, or several keys changed together (a bank transfer), use SQL. If two conflicting writes must never both
        be accepted (booking a seat, F19), use a leader chosen by vote (F24). At 10,000 users one database with a standby is usually enough.
      </>
    ),
  },
];

export const TRACE_TITLE =
  'Toy setup: ring A 2, B 5, C 8, D 11; N = 3, W = 2, R = 2. C was restarting when the write happened, so it missed it.';

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Find the copies',
    detail: (
      <>
        {code('cart:asha')} hashes to position {b('1')}. Clockwise: A (2), B (5), C (8). Those 3 nodes are its{' '}
        <T k="prefList">preference list</T>; D (11) does not hold the key. The client happened to call D, so D is the{' '}
        <T k="coordinator">coordinator</T>.
      </>
    ),
  },
  {
    label: 'Send to all three',
    detail: (
      <>
        D sends {code('put(cart:asha, [pen])')} with timestamp {b('t = 100')} to A, B and C at the same time. No leader: every copy is
        written directly.
      </>
    ),
  },
  {
    label: 'Done after 2',
    detail: (
      <>
        A replies at {b('2 ms')}, B at {b('5 ms')}: 2 = W, so D tells the client &quot;saved&quot; at {b('5 ms')}. C is restarting and never
        stores it.
      </>
    ),
  },
  {
    label: 'Read any 2',
    detail: (
      <>
        Another request reads the cart and asks B and C. B says {code('[pen]')} at t = 100; C says {code('[]')} at t = 40. The newer
        timestamp wins: {b('[pen]')}. 2 + 2 &gt; 3 means one of the 2 always has it.
      </>
    ),
  },
  {
    label: 'Fix the laggard',
    detail: (
      <>
        D saw C answer with an old version, so it sends C {code('[pen]')} at t = 100. Now all {b('3')} copies match: that is{' '}
        <T k="readRepair">read repair</T>.
      </>
    ),
  },
];

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: 'A tiny API over many machines',
    definition: (
      <>
        A distributed key-value store offers just {code('get(key)')}, {code('put(key, value)')} and {code('delete(key)')}. The value is
        opaque: the store keeps the bytes and never looks inside, like a hash map spread over machines (F05).
      </>
    ),
    example: (
      <>
        {code('put("session:7f3a", <1 KB>)')} stores 1,024 bytes; {code('get("session:7f3a")')} returns the same 1,024 bytes from
        whichever node holds it. &quot;All sessions of user 42&quot; is not a question this API can ask (F05).
      </>
    ),
    gotcha: (
      <>
        You can&apos;t change part of a value. Adding {code('mug')} to a 2 KB cart means get the whole cart, change it in your app, and put
        all 2 KB back. Two devices doing that at once is card 6.
      </>
    ),
  },
  {
    title: 'Preference list: where the N copies live',
    definition: (
      <>
        The replication factor N is how many nodes keep a copy of each key (usually 3). The preference list is those N nodes: start at the
        key&apos;s ring position and walk clockwise, taking the first N <em>distinct</em> machines.
      </>
    ),
    example: (
      <>
        {code('cart:asha')} at 1 → A (2), B (5), C (8). A key at 9 → D (11), wrap to A (2), B (5): {b('[D, A, B]')}. If A also had a virtual
        node at 6, key 1 would walk A (2), B (5), A (6, skip: already listed), C (8): still [A, B, C].
      </>
    ),
    gotcha: (
      <>
        &quot;Distinct&quot; matters: three copies on one machine survive nothing. Real stores also skip a node in the same zone or rack, so
        the 3 copies sit in 3 zones.
      </>
    ),
  },
  {
    title: 'Leaderless writes and W',
    definition: (
      <>
        In leaderless replication there is no leader: the coordinator, whichever node took the request, sends the write to all N copies at
        once. The write quorum W is how many must confirm before the client hears &quot;saved&quot;.
      </>
    ),
    example: (
      <>
        Replies at A 2 ms, B 5 ms, C 40 ms. W = 1 → saved at {b('2 ms')}; W = 2 → {b('5 ms')}; W = 3 → {b('40 ms')}. The write still goes
        to all 3; W only says how many you wait for.
      </>
    ),
    gotcha: (
      <>
        W = 1 promises one copy. If B and C missed it (one restarting, one overloaded) and A&apos;s disk dies tomorrow, the write is gone
        although the user saw &quot;saved&quot;. Unlike F09, there is also no failover pause: losing one node doesn&apos;t stop writes while
        W copies are still up.
      </>
    ),
  },
  {
    title: 'Reads, R and the overlap rule',
    definition: (
      <>
        The read quorum R is how many copies the coordinator waits for on a read; it returns the newest version among them (by timestamp
        here). A quorum is &quot;enough copies to count&quot;; if R + W &gt; N, every read set shares at least one copy with every write set.
      </>
    ),
    example: (
      <>
        N = 3. W = 1, R = 1: the write sits on A, B or C and the read asks A, B or C: 3 × 3 = 9 pairs, only 3 match, so {b('6 of 9')} read
        the old value. W = 2, R = 2: any 2 of {'{A, B, C}'} share a node with any other 2: {b('0 of 9')}. W = 1, R = 2: R + W = 3 = N, and
        the read misses when it asks exactly the two without the write: {b('3 of 9')}.
      </>
    ),
    gotcha: (
      <>
        R + W = N is not enough: it must be <em>greater</em>. When it isn&apos;t, the store is{' '}
        <T k="eventual">eventually consistent</T>: copies agree once the write reaches all of them, but until then a read can return the old
        value.
      </>
    ),
  },
  {
    title: 'Waiting for the slowest of the quorum',
    definition: (
      <>
        A quorum request finishes when its W-th (or R-th) reply arrives, so the slowest member you wait for sets the time (F08&apos;s
        fan-out tail). Bigger quorums also need more live nodes: with fewer than W up, writes are refused.
      </>
    ),
    example: (
      <>
        Each replica is slow (100 ms) 1% of the time, independently. W = 3 is slow if any is: 1 − 0.99<sup>3</sup> ≈ {b('3.0%')}. W = 2 is
        slow only if 2 of 3 are: 3 × 0.01<sup>2</sup> × 0.99 + 0.01<sup>3</sup> ≈ {b('0.03%')}, 100× less. With C down, W = 2 still works on
        A and B; W = 3 refuses every write.
      </>
    ),
    gotcha: (
      <>
        Read-heavy apps like W = 3, R = 1 (reads at 2 ms), but then any one node down stops all writes. W = 2, R = 2 is the usual default:
        it hides one slow node and survives one dead one.
      </>
    ),
  },
  {
    title: 'Two writes at once: last-write-wins vs keeping both',
    definition: (
      <>
        Two clients can put the same key at the same moment, each based on the same old value. <T k="lww">Last-write-wins</T> (LWW) keeps
        the version with the larger timestamp and drops the other with no error. Keeping both stores the clashing versions as{' '}
        <T k="siblings">siblings</T> and returns them together, so your app merges them.
      </>
    ),
    example: (
      <>
        Cart {code('[pen]')}. Phone adds {code('notebook')} (stamp 10:00:00.100); laptop adds {code('mug')}, clicked 20 ms later, but its
        node&apos;s clock runs 50 ms slow (stamp .070). LWW keeps {b('[pen, notebook]')}: {b('1 of 2')} adds kept. Siblings{' '}
        {code('[pen, notebook]')} and {code('[pen, mug]')} merge to {b('[pen, notebook, mug]')}: {b('2 of 2')}.
      </>
    ),
    gotcha: (
      <>
        LWW trusts wall clocks, which can disagree (F16). Keeping both needs a way to tell &quot;came after&quot; from &quot;happened side
        by side&quot;: a vector clock, one counter per copy. A merge by union can also bring back an item removed on the other device.
      </>
    ),
  },
  {
    title: 'Repairing stale copies',
    definition: (
      <>
        Copies drift: a node that was down or slow misses writes. Read repair fixes a key when a read notices an old answer; two background
        tools cover the rest: a hinted handoff (a stand-in node keeps a note of the write and hands it over when the owner returns) and
        anti-entropy (nodes compare their data and copy the differences).
      </>
    ),
    example: (
      <>
        StepTrace step 5: C answered t = 40 next to B&apos;s t = 100, so D wrote {code('[pen]')} back to C. Anti-entropy with a Merkle tree (a
        tree of hashes of key ranges) compares hashes first: 1,000,000 keys in 1,024 ranges, one range differs → send ≈ {b('977')} keys,
        not 1,000,000.
      </>
    ),
    gotcha: (
      <>
        Read repair only fixes keys someone reads. A key nobody reads stays stale on C until the background comparison runs, so a store that
        skips it slowly loses copies.
      </>
    ),
  },
  {
    title: 'TTL and tombstones: deleting is a write',
    definition: (
      <>
        A value can carry a TTL, the same idea as F01&apos;s DNS TTL, now on a stored value: it expires on its own. {code('delete')}{' '}
        can&apos;t just erase a copy, because a node that missed the delete would hand the old value back; instead it writes a{' '}
        <T k="tombstone">tombstone</T>, a &quot;deleted at t&quot; marker that wins over older versions.
      </>
    ),
    example: (
      <>
        {code('put("session:7f3a", …, ttl = 1,800 s)')} is gone 30 minutes later with no delete call. {code('delete(cart:asha)')} at t = 500
        reaches A and B but not C: a read of A and C sees tombstone t = 500 vs {code('[pen]')} t = 100, newer wins → {b('not found')}, and
        read repair copies the tombstone to C.
      </>
    ),
    gotcha: (
      <>
        Tombstones are purged after a grace period (10 days, indicative). If C stays down for 12 days and rejoins after the purge, its old{' '}
        {code('[pen]')} looks newest and the deleted cart comes back.
      </>
    ),
  },
];

export const MYTHS: { myth: string; truth: ReactNode }[] = [
  {
    myth: 'R + W > N means there are no conflicts.',
    truth: (
      <>
        Overlap only means a read sees the newest <em>acknowledged</em> write. Two clients that both read {code('[pen]')} and write at the
        same moment still clash, and the store must pick (LWW) or keep both (siblings).
      </>
    ),
  },
  {
    myth: 'W = 1 is safe because the write is sent to all three copies anyway.',
    truth:
      'It is sent to three, but "saved" means one has it. If the other two missed it, one disk failure loses it, and with R = 1 a read lands on a copy without it in 6 of 9 cases.',
  },
  {
    myth: 'Last-write-wins keeps the change that happened last.',
    truth:
      'It keeps the larger timestamp from machine clocks that can disagree (F16). In card 6 the later click lost, and nobody got an error.',
  },
  {
    myth: 'Deleting a key frees it everywhere at once.',
    truth:
      'A delete writes a tombstone that must reach every copy and is kept for days. A copy that sleeps through the delete and the purge brings the value back.',
  },
];

export const CONCEPT: ReactNode = (
  <>
    You pick how many copies a write and a read wait for, which copies are down, and how clashing writes are settled. The sandbox shows how
    long a write and a read take, whether they are possible at all, and how often a read returns the old value. One idea: W and R decide how
    many copies you wait for. More is fresher and safer but slower and easier to block, and R + W &gt; N is the line where reads always
    overlap the latest write.
  </>
);

export const SETUP_NOTES: ReactNode[] = [
  <>
    <strong className="font-medium text-zinc-100">Copies.</strong> The preference list of {code('cart:asha')} is [A, B, C], N = 3. Typical
    reply times (request → reply): A 2 ms, B 5 ms, C 40 ms. Every write and read is sent to all live copies; the coordinator answers after
    the W-th (or R-th) reply, so latency = the W-th (R-th) smallest live reply time.
  </>,
  <>
    <strong className="font-medium text-zinc-100">Staleness (an assumption).</strong> Right when the client hears &quot;saved&quot;, exactly
    W live copies have the new value. Reply speeds change from moment to moment (a busy disk, a pause), so which W copies stored it and which
    R copies answer the next read can be any combination. The sandbox counts every (write set, read set) pair as equally likely and reports
    the share whose sets don&apos;t overlap. A down copy can&apos;t store or answer.
  </>,
  <>
    <strong className="font-medium text-zinc-100">Strict quorum.</strong> Only the key&apos;s own three copies count. Writing to a stand-in
    node (a sloppy quorum with hinted handoff) is described in events, not modelled.
  </>,
  <>
    <strong className="font-medium text-zinc-100">Conflict scenario.</strong> Cart {code('[pen]')}. The phone adds {code('notebook')},
    clicked at 10:00:00.100, coordinator clock correct → stamp .100. The laptop adds {code('mug')}, clicked at 10:00:00.120, coordinator
    clock 50 ms slow → stamp .070. Both read {code('[pen]')} before writing. All latencies are indicative toy constants.
  </>,
];

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'Fast and loose', input: { w: 1, r: 1, down: 'None', conflict: 'lww' } },
  { name: 'Wait for every copy', input: { w: 3, r: 1, down: 'C', conflict: 'lww' } },
  { name: 'Cart that keeps both', input: { w: 2, r: 2, down: 'A', conflict: 'both' } },
];

export const MISSIONS: string[] = [
  'Load Fast and loose: 2 ms each way, but 6 of 9 pairs (66.7%) read the old cart. Raise R to 2: read 5 ms, stale 3 of 9 (33.3%): R + W = 3 equals N, which is not enough. Raise W to 2: write 5 ms, stale 0 of 9. Overlap for the price of 3 ms each way.',
  'Load Wait for every copy: writes are unavailable, since W = 3 needs 3 copies and C is down. Set Copies down to None: writes work again but take 40 ms, because every write waits for C. Now set W = 2 and R = 2: 5 ms / 5 ms, stale still 0%, and C is off the critical path.',
  'Load Cart that keeps both: with fast A down, a quorum of 2 must include C, so both take 40 ms. Switch Copies down to C: 5 ms / 5 ms. Switch On conflict to Last write wins: the cart drops to [pen, notebook], and the later click (mug) is silently lost. Finally pick A + B: both sides unavailable; set W = 1 and R = 1: 40 ms, stale 0 of 1, but every new write now lives on one machine.',
];

export const RULE_OF_THUMB: ReactNode[] = [
  'Start with N = 3 copies in 3 zones and W = 2, R = 2: reads see the latest saved write, and one copy can be slow or down.',
  'Lower W or R only for data where a stale or lost write is harmless, and never set W = N if writes must keep working while a node is down.',
  'Decide how conflicts resolve before launch: last-write-wins only for values one writer owns, keep both versions for anything two devices can change, and a consensus store (F24) when no conflict is acceptable.',
];

export const TOOLS_NOTE =
  'Indicative; from memory, not verified against sources. F05 listed DynamoDB, Cassandra and Redis as data models; these rows are about how each copies data and what you can tune.';

export const TOOLS: { tool: string; kind: ReactNode; good: ReactNode; watch: ReactNode }[] = [
  {
    tool: 'Amazon DynamoDB (aws)',
    kind: 'Managed key-value store that keeps 3 copies across zones in a region',
    good: 'No servers to run; per-read choice of eventually consistent (default) or strongly consistent reads',
    watch:
      'Strongly consistent reads cost twice as much read capacity (indicative); global tables across regions settle clashes by last-writer-wins',
  },
  {
    tool: 'Apache Cassandra / ScyllaDB (oss)',
    kind: 'Leaderless, Dynamo-style stores on a token ring with a replication factor per keyspace',
    good: <>Tunable consistency per request: {code('ONE')}, {code('QUORUM')}, {code('ALL')} (W and R); fast writes; multi-datacenter</>,
    watch: (
      <>
        Clashes resolve by per-column last-write-wins timestamps; tombstones linger for {code('gc_grace_seconds')} (10 days default,
        indicative) and a node down longer can bring deleted data back
      </>
    ),
  },
  {
    tool: 'Riak KV (oss)',
    kind: 'Dynamo-style key-value store with per-bucket N, R and W',
    good: 'Keeping both versions: with siblings turned on, clashes come back to your app with vector clocks to merge',
    watch: 'Your code must merge siblings or they pile up; the original company closed in 2017 (indicative), so it is now community-maintained',
  },
  {
    tool: 'etcd (oss)',
    kind: 'Small key-value store where one leader is chosen by majority vote (Raft, F24)',
    good: 'Every read can see the latest write; no clashes; watches for config changes (Kubernetes stores its state here)',
    watch: 'Not leaderless: writes go through the leader and stop without a majority; meant for small data (a few GB, indicative), not user carts',
  },
  {
    tool: 'FoundationDB (oss)',
    kind: 'Ordered key-value store with transactions across many keys',
    good: 'All-or-nothing changes to several keys, strict ordering, heavily tested',
    watch: 'Transactions must finish within 5 s and values are capped at 100 KB (indicative); you build richer data models in layers on top',
  },
  {
    tool: 'Redis Cluster (oss)',
    kind: 'In-memory key-value store split into hash slots, each slot with one primary and async replicas',
    good: 'Sub-millisecond gets and puts (indicative); simple to run',
    watch: <>Replication is async, so writes confirmed just before a failover can be lost; {code('WAIT')} lowers the risk, it doesn&apos;t remove it</>,
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-02-distributed-kv-store',
  translations: [
    {
      intuition: '"Each coat is written in three attendants\' books, picked by walking the counter clockwise"',
      mastery: 'Replication factor RF = 3 and the preference list on a token ring with virtual nodes (vnodes)',
    },
    {
      intuition: '"Done when 2 of 3 have written it; ask any 2 to get it back"',
      mastery: 'QUORUM reads and writes (W = R = 2 of RF 3); R + W > N quorum intersection (derived in ddia-06-replication)',
    },
    {
      intuition: '"A note for an attendant who stepped away"',
      mastery: 'Hinted handoff, and the split between suspect (route around a node) and evict (re-replicate its data)',
    },
    {
      intuition: '"Attendants keep checking who is still at the counter"',
      mastery: 'Gossip membership and failure detection (heartbeats, phi-accrual suspicion level)',
    },
    {
      intuition: '"Two attendants compare their books page by page"',
      mastery: 'Anti-entropy repair with Merkle trees; overstreaming when tree leaves are too coarse',
    },
    {
      intuition: '"A new attendant copies a share of every book before starting"',
      mastery: 'Bootstrap streaming, throttled per donor to protect live p99',
    },
  ],
  changes: [
    'With hundreds of nodes, some pause or fail every day, so the hard part becomes deciding who is alive: a 10-second pause must not look like a crash that triggers copying terabytes.',
    'Adding or replacing a node means streaming roughly a 1/(n + 1) share of all data to it, which takes hours, and the nodes sending it get slower for live requests meanwhile.',
    'Repair runs on a schedule across billions of keys, comparing hash trees instead of keys, and must finish within the tombstone grace period or deleted data comes back.',
  ],
};

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${ID}-q1`,
    kind: 'scenario',
    question:
      'A campus app stores carts in a key-value store with N = 3. The team wants every read to see the latest saved write, and writes and reads must keep working with one node down. Which setting fits?',
    options: [
      { id: 'a', text: 'W = 1, R = 1.' },
      { id: 'b', text: 'W = 3, R = 1.' },
      { id: 'c', text: 'W = 2, R = 2.', correct: true },
      { id: 'd', text: 'W = 1, R = 2.' },
    ],
    hint: 'Check two things for each option: is R + W greater than 3, and are there still enough live copies when one is down?',
    explanation: (
      <>
        W = 2, R = 2 gives R + W = 4 &gt; 3, so every read set overlaps every write set, and with one node down 2 copies remain, enough for
        both quorums (C). W = 1, R = 1 (A) is fast, but R + W = 2, so 6 of 9 write/read pairs miss the newest write. W = 3, R = 1 (B)
        overlaps, but W = 3 needs all 3 copies, so one dead node stops every write. W = 1, R = 2 (D) gives R + W = 3, equal to N, not
        greater: the read misses whenever it asks the two copies without the write, 3 of 9 pairs.
      </>
    ),
  },
  {
    id: `${ID}-q2`,
    kind: 'scenario',
    question:
      "A key's three copies reply in 3 ms, 8 ms and 120 ms. The coordinator sends each write to all three at once with W = 2. How long does a write take?",
    options: [
      { id: 'a', text: '3 ms.' },
      { id: 'b', text: '8 ms.', correct: true },
      { id: 'c', text: '120 ms.' },
      { id: 'd', text: '131 ms.' },
    ],
    hint: 'The write is done when the second reply arrives. Which reply is second?',
    explanation: (
      <>
        All three are asked in parallel and the coordinator stops waiting at the W-th reply, the 2nd fastest: 8 ms (B). 3 ms (A) is W = 1,
        done after the first copy. 120 ms (C) is W = 3, waiting for the slowest copy, which is why W = N inherits the worst copy&apos;s tail.
        131 ms (D) adds the replies one after another, but they travel at the same time.
      </>
    ),
  },
  {
    id: `${ID}-q3`,
    kind: 'scenario',
    question:
      "Asha's cart holds [pen]. Her phone adds notebook and her laptop adds mug within the same 20 ms; both read [pen] first and write the whole cart back. The store uses last-write-wins with N = 3, W = 2, R = 2. What does she see next?",
    options: [
      { id: 'a', text: '[pen, notebook, mug]: R + W > N guarantees both writes are kept.' },
      { id: 'b', text: 'A cart with only one of the two new items, and no error anywhere.', correct: true },
      { id: 'c', text: 'An error on the second write, so she can retry it.' },
      { id: 'd', text: '[pen]: the store rejects both writes because they clash.' },
    ],
    hint: 'Each device wrote a whole cart based on the same old value. What does last-write-wins do with two such versions?',
    explanation: (
      <>
        Both writes succeed with 2 acks each, then last-write-wins keeps the version with the larger timestamp and drops the other with no
        error, so one add is silently lost (B); with clocks that disagree it can even be the later click (F16). R + W &gt; N (A) makes reads
        see the newest write; it doesn&apos;t merge two writers&apos; versions. Last-write-wins never reports the clash (C), which is exactly
        the danger. No store here rejects both (D); keeping both versions as siblings and merging in the app is the fix that would give{' '}
        {code('[pen, notebook, mug]')}.
      </>
    ),
  },
  {
    id: `${ID}-q4`,
    kind: 'scenario',
    question:
      'A Cassandra-style store keeps tombstones for 10 days, then purges them. Node C goes down for 12 days. While it is down, a user deletes her old cart; the delete reaches A and B. C then rejoins. What is the risk?',
    options: [
      { id: 'a', text: "None: R + W > N always hides C's old copy." },
      {
        id: 'b',
        text: "The deleted cart can come back, because A and B purged the tombstone and C's old copy now looks like the newest version.",
        correct: true,
      },
      { id: 'c', text: 'C refuses to start until someone deletes the cart again.' },
      { id: 'd', text: 'The cart is deleted on C automatically the moment it rejoins.' },
    ],
    hint: 'What did A and B have that told a read "this was deleted", and is it still there after day 10?',
    explanation: (
      <>
        The tombstone is what makes &quot;deleted&quot; win over the old value; after the 10-day purge A and B have nothing for that key, so
        C&apos;s old cart is the only version and repair copies it back (B). Quorum overlap (A) compares versions, and the deletion marker is
        gone, so there is nothing newer to win. Nothing stops C from starting (C); the safe practice is to rebuild a node that was down longer
        than the grace period instead of letting it rejoin. Nothing on A or B remembers the delete anymore (D), so nothing can remove it from
        C.
      </>
    ),
  },
];

export const DESIGN = {
  id: `${ID}-design`,
  prompt: (
    <>
      &quot;CampusCart&quot; stores login sessions and shopping carts for a campus store. It has 10,000 users today and plans for{' '}
      {b('1,000,000')}. Put both in a distributed key-value store: choose N, W, R, the conflict rule for each kind of value, TTLs and the node
      count, and say what happens when one node dies and which updates last-write-wins would silently lose. Show the arithmetic.
    </>
  ),
  requirements: [
    'Session value 1 KB, cart value 2 KB, one of each per user.',
    'Per user per day: 50 gets (every request reads the session) and 10 puts (8 cart changes, 2 session writes).',
    'Peak = 10× the daily average.',
    'One node handles 10,000 copy reads or writes per second; keep each node under 50% busy.',
    '0.1% of cart puts land within 100 ms of another put to the same cart from a different device.',
    'Three zones, about 1-2 ms apart.',
    'All numbers are indicative.',
  ],
  walkthrough: [
    'Size. 1,000,000 × (1 + 2) KB = 3 GB of values, × 3 copies = 9 GB. At 10,000 users: 30 MB × 3 = 90 MB. Size never forces many machines; the reasons for a distributed store are staying writable when a node dies and the growth in traffic.',
    'Traffic at 1M. Gets: 1,000,000 × 50 = 50,000,000/day ÷ 86,400 ≈ 579/s, peak ≈ 5,787/s. Puts: 10,000,000/day ≈ 116/s, peak ≈ 1,157/s. At 10,000 users: peak ≈ 58 gets/s and 12 puts/s.',
    'N, W, R. N = 3, one copy per zone. W = 2, R = 2: R + W = 4 > 3, so a user who just logged in never reads a copy without the session (with W = 1, R = 1 that happens in 6 of 9 pairs: a "logged out" bounce), and one node down still leaves 2 copies. Not W = 3: one dead node would block every login and every cart change.',
    'Node count. Copy operations at peak: reads ask R = 2 copies, 2 × 5,787 = 11,574/s; writes go to all 3 copies, 3 × 1,157 = 3,471/s; total ≈ 15,045/s. Budget 50% of 10,000 = 5,000 per node → at least 15,045 ÷ 5,000 ≈ 3.01 → 4 nodes. Choose 6 (2 per zone): 15,045 ÷ 6 ≈ 2,508/s each (25%); with one dead, ÷ 5 ≈ 3,009/s (30%). At 10,000 users, 3 nodes (one per zone) are plenty, or a managed store.',
    'One node dies. Every key it held still has 2 live copies, so W = 2 and R = 2 succeed; those requests now wait for both remaining copies, including the slower one. A stand-in keeps hints of missed writes (hinted handoff); when the node returns, hints, read repair and a background comparison bring it up to date. If it stays down past the tombstone grace period (10 days), rebuild it instead of letting it rejoin.',
    'Conflicts. Sessions: key = a random session id, written by one device, so clashes can\'t happen: last-write-wins is fine. Carts: 8,000,000 cart puts/day × 0.1% = 8,000 puts in clashing pairs = 4,000 pairs/day; last-write-wins silently drops one put per pair: 4,000 lost cart changes per day (40/day at 10,000 users). Use keep-both (siblings) and merge in the app by union, recording removals as "removed" markers so a merge doesn\'t bring a deleted item back.',
    'TTL and deletes. Sessions: TTL 24 h, reset on each use, so logouts by expiry need no delete calls. Carts: TTL 30 days since the last change. Checkout deletes the cart, which writes a tombstone kept for the grace period, so there are no surprise resurrections from a copy that was briefly down.',
  ],
  rubric: [
    'You did the size and traffic arithmetic at both 10,000 and 1,000,000 users and said that availability, not data size, is the reason to distribute.',
    'You chose W and R with R + W > N and checked that both still work with one node down, and you rejected W = N with the reason.',
    'You sized nodes from copy operations (R copies per read, N copies per write) with headroom, and checked the load after losing a node.',
    'You separated single-writer values (sessions: last-write-wins is fine) from multi-device values (carts: keep both and merge), with the count of lost updates.',
    'You set TTLs and said why deletes are tombstones and what the grace period means for a node that was down.',
  ],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'Replication factor', def: DEFS.rf },
  { term: 'Preference list', def: DEFS.prefList },
  { term: 'Coordinator', def: DEFS.coordinator },
  { term: 'Leaderless replication', def: DEFS.leaderless },
  { term: 'Quorum', def: DEFS.quorum },
  { term: 'Eventual consistency', def: DEFS.eventual },
  { term: 'Last-write-wins', def: DEFS.lww },
  { term: 'Siblings', def: DEFS.siblings },
  { term: 'Read repair', def: DEFS.readRepair },
  { term: 'Tombstone', def: DEFS.tombstone },
];
