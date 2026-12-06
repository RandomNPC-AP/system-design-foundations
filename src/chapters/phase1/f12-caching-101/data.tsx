import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

const ID = 'f12-caching-101';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  cache: 'A small, fast copy of data, usually in RAM, kept in front of a slower source so repeat reads skip the slow trip.',
  hit: 'A read that finds the data in the cache and returns it fast, without touching the database.',
  miss: "A read that doesn't find the data in the cache, so it fetches it from the slower source and usually saves a copy.",
  hitRatio: 'The share of reads that are hits: hits ÷ all reads, e.g. 80 of 100 = 80%.',
  cacheAside:
    'The default caching pattern: the app checks the cache, on a miss reads the database and saves a copy; on a write it updates the database and deletes the cached copy.',
  writeThrough:
    'A write pattern where every write goes to the database and the cache together, so the cache always holds the latest value written through it.',
  ttl: "Time to live: how long, in seconds, a cached copy may be reused before it expires; the same idea as F01's DNS TTL.",
  invalidation: 'Removing or replacing a cached copy when the real data changes, so readers stop getting the old value.',
  eviction: 'Throwing a key out of a full cache to make room for a new one; LRU picks the key used longest ago.',
  stampede:
    'Many requests missing on the same popular key at the same moment and all querying the database for it; also called a thundering herd.',
} as const;

type DefKey = keyof typeof DEFS;

function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const code = (s: string) => <code className="font-mono text-xs">{s}</code>;
const b = (s: ReactNode) => <strong className="font-medium text-zinc-100">{s}</strong>;

export const PREREQS: ReactNode[] = [
  <>
    From F08: the latency ladder (RAM ~100 ns, a same-datacenter round trip ~0.5 ms) and p99, the value only the slowest 1% of requests
    exceed.
  </>,
  <>
    From F01: your laptop reuses a DNS answer until its <T k="ttl">TTL</T> runs out. That was already a cache; this chapter puts the same
    idea in front of your database.
  </>,
  <>
    From F05 and F10: a key-value lookup is a hash-map {code('get(key)')} / {code('set(key, value)')}, and a hot key is one key that gets
    far more traffic than the rest.
  </>,
];

export const ANALOGY: ReactNode = (
  <>
    The grocery store across town has everything, but each trip takes an hour, so you keep the things you use most in your kitchen fridge
    and grab them in seconds. The fridge is small, so when it&apos;s full something has to come out to make room, and the milk goes off
    after a week whether you used it or not. And if the milk runs out and everyone in the house drives to the store at the same moment, you
    get five trips for one carton: that is a <T k="stampede">stampede</T>. The analogy breaks down on scale: a cache answers thousands of
    &quot;trips&quot; per second, and the &quot;store&quot; (your database) can be overrun if too many of them miss at once.
  </>
);

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: (
      <>
        The same few rows get read over and over: the event page for Spring Fest might be loaded 700 times a second. Each read costs a 20 ms
        database query, and the database can only answer 500 queries a second in total.
      </>
    ),
  },
  {
    label: 'Fix',
    body: (
      <>
        Keep a copy of popular results in RAM, in front of the database. A read checks the copy first (1 ms); only a miss goes to the
        database and then saves a copy. If 80% of reads hit the copy, the database sees 400 queries a second instead of 2,000.
      </>
    ),
  },
  {
    label: 'When not to use it',
    body: (
      <>
        When data must never be even a second old (an account balance you&apos;re about to spend), when almost every read asks for something
        different (no repeats to reuse), or when the database is already fast and lightly loaded. A cache is a second copy you must keep
        correct.
      </>
    ),
  },
];

export const TRACE_TITLE =
  'Toy setup: cache-aside in front of the database, TTL 60 s. Request: GET /events/1 (Spring Fest), right after the cache was emptied.';

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Check the cache',
    detail: (
      <>
        The app asks the cache for {code('event:1')}. It isn&apos;t there: a miss, found out in {b('1 ms')}.
      </>
    ),
  },
  {
    label: 'Ask the database',
    detail: <>The app runs the event query: {b('20 ms')}. It now has the row.</>,
  },
  {
    label: 'Save a copy',
    detail: (
      <>
        The app stores it: {code('set event:1 = {…}')} with TTL {b('60 s')}, and replies. Total: 1 + 20 = {b('21 ms')}.
      </>
    ),
  },
  {
    label: 'Hits for a minute',
    detail: (
      <>
        For the next 60 s every read of {code('event:1')} is a hit: {b('1 ms')}. At 700 reads/s that&apos;s about {b('42,000')} hits for{' '}
        {b('1')} database query.
      </>
    ),
  },
  {
    label: 'An edit',
    detail: (
      <>
        The organiser moves the start time. The app updates the database, then deletes {code('event:1')}. The next read (≈ 1.4 ms later at
        700/s) misses and refills with the new time: {b('21 ms')}.
      </>
    ),
  },
];

