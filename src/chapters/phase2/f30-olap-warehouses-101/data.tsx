import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  oltp: 'Online transaction processing: the everyday work of an app, many small reads and writes of single rows by key (place order 812, show Priya\'s record), each touching a few pages.',
  olap: 'Online analytical processing: a few big questions that read millions of rows but only a few columns, and return a small summary (revenue per faculty per month).',
  warehouse:
    'A separate database built for OLAP, usually a column store, filled with batch copies of production data; fast for big scans, hours behind, and not meant for single-row work like checkout.',
  colStore:
    'A database that stores each column of a table in its own file, so a query reads only the columns it names; great for scans, slow for fetching or inserting one whole row.',
  rle: "Compressing a column by storing each run of repeated values once, with its count ('B ×300' instead of 300 B's); works only when equal values sit next to each other.",
  dict: 'Replacing each repeated value with a small code from a lookup list (Engineering = 0, Science = 1, Arts = 2), so a 10-byte string is stored as 1 byte.',
  pruning:
    "Skipping whole partitions (slices of a table by date) that can't match the query's filter, so 'last month' opens 30 of 360 daily partitions.",
  zone: "A small note per block of rows with the smallest and largest value of a column (min/max), so the engine skips blocks whose range can't match the filter; works when rows are roughly sorted by that column.",
  star: 'A warehouse layout with one big fact table of events (orders) in the middle and small dimension tables (students, shops, dates) around it that describe them.',
  etl: 'Extract, transform, load: a scheduled job that copies data out of the production database, cleans and reshapes it, and loads it into the warehouse in big batches (ELT loads first and transforms inside the warehouse).',
} as const;

type DefKey = keyof typeof DEFS;

function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const code = (s: string) => <code className="font-mono text-xs">{s}</code>;
const b = (s: ReactNode) => <strong className="font-medium text-zinc-100">{s}</strong>;

export const SUMMARY =
  'Why "place order 812" and "revenue per faculty per month" want different databases: store each column on its own, compress it, skip the months you don\'t need, scan in parallel, and pay for the bytes you read. Then do the arithmetic for one 100-million-row table.';

export const PREREQS: ReactNode[] = [
  <>
    From F04: {code('SELECT faculty, SUM(amount) … GROUP BY faculty')} with a {code('JOIN')}, and why a filter that matches most of a table means a full table
    scan, not an index.
  </>,
  'From F22 and F08: disks read in pages, a sequential read runs at about 400 MB/s, and sizes go KB → MB → GB → TB in steps of 1,000 (all indicative).',
  'From F12 and F09: a cache keeps hot data in RAM and evicts older data when something new comes in; a read replica is a follower copy you can read from.',
];

export const TOY_NOTE: ReactNode = (
  <>
    All row counts, bytes per value, compression ratios, scan speeds, cache sizes and prices are {b('indicative')} toy constants (stated in the Play tab), chosen
    so the arithmetic is easy to check by hand. The scan speed reuses F22&apos;s sequential disk rate (400 MB/s); the price is an on-demand &quot;per TB
    scanned&quot; figure of $5/TB. Sizes are decimal (1 GB = 10⁹ B, 1 TB = 10¹² B), as in F08. Real warehouses cache results, enforce minimum bills and
    compress each column differently.
  </>
);

export const ANALOGY: ReactNode =
  'A school keeps one index card per student with every detail on it, which is perfect when a parent asks "show me Priya\'s record", but answering "what\'s the average maths mark?" means pulling all 1,000 cards. The exam office instead keeps one long sheet per subject with every student\'s mark in the same order, so the maths average means reading one sheet, and a sheet where 300 students in a row got "B" can simply say "B ×300". The sheets are filed in one drawer per term, so "this term\'s average" never opens last year\'s drawers; the analogy breaks down on scale, because a warehouse does this for billions of rows and the "drawers" are files spread over many machines.';

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: 'Your production database is built for many tiny jobs: fetch order 812, insert one row. A question like "revenue per faculty per month last year" reads all 100 million orders, about 20 GB, which takes 50 s on that machine\'s disk, pushes the hot data out of its cache, and makes checkout wait.',
  },
  {
    label: 'Fix',
    body: (
      <>
        Copy the data every night into a separate analytics database (a <T k="warehouse">data warehouse</T>) that stores each column on its own, compressed and
        split by date. The same question then reads 2 of 20 columns and only the months it asks about, spread over many machines: megabytes in milliseconds,
        billed by the bytes read.
      </>
    ),
  },
  {
    label: 'When not to use it',
    body: 'Below a few GB, a read replica (F09) or a query in quiet hours is simpler. And never move checkout into it: a warehouse is hours behind and slow at single-row reads and writes.',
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
    Toy setup: {b('CampusPay')} runs the campus card: every purchase at a canteen, the bookshop or a printer is one row in {code('orders')}. The production
    database is one PostgreSQL machine (a row store) with a {b('16 GB')} RAM cache and a disk that reads {b('400 MB/s')} sequentially (F22); at busy times it
    takes about {b('30 checkouts per second')}. The warehouse holds last night&apos;s copy of {code('orders')}, stored by column, compressed to 2 B per value,
    partitioned by day.
  </>
);

export const FIXED_FACTS: ToyTable = {
  title: 'Fixed facts (indicative)',
  head: ['Fixed fact', 'Value'],
  rows: [
    ['orders rows', '100,000,000, one year of history'],
    ['Toy calendar', '12 months × 30 days = 360 days; 8,333,333 rows per month (100M ÷ 12), 277,778 per day (100M ÷ 360)'],
    ['Columns', '20 (order_id, order_date, student_id, shop_id, amount_cents, payment_method, status, …)'],
    ['Bytes per value', '10 B on average, raw: one row = 20 × 10 = 200 B; table = 100M × 200 B = 20 GB'],
    ['Compressed (column store)', '2 B per value on average: 5× (indicative average; card 3 shows why some columns shrink far more)'],
    ['Dimension tables', 'students 50,000 rows (faculty, year), shops 200 rows (name, type), dates 360 rows (day, month, term)'],
  ],
};

