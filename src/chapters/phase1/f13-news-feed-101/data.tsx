import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

const ID = 'f13-news-feed-101';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  homeFeed: 'The list you see when you open the app: the newest posts from everyone you follow, merged into one list, newest first.',
  fanOutRead:
    'Building a feed when someone opens the app: read the recent posts of each account they follow and merge them, newest first. Cost per open grows with followees.',
  fanOutWrite:
    "Doing the feed work when someone posts: a background worker adds the new post's id to every follower's feed list, so opening the app is one read. Cost per post grows with followers.",
  feedList:
    'A short, ready-made list of post ids for one user\'s feed, newest first, trimmed to the newest N (e.g. 800) and kept in a cache.',
  celebrity:
    'With push, one account with a huge follower count turns a single post into that many feed writes, so its last follower sees it late and other posts queued behind it wait too.',
  hybrid: 'Push for normal accounts, but pull accounts above a follower threshold at read time and merge their posts into the ready-made feed list.',
  hydration: 'Turning the post ids you are about to show into full posts (text, author, photo link) with one batched read from the posts store.',
  offset: "Asking for the next page by position: \"skip the first 20, give me the next 20\". New posts at the top shift every position, so pages repeat or skip posts.",
  cursor:
    "Asking for the next page relative to the last item you saw: \"give me 20 posts older than post id X\". New posts at the top don't change the answer.",
  ranking: 'Ordering feed posts by a predicted-interest score instead of newest first; real apps do it, this chapter stays chronological.',
} as const;

type DefKey = keyof typeof DEFS;

function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const code = (s: string) => <code className="font-mono text-xs">{s}</code>;
const b = (s: ReactNode) => <strong className="font-medium text-zinc-100">{s}</strong>;

export const SUMMARY =
  'Build a home feed three ways (pull at open, push at post, or a hybrid), count the work each one does, and see why one account with a million followers changes the design.';

export const PREREQS: ReactNode[] = [
  <>
    From F04: a join matches rows from two tables, {code('ORDER BY … LIMIT 20')} sorts and keeps the top 20, and an index on{' '}
    {code('(author_id, created_at)')} finds one author&apos;s newest posts fast.
  </>,
  <>
    From F06: a background worker picks a slow job up after the user already has a reply; jobs can pile up if they arrive faster than workers
    finish them.
  </>,
  <>From F08: if one request waits on many reads, it is as slow as the slowest one (the fan-out tail), and a day is 86,400 s.</>,
];

export const ANALOGY: ReactNode = (
  <>
    In a school mailroom, when a club prints its newsletter the staff can drop a copy into every member&apos;s pigeonhole (push): lots of work
    at print time, but each student just glances into one pigeonhole. Or nobody delivers, and each student walks round every club&apos;s shelf
    each morning to collect the latest issues (pull): no work at print time, but a long walk for a student in 12 clubs. The student
    council&apos;s newsletter goes to all 3,000 students, so stuffing 3,000 pigeonholes takes all morning, and the chess club&apos;s newsletter
    waits behind it. The analogy breaks down on what gets copied: the mailroom copies whole newsletters, but a feed copies only an 8-byte post
    id and looks the post up when you read it.
  </>
);

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: (
      <>
        Your <T k="homeFeed">home feed</T> is the newest posts from everyone you follow, merged into one list. Done naively, every app open
        joins {code('follows')} to {code('posts')} and sorts: 300 followees means up to 300 lookups, 20 times a day, for every user. At a
        million users that is billions of lookups a day just to show 20 posts each time.
      </>
    ),
  },
  {
    label: 'Fix',
    body: (
      <>
        Decide <em>when</em> the merge happens: pull builds the feed when you open the app. Push copies each new post&apos;s id into every
        follower&apos;s ready-made feed list when it is posted, so opening is one read. Most big apps push for normal accounts and pull the few
        huge ones.
      </>
    ),
  },
  {
    label: 'When not to use it',
    body: (
      <>
        A club app or a 10,000-user campus app can run the plain SQL query with an index for a long time. Ready-made feeds add workers, a cache
        and delivery delays: build them when the arithmetic says so.
      </>
    ),
  },
];

export const TOY_CAPTION =
  'Toy dataset: Maya follows Ana, Ben and Chen. Post ids grow over time (assume so; how to make ids like that is F16), so a bigger id is a newer post.';

export const TOY_TABLE: { author: string; posts: string; followers: string }[] = [
  { author: 'Ana', posts: '101, 104, 109', followers: 'Maya, Dev' },
  { author: 'Ben', posts: '102, 107', followers: 'Maya, Dev, Eli, Fay (4)' },
  { author: 'Chen', posts: '103, 105, 106, 108, 110', followers: 'Maya' },
];

