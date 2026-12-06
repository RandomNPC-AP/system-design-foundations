import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

const ID = 'f05-nosql-101';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  access:
    'One question your app asks the database, with what it looks up, by which key and how often (e.g. "profile + latest 10 posts, 20 per second").',
  kv: 'A database that only gets, puts and deletes a value by its key and never looks inside the value, like a hash map on a server.',
  doc: 'A database that keeps one JSON-like document per id, with nested fields and lists, and can filter and index fields inside it.',
  sor: "The database doesn't check a record's shape when it is written; your code interprets (and must handle missing fields in) each record when it reads it.",
  embed:
    'Putting related data inside its parent record (posts inside the user document) instead of referencing it by id in a separate record.',
  wide: 'A database that groups rows into partitions by a partition key and keeps each partition\'s rows sorted by a clustering key.',
  pkey: 'The key that decides which partition (and, at scale, which machine) a row lives in; every read must name it.',
  ckey: 'The key that sorts rows inside one partition, so "latest 10" is a read of the first 10 rows (DynamoDB calls it a sort key).',
  graph: 'A database of nodes and the edges between them, where each node keeps its edges so queries can walk several hops.',
  denorm: 'Storing the same fact in more than one place so reads are one step, at the price of writing every copy on every change.',
} as const;

type DefKey = keyof typeof DEFS;

function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const C = ({ children }: { children: ReactNode }) => <code className="font-mono text-xs">{children}</code>;
const B = ({ children }: { children: ReactNode }) => (
  <strong className="font-mono tabular-nums text-zinc-100">{children}</strong>
);

export const PREREQS: ReactNode[] = [
  <>From F04: tables, primary keys, joins, and why an index beats a full scan. This chapter compares everything against that SQL baseline.</>,
  <>
    You know hash maps (<C>map.get(&quot;asha&quot;)</C> takes about one step whether it holds 3 entries or 10 million) and JSON objects
    with nested lists.
  </>,
  <>From F01: every request to a database is a round trip; two requests where the second needs the first&apos;s answer cost two round trips.</>,
];

export const ANALOGY: ReactNode = (
  <>
    Think about how a busy house keeps track of things. Coats go to a coat-check counter where you get a numbered ticket, and you only
    get your coat back by showing that ticket (<T k="kv">key-value</T>); each person has one folder in the filing cabinet with
    everything about them inside (<T k="doc">document</T>), and the household ledger gives each family its own section with entries
    sorted by date (<T k="wide">wide-column</T>). On the corkboard, pins for people are joined by string to show who knows whom, so you
    can follow the string from friend to friend (<T k="graph">graph</T>).
  </>
);

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: (
      <>
        In F04 every fact lives once, in a table, and a join stitches facts together for each question. That is flexible, but once data
        is spread over many machines (F10), a join may have to visit several of them on every request. Some data also fits rows badly:
        products with different fields, or friendships many hops deep.
      </>
    ),
  },
  {
    label: 'Fix',
    body: (
      <>
        NoSQL databases store data in the shape of the question you ask most: one value per key, one document per thing, one sorted
        section per owner, or people joined by edges. Your main request becomes a single read.
      </>
    ),
  },
  {
    label: 'When not to use it',
    body: (
      <>
        If you can&apos;t list your main questions yet, or you need ad-hoc reports, joins or updates to many records at once, start with
        SQL. At 10,000 users one relational database is usually plenty.
      </>
    ),
  },
];

export const TOY_DATASET: ReactNode = (
  <>
    A tiny social app. Users: <strong className="font-medium text-zinc-100">Asha, Ben, Chen</strong>. Posts: Asha wrote p1 (Mon), p2
    (Tue), p3 (Wed); Ben wrote p4; Chen wrote p5 (5 posts). Friendships: Asha–Ben and Ben–Chen.
  </>
);

export const TOY_REQUESTS: ReactNode[] = [
  <>
    <strong className="font-medium text-zinc-100">R1:</strong> &quot;Show Asha&apos;s profile with her 2 latest posts&quot; → Asha, p3, p2.
  </>,
  <>
    <strong className="font-medium text-zinc-100">R2:</strong> &quot;Who are friends of Asha&apos;s friends?&quot; → Asha&apos;s friend is
    Ben; Ben&apos;s friends are Asha and Chen; drop Asha herself → <strong className="font-medium text-zinc-100">Chen</strong>.
  </>,
];

export const TRACE_TITLE = "Request R1: SELECT * FROM user_page WHERE user_id = 'asha' LIMIT 2;";

