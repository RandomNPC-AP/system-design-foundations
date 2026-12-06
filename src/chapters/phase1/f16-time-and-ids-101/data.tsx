import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

const ID = 'f16-time-and-ids-101';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  drift:
    "How fast a machine's clock gains or loses time against true time, measured in ppm (parts per million); 50 ppm is about 4.3 s a day (indicative).",
  ntp: 'Network Time Protocol: a machine asks time servers for the time, corrects for the network round trip, and adjusts its own clock; it keeps clocks within milliseconds, not exactly equal.',
  skew: "The difference between two machines' clocks at the same moment, e.g. server S2 reads 50 ms behind server S1.",
  wall: 'The time-of-day clock (10:00:00.100) that NTP keeps adjusting, even backwards; right for stamping when something happened, wrong for measuring how long it took.',
  monotonic:
    'A counter that only moves forward, such as milliseconds since the machine booted; right for durations and timeouts, meaningless to compare between machines.',
  lamport:
    'A counter on each machine that is carried in every message; the receiver sets its counter to max(own, received) + 1, so an effect always gets a bigger number than its cause.',
  autoInc: 'An id handed out by one database counter: 1, 2, 3, … Simple, ordered and 8 bytes, but one place makes every id.',
  uuid: 'A 128-bit id. Version 4 fills 122 bits at random, so any machine can make one without asking anyone, but the ids have no order; version 7 starts with a timestamp instead.',
  snowflake:
    'A 64-bit id built from a 41-bit millisecond timestamp, a 10-bit machine id and a 12-bit sequence number; unique without coordination as long as machine ids differ, and roughly sorted by time.',
  epoch:
    'The starting moment a timestamp counts from: Unix uses 1970-01-01; a Snowflake scheme picks its own, such as 2026-01-01, which sets when its 41 bits run out.',
} as const;

type DefKey = keyof typeof DEFS;

function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const code = (s: string) => <code className="font-mono text-xs">{s}</code>;
const b = (s: ReactNode) => <strong className="font-medium text-zinc-100">{s}</strong>;

export const SUMMARY =
  'Every machine keeps its own clock and none of them agree exactly: see why "sort by timestamp" can put a reply before its question, and how to hand out unique ids from many machines without a single counter.';

export const PREREQS: ReactNode[] = [
  <>
    From F04: a primary key names exactly one row, and an index is a sorted tree of keys; a new key is filed in its sorted place.
  </>,
  <>
    From F10 and F11: rows are split across shards, and F11&apos;s last-write-wins kept the larger timestamp from a node whose clock ran 50
    ms slow, losing the later click.
  </>,
  <>
    Binary: 10 bits hold 2<sup>10</sup> = 1,024 values, 12 bits hold 4,096, and shifting a number left by 12 bits multiplies it by 4,096.
  </>,
];

export const ANALOGY: ReactNode = (
  <>
    At a city marathon, marshals at each checkpoint write down runners&apos; times on their own wristwatches, and the watches disagree by a
    few seconds. Compare one runner&apos;s times across two marshals and she can appear to reach checkpoint 2 before she left checkpoint 1.
    Bib numbers come from several registration booths, each with its own prefix (booth 3 hands out 3-0001, 3-0002, …), so no two runners
    share a number although the booths never talk. The analogy breaks down on scale: watches drift by seconds a day, while servers disagree
    by milliseconds and hand out millions of numbers a second.
  </>
);

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: (
      <>
        Your app runs on many machines, and two everyday jobs quietly assume there is only one. &quot;Sort by time&quot; assumes one clock,
        but every machine keeps its own and they disagree by milliseconds. &quot;Give each row a new id&quot; assumes one counter, but one
        database handing out every id is a bottleneck, and it breaks once you shard (F10).
      </>
    ),
  },
  {
    label: 'Fix',
    body: (
      <>
        Keep clocks close with <T k="ntp">NTP</T>, time durations with a <T k="monotonic">monotonic clock</T>, and when cause and effect must
        stay in order, carry a counter inside each message. For ids, let each machine make its own: random (<T k="uuid">UUID</T>), or time
        + machine number + counter (<T k="snowflake">Snowflake</T>), which stays unique without talking and sorts roughly by time.
      </>
    ),
  },
  {
    label: 'When not to use it',
    body: (
      <>
        At 10,000 users one database can hand out <T k="autoInc">auto-increment</T> ids for years. Don&apos;t build an id scheme until one
        counter is your bottleneck or you shard.
      </>
    ),
  },
];

export const TOY_SETUP: ReactNode = (
  <>
    Toy setup: {b('QuadMarket')}, a campus marketplace, runs on app servers that each keep their own clock. Server {b('S1')} is correct;
    server {b('S2')}&apos;s clock runs {b('50 ms slow')} (the same skew as F11&apos;s laptop node). Asha asks &quot;Is the bike still
    available?&quot; through S1 at true time {code('10:00:00.100')}. Ben replies &quot;Yes!&quot; 20 ms later (true time{' '}
    {code('10:00:00.120')}) through S2.
  </>
);