export const TOY_FEED: ReactNode = (
  <>
    Maya&apos;s feed, newest first: {b('110 (Chen), 109 (Ana), 108 (Chen), 107 (Ben), 106 (Chen)')}. Her feed list before Ben posts again (the
    newest 5 ids in Learn, 800 in Play): {code('[110, 109, 108, 107, 106]')}.
  </>
);

export const TRACE_TITLE = 'Toy setup: push (fan-out on write), feed lists keep the newest 5 ids. Ben posts post 111.';

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Ben posts',
    detail: (
      <>
        {code('INSERT')} post 111 into {code('posts')}: {b('1')} write. Ben gets &quot;Posted&quot; at once; a fan-out job for post 111 is left
        for a background worker (F06).
      </>
    ),
  },
  {
    label: 'Find followers',
    detail: (
      <>
        The worker reads Ben&apos;s follower list: {b('4')} ids (Maya, Dev, Eli, Fay).
      </>
    ),
  },
  {
    label: 'Write 4 feed lists',
    detail: (
      <>
        It puts 111 at the front of each of the 4 lists: {b('4')} writes. Maya&apos;s list {code('[110, 109, 108, 107, 106]')} becomes{' '}
        {code('[111, 110, 109, 108, 107]')}; 106 is trimmed (newest 5 only).
      </>
    ),
  },
  {
    label: 'Maya opens the app',
    detail: (
      <>
        {b('1')} read of her list gives 5 ids, then 1 batched read fetches the 5 posts&apos; text: {b('2')} reads, no sorting. Pull would read
        Ana&apos;s, Ben&apos;s and Chen&apos;s lists ({b('3')} reads) and merge them on every open.
      </>
    ),
  },
  {
    label: 'The price',
    detail: (
      <>
        The student council has {b('3,000')} followers. One post = {b('3,000')} writes; at 100 writes/s (indicative) the last follower sees it
        after 3,000 ÷ 100 = {b('30 s')}, and Ben&apos;s next post waits behind it.
      </>
    ),
  },
];

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: 'The home feed and the naive query',
    definition: (
      <>
        A <T k="homeFeed">home feed</T> is the newest posts from everyone you follow, merged into one list. The naive version is one SQL query
        (F04):{' '}
        {code(
          'SELECT p.* FROM follows f JOIN posts p ON p.author_id = f.followee_id WHERE f.follower_id = :me ORDER BY p.id DESC LIMIT 20',
        )}
        .
      </>
    ),
    example: (
      <>
        Maya follows 3 accounts with 10 posts between them: the join gathers 10 rows, sorts them and keeps 5: 110, 109, 108, 107, 106. A
        student following 300 accounts, with an index on {code('posts(author_id, id)')}, still needs 300 index lookups and up to 300 × 20 ={' '}
        {b('6,000')} rows read to show 20.
      </>
    ),
    gotcha: (
      <>
        The query is correct and fine for a small app; the cost is that it runs again on <em>every</em> open. 1,000,000 users × 20 opens × 300
        lookups = {b('6,000,000,000')} lookups a day, mostly re-finding posts the user saw an hour ago.
      </>
    ),
  },
  {
    title: 'Fan-out on read (pull)',
    definition: (
      <>
        <T k="fanOutRead">Fan-out on read</T>, or pull, builds the feed at open time: read each followee&apos;s newest post ids and merge them,
        newest first, like the merge step of merge sort. Nothing happens when someone posts. (F08&apos;s fan-out was one request calling many
        backends; here it is one open reading many followees.)
      </>
    ),
    example: (
      <>
        Maya opens: read Ana {code('[109, 104, 101]')}, Ben {code('[107, 102]')}, Chen {code('[110, 108, 106, 105, 103]')}; merge → 110, 109,
        108, 107, 106. That&apos;s {b('3')} reads per open; 10 opens a day = {b('30')} reads. With 400 followees read 10 at a time at 5 ms a
        round (indicative): 40 × 5 = {b('200 ms')} before the post text is even fetched.
      </>
    ),
    gotcha: (
      <>
        Reading in parallel doesn&apos;t escape F08&apos;s fan-out tail: if each read is slow 1% of the time, an open with 100 reads hits a
        slow one 1 − 0.99<sup>100</sup> ≈ {b('63.4%')} of the time. Cost per open grows with followees, and people open feeds far more often
        than they post.
      </>
    ),
  },
  {
    title: 'Fan-out on write (push)',
    definition: (
      <>
        <T k="fanOutWrite">Fan-out on write</T>, or push, does the work at post time: a background worker (F06) adds the new post&apos;s id to
        every follower&apos;s <T k="feedList">feed list</T>. Opening the app is one read of your own list. It is F05&apos;s denormalisation: the
        same id is copied into many places.
      </>
    ),
    example: (
      <>
        Ben (4 followers) posts → {b('4')} writes; Maya&apos;s open → {b('1')} list read. Each post becomes as many writes as its author has
        followers; that multiplying of one write into many is called write amplification.
      </>
    ),
    gotcha: (
      <>
        The writes happen for every follower, including ones who won&apos;t open the app this week. And the post appears in feeds only after the
        worker reaches that follower&apos;s list, not at the moment it was posted.
      </>
    ),
  },
  {
    title: 'Push vs pull: count the work',
    definition: (
      <>
        Per day, push does about {b('posts × followers')} list writes (plus 1 list read per open); pull does about {b('opens × followees')}{' '}
        list reads. With the same average follows, the winner is whichever is smaller: posts or opens.
      </>
    ),
    example: (
      <>
        A club app: 1,000 users, 2 posts and 20 opens per user per day, 50 follows each. Push: 2,000 posts × 50 = 100,000 writes + 20,000 opens
        × 1 = 20,000 reads → {b('120,000')}. Pull: 20,000 opens × 50 = {b('1,000,000')} reads. Opens outnumber posts 10 to 1, so push does{' '}
        {b('8.3×')} less work.
      </>
    ),
    gotcha: (
      <>
        Flip the ratio and pull wins: if most stored feeds are never read (many inactive users) or accounts post far more than people read, push
        copies ids nobody looks at. Count before choosing.
      </>
    ),
  },
  {
    title: 'The celebrity problem',
    definition: (
      <>
        The <T k="celebrity">celebrity problem</T>: with push, one account with a huge follower count turns a single post into that many
        writes, arriving all at once (a burst). Its last follower sees it late, and every post queued behind it waits too.
      </>
    ),
    example: (
      <>
        Student council, 3,000 followers, workers doing 100 writes/s: 3,000 ÷ 100 = {b('30 s')}. A city account with 1,000,000 followers and
        workers doing 10,000 writes/s: 1,000,000 ÷ 10,000 = {b('100 s')}, during which Ben&apos;s 4-write post sits in the line too.
      </>
    ),
    gotcha: (
      <>
        The daily average looks harmless (4 posts a day is 4,000,000 writes, ≈ {b('46/s')}), but they arrive in 4 bursts of 1,000,000. Adding
        workers shortens the burst only in proportion; a 100,000,000-follower account would still take 10,000 s at 10,000 writes/s.
      </>
    ),
  },
  {
    title: 'Hybrid fan-out',
    definition: (
      <>
        <T k="hybrid">Hybrid fan-out</T>: push for normal accounts, and for accounts above a follower threshold (say 10,000, indicative) skip the
        push; when you open the app, read your feed list plus those few accounts&apos; newest posts and merge. (A merge, here, just means
        combining sorted lists into one newest-first list.)
      </>
    ),
    example: (
      <>
        Maya follows 300 normal accounts and 2 celebrities. Her open: 1 list read + 2 celebrity reads, merged → {b('3')} reads instead of
        pull&apos;s {b('302')}. The celebrities&apos; posts cost {b('0')} feed writes and show up on the next open.
      </>
    ),
    gotcha: (
      <>
        Pick the threshold with arithmetic. Set it below a normal account&apos;s follower count and every account counts as a celebrity: you
        are back to pull. And a celebrity&apos;s recent-posts list is now read by all of its followers on every open, a hot key (F10): keep it
        in a cache (F12).
      </>
    ),
  },
  {
    title: 'Ids only, then hydrate',
    definition: (
      <>
        A feed list stores only post ids (8 bytes each), keeps the newest N (say 800, indicative) and drops older ones, and lives in a cache for
        fast reads (F12). <T k="hydration">Hydration</T> turns the ids you are about to show into full posts with one batched read.
      </>
    ),
    example: (
      <>
        800 ids × 8 B = {b('6.4 KB')} per user; 1,000,000 users → {b('6.4 GB')}, which fits in one cache machine&apos;s memory (indicative).
        Storing 1 KB posts instead: 800 KB per user → {b('800 GB')}. Opening the app hydrates 20 ids, not 800.
      </>
    ),
    gotcha: (
      <>
        Hydration is also where deletes and edits are handled: a deleted post&apos;s id is still in 1,000 lists, but hydration finds it marked
        deleted and skips it. A list that was dropped from the cache, or a user scrolling past 800, is rebuilt with a pull.
      </>
    ),
  },
  {
    title: 'Cursor vs offset pagination',
    definition: (
      <>
        <T k="offset">Offset pagination</T> asks by position (&quot;skip 3, give me 3&quot;). <T k="cursor">Cursor pagination</T> asks relative
        to the last item seen (&quot;3 older than post 109&quot;), which needs ids that grow over time (F16).
      </>
    ),
    example: (
      <>
        Maya&apos;s feed: 111, 110, 109, 108, 107, 106, …. Page 1 (offset 0, size 3) → 111, 110, 109. Then 112 and 113 arrive. Page 2 by offset
        3 → {b('110, 109, 108')}: two repeats. By cursor &quot;older than 109&quot; → {b('108, 107, 106')}: no repeats, none missed.
      </>
    ),
    gotcha: (
      <>
        Offset also gets slower deep in a list, because the database must step over every skipped row (F04). Feeds sorted by a score instead of
        time, called <T k="ranking">ranking</T>, need cursors that remember the ranked order; that is M04&apos;s topic.
      </>
    ),
  },
];