/** Worked toy table: capacity-3 LRU trace for reads A B A C A D A B. */
export const LRU_TRACE: { read: string; result: string; cache: string }[] = [
  { read: 'A', result: 'miss', cache: '[A]' },
  { read: 'B', result: 'miss', cache: '[A, B]' },
  { read: 'A', result: 'hit', cache: '[B, A]' },
  { read: 'C', result: 'miss', cache: '[B, A, C]' },
  { read: 'A', result: 'hit', cache: '[B, C, A]' },
  { read: 'D', result: 'miss, evict B', cache: '[C, A, D]' },
  { read: 'A', result: 'hit', cache: '[C, D, A]' },
  { read: 'B', result: 'miss, evict C', cache: '[D, A, B]' },
];

export const LRU_CAPTION =
  'Capacity 3, reads A B A C A D A B (cache listed oldest-use first). 3 hits of 8 = 37.5%; the popular A is never evicted.';

/** Worked toy table: 10 events, 100 reads. */
export const POPULARITY_TABLE: { event: string; reads: string }[] = [
  { event: 'A', reads: '50' },
  { event: 'B', reads: '30' },
  { event: 'C', reads: '4' },
  { event: 'D, E', reads: '3 each' },
  { event: 'F, G, H, I, J', reads: '2 each' },
];

export const POPULARITY_SIZES: { slots: string; ratio: string }[] = [
  { slots: '2 keys (A, B)', ratio: '80%' },
  { slots: '5 keys', ratio: '90%' },
  { slots: 'All 10 keys', ratio: '100%' },
];

export const POPULARITY_CAPTION =
  '10 events, 100 reads. The first 2 slots buy 80 points, the last 5 buy 10. If every key were equally popular, a 2-key cache would hit only 20%.';