export const TRACE_SETUP: ReactNode = (
  <>
    Toy setup: a <T k="wide">wide-column</T> table <C>user_page</C> with <T k="pkey">partition key</T> <C>user_id</C> and{' '}
    <T k="ckey">clustering key</T> <C>created_at</C> (newest first). Asha&apos;s profile is stored as columns shared by her whole
    partition.
  </>
);

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Name the partition',
    detail: (
      <>
        The query gives the partition key <C>asha</C>. Like <C>map.get(&quot;asha&quot;)</C>, the store goes straight to Asha&apos;s
        section: Ben&apos;s and Chen&apos;s sections (2 of 3) are never looked at.
      </>
    ),
  },
  {
    label: 'Rows already sorted',
    detail: (
      <>
        Inside Asha&apos;s partition the 3 post rows were stored sorted by <C>created_at</C>, newest first: p3 (Wed), p2 (Tue), p1 (Mon).
        No sorting happens now.
      </>
    ),
  },
  {
    label: 'Stop at 2',
    detail: (
      <>
        <C>LIMIT 2</C> reads p3 and p2 and stops. p1 is never read: <B>2</B> post rows.
      </>
    ),
  },
  {
    label: 'Add the profile',
    detail: (
      <>
        Asha&apos;s profile columns live with the partition: <B>1</B> more record. Total: 1 + 2 = <B>3</B> records, <B>1</B> round trip,
        no join.
      </>
    ),
  },
  {
    label: 'The price',
    detail: (
      <>
        Opening a single post by id can&apos;t use this table (its key is <C>user_id</C>), so each new post is also written to{' '}
        <C>posts_by_id</C>: <B>2</B> writes per post instead of SQL&apos;s 1.
      </>
    ),
  },
];

// ---- Same data, four shapes ----

export const SHAPES_NOTE =
  'Round trips (dependent requests) / records read, for R1 and R2 on the toy dataset. A batch get of several known keys counts as one round trip.';

export const SHAPES: { model: string; stored: ReactNode; r1: ReactNode; r2: ReactNode }[] = [
  {
    model: 'Relational (F04)',
    stored: (
      <>
        <C>users</C> 3 rows, <C>posts</C> 5 rows, <C>friendships</C> 4 rows (each friendship stored both ways)
      </>
    ),
    r1: (
      <>
        <B>1 / 3</B>: one join, 1 user + 2 posts
      </>
    ),
    r2: (
      <>
        <B>1 / 3</B>: one self-join, Asha&apos;s 1 friendship row + Ben&apos;s 2
      </>
    ),
  },
  {
    model: 'Key-value',
    stored: (
      <>
        <C>user:asha</C> → <C>{'{name, posts:[p3,p2,p1], friends:[ben]}'}</C>; <C>post:p1</C> … <C>post:p5</C>
      </>
    ),
    r1: (
      <>
        <B>2 / 3</B>: get <C>user:asha</C>, then get p3 and p2 together
      </>
    ),
    r2: (
      <>
        <B>2 / 2</B>: get <C>user:asha</C>, then get <C>user:ben</C>
      </>
    ),
  },
  {
    model: 'Document',
    stored: <>Asha&apos;s document embeds her 3 posts and <C>friends:[ben]</C></>,
    r1: (
      <>
        <B>1 / 1</B>: one document holding all 3 posts; you show 2
      </>
    ),
    r2: (
      <>
        <B>2 / 2</B>: Asha&apos;s document, then Ben&apos;s
      </>
    ),
  },
  {
    model: 'Wide-column',
    stored: (
      <>
        <C>user_page[asha]</C>: profile + p3, p2, p1 newest first; <C>friends_by_user[asha]</C>: ben; <C>friends_by_user[ben]</C>: asha,
        chen
      </>
    ),
    r1: (
      <>
        <B>1 / 3</B>: profile + 2 sorted rows
      </>
    ),
    r2: (
      <>
        <B>2 / 3</B>: 1 row from Asha&apos;s partition, then 2 from Ben&apos;s
      </>
    ),
  },
  {
    model: 'Graph',
    stored: <>8 nodes (3 users, 5 posts); 2 FRIEND edges, 5 POSTED edges</>,
    r1: (
      <>
        <B>1 / 7</B>: Asha + 3 POSTED edges + 3 posts, sort, keep 2
      </>
    ),
    r2: (
      <>
        <B>1 / 4</B>: Asha + 1 edge to Ben + Ben&apos;s 2 edges
      </>
    ),
  },
];