export const MYTHS: { myth: string; truth: ReactNode }[] = [
  {
    myth: "Precompute everyone's feed and you're done.",
    truth:
      "Push makes opens cheap, but a 1,000,000-follower account's post is 1,000,000 writes: at 10,000 writes/s the last follower waits 100 s, and every post behind it waits too.",
  },
  {
    myth: "Pull is simpler, so it's fine at any scale.",
    truth:
      'With 400 followees each open is 40 rounds of reads (205 ms in the sandbox), and 1,000,000 users do 8,000,000,000 reads a day versus 820,000,000 operations for push.',
  },
  {
    myth: 'Hybrid is chosen because it does the least work.',
    truth:
      "In the sandbox it does slightly more than push (240 M vs 224 M operations a day): each open reads one extra source. Its job is removing the celebrity's burst, not cutting total work.",
  },
  {
    myth: 'Page 2 is just OFFSET 20.',
    truth:
      'When 2 new posts arrive between page 1 and page 2, every position shifts by 2 and the user sees 2 posts twice. Ask for "20 older than the last id I saw" instead.',
  },
];

// ---------- Play ----------

export const CONCEPT: ReactNode = (
  <>
    You pick the strategy, how many accounts a typical user follows, how many followers one big account has, and (for Hybrid) the follower
    threshold above which an account is pulled. The sandbox counts feed writes per day, the time to open a feed, how long the big account&apos;s
    post takes to reach its last follower, total feed work, and feed-list memory. One idea: {b('push pays per follower when someone posts, pull pays per followee when someone opens, and one huge account breaks push.')}
  </>
);

