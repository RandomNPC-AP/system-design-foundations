import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  objectStorage:
    'A storage service that keeps whole files (objects) as bytes plus a little metadata under a name, read and written in one piece over HTTP; Amazon S3 is the best-known one.',
  bucket:
    'A named container for objects inside an object store, such as clubhub-media; you set access rules and region per bucket.',
  objectKey:
    'The full name of one object inside a bucket, such as posters/chess/7f3a9c.jpg; the slashes are ordinary characters, not real folders.',
  erasure:
    'Storing a file as k data pieces plus m extra parity pieces on different disks, so any k of the k + m pieces rebuild it; 6 + 3 survives losing any 3 pieces for 1.5× the space instead of 3×.',
  presigned:
    'A URL to one object that your app signs with its secret key, allowing one action (say PUT this key, up to 5 MB) until an expiry time; whoever holds it can use it, without your app server carrying the bytes.',
  cdn: 'Content delivery network: many servers spread around the world that keep copies of your files near users and answer for your origin; a miss is fetched from the origin and kept for its TTL.',
  edge: "One of a CDN's server sites in a city near users; it answers requests for copies it holds and fetches the rest from the origin.",
  origin: 'The place your files really live, such as your bucket or web server; the CDN fetches from it on a miss.',
  egress:
    "Data sent out of a cloud provider's network to the internet (or to another provider), billed per GB; often the biggest line on a file-heavy bill.",
  busting:
    'Giving a changed file a new name, usually with a fingerprint of its contents (app.3f9a.js → app.b71c.js), so caches fetch the new file instead of serving the old one.',
} as const;

type DefKey = keyof typeof DEFS;

function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const code = (s: string) => <code className="font-mono text-xs">{s}</code>;
const b = (s: ReactNode) => <strong className="font-medium text-zinc-100">{s}</strong>;

export const SUMMARY =
  'Keep big files as whole objects in a bucket and only their key in your database, let browsers upload straight to the bucket, and put copies of popular files on edge servers near your users: then do the arithmetic for download time, origin traffic, egress dollars and raw disk.';

export const PREREQS: ReactNode[] = [
  'From F03: app servers are stateless and a load balancer sends each request to any of them, so nothing a user needs again may live only on one server\'s disk.',
  'From F12: a cache keeps a copy near the reader; a hit skips the slow trip, a miss pays for it, and a TTL says how long a copy may be reused.',
  'From F01 and F08: a round trip across an ocean is about 150 ms, file sizes are in bytes and links in bits (100 Mbit/s = 12.5 MB/s), and a day is 86,400 s.',
];

export const TOY_NOTE: ReactNode = (
  <>
    All round-trip times, throughputs, prices, upload rates and file sizes in this chapter are {b('indicative')} toy constants, chosen so the arithmetic
    is easy to check by hand. They reuse F08&apos;s ladder: a round trip across a continent or ocean is about 150 ms. Real networks, clouds and price
    lists vary widely.
  </>
);

export const ANALOGY: ReactNode =
  'A magazine publisher keeps every issue in one central warehouse, each on a shelf under a label like "Chess Monthly / issue 42", and the warehouse never edits a printed copy. Neighbourhood newsagents stock copies of the popular issues, so most readers walk five minutes instead of travelling to the warehouse, and only a newsagent that runs out phones the warehouse for more. When a new edition comes out it gets a new issue number rather than a reprinted cover, so no shop is ever stuck selling the old one under the new name. The analogy breaks down on speed and scale: a "newsagent" refills in milliseconds, there are hundreds of them, and the warehouse keeps every issue in several buildings at once so a fire loses nothing.';

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: (
      <>
        Photos and files are big: one 2 MB poster is 10,000 times a 200-byte database row. Stored in the database they bloat every backup; on an app
        server&apos;s disk they vanish when a different stateless server (F03) answers. And a student 150 ms from your servers waits 550 ms for every
        poster.
      </>
    ),
  },
  {
    label: 'Fix',
    body: (
      <>
        Put the bytes in <T k="objectStorage">object storage</T>, a <T k="bucket">bucket</T> that keeps whole files under a key, durably and cheaply,
        and keep only the key in your database. Let browsers upload straight to the bucket with a signed URL. Put a <T k="cdn">CDN</T> in front, so
        copies of popular files sit on edge servers 10 ms from users.
      </>
    ),
  },
  {
    label: 'When not to use it',
    body: 'Small data you query or change in place (a name, a like count) belongs in the database. A CDN buys little for personal pages or for users who all sit next to your servers.',
  },
];

export const TOY_CAPTION = "Toy setup: ClubHub, F01's school clubs site, now lets clubs upload event posters.";

export const TOY_TABLE: [string, ReactNode][] = [
  ['Bucket', <>{code('clubhub-media')}, in one cloud region (the origin)</>],
  ['Poster', <>{code('posters/chess/7f3a9c.jpg')}, {b('2 MB')} (2,000,000 bytes)</>],
  ['Database row for it', <>about {b('200 bytes')}: id, club, key, size, content type, uploaded at</>],
  ['Nearest edge location to any student', <>{b('10 ms')} round trip, delivers {b('12.5 MB/s')} (100 Mbit/s, the student&apos;s link)</>],
  ['Origin, for a student on the other side of the world', <>{b('150 ms')} round trip (F08&apos;s ocean crossing), delivers {b('5 MB/s')}</>],
  [
    'Transfer time',
    <>
      size &divide; throughput: 2 MB &divide; 12.5 MB/s = {b('160 ms')} from the edge; 2 MB &divide; 5 MB/s = {b('400 ms')} from the origin
    </>,
  ],
];