export const TOY_TABLES: ToyTable[] = [
  {
    title: 'Row layout vs column layout (card 2): 5 orders, 4 columns, 10 B each',
    note: 'Row store: SUM(amount) reads every value of every row = 5 × 4 × 10 = 200 B. Column store: only the amount file = 5 × 10 = 50 B, 1/4. At toy scale (100M rows, 2 of 20 columns): 20 GB vs 2 GB, exactly 1/10.',
    head: ['order_id', 'order_date', 'student_id', 'amount_cents', 'Row store keeps together', 'Column store keeps together'],
    rows: [
      ['1', 'Dec 01', 'S07', '250', '[1, Dec 01, S07, 250]', 'ids: 1 2 3 4 5'],
      ['2', 'Dec 01', 'S12', '180', '[2, Dec 01, S12, 180]', 'dates: Dec 01 · Dec 01 · Dec 02 · Dec 02 · Dec 03'],
      ['3', 'Dec 02', 'S07', '320', '[3, Dec 02, S07, 320]', 'students: S07 · S12 · S07 · S30 · S12'],
      ['4', 'Dec 02', 'S30', '90', '[4, Dec 02, S30, 90]', 'amounts: 250 · 180 · 320 · 90 · 410'],
      ['5', 'Dec 03', 'S12', '410', '[5, Dec 03, S12, 410]', 'SUM(amount) opens only the amounts file'],
    ],
  },
  {
    title: 'Dictionary and run-length encoding (card 3): 1,000 orders sorted by faculty',
    note: 'Dictionary list: Engineering = 0, Science = 1, Arts = 2 (22 B). Runs: (0, 400) (1, 350) (2, 250) = 3 runs × (1 B code + 4 B count) = 15 B + 22 B. Random order: runs average about 1.5 values, so run-length gains almost nothing, while dictionary still gives about 10×.',
    head: ['Encoding', 'Arithmetic', 'Size', 'Shrink'],
    rows: [
      ['Raw strings', '1,000 × 10 B', '10,000 B', '1×'],
      ['Dictionary', '1,000 × 1 B + 22 B', '1,022 B', 'about 10×'],
      ['Dictionary + run-length (sorted)', '3 × 5 B + 22 B', '37 B', 'about 270×'],
      ['Dictionary + run-length (random order)', 'about 1.5 values per run', 'barely smaller than dictionary alone', 'about 10×'],
    ],
  },
  {
    title: 'Star schema (card 7): one fact table, three small dimension tables',
    note: 'Every dimension fits in each worker\'s RAM, so joining is a hash-map lookup per row. Copying faculty into orders at load time costs one more column, 100M × 2 B = 200 MB compressed, and removes the join.',
    head: ['Table', 'Role', 'Rows', 'Size'],
    rows: [
      ['orders', 'fact: one row per purchase', '100,000,000', '20 GB raw'],
      ['students', 'dimension: faculty, year', '50,000', '50,000 × 50 B = 2.5 MB'],
      ['shops', 'dimension: name, type', '200', 'tiny'],
      ['dates', 'dimension: day, month, term', '360', 'tiny'],
    ],
  },
  {
    title: 'Partitions and zone maps (cards 4 and 5)',
    note: 'Zone maps only help if rows are roughly sorted by the filter column. Loaded in random date order, every block spans Jan to Dec and nothing is skipped. Partitions here are slices of one table on one warehouse, not Kafka partitions (F14) or shards spread over machines (F10).',
    head: ['Query', 'What is skipped', 'Read'],
    rows: [
      ['Last month (360 daily partitions)', '330 partitions pruned', '30 of 360 = 1/12; 400 MB ÷ 12 = 33.3 MB (2 compressed columns)'],
      ['Yesterday (360 daily partitions)', '359 partitions pruned', '1 of 360; 400 MB ÷ 360 = 1.11 MB'],
      ['6,000 orders in 6 blocks (B1 Jan–Feb … B6 Nov–Dec): month = Dec', 'B1 to B5: max date is before Dec', '1 of 6 blocks'],
      ['Same blocks: amount_cents > 10,000', 'nothing: every block spans 50–25,000', '6 of 6 blocks'],
      ['student_id = 4711 (partitioned by date)', 'nothing: filter is not on the partition column', 'all 360 partitions'],
    ],
  },
];