export const SHAPES_NOTICE =
  'What to notice: the document wins R1 (1 record), SQL and graph answer R2 in one round trip, and key-value needs 2 round trips for both because your app does the joining.';

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: 'Start from your access patterns',
    definition: (
      <>
        An <T k="access">access pattern</T> is one question your app asks the database: what it looks up, by which key, and how often.
        NoSQL design starts from this list, because the data is stored in the shape of those questions.
      </>
    ),
    example: (
      <>
        The toy app&apos;s list: open a post by id (30 per second), Asha-style profile + latest 2 posts (20/s), friends of friends (1/s),
        new post (2/s). That is 30 + 20 + 1 = <B>51</B> reads to <B>2</B> writes, about 25 to 1, so storing data ready to read pays off.
      </>
    ),
    gotcha: (
      <>
        A question missing from your list (&quot;which users live in Pune?&quot;) may later need a read of every record or a new copy of
        the data. SQL lets you ask it anyway.
      </>
    ),
  },
  {
    title: 'Key-value store',
    definition: (
      <>
        A key-value store keeps one value per key and offers get, put and delete by key, nothing else. It never looks inside the value:
        think of a hash map that lives on a server.
      </>
    ),
    example: (
      <>
        <C>{"put('user:asha', {name: 'Asha', posts: ['p3','p2','p1'], friends: ['ben']})"}</C>. <C>get(&apos;user:asha&apos;)</C> is one
        lookup with 3 users or 10,000,000. R1: get <C>user:asha</C>, then get <C>post:p3</C> and <C>post:p2</C> together = <B>2</B> round
        trips, <B>3</B> records.
      </>
    ),
    gotcha: (
      <>
        &quot;Users in Pune&quot; has no key. You read every value: 100,000 users at 1,000 per page = <B>100</B> round trips. If you need
        it, keep a second key (<C>city:pune</C> → list of user ids) and update it on every change.
      </>
    ),
  },
  {
    title: 'Document store and schema-on-read',
    definition: (
      <>
        A document store keeps one JSON-like document per id, with nested fields and lists, and can filter and index fields inside it.
        Documents in one collection need not share a shape: the database doesn&apos;t check one, and your code interprets each document
        when it reads it (<T k="sor">schema-on-read</T>).
      </>
    ),
    example: (
      <>
        <C>{"{_id: 'asha', name: 'Asha', friends: ['ben'], posts: [{id: 'p3', day: 'Wed'}, {id: 'p2', day: 'Tue'}, {id: 'p1', day: 'Mon'}]}"}</C>
        . R1 = <B>1</B> read of <B>1</B> document. Ben&apos;s document also has <C>city: &apos;Pune&apos;</C>; Asha&apos;s doesn&apos;t, and
        the store accepts both.
      </>
    ),
    gotcha: (
      <>
        Your code must handle the missing field: <C>user.city.toUpperCase()</C> crashes on Asha&apos;s document. The schema
        didn&apos;t disappear; it moved into every piece of code that reads.
      </>
    ),
  },
  {
    title: 'Embedding vs referencing',
    definition: (
      <>
        <T k="embed">Embedding</T> puts related data inside the parent document (posts inside the user). Referencing stores it
        separately and keeps only an id (each post has <C>authorId: &apos;asha&apos;</C>). Embed what is small, bounded and read
        together; reference what grows without limit.
      </>
    ),
    example: (
      <>
        Posts are 1 KB, the profile 1 KB (indicative). Asha with 3 embedded posts: 1 + 3 = <B>4 KB</B>, one read. With 1,000 posts: 1 +
        1,000 = <B>1,001 KB</B> loaded to show 10, and every new post rewrites that document. Referenced: 1 KB profile + 10 posts ={' '}
        <B>11 KB</B> over 2 round trips.
      </>
    ),
    gotcha: (
      <>
        Stores cap one record&apos;s size (DynamoDB 400 KB, Firestore 1 MiB, MongoDB 16 MB; indicative). A list that grows forever hits
        the cap eventually: &quot;unbounded&quot; is the signal to reference.
      </>
    ),
  },
  {
    title: 'Wide-column store: partition key and clustering key',
    definition: (
      <>
        A wide-column store groups rows into partitions by a partition key and keeps the rows inside each partition sorted by a
        clustering key (DynamoDB calls it a sort key). A read names one partition and, optionally, a range of its sorted rows. The
        partition key also decides which machine holds the data (see F10).
      </>
    ),
    example: (
      <>
        <C>user_page</C>: partition key <C>user_id</C>, clustering key <C>created_at</C> newest first.{' '}
        <C>WHERE user_id = &apos;asha&apos; LIMIT 2</C> → p3, p2 → stop: <B>1</B> round trip, <B>3</B> records, no sort. Friends live in a
        second table, <C>friends_by_user</C>, and posts by id in a third, <C>posts_by_id</C>: one table per question.
      </>
    ),
    gotcha: (
      <>
        You can only ask by the key. &quot;Posts mentioning exams&quot; needs yet another table or a read of every partition. Design the
        table for each query, not the query for the table.
      </>
    ),
  },
  {
    title: 'Graph database',
    definition: (
      <>
        A graph database stores nodes (people, posts) and edges between them (FRIEND, POSTED), and each node keeps its own edges, so a
        query walks from node to node. It is built for multi-hop questions: friends of friends, &quot;how am I connected to Dev?&quot;.
      </>
    ),
    example: (
      <>
        R2: Asha → 1 FRIEND edge → Ben → Ben&apos;s 2 FRIEND edges → Asha, Chen; drop Asha → Chen. <B>4</B> records, <B>1</B> query:{' '}
        <C>{"MATCH (a:User {name: 'Asha'})-[:FRIEND*2]-(f) WHERE f <> a RETURN DISTINCT f.name"}</C>. For 3 hops change <C>*2</C> to{' '}
        <C>*3</C>; in SQL you write one more self-join per hop.
      </>
    ),
    gotcha: (
      <>
        Friends of friends grows as N²: 100 friends × 100 each = <B>10,000</B> edges. Graphs are also weak at &quot;show the 10 latest of
        1,000 posts&quot;: edges have no order, so all 1,000 posts are read and sorted.
      </>
    ),
  },
  {
    title: 'Denormalisation means duplicate writes',
    definition: (
      <>
        <T k="denorm">Denormalisation</T> stores the same fact in more than one place so each read finds everything in one spot. The
        price: every change must write every copy, and your code, not the database, keeps the copies in agreement.
      </>
    ),
    example: (
      <>
        Wide-column: a new post goes into <C>user_page</C> and <C>posts_by_id</C>: <B>2</B> writes instead of SQL&apos;s <B>1</B>. If each
        of Asha&apos;s 3 posts also stores her name for display, renaming her costs 1 profile + 3 posts = <B>4</B> writes; with 2,000
        posts, <B>2,001</B>.
      </>
    ),
    gotcha: (
      <>
        If the rename job stops after 1,200 of 2,000 posts, 800 still show the old name. Some stores can&apos;t change many records
        all-or-nothing (multi-record transactions, F18), so plan a job that finds and fixes stale copies.
      </>
    ),
  },
  {
    title: 'What you give up, and when SQL is still the default',
    definition: (
      <>
        NoSQL stores give up some of SQL&apos;s flexibility: questions on any column, joins done by the database, and in some stores
        changes to several records as one unit. In return, the questions you planned are answered in one read.
      </>
    ),
    example: (
      <>
        &quot;Users in Pune&quot;, 100,000 users: SQL answers in one query (a full scan, or after <C>CREATE INDEX</C> about ceil(log2
        100,000) = <B>17</B> steps + the matches, F04). Key-value: <B>100</B> round trips reading every value. R2: SQL 1 query; key-value
        2 round trips plus merging lists in your app.
      </>
    ),
    gotcha: (
      <>
        At 10,000 users the data fits on one machine; pick SQL when your questions are still changing, or you need reports or
        multi-record updates. Move one specific access pattern to NoSQL when you can name it and measure it.
      </>
    ),
  },
];