export const TOY_AFTER =
  "Connections are already open (F01's keep-alive), so one download = one round trip + transfer time.";

export const TRACE_TITLE = 'Toy setup: ClubHub. The chess club uploads a 2 MB poster; then students on the other side of the world view it.';

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Ask to upload',
    detail: (
      <>
        The browser tells the app &quot;poster, 2 MB, jpg&quot;. The app checks the login, picks key {code('posters/chess/7f3a9c.jpg')} and returns a
        URL signed for that one key, valid {b('15 min')}: about {b('1 KB')} of reply.
      </>
    ),
  },
  {
    label: 'Upload direct',
    detail: (
      <>
        The browser sends the {b('2 MB')} with one {code('PUT')} straight to bucket {code('clubhub-media')}. The app server carries {b('0')} bytes of it.
        The store keeps it as 9 pieces of 0.33 MB on 9 disks: {b('3 MB')} of raw disk.
      </>
    ),
  },
  {
    label: 'Save the pointer',
    detail: (
      <>
        The browser says &quot;done&quot;; the app inserts a {b('200-byte')} row: {code("(17, 'chess', 'posters/chess/7f3a9c.jpg', 2000000, 'image/jpeg')")}.
        The page now links to {code('https://media.clubhub.example/posters/chess/7f3a9c.jpg')}.
      </>
    ),
  },
  {
    label: 'First view misses',
    detail: (
      <>
        Ana, far from the origin, is sent by DNS to an edge 10 ms away. The edge has no copy, so it fetches from the origin: 150 + 400 = {b('550 ms')}. It
        keeps a copy for the file&apos;s {code('max-age')}.
      </>
    ),
  },
  {
    label: 'Later views hit',
    detail: (
      <>
        Ben, in Ana&apos;s city, gets the edge&apos;s copy: 10 + 160 = {b('170 ms')}. Of the next 100 views at that edge, {b('0')} reach the origin until
        the copy expires.
      </>
    ),
  },
];

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: '1. Object storage: bucket + key → bytes',
    definition: (
      <>
        <T k="objectStorage">Object storage</T> keeps whole files, called objects, like a giant hash map you talk to over HTTP: {code('PUT key ← bytes')},{' '}
        {code('GET key → bytes')}. Objects live in a <T k="bucket">bucket</T> and are found by an <T k="objectKey">object key</T>. Each object also
        carries metadata: a few small labels such as content type, size and when it was written.
      </>
    ),
    example: (
      <>
        Bucket {code('clubhub-media')}, key {code('posters/chess/7f3a9c.jpg')}, 2,000,000 bytes, metadata {code('Content-Type: image/jpeg')}. There are no
        real folders: &quot;list {code('posters/chess/')}&quot; means &quot;list keys that start with this text&quot; (a prefix). Keys{' '}
        {code('posters/chess/a.jpg')} and {code('posters/chess-old/b.jpg')} are just two strings in one flat list.
      </>
    ),
    gotcha: (
      <>
        You can&apos;t change part of an object. Fixing a typo in a 2 MB poster means uploading all {b('2 MB')} again, as a new key or a new version of
        the old one; there is no append and no rename (a &quot;rename&quot; is copy + delete).
      </>
    ),
  },
  {
    title: '2. Bytes in the bucket, the key in your database',
    definition: (
      <>
        The standard split: the file goes to object storage; a small row in your database holds its key, size, owner and anything you need to search or
        sort by. Pages show {code('<img src="…/{key}">')}, and the database never touches the bytes.
      </>
    ),
    example: (
      <>
        10,000 posters &times; 2 MB = {b('20 GB')} as database blobs, copied into every nightly backup and every replica (F09), vs 10,000 rows &times;
        200 B = {b('2 MB')} plus 20 GB in a bucket. On app-server disks: with 3 stateless servers (F03), a poster saved on server A is missing for the{' '}
        {b('2 in 3')} requests the load balancer sends to B or C, and gone for good if A&apos;s disk dies.
      </>
    ),
    gotcha:
      'Two systems can disagree. Upload first, then insert the row: if the insert fails you have an orphan file (cheap, swept later); the other order gives a row pointing at nothing, a broken image. A nightly job or a lifecycle rule (an automatic "delete objects matching X after N days") cleans up the orphans.',
  },
  {
    title: '3. Durability: full copies vs erasure coding',
    definition: (
      <>
        Durability means &quot;the bytes are never lost&quot;. The simple way is full copies on different machines.{' '}
        <T k="erasure">Erasure coding</T> cuts a file into k pieces, computes m extra parity pieces from them, and spreads all k + m over different disks;
        any k of them rebuild the file.
      </>
    ),
    example: (
      <>
        3 full copies of a 2 MB poster = {b('6 MB')} of disk (3&times;), survives losing any {b('2')}. Erasure 6 + 3: six pieces of 0.33 MB plus three
        parity pieces = 9 &times; 0.33 = {b('3 MB')} (1.5&times;), survives losing any {b('3')}. Toy parity: pieces A = 5 and B = 7, parity P = A + B =
        12; lose B, rebuild it as 12 &minus; 5 = {b('7')}.
      </>
    ),
    gotcha: (
      <>
        Cheaper space costs work: reading a file whose piece is missing means fetching 6 others and computing. And &quot;11 nines&quot; (99.999999999%
        per object per year, indicative) is about disks failing, not about your own code: a {code('DELETE')} you send is carried out perfectly. Turn on
        versioning (keep old versions) for anything you can&apos;t recreate.
      </>
    ),
  },
  {
    title: '4. Presigned URLs: the browser talks to the bucket',
    definition: (
      <>
        A <T k="presigned">presigned URL</T> is a link your app signs with its secret: &quot;PUT to this key, until 10:15&quot;. The browser uploads (or
        downloads a private file) straight from the bucket; your app only checks who you are and signs.
      </>
    ),
    example: (
      <>
        Peak 10 uploads/s &times; 2 MB through the app server: 20 MB/s in <em>and</em> 20 MB/s out to the bucket = {b('40 MB/s')}, 32% of a 1 Gbit/s
        network card (125 MB/s). With presigned URLs: {b('0 MB/s')} of file bytes and 10 tiny &quot;sign this&quot; requests/s.
      </>
    ),
    gotcha:
      'It is a bearer pass: anyone who gets the URL can use it until it expires. Keep expiry short (minutes), lock the key, content type and maximum size into the signature, never log the full URL, and check the file after upload (a background worker, F06) before showing it.',
  },
  {
    title: '5. Multipart upload for big files',
    definition:
      'Multipart upload sends a big object as numbered parts, several at a time, each retried on its own; a final "complete" call joins them into one object. Without it, one dropped connection at 99% restarts the whole file.',
    example: (
      <>
        A {b('200 MB')} lecture recording in 8 MB parts = 200 &divide; 8 = {b('25')} parts, sent 4 at a time. Part 17 fails: resend {b('8 MB')}, not 200
        MB. On a 12.5 MB/s link the whole upload takes 200 &divide; 12.5 = {b('16 s')} either way; the win is in what a failure costs.
      </>
    ),
    gotcha:
      'An upload that is started and abandoned leaves its parts in the bucket, invisible in normal listings and still billed. Add a lifecycle rule such as "abort unfinished uploads after 7 days".',
  },
  {
    title: '6. CDN: copies near the user',
    definition: (
      <>
        A <T k="cdn">CDN</T> is a network of <T k="edge">edge locations</T> in cities around the world. The CDN uses DNS (F01) to send you to a nearby
        edge. An edge hit returns its copy; an edge miss fetches the file from the <T k="origin">origin</T> (your bucket), keeps a copy for its TTL (F12)
        and answers. The edge hit ratio is F12&apos;s hit ratio, measured at the edges.
      </>
    ),
    example: (
      <>
        Other side of the world, 2 MB: hit 10 + 160 = {b('170 ms')}, miss 150 + 400 = {b('550 ms')}. A 50 KB thumbnail: hit 10 + 4 = {b('14 ms')}, miss
        150 + 10 = {b('160 ms')}, 11&times; faster: small files are almost all round trip. A user in the origin&apos;s own city: 170 ms either way.
      </>
    ),
    gotcha: (
      <>
        Every edge misses on its own: the first view of a poster at each of 30 edges is up to {b('30')} origin fetches. Nearby users gain no speed, only
        the origin&apos;s offload. Big files gain least, because transfer time, not distance, dominates.
      </>
    ),
  },
  {
    title: '7. Origin offload and egress dollars',
    definition: (
      <>
        Requests reaching the origin = (1 &minus; edge hit ratio) &times; all requests: that saving is the origin offload. <T k="egress">Egress</T> is
        data leaving your cloud for the internet, billed per GB (about $0.09/GB, indicative).
      </>
    ),
    example: (
      <>
        100 downloads/s of 2 MB photos all day. No CDN: 100 &times; 2 MB &times; 86,400 s = 17,280,000 MB = {b('17,280 GB/day ≈ $1,555.20/day')}. Edge
        hit ratio 90%: {b('10/s')} reach the origin, 1,728 GB/day ≈ {b('$155.52/day')}. At 99%: 1/s, 172.8 GB/day ≈ {b('$15.55')}.
      </>
    ),
    gotcha: (
      <>
        The CDN bills for what <em>it</em> delivers too, usually at a lower per-GB price (indicative), so the bill shrinks but never reaches zero. Going
        from 90% to 99% saves only 34 ms on average (208 &rarr; 173.8 ms in the sandbox) but cuts origin egress {b('10×')}.
      </>
    ),
  },
  {
    title: '8. Cache-Control and cache busting',
    definition: (
      <>
        Your origin tells edges and browsers how long to keep a file with a header such as {code('Cache-Control: public, max-age=31536000')} (one year):
        that is F12&apos;s TTL, set per file. To ship a change, don&apos;t purge (ask every edge to delete its copy); use{' '}
        <T k="busting">cache busting</T>: give the new file a new name with a fingerprint of its contents.
      </>
    ),
    example: (
      <>
        {code('app.js')} with {code('max-age=86400')}: after a deploy, users keep the old file for up to {b('24 h')}. Purging it at 30 edges sends up to{' '}
        {b('30')} fetches to the origin at once (a CDN-sized stampede, F12). Versioned: the HTML now points to {code('app.b71c.js')}, every edge misses it{' '}
        {b('once')}, and {code('app.3f9a.js')} simply stops being asked for: {b('0')} purges, and a year-long {code('max-age')} is safe because that name
        never changes.
      </>
    ),
    gotcha: (
      <>
        The HTML page that lists the filenames must have a short TTL (say 60 s) or it keeps pointing at the old names. And personal pages (your inbox,
        your feed) are marked {code('Cache-Control: private')} or {code('no-store')} and usually not cached at the edge: one user&apos;s page served to
        the next user is a privacy bug.
      </>
    ),
  },
];

