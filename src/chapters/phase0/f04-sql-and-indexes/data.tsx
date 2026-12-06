import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

const ID = 'f04-sql-and-indexes';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  table: 'A grid of rows (one per thing) and columns (one per fact about it), like students.',
  pk: 'The column whose value is unique and never empty, so it names exactly one row (id = 7).',
  fk: 'A column that must hold a primary-key value from another table, linking the two (enrollments.student_id points at students.id).',
  join: 'A query that combines rows from two tables where a column matches; inner keeps only matches, left keeps every left row.',
  scan: 'Reading every row of a table and checking the filter on each (1,000,000 rows examined for 1,000,000 rows).',
  index: 'A separate sorted tree of one or more columns pointing at rows, searched in about log2(n) steps (20 for 1,000,000 rows).',
  selectivity: 'How many rows a filter matches, as a share of the table; fewer matches means an index helps more.',
  composite: 'An index on several columns in a fixed order; it can only be searched starting from the leftmost column.',
  planner: 'The part of the database that estimates the cost of each way to run a query and picks the cheapest; EXPLAIN shows its choice.',
  nplus1: 'Running 1 query for a list and then 1 more per item, instead of one join: 51 round trips instead of 1 for 50 items. Unrelated to "N+1 spare servers" in F03.',
} as const;

type DefKey = keyof typeof DEFS;

function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const C = ({ children }: { children: ReactNode }) => <code className="font-mono text-xs">{children}</code>;

export const PREREQS: ReactNode[] = [
  <>
    You can read and write basic SQL: <C>SELECT name FROM students WHERE email = &apos;…&apos;</C> and <C>INSERT INTO …</C>.
  </>,
  <>
    You know binary search: in a sorted array of 1,000 items, halving the range finds any item in at most 10 steps (2^10 = 1,024 ≥ 1,000).
  </>,
  <>
    From F01: every message from your app to another machine (including a database) costs one round trip. That matters for the N+1 card
    below.
  </>,
];

export const ANALOGY: ReactNode = (
  <>
    A library with a million books. To find every book by one author you could walk every shelf and check every spine (a{' '}
    <T k="scan">full scan</T>), or open the card catalogue, which is sorted by author, and jump straight to the right drawer (an{' '}
    <T k="index">index</T>). The catalogue has a price: every time a new book arrives, a librarian must file a new card in every
    catalogue the library keeps (by author, by title, by subject). Lending works the same way: to see who borrowed what, the librarian
    matches each borrowing slip to a member card by member number (a <T k="join">join</T>).
  </>
);

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: (
      <>
        A <T k="table">table</T> is just rows stored one after another. To answer &quot;which student has this email?&quot; the database
        has nothing better to do than read every row: 1,000,000 checks for one answer. Related facts (students, their enrollments) also
        live in separate tables, and your app needs them combined.
      </>
    ),
  },
  {
    label: 'Fix',
    body: (
      <>
        Keys give every row an identity (<T k="pk">primary key</T>) and link tables (<T k="fk">foreign key</T>); a join combines linked
        rows in one query. An index keeps a sorted copy of one or more columns with a pointer to each row, so the database jumps to a match
        in about 20 steps instead of 1,000,000.
      </>
    ),
  },
  {
    label: 'When not to use it',
    body: (
      <>
        Don&apos;t index a column whose filter matches a large share of the table (reading everything is cheaper), a tiny table, or a
        column you never search by: every index slows every <C>INSERT</C>.
      </>
    ),
  },
];

