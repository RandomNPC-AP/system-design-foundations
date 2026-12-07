import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  consensus:
    'Several machines agreeing on one value, or one ordered list of entries, so every machine ends up with the same answer even if some crash; once decided, the answer never changes.',
  majority:
    'More than half of the voting machines (2 of 3, 3 of 5); any two majorities share at least one machine, so they can never decide two different things.',
  raft: 'A consensus algorithm in which a leader, elected by majority vote for a numbered term, copies a log of entries to followers and marks each entry committed once a majority have stored it.',
  term: 'A numbered reign in Raft (term 1, term 2, …); each term has at most one leader, and a node that sees a higher term number steps down to follower.',
  candidate:
    'A follower that heard no heartbeat within its election timeout and is asking the others to vote for it as leader of a new term.',
  timeout:
    'How long a follower waits without hearing a heartbeat before it becomes a candidate; each node picks a random value (say 150–300 ms) so they rarely time out together.',
  splitVote:
    'An election where several candidates split the votes so none reaches a majority; the term ends with no leader and they retry after new random timeouts.',
  log: 'The numbered list of entries (commands) that the leader copies to every follower in the same order, so every machine applies the same changes in the same order.',
  committed:
    'A log entry stored on a majority of machines; it can never be lost or changed, and only then does the leader apply it and reply OK.',
  fencing:
    'A number that rises each time a lease or leadership changes hands (#34, #35); the storage remembers the highest it has seen and rejects writes carrying an older number.',
} as const;

type DefKey = keyof typeof DEFS;

function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const code = (s: string) => <code className="font-mono text-xs">{s}</code>;
const b = (s: ReactNode) => <strong className="font-medium text-zinc-100">{s}</strong>;

export const SUMMARY =
  'Let 3 or 5 machines decide by majority vote: one leader per numbered term, an entry counts only once more than half have it on disk, and a cut-off minority stops instead of disagreeing. Then do the arithmetic for commit time, election time and failures tolerated.';

export const PREREQS: ReactNode[] = [
  'From F09: one leader takes every write and followers copy its log; failover waits for missed heartbeats and promotes a follower, and if the old leader was only unreachable you get two leaders (split brain).',
  'From F11: a quorum is "enough copies to count", and R + W > N works because any read set and any write set share at least one copy.',
  'From F08 and F18: a round trip inside one region is a few milliseconds, and a commit waits for its log record to be flushed to disk (about 1 ms, indicative).',
];

export const TOY_NOTE: ReactNode = (
  <>
    All round-trip times, disk flush times, election timeouts and heartbeat intervals are {b('indicative')} toy constants (stated in the Play tab), chosen so
    the arithmetic is easy to check by hand. Every election and commit in this chapter comes from one fixed, fully tabulated model, so every number is
    exact. Real clusters and networks vary widely.
  </>
);

export const ANALOGY: ReactNode =
  "A five-person club committee keeps official numbered minutes, and a decision only goes into the minutes once at least three members have written it down. There is one chair per numbered term; if the chair stops sending messages, the first member whose patience runs out calls a vote for the next term, and whoever gets three votes chairs it. Two members stuck in a broken lift can't make decisions, but the other three can, and when the two get out they copy the minutes they missed. The analogy breaks down on speed: a committee votes in days, a cluster in a fraction of a second.";

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: "F09's failover trusts a timer: the old leader may only be unreachable, and then two machines both accept writes (split brain). Some facts must never have two answers: which worker runs tonight's payroll, which database is the primary, who holds a lock.",
  },
  {
    label: 'Fix',
    body: (
      <>
        Run 3 or 5 machines that decide by majority vote. A leader is elected for a numbered term with votes from more than half, and an entry counts only
        once more than half have it on disk. Two majorities always share a machine, so two leaders can never both win the same term, and nothing committed is
        ever lost.
      </>
    ),
  },
  {
    label: 'When not to use it',
    body: 'Bulk user data and fast-changing counters: every write goes through one leader and waits for a majority and a disk flush. Use etcd, ZooKeeper or Consul instead of building it, and keep it for small, critical facts.',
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
    Toy setup: a coordination cluster of {b('5')} machines, {b('N1 … N5')}, stores small critical facts for a campus app, such as{' '}
    {code('report-runner = worker-7')}. {b('N1')} is the leader of {b('term 1')}. The leader sends a heartbeat every {b('50 ms')}. Every write and every vote
    is flushed to disk before it is acknowledged: {b('1 ms')} (F18&apos;s flush, indicative). Each node has a cable delay d to the central switch; a round
    trip between two nodes costs both cables: RTT(i, j) = d<sub>i</sub> + d<sub>j</sub>. Each node also has a fixed, already-drawn election timeout from the
    150–300 ms range.
  </>
);