export const MYTHS: { myth: string; truth: ReactNode }[] = [
  {
    myth: 'A bucket has folders, so renaming a folder is instant.',
    truth: (
      <>
        Keys are flat strings. &quot;Renaming&quot; {code('posters/')} to {code('archive/')} with 10,000 files is 10,000 copies plus 10,000 deletes:{' '}
        {b('20,000')} requests and {b('20 GB')} copied.
      </>
    ),
  },
  {
    myth: 'Put a CDN in front and every user gets fast.',
    truth: (
      <>
        Only edge hits from users far from the origin get faster. A user in the origin&apos;s city gets 170 ms either way, the first view at each edge
        is a miss, and personal pages aren&apos;t cached at all.
      </>
    ),
  },
  {
    myth: 'Uploads must go through my app server so I can control them.',
    truth: (
      <>
        The server controls them by what it signs: who, which key, what type, how big, until when. Proxying 10 uploads/s of 2 MB costs {b('40 MB/s')} of
        your server&apos;s network; with presigned URLs it costs {b('0')}, and you can still check each file after upload.
      </>
    ),
  },
  {
    myth: 'To update a file on the CDN, purge it.',
    truth: (
      <>
        A purge is slow to reach every edge and sends every edge back to the origin at once. Give the new version a new name ({code('app.b71c.js')}) and
        nothing needs purging.
      </>
    ),
  },
];