export const TRACE_TITLE =
  "Toy setup: the dean asks SELECT s.faculty, SUM(o.amount_cents) FROM orders o JOIN students s ON s.id = o.student_id WHERE o.order_date >= '2026-11-01' GROUP BY s.faculty.";

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Ask the warehouse',
    detail: (
      <>
        The query goes to the warehouse, not the production database: checkout&apos;s 16 GB cache and disk are untouched ({b('0')} bytes read there). The answer
        covers orders up to midnight.
      </>
    ),
  },
  {
    label: 'Skip old months',
    detail: (
      <>
        {code('orders')} is split into {b('360')} daily partitions. &quot;Since 1 November&quot; keeps the last {b('30')}: 100,000,000 ÷ 12 ≈{' '}
        {b('8.33 million')} rows; the other 330 partitions are never opened.
      </>
    ),
  },
  {
    label: 'Read 3 columns',
    detail: (
      <>
        Only {code('order_date')}, {code('student_id')} and {code('amount_cents')}: {b('3 of 20')} columns × 2 B = 6 B per row → 8,333,333 × 6 B ={' '}
        {b('50 MB')}. A row store reading the whole table would read {b('20 GB')}, 400× more.
      </>
    ),
  },
  {
    label: 'Scan in parallel',
    detail: (
      <>
        {b('16')} scan workers each read their share at 400 MB/s: 50 MB ÷ (16 × 400 MB/s) = {b('7.8 ms')}.
      </>
    ),
  },
  {
    label: 'Join, group, bill',
    detail: (
      <>
        Each worker looks up {code('faculty')} in the small {code('students')} table (50,000 rows × 50 B = {b('2.5 MB')}, held in RAM) and sums per faculty;{' '}
        {b('8')} rows come back. Bill: 50 MB × $5 per TB = {b('$0.00025')}.
      </>
    ),
  },
];

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: '1. Two kinds of work: OLTP and OLAP',
    definition: (
      <>
        <T k="oltp">OLTP</T> is the app&apos;s everyday work: many tiny reads and writes of single rows, found by key. <T k="olap">OLAP</T> is the reporting
        work: a few big questions that read millions of rows and return a handful of totals. Both are written in SQL, but they want opposite things from the
        disk.
      </>
    ),
    example: (
      <>
        &quot;Place order 812&quot; reads and writes about {b('1')} page (F22). &quot;Revenue per faculty per month last year&quot; on the production row store
        reads all {b('20 GB')}: 20 GB ÷ 400 MB/s = {b('50 s')} with the disk flat out. At 30 checkouts/s, about 50 × 30 = {b('1,500')} checkouts wait behind
        it, and 20 GB streaming through a {b('16 GB')} cache evicts every hot page checkout needed.
      </>
    ),
    gotcha: (
      <>
        An index doesn&apos;t save the report: it needs most rows, so the planner scans anyway (F04). A read replica (F09) keeps the scan off the leader, but
        it is still a row store reading 20 GB. The usual answer is a separate <T k="warehouse">data warehouse</T>.
      </>
    ),
  },
  {
    title: '2. Row store vs column store',
    definition: (
      <>
        A row store (PostgreSQL, MySQL) keeps each row&apos;s values side by side, so reading one value means reading its whole row&apos;s page. A{' '}
        <T k="colStore">column store</T> keeps each column in its own file, all rows in the same order, so a query reads only the columns it names.
      </>
    ),
    example: (
      <>
        5 orders × 4 columns (id, date, student, amount), 10 B each. {code('SUM(amount)')} in a row store reads all 5 × 40 = {b('200 B')}; in a column store,
        only the amount file: 5 × 10 = {b('50 B')}, 1/4. At toy scale: 100M rows × 20 columns, query needs 2: row store 100M × 200 B = {b('20 GB')}, column
        store 100M × 2 × 10 B = {b('2 GB')}, exactly 1/10.
      </>
    ),
    gotcha: (
      <>
        It flips for OLTP. Showing order 812 means fetching one value from each of {b('20')} column files, and inserting one order writes to 20 files. And{' '}
        {code('SELECT *')} reads all 20 columns: 20 GB again. Keep checkout in the row store.
      </>
    ),
  },
  {
    title: '3. Compression: run-length and dictionary encoding',
    definition: (
      <>
        A column holds one kind of value, often repeated, so it shrinks well. <T k="dict">Dictionary encoding</T> swaps each repeated value for a small code.{' '}
        <T k="rle">Run-length encoding</T> stores a run of equal values once with its count.
      </>
    ),
    example: (
      <>
        1,000 orders sorted by {code('faculty')}: Engineering ×400, Science ×350, Arts ×250, about 10 B per string = {b('10,000 B')}. Dictionary (Engineering =
        0, Science = 1, Arts = 2; 22 B for the list): 1,000 × 1 B + 22 = {b('1,022 B')}, about 10×. Then run-length on the codes: (0, 400) (1, 350) (2, 250) =
        3 runs × (1 B code + 4 B count) = 15 B + 22 B = {b('37 B')}, about 270×.
      </>
    ),
    gotcha:
      'Run-length needs equal values next to each other. If the same 1,000 rows are in random order, runs average about 1.5 values and run-length gains almost nothing; dictionary still gives ~10×. A column of varied prices may shrink only ~2× (indicative). The sandbox uses one stated average, 10 B → 2 B (5×).',
  },
  {
    title: '4. Partition pruning: skip whole months',
    definition: (
      <>
        Split the table into date partitions (one per day here) when you load it. <T k="pruning">Partition pruning</T> means the engine opens only the
        partitions the {code('WHERE')} clause can match. A partition here is a slice of one table on the same warehouse, chosen for skipping; not F14&apos;s
        Kafka partition, and not F10&apos;s shards spread over machines.
      </>
    ),
    example: (
      <>
        360 daily partitions. &quot;Last month&quot; opens {b('30')}: 1/12 of the rows. In the column store with 2 compressed columns: 2 GB raw → 400 MB
        compressed for the year → 400 MB ÷ 12 = {b('33.3 MB')} for the month. &quot;Yesterday&quot; opens {b('1')} of 360: 400 MB ÷ 360 = {b('1.11 MB')}.
        F23&apos;s metrics store deletes old data by dropping whole time blocks for the same reason.
      </>
    ),
    gotcha: (
      <>
        It only helps filters on the partition column. {code('WHERE student_id = 4711')} opens all 360. Partitioning by date <em>and</em> student would make
        360 × 50,000 = {b('18 million')} tiny partitions, too many files to track; card 5 handles the second filter instead.
      </>
    ),
  },
  {
    title: '5. Zone maps: min/max per block',
    definition: (
      <>
        Each partition is stored as blocks of rows (say 1 million). A <T k="zone">zone map</T> keeps the min and max of each column for every block; before
        reading a block, the engine checks whether the filter could match anything between them.
      </>
    ),
    example: (
      <>
        6,000 orders loaded in date order into 6 blocks: B1 Jan–Feb, B2 Mar–Apr, …, B6 Nov–Dec. {code("WHERE month = 'Dec'")}: only B6&apos;s range covers
        December → read {b('1 of 6')} blocks. {code('WHERE amount_cents > 10,000')}: every block&apos;s amounts span 50–25,000 → read {b('6 of 6')}.
      </>
    ),
    gotcha:
      'Zone maps only help if rows are roughly sorted by the filter column. Loaded in random date order, every block spans Jan–Dec and nothing is skipped. That\'s why warehouses let you choose a clustering (sorting) key, such as student_id inside each day.',
  },
  {
    title: '6. Parallel scans, and paying per byte',
    definition: (
      <>
        A warehouse splits the bytes over N scan workers (machines or cores reading their share; not F06&apos;s background workers):{' '}
        {b('time = bytes ÷ (N × per-worker MB/s)')}. Many cloud warehouses bill {b('per byte scanned')}, not per second (indicative: $5 per TB).
      </>
    ),
    example: (
      <>
        2 GB scan at 400 MB/s per worker: 1 worker {b('5 s')}, 16 workers 2 GB ÷ 6.4 GB/s = {b('312.5 ms')}, 64 workers {b('78.1 ms')}. The bill is the same for
        all three: 2 GB × $5/TB = {b('$0.01')}. Prune and compress to {b('33.3 MB')} and it drops to {b('$0.00017')}.
      </>
    ),
    gotcha: (
      <>
        More workers make a query faster, never cheaper. If 10,000 dashboard opens a month each re-run the 2 GB query, that&apos;s 10,000 × $0.01 ={' '}
        {b('$100')}. Compute it once a night into a summary table (12 months × 8 faculties = 96 rows), or let the warehouse keep it fresh as a materialised
        view: about 30 × $0.01 = {b('$0.30')} a month, and each open reads a few KB.
      </>
    ),
  },
  {
    title: '7. Star schema: one fact table, small dimension tables',
    definition: (
      <>
        A <T k="star">star schema</T> puts one big fact table of events ({code('orders')}: one row per purchase, with ids and amounts) in the middle and small
        dimension tables ({code('students')}, {code('shops')}, {code('dates')}) around it, each describing one id.
      </>
    ),
    example: (
      <>
        {code('orders')} 100M rows; {code('students')} 50,000 rows × 50 B = {b('2.5 MB')}; {code('shops')} 200 rows; {code('dates')} 360 rows. Every dimension
        fits in each worker&apos;s RAM, so joining is a hash-map lookup per row (F04&apos;s join, done locally). Copying {code('faculty')} into{' '}
        {code('orders')} at load time (F05&apos;s denormalisation) costs one more column, 100M × 2 B = {b('200 MB')} compressed, and removes the join entirely.
      </>
    ),
    gotcha:
      'F04 normalises to avoid duplicate writes; a warehouse is written once a night and rarely updated, so duplication is cheap. But if Priya switches faculty, her old orders keep the old one. Decide whether the report wants "faculty then" or "faculty now".',
  },
  {
    title: '8. Loading in batches: the warehouse is behind',
    definition: (
      <>
        <T k="etl">ETL</T> (extract, transform, load) is a batch job (F28, scheduled as in F25) that copies new rows out of production, reshapes them, and loads
        them as one batch. ELT loads the raw rows first and reshapes them inside the warehouse.
      </>
    ),
    example: (
      <>
        At 02:00 the job reads yesterday&apos;s {b('277,778')} orders (× 200 B = {b('55.6 MB')}) from a read replica in about 0.14 s at 400 MB/s, adds{' '}
        {code('faculty')}, and writes them as {b('1')} new daily partition. Inserting them one by one instead would write to 20 column files per row: 277,778 ×
        20 = {b('5.6 million')} small writes.
      </>
    ),
    gotcha:
      'The warehouse is only as fresh as the last load: at 18:00, today\'s 18 hours are missing. Load more often (hourly) if someone truly needs it; minute-level numbers are F28 and F29\'s job, and how data gets in at scale is F31\'s.',
  },
];