export const TOY_TABLE: { who: string; server: string; trueTime: string; stamp: string; note: string }[] = [
  { who: 'Asha: "Is the bike still available?"', server: 'S1 (correct)', trueTime: '.100', stamp: '.100', note: 'S1 writes .100' },
  { who: 'Ben: "Yes!"', server: 'S2 (50 ms slow)', trueTime: '.120', stamp: '.070', note: 'S2 reads .120 − 50 = .070' },
];

export const TOY_SORT: ReactNode = (
  <>
    Sorted by timestamp, the reply ({code('.070')}) comes {b('before')} the question ({code('.100')}). The Snowflake toy used below: epoch ={' '}
    {code('2026-01-01 00:00:00.000 UTC')}; app server {b('M3')} has machine id {b('3')}.
  </>
);

export const TRACE_TITLE =
  'Toy setup: Snowflake-style ids, epoch 2026-01-01. Ben\'s reply reaches app server M3 (machine id 3) exactly 1,000 ms after the epoch.';

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Read the clock',
    detail: (
      <>
        M3 reads its <T k="wall">wall clock</T>: {b('1,000')} ms since the <T k="epoch">epoch</T>. Its last id used ms 1,000 too, and{' '}
        {b('5')} ids were already made in this ms.
      </>
    ),
  },
  {
    label: 'Next sequence',
    detail: (
      <>
        Same ms, so the sequence number (a counter inside one ms) goes up: {b('5')} (it restarts at 0 each new ms). At most 4,096 per ms (12
        bits).
      </>
    ),
  },
  {
    label: 'Pack the bits',
    detail: (
      <>
        {code('1000 × 4,194,304 + 3 × 4,096 + 5')} = 4,194,304,000 + 12,288 + 5 = {b('4,194,316,293')}. Time sits in the top bits, so a
        later ms always gives a bigger id on this machine.
      </>
    ),
  },
  {
    label: 'Insert the row',
    detail: (
      <>
        The database files the id in its primary-key index (F04). It is the biggest key so far, so it lands at the {b('end')} of the sorted
        index: 1 page touched, next to the last insert.
      </>
    ),
  },
  {
    label: 'The price',
    detail: (
      <>
        Asha&apos;s question came from S1, whose clock is {b('50 ms')} ahead of S2&apos;s. A reply made on the slower server within 50 ms of
        the question gets a smaller timestamp, so it sorts {b('first')}. Ids are only roughly time-sorted across machines.
      </>
    ),
  },
];

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: "Every machine's clock drifts",
    definition: (
      <>
        A computer keeps time with a small quartz crystal that ticks a little too fast or too slow. That error rate is called{' '}
        <T k="drift">clock drift</T>, measured in ppm (parts per million: microseconds gained or lost per second).
      </>
    ),
    example: (
      <>
        50 ppm (indicative) = 50 µs per second. A day is 86,400 s: 86,400 × 50 µs = {b('4.32 s')} a day. If S1 gains 50 ppm and S2 loses 50
        ppm, after one day without correction they are {b('8.64 s')} apart.
      </>
    ),
    gotcha: (
      <>
        Drift changes with temperature and load, so you can&apos;t measure it once and subtract it forever. Clocks must be corrected again
        and again from an outside source.
      </>
    ),
  },
  {
    title: 'NTP keeps clocks close, not equal',
    definition: (
      <>
        <T k="ntp">NTP</T> (Network Time Protocol) asks a time server for the time and corrects for the round trip. Small errors are fixed by
        a slew (running the clock slightly faster or slower until it catches up); large ones by a step (jumping the clock straight to the
        new time).
      </>
    ),
    example: (
      <>
        S2 sends a request at 10:00:00.000 by its own clock; the reply says &quot;10:00:05.000&quot; and arrives at 10:00:00.020, a 20 ms
        round trip. NTP assumes the answer is 10 ms old, so true time ≈ {b('10:00:05.010')}: S2 is 5.010 s behind. If the trip out took 15
        ms and back 5 ms, that guess is {b('5 ms')} off.
      </>
    ),
    gotcha: (
      <>
        A step can move the clock {b('backwards')}: a clock 200 ms fast is jumped back 200 ms, so it shows the same 200 ms twice. Within one
        data center NTP keeps servers within a few milliseconds (indicative), never zero; the difference between two clocks at the same
        moment is the <T k="skew">clock skew</T>.
      </>
    ),
  },
  {
    title: 'Wall clock vs monotonic clock',
    definition: (
      <>
        Every machine has two clocks. The <T k="wall">wall clock</T> says the time of day and is adjusted by NTP. The{' '}
        <T k="monotonic">monotonic clock</T> only moves forward (for example, ms since boot) and nobody ever adjusts it. &quot;Monotonic&quot;
        means &quot;only moves forward&quot;, the same word as F09&apos;s monotonic reads, applied to a clock.
      </>
    ),
    example: (
      <>
        A request starts at wall 10:00:00.000, monotonic {b('5,000')} ms. Midway, NTP steps the wall clock back 200 ms. It ends 50 ms later:
        wall 09:59:59.850, so wall end − start = {b('−150 ms')}. Monotonic: 5,050 − 5,000 = {b('50 ms')}, correct.
      </>
    ),
    gotcha: (
      <>
        Time durations and timeouts with the monotonic clock; stamp &quot;when did this happen&quot; with the wall clock. Never compare two
        machines&apos; monotonic readings: each counts from its own boot.
      </>
    ),
  },
  {
    title: 'Sorting by timestamp across machines',
    definition: (
      <>
        A timestamp tells you what one machine&apos;s clock said. Across two machines with skew s, an earlier event on the machine whose clock
        is ahead and a later event Δ ms after it on the other machine get stamps in the wrong order whenever {b('Δ < s')}.
      </>
    ),
    example: (
      <>
        Asha&apos;s question via S1: stamp {code('.100')}. Ben&apos;s reply via S2, 20 ms later, with S2 50 ms slow:{' '}
        {code('.120 − 50 = .070')}. Δ = 20 &lt; 50, so the reply sorts {b('before')} the question. A reply 60 ms later gets {code('.110')}: Δ
        = 60 &gt; 50, correct order. This is exactly why F11&apos;s {code('mug')}, clicked 20 ms after {code('notebook')} on a 50 ms slow
        node, lost under last-write-wins.
      </>
    ),
    gotcha: (
      <>
        Better NTP shrinks the window; it never closes it. Any two events on different machines closer together than the skew can swap
        places, and nothing in the data tells you it happened.
      </>
    ),
  },
  {
    title: 'Lamport clock: carry a counter in every message',
    definition: (
      <>
        A <T k="lamport">Lamport clock</T> ignores the time of day. Each machine keeps a counter; every message carries the sender&apos;s
        number, and the receiver sets its counter to max(own, received) + 1. An event that <em>depends on</em> another one (a reply to a
        question) always gets a bigger number.
      </>
    ),
    example: (
      <>
        S1&apos;s counter is 5; Asha&apos;s question gets {b('6')} and carries 6. S2&apos;s counter is 3; when Ben replies to the question it
        has seen, S2 takes max(3, 6) + 1 = {b('7')}. Sort by these numbers: question 6, reply 7, correct, whatever the clocks say.
      </>
    ),
    gotcha: (
      <>
        It only orders cause → effect. An unrelated listing that S2 stamped 4 earlier says nothing about real time, and two events that
        never saw each other can&apos;t be told apart from &quot;one came first&quot;. Detecting &quot;happened side by side&quot; needs a
        vector clock, one counter per machine (named in F11). Agreeing on one order for <em>everything</em> is consensus (F24).
      </>
    ),
  },
  {
    title: 'Auto-increment from one database',
    definition: (
      <>
        An <T k="autoInc">auto-increment ID</T> comes from one database counter: 1, 2, 3, …. It is short (8 bytes), unique and in exact
        arrival order, because one place hands out every number.
      </>
    ),
    example: (
      <>
        One database doing 5,000 inserts/s (indicative, F10&apos;s machine): ids are capped at {b('5,000/s')} however many app servers you
        add. Split {code('messages')} over 4 shards (F10), each with its own counter, and all four hand out id {b('1')}: four different rows
        with the same id.
      </>
    ),
    gotcha: (
      <>
        The classic patch is booth prefixes by arithmetic: shard k hands out k, k + 4, k + 8, … (shard 1: 1, 5, 9; shard 2: 2, 6, 10).
        Unique again, but adding a 5th shard breaks the pattern, and ids from different shards no longer follow time.
      </>
    ),
  },
  {
    title: 'Random UUID v4',
    definition: (
      <>
        A <T k="uuid">UUID</T> is a 128-bit (16-byte) id. Version 4 fills {b('122')} of those bits at random, so any machine makes one on its
        own, with no counter and no coordination.
      </>
    ),
    example: (
      <>
        Birthday-style toy (the birthday problem: matches appear sooner than you expect): draw 100 random four-digit tickets (10,000 possible
        values); the chance two match is about 1 − e<sup>−100²/20,000</sup> ≈ {b('39%')}. With 2<sup>122</sup> ≈ 5.3 × 10<sup>36</sup>{' '}
        values, 1,000,000,000 UUIDs repeat with chance about (10<sup>9</sup>)² ÷ (2 × 5.3 × 10<sup>36</sup>) ≈ {b('9.4 × 10⁻²⁰')} (indicative).
      </>
    ),
    gotcha: (
      <>
        Random means no order: sort by id and a reply lands before its question half the time. And each new key lands at a random spot in
        the sorted index (F04): 100 inserts into a 10,000-page index touch about {b('99.5')} different pages instead of 1, in a key twice as
        wide as 8 bytes.
      </>
    ),
  },
  {
    title: 'Snowflake: time + machine + counter',
    definition: (
      <>
        A <T k="snowflake">Snowflake ID</T> packs 64 bits: 1 unused sign bit, {b('41')} bits of milliseconds since an{' '}
        <T k="epoch">epoch</T>, {b('10')} bits of machine id and {b('12')} bits of sequence number. Like booth prefixes, each machine&apos;s
        ids can&apos;t clash with another&apos;s.
      </>
    ),
    example: (
      <>
        2<sup>12</sup> = {b('4,096')} ids per ms per machine = 4,096,000/s; 2<sup>10</sup> = {b('1,024')} machines → 4,194,304,000/s in
        total. 2<sup>41</sup> ms = 2,199,023,255,552 ms ≈ {b('69.7 years')}: from a 2026-01-01 epoch, until September 2095. UUIDv7 is the
        same idea in 128 bits: a 48-bit ms timestamp followed by random bits, no machine id needed.
      </>
    ),
    gotcha: (
      <>
        If NTP steps M3&apos;s clock back 50 ms, M3 would reuse ms it already used, restarting the sequence at 0: duplicate ids. So the
        generator remembers its last ms and {b('waits')} until the clock passes it (or refuses if the jump is large). Across machines, ids
        follow each machine&apos;s clock, so they are only roughly time-sorted (card 4).
      </>
    ),
  },
];

