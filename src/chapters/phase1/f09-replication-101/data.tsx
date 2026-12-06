import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

const ID = 'f09-replication-101';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  replica: 'A full copy of the database kept on another machine.',
  leader: 'The one machine that accepts every write and sends its numbered log of changes to the others (also called the primary).',
  follower:
    "A machine that replays the leader's log in order to keep its copy up to date and answers reads, but refuses writes (also called a replica or secondary).",
  sync: 'The leader says "saved" only after a follower confirms it has the write, so the write survives a leader crash but waits a round trip.',
  async: 'The leader says "saved" at once and sends the write to followers afterwards: fast, but a crash loses writes not yet sent.',
  lag: 'How far behind the leader a follower is, in time or in writes (200 ms at 10 writes/s = 2 writes behind).',
  ryow: 'The promise that after you change something, you always see your change, even if the next read hits another machine.',
  monotonic: 'The promise that a refresh never shows you an older state than something you have already seen.',
  failover: 'Replacing a dead leader: detect it with a timeout, promote a follower, and send writes to it.',
  splitBrain: "Two machines both acting as leader at once, each accepting writes the other doesn't know about.",
} as const;

type DefKey = keyof typeof DEFS;

function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const code = (s: string) => <code className="font-mono text-xs">{s}</code>;
const b = (s: ReactNode) => <strong className="font-medium text-zinc-100">{s}</strong>;

export const PREREQS: ReactNode[] = [
  <>From F03: a single point of failure, health checks (&quot;3 missed checks in a row means down&quot;), and keeping one spare server (N+1).</>,
  <>From F04: one SQL database on one machine, where {code('INSERT')} / {code('UPDATE')} are writes and {code('SELECT')} is a read.</>,
  <>
    From F01 and F08: a round trip is the time for a message to go and its reply to come back; within one data centre it is about 0.5 ms,
    across a continent about 150 ms (F08&apos;s latency ladder, indicative).
  </>,
];

export const ANALOGY: ReactNode = (
  <>
    The school office pins every new notice on the main board, and runners carry a copy of each one, in order, to the boards in the other
    buildings. Someone reading a far board may still see yesterday&apos;s notice (that delay is <T k="lag">lag</T>), and if the office burns
    down, one building&apos;s board becomes the new main board, and any notice the runners hadn&apos;t copied yet is simply gone. Only the
    main board may take new notices: if two boards both believe they&apos;re the main one, they start posting notices that contradict each
    other.
  </>
);

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: (
      <>
        If your database lives on one machine, a dead disk or a crash takes every grade offline, maybe for good. One machine also caps how
        many reads you can answer, and users on another continent wait for a long round trip on every page.
      </>
    ),
  },
  {
    label: 'Fix',
    body: (
      <>
        Keep full copies on other machines. One machine, the <T k="leader">leader</T>, accepts every write and sends a log of its changes;
        the others, <T k="follower">followers</T>, replay that log in order and answer reads. If the leader dies, you promote a follower and
        carry on.
      </>
    ),
  },
  {
    label: 'When not to use it',
    body: (
      <>
        A class project or internal tool that can be down for an hour and restored from last night&apos;s backup. Copies don&apos;t help
        when <em>writes</em> are the bottleneck (that&apos;s sharding, F10), and they are not a backup: a mistaken {code('DELETE')} reaches
        every copy within milliseconds.
      </>
    ),
  },
];