export const MYTHS: { myth: string; truth: ReactNode }[] = [
  {
    myth: 'A column store is just faster, so put the whole app on it.',
    truth:
      "It's faster for scans of a few columns. Showing one order means 20 separate column reads, and inserting one row writes 20 files; checkout stays in the row store, and reports go to the warehouse.",
  },
  {
    myth: 'Add more workers to cut the warehouse bill.',
    truth: (
      <>
        The bill follows bytes scanned. Going from 16 to 64 workers takes the 2 GB query from {b('312.5 ms')} to {b('78.1 ms')}, and it still costs{' '}
        {b('$0.01')}. Fewer bytes (pruning, fewer columns, compression) is what saves money.
      </>
    ),
  },
  {
    myth: 'LIMIT 10 makes a big query cheap.',
    truth: (
      <>
        {code('LIMIT')} trims the <em>answer</em>, but {code('SUM')} over a year still reads every row of its columns: still 2 GB, still $0.01 (indicative; most
        warehouses bill the scan). And {code('SELECT *')} in a column store reads all 20 columns, 10× the bytes of the 2 you needed.
      </>
    ),
  },
  {
    myth: 'The warehouse shows what is happening right now.',
    truth: 'It shows the last batch load. With a nightly ETL at 02:00, a dashboard at 18:00 is missing today\'s 18 hours.',
  },
];

/* ---------- Play ---------- */

export const CONCEPT =
  'Scan the year. You pick where the query runs and how the table is stored, how many columns it reads, which dates it wants (and whether the table is partitioned by date), and how many scan workers share the work. The sandbox shows which parts of the table are read, how many bytes that is, how long it takes, what it costs in an on-demand warehouse, and what it does to checkout if it runs on the production database.';

export const IDEA: ReactNode =
  'bytes scanned = rows after pruning × columns read × bytes per value; that one number sets the time (÷ workers × 400 MB/s) and the bill (× $5 per TB).';

export const WORKLOAD: ReactNode[] = [
  <>
    The query: {code('SELECT month, SUM(amount_cents) FROM orders WHERE <date range> GROUP BY month')}. It needs {b('2')} columns ({code('order_date')},{' '}
    {code('amount_cents')}); the Columns slider adds more, as if the query (or a {code('SELECT *')}) asked for them.
  </>,
  <>
    The table: {b('100,000,000')} rows over 360 days, {b('20')} columns, {b('10 B')} per value raw (200 B per row), {b('2 B')} per value compressed.
  </>,
  <>
    Row store = the production PostgreSQL: one machine, reads every column of every row it touches, {b('400 MB/s')}, {b('16 GB')} cache, {b('30')}{' '}
    checkouts/s that share its disk. Not billed per byte.
  </>,
  <>
    Column stores = a warehouse holding last night&apos;s copy; each scan worker reads {b('400 MB/s')}; billed {b('$5 per TB')} scanned (decimal TB).
  </>,
  <>Partitioned = daily partitions; pruning keeps exactly the days asked for. Not partitioned = every row is read, then filtered.</>,
];