export const MYTHS: { myth: string; truth: ReactNode }[] = [
  {
    myth: "NTP keeps every server's clock exactly right.",
    truth:
      'It keeps them within a few milliseconds (indicative), and when a clock is far off it steps it, sometimes backwards. Code must expect two servers to disagree and a clock to repeat a moment.',
  },
  {
    myth: 'To time a request, subtract the start time from the end time.',
    truth:
      'With the wall clock, a 200 ms NTP step during a 50 ms request gives −150 ms. Durations and timeouts belong on the monotonic clock.',
  },
  {
    myth: 'Snowflake ids are time-ordered, so sorting by id gives the exact order of events.',
    truth:
      'Each id carries its own machine\'s clock. Two events on different machines closer together than the skew (20 ms apart vs 50 ms skew) come out in the wrong order.',
  },
  {
    myth: 'A random UUID is just a bigger auto-increment.',
    truth:
      'It is twice the size (16 vs 8 bytes) in every index that stores it, it has no order, and its inserts scatter across the index: about 99.5 pages per 100 inserts instead of 1.',
  },
];

// ---------- Play ----------

export const CONCEPT: ReactNode = (
  <>
    You pick how ids are made, how many ids per second the app needs, how many app servers make them, and how far one server&apos;s clock
    runs ahead. The sandbox shows whether the scheme keeps up, how often a reply sorts before its question, what happens when NTP pulls the
    fast clock back, where new keys land in the index, and how sure you can be that ids never repeat. One idea:{' '}
    {b(
      'one counter is ordered but is a bottleneck, random ids need no coordination but have no order, and time-based ids are fast and index-friendly but inherit every clock\'s error.',
    )}
  </>
);

