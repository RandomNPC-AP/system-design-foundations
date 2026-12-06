import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  engine:
    'The part of a database that decides how data is laid out on disk and in RAM, and how a write and a read actually touch the disk; e.g. a B-tree or an LSM tree.',
  page: 'A fixed-size block (4 KB in this chapter) that a disk and a database read and write as one unit; changing 40 B inside it means writing all 4 KB back.',
  wa: 'Bytes the storage engine writes to disk divided by the bytes the app asked to write; 101× means a 40 B update cost 4,040 B of disk writes.',
  btree:
    'A sorted tree of fixed-size pages, each holding many keys (about 100 here) and pointers to the pages below; a lookup walks from the root to one leaf, and updates rewrite pages in place.',
  split:
    'What a B-tree does when an insert lands on a full page: it moves about half the entries to a new page and adds a pointer to the parent, writing 3 pages instead of 1.',
  lsm: 'Log-structured merge tree: writes go to a sorted table in RAM (plus a log for crash safety), which is written out as immutable sorted files; background merges keep the number of files small.',
  memtable: 'The sorted in-memory table where an LSM tree collects new writes before writing them to disk as one sorted file.',
  sstable:
    'Sorted String Table: an immutable file of entries sorted by key, written in one go when a memtable is flushed or files are merged; never edited in place.',
  bloom:
    'A small bit array per file that answers "definitely not here" or "maybe here" for a key; no false "not here", and a small share of false "maybe" (about 1% with 10 bits per key).',
  compaction:
    'The background job that merges several sorted files into one, keeping only the newest value per key and dropping overwritten values and expired tombstones; it costs disk bandwidth but keeps reads and space in check.',
} as const;

type DefKey = keyof typeof DEFS;

function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const code = (s: string) => <code className="font-mono text-xs">{s}</code>;
const b = (s: ReactNode) => <strong className="font-medium text-zinc-100">{s}</strong>;

export const SUMMARY =
  'Look under the database: why changing 40 bytes can write 4 KB, how a B-tree updates pages in place and splits them when full, and how an LSM tree turns every write into a cheap append and pays later with merges, extra reads and bloom filters.';

export const PREREQS: ReactNode[] = [
  'From F04: an index is a sorted tree of keys, searched like binary search; every INSERT also files an entry into every index.',
  'From F08: the latency ladder. RAM is about 100 ns, a random SSD read about 100 µs, a spinning-disk seek about 10 ms (all indicative).',
  'CS basics: a hash map finds a key in one step but keeps no order; two sorted lists merge into one sorted list in a single pass.',
];

export const TOY_NOTE: ReactNode = (
  <>
    All disk timings, page and entry sizes, level counts and false-positive rates in this chapter are {b('indicative')} toy constants (stated in the Play
    tab), chosen so the arithmetic is easy to check by hand. They reuse F08&apos;s latency ladder. Real engines cache, batch and compress in ways this
    model leaves out.
  </>
);

export const ANALOGY: ReactNode =
  'You keep your friends\' phone numbers. Option 1 is an alphabetised address book: when a number changes you rub it out and rewrite it in place, and when the "S" page is full you split it onto a new page. Option 2 is a pocket diary: you jot every new or changed number on the next free line (fast!), every few weeks you copy just the latest number per friend into a fresh alphabetised booklet and bin the old pages, and finding a number means flipping backwards from today. The analogy breaks down on scale: a database does this for millions of keys a second, and a "page" is a 4 KB block on disk.';

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: 'A disk reads and writes in fixed blocks, and jumping to a random spot costs far more than writing at the end. Keeping data sorted for fast lookups means writing all over the disk; writing only at the end means lookups must search many places.',
  },
  {
    label: 'Fix',
    body: (
      <>
        A <T k="engine">storage engine</T> picks a side. A <T k="btree">B-tree</T> keeps one sorted tree of 4 KB <T k="page">pages</T> and updates them in
        place: one place to look, but each small change rewrites a page. An <T k="lsm">LSM tree</T> buffers writes in RAM, writes them out as sorted files
        in one go, and merges files later: cheap writes, more places to look.
      </>
    ),
  },
  {
    label: 'When not to use it',
    body: "You rarely choose an engine directly. At 10,000 users, PostgreSQL's B-tree (or whatever your database ships with) is fine; change engines only when measured write volume or disk wear says so.",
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
    Toy setup: {b('StepCount')}, a campus fitness app, stores each student&apos;s latest step count. Every entry (key + value + bookkeeping) is {b('40 B')};
    a disk page is {b('4 KB = 4,000 B')} (decimal, as in F08) and holds {b('100')} entries. The LSM memtable holds {b('4')} entries before it is flushed.
    Files are listed newest first.
  </>
);