export const TRACE_TITLE =
  'Toy setup: 1 leader, 2 followers, asynchronous replication, followers apply each write 200 ms after the leader saved it, 10 writes/s. A teacher saves a grade as log entry #501 at t = 0 (#500 at t = -100 ms, #502 at t = 100 ms).';

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Write hits the leader',
    detail: <>{code('UPDATE grades SET score = 85')} reaches the leader at t = 0. It saves it in 1 ms and appends it to its log as entry #501.</>,
  },
  {
    label: 'OK before any copy',
    detail: (
      <>
        <T k="async">Async</T>: the leader replies &quot;saved&quot; at t = 1 ms without waiting. Both followers are still at #499; they will
        apply #501 at t = 200 ms.
      </>
    ),
  },
  {
    label: 'Re-read from a follower',
    detail: (
      <>
        The teacher&apos;s page reloads at t = 100 ms and reads a follower. It has just applied #500 (saved at -100, +200 = 100) but not
        #501, so it still shows the old score, 70.
      </>
    ),
  },
  {
    label: 'Leader crashes',
    detail: (
      <>
        At t = 150 ms the leader dies. Followers have everything up to #500. Entries #501 and #502 exist only on the dead leader: 10 writes/s
        × 0.2 s lag = <strong className="font-medium text-rose-400">2 writes</strong>.
      </>
    ),
  },
  {
    label: 'Promote a follower',
    detail: (
      <>
        3 missed heartbeats (1 s apart) = 3 s to declare it dead, plus 2 s to promote follower F1: about 5 s with no writes, 10 × 5 ={' '}
        <strong className="font-medium text-rose-400">50</strong> saves refused. F1 leads from #500; #501 and #502 are lost although both
        teachers were told &quot;saved&quot;.
      </>
    ),
  },
];

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: 'Replicas: why copy data at all',
    definition: (
      <>
        A <T k="replica">replica</T> is a full copy of the database on another machine. You copy for three reasons: survive a dead machine,
        spread reads over more machines, and put a copy near far-away users.
      </>
    ),
    example: (
      <>
        1 machine answering 100 reads/s gets 150 reads/s: 50 reads/s fail. Two copies serving reads give 2 × 100 = 200 reads/s, each at 150 /
        2 = 75 reads/s (75% busy). A student overseas reading a copy in their own region waits about 20 ms per round trip instead of about
        100 ms (indicative).
      </>
    ),
    gotcha: (
      <>
        A replica is not a backup. A teacher who runs {code('DELETE FROM grades')} by mistake has it copied to every replica within the lag
        (200 ms here). Keep real backups that let you go back in time.
      </>
    ),
  },
  {
    title: 'Leader and followers',
    definition: (
      <>
        One leader accepts every write and records each change, numbered, in its replication log. Each follower reads that log and replays
        the changes in exactly the same order. Followers refuse writes.
      </>
    ),
    example: (
      <>
        Log: #1 {code('score = 70')}, #2 {code('score = 85')} for the same student. A follower replaying #1 then #2 ends at 85, like the
        leader. Replaying #2 then #1 would end at 70: wrong. Order is why there is one log.
      </>
    ),
    gotcha: (
      <>
        Every follower replays {b('every')} write. With 2 followers and 10 writes/s, each follower does 10 writes/s of replay work too, so
        adding followers never adds write capacity.
      </>
    ),
  },
  {
    title: 'Synchronous, asynchronous and semi-synchronous',
    definition: (
      <>
        <T k="sync">Synchronous</T>: the leader replies &quot;saved&quot; only after the follower confirms it has the write. Asynchronous:
        the leader replies at once and sends the write afterwards. Semi-synchronous: wait for {b('one')} follower, the others stay async.
      </>
    ),
    example: (
      <>
        Leader saves in 1 ms. F1 is in another zone of the same region (2 ms round trip), F2 in another region (20 ms). Async: 1 ms.
        Semi-sync (wait for F1): 1 + 2 = {b('3 ms')}. Sync to both: the leader waits for both in parallel, so for the slowest: 1 + max(2,
        20) = {b('21 ms')}, not 1 + 2 + 20. If both were 2 ms away: 1 + 2 = 3 ms.
      </>
    ),
    gotcha: (
      <>
        With sync to every follower, one dead or stuck follower stops {b('all')} writes. That&apos;s why the common choice is semi-sync: one
        nearby follower always has every confirmed write, and a slow far one can&apos;t block you.
      </>
    ),
  },
  {
    title: 'Replication lag',
    definition: <>Replication lag is how far behind the leader a follower is, in time (or in writes). Async followers always have some.</>,
    example: (
      <>
        10 writes/s and 200 ms lag: the follower is 10 × 0.2 = {b('2 writes')} behind. A follower busy with a heavy report query falls 5 s
        behind: 10 × 5 = {b('50 writes')} behind.
      </>
    ),
    gotcha: (
      <>
        Lag is not a fixed number. It is milliseconds on a quiet day and seconds under load or after a network hiccup (indicative), so you
        watch it like any other metric and alert when it grows.
      </>
    ),
  },
  {
    title: 'Read-your-own-writes',
    definition: (
      <>
        <T k="ryow">Read-your-own-writes</T> means that after you change something, you always see your change. Reading from a lagging
        follower breaks it.
      </>
    ),
    example: (
      <>
        t = 0 the teacher saves 85 on the leader. t = 100 ms the page reloads from a follower that is 200 ms behind: it shows 70. The teacher
        thinks the save failed and types it again. Fix: for 5 s after a user writes, send that user&apos;s reads to the leader. 100 ms &lt; 5
        s, so the reload reads the leader and shows 85.
      </>
    ),
    gotcha: (
      <>
        &quot;Recently wrote&quot; must be remembered per user, not per server: keep the time of the user&apos;s last write in their session
        (F07) so their phone and laptop both read from the leader. Make the window longer than your worst normal lag.
      </>
    ),
  },
  {
    title: 'Monotonic reads',
    definition: (
      <>
        <T k="monotonic">Monotonic reads</T> means once you&apos;ve seen something, a later refresh never shows an older state. Sending each
        request to a random follower breaks it when the followers lag by different amounts.
      </>
    ),
    example: (
      <>
        A classmate posts at t = 0. F1 lags 50 ms, F2 lags 500 ms. Refresh at t = 100 ms lands on F1: the post is there. Refresh at t = 300
        ms lands on F2, which only has writes up to t = 300 - 500 = -200 ms: the post vanishes. Fix: pin each user to one follower (
        {code('user_id mod 2')}), so their refreshes only move forward.
      </>
    ),
    gotcha: (
      <>
        Pinning does not give read-your-own-writes: the pinned follower can still be behind <em>your</em> write. And if the pinned follower
        dies, the user moves to another one and may see one step backwards.
      </>
    ),
  },
  {
    title: 'Failover',
    definition: (
      <>
        <T k="failover">Failover</T> is replacing a dead leader: notice it is gone (no heartbeat for a set time), promote the most
        up-to-date follower, and point writes at it. With async replication, writes the dead leader had confirmed but not yet sent are lost.
      </>
    ),
    example: (
      <>
        Heartbeat every 1 s, dead after 3 misses: 3 s; promotion 2 s; 5 s without writes, so at 10 writes/s, {b('50')} writes are refused
        (the user sees an error and can retry). With 200 ms async lag, 10 × 0.2 = {b('2')} writes the users were told were &quot;saved&quot;
        are gone. With a semi-sync follower promoted: {b('0')} lost.
      </>
    ),
    gotcha: (
      <>
        A timeout can&apos;t tell &quot;dead&quot; from &quot;unreachable&quot;. If the old leader is alive behind a broken network link
        and some clients still reach it, you have two leaders: <T k="splitBrain">split brain</T> (card 8).
      </>
    ),
  },
  {
    title: 'Split brain, read scaling, and where one leader stops',
    definition: (
      <>
        Split brain is two machines both acting as leader and accepting different writes. The fix is fencing: the old leader must be cut off
        before the new one takes writes, with a majority vote deciding who leads (F24). Separately, followers scale reads, never writes.
      </>
    ),
    example: (
      <>
        Split brain: the old leader sets a score to 85, the new one sets it to 70; when they meet, one value must be thrown away (often by
        last-write-wins, F16). Scaling: 150 reads/s over 2 followers at 100 reads/s each = 75% busy; add a third: 50%. Writes: still all
        10/s on one leader whatever the follower count.
      </>
    ),
    gotcha: (
      <>
        When writes outgrow one leader, or users on two continents must write locally, there are two other designs: {b('multi-leader')} (a
        leader per region, and their writes can conflict) and {b('leaderless')} (write to several copies directly, no leader). Both are
        Mastery B2 ({code('ddia-06-replication')}); for scaling writes on one leader&apos;s data, see sharding (F10).
      </>
    ),
  },
];