/** Worked toy table: database load at 2,000 reads/s for different hit ratios. */
export const LOAD_TABLE: { h: string; db: string; note: string }[] = [
  { h: '0%', db: '2,000/s', note: '4× over the 500/s limit' },
  { h: '75%', db: '500/s', note: 'exactly at the limit' },
  { h: '80%', db: '400/s', note: 'average 1 + 20 × 0.2 = 5.0 ms' },
  { h: '90%', db: '200/s', note: 'average 1 + 20 × 0.1 = 3.0 ms' },
  { h: '99%', db: '20/s', note: 'average 1 + 20 × 0.01 = 1.2 ms' },
];

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: 'What a cache is, and where it lives',
    definition: (
      <>
        A <T k="cache">cache</T> is a small, fast copy of data you read often, kept in front of the slower place the data really lives. The
        database stays the source of truth; the cache only saves trips to it.
      </>
    ),
    example: (
      <>
        Caches sit at every layer. Your browser keeps files it already downloaded (0 network trips). A CDN keeps copies near users (F20).
        Your app server can keep a map in its own memory (~100 ns per lookup, F08). A shared cache server such as Redis is one round trip
        away ({b('1 ms')} in our toy) vs {b('20 ms')} for the database query. Reading the same event 1,000 times: 1,000 × 20 ms ={' '}
        {b('20 s')} of database time without a cache; 1 query + 999 cache reads = 20 ms + 999 ms ≈ {b('1 s')} with one.
      </>
    ),
    gotcha: (
      <>
        An in-process cache lives inside each app server, so 4 servers hold 4 separate copies that can disagree after an edit. A shared
        cache server is one copy for everyone but costs a network trip.
      </>
    ),
  },
  {
    title: 'Hit, miss and hit ratio',
    definition: (
      <>
        A <T k="hit">cache hit</T> finds the data in the cache; a <T k="miss">cache miss</T> doesn&apos;t, so it goes to the database too.
        The <T k="hitRatio">hit ratio</T> h is hits ÷ all reads. Average latency = h · t_cache + (1 − h) · (t_cache + t_db), because a miss
        pays for both.
      </>
    ),
    example: (
      <>
        100 reads, 80 hits: h = {b('80%')}. Average = 0.8 × 1 + 0.2 × (1 + 20) = 0.8 + 4.2 = {b('5.0 ms')}, vs 20 ms with no cache:{' '}
        {b('4×')} faster on average. The same formula simplifies to 1 + 20 × (1 − h).
      </>
    ),
    gotcha: (
      <>
        The average hides the misses. 1 read in 5 still takes 21 ms, a little <em>slower</em> than no cache at all, and with more than 1%
        misses the p99 (F08) is the full 21 ms.
      </>
    ),
  },
  {
    title: 'The bigger win: database load',
    definition: (
      <>
        Every miss is a database query and every hit isn&apos;t, so database load = (1 − h) × reads per second. Raising the hit ratio from
        90% to 99% barely changes the average latency, but it cuts the database&apos;s work 10×.
      </>
    ),
    example: (
      <>
        2,000 reads/s, database limit 500/s. h = 0 → {b('2,000/s')} (4× over the limit). h = 75% → {b('500/s')} (exactly at the limit). h =
        80% → {b('400/s')}. h = 90% → {b('200/s')}. h = 99% → {b('20/s')}. Average latency at 90% vs 99%: 1 + 20 × 0.1 = {b('3.0 ms')} vs
        1 + 20 × 0.01 = {b('1.2 ms')}.
      </>
    ),
    gotcha: (
      <>
        Once the database is sized for 400 queries/s, the cache is holding it up. If the cache restarts empty (a cold cache), all 2,000
        reads/s hit a 500/s database until the copies are back.
      </>
    ),
  },
  {
    title: 'Cache-aside, step by step',
    definition: (
      <>
        <T k="cacheAside">Cache-aside</T> (also called lazy loading) is the default pattern: your app code talks to both the cache and the
        database, and only data someone actually asked for gets cached.
      </>
    ),
    example: (
      <>
        Read: {code('v = cache.get("event:1")')}; if found, return it (1 ms). If not: {code('v = db.query(…)')} (20 ms),{' '}
        {code('cache.set("event:1", v, ttl=60)')}, return v (21 ms). Write: {code('db.update(…)')}, then{' '}
        {code('cache.delete("event:1")')}. If the cache server is down, reads just go to the database: slower, but nothing breaks (as long
        as the database can take the load, card 3).
      </>
    ),
    gotcha: (
      <>
        The first read of every key is always a miss, and every place in your code that writes the data must remember the delete. A bulk
        import or an admin running SQL by hand skips it, and the old copy stays until its TTL.
      </>
    ),
  },
  {
    title: 'Write-through and write-behind',
    definition: (
      <>
        <T k="writeThrough">Write-through</T> sends every write to the database and the cache in the same request, so the cache is updated
        rather than deleted. Write-behind (also called write-back) writes only to the cache, says &quot;saved&quot; at once, and copies the
        changes to the database later in batches.
      </>
    ),
    example: (
      <>
        Write-through: each edit takes 20 ms (database) + 1 ms (cache) = {b('21 ms')}, and the next read is a hit with the new value.
        Write-behind for a like counter: each like takes {b('1 ms')}, and the cache writes the total to the database once a second, so 500
        likes in that second become {b('1')} database write instead of 500.
      </>
    ),
    gotcha: (
      <>
        Write-through also caches data nobody reads, and writes that bypass it still leave old copies. Write-behind&apos;s risk is loss: if
        the cache server dies before the next flush, up to 1 s of &quot;saved&quot; writes (500 likes) are gone, because the database never
        got them. Use it only for data you can afford to lose.
      </>
    ),
  },
  {
    title: 'TTL, staleness and invalidation',
    definition: (
      <>
        A <T k="ttl">TTL</T> makes each copy expire after a set time, which caps how old (stale) it can get.{' '}
        <T k="invalidation">Invalidation</T> removes the copy as soon as the data changes: in cache-aside, delete the key right after
        updating the database.
      </>
    ),
    example: (
      <>
        TTL 60 s, no invalidation. The organiser changes Spring Fest&apos;s start time 5 s after the copy was saved: the old time is served
        for the remaining {b('55 s')}, and at 700 reads/s that&apos;s 55 × 700 = {b('38,500')} reads with the wrong time. Delete on write:
        the next read, about 1.4 ms later, misses and loads the new time.
      </>
    ),
    gotcha: (
      <>
        &quot;There are only two hard things in computer science: cache invalidation and naming things&quot; (a well-known programmer&apos;s
        joke, attributed to Phil Karlton). A slow reader can fetch the old row just before your update and save it just after your delete,
        putting the old value back (M03 covers the fix). So always keep a TTL as a backstop: it bounds how long any mistake lasts.
      </>
    ),
  },
  {
    title: 'Eviction: LRU when the cache is full',
    definition: (
      <>
        A cache has fixed memory, so when it&apos;s full and a new key arrives, it throws one out: that&apos;s{' '}
        <T k="eviction">eviction</T>. The common rule is LRU, least recently used: evict the key nobody has read for the longest. LFU,
        least frequently used, evicts the key read the fewest times instead.
      </>
    ),
    example: (
      <>
        Capacity 3, reads {code('A B A C A D A B')} (list shown oldest-use first): A miss [A] · B miss [A, B] · A hit [B, A] · C miss [B,
        A, C] · A hit [B, C, A] · D miss, evict {b('B')} → [C, A, D] · A hit [C, D, A] · B miss, evict {b('C')} → [D, A, B].{' '}
        {b('3 hits of 8 (37.5%)')}, and the popular A is never evicted because it keeps being used. The full trace is in the table on the
        Learn tab.
      </>
    ),
    gotcha: (
      <>
        Eviction hurts little because a few keys get most of the traffic. 10 events, 100 reads: A 50, B 30, C 4, D 3, E 3, F-J 2 each. A
        2-key cache holding A and B hits {b('80%')}; 5 keys {b('90%')}; all 10 {b('100%')}: the first 2 slots buy 80 points, the last 5 buy
        10. Real traffic often has this shape (a &quot;Zipf&quot; curve, M03). If every key were equally popular, a 2-key cache would hit
        only 20%.
      </>
    ),
  },
  {
    title: 'Cache stampede',
    definition: (
      <>
        A <T k="stampede">cache stampede</T> (or thundering herd) happens when a hot key (F10) expires or is deleted: every read that
        arrives before the refill finishes also misses and runs the same database query.
      </>
    ),
    example: (
      <>
        Spring Fest gets 700 reads/s and the refill query takes 20 ms, so 700 × 0.020 = {b('14')} reads miss together and send 14 identical
        queries, a rate of 700/s on a 500/s database. Fix 1, one request refills and the others wait for it (often called single-flight):{' '}
        {b('1')} query, 13 reads wait about 20 ms. Fix 2, jitter: 1,000 keys saved together at 09:00:00 with TTL 60 s all expire at 09:01:00;
        with a random TTL between 54 and 66 s they expire over 12 s, about 1,000 ÷ 12 ≈ {b('83 per second')}.
      </>
    ),
    gotcha: (
      <>
        A longer TTL makes stampedes rarer, not smaller: at 700 reads/s the herd is 14 queries whether the key expires every minute or every
        hour. And deleting a hot key on every edit triggers the same herd, so protect hot keys whichever way they disappear.
      </>
    ),
  },
];