export const TOY_TABLES: ToyTable[] = [
  {
    title: 'Append-only file + hash map (card 1)',
    head: ['Step', 'Appended to the file', 'At offset', 'Hash map in RAM'],
    rows: [
      ['put ana = 7,000', '40 B', '0', 'ana → 0'],
      ['put ben = 4,000', '40 B', '40', 'ana → 0 · ben → 40'],
      ['put ana = 9,000', '40 B', '80', 'ana → 80 · ben → 40'],
      ['get ana', 'nothing', '80', '1 hash lookup in RAM + 1 disk read at offset 80'],
      ['Disk now', '120 B on disk', 'offset 0 is garbage', '80 B live: 40 B wasted until the file is compacted'],
    ],
  },
  {
    title: 'B-tree pages by size (card 4)',
    note: 'Each page holds 100 entries; depth is the smallest d with 100^d at least the key count. Root and branch pages stay in RAM; only the leaf is read from disk.',
    head: ['Keys', 'Leaf pages', 'Branch + root pages', 'Levels', 'RAM for branch + root', 'Disk reads per lookup'],
    rows: [
      ['10,000', '100', '1 (root only)', '2', '4 KB', '1'],
      ['1,000,000', '10,000', '100 + 1 = 101', '3', '404 KB', '1'],
      ['100,000,000', '1,000,000', '10,000 + 100 + 1 = 10,101', '4', '40.4 MB', '1'],
    ],
  },
  {
    title: 'B-tree page splits (card 5)',
    note: 'The split row: a full leaf of 100 receives the 101st entry. The fill rows: 10,000 inserts. The 70% fill for random keys is indicative.',
    head: ['Case', 'What happens', 'Page writes / pages used'],
    rows: [
      ['Update ben in place', 'read the leaf, change 40 B, write the whole leaf back', '1 page write (4,000 B)'],
      ['101st entry hits a full leaf', 'leaf splits into 50 + 51; parent gets one more pointer', '3 page writes'],
      ['10,000 time-ordered keys (Snowflake ids)', 'always land on the rightmost leaf; each fills to 100', '100 full pages'],
      ['10,000 random keys (UUIDs)', 'land anywhere; pages end about 70% full on average', '10,000 ÷ 70 ≈ 143 pages'],
    ],
  },
  {
    title: 'LSM tree toy state before the write',
    head: ['Where', 'Entries (sorted by key)'],
    rows: [
      ['Memtable (RAM)', 'ben 6,000 · dev 9,500 · fay 4,100 (3 of 4 slots)'],
      ['SST-2 (disk, newer)', 'ana 7,000 · chen 6,100 · eli ✝ (tombstone: account deleted) · fay 3,300'],
      ['SST-1 (disk, oldest)', 'ana 5,200 · ben 4,000 · dev 8,800 · eli 1,900'],
    ],
  },
  {
    title: 'After put(ana, 9,000): flush, then compaction (steps 3 and 5)',
    note: 'The memtable became SST-3 (4 × 40 = 160 B). Merging 4 + 4 + 4 = 12 entries keeps the newest value per key: 5 entries. Disk use: 480 B before, 200 B after: space amplification 480 ÷ 200 = 2.4×.',
    head: ['Key', 'SST-1 (oldest)', 'SST-2', 'SST-3 (newest)', 'Merged file'],
    rows: [
      ['ana', '5,200', '7,000', '9,000', '9,000'],
      ['ben', '4,000', '—', '6,000', '6,000'],
      ['chen', '—', '6,100', '—', '6,100'],
      ['dev', '8,800', '—', '9,500', '9,500'],
      ['eli', '1,900', '✝ tombstone', '—', 'dropped (value and tombstone)'],
      ['fay', '—', '3,300', '4,100', '4,100'],
    ],
  },
  {
    title: 'Bloom filters on a read (card 7)',
    note: 'Reading chen in the toy state (top) and a point lookup at 1M keys in 4 files, 10 bits per key (bottom).',
    head: ['Case', 'File checked', 'Filter says', 'Disk page reads'],
    rows: [
      ['Read chen', 'Memtable', 'not in RAM table', '0'],
      ['Read chen', 'SST-3', 'definitely not here', '0'],
      ['Read chen', 'SST-2', 'maybe', '1 (found: 6,100)'],
      ['1M keys, 4 files, no filters', 'all 4, newest first', '—', 'up to 4'],
      ['1M keys, 4 files, 10 bits per key', '3 newer files say "maybe" 1% of the time', 'oldest file holds the key', '1 + 0.01 × 3 = 1.03'],
      ['Range read, filters on', 'all 4 files', 'a filter answers one exact key only', '4'],
    ],
  },
];