export const WORKLOAD: string[] = [
  'Database counter: one database applies 5,000 inserts/s (F10\'s machine). Under Auto-increment every new id is one insert there.',
  'Snowflake layout: 41-bit ms timestamp from epoch 2026-01-01 00:00:00 UTC, 10-bit machine id (1,024 values), 12-bit sequence (4,096 per ms). Load is spread evenly over the machines.',
  'Clocks: M0 and every other machine are correct; M1 runs s ms fast. At some moment NTP notices and steps M1 back s ms. The Snowflake generator\'s policy is fixed: wait until its clock passes the last ms it used.',
  'Order test: 8 fixed question → reply pairs. Each question is created on M1 and its reply on M0, Δ ms later in true time: Δ = 5, 15, 25, 35, 45, 65, 85, 120 ms. No Δ is a multiple of 10, so with skew in steps of 10 there are no ties.',
  'Index test: the primary-key index has 10,000 pages; count the pages the next 100 inserts touch.',
  'Uniqueness: ids made over one year = load × 31,536,000 s.',
];

export const WORKLOAD_NOTE =
  'All figures are indicative toy numbers chosen so the arithmetic is easy to check by hand. The UUID order result is the expected half (4 of 8), not a random draw; the dots in the index strip for UUID v4 sit at page (i × 6,151) mod 10,000, illustrative only (the metric shows the formula value, ≈ 99.5).';

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'One database for every id', input: { scheme: 'auto', load: 10000, machines: 4, skew: 50 } },
  { name: 'Clocks 50 ms apart', input: { scheme: 'snowflake', load: 10000, machines: 4, skew: 50 } },
  { name: 'Random UUIDs', input: { scheme: 'uuid', load: 1000000, machines: 8, skew: 50 } },
];