export const MYTHS: { myth: string; truth: ReactNode }[] = [
  {
    myth: '"Replicas are my backup."',
    truth: (
      <>
        A replica copies mistakes too: a bad {code('DELETE')} reaches every follower within the lag. Backups exist to go back in time;
        replicas only keep you running now.
      </>
    ),
  },
  {
    myth: '"Adding followers makes the database handle more writes."',
    truth: <>Every write still goes to the one leader, and every follower replays all of it. Followers add read capacity only.</>,
  },
  {
    myth: '"Failover is instant and loses nothing."',
    truth: (
      <>
        Detecting a dead leader and promoting a follower takes seconds (5 s in our toy: 50 refused writes), and with async replication the
        last {code('write rate × lag')} confirmed writes are gone.
      </>
    ),
  },
  {
    myth: '"Sync to every follower is the safe choice."',
    truth: (
      <>
        Every write waits for the slowest follower (21 ms instead of 3 ms in our toy), and one dead follower stops all writes. Waiting for
        one nearby follower gives the no-loss guarantee without that.
      </>
    ),
  },
];

/* ---------------- Play ---------------- */

export const CONCEPT =
  'The longer a write waits for copies, the less a crash can lose and the fresher follower reads are. Change a control and watch both sides of that trade move.';

export const DEFAULTS: SimInput = { mode: 'async', lagMs: 200, readFrom: 'follower', crashed: false };

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'Fast but risky', input: { mode: 'async', lagMs: 200, readFrom: 'follower', crashed: false } },
  { name: 'Leader crash (async)', input: { mode: 'async', lagMs: 200, readFrom: 'follower', crashed: true } },
  { name: 'Safe grades', input: { mode: 'semi', lagMs: 200, readFrom: 'own', crashed: false } },
];