export const TRACE_TITLE = 'Toy setup: the LSM toy state above. Ana\'s phone sends put(ana, 9,000), then someone reads chen.';

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Append to log',
    detail: (
      <>
        The engine appends {code('ana = 9,000')} ({b('40 B')}) to the end of the write-ahead log file: one sequential write, about {b('0.1 µs')} at 400
        MB/s. If the machine crashes, this log rebuilds the memtable (durability is F18&apos;s topic).
      </>
    ),
  },
  {
    label: 'Insert in memtable',
    detail: (
      <>
        The entry goes into the sorted <T k="memtable">memtable</T> in RAM: ana 9,000 · ben 6,000 · dev 9,500 · fay 4,100. That is {b('4 of 4')} slots: full.
        No disk page was touched.
      </>
    ),
  },
  {
    label: 'Flush to a file',
    detail: (
      <>
        The full memtable is written as a new sorted file {b('SST-3')} (an <T k="sstable">SSTable</T>): 4 × 40 = {b('160 B')} in one sequential write. The
        memtable empties; the log entries it covered can be deleted.
      </>
    ),
  },
  {
    label: 'Read chen',
    detail: (
      <>
        Memtable: no. SST-3&apos;s <T k="bloom">bloom filter</T>: &quot;definitely not here&quot;, skip. SST-2&apos;s filter: &quot;maybe&quot; → read 1
        page → {b('chen = 6,100')}. {b('1')} disk read; without filters it would be {b('2')} (SST-3, then SST-2).
      </>
    ),
  },
  {
    label: 'Compact',
    detail: (
      <>
        <T k="compaction">Compaction</T>: SST-1 + SST-2 + SST-3 = {b('12')} entries merge into one file of {b('5')}: newest value per key wins (ana 9,000, ben
        6,000, chen 6,100, dev 9,500, fay 4,100); eli&apos;s old value and its tombstone are both dropped. Disk use: 480 B → {b('200 B')}.
      </>
    ),
  },
];

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: '1. The simplest storage engine: append + hash map',
    definition: (
      <>
        A <T k="engine">storage engine</T> is the layer under the database that decides how bytes sit on disk. The simplest one appends every write to the
        end of one file (an append-only file, the same idea as F14&apos;s log, on one disk) and keeps a hash map in RAM of key → offset (byte position in the
        file). This is how Bitcask works.
      </>
    ),
    example: (
      <>
        Writes: ana (40 B) at offset 0, ben at 40, ana again at 80. Hash map: {code('{ana → 80, ben → 40}')}. {code('get(ana)')}: one hash lookup in RAM,
        then {b('1')} disk read at offset 80. The 40 B at offset 0 is now garbage: 120 B on disk for 80 B of live data.
      </>
    ),
    gotcha:
      'The file only grows, so a background job must copy the live entries into a fresh file and delete the old one (the first taste of compaction). Every key must fit in RAM, and a hash map has no order, so "all keys from ana to chen" means reading everything.',
  },
  {
    title: '2. Sequential vs random writes',
    definition: (
      <>
        A sequential write adds bytes right after the last ones; a random write jumps to some other spot first. Disks are much faster at the first. Toy
        constants (indicative, from F08&apos;s ladder): one 4 KB page at a random spot costs {b('100 µs')}; sequential writing runs at {b('400 MB/s')}, so 4
        KB in order costs {b('10 µs')}.
      </>
    ),
    example: (
      <>
        1,000 updates of 40 B. Appended: 1,000 × 40 B = 40,000 B in order = {b('100 µs')}. In place in 1,000 different pages: 1,000 × 100 µs = {b('100 ms')},
        1,000× longer. On a spinning disk (10 ms seek) the in-place version takes {b('10 s')}.
      </>
    ),
    gotcha:
      "SSDs shrank the gap; they didn't close it. And an SSD wears out by bytes written, so a design that writes 4 KB to change 40 B also wears the drive 100× faster.",
  },
  {
    title: '3. Pages and write amplification',
    definition: (
      <>
        Disks and databases read and write whole <T k="page">pages</T> (4 KB here), never single bytes. <T k="wa">Write amplification</T> = bytes written to
        disk ÷ bytes the app wrote. Same idea as F13&apos;s &quot;one post becomes many writes&quot;, measured in bytes on one disk.
      </>
    ),
    example: (
      <>
        Change ben&apos;s 40 B in place: 40 B to the log + the whole 4,000 B page = {b('4,040 B')} for 40 B → (4,000 + 40) ÷ 40 = {b('101×')}. At 1,000
        updates/s that is 4.04 MB/s of disk writes for 40 KB/s of real changes.
      </>
    ),
    gotcha:
      'Small entries make it worse: a 400 B entry in the same page is "only" 11×. Real B-trees soften this by keeping hot pages in RAM and writing them back once after several changes; the toy assumes every update hits a different page.',
  },
  {
    title: '4. B-tree: a sorted tree of pages',
    definition: (
      <>
        A <T k="btree">B-tree</T> is F04&apos;s index laid out on disk: each page holds up to {b('100')} entries (the branching factor), branch pages point to
        pages below, and leaf pages hold the data. Depth = ceil(log₁₀₀ keys). Databases keep the root and branch pages in RAM, so a lookup costs {b('1')} disk
        read: the leaf.
      </>
    ),
    example: (
      <>
        1,000,000 keys: 10,000 leaves (100 each), 100 branch pages above them, 1 root → {b('3')} levels. RAM for root + branches: 101 pages × 4 KB ={' '}
        {b('404 KB')}. 100,000,000 keys: 4 levels, 10,101 cached pages = {b('40.4 MB')}. Updating ben = read his leaf (100 µs) + write it back (100 µs) ={' '}
        {b('200 µs')}, plus 40 B to the log.
      </>
    ),
    gotcha:
      'Rewriting a page in place is dangerous: a crash halfway leaves a torn page. So B-trees also write a write-ahead log first (F18) and replay it after a crash; every change is written twice.',
  },
  {
    title: '5. Page splits',
    definition: (
      <>
        When an insert lands on a full leaf, the B-tree does a <T k="split">page split</T>: about half the entries move to a new page and the parent gets one
        more pointer. Three page writes instead of one, and the parent can fill and split too.
      </>
    ),
    example: (
      <>
        A leaf holds 100; the 101st entry splits it into 50 + 51 and updates the parent: {b('3')} page writes. Time-ordered keys (F16&apos;s Snowflake ids)
        always land on the rightmost leaf, so it fills to 100 and the next key starts a fresh page: 10,000 inserts → {b('100')} full pages. Random UUIDs land
        anywhere, leaving pages between half and completely full, about {b('70%')} on average (indicative) → 10,000 ÷ 70 ≈ {b('143')} pages.
      </>
    ),
    gotcha:
      'Half-empty pages cost twice: more disk and more pages to cache. This is why F16 said time-ordered ids are index-friendly: they also split only at the end.',
  },
  {
    title: '6. LSM tree: memtable, then sorted files',
    definition: (
      <>
        An <T k="lsm">LSM tree</T> writes in two stages. Each write goes to the log (for crashes) and into a <T k="memtable">memtable</T>, a sorted table in
        RAM. When the memtable is full it is flushed (written out to disk) as an <T k="sstable">SSTable</T>, a sorted file that is never edited again.
      </>
    ),
    example: (
      <>
        Memtable of 4 entries × 40 B: every 4th write flushes a {b('160 B')} file in one sequential write (StepTrace step 3). Per write: 40 B log + 40 B in the
        flushed file, all sequential: no random page write at all.
      </>
    ),
    gotcha:
      "An overwrite or a delete doesn't touch the old file; it just adds a newer entry (a delete adds a tombstone, as in F11). Old versions pile up on disk until compaction (card 8).",
  },
  {
    title: '7. Reading an LSM tree and bloom filters',
    definition: (
      <>
        A read checks the memtable, then each file from newest to oldest, and stops at the first match: the newest value wins. To skip files, each file keeps
        a <T k="bloom">bloom filter</T> in RAM that answers &quot;definitely not here&quot; or &quot;maybe here&quot; (a wrong &quot;maybe&quot; is a false
        positive). Pages read per lookup is the read amplification.
      </>
    ),
    example: (
      <>
        1M keys sit in 4 files and most keys live in the oldest, biggest one. Without filters: up to {b('4')} page reads. With filters at 10 bits per key: the
        3 newer files say &quot;maybe&quot; only 1% of the time → 1 + 0.01 × 3 = {b('1.03')} reads. RAM cost: 1,000,000 × 10 bits = {b('1.25 MB')}.
      </>
    ),
    gotcha:
      'A bloom filter answers "is this exact key here?", so it can\'t help a range read ("ben\'s last 7 days"): any file might hold part of the range, so all 4 must be read. A B-tree reads that range from 1 leaf.',
  },
  {
    title: '8. Compaction and the three amplifications',
    definition: (
      <>
        <T k="compaction">Compaction</T> merges sorted files (like merging sorted lists) into one, keeping only the newest value per key and dropping
        overwritten values and tombstones. With several levels (each level a bigger, older layer of files), each entry is rewritten once per level it passes
        through.
      </>
    ),
    example: (
      <>
        StepTrace step 5: 12 entries → 5. Before compaction, disk held 480 B for 200 B of live data: space amplification (disk used ÷ live data) {b('2.4×')}.
        Ana&apos;s 40 B was written to the log, to SST-3, then into the merged file: 120 B → write amplification {b('3×')} = 2 + 1 level. With 3 levels it
        is 2 + 3 = {b('5×')}, still far below the B-tree&apos;s {b('101×')}.
      </>
    ),
    gotcha:
      'Compaction is deferred work, not free work: it reads and rewrites files in the background using the same disk. If writes arrive faster than compaction can merge, files pile up and every read checks more of them (M13 covers the stalls).',
  },
];