export const TOY_TABLES: ToyTable[] = [
  {
    title: 'The toy cluster',
    note: 'N6 and N7 appear only in the Play tab (cluster size 7).',
    head: ['Node', 'Cable delay d (ms)', 'Round trip to N1 (ms)', 'Election timeout (ms, fixed draw)'],
    rows: [
      ['N1', '1', '—', '290'],
      ['N2', '1', '2', '210'],
      ['N3', '3', '4', '180'],
      ['N4', '5', '6', '240'],
      ['N5', '7', '8', '160'],
      ['N6 (Play only)', '9', '10', '270'],
      ['N7 (Play only)', '11', '12', '255'],
    ],
  },
  {
    title: 'Round trips when another node leads',
    note: 'Used when N5 or N3 becomes leader (card 4, card 6 and the Play tab).',
    head: ['Leader', 'To N2', 'To N3', 'To N4', 'To N5', 'To N6', 'To N7'],
    rows: [
      ['N5', '8 ms', '10 ms', '12 ms', '—', '16 ms', '18 ms'],
      ['N3', '4 ms', '—', '8 ms', '10 ms', '—', '—'],
    ],
  },
];

export const TRACE_TITLE = 'Toy setup: 5 nodes, N1 leads term 1; round trips from N1 to N2 … N5 are 2, 4, 6, 8 ms; flush 1 ms.';

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Leader appends',
    detail: (
      <>
        {code('report-runner = worker-7')} reaches N1. It appends it as entry {b('#42')} (term 1) to its log, flushes it ({b('1 ms')}) and sends it to N2–N5 at
        the same time.
      </>
    ),
  },
  {
    label: 'Followers store',
    detail: (
      <>
        Each follower flushes it and replies: N2 at 2 + 1 = {b('3 ms')}, N3 at 4 + 1 = {b('5 ms')}, N4 at {b('7 ms')}, N5 at {b('9 ms')}.
      </>
    ),
  },
  {
    label: 'Majority: committed',
    detail: (
      <>
        At {b('5 ms')} N1, N2 and N3 have it: 3 of 5, a majority. #42 is committed; N1 applies it and replies OK. It does not wait for N4 and N5.
      </>
    ),
  },
  {
    label: 'Leader dies',
    detail: (
      <>
        N1 crashes right after a heartbeat. N5&apos;s timeout ({b('160 ms')}) runs out first: it starts term {b('2')}, votes for itself, and asks the rest. N2
        (8 ms) and N3 (10 ms) vote yes: leader at 160 + 10 + 1 = {b('171 ms')}.
      </>
    ),
  },
  {
    label: 'Old leader returns',
    detail: (
      <>
        N1 restarts still saying &quot;term 1&quot;. N5&apos;s heartbeat says &quot;term 2&quot;, so N1 steps down to follower. #42 survived: N5 had it, and
        every node had to (card 6).
      </>
    ),
  },
];