export const MYTHS: { myth: string; truth: ReactNode }[] = [
  {
    myth: 'A cache makes every request faster.',
    truth:
      'Only hits get faster. A miss checks the cache first and then waits for the database, so it takes 21 ms instead of 20 ms. The bigger win is usually the database work you skip.',
  },
  {
    myth: '90% and 99% hit ratio are about the same.',
    truth:
      'On 2,000 reads/s the database gets 200 queries/s at 90% and 20 queries/s at 99%: 10× less work. The last few percent matter most for the database.',
  },
  {
    myth: "The cache is just a speed-up; if it goes down we're only a bit slower.",
    truth:
      'If the database was sized for the 400 queries/s that miss, losing the cache sends all 2,000 reads/s to a 500/s database. Plan for an empty cache, or it becomes an outage.',
  },
  {
    myth: 'We delete the key on every write, so the cache is never stale.',
    truth:
      "A write that skips your code (a bulk import, a hand-run SQL fix) or a delete that fails leaves the old copy in place. Without a TTL it stays there until it's evicted, which for a popular key may be never.",
  },
];

export const CONCEPT: ReactNode = (
  <>
    The sandbox sizes a cache in front of the campus events database. The workload is fixed: 100 event pages ranked by popularity, 2,000
    reads/s in total, and Spring Fest (event 1) alone gets 700 reads/s. Pick how many events fit, how long a copy lives, whether edits
    delete the copy, and whether one request refills a missing hot key while the others wait. It reports how many reads hit, how much work
    reaches the database (on average and in the moment Spring Fest&apos;s key disappears), and how stale an edited page can get. The cache
    holds the most-read events, which is the best any eviction rule can do. Latencies and capacities (1 ms cache read, 20 ms query, 500
    queries/s database) are indicative toy numbers. Edits are rare and left out of database load; staleness follows one edit to Spring
    Fest.
  </>
);