export const MYTHS: { myth: string; truth: ReactNode }[] = [
  {
    myth: 'Updating a 40-byte value writes 40 bytes to disk.',
    truth: (
      <>
        A B-tree rewrites the whole 4 KB page plus a log entry: {b('4,040 B, 101×')}. An LSM tree writes it 2 + (levels) times over its life: {b('5×')} with
        3 levels.
      </>
    ),
  },
  {
    myth: 'A delete makes the data file smaller.',
    truth: (
      <>
        In an LSM tree a delete <em>adds</em> a 40 B tombstone; the space comes back only when compaction merges the files. Right after deleting a million
        rows, disk use goes up.
      </>
    ),
  },
  {
    myth: 'LSM trees are simply faster than B-trees.',
    truth: (
      <>
        Their writes are cheaper ({b('0.8 µs')} vs {b('200 µs')} in the sandbox), but a range read checks every file ({b('4')} pages vs {b('1')}), and
        compaction keeps using the disk in the background. Read-heavy apps with range reads do better on a B-tree.
      </>
    ),
  },
  {
    myth: 'On an SSD, random writes cost the same as sequential ones.',
    truth: (
      <>
        In the toy a random 4 KB page costs {b('100 µs')} and 4 KB in order {b('10 µs')}, and SSDs wear out by bytes written, so 101× write amplification
        also means about 101× the wear.
      </>
    ),
  },
];

/* ---------- Play ---------- */

export const CONCEPT =
  'Pick the engine, how much of the workload is writes, how many keys are stored, and (for the LSM tree) whether bloom filters are on. The sandbox shows how a lookup travels, how many pages each read touches, how many bytes each write really costs, and how busy one disk is at a fixed 6,000 operations per second.';

export const IDEA: ReactNode =
  'a B-tree pays on every write (a random 4 KB page for 40 B) to keep reads at one page; an LSM tree writes cheaply in order and pays on reads (more files to check) and in the background (compaction).';

export const WORKLOAD: ReactNode[] = [
  <>
    {b('Load:')} 6,000 operations/s against one disk (SSD). Writes are updates to keys spread evenly over all keys, so no two updates share a page before it
    is written back.
  </>,
  <>
    {b('Reads:')} half are point lookups (one key), half are short range reads (10 neighbouring keys, which sit in one B-tree leaf). The key looked up lives
    in the oldest, biggest LSM file (where most data is).
  </>,
  <>
    {b('Entries and pages:')} each entry 40 B; a page is 4,000 B and holds 100 entries; B-tree branching factor 100.
  </>,
  <>
    {b('Disk:')} a random 4 KB page read or write costs 100 µs (F08); sequential reading or writing runs at 400 MB/s (0.0025 µs per byte).
  </>,
  <>
    {b('B-tree:')} root and branch pages stay in RAM; every leaf access is a disk read. An update = read the leaf + write the leaf + 40 B to the log.
  </>,
  <>
    {b('LSM tree:')} each level is 10× the one above and level 1 holds 10,000 keys, so levels L = 1 + log₁₀(keys ÷ 10,000). Files to check F = L + 1 (one
    recent, not-yet-merged file plus one per level). Each write is written to the log, flushed once and rewritten once per level (written L + 2 times); each
    merge also reads what it rewrites. Bloom filters use 10 bits per key: a 1% false &quot;maybe&quot;.
  </>,
];

export const WORKLOAD_NOTE = 'All figures indicative. Default state: B-tree, 50% writes, 1M keys, bloom filters on.';

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'Sensor firehose on a B-tree', input: { engine: 'btree', writesPct: 90, keys: 1_000_000, bloom: true } },
  { name: 'Same firehose on an LSM tree', input: { engine: 'lsm', writesPct: 90, keys: 1_000_000, bloom: true } },
  { name: 'Read-heavy, no bloom filters', input: { engine: 'lsm', writesPct: 10, keys: 1_000_000, bloom: false } },
];