export const MYTHS: { myth: string; truth: string }[] = [
  {
    myth: '"NoSQL means no schema."',
    truth:
      "The database doesn't check one, but your code still assumes one: a document missing city crashes code that expects it. The schema moved into every reader (schema-on-read).",
  },
  {
    myth: '"NoSQL is faster than SQL."',
    truth:
      'Only for the questions it was designed around. Ask a key-value store something it has no key for and it reads every value: 100 round trips for 100,000 users.',
  },
  {
    myth: '"Any data with relationships needs a graph database."',
    truth:
      'All data has relationships. SQL handles one or two hops with joins in one query; a graph pays off when hops are many or of unknown depth ("how am I connected to Dev?").',
  },
  {
    myth: '"Embed everything: one read is always best."',
    truth:
      'One read of a document that embeds 1,000 posts loads about 1 MB to show 10, and every new post rewrites it. Embed what is small and bounded.',
  },
];

// ---- Play ----

export const CONCEPT: ReactNode = (
  <>
    The same tiny social app as Learn, scaled up by two controls. You pick a data model and the main question; the sandbox counts what one
    request costs. One idea: <strong className="font-medium text-zinc-100">every model answers &quot;get by key&quot; in one step; each
    model is cheap only for the questions its shape was built for, and every extra copy costs a write.</strong>
  </>
);

export const LAYOUT_NOTE =
  'Every user has exactly N posts and N friends. The profile page shows the latest L = min(10, N) posts. All sizes are indicative toy constants: profile 1 KB, post 1 KB, id or link 0.1 KB.';