export const WORKLOAD: { rank: string; events: string; share: string; per: string; herd: string }[] = [
  { rank: '1 (Spring Fest)', events: '1', share: '35%', per: '700', herd: '14' },
  { rank: '2-10', events: '9', share: '45% (5% each)', per: '100', herd: '2' },
  { rank: '11-50', events: '40', share: '15% (0.375% each)', per: '7.5', herd: '1 (0.15 → 1)' },
  { rank: '51-100', events: '50', share: '5% (0.1% each)', per: '2', herd: '1 (0.04 → 1)' },
];

export const WORKLOAD_CAPTION =
  'Fixed workload. Check: 700 + 9 × 100 + 40 × 7.5 + 50 × 2 = 2,000 reads/s. The top 10 events get 80% of reads. Herd size per refill = max(1, reads/s × 0.020).';

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'Tiny fridge', input: { cacheSize: 5, ttl: 60, inval: true, protect: true } },
  { name: 'Stale schedule', input: { cacheSize: 50, ttl: 300, inval: false, protect: true } },
  { name: 'Spring Fest stampede', input: { cacheSize: 20, ttl: 60, inval: true, protect: false } },
];

export const MISSIONS: string[] = [
  'Load Tiny fridge: the database is at 900.1/s, saturated, hit ratio 55.0%. Drag Cache size to 10: 400.2/s (80.0%), hit ratio 80.0%, average 5.0 ms. Drag it to 50: 100.8/s (20.2%), hit ratio 95.0%, average 2.0 ms. Going from 5 to 10 events cut database load by more than half; the next 40 events bought only 15 more points.',
  'Load Stale schedule: an edit to Spring Fest can show the old details for up to 300 s, to as many as 210,000 reads. Turn Delete on edit on: ≈ 0 s and 0 stale reads, and database load is unchanged at 100.2/s. Turn it off again and set TTL to 60 s: up to 60 s and 42,000 stale reads, for only 0.7 more queries/s (100.8/s).',
  "Load Spring Fest stampede: average database load is a calm 325.7/s (65.1%), but each time Spring Fest's key expires, 14 identical queries arrive in 20 ms and the database peaks at 1,025.7/s, saturated. Set TTL to 300 s: still 14 queries and 1,025.1/s, just every 5 minutes instead of every minute. Now turn Stampede protection on: 1 query, 13 wait, peak 375.1/s (75.0%).",
];

export const RULE_OF_THUMB: ReactNode[] = [
  'Cache data that many people read the same way, and check database load = (1 − hit ratio) × reads against what the database can serve: that number matters more than the latency gain.',
  'Default to cache-aside with a TTL, and delete the key right after every database write; the TTL is your backstop for any delete you miss.',
  'Protect hot keys (one request refills while the others wait, jittered TTLs) and make sure the database survives an empty cache.',
];

export const TOOLS_NOTE = 'Indicative; written from memory, not checked against vendor docs.';