/* ---------- Building blocks ---------- */

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: '1. The job: agree on one answer, once',
    definition: (
      <>
        <T k="consensus">Consensus</T> means several machines agree on one value, or one ordered list of entries, even while some of them crash or can&apos;t
        be reached. Once something is decided, it stays decided.
      </>
    ),
    example: (
      <>
        F09&apos;s failover on a timer: N1 is cut off but alive, N4&apos;s timer fires, and both act as leader. N1 records {code('runner = worker-7')}, N4
        records {code('runner = worker-9')}: two payroll runs tonight. With a majority rule, each would need 3 of 5 votes, and 3 + 3 = 6 {'>'} 5, so only one
        of them can get them.
      </>
    ),
    gotcha:
      'Consensus is about agreement, not speed: deciding costs at least one round trip to a majority and a disk flush. And two-phase commit (2PC), which makes several databases commit together, is not consensus: if its coordinator dies at the wrong moment everyone waits (F26).',
  },
  {
    title: '2. Majority quorum: 2f + 1 survives f',
    definition: (
      <>
        A <T k="majority">majority quorum</T> is more than half of the voting machines. To keep working with f machines down you need 2f + 1 of them, because
        the f + 1 that are left must still be more than half.
      </>
    ),
    example: (
      <>
        3 nodes: majority 2, tolerates {b('1')}. 4 nodes: majority 3, tolerates {b('1')}. 5 nodes: majority 3, tolerates {b('2')}. 7 nodes: majority 4,
        tolerates {b('3')}. The 4th node raises the majority from 2 to 3 without surviving any extra failure.
      </>
    ),
    gotcha:
      "F11's quorum is a different job: W and R copies of one key, with no leader, and two writers can still clash (siblings). A Raft majority votes for one leader per term, and that leader puts every write in one order, so two different entries can never both be committed at the same position.",
  },
  {
    title: '3. Raft: three roles and numbered terms',
    definition: (
      <>
        <T k="raft">Raft</T> is a consensus algorithm built to be easy to understand. Every node is a follower, a candidate or the leader, and time is cut
        into <T k="term">terms</T>: numbered reigns, each with at most one leader.
      </>
    ),
    example: (
      <>
        N1 leads term 1. It crashes; N5 wins term 2. N1 comes back still saying &quot;term 1&quot;; the first message it gets carries &quot;term 2&quot;, so it
        steps down and becomes a follower. Every message carries its sender&apos;s term, so stale leaders find out the moment they talk to anyone newer.
      </>
    ),
    gotcha:
      '"At most one leader per term" is not "at most one node that believes it leads". A leader cut off or frozen for a few seconds still thinks it leads term 1 until it hears about term 2; card 8 shows how storage protects itself.',
  },
  {
    title: '4. Elections and randomized timeouts',
    definition: (
      <>
        Each follower restarts a timer on every heartbeat. If its <T k="timeout">election timeout</T> runs out, it becomes a <T k="candidate">candidate</T>:
        it starts a new term, votes for itself and asks the others. Each node votes at most once per term (it flushes the vote to disk), and the first
        candidate with a majority wins.
      </>
    ),
    example: (
      <>
        Heartbeats every 50 ms keep every timer (160–290 ms) from firing. When N1 dies, N5 (160 ms) fires 20 ms before N3 (180 ms). Its vote round takes 10 ms
        + 1 ms flush = 11 ms, done before N3&apos;s timer fires: leader at {b('171 ms')}.
      </>
    ),
    gotcha: (
      <>
        If everyone had the same timeout, they would all become candidates at once and each vote for itself: a <T k="splitVote">split vote</T>. With all at
        200 ms: 4 candidates, 1 vote each, term 2 has no leader; each waits a fresh random timeout, and N5 wins term 3 at 200 + 160 + 11 = {b('371 ms')}. The
        spread between timeouts must be bigger than a vote round trip.
      </>
    ),
  },
  {
    title: '5. Log replication and commit',
    definition: (
      <>
        The leader keeps a <T k="log">replicated log</T>: it appends each write, flushes it, and sends it to every follower in parallel. An entry is a{' '}
        <T k="committed">committed entry</T> once a majority have it on disk; the leader counts itself, so it waits for the (majority − 1)-th fastest
        follower.
      </>
    ),
    example: (
      <>
        5 nodes, followers 2, 4, 6, 8 ms away, flush 1 ms: wait for the {b('2nd')} fastest, 4 + 1 = {b('5 ms')}. 3 nodes (2, 4): the 1st fastest, 2 + 1 ={' '}
        {b('3 ms')}. 7 nodes (2 … 12): the 3rd fastest, 6 + 1 = {b('7 ms')}. Put N4 and N5 in a far region at 80 ms: still {b('5 ms')}, because they
        aren&apos;t among the 2 fastest.
      </>
    ),
    gotcha: (
      <>
        The flush is on every commit: a 10 ms disk makes the 5-node commit 4 + 10 = {b('14 ms')}. And every write passes through the one leader, so adding
        nodes never adds write capacity (F09&apos;s lesson, now with votes).
      </>
    ),
  },
  {
    title: '6. A new leader must have every committed entry',
    definition:
      'The up-to-date log rule: a node refuses its vote to a candidate whose log is behind its own. Because a committed entry sits on a majority, and a winner needs a majority of votes, at least one voter always has it and refuses any candidate that lacks it.',
    example: (
      <>
        Entry #43 reached N1, N2, N3 (committed) but not slow N4, N5 (both end at #42). N1 dies. N5 times out first (160 ms) with &quot;my last entry is
        #42&quot;: N2 and N3 refuse, N4 agrees: 2 votes, not 3. N3 (has #43) times out at 180 ms, starts term 3 and gets N2, N4 and N5: leader at 180 + 8 + 1 ={' '}
        {b('189 ms')}, with #43 intact.
      </>
    ),
    gotcha:
      'Only committed entries are protected. An entry that reached N1 and one follower before N1 died was never acknowledged, and it may be thrown away: the client saw a timeout, not OK, and retries, so writes should be idempotent (F02).',
  },
  {
    title: '7. A cut-off minority stops instead of disagreeing',
    definition:
      "A network split (a network partition: the network breaks into groups that can't reach each other; not F14's Kafka partitions) leaves each group counting its own nodes. Only a group with a majority can elect a leader or commit; the smaller group can do neither, so it stops.",
    example: (
      <>
        5 nodes split into N1, N2 | N3, N4, N5. N1 still thinks it leads term 1 but reaches only 2 of 5: nothing it accepts commits, and its clients time out.
        N3–N5 have 3 of 5 and elect N5 in 160 + 12 + 1 = {b('173 ms')}. When the split heals, N1 sees term 2, steps down and drops its uncommitted entries.
      </>
    ),
    gotcha: (
      <>
        This is the price of never having two leaders. 4 nodes split 2 | 2: {b('neither')} side has 3, so nothing works until the network heals. Two data
        centres with 3 + 2 nodes stop entirely if the 3-node site goes dark: tolerating a site loss needs a third site.
      </>
    ),
  },
  {
    title: '8. What it is for, and fencing tokens',
    definition: (
      <>
        You rarely build consensus; you use a coordination service (etcd, ZooKeeper, Consul) for small, critical facts: who leads, config, locks. A lock there
        is a lease (it expires unless renewed). The service hands out a <T k="fencing">fencing token</T> with each lease, and the storage being protected
        rejects older tokens.
      </>
    ),
    example: (
      <>
        worker-7 holds the {code('report-runner')} lease, token {b('#34')}, 10 s long. It freezes for 15 s (a long garbage-collection pause). At 10 s the
        lease expires; worker-9 gets it with token {b('#35')} and writes to the payroll database, which remembers 35. worker-7 wakes and writes with #34: 34{' '}
        {'<'} 35, {b('rejected')}.
      </>
    ),
    gotcha:
      'Asking "am I still the leader?" right before writing doesn\'t help: the freeze can fall between the check and the write. Only the storage checking the token is safe. F25 builds the job scheduler on this; clock troubles with leases are F16\'s and M15\'s.',
  },
];