export const PRESET_TABLES: { name: string; rows: [string, string, string][] }[] = [
  {
    name: 'Sensor firehose on a B-tree (B-tree / 90% / 1M / filters on, unused)',
    rows: [
      ['Lookup path', 'ceil(log₁₀₀ 1,000,000) = 3', '3 levels · 101 pages (404 KB) in RAM · 1 disk read'],
      ['Pages per lookup', 'leaf only', 'point 1 · range 1 (100 µs)'],
      ['Write path', '2 × 100 + 40 × 0.0025', '2 random page I/Os + 40 B log = 200.1 µs'],
      ['Write amplification', '4,040 ÷ 40 = 101; 6,000 × 0.9 × 101 × 40 = 21,816,000 B/s', '101× · 21.8 MB/s (bad)'],
      ['Disk time per op', '0.9 × 200.1 + 0.1 × 100 = 180.09 + 10', '190.1 µs'],
      ['Disk busy', '6,000 × 190.09 ÷ 10⁶ = 1.1405; 10⁶ ÷ 190.09 = 5,260.7', '114.1% needed · this disk maxes out at 5,260 ops/s (saturated)'],
    ],
  },
  {
    name: 'Same firehose on an LSM tree (LSM / 90% / 1M / filters on)',
    rows: [
      ['Lookup path', 'L = 3, F = 4', 'memtable + 4 files · filters 1.25 MB in RAM'],
      ['Pages per lookup', 'point 1 + 0.01 × 3 = 1.03; range 4; average (1.03 + 4) ÷ 2 = 2.515', 'point 1.03 · range 4 (251.5 µs) (warn)'],
      ['Write path', 'seqB = (2 + 6) × 40 = 320 B; 320 × 0.0025', '0 random · 320 B sequential = 0.80 µs'],
      ['Write amplification', '2 + 3 = 5; 6,000 × 0.9 × 5 × 40 = 1,080,000 B/s', '5× · 1.08 MB/s (ok)'],
      ['Disk time per op', '0.9 × 0.8 + 0.1 × 251.5 = 0.72 + 25.15', '25.9 µs'],
      ['Disk busy', '6,000 × 25.87 ÷ 10⁶ = 0.1552; 10⁶ ÷ 25.87 = 38,654.8', '15.5% · max 38,654 ops/s (ok)'],
    ],
  },
  {
    name: 'Read-heavy, no bloom filters (LSM / 10% / 1M / filters off)',
    rows: [
      ['Lookup path', 'L = 3, F = 4, no filters', 'memtable + 4 files · no filters'],
      ['Pages per lookup', 'point 4, range 4, average 4', 'point 4 · range 4 (400 µs) (bad)'],
      ['Write path', 'as the LSM firehose', '0 random · 320 B sequential = 0.80 µs'],
      ['Write amplification', '6,000 × 0.1 × 5 × 40 = 120,000 B/s', '5× · 0.12 MB/s'],
      ['Disk time per op', '0.1 × 0.8 + 0.9 × 400 = 0.08 + 360', '360.1 µs'],
      ['Disk busy', '6,000 × 360.08 ÷ 10⁶ = 2.1605; 10⁶ ÷ 360.08 = 2,777.2', '216.0% needed · this disk maxes out at 2,777 ops/s (saturated)'],
    ],
  },
];

export const DEFAULT_NOTE =
  'Default state (no preset): B-tree, 50%, 1M, filters on: write amplification 101× · 12.1 MB/s (6,000 × 0.5 × 4,040), disk time 0.5 × 200.1 + 0.5 × 100 = 150.1 µs (150.05), busy 6,000 × 150.05 ÷ 10⁶ = 90.0% · max 6,664 ops/s (warn).';

export const MISSIONS: ReactNode[] = [
  <>
    Load {b('Sensor firehose on a B-tree')}: the disk needs {b('114.1%')} and write amplification is {b('101×')}. Switch Engine to <em>LSM tree</em>:{' '}
    {b('15.5%')} and {b('5×')}, from 21.8 MB/s down to 1.08 MB/s written. Now slide Writes down to 40%: the LSM tree needs {b('90.7%')}; switch back to{' '}
    <em>B-tree</em>: {b('84.0%')}. Below roughly 45% writes the B-tree wins.
  </>,
  <>
    Load {b('Read-heavy, no bloom filters')}: {b('216.0%')}, every lookup reads 4 pages. Turn Bloom filters on: point lookups drop to {b('1.03')} pages, but
    range reads still read {b('4')}, so the disk still needs {b('135.9%')} (saturated). Switch to <em>B-tree</em>: {b('66.0%')}, every read is 1 page.
  </>,
  <>
    Load {b('Same firehose on an LSM tree')}, then set Keys to <em>100M</em>: files to check go from {b('4 to 6')}, write amplification from {b('5× to 7×')},
    and busy from {b('15.5% to 21.8%')}. Switch to <em>B-tree</em>: depth goes 3 → {b('4')} but each lookup is still {b('1')} disk read (RAM for branch
    pages grows from 404 KB to {b('40.4 MB')}), and busy stays {b('114.1%')}: the B-tree&apos;s problem is the write, not the size.
  </>,
];