export const MISSIONS: ReactNode[] = [
  <>
    Load {b('Fast but risky')}, then switch Mode to Semi-sync: write latency goes from 1 to 3 ms, writes lost if the leader died drop from
    ≈ 2 to 0, and stale re-reads fall from 100% to 50% because F2 still lags. Then pick Sync (all): 21 ms and 0% stale, because every write
    now waits for far-away F2.
  </>,
  <>
    Load {b('Fast but risky')}, then switch Read from to Leader for own writes: stale re-reads drop from 100% to 0% while capacity stays
    200 reads/s (75%). Now pick Leader: capacity falls to 100 reads/s and load jumps to 150% (saturated), 50 reads/s dropped, with two
    followers sitting idle.
  </>,
  <>
    Load {b('Leader crash (async)')}, then drag lag from 200 to 1,000 ms: lost writes rise from ≈ 2 to ≈ 10. Switch Mode to Semi-sync:
    lost drops to 0 and stale re-reads to 0%, but write latency after failover rises from 1 to 21 ms, because the only follower left is F2,
    20 ms away.
  </>,
];

export const MISSIONS_FOOTNOTE =
  '(1) semi: lag F1 = 0, lag F2 = 200; stale = 1 / 2 = 50%; lost = 10 × 0 = 0; sync: 1 + max(2, 20) = 21; both lags 0, so 0%. (2) own: stale 0, 2 read nodes = 200, 150 / 200 = 75%; leader: 1 node = 100, 150 / 100 = 150%, 150 - 100 = 50. (3) 10 × 1000 / 1000 = 10; semi before the crash: lag F1 = 0, so lost 0; after the crash F1 leads and waits for F2: 1 + 20 = 21; lag F2 = 0, so stale 0%; capacity still 1 × 100 = 100 (150%, saturated).';

/* ---------------- Compare ---------------- */

export const RULE_OF_THUMB = [
  'Start with one leader and two followers in other zones, and make one nearby follower semi-synchronous so a crash loses no confirmed write.',
  "Read a user's own recent changes from the leader, pin everyone else to one follower, and alert on replication lag.",
  'Followers add read capacity, never write capacity, and a copy is not a backup; automate failover only with fencing.',
];

export const TOOLS_NOTE =
  'Indicative; from memory, not verified against sources. F04 already listed PostgreSQL and MySQL as databases; these rows are about their replication features.';