export const PRESET_TABLES: { name: string; rows: [string, string, string][] }[] = [
  {
    name: 'One database for every id',
    rows: [
      ['Throughput', '10,000 > 5,000; util 10,000 ÷ 5,000 = 200%', '10,000/s needed · one database does 5,000/s · single bottleneck (saturated)'],
      ['Order', 'one counter', '0 of 8 pairs'],
      ['NTP step', 'no clock in the id', 'not affected: no clock in the id'],
      ['Index', 'ids only grow', '1 of 10,000 (end of index) · 8 B keys'],
      ['Uniqueness', '', 'guaranteed · one counter'],
    ],
  },
  {
    name: 'Clocks 50 ms apart',
    rows: [
      ['Throughput', 'cap 4 × 4,096 × 1,000 = 16,384,000; k = 10,000 ÷ 4,000 = 2.5; util 10,000 ÷ 16,384,000 = 0.061%', '10,000/s of 16,384,000/s (0.06%) · 2.5 per ms per machine'],
      ['Order', 'Δ < 50: 5, 15, 25, 35, 45', '5 of 8 pairs'],
      ['NTP step', 'wait 50 ms; held 2.5 × 50 = 125; trusted would reissue min(2.5, 4,096) × 50 = 125', 'waits 50 ms · ≈ 125 ids delayed'],
      ['Index', 'timestamp in the top bits', '1 of 10,000 (end of index) · 8 B keys'],
      ['Uniqueness', '', 'unique while machine ids differ · 4 of 1,024 · lasts to Sep 2095'],
    ],
  },
  {
    name: 'Random UUIDs',
    rows: [
      ['Throughput', '1,000,000 ÷ 8 = 125,000', 'no shared limit · 125,000/s per machine'],
      ['Order', 'expected half of 8', '≈ 4 of 8 (random order)'],
      ['NTP step', 'no clock in the id', 'not affected: no clock in the id'],
      ['Index', '10,000 × (1 − 0.9999^100) = 99.507', '≈ 99.5 of 10,000 (scattered) · 16 B keys'],
      ['Uniqueness', 'n = 1,000,000 × 31,536,000 = 3.1536 × 10^13; n² = 9.945 × 10^26; ÷ (2 × 5.317 × 10^36)', 'repeat in a year ≈ 9.4 × 10⁻¹¹'],
    ],
  },
];

export const DEFAULT_NOTE =
  'Default state (Snowflake, 10,000, 4 machines, 0 ms): throughput 10,000/s of 16,384,000/s (0.06%) · 2.5 per ms per machine, order 0 of 8, NTP step "clocks agree: nothing to step back", index 1 of 10,000 · 8 B, uniqueness 4 of 1,024 · lasts to Sep 2095.';

export const MISSIONS: string[] = [
  'Load One database for every id: saturated, 10,000/s against one database\'s 5,000/s. Switch to Snowflake: 10,000/s of 16,384,000/s (0.06%). Now set Load to 10,000,000 and Machines to 2: each machine needs 5,000 per ms, more than 4,096: sequence runs out (saturated). Set Machines to 3: 12,288,000/s, 81.4% (warn).',
  'Load Clocks 50 ms apart: 5 of 8 replies sort before their question, and when NTP pulls M1 back it waits 50 ms holding about 125 ids. Set skew to 20: 2 of 8 (the 5 ms and 15 ms pairs), wait 20 ms, ≈ 50 ids. Set skew to 100: 7 of 8, only the 120 ms pair survives. Then set Machines to 1: 0 of 8, because one clock can\'t disagree with itself.',
  'Load Random UUIDs: ≈ 4 of 8 in random order and ≈ 99.5 index pages for 100 inserts. Switch to Snowflake: 1 page · 8 B keys and 1,000,000/s of 32,768,000/s (3.05%), but order becomes 5 of 8: the clock is back in the id. Switch to Auto-increment: 1,000,000/s against 5,000/s, single bottleneck (saturated).',
];

export const MISSION_ARITHMETIC =
  'Missions: (1) Snowflake, 4 machines, 10,000/s as preset 2. 10,000,000 ÷ (2 × 1,000) = 5,000 > 4,096 → saturated (util 10,000,000 ÷ 8,192,000 = 122.1%). 3 machines: cap 12,288,000; k = 3,333.3; util 81.38%. (2) skew 20: Δ < 20 → 5, 15; held 2.5 × 20 = 50. Skew 100: all Δ except 120; held 250. M = 1 → hasSkew false → 0, step not applicable. (3) Snowflake, M 8: cap 32,768,000; util 1,000,000 ÷ 32,768,000 = 3.05%; k = 125; Δ < 50 → 5 of 8; held 125 × 50 = 6,250. Auto: 1,000,000 > 5,000 → saturated.';

// ---------- Compare & Bridge ----------