export const WORKLOAD_NOTE =
  'All figures indicative. Zone maps are taught (card 5, quiz 3) but not simulated. Default state: Column store, 2 columns, All 12 months, 16 workers.';

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'Report on the production DB', input: { storage: 'row', cols: 2, dates: 'all', workers: 16 } },
  { name: 'Last month, no partitions', input: { storage: 'col', cols: 2, dates: 'monthNo', workers: 16 } },
  { name: 'Compressed and partitioned', input: { storage: 'comp', cols: 2, dates: 'monthPart', workers: 16 } },
];

export const PRESET_TABLES: { name: string; rows: [string, string, string][] }[] = [
  {
    name: 'Report on the production DB (row store / 2 columns / all 12 months / 16 unused)',
    rows: [
      ['Bytes scanned', '100,000,000 × 200 B (whole rows)', '20.0 GB (bad)'],
      ['Rows read · needed', 'readShare 1, needShare 1', '100,000,000 read · 100,000,000 needed'],
      ['Scan time', '20 × 10⁹ ÷ (1 × 400 × 10⁶)', '50.0 s (bad)'],
      ['Cost', '', 'not billed per byte: runs on the production DB'],
      ['Production DB', 'busy 50 s; 50 × 30 = 1,500; min(20 GB, 16 GB)', 'saturated for 50.0 s · ~1,500 checkouts waited · 16.0 GB of 16 GB cache evicted (bad)'],
      ['vs full row scan', '20 GB ÷ 20 GB', '1× fewer bytes'],
    ],
  },
  {
    name: 'Last month, no partitions (column store / 2 / last month not partitioned / 16)',
    rows: [
      ['Bytes scanned', '100,000,000 × 2 × 10 B', '2.00 GB (warn)'],
      ['Rows read · needed', 'read all; need 100,000,000 ÷ 12', '100,000,000 read · 8,333,333 needed (warn)'],
      ['Scan time', '2 × 10⁹ ÷ (16 × 400 × 10⁶) = 2 ÷ 6.4', '312.5 ms (ok)'],
      ['Cost', '2 × 10⁹ ÷ 10¹² × 5 = 0.01; × 1,000', '$0.01 per query · $10.00 per 1,000 runs'],
      ['Production DB', '', 'untouched (ok)'],
      ['vs full row scan', '20 ÷ 2', '10× fewer bytes'],
    ],
  },
  {
    name: 'Compressed and partitioned (column + compression / 2 / last month partitioned / 16)',
    rows: [
      ['Bytes scanned', '8,333,333.3 × 2 × 2 B = 33,333,333 B', '33.3 MB (ok)'],
      ['Rows read · needed', '100,000,000 ÷ 12 both', '8,333,333 read · 8,333,333 needed (ok)'],
      ['Scan time', '33,333,333 ÷ 6.4 × 10⁹ = 0.0052083 s', '5.2 ms (ok)'],
      ['Cost', '33,333,333 ÷ 10¹² × 5 = 0.00016667; × 1,000 = 0.1667', '$0.00017 per query · $0.17 per 1,000 runs (ok)'],
      ['Production DB', '', 'untouched (ok)'],
      ['vs full row scan', '20 × 10⁹ ÷ 33,333,333', '600× fewer bytes'],
    ],
  },
];

export const DEFAULT_NOTE =
  'Default state (no preset): Column store, 2 columns, All 12 months, 16 workers → 2.00 GB; 100,000,000 read · 100,000,000 needed; 312.5 ms; $0.01 per query · $10.00 per 1,000 runs; untouched; 10× fewer bytes.';

export const MISSIONS: ReactNode[] = [
  <>
    Load {b('Report on the production DB')}: {b('20.0 GB')}, {b('50.0 s')}, about {b('1,500')} checkouts waited and the whole 16 GB cache evicted. Switch
    Storage to <em>Column store</em>: {b('2.00 GB')} in {b('312.5 ms')} for {b('$0.01')}, and production is untouched. Set Workers to 1: {b('5.0 s')}, a fair
    one-machine comparison (10× faster, from 10× fewer bytes). Now slide Columns to 20: {b('20.0 GB')}, {b('50.0 s')}, {b('$0.10')}: a{' '}
    {code('SELECT *')} throws the column store&apos;s advantage away.
  </>,
  <>
    Load {b('Last month, no partitions')}: you read {b('100,000,000')} rows to use {b('8,333,333')}. Switch Dates to <em>Last month, partitioned</em>:{' '}
    {b('167 MB')}, {b('26.0 ms')}, {b('$0.00083')} ({b('$0.83')} per 1,000 runs), 12× less. Set Workers to 64: {b('6.5 ms')}, and the cost stays{' '}
    {b('$0.00083')}: workers buy speed, not savings.
  </>,
  <>
    Load {b('Compressed and partitioned')}: {b('33.3 MB')}, {b('5.2 ms')}, {b('600×')} fewer bytes. Switch Storage to <em>Row store (production DB)</em>: the
    same pruned month is {b('1.67 GB')} and {b('4.2 s')}, about {b('125')} checkouts wait. Back to <em>Column store + compression</em>, slide Columns to 20:{' '}
    {b('333 MB')}, {b('52.1 ms')}, {b('$0.0017')} per query, 10× the 2-column query. Finally Columns back to 2 and Dates to <em>Last day, partitioned</em>:{' '}
    {b('1.11 MB')} in {b('174 µs')}.
  </>,
];