export const WORKLOAD: string[] = [
  '1,000,000 users. Every normal account follows exactly F accounts and has exactly F followers (one "average" account stands for all).',
  'Each user makes 2 posts/day (2,000,000 posts/day) and opens the feed 20 times/day (20,000,000 opens/day). Traffic is spread evenly over the day (F08\'s peak factor is left out to keep numbers checkable).',
  'One extra big account has C followers and posts 4 times a day. A user who follows it reads it as one more source.',
  'One list write or one list read counts as 1 feed operation.',
  'Workers: a pool doing 10,000 list writes/s in total (10 workers × 1,000/s), taking jobs in order (first in, first out).',
  'Feed open: read your feed list (1 ms, from the cache, F12), then read followee lists 10 at a time, 5 ms per round, then hydrate 20 posts in one batched read (5 ms). Steps run one after another.',
  'Feed lists keep the newest 800 ids of 8 B each.',
];

export const WORKLOAD_NOTE = 'All figures are indicative toy numbers chosen so the arithmetic is easy to check by hand. Real feeds vary widely.';

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'Pull for everyone', input: { mode: 'pull', f: 400, c: 0, t: 10000 } },
  { name: 'The celebrity posts', input: { mode: 'push', f: 100, c: 1_000_000, t: 10000 } },
  { name: 'Threshold too low', input: { mode: 'hybrid', f: 300, c: 500_000, t: 100 } },
];