export const LAYOUTS: { model: string; key: 'relational' | 'keyValue' | 'document' | 'wideColumn' | 'graph'; layout: ReactNode }[] = [
  {
    model: 'Relational',
    key: 'relational',
    layout: (
      <>
        <C>users(id PK, name, city)</C>, <C>posts(id PK, user_id, created_at, body)</C> with index <C>(user_id, created_at)</C>,{' '}
        <C>friendships(user_id, friend_id)</C> with primary key <C>(user_id, friend_id)</C>. No index on <C>city</C>.
      </>
    ),
  },
  {
    model: 'Key-value',
    key: 'keyValue',
    layout: (
      <>
        <C>user:&lt;id&gt;</C> → profile + list of N post ids (newest first) + list of N friend ids; <C>post:&lt;id&gt;</C> → post. Get /
        put / batch-get by key only.
      </>
    ),
  },
  {
    model: 'Document',
    key: 'document',
    layout: (
      <>
        Collection <C>users</C>: each document embeds the profile, <strong className="font-medium text-zinc-100">all N posts</strong>{' '}
        (newest first) and N friend ids; an index on embedded <C>posts.id</C> lets you open a post by id. (The naive embed-everything
        design, on purpose.)
      </>
    ),
  },
  {
    model: 'Wide-column',
    key: 'wideColumn',
    layout: (
      <>
        <C>users_by_id</C> (partition <C>user_id</C>); <C>user_page</C> (partition <C>user_id</C>, clustering <C>created_at</C> newest
        first, profile as shared columns); <C>posts_by_id</C> (partition <C>post_id</C>); <C>friends_by_user</C> (partition{' '}
        <C>user_id</C>, clustering <C>friend_id</C>).
      </>
    ),
  },
  {
    model: 'Graph',
    key: 'graph',
    layout: (
      <>
        Nodes <C>User</C>, <C>Post</C> (indexed by id); edges <C>FRIEND</C>, <C>POSTED</C>, kept with each node.
      </>
    ),
  },
];

export const CITY_NOTE = '"Filter by city" means users where city = \'Pune\': a question nobody planned a key or index for.';

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'Profile page, document fits', input: { model: 'document', query: 'profile', items: 10, users: 100_000 } },
  { name: 'Document that never stops growing', input: { model: 'document', query: 'profile', items: 400, users: 100_000 } },
  { name: 'Ad-hoc question on a key-value store', input: { model: 'keyValue', query: 'city', items: 10, users: 100_000 } },
];

export const CONSTANTS_NOTE =
  'Indicative toy constants: round trips count dependent requests (a batch get of known keys, or parallel reads of known partitions, is one). Data read is the whole size of every record loaded, even if the app keeps only part. A key-value scan returns 1,000 values per round trip. Write counts ignore index upkeep (F04). Verdict: good = 1 round trip, at most 1,000 records and 100 KB; poor = unsupported, 3+ round trips, over 1,000,000 records, over 10 MB, or a record over 400 KB; otherwise okay.';

export const MISSIONS: string[] = [
  'Load Profile page, document fits, then set Main query to Friends of friends: round trips go from 1 to 2, records from 1 to 11, data from 12 KB to 132 KB (11 documents × 12 KB, embedded posts included), fit good → okay. Now set Model to Graph: 1 round trip, 111 records (1 + 10 + 100), 12 KB (1 + 0.1 × 110), good.',
  'Load Document that never stops growing, then set Model to Wide-column: data drops from 441 KB to 11 KB (1 + 10), records rise from 1 to 11, fit goes poor → good, and writes per new post rise from 1 to 2: you traded a growing document for a duplicate write.',
  'Load Ad-hoc question on a key-value store, then set Users to 10M: round trips go from 100 to 10,000, records from 100,000 to 10,000,000, data from 300 MB to 30 GB. Now set Main query to Open post by id: 1 round trip, 1 record, 1 KB, good, at 10 million users. Key lookups don\'t grow with the data; questions without a key do.',
];

// ---- Compare & Bridge ----

export const RULE_OF_THUMB: string[] = [
  "List your top access patterns first; if you can't, or you need ad-hoc questions and joins, start with SQL.",
  'Match the shape to the main question: by key → key-value; whole record by id → document; one owner\'s list sorted by time → wide-column; many-hop relationships → graph.',
  'Embed what is small and read together, reference what grows without limit, and count every duplicate copy as one more write.',
];

export const TOOLS_NOTE = 'Indicative; from memory, not verified against sources.';