export const MISSION_ARITHMETIC =
  'Mission 1: LSM at 40%: t = 0.4 × 0.8 + 0.6 × 251.5 = 0.32 + 150.9 = 151.22 → 90.73%. B-tree at 40%: 0.4 × 200.1 + 0.6 × 100 = 80.04 + 60 = 140.04 → 84.02% (max 7,140). At 50%: B-tree 150.05 vs LSM 0.4 + 125.75 = 126.15, so the crossover lies between 40% and 50% (exactly 151.5 ÷ 350.8 = 43.2%). Mission 2: bloom on: rdPages = (1.03 + 4) ÷ 2 = 2.515; t = 0.08 + 0.9 × 251.5 = 226.43 → 135.86% (max 4,416). B-tree at 10%: 0.1 × 200.1 + 0.9 × 100 = 110.01 → 66.01% (max 9,090). Mission 3: 100M: L = 5, F = 6, seqB = 12 × 40 = 480 B → 1.2 µs; point 1 + 0.01 × 5 = 1.05; rdPages (1.05 + 6) ÷ 2 = 3.525 → 352.5 µs; t = 1.08 + 35.25 = 36.33 → 21.80% (max 27,525); write amplification 7 → 1.51 MB/s. B-tree at 100M: depth 4, branch pages 1 + 100 + 10,000 = 10,101 × 4 KB = 40.4 MB; t unchanged at 190.09.';

/* ---------- Compare & Bridge ---------- */

export const RULE_OF_THUMB: string[] = [
  'Write-heavy, append-mostly data (events, sensor readings, messages, logs) → LSM tree; read-heavy apps with range reads and in-place updates (orders, accounts, the usual SQL app) → B-tree.',
  'Estimate disk writes as app bytes × write amplification (B-tree ≈ page ÷ entry; LSM ≈ 2 + levels) and reads as pages per lookup before you pick disks; neither engine is free on both.',
  'Help each engine where it is weak: time-ordered keys so B-tree inserts land at the end, bloom filters and enough compaction bandwidth for an LSM tree.',
];

export const TOOLS_NOTE = 'Indicative; from memory, not verified against sources.';