export const PRESET_TABLES: { name: string; rows: [string, string, string][]; bars: string }[] = [
  {
    name: 'Pull for everyone',
    rows: [
      ['Who is pulled', 'Pull: all normal accounts; no big account', 'k = 400'],
      ['Fan-out writes', 'nothing pushed', '0 · workers idle'],
      ['Reads', '20,000,000 × 400', '8,000,000,000'],
      ['Feed work per day', '0 + 8,000,000,000', '8.00 B ops'],
      ['Feed open time', '0 + ceil(400/10) = 40 rounds × 5 + 5', '205 ms (bad, over 200)'],
      ['Big account\'s post', 'C = 0', 'no big account'],
      ['Feed-list memory', 'no lists', '0 GB'],
    ],
    bars: 'Pull 8.00 B · Push 800 M + 20 M = 820 M · Hybrid (400 < 10,000, so all pushed) 820 M',
  },
  {
    name: 'The celebrity posts',
    rows: [
      ['Fan-out writes', '2,000,000 × 100 + 4 × 1,000,000 = 204,000,000; ÷ 86,400 = 2,361.1/s; ÷ 10,000', '204 M/day · 2,361/s · 23.6%'],
      ['Reads', '20,000,000 × 1', '20,000,000'],
      ['Feed work per day', '204 M + 20 M', '224 M ops'],
      ['Feed open time', '1 + 0 + 5', '6 ms'],
      ['Big account\'s post', '1,000,000 ÷ 10,000', '100 s (bad)'],
      ['Feed-list memory', '1,000,000 × 800 × 8 B', '6.4 GB'],
    ],
    bars: 'Pull 20,000,000 × (100 + 1) = 2.02 B · Push 224 M · Hybrid 240 M',
  },
  {
    name: 'Threshold too low',
    rows: [
      ['Who is pulled', 'F = 300 ≥ T = 100 → normal accounts pulled; C = 500,000 ≥ 100 → big account pulled; no lists', 'k = 300 + 1 = 301'],
      ['Fan-out writes', 'nothing pushed', '0 · workers idle'],
      ['Reads', '20,000,000 × (300 + 500,000/1,000,000) = 20,000,000 × 300.5', '6,010,000,000'],
      ['Feed work per day', 'writes 0 + reads 6,010,000,000', '6.01 B ops'],
      ['Feed open time', 'ceil(301/10) = 31 rounds × 5 + 5', '160 ms (warn)'],
      ['Big account\'s post', 'pulled', '0 s · merged at read'],
      ['Feed-list memory', 'no lists', '0 GB'],
    ],
    bars: 'Pull 6.01 B · Push 600 M + 2 M writes + 20 M reads = 622 M · Hybrid 6.01 B (same as Pull)',
  },
];

export const DEFAULT_NOTE =
  'Default state (Push, F 100, C 0, T 10,000): writes 200 M/day · 2,315/s · 23.1%, feed work 220 M ops (200 M + 20 M), open 6 ms, no big account, memory 6.4 GB; bars Pull 2.00 B · Push 220 M · Hybrid 220 M.';

export const MISSIONS: string[] = [
  'Load Pull for everyone: each open takes 205 ms and the app does 8.00 B operations a day. Switch Strategy to Push: open drops to 6 ms and work to 820 M (9.8× less), but workers are 92.6% busy (9,259 writes/s). Now raise Followees to 500: writes hit 11,574/s, more than the pool\'s 10,000/s: backlog (saturated). Push cost grows with followers.',
  'Load The celebrity posts: the big account\'s post reaches its last follower after 100 s, and normal posts queued behind it wait as long. Switch to Hybrid: 0 s · merged at read, writes fall to 200 M/day (23.1%), but feed open rises from 6 to 11 ms and total work from 224 M to 240 M. Hybrid removes the burst; it doesn\'t cut work.',
  'Load Threshold too low: with T = 100, every 300-follower account counts as a celebrity, so Hybrid has become Pull: 0 writes, 6.01 B ops, 160 ms opens. Set T to 10,000: only the big account is pulled; open 11 ms, work 630 M, writes 6,944/s (69.4%).',
];

export const MISSION_ARITHMETIC =
  '(1) Push, F 400: writes 2,000,000 × 400 = 800,000,000 ÷ 86,400 = 9,259.26/s = 92.6%; reads 20 M; total 820 M; 8,000 ÷ 820 = 9.76. F 500: 1,000,000,000 ÷ 86,400 = 11,574.07/s > 10,000 → saturated; total 1.02 B. (2) Hybrid, T 10,000: C = 1,000,000 ≥ T → pulled; writes 200,000,000 ÷ 86,400 = 2,314.8/s = 23.1%; reads 20,000,000 × (1 + 1) = 40 M; total 240 M; open 1 + ceil(1/10) × 5 + 5 = 11 ms. (3) T 10,000: 300 < 10,000 → normal pushed; 500,000 ≥ 10,000 → big pulled; writes 2,000,000 × 300 = 600,000,000 ÷ 86,400 = 6,944.4/s = 69.4%; reads 20,000,000 × (1 + 0.5) = 30 M; total 630 M; open 1 + 5 + 5 = 11 ms; memory 6.4 GB.';

// ---------- Compare & Bridge ----------

export const RULE_OF_THUMB: ReactNode[] = [
  'Compare posts × followers (push) with opens × followees (pull): when people open feeds far more often than they post, push does less work.',
  'Never push an account with a huge follower count: pull it at read time and merge (hybrid), with the threshold set well above a normal account\'s followers.',
  'Keep feeds as short lists of post ids in a cache, hydrate only the 20 you show, and page with a cursor ("older than id X"), never an offset.',
];

export const TOOLS_NOTE = 'Indicative; from memory, not verified against sources.';