// ---------------------------------------------------------------- Play

export const CONCEPT =
  'You set how often edge locations already have the file, how far your users are from the origin, how big each file is, and whether uploads go through your app server or straight to the bucket. The sandbox shows the average download time, how many requests and gigabytes still reach the origin, what that egress costs per day, how much of your app server\'s network the uploads use, and how much raw disk a year of uploads takes with full copies vs erasure coding.';

export const IDEA =
  'an edge hit saves the round trip to the origin and, more importantly, keeps the bytes off the origin\'s bill; uploads should never pass through your app server.';

export const WORKLOAD: string[] = [
  'Every file in this run has the chosen size; downloads arrive at 100/s, averaged over a whole day (86,400 s), and every user is the chosen distance from the origin.',
  'The nearest edge location is always 10 ms away and delivers 12.5 MB/s (the user\'s 100 Mbit/s link is the limit).',
  'A miss is charged as one trip straight to the origin (the edge sits on the way, so we round edge → origin to the user → origin path). The origin\'s round trip and throughput depend on distance: same city 10 ms and 12.5 MB/s, same continent 50 ms and 10 MB/s, other side of the world 150 ms and 5 MB/s. Far-away connections deliver less per second because each batch of data waits for a "got it" from the other side.',
  'Connections are already open: one download = one round trip + size ÷ throughput.',
  'Uploads: 86,400 per day (1/s on average), 10/s at peak (F08\'s peak factor of 10). The app server\'s network card carries 125 MB/s (1 Gbit/s). A proxied upload crosses it twice (browser → server, server → bucket).',
  'Egress from the origin to the internet costs $0.09/GB; CDN delivery charges are not modelled. 1 GB = 1,000 MB, 1 TB = 1,000,000 MB (F08). Durability: 3 full copies (3×) vs erasure coding 6 + 3 (1.5×).',
];

export const WORKLOAD_NOTE =
  'All figures are indicative. The same 100 downloads/s and 86,400 uploads/day apply to 50 KB thumbnails and 200 MB recordings, so the 200 MB numbers (6.31 PB a year, $155,520/day at 0% hits) are deliberately extreme, to compare like with like. Only origin egress is priced; same-cloud origin-to-CDN transfer is often free or discounted, which would make this origin bill pessimistic.';

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'No CDN, users far away', input: { hit: 0, distance: 'world', size: '2MB', path: 'proxy' } },
  { name: 'CDN for far-away users', input: { hit: 90, distance: 'world', size: '2MB', path: 'presigned' } },
  { name: 'Lecture recordings via the app server', input: { hit: 95, distance: 'continent', size: '200MB', path: 'proxy' } },
];