export const MYTHS: { myth: string; truth: ReactNode }[] = [
  {
    myth: 'Four nodes are safer than three.',
    truth: (
      <>
        Both survive only {b('1')} failure: 4 needs a majority of 3. The 4th node makes every commit wait for one more follower (5 ms vs 3 ms in the sandbox)
        and lets a 2 | 2 split stop everything. Use 3, 5 or 7.
      </>
    ),
  },
  {
    myth: 'Consensus keeps the system always available.',
    truth: (
      <>
        It keeps it <em>correct</em>. A group without a majority refuses to elect or commit, so a cut-off minority, or a 2 | 2 split, stops taking writes
        until the network heals.
      </>
    ),
  },
  {
    myth: 'If Raft is so safe, store all the user data in one Raft cluster.',
    truth:
      "Every write goes through one leader and waits for a majority round trip and a flush, and coordination stores are sized for a few GB (indicative). Keep users' data in sharded (F10), replicated (F09) databases; the coordination store holds who leads them.",
  },
  {
    myth: 'Once a new leader is elected, the old one stops at once.',
    truth:
      'The old leader only learns it was replaced when a message with a higher term reaches it. Until then it may still act, which is why protected storage checks a fencing token.',
  },
];

/* ---------- Play ---------- */

export const CONCEPT =
  'You pick how many nodes vote, what goes wrong, whether election timeouts are spread out or all the same, and how long a disk flush takes. The sandbox shows the majority size and how many failures it survives, who leads which term, how long a commit takes, how long writes pause for an election, and which side of a network split keeps working.';

export const IDEA: ReactNode =
  'a majority decides, so the cluster survives f of 2f + 1 failures, commits at the speed of the majority-th fastest node, and the side without a majority stops rather than disagrees.';

export const MODEL: ReactNode[] = [
  <>
    {b('Nodes:')} cable delays d = N1 1, N2 1, N3 3, N4 5, N5 7, N6 9, N7 11 ms; RTT(i, j) = d<sub>i</sub> + d<sub>j</sub>. Election timeouts: N1 290, N2 210,
    N3 180, N4 240, N5 160, N6 270, N7 255 ms. A cluster of size n uses N1 … Nn.
  </>,
  <>
    {b('Start:')} N1 leads term 1; heartbeats every 50 ms, so no timeout fires while N1 can reach its followers. Every node has the same log, so every live
    node passes the up-to-date log rule (card 6 shows the case where one does not).
  </>,
  <>
    {b('Failures:')} hit right after a heartbeat (time 0). Leader crashes: N1 is down. Two nodes crash: N1 and N2 are down. Network split: N1&apos;s group =
    the first ⌊n ÷ 2⌋ nodes (N1 alone for 3; N1–N2 for 4 and 5; N1–N3 for 7); both groups stay up.
  </>,
  <>
    {b('Election:')} the live node in the electing group with the smallest timeout becomes candidate, and wins when (Q − 1) other nodes have replied; each
    reply takes the round trip plus the voter&apos;s flush. With {b('Same for all (200 ms)')}, every live follower times out at 200 ms: a split vote, term 2
    has no leader; fresh timeouts are each node&apos;s table value counted from 200 ms, and the winner leads term 3.
  </>,
  <>
    {b('Commit:')} the leader plus its (Q − 1) fastest followers, then the flush. Writes paused = time from the failure to the new leader; the new
    leader&apos;s first commit is shown separately. All figures indicative.
  </>,
];

export const DEFAULT_NOTE =
  "Default state (no preset): 5 nodes, None, Random spread, 1 ms → 3 of 5 · tolerates 2 down; N1 · term 1; commit: N1's round trips 2, 4, 6, 8, 2nd smallest 4, 4 + 1 = 5 ms; writes paused 0 ms; 5 of 5 up · 3 needed.";

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'Leader crashes', input: { size: 5, failure: 'crash', timeouts: 'random', flush: 1 } },
  { name: 'Network split 2 | 3', input: { size: 5, failure: 'split', timeouts: 'random', flush: 1 } },
  { name: 'Four nodes split 2 | 2', input: { size: 4, failure: 'split', timeouts: 'random', flush: 1 } },
];