export const TOOLS: { tool: string; kind: ReactNode; good: ReactNode; watch: ReactNode }[] = [
  {
    tool: 'PostgreSQL / MySQL pull query (oss)',
    kind: <>The naive feed: {code('WHERE author_id = ANY(:followees) ORDER BY id DESC LIMIT 20')} with an index on {code('(author_id, id)')}</>,
    good: 'Small apps: no workers, no cache, always fresh, deletes just work',
    watch: 'Cost per open grows with followees and runs on every open; it is the first thing to outgrow',
  },
  {
    tool: 'Redis / Valkey lists or sorted sets (oss)',
    kind: (
      <>
        In-memory store; one list per user ({code('LPUSH')} + {code('LTRIM')} to keep the newest N) or a sorted set scored by post id
      </>
    ),
    good: 'Fast feed-list reads and writes; trimming to N on every write',
    watch: 'Everything lives in RAM, so ids-only and active-users-only matter; large sorted sets use noticeably more memory per entry than small ones',
  },
  {
    tool: 'Apache Cassandra / ScyllaDB (oss)',
    kind: 'Wide-column stores (F05); one partition per user, rows sorted by post id, newest first',
    good: 'Durable feed lists with heavy write traffic; reading "newest 20" is one partition read',
    watch: 'Deleting old rows leaves tombstones that slow reads; expire rows with a TTL instead of deleting',
  },
  {
    tool: 'Stream (getstream.io) (commercial)',
    kind: 'Hosted "feeds as a service" API: you add posts and follows, it builds the feeds',
    good: 'Push/pull fan-out, pagination and aggregated feeds without building workers',
    watch: 'Vendor lock-in and per-usage pricing; your feed data lives in someone else\'s system',
  },
  {
    tool: 'Twitter/X home timeline (published design, 2012–2013 talks)',
    kind: 'Push of post ids into Redis feed lists of about 800 entries, 3 copies, for active users; very large accounts merged at read',
    good: 'Serving hundreds of thousands of feed reads per second from memory',
    watch: 'Their talks reported very large accounts\' posts taking minutes to reach every follower before the hybrid',
  },
  {
    tool: 'Instagram / Facebook feeds',
    kind: 'Ranked feeds: candidates from people you follow are ordered by a predicted-interest score, not by time (Instagram moved away from chronological in 2016)',
    good: 'Showing what you are most likely to care about first',
    watch: 'Ranking re-orders posts, so pagination needs a cursor that remembers the ranked order; the ranking itself is M04 and beyond',
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-04-news-feed',
  translations: [
    {
      intuition: '"Copy the post id into every follower\'s list when it\'s posted"',
      mastery: 'Fan-out on write: materialised home timelines; write amplification = posts/s × followers × active fraction',
    },
    {
      intuition: '"Gather from everyone you follow when you open the app"',
      mastery: 'Fan-out on read: read fan-in k, with read p99 set by the slowest of k calls',
    },
    {
      intuition: '"The student council\'s newsletter takes all morning"',
      mastery: 'Mega-account burst in a FIFO fan-out queue; feed freshness as a consumer-lag target',
    },
    {
      intuition: '"Push for most accounts, pull the famous few"',
      mastery: 'Hybrid fan-out with a celebrity threshold T, chosen on a write-vs-read frontier',
    },
    {
      intuition: '"Keep only ids, look the posts up when shown"',
      mastery: 'IDs-only timeline cache with hydration multiget; caching only active users',
    },
    { intuition: '"Give me 20 older than this one"', mastery: 'Cursor (keyset) pagination over a ranked snapshot' },
  ],
  changes: [
    'The celebrity threshold is tuned from measured follower counts and read rates, and accounts move between push and pull with a gap (hysteresis) so they don\'t flip back and forth.',
    'Freshness becomes a written target on the fan-out pipeline (for example, posts in feeds within 5 s), with separate lanes so one huge post can\'t delay everyone else\'s.',
    'Feeds are ranked by models from a bounded set of candidates, and deletes, blocks and unfollows are enforced at read time, because millions of precomputed copies can\'t be cleaned up fast enough.',
  ],
};

// ---------- Practice ----------

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${ID}-q1`,
    kind: 'scenario',
    question:
      'A study-group app has 5,000 users. Each posts once a day, opens the feed 30 times a day and follows 50 accounts (so a normal account has about 50 followers). Which way of building the feed does the least work per day?',
    options: [
      { id: 'a', text: 'Pull: it does no work at all when someone posts.' },
      { id: 'b', text: 'Push.', correct: true },
      { id: 'c', text: 'Hybrid with a celebrity threshold of 20 followers.' },
      { id: 'd', text: "It doesn't matter: both do the same total work, just at different times." },
    ],
    hint: 'Push ≈ posts × followers + 1 read per open; pull ≈ opens × followees. Work out both.',
    explanation: (
      <>
        Push: 5,000 posts × 50 = 250,000 writes + 150,000 opens × 1 read = {b('400,000')}. Pull: 150,000 opens × 50 = {b('7,500,000')} reads,
        about 19× more (B). A is right that pull does nothing at post time, but opens outnumber posts 30 to 1, so it pays far more at open
        time. C&apos;s threshold (20) is below a normal account&apos;s 50 followers, so every account is pulled: it is pull under another name.
        D is wrong: the totals scale with different counts (posts vs opens), so they are only equal when posts and opens are.
      </>
    ),
  },
  {
    id: `${ID}-q2`,
    kind: 'scenario',
    question:
      'A campus radio account has 40,000 followers. The app pushes every post, and the fan-out workers together write 2,000 feed entries per second, taking jobs first in, first out. The radio posts. What happens?',
    options: [
      { id: 'a', text: 'Every follower sees it almost instantly, because the workers write in parallel.' },
      {
        id: 'b',
        text: 'The last follower sees it after about 20 s, and posts from other accounts queued behind it are delayed about 20 s too; pulling this account at read time removes the burst.',
        correct: true,
      },
      { id: 'c', text: 'The last follower sees it after about 20 s, but only the radio\'s followers are affected; other posts flow normally.' },
      { id: 'd', text: 'The last follower sees it after about 20 minutes.' },
    ],
    hint: 'Writes needed ÷ writes per second. And what does "first in, first out" mean for the next post?',
    explanation: (
      <>
        40,000 ÷ 2,000 = {b('20 s')}, and in a first-in-first-out line every later post waits behind those 40,000 writes (B). A forgets that
        the 2,000 writes/s already <em>is</em> all the parallel workers together. C ignores the shared line: other accounts&apos; posts sit
        behind the burst. D mixes up seconds and minutes; 20 minutes would need workers doing only about 33 writes/s.
      </>
    ),
  },
  {
    id: `${ID}-q3`,
    kind: 'scenario',
    question:
      'A 50,000-user app uses hybrid fan-out. Normal accounts have about 200 followers; 3 accounts have over 40,000. The team set the celebrity threshold to 100 followers, and now feed opens are slow. What is the best fix?',
    options: [
      {
        id: 'a',
        text: 'Raise the threshold well above a normal account\'s followers (say 10,000), so only the 3 big accounts are pulled: each open reads 1 feed list plus at most 3 sources.',
        correct: true,
      },
      { id: 'b', text: 'Lower the threshold to 10, so more accounts are treated as celebrities.' },
      { id: 'c', text: 'Switch to pure push for everyone.' },
      { id: 'd', text: 'Add more fan-out workers.' },
    ],
    hint: 'With a threshold of 100, which accounts are pulled at open time?',
    explanation: (
      <>
        Every 200-follower account is above 100, so every account is pulled and each open reads about 200 sources: hybrid has become pull. A
        threshold of 10,000 pulls only the 3 big accounts (A). B pulls even more accounts and changes nothing, since all of them are already
        pulled. C fixes opens but brings back the celebrity problem: each big-account post becomes 40,000+ writes that delay everyone queued
        behind it. D can&apos;t help: almost nothing is being pushed, so the workers are idle; the slow part is the read side.
      </>
    ),
  },
  {
    id: `${ID}-q4`,
    kind: 'scenario',
    question:
      'Your feed API pages with ?offset=20&limit=20. Users say page 2 sometimes repeats posts they just saw on page 1, usually right after friends post. Why, and what is the fix?',
    options: [
      { id: 'a', text: 'The feed cache is serving an old copy (F12); shorten how long it keeps entries.' },
      {
        id: 'b',
        text: 'New posts arrived at the top and shifted every position, so offset 20 now points at posts from page 1; page with a cursor: "20 posts older than the last id on page 1".',
        correct: true,
      },
      { id: 'c', text: 'Page 2 was read from a database follower that lags behind (F09); read from the leader.' },
      { id: 'd', text: '20 per page is too small; use 100 so users rarely reach page 2.' },
    ],
    hint: 'If 3 new posts arrive between page 1 and page 2, what is at position 20 now?',
    explanation: (
      <>
        With 3 new posts on top, old position 17 becomes position 20, so page 2 starts with the last 3 posts of page 1 (B); a cursor asks
        &quot;older than id X&quot;, which new posts can&apos;t shift. A stale cache would show <em>older</em> data, not repeats triggered by
        new posts. Replica lag (C) would hide new posts, not duplicate old ones. D only hides the bug until someone reaches page 2, and makes
        every page load 5× more posts.
      </>
    ),
  },
];

export const DESIGN = {
  id: `${ID}-design`,
  prompt: (
    <>
      &quot;QuadFeed&quot; is a campus social app with {b('10,000')} users today and a plan for {b('1,000,000')} (every campus in the country).
      Each user posts {b('3')} times a day, opens the feed {b('15')} times a day and follows {b('150')} accounts on average. One official
      account, followed by {b('every')} user, posts {b('5')} times a day. Choose pull, push or hybrid at both sizes with the arithmetic, the
      celebrity threshold, the feed-list length and its memory, how pages are requested, and how long the official account&apos;s post takes to
      reach everyone.
    </>
  ),
  requirements: [
    'One fan-out worker writes 1,000 feed entries/s; run workers at ≤ 70% of capacity at peak.',
    'Peak is 10× the daily average (F08).',
    'A post id is 8 B; a full post is 1 KB.',
    'Pull reads followee lists 10 at a time at 5 ms a round; a feed-list read is 1 ms; hydrating 20 posts is 5 ms.',
    'All numbers are indicative.',
  ],
  walkthrough: [
    'Today (10,000 users). Posts 10,000 × 3 = 30,000/day; opens 10,000 × 15 = 150,000/day. Pull: 150,000 × (150 + 1 official) = 22,650,000 reads/day ≈ 262/s, peak ≈ 2,622/s of indexed lookups. Push: 30,000 × 150 + 5 × 10,000 = 4,550,000 writes/day ≈ 53/s, plus 150,000 list reads. Both fit one database; start with the naive SQL pull query plus an index on posts(author_id, id) and no workers.',
    'At 1,000,000 users: total work. Posts 3,000,000/day; opens 15,000,000/day. Pull: 15,000,000 × 151 = 2,265,000,000 reads/day (≈ 26,000/s average, ≈ 262,000/s at peak), and each open takes ceil(151/10) = 16 rounds × 5 + 5 = 85 ms. Push: 3,000,000 × 150 = 450,000,000 + 5 × 1,000,000 = 5,000,000 → 455,000,000 writes + 15,000,000 reads = 470 M: about 4.8× less. Push for normal accounts.',
    'The official account. Pushed, each post is 1,000,000 writes. Workers: normal writes 450,000,000 ÷ 86,400 = 5,208/s, peak 52,083/s; at ≤ 70% of 1,000/s per worker: 52,083 ÷ 700 = 74.4 → 75 workers (75,000 writes/s). One official post still takes 1,000,000 ÷ 75,000 = 13.3 s of the whole pool at peak, while every other post waits behind it. Pull it instead.',
    "Hybrid and the threshold. Threshold 10,000 followers: far above a normal account's ~150, so only the official account (and any future campus celebrities) is pulled. Writes 450 M/day; reads 15,000,000 × 2 = 30 M; total 480 M. Each open: 1 list read + 1 round + hydrate = 1 + 5 + 5 = 11 ms. The official post costs 0 writes and appears on each user's next open: 0 s delay.",
    "The hot source. The official account's recent-posts list is read on every open: 15,000,000 ÷ 86,400 ≈ 174/s, ≈ 1,736/s at peak, all on one key (F10's hot key). Keep it in the cache (F12) on several machines.",
    'Feed lists. Keep the newest 800 ids: 800 × 8 B = 6.4 KB per user; 1,000,000 users → 6.4 GB, in a cache (F12) and split across machines if needed (F10). Full 1 KB posts would be 800 GB. Hydrate only the 20 shown; skip ids whose post is marked deleted. A user scrolling past 800, or whose list was dropped, gets a pull rebuild.',
    'Pagination and order. GET /feed?before=<post_id>&limit=20, newest first by post id (ids grow over time, F16). New posts never shift a page; "pull to refresh" asks for posts newer than the first id shown. Order is chronological; ranking is a later step (M04).',
  ],
  rubric: [
    'You computed push (posts × followers) and pull (opens × followees) work at both 10,000 and 1,000,000 users and said when the naive query stops being enough.',
    "You sized the workers from peak writes with headroom and computed the official account's delay if it were pushed.",
    "Your threshold sits well above a normal account's follower count, and you showed the hybrid open cost (1 list + a few pulled sources).",
    'You sized the feed lists as ids only, with a length N, and named hydration and the hot official source with a fix.',
    'You chose cursor pagination and said why offset breaks when new posts arrive.',
  ],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'Home feed', def: DEFS.homeFeed },
  { term: 'Fan-out on read', def: DEFS.fanOutRead },
  { term: 'Fan-out on write', def: DEFS.fanOutWrite },
  { term: 'Feed list', def: DEFS.feedList },
  { term: 'Celebrity problem', def: DEFS.celebrity },
  { term: 'Hybrid fan-out', def: DEFS.hybrid },
  { term: 'Hydration', def: DEFS.hydration },
  { term: 'Offset pagination', def: DEFS.offset },
  { term: 'Cursor pagination', def: DEFS.cursor },
  { term: 'Ranking', def: DEFS.ranking },
];