export const PRESET_TABLES: { name: string; rows: [string, string, string][] }[] = [
  {
    name: 'No CDN, users far away (0% / world / 2 MB / through app server)',
    rows: [
      ['Edge hit / origin fetch', '10 + 80 × 2 = 170; 150 + 1000 × 2 / 5 = 550', '170 ms / 550 ms'],
      ['Average download time', '(0 × 170 + 100 × 550) / 100', '550 ms (warn)'],
      ['Requests reaching the origin', '100 − 0', '100/s of 100 · 0% offload (bad)'],
      ['Origin egress', '100 × 2 × 86.4 = 17,280 GB; × 0.09', '17,280 GB · ≈ $1,555.20/day (bad)'],
      ['Upload bandwidth', '2 × 10 × 2 = 40; 40 / 125', '40 MB/s of 125 (32%) (ok)'],
      ['Stored after one year', '31.536 × 2', '63.1 TB'],
      ['Raw disk', '63.072 × 3 = 189.216; × 1.5 = 94.608', '189.2 TB vs 94.6 TB'],
    ],
  },
  {
    name: 'CDN for far-away users (90% / world / 2 MB / presigned direct)',
    rows: [
      ['Average download time', '(90 × 170 + 10 × 550) / 100 = (15,300 + 5,500) / 100; 550 / 208 = 2.6× faster', '208 ms (warn)'],
      ['Requests reaching the origin', '100 − 90', '10/s of 100 · 90% offload (ok)'],
      ['Origin egress', '10 × 2 × 86.4 = 1,728; × 0.09', '1,728 GB · ≈ $155.52/day (warn)'],
      ['Upload bandwidth', 'presigned', '0 MB/s · browser → bucket directly (ok)'],
      ['Stored / raw disk', 'as preset 1', '63.1 TB · 189.2 TB vs 94.6 TB'],
    ],
  },
  {
    name: 'Lecture recordings via the app server (95% / continent / 200 MB / through app server)',
    rows: [
      ['Edge hit / origin fetch', '10 + 80 × 200 = 16,010; 50 + 1000 × 200 / 10 = 20,050', '16.0 s / 20.1 s'],
      [
        'Average download time',
        '(95 × 16,010 + 5 × 20,050) / 100 = (1,520,950 + 100,250) / 100 = 16,212 ms',
        '16.2 s (neutral: transfer-bound)',
      ],
      ['Requests reaching the origin', '100 − 95', '5/s of 100 · 95% offload (ok)'],
      ['Origin egress', '5 × 200 × 86.4 = 86,400; × 0.09', '86,400 GB · ≈ $7,776.00/day (bad)'],
      [
        'Upload bandwidth',
        '2 × 10 × 200 = 4,000 > 125',
        "4,000 MB/s needed · app server's network card carries 125 MB/s (saturated) (bad)",
      ],
      ['Stored after one year', '31.536 × 200 = 6,307.2 TB', '6.31 PB'],
      ['Raw disk', '6,307.2 × 3 = 18,921.6; × 1.5 = 9,460.8', '18.92 PB vs 9.46 PB'],
    ],
  },
];

export const DEFAULT_NOTE =
  'Default state (no preset): 80%, Same continent, 2 MB photo, Presigned direct gives time (80 × 170 + 20 × 250) / 100 = 186 ms (ok); origin 20/s of 100 · 80% offload (warn); egress 20 × 2 × 86.4 = 3,456 GB · ≈ $311.04/day (warn); upload 0 MB/s · browser → bucket directly; stored 63.1 TB; raw 189.2 TB vs 94.6 TB.';

export const MISSIONS: ReactNode[] = [
  <>
    Load {b('No CDN, users far away')}: {b('550 ms')}, {b('100/s')} at the origin, {b('$1,555.20/day')}. Raise Edge hit ratio to 90: {b('208 ms')},
    10/s, {b('$155.52')}. Raise it to 99: only {b('173.8 ms')} (34 ms better) but {b('1/s')} and {b('$15.55/day')}: the last few percent are about the
    bill, not the speed.
  </>,
  <>
    Load {b('CDN for far-away users')} (208 ms), then set Users&apos; distance to <em>Same city</em>: {b('170 ms')}, exactly what the origin alone gives
    a neighbour: the CDN saves them no time, only origin load. Set it back to <em>Other side of the world</em> and File size to{' '}
    <em>50 KB thumbnail</em>: {b('28.6 ms')}; drag the hit ratio to 0: {b('160 ms')}. Small files are almost all round trip.
  </>,
  <>
    Load {b('Lecture recordings via the app server')}: uploads need {b('4,000 MB/s')} of a 125 MB/s card ({b('saturated')}). Switch Upload path to{' '}
    <em>Presigned direct</em>: {b('0 MB/s')}. Now drag Edge hit ratio to 0: download time only rises from {b('16.2 s')} to {b('20.1 s')}, but origin
    egress jumps from {b('$7,776')} to {b('$155,520 a day')}.
  </>,
];

export const MISSION_ARITHMETIC =
  'Mission arithmetic. (1) H 90 as preset 2. H 99: (99 × 170 + 1 × 550) / 100 = (16,830 + 550) / 100 = 173.8 ms; origin 1/s; 1 × 2 × 86.4 = 172.8 GB × 0.09 = $15.552 → $15.55. (2) City: T_E = T_O = 170 → 170 ms; origin still 10/s. 50 KB, world: T_E = 10 + 4 = 14, T_O = 150 + 10 = 160; (90 × 14 + 10 × 160) / 100 = (1,260 + 1,600) / 100 = 28.6 ms; H 0 → 160 ms; 160 / 28.6 = 5.6×. (3) Presigned → 0. H 0: T_avg = T_O = 20,050 ms → 20.1 s (Math.round(200.5) = 201); egress 100 × 200 × 86.4 = 1,728,000 GB × 0.09 = $155,520.';

// ---------------------------------------------------------------- Compare & Bridge

export const RULE_OF_THUMB: ReactNode[] = [
  'Files go in object storage under a key you choose; the database stores the key and the facts you query; browsers upload and download private files with short-lived presigned URLs.',
  <>
    Never change a file under the same key: write a new key ({code('p/123/v2.jpg')}, {code('app.b71c.js')}), serve it with a long {code('max-age')},
    and keep only the HTML and personal pages short-lived or uncached.
  </>,
  'Put a CDN in front of anything public and popular, then size the bill from (1 − edge hit ratio) × requests × bytes, because egress, not storage, is usually the big number.',
];

export const TOOLS_NOTE = 'Indicative; from memory, not verified against sources.';