export const PRESET_TABLES: { name: string; rows: [string, string, string][] }[] = [
  {
    name: 'Leader crashes (5 / Leader crashes / Random / 1 ms)',
    rows: [
      ['Majority', 'floor(5 ÷ 2) + 1 = 3; 5 − 3 = 2', '3 of 5 · tolerates 2 down'],
      ['Candidate', 'smallest timeout among N2 210, N3 180, N4 240, N5 160', 'N5'],
      ['Leader', '', 'N5 · term 2 (ok)'],
      ['Writes paused', "N5's round trips to N2, N3, N4 = 8, 10, 12; 2nd smallest = 10; 160 + 10 + 1", '171 ms (warn)'],
      ['Commit latency', 'same set, 2nd fastest 10 ms + 1 ms flush', '11 ms (warn)'],
      ['Nodes and groups', '5 − 1', '4 of 5 up · 3 needed (ok)'],
    ],
  },
  {
    name: 'Network split 2 | 3 (5 / Network split / Random / 1 ms)',
    rows: [
      ['Majority', 'as preset 1', '3 of 5 · tolerates 2 down'],
      ['Groups', 'a = floor(5 ÷ 2) = 2: N1–N2 (2 < 3) and N3–N5 (3 ≥ 3)', 'N3–N5 can elect'],
      ['Leader', 'smallest timeout among N3 180, N4 240, N5 160 → N5', 'N5 · term 2 (ok)'],
      ['Writes paused', 'N5 → N3 10, N4 12; 2nd smallest = 12; 160 + 12 + 1', '173 ms (warn)'],
      ['Commit latency', '12 + 1', '13 ms (warn)'],
      ['Nodes and groups', '', 'N1–N2: stopped · N3–N5: working (warn)'],
    ],
  },
  {
    name: 'Four nodes split 2 | 2 (4 / Network split / Random / 1 ms)',
    rows: [
      ['Majority', 'floor(4 ÷ 2) + 1 = 3; 4 − 3 = 1', '3 of 4 · tolerates 1 down (warn)'],
      ['Groups', 'a = 2: N1–N2 (2 < 3) and N3–N4 (2 < 3)', 'neither can elect'],
      ['Leader', '', 'none · no quorum (unavailable) (bad)'],
      ['Commit latency', '', 'no quorum (unavailable) (bad)'],
      ['Writes paused', '', 'until 3 of 4 can reach each other · no quorum (unavailable) (bad)'],
      ['Nodes and groups', '', 'N1–N2: stopped · N3–N4: stopped (bad)'],
    ],
  },
];

export const MISSIONS: ReactNode[] = [
  <>
    Load {b('Leader crashes')}: N5 leads {b('term 2')} after {b('171 ms')}. Switch Election timeouts to <em>Same for all</em>: all four followers become
    candidates at 200 ms and each gets only its own vote, so term 2 has no leader; N5 wins {b('term 3')} at {b('371 ms')}, 200 ms later. Set Cluster size to
    3: {b('385 ms')} (N3, term 3); back to <em>Random spread</em>: {b('185 ms')}. Spread-out timeouts are what stop the tie.
  </>,
  <>
    With the default (5 nodes, None), commit takes {b('5 ms')} and 2 nodes may fail. Set size 4: still {b('5 ms')}, but only {b('1')} may fail. Size 3:{' '}
    {b('3 ms')}, 1 may fail. Size 7: {b('7 ms')}, 3 may fail. Now pick <em>Two nodes crash</em>: 7 → N5 in {b('177 ms')}, commit {b('17 ms')}; 5 →{' '}
    {b('173 ms')}, {b('13 ms')}; 4 and 3 → {b('no quorum')}. The 4th node bought nothing.
  </>,
  <>
    Load {b('Four nodes split 2 | 2')}: both groups stop, {b('no quorum')}. Set size 5: the 3-node group elects N5 in {b('173 ms')} while N1–N2 stop. Drag
    Disk flush to 10: commit {b('22 ms')}, election {b('182 ms')}; to 20: {b('32 ms')} and {b('192 ms')}. A slow disk is paid on every commit and every
    vote.
  </>,
];

export const MISSION_ARITHMETIC =
  'Mission 1: same, n 5: 200 + 160 + 10 + 1 = 371; n 3, group {N2, N3}: candidate N3 (180), round trip to N2 = 4; same: 200 + 180 + 4 + 1 = 385; random: 180 + 4 + 1 = 185. Mission 2: N1\'s lists: n 4 → [2, 4, 6], 2nd = 4 → 5; n 3 → [2, 4], 1st = 2 → 3; n 7 → [2 … 12], 3rd = 6 → 7. Two crash, n 7: group N3–N7, Q 4, N5 → [10, 12, 16, 18], 3rd = 16 → 160 + 16 + 1 = 177, commit 17; n 5: group N3–N5, N5 → [10, 12], 2nd = 12 → 173, 13; n 4: 2 up < 3; n 3: 1 up < 2. Mission 3: n 5 split as preset 2; F 10: 12 + 10 = 22, 160 + 12 + 10 = 182; F 20: 12 + 20 = 32, 160 + 12 + 20 = 192.';

/* ---------- Compare & Bridge ---------- */

export const RULE_OF_THUMB: string[] = [
  'Run 3 or 5 voting nodes in 3 separate zones: 2f + 1 survives f, and an even size adds a node without adding a failure you can survive.',
  "Don't build consensus: put small, critical facts (who leads, config, locks) in etcd, ZooKeeper or Consul, and keep user data in your sharded, replicated database.",
  'Treat every lock or leadership as possibly stale: send a fencing token (the lease number or term) with every protected write and have the storage reject older ones.',
];