export const TOOLS: { tool: string; kind: string; good: string; watch: string }[] = [
  {
    tool: 'Amazon DynamoDB (aws)',
    kind: 'Managed key-value and document store with partition key + sort key',
    good: 'Predictable single-key and key-range reads at any size; no servers to run',
    watch: 'Items are capped at 400 KB; Scan reads the whole table; plan access patterns (and secondary indexes) up front',
  },
  {
    tool: 'MongoDB (oss)',
    kind: 'Document store: JSON-like documents in collections',
    good: 'Flexible, nested documents; secondary indexes on any field; ad-hoc filters',
    watch: '16 MB document cap; lists that grow forever inside a document; no schema check unless you add validation',
  },
  {
    tool: 'Apache Cassandra (oss)',
    kind: 'Wide-column store: partitions sorted by clustering key',
    good: 'Very high write rates; time-ordered rows per key',
    watch: 'Queries must name the partition key; ALLOW FILTERING scans; one table per query; very large partitions hurt',
  },
  {
    tool: 'Neo4j (oss)',
    kind: 'Graph database queried with Cypher',
    good: 'Multi-hop questions: friends of friends, shortest connection, recommendations',
    watch: 'Not built for whole-dataset scans and totals; one node with millions of edges is slow to walk',
  },
  {
    tool: 'Redis (oss), as a key-value store',
    kind: 'In-memory key-value store with lists, sets and sorted sets as values',
    good: 'Very fast gets and puts by key (sub-millisecond, indicative)',
    watch: 'Data must fit in RAM; finding values without a key means SCAN over every key',
  },
  {
    tool: 'Google Cloud Firestore (gcp)',
    kind: 'Managed document store with live updates to apps',
    good: 'Mobile/web apps that listen to documents; little backend code',
    watch: '1 MiB document cap; no joins; many queries need an index you create first; billed per document read',
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-02-distributed-kv-store',
  translations: [
    { intuition: '"You only get your coat back by showing the ticket"', mastery: 'Key-based get/put API; the key is hashed to a token' },
    { intuition: '"The ticket number also tells you which counter holds your coat"', mastery: 'Partition key → token range → owning node (placement, F10)' },
    { intuition: '"Each coat is kept at three counters in case one closes"', mastery: 'Replication factor RF = 3 with QUORUM reads and writes (F09/F11)' },
    { intuition: '"Counters keep checking which of them are still open"', mastery: 'Gossip membership and failure detection (heartbeats, phi-accrual)' },
    { intuition: '"Two counters compare their lists to spot a missing coat"', mastery: 'Anti-entropy repair with Merkle trees' },
    { intuition: '"Opening a new counter means carrying coats over to it"', mastery: 'Bootstrap streaming and rebalancing, throttled to protect live traffic' },
  ],
  changes: [
    'The data no longer fits one machine, so the partition key decides where every record lives, and one very popular key can overload its machine.',
    'With dozens of machines, some fail or restart every week, so the store keeps several copies, tracks who is alive and repairs copies that disagree.',
    'Adding or replacing a machine moves terabytes: doing it fast slows live requests, doing it slowly leaves you short of capacity for hours.',
  ],
};

// ---- Practice ----

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${ID}-q1`,
    kind: 'scenario',
    question: (
      <>
        A chat app has 1,000,000 conversations. The main question is &quot;show the 50 newest messages in this conversation&quot;, and new
        messages arrive constantly. Which design fits best?
      </>
    ),
    options: [
      { id: 'a', text: 'Key-value: one key per conversation whose value is the list of all its messages.' },
      {
        id: 'b',
        text: (
          <>
            Wide-column: partition key <C>conversation_id</C>, clustering key <C>sent_at</C> newest first, read with <C>LIMIT 50</C>.
          </>
        ),
        correct: true,
      },
      { id: 'c', text: <>Graph: each message is a node linked to the previous one by a <C>NEXT</C> edge.</> },
      { id: 'd', text: 'Document: one document per conversation that embeds every message.' },
    ],
    hint: 'Which design reads exactly 50 rows that are already in order, however long the conversation gets?',
    explanation: (
      <>
        B goes straight to one partition whose rows are stored sorted, reads 50 and stops; a new message is one row added to that
        partition (B). A&apos;s value grows with every message, so each new message rewrites the whole list and each read loads all of it
        to show 50. C walks 50 <C>NEXT</C> edges one hop at a time; there is no multi-hop relationship question here for a graph to help
        with. D is the unbounded-embedding mistake: a busy conversation with 100,000 messages × 1 KB is about 100 MB, far over a 16 MB
        document cap, and every message rewrites it.
      </>
    ),
  },
  {
    id: `${ID}-q2`,
    kind: 'scenario',
    question: (
      <>
        A campus shop sells laptops (fields: RAM, CPU), hoodies (size, colour) and books (author, ISBN). The product page loads one product
        by id with its nested specs and 3–5 variants, and staff occasionally filter by brand. Which store fits best?
      </>
    ),
    options: [
      { id: 'a', text: 'Key-value store keyed by product id.' },
      {
        id: 'b',
        text: (
          <>
            Document store: one document per product with nested specs and variants, plus an index on <C>brand</C>.
          </>
        ),
        correct: true,
      },
      { id: 'c', text: 'Wide-column store with one table per product type.' },
      { id: 'd', text: 'Graph database with products, specs and variants as separate nodes.' },
    ],
    hint: 'The records differ in shape, are read whole by id, and someone sometimes asks by a non-key field.',
    explanation: (
      <>
        A document holds a product&apos;s different fields and its small, bounded variant list in one read by id, and a document store
        can index <C>brand</C> for the occasional filter (B). A key-value store also reads by id in one step (A), but it can&apos;t look
        inside values, so &quot;filter by brand&quot; means reading every product. C works but splits one simple read into per-type
        tables and still can&apos;t filter by brand without another table. D turns a one-record read into walking many small nodes; there
        is no multi-hop question to justify it.
      </>
    ),
  },
  {
    id: `${ID}-q3`,
    kind: 'scenario',
    question: (
      <>
        To avoid extra reads, each comment document stores a copy of its author&apos;s display name. Ravi has written 2,000 comments and
        changes his name. A job updates them one by one and crashes after 1,200. What is the state?
      </>
    ),
    options: [
      { id: 'a', text: 'Nothing to do: the database updates copies automatically, so all 2,000 comments show the new name.' },
      {
        id: 'b',
        text: '2,001 writes were needed (profile + 2,000 comments); 800 comments still show the old name until a job finds and fixes them.',
        correct: true,
      },
      { id: 'c', text: '2,000 writes were needed, and the database rolled all of them back when the job crashed.' },
      { id: 'd', text: 'Zero writes were needed, because NoSQL stores have no schema.' },
    ],
    hint: 'Who keeps duplicated copies in agreement?',
    explanation: (
      <>
        Denormalisation means every copy is a separate write that your code must make: 1 profile + 2,000 comments = 2,001 writes, and a
        crash after 1,200 comment updates leaves 2,000 − 1,200 = 800 stale (B). Databases don&apos;t track your copies (A). The count is
        2,001, not 2,000, and many stores can&apos;t make thousands of separate writes all-or-nothing, so nothing is rolled back
        automatically (C; transactions are F18). Having no fixed schema says nothing about copies of data (D).
      </>
    ),
  },
  {
    id: `${ID}-q4`,
    kind: 'scenario',
    question: (
      <>
        A careers app wants to show &quot;how you&apos;re connected to this person&quot; through up to 4 hops of connections; each user has
        about 100 connections. Which store fits that question best?
      </>
    ),
    options: [
      { id: 'a', text: <>Relational: four self-joins on <C>connections</C>, written by hand.</> },
      { id: 'b', text: <>Graph database: one query that follows <C>CONNECTED</C> edges up to 4 hops.</>, correct: true },
      { id: 'c', text: 'Key-value: store each user\'s connection list and loop in the app.' },
      { id: 'd', text: 'Wide-column: precompute a table of everyone within 4 hops of each user.' },
    ],
    hint: 'The depth varies (1 to 4) and every hop starts from the people found in the hop before.',
    explanation: (
      <>
        A graph stores edges with each node and walks them in one query; changing &quot;up to 4&quot; to &quot;up to 5&quot; is one number
        (B). SQL can do it (A), but you write one self-join per hop and a different query for each depth, so this is where SQL stops being
        the easy choice. The key-value loop (C) needs one round trip per hop, 4 in a row, and by the third hop your app may fetch up to 100
        × 100 = 10,000 connection lists. D answers fast, but each user&apos;s table can hold up to 100⁴ = 100,000,000 entries, and every
        new connection would update the tables of everyone within 4 hops: denormalisation gone wild.
      </>
    ),
  },
];

export const DESIGN = {
  id: `${ID}-design`,
  title: 'Mini design: CampusEvents',
  prompt: (
    <>
      <strong className="font-medium text-zinc-100">CampusEvents</strong>. 10,000 users, about 50 friends each; about 200 upcoming events
      at any time; each user has RSVPed to about 10 upcoming events (100,000 RSVPs, so about 500 per event). At peak, per second: 100
      &quot;open event page&quot; (event details, going count, am I going), 30 &quot;my upcoming events&quot;, 20 &quot;events my friends
      are going to&quot;, 5 new RSVPs. Event types have different fields (a talk has a speaker, a match has team sizes). Choose a primary
      store, list the access patterns, give the key and collection design, and name the one query that fits badly, with
      records-touched arithmetic.
    </>
  ),
  requirements: [
    'Sizes (indicative): user 1 KB + 0.1 KB per friend id, event 2 KB, RSVP 0.1 KB.',
    'Every peak query in at most 3 round trips.',
    'No record grows without limit.',
  ],
  walkthrough: [
    <>
      <strong className="font-medium text-zinc-100">Access patterns.</strong> (a) Event by id + going count + my RSVP, 100/s. (b) My
      upcoming events, 30/s. (c) Events my friends are going to, 20/s. (d) New RSVP, 5/s.
    </>,
    <>
      <strong className="font-medium text-zinc-100">Size check.</strong> Users: 10,000 × (1 + 50 × 0.1) KB = 10,000 × 6 KB = <B>60 MB</B>.
      Events: 200 × 2 KB = <B>0.4 MB</B>. RSVPs: 100,000 × 0.1 KB = <B>10 MB</B>. About 70 MB in total: it fits on one machine, so the
      choice is about shape, not scale.
    </>,
    <>
      <strong className="font-medium text-zinc-100">Choose.</strong> A document store (MongoDB or Firestore): events have different fields
      per type, and the mobile app reads whole events by id. (PostgreSQL is equally defensible here; see step 8.)
    </>,
    <>
      <strong className="font-medium text-zinc-100">Collections and keys.</strong>{' '}
      <C>{'users {_id, name, friendIds: [≤ 1,000]}'}</C>; <C>{'events {_id, type, title, startsAt, …type-specific fields, goingCount}'}</C>;{' '}
      <C>{'rsvps {_id: "<eventId>#<userId>", eventId, userId, startsAt}'}</C> with indexes on <C>(userId, startsAt)</C> and{' '}
      <C>(eventId)</C>.
    </>,
    <>
      <strong className="font-medium text-zinc-100">Embed vs reference.</strong> Embed <C>friendIds</C> in the user: 50 × 0.1 = 5 KB,
      capped at 1,000 friends = 100 KB, under a 400 KB ceiling. <strong className="font-medium text-zinc-100">Don&apos;t</strong> embed
      RSVPs in the event: 500 × 0.1 = 50 KB on average, a popular 3,000-person event = 300 KB and growing, and every RSVP would rewrite
      it. Reference them in <C>rsvps</C>.
    </>,
    <>
      <strong className="font-medium text-zinc-100">Cost per pattern.</strong> (a) Get event by id + get rsvp{' '}
      <C>&quot;&lt;eventId&gt;#&lt;me&gt;&quot;</C>, both keys known: <B>1</B> round trip, <B>2</B> records; 100/s × 2 = 200 records/s.
      (b) RSVPs where <C>userId = me</C> and <C>startsAt ≥ now</C> (10), then batch-get those 10 events: <B>2</B> round trips,{' '}
      <B>20</B> records; 30/s × 20 = 600 records/s. (d) Insert the RSVP + increment <C>goingCount</C> on the event: <B>2</B> writes (a
      denormalised count); 5/s × 2 = 10 writes/s. If the second write fails, the count drifts: plan a nightly recount (multi-record
      transactions are F18).
    </>,
    <>
      <strong className="font-medium text-zinc-100">The query that fits badly: (c) friends going.</strong> Round 1: my user document (1
      record, 50 friend ids). Round 2: RSVPs where <C>userId</C> in those 50 and upcoming: 50 × 10 = <B>500</B> records. Your app groups
      them by event and picks the top 20. Round 3: batch-get 20 events. Total <B>3</B> round trips, 1 + 500 + 20 = <B>521</B> records;
      20/s × 521 = <B>10,420</B> records/s. In SQL it is one query joining <C>friendships</C>, <C>rsvps</C> and <C>events</C>:{' '}
      <B>1</B> round trip over about 50 + 500 + 20 = 570 rows. A graph would also do it in one query.
    </>,
    <>
      <strong className="font-medium text-zinc-100">Decide.</strong> At 10,000 users, 3 round trips (about 3 ms at 1 ms each, indicative)
      and ~10,000 small records/s is fine: accept it. If it gets slow, precompute a &quot;friends going&quot; list per user: each RSVP
      then writes to 50 friends&apos; lists, so writes per RSVP go from 2 to 52 and from 10 to 5 × 52 = <B>260</B> writes/s, while (c)
      becomes 1 round trip. If event fields didn&apos;t vary, PostgreSQL would be the simpler default: every pattern above is one query
      with F04 indexes.
    </>,
  ] as ReactNode[],
  rubric: [
    'You listed the access patterns with rates before choosing a store, and every design choice points back to one of them.',
    'You did the size arithmetic and noticed the whole dataset fits on one machine, so SQL stayed a live option.',
    'You referenced (not embedded) anything that grows without a limit (RSVPs per event) and capped what you did embed.',
    'You named the badly fitting query, counted its round trips and records, and said what the fix would cost in extra writes.',
  ],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'Access pattern', def: DEFS.access },
  { term: 'Key-value store', def: DEFS.kv },
  { term: 'Document store', def: DEFS.doc },
  { term: 'Schema-on-read', def: DEFS.sor },
  { term: 'Embedding', def: DEFS.embed },
  { term: 'Wide-column store', def: DEFS.wide },
  { term: 'Partition key', def: DEFS.pkey },
  { term: 'Clustering key', def: DEFS.ckey },
  { term: 'Graph database', def: DEFS.graph },
  { term: 'Denormalisation', def: DEFS.denorm },
];