export const TOOLS: { tool: string; kind: ReactNode; good: ReactNode; watch: ReactNode }[] = [
  {
    tool: 'Amazon S3 (aws)',
    kind: 'The best-known object store: buckets, keys, versioning, lifecycle rules, presigned URLs, multipart upload',
    good: 'Designed for 11 nines of durability (indicative); read-after-write consistent for new objects; the API many other stores copy',
    watch: 'Egress to the internet is billed per GB; request limits are per key prefix; an unfinished multipart upload is billed until aborted',
  },
  {
    tool: 'Google Cloud Storage (gcp)',
    kind: "Google's object store with buckets, signed URLs and storage classes",
    good: 'Multi-region and dual-region buckets; simple pricing classes for hot and cold data',
    watch: 'Same egress model; cheaper cold classes charge a minimum storage time and per-read fees (indicative)',
  },
  {
    tool: 'Azure Blob Storage (azure)',
    kind: "Microsoft's object store: containers (its word for buckets) of blobs, with SAS tokens as presigned URLs",
    good: 'Hot / cool / archive tiers, tight Azure integration',
    watch: 'Names differ (container, SAS); archive tier reads take hours to rehydrate (indicative)',
  },
  {
    tool: 'MinIO / Ceph (oss, self-hosted)',
    kind: 'Object stores you run on your own machines, speaking the S3 API; both use erasure coding',
    good: 'No per-GB cloud bill inside your own data center; S3-compatible tools work',
    watch: "You own the disks, the repairs and the 3 a.m. pages; durability is only as good as your layout across racks",
  },
  {
    tool: 'Cloudflare CDN + R2 (managed)',
    kind: 'A large CDN, plus R2, an S3-compatible object store',
    good: 'R2 charges no egress fees (indicative); edges in hundreds of cities',
    watch: "Cache rules decide what is cached (HTML usually isn't by default); you trust a third party with your traffic path",
  },
  {
    tool: 'Amazon CloudFront / Fastly / Akamai (managed)',
    kind: (
      <>
        CDNs that sit in front of any origin and cache by URL and {code('Cache-Control')}
      </>
    ),
    good: 'Edge copies near users, TLS at the edge, per-URL or tag purges',
    watch: (
      <>
        Billed per GB and per request delivered; a URL with a changing query string (a signature, {code('utm_*')}) is a new cache key every time, so the
        hit ratio drops to near 0
      </>
    ),
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-11-object-storage-cdn',
  translations: [
    {
      intuition: 'The shelf label is in the warehouse; the catalogue card is in your database',
      mastery: 'Metadata service vs data plane: key → object version → fragment locations',
    },
    {
      intuition: 'Cut into 6 pieces plus 3 spares on different disks',
      mastery: 'Reed–Solomon k + m erasure coding; no failure domain may hold more than m fragments; repair reads k× the lost bytes',
    },
    {
      intuition: 'Most readers buy at the newsagent',
      mastery: 'Edge hit ratio (Che approximation under Zipf popularity); origin share = edge miss × shield miss',
    },
    {
      intuition: 'A new issue number instead of a reprinted cover',
      mastery: 'Content-hashed immutable assets (max-age=31536000, immutable); tag-based soft purge for mutable documents',
    },
    {
      intuition: 'A signed drop-off slip for one shelf',
      mastery: 'Signed URLs and signed cookies; keep the signature out of the cache key',
    },
    {
      intuition: 'DNS sends you to the nearest newsagent',
      mastery: 'Edge routing: GeoDNS vs anycast, and the failover window when an edge region goes dark',
    },
  ],
  changes: [
    'Hundreds of edges each miss on their own, so a middle tier (an origin shield) merges their misses and the origin sees each popular file about once per TTL, not once per edge.',
    'Erasure-coding layout is chosen together with failure domains and repair traffic: pieces spread so losing a whole data-center zone loses at most m of them, and a failed 20 TB disk means hundreds of TB of repair reads.',
    'A global purge or a dark edge region becomes an incident with a computable blast radius: how many fetches hit the origin in the first minute, and how fast routing moves users to healthy edges.',
  ],
};

// ---------------------------------------------------------------- Practice & Glossary

const Q = 'f20-object-storage-cdn-101-q';

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${Q}1`,
    kind: 'scenario',
    question: (
      <>
        ClubHub saves each uploaded avatar to {code('/var/uploads')} on whichever of its <b>3</b> stateless app servers handled the upload, behind a load
        balancer. Students report that their avatar shows up only about 1 time in 3, and after one server&apos;s disk was replaced some avatars vanished
        for good. What is the best fix?
      </>
    ),
    options: [
      { id: 'a', text: 'A. Turn on sticky sessions so each student always reaches the server holding their avatar.' },
      { id: 'b', text: "B. Copy every upload to all 3 servers' disks with a nightly sync job." },
      {
        id: 'c',
        text: 'C. Store each avatar in an object-storage bucket under a key, save the key in the user\'s database row, and serve it by URL.',
        correct: true,
      },
      { id: 'd', text: 'D. Store the avatar bytes in a BLOB column of the users table.' },
    ],
    hint: "Who else needs to see a student's avatar, and which server will their request land on?",
    explanation: (
      <>
        Object storage is one durable place every server and every browser can reach by key, and the database row holds just the key (C). Sticky sessions
        (A) only help the uploader: every <em>other</em> student viewing the avatar still lands on a random server, and a dead server still loses the
        files. A nightly sync (B) leaves new avatars missing for up to a day and still loses anything uploaded since the last sync. A {code('BLOB')}{' '}
        column (D) works, but puts megabytes of images into every database backup, replica and query, so the database becomes the bottleneck for serving
        pictures.
      </>
    ),
  },
  {
    id: `${Q}2`,
    kind: 'scenario',
    question:
      "Students upload 500 MB lecture recordings through the app server, which streams them on to the bucket. At peak, 3 uploads at once max out the server's 1 Gbit/s (125 MB/s) network card, page loads slow down, and uploads that drop at 90% restart from zero. What is the best fix?",
    options: [
      { id: 'a', text: 'A. Move to a server with a 10 Gbit/s network card.' },
      {
        id: 'b',
        text: 'B. Have the app sign presigned URLs and let the browser upload straight to the bucket using multipart upload.',
        correct: true,
      },
      { id: 'c', text: 'C. Compress each recording on the app server before forwarding it.' },
      { id: 'd', text: 'D. Put the uploads in a queue so the app server forwards one at a time.' },
    ],
    hint: 'Does the app server need to touch the bytes at all? What should a dropped connection cost?',
    explanation: (
      <>
        With presigned URLs the server only checks the user and signs; the bytes go browser &rarr; bucket, so its network carries 0 MB/s of uploads, and
        multipart (500 &divide; 8 &asymp; 63 parts of 8 MB) means a drop resends one part, not 500 MB (B). A bigger card (A) buys 10&times; headroom but
        the server still carries every byte twice and drops still restart the file. Compressing (C) makes the server receive the full file first and
        burns CPU; recorded video barely shrinks. A queue (D) stops page loads suffering but makes students wait in line and doesn&apos;t fix restarts.
      </>
    ),
  },
  {
    id: `${Q}3`,
    kind: 'scenario',
    question: (
      <>
        ClubHub serves {code('app.js')} through a CDN with {code('Cache-Control: max-age=86400')}. After a deploy, some students still get the old{' '}
        {code('app.js')} for hours, and it breaks against the new API. What is the best fix?
      </>
    ),
    options: [
      { id: 'a', text: 'A. Purge everything at every edge on each deploy.' },
      { id: 'b', text: 'B. Serve app.js with max-age=0, so every request goes back to the origin.' },
      {
        id: 'c',
        text: 'C. Name each build by its content (app.b71c.js) with a one-year max-age, and give the HTML that references it a short TTL.',
        correct: true,
      },
      { id: 'd', text: 'D. Tell students to hard-refresh after each deploy.' },
    ],
    hint: 'Can a cached copy be wrong if the name changes whenever the content does?',
    explanation: (
      <>
        A new fingerprinted name is a new cache key, so every edge and browser fetches it once and the old file is simply no longer referenced; the
        short-lived HTML switches users within a minute (C). A purge (A) takes time to reach every edge, sends them all to the origin at once (a
        stampede, F12), and browsers&apos; own copies aren&apos;t purged at all. {code('max-age=0')} (B) makes every page load a trip to the origin,
        losing the CDN. Hard refresh (D) relies on every user knowing to do it.
      </>
    ),
  },
  {
    id: `${Q}4`,
    kind: 'scenario',
    question:
      'A photo app serves 500 downloads/s of 1 MB images, all day, through a CDN with a 96% edge hit ratio. Origin egress costs $0.09/GB. How much reaches the origin?',
    options: [
      { id: 'a', text: 'A. 480 requests/s and 41,472 GB/day.' },
      { id: 'b', text: 'B. 20 requests/s and 1,728 GB/day (≈ $155.52/day).', correct: true },
      { id: 'c', text: 'C. 20 requests/s and 43,200 GB/day.' },
      { id: 'd', text: 'D. 5 requests/s and 432 GB/day.' },
    ],
    hint: 'Only misses reach the origin. Then requests/s × MB × 86,400 s, and 1,000 MB per GB.',
    explanation: (
      <>
        (1 &minus; 0.96) &times; 500 = 20 misses/s; 20 &times; 1 MB &times; 86,400 = 1,728,000 MB = 1,728 GB/day; &times; $0.09 &asymp; $155.52 (B). A
        counts the hits (0.96 &times; 500 = 480) as if they reached the origin. C has the right rate but uses all 500/s for the bytes: 43,200 GB is the
        no-CDN figure. D uses a 99% hit ratio, not 96%.
      </>
    ),
  },
];

export const DESIGN: { prompt: ReactNode; numbers: ReactNode; walkthrough: ReactNode[]; rubric: string[] } = {
  prompt: (
    <>
      &quot;QuadPics&quot; is a campus photo-sharing app with {b('10,000')} users today and a plan for {b('1,000,000')}. Design where photos live and how
      they are uploaded and served: bucket and key naming, what goes in the database, presigned uploads, which image sizes you store, CDN URLs and
      caching headers, and how edits and deletes work. Compute storage per year and origin egress with and without a CDN at both sizes, and say what
      proxied uploads would cost at 1,000,000 users. Show the arithmetic.
    </>
  ),
  numbers: (
    <>
      1 photo uploaded per user per day. Each photo is stored in 3 sizes: original {b('3 MB')}, feed size (1,080 px) {b('300 KB')}, thumbnail{' '}
      {b('30 KB')}. Each photo gets {b('50')} feed-size views (originals and thumbnails ignored for egress). {b('80%')} of views go to the newest, most
      popular {b('10%')} of photos. Peak = 10&times; the daily average (F08). Origin egress $0.09/GB; CDN delivery $0.02/GB. App-server network card 125
      MB/s. 1 GB = 1,000 MB. All figures indicative.
    </>
  ),
  walkthrough: [
    <>
      {b('Layout.')} One bucket, {code('quadpics-photos')}. Keys {code('p/{photo_id}/orig.jpg')}, {code('p/{photo_id}/w1080.jpg')},{' '}
      {code('p/{photo_id}/t200.jpg')}, where {code('photo_id')} is a Snowflake ID (F16): unique without coordination and never reused. The database row{' '}
      {code('photos(id, owner_id, width, height, bytes, visibility, created_at)')} holds the facts you query; the keys are derived from the id.
    </>,
    <>
      {b('Upload.')} The app checks the login and signs a presigned {code('PUT')} for {code('p/{id}/orig.jpg')} (content type {code('image/jpeg')}, max 10
      MB, valid 10 min). The browser uploads directly, then calls &quot;done&quot;; the app inserts the row. A background worker (F06) checks the file and
      writes the two smaller sizes. Unfinished or orphaned uploads are removed by a lifecycle rule after 7 days.
    </>,
    <>
      {b('Storage per photo.')} 3 MB + 0.3 MB + 0.03 MB = {b('3.33 MB')}. Today: 10,000 &times; 3.33 = 33,300 MB = {b('33.3 GB/day')}; &times; 365 ={' '}
      {b('12,154.5 GB ≈ 12.2 TB/year')}. At 1,000,000 users: {b('3,330 GB/day')}, &times; 365 = {b('1,215 TB ≈ 1.22 PB/year')}. The cloud provider
      handles copies or erasure coding inside its price; self-hosted with 6 + 3 that is 1.82 PB of raw disk vs 3.65 PB with 3 copies.
    </>,
    <>
      {b('Views and egress without a CDN.')} Today: 10,000 &times; 50 = 500,000 views/day &times; 0.3 MB = {b('150 GB/day')}, &asymp;{' '}
      {b('$13.50/day')}. At 1,000,000: 50,000,000 views &times; 0.3 MB = {b('15,000 GB/day')}, &asymp; {b('$1,350/day')}; peak 50,000,000 &divide; 86,400
      &times; 10 &asymp; {b('5,787 views/s')}.
    </>,
    <>
      {b('Hit ratio assumption.')} The hot 10% of photos take 80% of views and fit easily in every edge (at 1M users, 100,000 photos/day &times; 300 KB =
      30 GB). Assume those always hit and about half of the other 20% hit too: {b('80 + 10 = 90%')}.
    </>,
    <>
      {b('With the CDN at 1,000,000.')} Origin: 10% &times; 15,000 = {b('1,500 GB/day')} &asymp; {b('$135/day')}, and &asymp; 579 requests/s at peak
      instead of 5,787. The CDN bills every GB it delivers: 15,000 &times; $0.02 = {b('$300/day')}. Total &asymp; {b('$435/day vs $1,350')}, and far
      users see edge times. Today, at $13.50/day, the CDN is about speed for far-away users, not money.
    </>,
    <>
      {b('Headers and changes.')} Photo URLs {code('https://img.quadpics.example/p/{id}/w1080.jpg')} with{' '}
      {code('Cache-Control: public, max-age=31536000, immutable')}: the bytes at a key never change, so nothing is ever purged. An edit (crop, filter)
      makes a <b>new photo id</b> and a new URL. Feed pages and the API are personal: {code('Cache-Control: private')}, not cached at the edge. Private
      photos are served with short-lived presigned {code('GET')} URLs instead of public CDN URLs.
    </>,
    <>
      {b('Deletes.')} Delete the row first (the photo disappears from every feed at once), then the objects. A public copy can linger at edges until its{' '}
      {code('max-age')}, so for takedowns purge that one URL; it&apos;s rare, so the purge cost is tiny.
    </>,
    <>
      {b('Proxied uploads would cost.')} At 1,000,000: 1,000,000 &divide; 86,400 &asymp; 11.57 uploads/s, &times; 10 = {b('115.7/s')} at peak &times; 3
      MB = 347 MB/s in + 347 MB/s out &asymp; {b('694 MB/s')}, {b('5.6')} app servers&apos; worth of 125 MB/s network cards just to forward bytes.
      Presigned: {b('0')}.
    </>,
  ],
  rubric: [
    'You kept the bytes in a bucket and only the id and facts in the database, and said why not the database or app-server disks.',
    'You used presigned direct uploads (and named multipart or a size limit), with checks after upload and cleanup of orphans.',
    'You computed storage per year at both sizes from photos × sizes × 365, and stated who pays for copies or erasure coding.',
    'You computed origin egress with and without the CDN from (1 − hit ratio) × bytes, stated the hit-ratio assumption, and counted the CDN\'s own delivery charge.',
    'You made public files immutable under versioned keys with a long max-age, kept personal pages off the edge, and had a plan for deletes.',
  ],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'Object storage', def: DEFS.objectStorage },
  { term: 'Bucket', def: DEFS.bucket },
  { term: 'Object key', def: DEFS.objectKey },
  { term: 'Erasure coding', def: DEFS.erasure },
  { term: 'Presigned URL', def: DEFS.presigned },
  { term: 'CDN', def: DEFS.cdn },
  { term: 'Edge location', def: DEFS.edge },
  { term: 'Origin', def: DEFS.origin },
  { term: 'Egress', def: DEFS.egress },
  { term: 'Cache busting', def: DEFS.busting },
];