export const TOOLS: { tool: string; kind: string; good: string; watch: string }[] = [
  {
    tool: 'PostgreSQL streaming replication (oss)',
    kind: 'Followers ("standbys") stream the leader\'s write-ahead log and replay it; async by default, sync per follower or "any 1 of N"',
    good: 'Readable followers (hot standby); one config line switches a follower to synchronous',
    watch:
      'No built-in automatic failover: you add a tool (e.g. Patroni) or a managed service; long reports on a follower can delay replay or be cancelled',
  },
  {
    tool: 'MySQL replication, async and semi-sync (oss)',
    kind: 'Followers ("replicas") copy the leader\'s binary log; a semi-sync plugin makes the leader wait for one replica to receive each write',
    good: 'Mature, widely hosted, easy read replicas',
    watch:
      'Semi-sync quietly falls back to async if no replica answers within a timeout (seconds, indicative), so the no-loss guarantee can vanish without an error',
  },
  {
    tool: 'Amazon RDS Multi-AZ and read replicas (aws)',
    kind: 'Managed MySQL / PostgreSQL: Multi-AZ keeps a synchronous standby in another zone; read replicas are separate async copies',
    good: 'Automatic failover to the standby in about a minute or two (indicative); read replicas in a few clicks',
    watch: 'Two different features: the classic Multi-AZ standby serves no reads, and read replicas lag and are not failover-safe by default',
  },
  {
    tool: 'MongoDB replica sets (oss)',
    kind: 'A primary and secondaries that copy its operation log, with automatic election of a new primary',
    good: 'Failover in seconds (indicative); writeConcern: "majority" waits for most copies',
    watch: 'Reading from secondaries can be stale; writes confirmed with w: 1 can be rolled back after a failover',
  },
  {
    tool: 'Redis replicas (oss)',
    kind: 'In-memory store with async replicas; Sentinel (or Redis Cluster) handles failover',
    good: 'Very fast reads from replicas; simple setup',
    watch: 'Always async: writes confirmed just before a failover can be lost; WAIT makes that less likely, not impossible',
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'ddia-05-replication',
  translations: [
    {
      intuition: '"The office board everyone copies from, in order"',
      mastery: 'Single-leader replication; the leader streams its write-ahead log (WAL) and followers replay it by log position (LSN)',
    },
    {
      intuition: '"The runners are 200 ms behind"',
      mastery: 'Replication lag: unbounded under load or a partition, monitored in seconds and bytes',
    },
    {
      intuition: '"Wait for one nearby copy before saying saved"',
      mastery: 'Semi-synchronous replication / quorum commit (ANY 1), giving RPO = 0 for an in-region failover',
    },
    {
      intuition: '"I always see my own change; a refresh never goes backwards"',
      mastery: 'Read-your-writes (read-after-write) consistency; monotonic reads',
    },
    {
      intuition: '"Notices lost when the office burns; time without a main board"',
      mastery: 'RPO (how much data a failover may lose) and RTO (how long writes are down)',
    },
    {
      intuition: '"Two boards both think they\'re the main one"',
      mastery: 'Split brain; fencing (STONITH) and a consensus-held leader lease',
    },
  ],
  changes: [
    'Followers sit in other regions 50 to 150 ms away (indicative), so lag stretches to seconds under load and teams write down an explicit RPO and alert on lag instead of assuming "near-instant".',
    'Failover is decided by a majority-backed leader lease and the old leader is fenced before the new one takes writes; one health checker on a timer is how split brain happens (ddia-05-replication, then F24).',
    "When one leader can't take every write, or users must write locally on several continents, systems move to multi-leader or leaderless replication with conflicts and quorums: ddia-06-replication (Mastery B2), after F11.",
  ],
};

/* ---------------- Practice ---------------- */

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${ID}-q1`,
    kind: 'scenario',
    question: (
      <>
        A teacher saves a grade of 85; the page reloads 100 ms later and shows the old 70. Reads go to async followers that are usually 300 ms
        behind. What is the best fix?
      </>
    ),
    options: [
      { id: 'a', text: "For a few seconds after a user saves, send that user's reads to the leader.", correct: true },
      { id: 'b', text: 'Add a third follower so reads are spread wider.' },
      { id: 'c', text: 'Delay the page reload by 1 second.' },
      { id: 'd', text: 'Send each read to a different random follower.' },
    ],
    hint: 'Who needs to see this change right away, and which machine is guaranteed to have it?',
    explanation: (
      <>
        A: the leader has every write the moment it says &quot;saved&quot;, and only the writer&apos;s reads move there, so followers still
        carry everyone else. B adds a copy that is just as far behind. C works only while lag stays under 1 s; lag grows to seconds under
        load, and every teacher waits longer. D changes which lagging follower answers, not whether it lags, and adds the vanishing-post
        problem (monotonic reads).
      </>
    ),
  },
  {
    id: `${ID}-q2`,
    kind: 'scenario',
    question: (
      <>
        A leader takes 50 writes/s with async replication. Its most up-to-date follower is 400 ms behind when the leader crashes, and that
        follower is promoted. About how many writes that users were told were saved are lost?
      </>
    ),
    options: [
      { id: 'a', text: '0: the follower is promoted, so nothing is lost.' },
      { id: 'b', text: 'About 20.', correct: true },
      { id: 'c', text: 'About 50.' },
      { id: 'd', text: 'About 400.' },
    ],
    hint: 'Lost writes = write rate × how far the promoted follower was behind (in seconds).',
    explanation: (
      <>
        B: 50 writes/s × 0.4 s = 20 writes existed only on the dead leader. A would be true only if the follower had confirmed every write
        (synchronous or semi-synchronous). C is one full second of writes, as if the lag were 1 s. D confuses the lag in milliseconds with a
        count of writes.
      </>
    ),
  },
  {
    id: `${ID}-q3`,
    kind: 'scenario',
    question: (
      <>
        The leader saves a write locally in 1 ms. Follower F1 is 2 ms away (round trip) and F2 is 30 ms away. You switch to synchronous
        replication to both followers. How long does each write take now?
      </>
    ),
    options: [
      { id: 'a', text: '3 ms.' },
      { id: 'b', text: '31 ms.', correct: true },
      { id: 'c', text: '33 ms.' },
      { id: 'd', text: '1 ms.' },
    ],
    hint: 'The leader sends to both followers at the same time, and must hear back from both.',
    explanation: (
      <>
        B: the two confirmations travel in parallel, so the write waits for the slower one: 1 + max(2, 30) = 31 ms. A is semi-sync, waiting
        only for F1 (1 + 2). C adds the round trips one after the other (1 + 2 + 30), which isn&apos;t how the leader waits. D is async: no
        waiting at all.
      </>
    ),
  },
  {
    id: `${ID}-q4`,
    kind: 'scenario',
    question: (
      <>
        Students say a classmate&apos;s new comment appears, disappears on refresh, then appears again. Each read goes to a randomly chosen
        async follower, and the followers lag by different amounts. Which fix stops this without slowing down writes?
      </>
    ),
    options: [
      { id: 'a', text: 'Pin each user to one follower, for example by user id.', correct: true },
      { id: 'b', text: "Send the commenter's own reads to the leader for 5 s." },
      { id: 'c', text: 'Add more followers.' },
      { id: 'd', text: 'Make replication synchronous to every follower.' },
    ],
    hint: "The comment isn't the reader's own. What changes between two refreshes?",
    explanation: (
      <>
        A: each refresh now hits the same follower, whose copy only moves forward, so nothing seen can disappear (monotonic reads). B fixes
        read-your-own-writes for the commenter, but the readers here are other students. C adds more followers with different lags, making
        jumps more likely. D would stop it but makes every write wait for the slowest follower and halt when one dies: it slows writes,
        which the question rules out.
      </>
    ),
  },
];

export const DESIGN = {
  id: `${ID}-design`,
  prompt: (
    <>
      Your campus grades portal serves 10,000 students and 400 teachers. At peak (results day) it gets {b('200 reads/s')}, of which about{' '}
      {b('10 reads/s')} are teachers checking pages they just edited, and {b('2 writes/s')} (teachers saving grades). One database machine
      can answer {b('150 reads/s')} (given; indicative for this app), and you want every machine at most 80% busy. The leader and followers
      can sit in three zones of one region, 2 ms apart (round trip). Choose sync or async replication, the number of followers, how reads
      are routed, and how failover works, with arithmetic.
    </>
  ),
  requirements: [
    'A teacher must never see a stale version of a grade they just entered.',
    'A grade a teacher was told is saved must never be lost if the leader dies.',
    'Losing any one machine must not drop reads.',
  ] as ReactNode[],
  walkthrough: [
    <>
      {b('Writes fit one leader.')} 2 writes/s is tiny for one machine, and no amount of followers changes where writes go. No sharding
      needed (F10).
    </>,
    <>
      {b('No lost grades rules out pure async.')} Async loses write rate × lag: 2 × 0.5 s = 1 grade at 500 ms lag, and 2 × 10 = 20 grades if
      a busy follower is 10 s behind. Use {b('semi-sync')}: the leader waits for one follower in another zone, 1 + 2 = {b('3 ms')} per save,
      which no teacher notices. Not sync to all followers: one dead follower would stop all grading.
    </>,
    <>
      {b('Read capacity.')} Budget per machine 150 × 0.8 = 120 reads/s. Students&apos; 200 - 10 = 190 reads/s over 3 followers = 63.3 each
      (63.3 / 150 = 42%). Lose one: 190 / 2 = 95 each (63%), fine. With only 2 followers: 95 each normally, but losing one puts 190 on one
      machine, 127% of capacity and 40 reads/s dropped. So run {b('1 leader + 3 followers')} (N+1, F03). Followers add read capacity; the
      leader still takes all 2 writes/s.
    </>,
    <>
      {b('Teachers read from the leader.')} Route all teacher reads (10 reads/s) to the leader, which has every saved grade the moment it
      says &quot;saved&quot;. Leader load: 2 writes/s + 10 reads/s, far below 120. That guarantees read-your-own-writes without any timing
      guesswork.
    </>,
    <>
      {b('Students are pinned.')} Each student reads from follower {code('student_id mod 3')}, so refreshes never go backwards (monotonic
      reads). A grade may appear for students a few hundred ms late, which is acceptable.
    </>,
    <>
      {b('Semi-sync detail.')} Let the leader wait for whichever of two in-region followers confirms first (&quot;any 1 of 2&quot;), so one
      slow follower can&apos;t stall saves. Alert if neither is confirming, because then you are silently async.
    </>,
    <>
      {b('Failover.')} Heartbeat every 1 s, dead after 3 misses (3 s), promote in about 2 s: about 5 s without writes, 2 × 5 = {b('10')}{' '}
      saves refused. The teacher&apos;s page retries them; the save is a {code('PUT')} of the grade, so retrying is safe (idempotent, F02).
      Promote the follower that confirmed the latest write: {b('0')} saved grades lost. Teacher reads move to the new leader.
    </>,
    <>
      {b('No split brain, and real backups.')} Use a managed failover or a majority-vote tool so the old leader is fenced off before the new
      one accepts saves (F24). Keep nightly backups plus archived logs: a teacher&apos;s mistaken bulk delete is copied to every follower
      within milliseconds.
    </>,
  ] as ReactNode[],
  rubric: [
    'You showed with arithmetic (write rate × lag) why async can lose grades, and picked semi-sync with its write-latency cost (3 ms).',
    'You explained why not sync to all followers (one dead follower stops writes).',
    'You sized followers from the read budget and checked the numbers after losing one machine.',
    "You routed teachers' reads to the leader (read-your-own-writes) and pinned students (monotonic reads), and said which anomaly each fixes.",
    'You gave failover numbers (detection + promotion time, refused writes, 0 lost), made retries safe, and named fencing against split brain.',
    'You said replicas are not backups.',
  ] as ReactNode[],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'Replica', def: DEFS.replica },
  { term: 'Leader', def: DEFS.leader },
  { term: 'Follower', def: DEFS.follower },
  { term: 'Synchronous replication', def: DEFS.sync },
  { term: 'Asynchronous replication', def: DEFS.async },
  { term: 'Replication lag', def: DEFS.lag },
  { term: 'Read-your-own-writes', def: DEFS.ryow },
  { term: 'Monotonic reads', def: DEFS.monotonic },
  { term: 'Failover', def: DEFS.failover },
  { term: 'Split brain', def: DEFS.splitBrain },
];