export const TRACE_TITLE =
  "Toy setup: students has 1,000,000 rows and an index on email. Query: SELECT name FROM students WHERE email = 'maya@uni.example';";

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Parse',
    detail: 'The database checks the SQL is valid and that table students and column email exist. No rows touched yet: 0.',
  },
  {
    label: 'Plan',
    detail: (
      <>
        The <T k="planner">query planner</T> sees an index on email and estimates 1 matching row. Reading all 1,000,000 rows vs about 21
        looks through the index: it picks the index. <C>EXPLAIN</C> would print <C>Index Scan using students_email_idx</C>.
      </>
    ),
  },
  {
    label: 'Index lookup',
    detail: (
      <>
        The index is a sorted tree. Each comparison halves what is left: 1,000,000 → 500,000 → … → 1 after ceil(log2 1,000,000) =
        ceil(19.93) = <strong className="font-mono tabular-nums text-zinc-100">20</strong> comparisons. The entry points to row #48,213.
      </>
    ),
  },
  {
    label: 'Fetch row',
    detail: (
      <>
        The database reads row #48,213 from the table: <strong className="font-mono tabular-nums text-zinc-100">1</strong> row fetched.
      </>
    ),
  },
  {
    label: 'Return',
    detail: (
      <>
        One row (Maya) goes back to your app. Work done: 20 + 1 = <strong className="font-mono tabular-nums text-zinc-100">21</strong>{' '}
        looks, instead of 1,000,000 for a full scan.
      </>
    ),
  },
];

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: 'Tables, rows, columns, primary key',
    definition: (
      <>
        A table is a grid: each row is one thing (a student), each column is one fact about it (name, email). The primary key is the
        column whose value is unique and never empty, so it names exactly one row.
      </>
    ),
    example: (
      <>
        A 10-row <C>students</C> table with columns <C>id, name, email, dept, year</C>. <C>id</C> is the primary key: <C>id = 7</C> is
        exactly one student. <C>dept = &apos;CS&apos;</C> might be 4 of the 10 rows, so <C>dept</C> can&apos;t be a key.
      </>
    ),
    gotcha: (
      <>
        Pick a key that never changes. If email were the primary key, a student changing email would have to update every other table
        that points at them.
      </>
    ),
  },
  {
    title: 'Foreign key',
    definition: (
      <>
        A column in one table that must hold a primary-key value from another table. It is how tables point at each other, and the
        database refuses values that point at nothing.
      </>
    ),
    example: (
      <>
        <C>enrollments(student_id, course)</C> with <C>student_id</C> referencing <C>students.id</C>. Students 1, 2, 3 exist, so
        inserting <C>(4, &apos;DB101&apos;)</C> is rejected: there is no student 4.
      </>
    ),
    gotcha: (
      <>
        A foreign key checks values; it does not make lookups fast. PostgreSQL does not create an index on the referencing column for you
        (MySQL InnoDB does), so &quot;all enrollments of student 2&quot; can still be a full scan.
      </>
    ),
  },
  {
    title: 'Inner join vs left join',
    definition: (
      <>
        A join combines rows from two tables where a column matches. An inner join keeps only rows that matched; a left join keeps every
        row of the left table and fills missing matches with <C>NULL</C>.
      </>
    ),
    example: (
      <div className="space-y-2">
        <p>
          Students: 1 Asha, 2 Ben, 3 Chen. Enrollments: (1, DB101), (1, OS201), (2, DB101), (2, ML301).{' '}
          <C>students JOIN enrollments ON students.id = enrollments.student_id</C> gives{' '}
          <strong className="font-mono tabular-nums text-zinc-100">4</strong> rows: Asha×2, Ben×2.{' '}
          <C>students LEFT JOIN enrollments …</C> gives <strong className="font-mono tabular-nums text-zinc-100">5</strong> rows: the same
          4 plus <C>Chen, NULL</C>.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <JoinTable title="Inner join (4 rows)" rows={[['Asha', 'DB101'], ['Asha', 'OS201'], ['Ben', 'DB101'], ['Ben', 'ML301']]} />
          <JoinTable
            title="Left join (5 rows)"
            rows={[['Asha', 'DB101'], ['Asha', 'OS201'], ['Ben', 'DB101'], ['Ben', 'ML301'], ['Chen', 'NULL']]}
            highlight={4}
          />
        </div>
      </div>
    ),
    gotcha: (
      <>
        <C>LEFT JOIN … WHERE enrollments.course = &apos;DB101&apos;</C> silently drops Chen again, because <C>NULL = &apos;DB101&apos;</C>{' '}
        is not true. Put that condition in the <C>ON</C> clause if you want to keep unmatched students.
      </>
    ),
  },
  {
    title: 'Full scan vs index lookup',
    definition: (
      <>
        A full table scan reads every row and checks the filter. An index is a separate sorted tree of one column&apos;s values, each
        pointing at its row, searched like binary search in about log2(n) comparisons.
      </>
    ),
    example: (
      <>
        10 rows, find one email. Scan: up to <strong className="font-mono tabular-nums text-zinc-100">10</strong> rows checked. Sorted
        index of 10 emails: ceil(log2 10) = ceil(3.32) = <strong className="font-mono tabular-nums text-zinc-100">4</strong> comparisons
        + 1 row fetch. At 1,000,000 rows: scan <strong className="font-mono tabular-nums text-zinc-100">1,000,000</strong> vs ceil(log2
        1,000,000) = <strong className="font-mono tabular-nums text-zinc-100">20</strong> comparisons + 1 fetch ={' '}
        <strong className="font-mono tabular-nums text-zinc-100">21</strong>.
      </>
    ),
    gotcha: (
      <>
        On the 10-row table the saving is 10 vs 5: nothing. Indexes matter when tables are large; the planner may ignore an index on a
        tiny table, and that is correct.
      </>
    ),
  },
  {
    title: 'Selectivity',
    definition: (
      <>
        How many rows match a filter, as a share of the table (<T k="selectivity">selectivity</T>). Few matches = highly selective = an
        index helps. Many matches = a scan is often cheaper, because jumping to scattered rows one by one costs more per row than reading
        them in order.
      </>
    ),
    example: (
      <>
        1,000,000 students. <C>email = &apos;…&apos;</C> matches 1 row (0.0001%): index. <C>dept = &apos;CS&apos;</C> matches 200,000
        rows (20%): fetching 200,000 scattered rows at 10× the per-row cost of a scan (our toy constants) = 2,000,000 units vs 1,000,000
        for the scan. <C>EXPLAIN</C> shows <C>Seq Scan on students</C> even though an index on <C>dept</C> exists.
      </>
    ),
    gotcha: (
      <>
        &quot;Seq Scan&quot; in <C>EXPLAIN</C> is not automatically a bug. Check how many rows match first; if it is a large share, the
        planner made the right call.
      </>
    ),
  },
  {
    title: 'Composite index and the leftmost-prefix rule',
    definition: (
      <>
        <T k="composite">An index on several columns</T>, sorted by the first column, then by the second within each first value (like a
        phone book sorted by surname, then first name). It can only be searched starting from its leftmost column.
      </>
    ),
    example: (
      <div className="space-y-2">
        <p>
          Index on <C>(dept, year)</C> over 10 students sorted as shown below. <C>dept=&apos;CS&apos; AND year=2</C> jumps straight to the
          2 rows; <C>dept=&apos;CS&apos;</C> alone jumps to the 4 CS rows; <C>year=2</C> alone cannot jump, because year-2 rows are
          scattered across departments.
        </p>
        <div className="flex flex-wrap gap-1 font-mono text-xs tabular-nums">
          {(
            [
              ['Bio', 1], ['Bio', 3], ['CS', 1], ['CS', 2], ['CS', 2], ['CS', 4], ['Math', 1], ['Math', 2], ['Math', 3], ['Math', 4],
            ] as [string, number][]
          ).map(([d, y], i) => (
            <span
              key={i}
              className={
                d === 'CS' && y === 2
                  ? 'rounded border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 text-emerald-300'
                  : d === 'CS'
                    ? 'rounded border border-sky-500/40 bg-sky-500/10 px-1.5 py-0.5 text-sky-300'
                    : 'rounded border border-zinc-800 px-1.5 py-0.5 text-zinc-400'
              }
            >
              ({d},{y})
            </span>
          ))}
        </div>
        <p className="text-xs text-zinc-500">Sky = rows a dept-only search jumps to (4). Emerald = rows for dept and year together (2).</p>
      </div>
    ),
    gotcha: (
      <>
        Column order matters. An index on <C>(email, dept)</C> contains <C>dept</C>, but a query on <C>dept</C> alone cannot use it to
        jump.
      </>
    ),
  },
  {
    title: 'Every index costs every write',
    definition: (
      <>
        Each index is its own sorted structure. Every <C>INSERT</C> writes the row and then files a new entry into every index on the
        table, each in its sorted place.
      </>
    ),
    example: (
      <>
        <C>listings</C> with a primary key index plus 3 more indexes: 1 row + 4 index entries ={' '}
        <strong className="font-mono tabular-nums text-zinc-100">5</strong> writes per <C>INSERT</C>. At 1,000 inserts/s that is 5,000
        writes/s instead of 1,000.
      </>
    ),
    gotcha: <>An index nobody queries still pays this cost on every write, and takes space. Delete indexes you don&apos;t use.</>,
  },
  {
    title: 'The N+1 query problem',
    definition: (
      <>
        Your app runs 1 query to get a list, then 1 more per item in a loop: <T k="nplus1">N+1 queries</T>, each paying a round trip,
        where one join would do.
      </>
    ),
    example: (
      <>
        A page shows 50 listings with seller names. Loop version: 1 + 50 = <strong className="font-mono tabular-nums text-zinc-100">51</strong>{' '}
        queries; at 1 ms round trip each (same data center, indicative) that is about{' '}
        <strong className="font-mono tabular-nums text-zinc-100">51 ms</strong> of waiting. One{' '}
        <C>JOIN users ON users.id = listings.seller_id</C>: <strong className="font-mono tabular-nums text-zinc-100">1</strong> query,
        about <strong className="font-mono tabular-nums text-zinc-100">1 ms</strong> plus the same database work.
      </>
    ),
    gotcha: (
      <>
        ORMs (code libraries that turn rows into objects) often do this silently when you access <C>listing.seller</C> inside a loop.
        Count queries per page in your logs.
      </>
    ),
  },
];