export const MISSION_ARITHMETIC =
  'Mission 1: col, k 2, W 16: 2 × 10⁹ ÷ 6.4 × 10⁹ = 0.3125 s; W 1: 2 × 10⁹ ÷ 4 × 10⁸ = 5 s; k 20, W 1: 10⁸ × 200 = 2 × 10¹⁰ B ÷ 4 × 10⁸ = 50 s; cost 0.02 TB × 5 = $0.10. Mission 2: partitioned month: 8,333,333.3 × 20 B = 166,666,667 B → 167 MB; ÷ 6.4 × 10⁹ = 0.026042 s; cost 1.6667 × 10⁻⁴ TB × 5 = $0.00083333; W 64: ÷ 25.6 × 10⁹ = 0.0065104 s. Mission 3: row, partitioned month: 8,333,333.3 × 200 = 1,666,666,667 B → 1.67 GB; ÷ 4 × 10⁸ = 4.1667 s; × 30 = 125 checkouts; evicted 1.67 GB. comp, k 20: 8,333,333.3 × 40 = 333,333,333 B; ÷ 6.4 × 10⁹ = 0.052083 s; cost $0.0016667 ($1.67 per 1,000). comp, k 2, last day: 277,777.8 × 4 = 1,111,111 B; ÷ 6.4 × 10⁹ = 0.00017361 s = 174 µs; cost $0.0000056; 18,000× fewer bytes.';

/* ---------- Compare & Bridge ---------- */

export const RULE_OF_THUMB: string[] = [
  "Keep OLTP and OLAP apart: once reports read more than the production database's cache, copy the data nightly into a column-store warehouse (a read replica is enough before that).",
  'Estimate every analytical query as rows after pruning × columns read × bytes per value; that one number gives the time (÷ workers × MB/s) and the bill (× $ per TB).',
  'Partition by date, name only the columns you need, sort by the next most common filter, and pre-aggregate dashboards that run thousands of times.',
];

export const TOOLS_NOTE = 'Indicative; from memory, not verified against sources.';