export const TOOLS: { tool: string; kind: ReactNode; good: ReactNode; watch: ReactNode }[] = [
  {
    tool: 'PostgreSQL / MySQL InnoDB (oss)',
    kind: 'Relational databases whose indexes (and InnoDB\'s tables) are B-trees of 8 KB / 16 KB pages, with a write-ahead log',
    good: 'Point and range reads in about one page each; mature transactions and SQL',
    watch: 'Small updates rewrite whole pages; random-key inserts split pages all over (F16); heavy write loads need fast disks',
  },
  {
    tool: 'SQLite (oss)',
    kind: 'Embedded single-file database; tables and indexes are B-trees',
    good: 'Phones, desktop apps, small sites; reads are very fast',
    watch: 'One writer at a time; write-heavy event streams outgrow it',
  },
  {
    tool: 'RocksDB / LevelDB (oss)',
    kind: 'Embedded LSM-tree key-value engines (RocksDB is a fork of LevelDB) used inside other databases',
    good: 'Very high write rates, good compression, bloom filters per file',
    watch: 'Many tuning knobs; compaction competes with your traffic for disk; range reads touch many files',
  },
  {
    tool: 'Apache Cassandra / ScyllaDB (oss)',
    kind: 'Distributed wide-column stores (F05, F11) with an LSM tree on each node',
    good: 'Write-heavy time-ordered data such as events and messages',
    watch: 'Deletes are tombstones that slow reads until compaction (F11, F13); reads of many versions cost more',
  },
  {
    tool: 'MongoDB WiredTiger (oss)',
    kind: "MongoDB's default storage engine: B-tree pages with compression",
    good: 'General document workloads with mixed reads and writes',
    watch: 'Its LSM mode is rarely used; write-heavy loads behave like other B-trees',
  },
  {
    tool: 'Bitcask (Riak) (oss)',
    kind: 'Append-only files plus an in-memory hash map of key → offset (card 1)',
    good: 'One disk read per lookup, very fast writes',
    watch: 'Every key must fit in RAM; no range queries; needs periodic merging of old files',
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-13-storage-engines',
  translations: [
    { intuition: '"Rub out and rewrite the number on its page"', mastery: 'In-place B-tree update; dirty pages in the buffer pool, written back at checkpoints' },
    { intuition: '"Jot it on the next line of the diary first"', mastery: 'Write-ahead log (WAL) append; fsync policy and group commit' },
    { intuition: '"Copy the latest number per friend into a fresh booklet"', mastery: 'Compaction (leveled vs size-tiered); compaction debt' },
    { intuition: '"Changing 40 B costs a 4 KB page"', mastery: 'Write amplification, with full-page images doubling it after each checkpoint' },
    {
      intuition: '"Flip back through every booklet unless a sticker says \'not here\'"',
      mastery: 'Read amplification; per-file bloom filters (bits per key → false-positive rate)',
    },
    {
      intuition: '"Old pages and crossed-out numbers still take shelf space"',
      mastery: 'Space amplification; the RUM trade-off between read, update and memory costs',
    },
  ],
  changes: [
    'Compaction becomes a capacity-planning line item: if merges fall behind the write rate, files pile up, reads slow down and the engine deliberately stalls writes.',
    'Durability is tuned: how often the log is flushed to disk (every commit, grouped, or async) trades commit latency against how many acknowledged writes a crash can lose.',
    'The three amplifications are measured per workload, not assumed: hot pages amortise B-tree writes, compaction style trades write vs read vs space cost, and SSD wear (bytes written per day) becomes a budget.',
  ],
};

/* ---------- Practice ---------- */

const Q = 'f22-storage-engines-101-q';

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${Q}1`,
    kind: 'scenario',
    question:
      'A campus door-sensor system records 20,000 "door opened" events per second, each about 40 B. Events are never changed; a few times a day a security officer reads one door\'s events for the last hour. Which storage engine fits best?',
    options: [
      { id: 'a', text: 'A. A B-tree, because it keeps every lookup at one page.' },
      {
        id: 'b',
        text: 'B. An LSM tree, because it turns every event into a cheap sequential append and the rare reads can afford a few files.',
        correct: true,
      },
      { id: 'c', text: 'C. An in-memory hash map with no disk at all, because it is fastest.' },
      { id: 'd', text: 'D. A B-tree keyed by random UUIDs, so writes spread evenly across the disk.' },
    ],
    hint: 'Compare 20,000 writes/s × the cost of one write on each engine (200 µs vs about 1 µs in the sandbox).',
    explanation:
      "Almost all the work is writes, and an LSM tree writes them sequentially: about 20,000 × 1 µs = 20 ms of disk time per second, while reads are rare (B). A B-tree updating pages in place needs 2 random page I/Os per insert: 20,000 × 200 µs = 4 s of disk time per second, four disks' worth (A); its one-page reads don't matter when there are almost no reads. A RAM-only hash map (C) loses everything on a restart and runs out of memory: 20,000 × 40 B × 86,400 = 69 GB a day. Random UUID keys (D) make a B-tree worse: inserts split pages all over and leave them about 70% full.",
  },
  {
    id: `${Q}2`,
    kind: 'scenario',
    question:
      'A step-counter service on PostgreSQL updates 1,000 rows per second, each change about 40 B. The SSD\'s dashboard shows about 4 MB/s of writes, and a teammate says "the database must be broken; we only change 40 KB/s". What explains it?',
    options: [
      { id: 'a', text: 'A. PostgreSQL compresses badly, so each row grows to 4 KB.' },
      {
        id: 'b',
        text: 'B. Each update rewrites the whole 4 KB page (plus a log entry), so write amplification is about 100×: 1,000 × 4,040 B ≈ 4 MB/s.',
        correct: true,
      },
      { id: 'c', text: 'C. The SSD reports reads and writes together, so half the 4 MB/s is reads.' },
      { id: 'd', text: 'D. Each update is written to all 3 replicas, which triples the bytes.' },
    ],
    hint: 'What is the smallest unit a B-tree writes back to disk?',
    explanation:
      "A B-tree changes a row inside a page and writes the page back: 4,000 B + 40 B of log for 40 B of change, about 101× (B); 1,000/s × 4,040 B = 4.04 MB/s matches the dashboard. Nothing is broken and no row grew (A). The figure is labelled writes (C), and halving it still leaves 50×. Replicas (D) live on other machines' disks (F09), and 3× would give 120 KB/s, not 4 MB/s.",
  },
  {
    id: `${Q}3`,
    kind: 'scenario',
    question:
      'An LSM-based store holds 1M keys in 4 files. Bloom filters are on. Point lookups read about 1 page, but "this user\'s last 20 events" (a range read) reads about 4 pages and is the app\'s slowest query. A teammate suggests more bits per key in the bloom filters. What do you say?',
    options: [
      { id: 'a', text: 'A. Yes: 20 bits per key drops false positives to almost zero, so range reads become 1 page.' },
      {
        id: 'b',
        text: 'B. No: bloom filters answer "is this exact key here?", so they can\'t skip files for a range; fewer files (compaction) or a B-tree for this query would help.',
        correct: true,
      },
      { id: 'c', text: 'C. No: turn bloom filters off; they slow range reads by adding a RAM check per file.' },
      { id: 'd', text: 'D. Yes: bloom filters hold the values, so a bigger filter serves the range from RAM.' },
    ],
    hint: 'What question does a bloom filter answer, and what does a range read ask?',
    explanation:
      'A range read asks "which keys between X and Y does this file have?", and a bloom filter only says "definitely not / maybe" for one exact key, so every file that might overlap the range must be read: 4 pages (B). Fewer, merged files cut that number, and a B-tree reads a short range from 1 leaf. Bigger filters (A) only make point lookups\' 1.03 closer to 1.00. Filters cost a RAM check per file, microseconds at most (C); turning them off would push point lookups from 1.03 to 4 pages. Filters hold bits, not values (D).',
  },
  {
    id: `${Q}4`,
    kind: 'scenario',
    question:
      'A team deletes 10 million old rows (40 B each) from a Cassandra table, which uses an LSM tree. An hour later, disk usage has gone up by about 400 MB, and reads over that range got slower. Why?',
    options: [
      { id: 'a', text: 'A. The delete failed and was retried, writing every row twice.' },
      {
        id: 'b',
        text: 'B. Each delete wrote a tombstone (10,000,000 × 40 B = 400 MB); the old values and the tombstones stay until compaction merges the files, and reads must skip over them meanwhile.',
        correct: true,
      },
      { id: 'c', text: 'C. Cassandra copies deleted rows to a recycle bin for 30 days.' },
      { id: 'd', text: 'D. Deletes in an LSM tree rewrite every file immediately, so the disk briefly holds two copies.' },
    ],
    hint: 'In an LSM tree, can a delete change a file that has already been written?',
    explanation:
      "Files are never edited, so a delete adds a newer entry, a tombstone (F11), on top of the old value: 10,000,000 × 40 B = 400 MB more (B). Space comes back only when compaction merges the files and drops both; until then range reads read and discard the tombstones. A retry (A) would add tombstones too, but nothing suggests one, and it doesn't explain why a successful delete grows the disk. There is no recycle bin (C); F11's grace period is about replicas, not a bin. D describes the opposite of how an LSM tree works: nothing is rewritten at delete time.",
  },
];

export const DESIGN: { prompt: ReactNode; numbers: ReactNode; walkthrough: ReactNode[]; rubric: string[] } = {
  prompt: (
    <>
      &quot;StepCount&quot; is a campus fitness-tracker app with {b('10,000')} users today and a plan for {b('1,000,000')}. Each phone uploads a step-count
      event every 15 minutes, and users open a &quot;last 7 days&quot; chart. Choose B-tree or LSM tree for the events table at both sizes: compute writes
      per second at peak, bytes written to disk per day with write amplification, and the cost of one chart read, and say when the other choice would win.
      Show the arithmetic.
    </>
  ),
  numbers: (
    <>
      {b('100')} events per user per day (about one per 15 minutes; 96 rounded), each {b('40 B')}, keyed by (user_id, time). Each user opens the chart{' '}
      {b('5')} times a day; one chart = 7 × 100 = {b('700')} events = 28,000 B = {b('7')} pages. Peak = 10× the daily average (F08). Keep {b('90 days')}.
      Sandbox disk: random page 100 µs, sequential 400 MB/s, 4 KB pages, B-tree write = 2 random page I/Os, write amplification 101× (B-tree) and 2 + L (LSM)
      with L = 1 + ceil(log₁₀(keys ÷ 10,000)). All figures indicative.
    </>
  ),
  walkthrough: [
    <>
      {b('Writes.')} 10,000 users: 10,000 × 100 = 1,000,000 events/day ÷ 86,400 = 11.57/s, peak ≈ {b('116/s')}. 1,000,000 users: 100,000,000/day ÷ 86,400 =
      1,157.4/s, peak ≈ {b('11,574/s')}. App bytes: 40 MB/day today, {b('4 GB/day')} at 1M users.
    </>,
    <>
      {b('Reads.')} 10,000 × 5 = 50,000 charts/day → 0.58/s, peak ≈ {b('5.8/s')}. At 1M: 5,000,000/day → 57.9/s, peak ≈ {b('579/s')}. Writes outnumber
      reads 20 to 1: a write-heavy table.
    </>,
    <>
      {b('Today, B-tree (PostgreSQL).')} Disk time: 116 × 200.1 µs = 23 ms per second ({b('2.3%')} of a disk) for writes; 5.8 × 7 pages × 100 µs = 4 ms (
      {b('0.4%')}) for reads. Disk writes: 1,000,000 × 4,040 B = {b('4.04 GB/day')}, fine for any SSD. Choose the database you already run; an LSM store
      would be one more system for no gain.
    </>,
    <>
      {b('At 1M users, B-tree.')} Writes: 11,574 × 200.1 µs = {b('2.32 s')} of disk time per second (232%), plus reads 579 × 7 × 100 µs = 0.41 s:{' '}
      {b('272%')}, three disks or shards just for this table. Disk writes: 100,000,000 × 4,040 B = {b('404 GB/day')} of SSD wear. Each insert lands on a
      different user&apos;s leaf (the key starts with user_id), so pages are scattered and split all over.
    </>,
    <>
      {b('At 1M users, LSM tree.')} 90 days = 9,000,000,000 keys → L = 1 + ceil(log₁₀ 900,000) = 1 + 6 = {b('7')} levels, F = {b('8')} files, write
      amplification 2 + 7 = {b('9×')}. Per write (2 + 14) × 40 = 640 B sequential = 1.6 µs → 11,574 × 1.6 µs = {b('19 ms')} per second (1.9%). Disk writes:
      100,000,000 × 9 × 40 B = {b('36 GB/day')}, 11× less than the B-tree.
    </>,
    <>
      {b('The chart read on the LSM tree.')} A range read can&apos;t use bloom filters: 7 data pages plus 1 page in each of the 8 files to find where the
      range starts ≈ {b('15')} pages vs the B-tree&apos;s {b('7')}. 579 × 15 × 100 µs = {b('0.87 s')} per second: reads, not writes, now load the disk. Cache
      each user&apos;s chart for the day (F12) or keep one daily-total row per user, so a chart is 7 entries in 1 page.
    </>,
    <>
      {b('Choose.')} Today: PostgreSQL&apos;s B-tree. At 1M users: an LSM store (Cassandra or a RocksDB-based database) for the events table, with bloom
      filters on and a cached chart, about {b('89%')} of one disk (1.9% writes + 86.8% reads) before caching, versus 272% for the B-tree.
    </>,
    <>
      {b('When the B-tree wins.')} If the app mostly read and rarely wrote (a coach browsing months of history, or events edited in place), the
      B-tree&apos;s 7-page range reads and single place to look would win, exactly like the sandbox&apos;s Read-heavy preset. Keying the B-tree by (time,
      user_id) would make inserts land at the end (no scattered splits, F16), but then one user&apos;s 7 days are spread across the whole week&apos;s data.
    </>,
  ],
  rubric: [
    'You computed peak writes and reads at both sizes and called the workload write-heavy with a ratio, not a feeling.',
    'You turned app bytes into disk bytes per day with each engine\'s write amplification (4.04 GB vs 404 GB vs 36 GB).',
    'You costed one chart read on both engines in pages and said why bloom filters don\'t help a range.',
    'You kept the existing B-tree at 10,000 users and justified switching only with the 1M-user arithmetic.',
    'You named when the B-tree would win (read-heavy, in-place updates, long range reads) and a fix for the LSM tree\'s read cost (cache or daily rows).',
  ],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'Storage engine', def: DEFS.engine },
  { term: 'Page', def: DEFS.page },
  { term: 'Write amplification', def: DEFS.wa },
  { term: 'B-tree', def: DEFS.btree },
  { term: 'Page split', def: DEFS.split },
  { term: 'LSM tree', def: DEFS.lsm },
  { term: 'Memtable', def: DEFS.memtable },
  { term: 'SSTable', def: DEFS.sstable },
  { term: 'Bloom filter', def: DEFS.bloom },
  { term: 'Compaction', def: DEFS.compaction },
];