function JoinTable({ title, rows, highlight }: { title: string; rows: string[][]; highlight?: number }) {
  return (
    <div className="rounded-md border border-zinc-800 bg-zinc-950 p-1.5">
      <div className="mb-1 text-xs text-zinc-500">{title}</div>
      <table className="w-full text-left font-mono text-xs tabular-nums">
        <thead>
          <tr className="text-zinc-500">
            <th className="font-medium">name</th>
            <th className="font-medium">course</th>
          </tr>
        </thead>
        <tbody className="text-zinc-300">
          {rows.map((r, i) => (
            <tr key={i} className={i === highlight ? 'text-amber-300' : ''}>
              <td>{r[0]}</td>
              <td>{r[1]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const MYTHS: { myth: string; truth: string }[] = [
  {
    myth: 'Adding an index always makes a query faster.',
    truth: 'If the filter matches a large share of rows, the planner scans anyway; meanwhile every INSERT got slower.',
  },
  {
    myth: "Index every column and you've covered every query.",
    truth: 'A query on dept AND year wants one composite index in the right order, and each extra index taxes every write.',
  },
  {
    myth: 'Joins are slow, so fetch rows and loop in the app.',
    truth: 'The loop is the slow part: 51 round trips instead of 1. Databases are built to join.',
  },
  {
    myth: 'Rows come back in primary-key (or insert) order.',
    truth: 'Without ORDER BY, the database may return rows in any order, and the order can change between runs.',
  },
];

// ---- Play ----

export const QUERY_SQL = "SELECT * FROM students WHERE dept = 'CS' AND year = 2;";

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'No index, one student', input: { rows: 1_000_000, index: 'none', match: 'one', extra: 0 } },
  { name: 'Composite, narrow filter', input: { rows: 1_000_000, index: 'deptYear', match: 'p01', extra: 0 } },
  { name: 'Index that stops helping', input: { rows: 1_000_000, index: 'dept', match: 'p5', extra: 3 } },
];

export const CONSTANTS_NOTE =
  'Indicative toy constants: a scanned row costs 0.1 µs; an index comparison or a row fetched by jumping costs 1 µs (10× a scan row); appending a row on INSERT costs 1 µs. Data is assumed to be in memory. Years are spread evenly over 4 years, so dept = CS matches 4× the rows of CS and year 2. The index is counted as a binary tree of ceil(log2 n) comparisons.';

export const MISSIONS: string[] = [
  'Load No index, one student, then set Index to (dept, year): rows examined drop from 1,000,000 to 21 (20 + 1) and query time from 100 ms to 21 µs, while writes per INSERT rise from 1 to 2.',
  'Load Composite, narrow filter, then set Index to (email, dept): the plan falls back to Seq Scan, rows examined jump from 1,020 to 1,000,000 (leftmost-prefix rule), and writes per INSERT stay at 2 because the useless index is still maintained.',
  'Load Index that stops helping, then slide Extra indexes from 3 to 0: writes per INSERT drop from 5 to 2 and INSERT time from 85 µs to 22 µs, while the query stays at 100 ms: those indexes never helped it.',
];

// ---- Compare & Bridge ----

export const RULE_OF_THUMB: string[] = [
  'Index the columns you filter or join on when few rows match, then check with EXPLAIN that the index is actually used.',
  "In a composite index put the columns your queries always filter on first; a query that skips the leading column can't use it.",
  'Every index slows every write: drop unused ones, and replace loops of queries with one join.',
];

export const TOOLS_NOTE = 'Indicative; written from memory, not checked against vendor docs.';

export const TOOLS: { tool: string; kind: string; good: string; watch: string }[] = [
  {
    tool: 'PostgreSQL (oss)',
    kind: 'General-purpose relational database',
    good: 'Rich SQL, many index types, a detailed EXPLAIN',
    watch: 'Foreign keys are not indexed automatically; add the index yourself',
  },
  {
    tool: 'MySQL with InnoDB (oss)',
    kind: 'Popular relational database; InnoDB stores each table sorted by its primary key',
    good: 'Fast primary-key lookups, very widely hosted',
    watch: 'Every secondary index stores the primary key, so a wide primary key makes every index bigger',
  },
  {
    tool: 'SQLite (oss)',
    kind: 'Embedded database in a single file, no server',
    good: 'Phones, desktop apps, tests, small sites',
    watch: 'One writer at a time; not meant for many app servers sharing one database',
  },
  {
    tool: 'Amazon Aurora (aws)',
    kind: 'Managed MySQL- or PostgreSQL-compatible database',
    good: 'Little admin work, same SQL and indexing rules as the engine it mimics',
    watch: 'Billing and some behaviour differ from plain MySQL/PostgreSQL; ties you to AWS',
  },
  {
    tool: 'Google Cloud SQL (gcp)',
    kind: 'Managed MySQL, PostgreSQL or SQL Server',
    good: 'Backups, patching and failover handled for you',
    watch: 'Still one primary machine for writes; you choose and pay for its size',
  },
  {
    tool: 'EXPLAIN / EXPLAIN ANALYZE',
    kind: 'Built-in command that shows the chosen plan',
    good: 'Seeing Seq Scan vs Index Scan and estimated vs actual rows',
    watch: 'EXPLAIN ANALYZE really runs the query; on an UPDATE or DELETE it changes data',
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-13-storage-engines',
  translations: [
    { intuition: 'The catalogue is a sorted tree you search in about 20 steps', mastery: 'B-tree index; read amplification (pages touched per lookup)' },
    { intuition: 'Every new book means a new card in every catalogue', mastery: 'Write amplification × (1 + indexes touched)' },
    { intuition: 'Walking shelves in order is cheaper per book than jumping around', mastery: 'Sequential vs random I/O cost' },
    { intuition: 'An index card points at where the book sits on the shelf', mastery: 'Heap tuple pointer vs clustered primary-key index (InnoDB)' },
    { intuition: 'Re-shelving a book under a new author means re-filing its cards', mastery: 'Non-HOT update: new entry in every index' },
  ],
  changes: [
    'The tree no longer fits in memory, so each level becomes a disk page read and lookups are counted in pages and I/Os, not comparisons.',
    'Write volume makes index upkeep the bottleneck: each extra index multiplies bytes written, and the storage engine is chosen for its write vs read cost.',
    'Updates leave old row versions and dead index entries behind that background cleanup must remove; when cleanup falls behind, everything slows.',
  ],
};

// ---- Practice ----

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${ID}-q1`,
    kind: 'scenario',
    question: (
      <>
        An order history page shows 20 orders with each customer&apos;s name. The code runs one query for the orders, then one query per
        order to fetch the customer. Each query is a 2 ms round trip. The page is slow. What is the best fix?
      </>
    ),
    options: [
      { id: 'a', text: <>Add an index on <C>orders.created_at</C>.</> },
      { id: 'b', text: <>Fetch orders and customer names in one query with <C>JOIN customers ON customers.id = orders.customer_id</C>.</>, correct: true },
      { id: 'c', text: 'Move the database to a bigger server.' },
      { id: 'd', text: <>Add an index on <C>customers.name</C>.</> },
    ],
    hint: 'Count the queries per page, then multiply by the round trip.',
    explanation: (
      <>
        The page runs 1 + 20 = 21 queries × 2 ms = 42 ms of round trips; one join (B) makes it 1 × 2 ms = 2 ms. An index on{' '}
        <C>created_at</C> (A) speeds up a filter the loop doesn&apos;t have. A bigger server (C) does not shorten 21 network round trips.
        An index on <C>customers.name</C> (D) doesn&apos;t help: the lookups are by <C>id</C>, which the primary key already indexes.
      </>
    ),
  },
  {
    id: `${ID}-q2`,
    kind: 'scenario',
    question: (
      <>
        <C>orders</C> has 1,000,000 rows and an index on <C>status</C>. <C>WHERE status = &apos;delivered&apos;</C> matches 900,000 rows,
        and <C>EXPLAIN</C> shows <C>Seq Scan on orders</C>. Why?
      </>
    ),
    options: [
      { id: 'a', text: 'The index is broken and must be rebuilt.' },
      { id: 'b', text: 'Fetching 900,000 scattered rows through the index costs more than reading all 1,000,000 in order, so the planner chose the scan.', correct: true },
      { id: 'c', text: 'Indexes only work on number columns, not text.' },
      { id: 'd', text: <><C>SELECT</C> queries always scan; indexes are only used by <C>UPDATE</C>.</> },
    ],
    hint: 'What share of the table matches?',
    explanation: (
      <>
        90% of rows match, far past the point where jumping row by row is cheaper than a sequential read; with this chapter&apos;s toy
        constants that is 900,000 × 1 µs = 900 ms vs 1,000,000 × 0.1 µs = 100 ms (B). Nothing suggests a broken index (A); the planner is
        behaving correctly. Text columns are indexed all the time (C), e.g. email. <C>SELECT</C> uses indexes whenever they are cheaper
        (D), as in an email lookup.
      </>
    ),
  },
  {
    id: `${ID}-q3`,
    kind: 'scenario',
    question: (
      <>
        A marketplace has a composite index on <C>listings(seller_id, created_at)</C>. Which query <strong>cannot</strong> use it to jump
        to the matching rows?
      </>
    ),
    options: [
      { id: 'a', text: <C>WHERE seller_id = 7</C> },
      { id: 'b', text: <C>WHERE seller_id = 7 AND created_at &gt; &apos;2026-11-01&apos;</C> },
      { id: 'c', text: <C>WHERE created_at &gt; &apos;2026-11-01&apos;</C>, correct: true },
      { id: 'd', text: <C>WHERE seller_id = 7 ORDER BY created_at DESC</C> },
    ],
    hint: 'The index is sorted by seller_id first.',
    explanation: (
      <>
        Without <C>seller_id</C>, the rows after November 1 are scattered across every seller&apos;s section of the index, so C needs a
        scan (leftmost-prefix rule). A uses the leading column. B uses both columns in order. D jumps to seller 7, whose entries are
        already sorted by <C>created_at</C>, so it reads them in order without a separate sort.
      </>
    ),
  },
  {
    id: `${ID}-q4`,
    kind: 'scenario',
    question: (
      <>
        Students: 1 Asha, 2 Ben, 3 Chen. Enrollments: (1, DB101), (1, OS201), (2, DB101), (2, ML301). Which query lists exactly the
        students with no enrollments?
      </>
    ),
    options: [
      { id: 'a', text: <C>SELECT s.name FROM students s JOIN enrollments e ON s.id = e.student_id</C> },
      { id: 'b', text: <C>SELECT s.name FROM students s LEFT JOIN enrollments e ON s.id = e.student_id WHERE e.student_id IS NULL</C>, correct: true },
      { id: 'c', text: <C>SELECT s.name FROM students s LEFT JOIN enrollments e ON s.id = e.student_id WHERE e.course = &apos;DB101&apos;</C> },
      { id: 'd', text: <C>SELECT s.name FROM students s JOIN enrollments e ON s.id = e.student_id WHERE e.course IS NULL</C> },
    ],
    hint: 'Which join keeps a student who matched nothing, and what does that row look like?',
    explanation: (
      <>
        The left join keeps Chen with <C>NULL</C> enrollment columns, and <C>IS NULL</C> keeps only him: 1 row (B). The inner join (A)
        returns 4 rows, Asha and Ben twice each, and never Chen. C filters on the right table in <C>WHERE</C>, which drops Chen and
        returns Asha and Ben. D&apos;s inner join has already dropped Chen, and no matched row has a <C>NULL</C> course, so it returns 0
        rows.
      </>
    ),
  },
];

export const DESIGN = {
  id: `${ID}-design`,
  title: 'Mini design: CampusSwap',
  prompt: (
    <>
      <strong className="font-medium text-zinc-100">CampusSwap</strong>, a campus marketplace. 10,000 users; about 50,000 listings spread
      over 20 categories; about 500 new listings a day. At peak, per second: 50 &quot;browse a category, newest first, 20 per page&quot;
      queries (each showing seller names), 5 &quot;all listings by this seller&quot; queries, 100 &quot;open listing by id&quot; queries,
      and a few logins by email. Give the tables and keys, the indexes you would add, and at least two indexes you would{' '}
      <strong className="font-medium text-zinc-100">not</strong> add, with rows-examined arithmetic.
    </>
  ),
  requirements: [
    'One relational database',
    'Every peak query examines fewer than 100 rows',
    'No N+1 on the browse page',
  ],
  walkthrough: [
    <>
      <strong className="font-medium text-zinc-100">Tables and keys.</strong> <C>users(id PK, email UNIQUE, name, created_at)</C>;{' '}
      <C>categories(id PK, name)</C> with 20 rows; <C>listings(id PK, seller_id FK → users.id, category_id FK → categories.id, title,
      price_cents, status, created_at)</C>.
    </>,
    <>
      <strong className="font-medium text-zinc-100">Open listing by id (100/s).</strong> The primary key is already an index:
      ceil(log2 50,000) = ceil(15.61) = <strong className="font-mono tabular-nums">16</strong> comparisons + 1 fetch ={' '}
      <strong className="font-mono tabular-nums">17</strong> rows examined (2^16 = 65,536 ≥ 50,000). Nothing to add.
    </>,
    <>
      <strong className="font-medium text-zinc-100">Browse a category, newest first (50/s).</strong> Add composite index{' '}
      <C>(category_id, created_at)</C>. Each category holds about 50,000 / 20 = 2,500 listings, already sorted by time inside the index:
      16 comparisons + 20 rows = <strong className="font-mono tabular-nums">36</strong> examined. With only <C>(category_id)</C>: 16 +
      2,500 then a sort to pick 20 = 2,516 examined. With no index: 50,000 + sort.
    </>,
    <>
      <strong className="font-medium text-zinc-100">Seller&apos;s listings (5/s).</strong> Add <C>(seller_id)</C> (PostgreSQL
      won&apos;t create it for the foreign key). Average 50,000 / 10,000 = 5 listings per seller: 16 + 5 ={' '}
      <strong className="font-mono tabular-nums">21</strong> examined vs 50,000.
    </>,
    <>
      <strong className="font-medium text-zinc-100">Login by email.</strong> The <C>UNIQUE</C> constraint on <C>email</C> creates an
      index: ceil(log2 10,000) = ceil(13.29) = <strong className="font-mono tabular-nums">14</strong> + 1 ={' '}
      <strong className="font-mono tabular-nums">15</strong> examined.
    </>,
    <>
      <strong className="font-medium text-zinc-100">Seller names on the browse page.</strong> One query:{' '}
      <C>listings JOIN users ON users.id = listings.seller_id</C> filtered by category, <C>LIMIT 20</C>. Each of the 20 joined rows uses
      the users primary key (14 + 1). The loop version would be 1 + 20 = 21 round trips; at 1 ms each (indicative) that is 21 ms vs 1 ms.
    </>,
    <>
      <strong className="font-medium text-zinc-100">Indexes not to add.</strong> <C>(status)</C>: about 90% of listings are{' '}
      <C>active</C>, so an index on it is never selective. <C>(title)</C> for &quot;contains bike&quot;:{' '}
      <C>LIKE &apos;%bike%&apos;</C> starts with a wildcard, so a sorted index can&apos;t jump to it. A separate{' '}
      <C>(category_id)</C>: the composite already covers that prefix. <C>(price_cents)</C> alone: no stated query filters on price.
    </>,
    <>
      <strong className="font-medium text-zinc-100">Write cost.</strong> <C>listings</C> keeps 3 indexes (PK,{' '}
      <C>(category_id, created_at)</C>, <C>(seller_id)</C>): 1 + 3 = <strong className="font-mono tabular-nums">4</strong> writes per
      insert. 500 inserts/day × 4 = 2,000 writes/day: negligible.
    </>,
    <>
      <strong className="font-medium text-zinc-100">Sanity check with the sandbox constants.</strong> A full scan of 50,000 rows is
      50,000 × 0.1 µs = 5 ms (indicative), so without the browse index, 50 browses/s cost 50 × 5 ms = 250 ms of database time per second.
      With it: 50 × 36 µs = 1.8 ms. The index buys headroom, not just speed.
    </>,
  ] as ReactNode[],
  rubric: [
    'You tied every index to a named query, and every query to a rows-examined number you can recompute.',
    'You put the equality column (category_id) before the sort column (created_at) in the composite index.',
    'You named at least two indexes you would not add, with a reason (low selectivity, leading wildcard, redundant prefix, no query).',
    'You used a join, not a loop, for seller names, and counted the write cost per insert.',
  ],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'Table', def: DEFS.table },
  { term: 'Primary key', def: DEFS.pk },
  { term: 'Foreign key', def: 'A column that must hold a primary-key value from another table, linking the two (enrollments.student_id → students.id).' },
  { term: 'Join', def: DEFS.join },
  { term: 'Full table scan', def: DEFS.scan },
  { term: 'Index', def: DEFS.index },
  { term: 'Selectivity', def: DEFS.selectivity },
  { term: 'Composite index', def: DEFS.composite },
  { term: 'Query planner', def: DEFS.planner },
  { term: 'N+1 query problem', def: DEFS.nplus1 },
];