export const TOOLS_NOTE = 'Indicative; from memory, not verified against sources.';

export const TOOLS: { tool: string; kind: ReactNode; good: ReactNode; watch: ReactNode }[] = [
  {
    tool: 'etcd (oss)',
    kind: 'A small key-value store replicated with Raft; Kubernetes keeps its cluster state here',
    good: 'Leader election, config and locks with leases; watches tell clients when a key changes; each change gets a rising revision number usable as a fencing token',
    watch: 'Meant for small data (a default quota of about 2 GB, indicative); every write goes through one leader; slow disks cause missed heartbeats and needless elections',
  },
  {
    tool: 'Apache ZooKeeper (oss)',
    kind: 'A coordination service using ZAB, a leader-based protocol close to Raft; a tree of small nodes ("znodes")',
    good: 'Locks and leader election from ephemeral and sequential nodes; long track record (HBase, older Kafka)',
    watch: 'Data per node is capped at about 1 MB (indicative); session timeouts must be tuned; an extra system to run and monitor',
  },
  {
    tool: 'HashiCorp Consul (oss)',
    kind: "Service discovery and a key-value store; 3 or 5 server nodes agree with Raft, many client agents don't vote",
    good: 'Health checks, service lookup and locks (sessions) in one tool',
    watch: 'Only the servers vote, so losing a majority of servers stops writes; locks still need a fencing check in the storage',
  },
  {
    tool: 'CockroachDB / TiKV (oss)',
    kind: 'Distributed SQL / key-value databases that split data into ranges, each a small Raft group with its own leader',
    good: 'User data does go through Raft here, but in thousands of small groups, so writes spread across many leaders',
    watch: 'Every write pays a majority round trip; across regions, placement decides whether that is 2 ms or 80 ms',
  },
  {
    tool: 'Apache Kafka KRaft (oss)',
    kind: "Kafka's built-in metadata quorum: 3 or 5 controller nodes use Raft to agree on which broker leads which partition, replacing ZooKeeper (KRaft-only from Kafka 4.0, indicative)",
    good: 'One less system to run; a new controller already has the metadata log',
    watch: "It holds metadata only; messages themselves use Kafka's own replication (F14)",
  },
  {
    tool: 'Google Chubby (contrast)',
    kind: "Google's lock service: a cell of 5 replicas agreeing with Paxos, described in a 2006 paper",
    good: 'Coarse locks with "sequencers" that servers check, the original fencing tokens',
    watch: 'Internal to Google; shown because etcd and ZooKeeper follow its ideas',
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-15-consensus',
  translations: [
    { intuition: '"One chair per numbered term"', mastery: 'Raft terms: election safety, one vote per term persisted before replying, step down on a higher term' },
    {
      intuition: '"The first member whose patience runs out calls a vote"',
      mastery: 'Randomized election timeout in [ET, 2ET], heartbeat interval, ET ≥ 10× the round trip',
    },
    { intuition: '"Official once 3 of 5 have written it down"', mastery: 'Commit index; commit latency = (Q − 1)-th fastest follower ack + fsync' },
    {
      intuition: '"A new chair must already have every official minute"',
      mastery: "Log matching and the election restriction (a candidate's log must be at least as up to date as a majority's)",
    },
    {
      intuition: '"The two in the lift can\'t decide anything"',
      mastery: 'Minority partition unavailability; CheckQuorum (a cut-off leader steps down) and PreVote (no term inflation on rejoin)',
    },
    {
      intuition: '"The number the payroll database checks"',
      mastery: 'Fencing token: the term, an etcd revision or a Chubby sequencer, checked by the protected resource',
    },
  ],
  changes: [
    'Reading from the leader can still return stale data if it was replaced without knowing, so reads get their own design: confirm leadership with a majority first (ReadIndex), trust a time-based leader lease (fast, but now clocks matter), or read from followers and accept staleness.',
    'A cluster that runs for years must shrink its log with snapshots and replace machines safely, adding or removing one voter at a time (or with joint consensus) so the old and new majorities always overlap.',
    'Across regions, commits wait for the majority-th fastest region, so voter placement (such as 2 / 2 / 1 over 3 regions) and timeouts scaled to the round trip decide latency, and PreVote / CheckQuorum stop needless elections when links flap.',
  ],
};

/* ---------- Practice ---------- */

const Q = 'f24-consensus-raft-101-q';

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${Q}1`,
    kind: 'scenario',
    question:
      'A team runs a 4-node Raft cluster: 2 nodes in data centre East (including the leader) and 2 in West. The link between East and West breaks for 10 minutes; all four machines stay up. What happens to writes?',
    options: [
      { id: 'a', text: 'A. Both sides keep accepting writes and merge them when the link returns.' },
      { id: 'b', text: 'B. East keeps working because it holds the leader; West waits.' },
      { id: 'c', text: 'C. Neither side can commit: each has 2 of 4, and a majority is 3, so writes stop until the link returns.', correct: true },
      { id: 'd', text: 'D. West elects its own leader, because it can no longer hear East\'s heartbeats.' },
    ],
    hint: 'Count the nodes on each side and compare with more than half of 4.',
    explanation:
      "A majority of 4 is 3, and each side has only 2, so no entry can be stored on a majority and no leader can win an election: the whole cluster stops (C). A describes a leaderless store that keeps both versions (F11); Raft refuses exactly that. B: the leader is still there, but it can only reach 2 of 4, so nothing it accepts commits. D: West's nodes do time out and run elections, but 2 votes never reach 3. With 5 nodes in 3 sites, one site's loss would leave a majority.",
  },
  {
    id: `${Q}2`,
    kind: 'scenario',
    question:
      'A config store must keep accepting writes with any 2 machines down at the same time (one in maintenance, one failing). What is the smallest cluster that does it?',
    options: [
      { id: 'a', text: 'A. 3 nodes.' },
      { id: 'b', text: 'B. 4 nodes.' },
      { id: 'c', text: 'C. 5 nodes.', correct: true },
      { id: 'd', text: 'D. 6 nodes.' },
    ],
    hint: 'To survive f failures you need 2f + 1 nodes.',
    explanation:
      '2 × 2 + 1 = 5: with 2 down, 3 of 5 remain, still a majority (C). 3 nodes (A) with 2 down leave 1 of 3, below the majority of 2. 4 nodes (B) need 3, and 2 down leaves only 2: 4 survives just 1 failure, like 3. 6 nodes (D) need 4, and 2 down leaves 4, so it works, but it is not the smallest, and every commit waits for one more follower than with 5.',
  },
  {
    id: `${Q}3`,
    kind: 'scenario',
    question:
      "A 5-node Raft cluster: the leader's round trips to its four followers are 1, 2, 30 and 80 ms, and each node flushes to disk in 2 ms. Roughly how long does a commit take?",
    options: [
      { id: 'a', text: 'A. 3 ms.' },
      { id: 'b', text: 'B. 4 ms.', correct: true },
      { id: 'c', text: 'C. 32 ms.' },
      { id: 'd', text: 'D. 82 ms.' },
    ],
    hint: 'A majority of 5 is 3, and the leader counts itself. How many followers must reply?',
    explanation:
      "The leader plus 2 followers make 3 of 5, so it waits for the 2nd fastest follower: 2 ms + 2 ms flush = 4 ms (B). A waits for only 1 follower: that is 2 of 5, not a majority. C waits for 3 followers, as if the leader didn't count itself (4 of 5). D waits for every follower, as if replication were synchronous to all (F09); Raft never waits for the slowest two.",
  },
  {
    id: `${Q}4`,
    kind: 'scenario',
    question:
      'A nightly report runner takes a 10 s lease from etcd before writing results to the reports database. One night it freezes for 25 s (a long garbage-collection pause); its lease expires, a second runner takes the lease and starts writing. The first runner wakes up and finishes its writes too, mixing two runs\' results. What is the best fix?',
    options: [
      { id: 'a', text: 'A. Make the lease 60 s long.' },
      { id: 'b', text: 'B. Have the runner check "do I still hold the lease?" just before each write.' },
      {
        id: 'c',
        text: "C. Send the lease's rising number (fencing token) with every write, and have the reports database reject any number lower than the highest it has seen.",
        correct: true,
      },
      { id: 'd', text: 'D. Move the reports database into the same etcd cluster.' },
    ],
    hint: 'Which option still works if the freeze lands at the worst possible moment?',
    explanation:
      "The second runner's writes carry a higher token, so after the database has seen it, the frozen runner's older token is rejected no matter when it wakes (C). A only moves the problem: a 70 s freeze breaks it again, and a crashed runner now blocks the job for a minute. B fails when the freeze falls between the check and the write: the answer was true when asked. D puts bulk report data into a store meant for small facts, and the frozen runner can still write to it after its lease is gone; the token check is what stops it.",
  },
];

export const DESIGN: { prompt: ReactNode; numbers: ReactNode; walkthrough: ReactNode[]; rubric: string[] } = {
  prompt: (
    <>
      &quot;CampusHub&quot; serves {b('10,000')} users today and plans for {b('1,000,000')}. It runs 6 worker machines, and exactly {b('one')} of them must run
      the nightly payroll report (F25 covers the scheduler itself). Every service also reads a shared config (feature flags, which database is primary). The
      app runs in {b('3')} availability zones. Design the coordination cluster: Raft or not, how many nodes, where they go, its commit latency and failures
      tolerated, what happens when one zone is cut off, how the payroll runner is protected, and why the user data does not go through this cluster. Show
      the arithmetic.
    </>
  ),
  numbers: (
    <>
      {b('Numbers (indicative).')} Round trips: inside one zone {b('1 ms')}; zone A ↔ B {b('2 ms')}; A ↔ C {b('3 ms')}; B ↔ C {b('3 ms')}. Disk flush{' '}
      {b('1 ms')}. Heartbeat {b('100 ms')}, election timeout {b('1,000–2,000 ms')} (etcd-style defaults). Runner lease {b('10 s')}, renewed every {b('3 s')}.
      Config: {b('200')} keys of {b('1 KB')}, about {b('100')} changes a day. At 1,000,000 users, {b('30')} services each keep one leader lease. User data:{' '}
      {b('20')} writes per user per day, {b('50 KB')} stored per user; peak = 10× the daily average (F08).
    </>
  ),
  walkthrough: [
    <>
      {b('What goes into consensus.')} The runner lease, the 30 service leases later on, and the config: 200 × 1 KB = {b('200 KB')}. Writes: one lease
      renewal every 3 s = {b('0.33/s')} today; at 1M, 30 ÷ 3 = {b('10/s')}, plus 100 config changes a day (≈ 0.001/s). Tiny, so use a managed or self-run
      etcd (Raft) rather than building anything.
    </>,
    <>
      {b('Why not the user data.')} At 1M: 1,000,000 × 20 = 20,000,000 writes/day ÷ 86,400 ≈ {b('231/s')}, peak ≈ {b('2,315/s')}, and 1,000,000 × 50 KB ={' '}
      {b('50 GB')}. One Raft group would push every one of those writes through one leader, wait for a majority flush on each, and hold far more than a
      coordination store&apos;s few GB. User data goes in a sharded (F10), replicated (F09) database; etcd only records which replica of each shard is
      primary.
    </>,
    <>
      {b('3 nodes, one per zone (today).')} Majority 2, survives {b('1')} node or {b('1')} whole zone. Leader in A: followers B (2 ms) and C (3 ms); it
      waits for the 1st fastest: 2 + 1 = {b('3 ms')} per commit.
    </>,
    <>
      {b('5 nodes, 2 / 2 / 1 (at 1M).')} A: N1 (leader), N2; B: N3, N4; C: N5. From N1: N2 1, N3 2, N4 2, N5 3 ms; majority 3 → 2nd fastest = 2 → 2 + 1 ={' '}
      {b('3 ms')}, the same as 3 nodes. It survives {b('2')} nodes: one under maintenance plus one failure. Losing zone A (2 nodes) leaves 3 of 5; losing B
      leaves 3; losing C leaves 4. Not 4 or 6 nodes: they need 3 or 4 votes and survive no more than 3 or 5 do.
    </>,
    <>
      {b('Leader dies.')} The fastest follower times out after 1,000–2,000 ms, then one vote round: about 2 ms + 1 ms flush. Writes to etcd pause about{' '}
      {b('1–2 s')}. The runner&apos;s 10 s lease is unaffected: a renewal that fails during the election is retried 3 s later, well inside 10 s.
    </>,
    <>
      {b('Zone C is cut off.')} A and B hold 2 of 3 (or 4 of 5): they keep working, and if the leader was in C they elect a new one in about 1–2 s. The node
      in C can&apos;t commit. If the payroll runner is a worker in C, it can&apos;t renew its lease, so the lease ends within {b('10 s')}, and a worker in A
      or B takes it with a higher token.
    </>,
    <>
      {b('Fencing the runner.')} Each lease grant comes with etcd&apos;s rising revision number as the fencing token (#34, then #35). The payroll database
      keeps {code('job_fence(job, max_token)')} and every write is a conditional update (F19): accepted only if {code('token ≥ max_token')}. The cut-off or
      frozen runner&apos;s #34 writes are rejected once #35 has written. Report rows are keyed by run date, so a retried run overwrites instead of
      duplicating (idempotent).
    </>,
    <>
      {b('Operations.')} Odd number of voters, one zone never holding a majority by itself, SSDs for the flush, and alerts on leader changes per hour
      (frequent changes mean timeouts too short or disks too slow).
    </>,
  ],
  rubric: [
    'You put only small, critical facts (leases, config, who is primary) into consensus and showed with numbers (231/s average, 2,315/s peak, 50 GB) why user data stays in sharded, replicated databases.',
    'You chose an odd cluster size, placed it across 3 zones so no zone holds a majority, and stated failures tolerated as 2f + 1 arithmetic.',
    'You computed commit latency as the (majority − 1)-th fastest follower round trip plus the flush, for both 3 and 5 nodes.',
    'You explained a zone cut-off: the majority side continues (with a new leader if needed, in about one election timeout), the minority stops, and the runner there loses its lease.',
    'You protected the payroll writes with a fencing token checked by the database, not by the runner checking its own lease.',
  ],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'Consensus', def: DEFS.consensus },
  { term: 'Majority quorum', def: DEFS.majority },
  { term: 'Raft', def: DEFS.raft },
  { term: 'Term', def: DEFS.term },
  { term: 'Candidate', def: DEFS.candidate },
  { term: 'Election timeout', def: DEFS.timeout },
  { term: 'Split vote', def: DEFS.splitVote },
  { term: 'Replicated log', def: DEFS.log },
  { term: 'Committed entry', def: DEFS.committed },
  { term: 'Fencing token', def: DEFS.fencing },
];