export const TOOLS: { tool: string; kind: ReactNode; good: ReactNode; watch: ReactNode }[] = [
  {
    tool: 'Google BigQuery (gcp)',
    kind: 'Serverless column-store warehouse; no machines to size, billed on demand per TB scanned or by reserved capacity',
    good: 'Huge scans with zero setup; partitioned and clustered tables cut bytes billed; materialised views',
    watch: 'SELECT * and unpartitioned tables are billed in full; LIMIT does not reduce bytes billed; a small minimum bill per query (indicative)',
  },
  {
    tool: 'Snowflake (aws/azure/gcp)',
    kind: 'Managed warehouse that stores compressed columnar micro-partitions and runs queries on "virtual warehouses" you size and start',
    good: 'Separate compute per team on the same data; per-block min/max pruning; automatic clustering (paid)',
    watch: 'Billed per second while a virtual warehouse runs, so idle-but-running compute costs money; set auto-suspend',
  },
  {
    tool: 'Amazon Redshift (aws)',
    kind: 'Columnar warehouse on a cluster of nodes (or serverless); data split across nodes by a distribution key',
    good: 'Familiar PostgreSQL-like SQL; sort keys give zone-map skipping; tight AWS integration',
    watch: 'A poor distribution or sort key means skew and full scans; provisioned clusters must be sized and resized',
  },
  {
    tool: 'ClickHouse (oss)',
    kind: 'Open-source column store that runs on your own machines (or a hosted service)',
    good: 'Very fast scans and aggregations; strong compression; sorted tables with a sparse index of min/max per block',
    watch: 'Built for big batch inserts, not single-row updates; you operate it yourself unless hosted',
  },
  {
    tool: 'DuckDB (oss)',
    kind: 'Embedded column store that runs inside your process, like SQLite for analytics',
    good: 'Analysing GB-sized files on a laptop; reads Parquet directly; no server at all',
    watch: 'One machine; not a shared warehouse for many concurrent users',
  },
  {
    tool: 'Apache Parquet (oss)',
    kind: 'A columnar file format, not a database: columns stored in chunks with dictionary/run-length encoding and min/max statistics',
    good: 'The common format warehouses and DuckDB read and write; keeps analytics data portable in object storage (F20)',
    watch: "Files are immutable; many tiny files are slow to list and open (M21's problem)",
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-21-columnar-olap',
  translations: [
    { intuition: '"One long sheet per subject"', mastery: 'Columnar layout: column chunks inside Parquet / ORC row groups; bytes read = columns × rows that survive pruning' },
    { intuition: '"\'B ×300\' and short codes for long names"', mastery: 'Dictionary, run-length and bitmap encoding; Plain + Snappy vs Dictionary + RLE + Zstd' },
    { intuition: '"One drawer per term"', mastery: 'Partition pruning on a low-cardinality, always-filtered key (usually the day)' },
    {
      intuition: '"Each block\'s first and last date on its label"',
      mastery: 'Min/max statistics in file footers or table metadata; clustering / sort keys and compaction into large sorted files',
    },
    { intuition: '"Many clerks reading their own pile of sheets"', mastery: 'MPP scan workers; shuffle vs broadcast joins; skew' },
    {
      intuition: '"Copy last night\'s records into the archive"',
      mastery: 'Batch commits into Lakehouse table formats (Iceberg, Delta, Hudi); small files; copy-on-write vs merge-on-read',
    },
  ],
  changes: [
    'Engines process compressed columns in batches of thousands of values at a time (vectorised execution) and rebuild full rows only for the few that survive the filters (late materialisation).',
    'Joins and GROUP BY across hundreds of workers must move rows over the network (a shuffle): broadcast the small side, prune before joining, and watch for one worker getting most of the data (skew).',
    'Tables become thousands of immutable files in object storage under a table format: frequent loads create small files that compaction must merge into large sorted ones, and updates choose between rewriting whole files and writing delete files that readers merge.',
  ],
};

/* ---------- Practice ---------- */

const Q = 'f30-olap-warehouses-101-q';

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${Q}1`,
    kind: 'scenario',
    question:
      "CampusPay's analysts run revenue queries on the production PostgreSQL several times a day. Each one sums amount_cents over the whole 20 GB orders table, and during those minutes checkout slows down for everyone. What is the best fix?",
    options: [
      { id: 'a', text: 'A. Add an index on every column the analysts filter on.' },
      { id: 'b', text: 'B. Copy orders nightly into a column-store warehouse and point the analysts there.', correct: true },
      { id: 'c', text: "C. Double the production database's cache from 16 GB to 32 GB." },
      { id: 'd', text: 'D. Ask the analysts to add LIMIT 100 to every query.' },
    ],
    hint: 'How many bytes must a full-year SUM read in each option, and on which machine?',
    explanation:
      "In a column store the query reads 2 of 20 columns, 2 GB (400 MB compressed), on separate machines, and production does no work at all (B). Indexes (A) don't help a query that needs every row: the planner scans anyway (F04), and every extra index slows every checkout insert. A 32 GB cache (C) still has 20 GB streaming through it on the same disk for 50 s, evicting most of the hot pages, and the table keeps growing. LIMIT (D) trims the rows returned; the SUM still reads all 100 million rows.",
  },
  {
    id: `${Q}2`,
    kind: 'scenario',
    question:
      'An events table has 1,000,000,000 rows and 50 columns averaging 8 B each, stored uncompressed in a column store billed $5 per TB scanned. A query reads 4 columns with no date filter. How many bytes does it scan, and what does it cost?',
    options: [
      { id: 'a', text: 'A. 400 GB, $2.00.' },
      { id: 'b', text: 'B. 32 GB, $0.16.', correct: true },
      { id: 'c', text: 'C. 3.2 GB, $0.016.' },
      { id: 'd', text: 'D. 32 GB, $160.' },
    ],
    hint: 'Rows × columns read × bytes per value; then convert bytes to TB (10¹²).',
    explanation:
      '1,000,000,000 × 4 × 8 B = 32,000,000,000 B = 32 GB = 0.032 TB; × $5 = $0.16 (B). A reads all 50 columns (1,000,000,000 × 50 × 8 = 400 GB), which is what a row store would do. C drops a factor of 10 in the bytes. D has the right bytes but charges $5 per GB instead of per TB, a 1,000× unit slip.',
  },
  {
    id: `${Q}3`,
    kind: 'scenario',
    question:
      'The warehouse\'s orders table is partitioned by order_date. SELECT SUM(amount_cents) FROM orders WHERE student_id = 4711 (all time) matches about 2,000 rows but is billed for 2 GB: the whole of both columns, stored uncompressed. What is the best explanation and fix?',
    options: [
      {
        id: 'a',
        text: 'A. Partition pruning only skips by order_date, so every partition is read; sorting rows by student_id inside each partition lets zone maps skip the blocks whose min/max can\'t contain 4711.',
        correct: true,
      },
      { id: 'b', text: 'B. Partition by order_date and student_id, so each student has their own partitions.' },
      { id: 'c', text: 'C. Use 64 workers instead of 16 so less data is read.' },
      { id: 'd', text: 'D. Nothing can be done: a column store always reads every row of the columns it needs.' },
    ],
    hint: 'Which filter does each skipping tool look at?',
    explanation:
      "The filter isn't on the partition column, so all 360 partitions are opened; with rows sorted by student_id, each block's min/max covers a narrow range of students and most blocks are skipped (A). B creates 360 × 50,000 = 18 million tiny partitions, far too many to track and open. More workers (C) change the time, not the bytes billed. D is wrong exactly because of zone maps: when data is sorted by the filter column, whole blocks are never read.",
  },
  {
    id: `${Q}4`,
    kind: 'scenario',
    question:
      "CampusPay loads the warehouse with a nightly ETL job at 02:00. At 16:00 on Friday the dean's \"this week\" dashboard is missing today's sales, and a teammate proposes inserting each order into the warehouse the moment it happens. What do you say?",
    options: [
      { id: 'a', text: 'A. The dashboard is broken: a warehouse should always show live data.' },
      {
        id: 'b',
        text: "B. It's expected: a nightly batch leaves the warehouse up to a day behind. If the dean really needs today, load in small batches more often (say hourly); one-by-one inserts write to every column file per row and pile up tiny pieces.",
        correct: true,
      },
      { id: 'c', text: 'C. Agree: column stores take single-row inserts as cheaply as row stores.' },
      { id: 'd', text: 'D. Point the dashboard at the production database so it\'s always current.' },
    ],
    hint: 'When was the last batch loaded, and what does one inserted row cost a column store?',
    explanation:
      "The 02:00 load covered orders up to midnight, so at 16:00 today's 16 hours aren't there yet, by design (B). Loading hourly makes it at most about an hour behind at small cost; per-minute numbers belong to stream processing (F28, F29) and how data gets in at scale is F31. A misreads what a warehouse is. C is wrong: one row means a write to each of 20 column files (277,778 orders × 20 = 5.6 million small writes a day). D brings back the 50 s scans that slowed checkout in the first place.",
  },
];

export const DESIGN: { id: string; prompt: ReactNode; numbers: ReactNode; walkthrough: ReactNode[]; rubric: string[] } = {
  id: 'f30-olap-warehouses-101-design',
  prompt: (
    <>
      &quot;CampusSwap&quot; is a campus marketplace with {b('10,000')} users today and a plan for {b('1,000,000')}. The founders want a weekly &quot;revenue
      by category&quot; report, and every seller wants a dashboard of their own revenue for the last 30 days. Decide where these queries run at both sizes; if
      you choose a warehouse, design the nightly copy, a star schema (one fact table + 3 dimension tables) and its partitioning; compute the table size per
      year raw and compressed, the bytes scanned and cost of the weekly query, and the cost of the seller dashboards. Show the arithmetic.
    </>
  ),
  numbers: (
    <>
      Indicative numbers: {b('0.2')} orders per user per day (2,000/day today, 200,000/day at 1M). Each order row has {b('20')} columns × {b('10 B')} = 200 B;
      compressed {b('2 B')} per value (5×). Keep {b('3')} years (365-day years). Production: PostgreSQL, 16 GB cache, 400 MB/s disk; peak = 10× the daily
      average (F08). Warehouse: 16 workers × 400 MB/s, {b('$5 per TB')} scanned. Sellers: {b('2%')} of users (200 today, {b('20,000')} at 1M), each opening
      the dashboard {b('3')} times a day.
    </>
  ),
  walkthrough: [
    <>
      {b('Today (10,000 users).')} 2,000 × 365 = {b('730,000')} rows/year × 200 B = {b('146 MB/year')}, {b('438 MB')} for 3 years: it fits in the 16 GB cache
      many times over. Even a full 3-year scan is 438 MB ÷ 400 MB/s ≈ {b('1.1 s')}. Run both reports on a read replica (F09); a warehouse would be one more
      system for no gain.
    </>,
    <>
      {b("At 1M users: why production can't do it.")} 200,000 × 365 = {b('73,000,000')} rows/year × 200 B = {b('14.6 GB/year')}, {b('43.8 GB')} for 3 years,
      bigger than the cache. A full scan takes 43.8 GB ÷ 400 MB/s = {b('109.5 s')}; peak checkout is 200,000 ÷ 86,400 × 10 ≈ {b('23/s')}, so about 109.5 × 23
      ≈ {b('2,500')} checkouts would wait behind one report on the leader. Move reporting to a warehouse.
    </>,
    <>
      {b('Nightly copy (ETL).')} At 02:00 a scheduled job (F25) reads yesterday&apos;s 200,000 orders from the replica: 200,000 × 200 B = {b('40 MB')}, about
      0.1 s of reading. It copies {code('category_id')} onto each order from its listing, and writes {b('1')} new daily partition. The warehouse is up to
      about a day behind, which a weekly report and a 30-day seller chart can live with.
    </>,
    <>
      {b('Star schema.')} Fact {code('orders(order_id, order_date, buyer_id, seller_id, listing_id, category_id, amount_cents, fee_cents, quantity, …)')}, 20
      columns. Dimensions: {code('dates')} (1,095 rows: day, week, month, semester), {code('users')} (1,000,000 rows × 50 B = {b('50 MB')}: university,
      year, is_seller), {code('categories')} ({b('30')} rows). {code('category_id')} is denormalised onto the fact (F05), so the weekly report never touches{' '}
      {code('listings')}.
    </>,
    <>
      {b('Size per year.')} Raw 73,000,000 × 200 B = {b('14.6 GB')}; compressed 73,000,000 × 20 × 2 B = {b('2.92 GB')}. Three years: {b('43.8 GB')} raw →{' '}
      {b('8.76 GB')} compressed. Partition by {code('order_date')} (one partition per day; each is 200,000 × 40 B = 8 MB compressed, small, so monthly
      partitions with rows sorted by date would work just as well).
    </>,
    <>
      {b('Weekly query.')}{' '}
      {code(
        'SELECT c.name, SUM(o.amount_cents) FROM orders o JOIN categories c USING (category_id) WHERE o.order_date >= current_date - 7 GROUP BY c.name',
      )}
      : 3 columns ({code('order_date')}, {code('category_id')}, {code('amount_cents')}). Pruned to 7 days: 7 × 200,000 = 1,400,000 rows × 3 × 2 B ={' '}
      {b('8.4 MB')}, in 8.4 MB ÷ 6.4 GB/s ≈ {b('1.3 ms')}, for 8.4 × 10⁻⁶ TB × $5 = {b('$0.000042')} (a per-query minimum bill may round this up;
      indicative). Without partitioning: 3 years × 73,000,000 × 6 B = {b('1.31 GB')}, $0.0066, 156× more.
    </>,
    <>
      {b('Seller dashboards are where the money goes.')} 20,000 sellers × 3 = {b('60,000')} opens a day. On the fact table, each opens 30 days: 30 × 200,000 =
      6,000,000 rows × 3 columns ({code('order_date')}, {code('seller_id')}, {code('amount_cents')}) × 2 B = {b('36 MB')} → 60,000 × 36 MB ={' '}
      {b('2.16 TB/day')} = {b('$10.80/day')}, about {b('$324/month')}. Instead, after each nightly load compute a summary table{' '}
      {code('seller_daily(seller_id, day, revenue, orders)')}: 20,000 rows per day. A dashboard then reads 30 × 20,000 = 600,000 rows × 6 B = {b('3.6 MB')} →
      216 GB/day = {b('$1.08/day')} (≈ $32/month). Better still, copy {code('seller_daily')} back into PostgreSQL with an index on{' '}
      {code('(seller_id, day)')} (F04): each open reads {b('30')} rows and isn&apos;t billed per byte.
    </>,
    <>
      {b('What not to do.')} Don&apos;t insert each order into the warehouse as it happens (20 column-file writes per row), don&apos;t partition by seller
      (20,000 × 1,095 = 21.9 million partitions), and don&apos;t let dashboards {code('SELECT *')} (10× the bytes of 2 columns).
    </>,
  ],
  rubric: [
    'You kept the 10,000-user version on PostgreSQL (or a replica) and justified the warehouse only with the 1M-user numbers: 43.8 GB, 109.5 s, ~2,500 checkouts waiting.',
    'You drew a star schema with one fact table and 3 small dimension tables, and denormalised the one column the main report groups by.',
    "You computed size per year raw and compressed (14.6 GB → 2.92 GB) and the weekly query's bytes with pruning and only the needed columns (8.4 MB vs 1.31 GB unpartitioned).",
    'You noticed that a cheap query run 60,000 times a day costs more than the rare big one, and pre-aggregated it (summary table) or served it from an indexed row store.',
    'You stated the freshness the nightly load gives (up to a day behind) and why one-by-one inserts are the wrong way to make it fresher.',
  ],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'OLTP', def: DEFS.oltp },
  { term: 'OLAP', def: DEFS.olap },
  { term: 'Data warehouse', def: DEFS.warehouse },
  { term: 'Column store', def: DEFS.colStore },
  { term: 'Run-length encoding', def: DEFS.rle },
  { term: 'Dictionary encoding', def: DEFS.dict },
  { term: 'Partition pruning', def: DEFS.pruning },
  { term: 'Zone map', def: DEFS.zone },
  { term: 'Star schema', def: DEFS.star },
  { term: 'ETL', def: DEFS.etl },
];