export const TOOLS: { tool: string; kind: ReactNode; good: ReactNode; watch: ReactNode }[] = [
  {
    tool: 'Redis, used as a cache (oss)',
    kind: 'In-memory server you GET/SET keys on over the network, with a TTL per key',
    good: 'Shared cache for all app servers; per-key TTLs; choice of eviction rule (LRU, LFU, TTL-based) once a memory limit is set',
    watch:
      'Out of the box it may not evict at all and reject new writes when full: set a memory limit and an eviction policy. Each key lives on one server, so one hot key is limited by one machine',
  },
  {
    tool: 'Memcached (oss)',
    kind: 'Simple in-memory key-value cache server, multithreaded, LRU eviction',
    good: 'Very fast, simple caching of strings/blobs across many app servers',
    watch: 'No persistence or replication: a restart empties it (cold cache). Item size is capped (1 MB by default, indicative)',
  },
  {
    tool: 'In-process cache, e.g. Caffeine (Java) or an LRU map in your language (oss)',
    kind: "A cache inside your app server's own memory",
    good: 'Fastest possible hit (~100 ns, no network); absorbs a very hot key on every server',
    watch: 'Each server has its own copy, so after an edit they disagree until each copy expires; memory is taken from the app itself',
  },
  {
    tool: 'Varnish (oss)',
    kind: 'HTTP cache that sits in front of your web servers and stores whole responses',
    good: 'Caching full pages or API responses by URL with no app code changes',
    watch: "Responses tied to a user (cookies, logins) aren't cached by default; rules are written in its own config language (VCL)",
  },
  {
    tool: 'A CDN such as Amazon CloudFront or Cloudflare (managed)',
    kind: 'Copies of responses kept in many locations near users',
    good: 'Static files and public pages for users far away',
    watch: 'Named only here: how CDNs work, and purging them, is F20',
  },
  {
    tool: "Amazon ElastiCache / Azure's managed Redis (managed)",
    kind: 'Redis-compatible (or Memcached) cache run for you by the cloud provider',
    good: 'No servers to patch; failover and backups handled for you',
    watch:
      "Priced per node by memory size, so an oversized cache costs money every hour; usually reachable only from inside your private cloud network. Azure's Redis product names have been changing (indicative)",
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-03-caching',
  translations: [
    { intuition: 'The fridge in front of the store', mastery: 'Look-aside (cache-aside) tier in front of the system of record; the cache as derived data' },
    { intuition: 'The database is sized for the trips the fridge saves', mastery: 'Origin offload; the cache as a load-bearing dependency; cold-start miss rate' },
    { intuition: 'Milk goes off after a week', mastery: 'TTL as a staleness budget; soft vs hard TTL, stale-while-revalidate' },
    { intuition: 'Throw it out when you change it', mastery: 'Delete-on-write invalidation; the set-after-delete race; leases or version-checked sets' },
    { intuition: 'Everyone drives to the store at once', mastery: 'Dogpile / thundering herd; request coalescing (single-flight), TTL jitter' },
    { intuition: 'Keep the very hottest item on every counter', mastery: 'Per-host L1 cache and replicated hot keys' },
  ],
  changes: [
    "Invalidation moves out of app code into a pipeline that reads the database's own log of changes, so every write path (bulk jobs, other services, hand-run SQL) also clears the cache.",
    "A key read a million times a second is too hot for one cache server, so it is copied into each app server's memory or stored under several keys and read from any of them.",
    'The database is protected for the moment the cache is empty: new cache servers are warmed before they take traffic, misses for the same key are merged, and the race that puts an old value back is closed with leases.',
  ],
};

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${ID}-q1`,
    kind: 'scenario',
    question:
      'A course-catalog API serves 4,000 reads/s through a cache with a 90% hit ratio; the database can serve 600 queries/s. A teammate says raising the hit ratio to 95% is "only 5% better, not worth it". What does it do to database load?',
    options: [
      { id: 'a', text: 'It goes from 400 to 200 queries/s: half the database work.', correct: true },
      { id: 'b', text: 'It goes from 3,600 to 3,800 queries/s.' },
      { id: 'c', text: 'It goes from 400 to 380 queries/s: 5% less.' },
      { id: 'd', text: 'Nothing changes for the database; only latency improves.' },
    ],
    hint: 'Only misses reach the database. What share of reads misses at 90%, and at 95%?',
    explanation: (
      <>
        Database load = (1 − h) × reads: 0.10 × 4,000 = 400/s and 0.05 × 4,000 = 200/s, so the misses halve (A), taking the database from
        67% to 33% of its 600/s. B multiplies by the hit ratio, which counts the reads the cache <em>answers</em>, not the ones it passes
        on. C takes 5% off the database load instead of noticing that the miss share went from 10% to 5%. D misses the point of card 3:
        every hit is a database query that never happens, so the database is where the change is biggest.
      </>
    ),
  },
  {
    id: `${ID}-q2`,
    kind: 'scenario',
    question:
      "The campus events app uses cache-aside with a 1-hour TTL and doesn't touch the cache when an event is edited. An organiser moves a talk from 3 pm to 4 pm, and students keep seeing 3 pm for up to an hour. What's the best fix?",
    options: [
      { id: 'a', text: "After updating the database, delete the event's cache key, and keep a TTL as a backstop.", correct: true },
      { id: 'b', text: 'Update the cache first, then the database.' },
      { id: 'c', text: 'Lower the TTL to 1 second on every key.' },
      { id: 'd', text: 'Remove the TTL and rely on the cache evicting old entries.' },
    ],
    hint: 'Which option removes the old copy at the moment the data changes, and what still protects you if that step is missed?',
    explanation: (
      <>
        Deleting the key right after the database update means the next read misses and loads 4 pm, and the TTL caps how long any missed
        delete can last (A). Writing the cache first (B) can leave the cache holding a value the database never saved if the database write
        then fails. A 1 s TTL (C) still serves 3 pm for up to a second and turns every cached key into one miss per second, plus a
        stampede every second on the hottest keys. No TTL (D) is worse: a popular event is never evicted, so 3 pm stays forever.
      </>
    ),
  },
  {
    id: `${ID}-q3`,
    kind: 'scenario',
    question:
      'A ticket-sale page gets 3,000 reads/s on a single key, cached with a 300 s TTL. Rebuilding it takes a 50 ms database query, and the database serves 800 queries/s. Every 5 minutes the database briefly overloads. What fixes it?',
    options: [
      { id: 'a', text: 'Raise the TTL to 1 hour.' },
      { id: 'b', text: 'When the key is missing, let one request refill it while the others wait for that result.', correct: true },
      { id: 'c', text: 'Add more cache servers.' },
      { id: 'd', text: 'Give the app a bigger database connection pool.' },
    ],
    hint: 'How many reads arrive during one 50 ms refill, and what do they all do?',
    explanation: (
      <>
        During the refill 3,000 × 0.050 = 150 reads miss and send the same query, a rate of 3,000/s on an 800/s database. With one refiller
        and the others waiting, that&apos;s 1 query (B). A longer TTL (A) makes the stampede happen once an hour instead of every 5
        minutes, but it&apos;s still 150 queries. More cache servers (C) don&apos;t help: the key lives on one of them and the problem is
        misses, not cache capacity (F10&apos;s hot key). A bigger pool (D) lets more of the 150 queries run at once on a database
        that&apos;s already over its limit (F06).
      </>
    ),
  },
  {
    id: `${ID}-q4`,
    kind: 'scenario',
    question:
      'A viral post gets 5,000 likes/s. The database handles 1,000 writes/s. The product team says losing up to 1 second of likes in a crash is acceptable. Which write pattern fits?',
    options: [
      { id: 'a', text: 'Cache-aside: write each like to the database, then delete the cached count.' },
      { id: 'b', text: 'Write-through: write each like to the database and the cache together.' },
      { id: 'c', text: 'Write-behind: count likes in the cache and write the total to the database once a second.', correct: true },
      { id: 'd', text: 'No cache: send every like straight to the database.' },
    ],
    hint: 'Three of these send one database write per like. How many writes per second is that?',
    explanation: (
      <>
        With write-behind the cache adds up the likes and writes the total once a second: 1 database write/s for this post instead of
        5,000, and a crash loses at most the last second, which the team accepted (C). Cache-aside (A), write-through (B) and no cache (D)
        all send 5,000 writes/s to a database that handles 1,000; A and B also churn the cached count on every like. Write-behind would be
        the wrong choice for payments, where no &quot;saved&quot; write may ever be lost.
      </>
    ),
  },
];

export const DESIGN = {
  id: `${ID}-design`,
  prompt: (
    <>
      &quot;CampusEvents&quot; shows event pages (title, time, room, organiser, RSVP count) for a university of {b('10,000 students')},
      and plans to grow to {b('1,000,000')} users across many campuses. When registration for the spring festival opens, the
      event-details endpoint peaks at {b('2,000 reads/s')}. The database can serve {b('300 queries/s')}. Design the caching: what to cache
      and under which key, which pattern, the TTL and what happens on an edit, how big the cache must be in MB, what hit ratio you need
      and what database load you get, and how you protect the hottest event. Then say what changes at 1,000,000 users. Show the
      arithmetic.
    </>
  ),
  requirements: [
    '500 active events (indicative).',
    'The spring festival gets 40% of reads (800/s).',
    'The event query takes 20 ms; a cache read takes 1 ms.',
    "An event page's data is 2 KB of JSON; budget 4 KB per cached entry for the key and the cache's own bookkeeping.",
    'Organisers make about 50 edits a day, and an edited time must show within seconds.',
    'At 1,000,000 users assume 100× the reads (200,000/s at peak) and 50,000 active events.',
    'All numbers are indicative.',
  ],
  walkthrough: [
    'Without a cache. 2,000 reads/s on a 300/s database: 6.7× over. Caching is required, not optional.',
    'Hit ratio needed. At most 300 queries/s may miss: 1 − 300/2,000 = 85% minimum. Keeping the database at 70% (210/s) for headroom: 1 − 210/2,000 = 89.5%, so aim for at least 90%.',
    'What to cache. The event-details result, keyed event:{id}, value = the 2 KB JSON. Leave per-student data (my RSVP status) out of it, so one cached copy serves everyone.',
    "Size. All 500 events: 500 × 4 KB = 2,000 KB = 2 MB. That's tiny, so cache every active event and eviction never kicks in.",
    'Pattern, TTL and edits. Cache-aside: on a miss, query and set with TTL 60 s; on an edit, update the database, then delete event:{id}, so the new time shows on the next read (~1 ms later at 800/s). The TTL is the backstop for a missed delete: at worst 60 s stale.',
    'Database load. With every event cached, misses come only from expiry: at most 500 ÷ 60 ≈ 8.3 queries/s, plus 50 edits/day (each 1 write + 1 refill, negligible). Hit ratio ≈ 1 − 8.3/2,000 = 99.6%; the database runs at 8.3/300 ≈ 2.8%. Average latency ≈ 1 + 20 × 0.004 ≈ 1.1 ms.',
    "Hot event. The festival's key expires every 60 s and is deleted on each edit. Each time, 800 × 0.020 = 16 reads miss together, a rate of 800/s on a 300/s database. Use one-request-refills (the other 15 wait ~20 ms), and give TTLs a random 54-66 s so the 500 keys loaded together at launch don't all expire in the same second (≈ 500 ÷ 12 ≈ 42/s instead of 500 at once).",
    "Cold cache. If the cache restarts empty, all 2,000 reads/s miss in the first instant. With one-request-refills that's at most 500 queries, one per event, about 500 ÷ 300 ≈ 1.7 s of a busy database; better, reload the 20 most-read events before sending traffic to a new cache.",
    "At 1,000,000 users. Size: 50,000 × 4 KB = 200 MB, still one cache server's memory. Expiry misses at 60 s: 50,000 ÷ 60 ≈ 833/s, over 300/s, so raise the TTL to 300 s (≤ 167/s, about 56%): delete-on-edit keeps pages fresh, so the TTL is only the backstop. 200,000 reads/s is more than one cache server should take (≈ 100,000 ops/s, indicative), so split the keys over several cache servers as in F10, and keep the very hottest event in each app server's own memory for a few seconds.",
  ],
  rubric: [
    'You compared 2,000 reads/s with the 300/s database and turned that into a minimum hit ratio (85%), with headroom (≈ 90%).',
    "You sized the cache in MB from entries × bytes and noticed everything fits, so eviction isn't the issue here.",
    'You used cache-aside with delete-on-edit and kept a TTL as a backstop, and you said how stale a page can get.',
    "You computed the database load from expiry misses and found the hot event's herd (16 queries at 800/s), then fixed it with one-request-refills and jittered TTLs.",
    'You re-did the numbers at 1,000,000 users and changed the TTL and the number of cache servers because of them.',
  ],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'Cache', def: DEFS.cache },
  { term: 'Cache hit', def: DEFS.hit },
  { term: 'Cache miss', def: DEFS.miss },
  { term: 'Hit ratio', def: DEFS.hitRatio },
  { term: 'Cache-aside', def: DEFS.cacheAside },
  { term: 'Write-through', def: DEFS.writeThrough },
  { term: 'TTL', def: DEFS.ttl },
  { term: 'Invalidation', def: DEFS.invalidation },
  { term: 'Eviction', def: DEFS.eviction },
  { term: 'Cache stampede', def: DEFS.stampede },
];