export const RULE_OF_THUMB: ReactNode[] = [
  'Use the monotonic clock for durations and timeouts, and never trust timestamps from two machines to be in order when they are closer than the clock skew.',
  'When order really matters, take it from one place: one counter per conversation, a Lamport number carried in messages, or one queue partition (F14).',
  "One database's auto-increment until you shard; then time-ordered 64-bit ids (Snowflake, or UUIDv7 if 16 bytes is fine) with assigned machine ids and a wait-or-refuse rule for clocks that step back.",
];

export const TOOLS_NOTE = 'Indicative; from memory, not verified against sources.';

export const TOOLS: { tool: string; kind: ReactNode; good: ReactNode; watch: ReactNode }[] = [
  {
    tool: 'NTP / chrony (oss)',
    kind: "The protocol and a common Linux daemon that sync a machine's clock to time servers",
    good: 'Keeping servers within milliseconds of each other in one data center (indicative); slewing small errors smoothly',
    watch: 'Large errors are stepped, sometimes backwards; over the public internet errors of tens of ms are common (indicative)',
  },
  {
    tool: 'PostgreSQL sequences / MySQL AUTO_INCREMENT (oss)',
    kind: 'A counter inside one database that hands out the next integer for a column',
    good: 'Simple, 8-byte, ordered ids with zero extra parts',
    watch: 'One database makes every id; rolled-back inserts leave gaps; separate shards duplicate ids unless each counts with an offset and step',
  },
  {
    tool: 'UUID v4 / UUIDv7 (RFC 9562)',
    kind: 'Standard 128-bit ids: v4 is 122 random bits, v7 is a 48-bit ms timestamp plus random bits',
    good: 'No coordination at all; v7 also sorts by time, so inserts land near the end of the index',
    watch: "16 bytes in every index that stores them; v4 scatters inserts; v7 depends on the machine's clock",
  },
  {
    tool: 'Twitter Snowflake (and Discord / Instagram variants)',
    kind: "64-bit ids: 41-bit ms timestamp, 10-bit machine id, 12-bit sequence; Instagram's variant runs inside PostgreSQL with shard-id bits",
    good: '8-byte, time-sortable ids, about 4 million per second per machine',
    watch: 'Machine ids must be assigned, never picked at random; a clock that steps back must make the generator wait or refuse',
  },
  {
    tool: 'ULID (oss spec)',
    kind: '128-bit id: 48-bit ms timestamp + 80 random bits, written as 26 characters that sort as text',
    good: 'Time-sortable ids that also sort correctly as strings (logs, file names)',
    watch: 'Same size as a UUID; ids made in the same ms are in random order unless a "monotonic" mode is used',
  },
  {
    tool: 'Google Spanner TrueTime (contrast)',
    kind: 'A clock API that returns an interval "now is between earliest and latest", backed by GPS and atomic clocks',
    good: 'Lets a global database wait out the uncertainty (a few ms, indicative) so commits are ordered by real time',
    watch: "Needs special hardware and Google's infrastructure; it is M07's topic, not a library you install",
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-07-clocks-and-ids',
  translations: [
    {
      intuition: '"Marshals\' wristwatches disagree by a few seconds"',
      mastery: 'Clock drift (ppm) and skew; NTP slew vs step; bounded clock uncertainty (ε)',
    },
    {
      intuition: '"Time a request with a stopwatch, not the wall clock"',
      mastery: 'Monotonic clock vs time-of-day clock (CLOCK_MONOTONIC vs CLOCK_REALTIME); negative durations',
    },
    {
      intuition: '"Each message carries a number; take max + 1"',
      mastery: 'Lamport timestamps and hybrid logical clocks (HLC); causal order vs total order',
    },
    {
      intuition: '"Booth prefix + counter"',
      mastery: 'Snowflake layout: worker-id assignment and leases, sequence bits, per-node ceiling',
    },
    {
      intuition: '"Random tickets scatter across the catalogue"',
      mastery: 'UUIDv4 B-tree locality (random leaf inserts) vs append-only UUIDv7 / identity keys',
    },
    {
      intuition: '"A runner seems to arrive before she left"',
      mastery: 'Causal inversion window = clock skew; clock rollback policy (wait, refuse, trust)',
    },
  ],
  changes: [
    'Machine ids are handed out by a lease from a coordination service, because autoscaled servers come and go and 30 servers picking 10-bit ids at random collide about a third of the time.',
    'Systems that need "committed before" across the whole world use clocks with a known error bound (TrueTime-style) and wait out the uncertainty, or hybrid logical clocks with a maximum-offset guard.',
    'Clock faults get explicit rules with limits: wait out small backward steps, refuse and fail over on large ones, and smear leap seconds so no clock ever repeats a second.',
  ],
};

// ---------- Practice ----------

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${ID}-q1`,
    kind: 'scenario',
    question:
      'QuadMarket stamps each chat message with created_at from the app server that handled it and sorts by it. Three servers are kept within about 40 ms of each other. When a buyer taps "Buy now", a worker on another server posts "Order placed" about 10 ms later, and users sometimes see "Order placed" above "Buy now". What is the best fix?',
    options: [
      { id: 'a', text: 'Tune NTP until the servers agree within 1 ms.' },
      { id: 'b', text: 'Switch message ids to random UUID v4 and sort by id.' },
      {
        id: 'c',
        text: 'Give every message a per-conversation number: each new message takes max(numbers it has seen) + 1, and sort by that.',
        correct: true,
      },
      { id: 'd', text: 'Store created_at in microseconds instead of milliseconds.' },
    ],
    hint: 'The two messages are 10 ms apart on different servers that can disagree by 40 ms. Which option stops depending on clocks at all?',
    explanation: (
      <>
        10 ms is less than the 40 ms skew, so the later message can get the smaller stamp. A counter carried with the conversation,
        Lamport-style, gives &quot;Order placed&quot; a bigger number than the &quot;Buy now&quot; it reacts to, whatever the clocks say (C).
        Tighter NTP (A) shrinks the window but never to zero, and a 1 ms gap could still swap; a backward step could swap more. Random UUIDs
        (B) have no order at all: about half of all pairs would swap. Microseconds (D) add precision, not accuracy: the clocks are still 40 ms
        apart.
      </>
    ),
  },
  {
    id: `${ID}-q2`,
    kind: 'scenario',
    question:
      'A service times out requests with elapsed = wallNow() − start. The logs show one request with elapsed = −180 ms, and NTP stepped that server\'s clock back 200 ms at the same moment. What should change?',
    options: [
      { id: 'a', text: 'Measure elapsed with the monotonic clock.', correct: true },
      { id: 'b', text: 'Sync NTP every second instead of every few minutes.' },
      { id: 'c', text: 'Store start in UTC instead of local time.' },
      { id: 'd', text: 'Ask the database for the current time at the start and at the end.' },
    ],
    hint: 'The request really took 20 ms. Which clock can never jump backwards?',
    explanation: (
      <>
        The request took 20 ms, but the wall clock lost 200 ms in the middle: 20 − 200 = −180 ms. The monotonic clock is never adjusted, so it
        reads 20 ms (A). Syncing more often (B) gives NTP more chances to adjust, not fewer. UTC vs local time (C) changes the time zone, not
        the step. The database&apos;s clock (D) is another wall clock that can be stepped too, and it adds two round trips.
      </>
    ),
  },
  {
    id: `${ID}-q3`,
    kind: 'scenario',
    question:
      'A Snowflake-style generator (12-bit sequence) runs on 6 machines. A flash sale needs 30,000,000 ids per second, spread evenly. What happens?',
    options: [
      { id: 'a', text: 'Fine: 1,024 machine ids give room for 4 billion ids per second.' },
      {
        id: 'b',
        text: 'Short: each machine needs 5,000 ids per ms but gets 4,096, so generators wait for the next ms; 8 machines (32,768,000/s) would cover it.',
        correct: true,
      },
      { id: 'c', text: 'Duplicate ids appear once the 4,096 sequence values in a ms are used up.' },
      { id: 'd', text: "Snowflake can't go past one machine's limit, so switch to auto-increment." },
    ],
    hint: 'Work out ids per ms per machine, and compare with 2^12.',
    explanation: (
      <>
        30,000,000 ÷ 6 ÷ 1,000 = 5,000 per ms per machine, above 4,096; 6 × 4,096,000 = 24,576,000/s &lt; 30,000,000. Running out makes the
        generator wait for the next ms, and ceil(30,000,000 ÷ 4,096,000) = ceil(7.32) = 8 machines fixes it (B). A counts machine ids that{' '}
        <em>could</em> exist, not the 6 that run. C: a correct generator never reuses a sequence value; it waits instead. D is backwards: one
        database counter (5,000/s in our toy) is far slower, and Snowflake capacity grows with every machine.
      </>
    ),
  },
  {
    id: `${ID}-q4`,
    kind: 'scenario',
    question:
      "QuadMarket's orders table is split across 4 shards (F10), and each shard's AUTO_INCREMENT started at 1, so four different orders now have id 1. The team wants ids that are unique across shards, 8 bytes wide, land at the end of each index, and need no central service. Which choice fits?",
    options: [
      { id: 'a', text: 'Keep AUTO_INCREMENT per shard; the shard number makes rows distinct.' },
      { id: 'b', text: 'Random UUID v4 ids.' },
      { id: 'c', text: 'One extra database whose only job is handing out the next id.' },
      {
        id: 'd',
        text: 'Snowflake-style ids: timestamp, a unique machine id per app server, and a per-ms sequence.',
        correct: true,
      },
    ],
    hint: 'Check each option against all four wishes: unique, 8 bytes, end of the index, no central service.',
    explanation: (
      <>
        Snowflake ids are unique because each server&apos;s machine id differs, they are 64 bits, and the timestamp in the top bits makes new
        ids land near the end of the index, with no service to call (D). A is today&apos;s bug: anything that receives an id without its shard
        (a URL, a payment record) can&apos;t tell the four orders apart. B is unique without coordination, but 16 bytes and scattered across
        the index. C is unique, 8 bytes and ordered, but it is exactly the central service they wanted to avoid: one bottleneck and one point
        of failure on every create.
      </>
    ),
  },
];

export const DESIGN = {
  id: `${ID}-design`,
  prompt: (
    <>
      &quot;QuadMarket&quot; is a campus marketplace with {b('10,000')} users today and a plan for {b('1,000,000')}. It needs ids for{' '}
      {b('listings, messages and orders')}, created on {b('8')} app servers and stored on {b('4')} database shards (F10). Choose the id
      scheme, say how each server gets its machine id, compute the headroom at peak, say what happens when NTP steps a server&apos;s clock
      back, and explain how sorting a conversation&apos;s messages by id behaves when servers are up to {b('20 ms')} apart. Show the
      arithmetic.
    </>
  ),
  requirements: [
    'Per user per day: 0.5 listings, 20 messages, 0.2 orders.',
    'Peak = 10× the daily average (F08).',
    'One database applies 5,000 inserts/s.',
    'NTP keeps the 8 servers within 20 ms of each other.',
    'Snowflake layout: 41-bit ms, 10-bit machine id, 12-bit sequence, epoch 2026-01-01.',
    'All numbers are indicative.',
  ],
  walkthrough: [
    'Creates. 0.5 + 20 + 0.2 = 20.7 ids per user per day. At 10,000 users: 207,000/day ÷ 86,400 ≈ 2.4/s, peak ≈ 24/s. At 1,000,000: 20,700,000/day ÷ 86,400 ≈ 239.6/s, peak ≈ 2,396/s.',
    'Scheme. Today, one database\'s auto-increment is fine. At 1,000,000 with 4 shards, per-shard counters duplicate ids; one central counter would fit (2,396 < 5,000/s) but puts one machine on every create. UUID v4 works but doubles key size and scatters inserts in every index on every shard. Choose Snowflake-style 64-bit ids for all three tables.',
    'Machine ids. Assign them in config, never at random: app servers get 0–7, ids 8–63 are reserved for new servers, 64–127 for background workers; 1,024 exist. If 8 servers each picked a random 10-bit id, two would share one with chance 1 − (1023/1024 × 1022/1024 × … × 1017/1024) ≈ 2.7%, and every id they make could collide.',
    'Headroom. 8 × 4,096 × 1,000 = 32,768,000 ids/s vs 2,396/s peak: about 13,700×. Per server per ms: 2,396 ÷ 8 ÷ 1,000 ≈ 0.3 vs 4,096. Capacity is not the risk; clocks and machine ids are. The 41-bit timestamp lasts until September 2095.',
    'Backward step. chrony slews small errors, but a step can still move a clock back. The generator remembers its last ms: if the clock is behind by up to 1,000 ms (indicative cap) it waits; at 0.3 ids per ms a 20 ms step delays about 6 ids by at most 20 ms. If it is further behind, it refuses ids, the server is taken out of the load balancer (F03) and someone is alerted. It never reuses a ms: that would reissue ids that already exist.',
    'Sorting messages by id with 20 ms skew. A person replies seconds later, far more than 20 ms, so human replies always sort after what they answer. Messages less than 20 ms apart on different servers can swap: "Buy now" stamped by a server 20 ms fast at true 0 ms gets 20; an automatic "Order placed" 8 ms later on a correct server gets 8 and sorts first. Fix: each conversation\'s shard gives every message a sequence number, max + 1 (one counter per conversation), and the chat sorts by it; the Snowflake id stays the unique key.',
    'Cursors and timeouts. F13\'s "older than id X" cursor works because ids roughly grow with time and every id is unique, so a page never repeats a message even if two neighbours swapped. All durations and timeouts in the servers use the monotonic clock.',
  ],
  rubric: [
    'You computed peak creates at 10,000 and 1,000,000 users and said why auto-increment stops fitting (shards and one machine on every create), not "because it is slow".',
    'You assigned machine ids deliberately, with room to grow, and gave the collision risk of picking them at random.',
    'You computed headroom per server per ms against 4,096 and said capacity is not the risk.',
    'You gave a backward-step rule with a wait limit and a refuse path, and said why reusing a ms is never allowed.',
    'You showed with numbers which messages can swap under 20 ms skew and used a per-conversation counter, not tighter NTP, as the fix.',
  ],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'Clock drift', def: DEFS.drift },
  { term: 'NTP', def: DEFS.ntp },
  { term: 'Clock skew', def: DEFS.skew },
  { term: 'Wall clock', def: DEFS.wall },
  { term: 'Monotonic clock', def: DEFS.monotonic },
  { term: 'Lamport clock', def: DEFS.lamport },
  { term: 'Auto-increment ID', def: DEFS.autoInc },
  { term: 'UUID', def: DEFS.uuid },
  { term: 'Snowflake ID', def: DEFS.snowflake },
  { term: 'Epoch', def: DEFS.epoch },
];
