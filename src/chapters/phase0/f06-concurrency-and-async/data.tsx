import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

const ID = 'f06-concurrency-and-async';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  process: "A running program with its own private memory; one process cannot read another's variables.",
  thread: 'One line of execution inside a process; threads in the same process share its memory but each has its own small stack.',
  blocking: 'A call that stops the thread until the answer arrives, e.g. a database query that makes the thread wait 95 ms.',
  threadPool: 'A fixed set of threads created once and reused; a request that finds no free thread waits in line or is turned away.',
  little: 'Things in flight = arrival rate × time each one is held, e.g. 200 rps × 0.1 s = 20 busy threads.',
  eventLoop: 'One thread that repeatedly picks the next ready piece of work (a new request, a database answer), runs it briefly and moves on, never waiting.',
  connPool: 'A small set of already-open database connections that requests borrow and return instead of opening their own.',
  worker: 'A separate process that picks slow jobs from a job table or queue and runs them after the user has already got a reply.',
  idempotent: 'Safe to run twice: running it again leaves the same result as running it once (F02).',
  race: 'A bug where the result depends on which of two threads gets there first, such as two increments where one is lost.',
} as const;

type DefKey = keyof typeof DEFS;

function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const code = (s: string) => <code className="font-mono text-xs">{s}</code>;
const strong = (s: string) => <strong className="font-medium text-zinc-100">{s}</strong>;

export const PREREQS: ReactNode[] = [
  <>From F03: one server has a capacity in requests per second (rps). This chapter opens that one server up and asks what inside it sets the capacity.</>,
  <>From F04: your app sends a SQL query to the database and gets the answer back some milliseconds later. Here a query takes 95 ms.</>,
  <>You can turn milliseconds into seconds (95 ms = 0.095 s) and divide by them (5 ÷ 0.095 = 52.63…).</>,
];

export const ANALOGY: ReactNode = (
  <>
    In an old-style restaurant each waiter stays with one table until its food comes out, so 10 waiters serve only 10 tables at once,
    mostly by standing at the kitchen pass; a smarter waiter takes many tables&apos; orders and never stands waiting, because the
    kitchen rings a bell when a dish is ready. Either way the kitchen has only 4 burners the cooks must share, and dishes are washed
    later in the back so diners aren&apos;t kept waiting. The analogy breaks down on cost: a waiting waiter costs wages, a waiting
    thread costs only memory (about 1 MB, indicative).
  </>
);

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: (
      <>
        A request spends most of its life waiting: 5 ms of real work, then 95 ms for the database. A server that handled one request at
        a time would sit idle 95% of the time and manage only 10 rps. Slow jobs, like building a 3-second PDF, make users stare at a
        spinner.
      </>
    ),
  },
  {
    label: 'Fix',
    body: (
      <>
        Let many requests wait at the same time: a pool of reused threads, or one event-loop thread that never waits. Lend database
        connections from a pool instead of opening one per request. Hand slow jobs to background workers and reply right away.
      </>
    ),
  },
  {
    label: 'When not to use it',
    body: (
      <>
        A script or tool used by one person at a time needs none of this. And concurrency never makes a slow database faster: if the
        database is the limit, more threads only add memory and longer lines.
      </>
    ),
  },
];

export const TRACE_TITLE =
  "Toy setup (the sandbox's default): one server with a pool of 10 threads and a pool of 5 database connections. A request arrives at t = 0 ms; 4 threads and 2 connections are already busy.";

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Grab a free thread',
    detail: <>{code('GET /grades')} arrives at t = 0 ms. 4 of 10 threads are busy, so an idle one picks it up: now 5 of 10 are busy.</>,
  },
  {
    label: 'Run the code',
    detail: <>t = 0 → 5 ms: parse the request and check the login cookie. These 5 ms are the only time this request uses the CPU.</>,
  },
  {
    label: 'Borrow a connection',
    detail: (
      <>
        t = 5 ms: the thread borrows a connection from the pool (now 3 of 5 in use). It is already open, so there is no ~30 ms
        connect-and-log-in step (indicative).
      </>
    ),
  },
  {
    label: 'Wait for the database',
    detail: (
      <>
        t = 5 → 100 ms: the thread sends {code('SELECT …')} and is {strong('blocked')} for 95 ms, doing nothing. The CPU core runs other
        threads meanwhile.
      </>
    ),
  },
  {
    label: 'Reply and give back',
    detail: (
      <>
        t = 100 ms: the response goes out; the connection and the thread go back to their pools. The thread was held 100 ms and the
        connection 95 ms, so 200 rps would need 200 × 0.1 = 20 threads and 200 × 0.095 = 19 connections. You have 10 and 5.
      </>
    ),
  },
];

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: 'Process vs. thread',
    definition: (
      <>
        A <T k="process">process</T> is a running program with its own memory. A <T k="thread">thread</T> is one line of execution
        inside it: all threads of a process share the same memory (the same objects and variables), and each gets its own small stack
        for local variables.
      </>
    ),
    example: (
      <>
        Your app server is 1 process with 10 threads. All 10 can read and change the same in-memory {code('visits')} counter. Each thread
        reserves a stack of about 1 MB (indicative), so 10 threads ≈ 10 MB. Two separate processes would each have their own{' '}
        {code('visits')}.
      </>
    ),
    gotcha: (
      <>
        Shared memory is fast but dangerous: two threads changing the same variable at once can lose an update (card 8). Separate
        processes can&apos;t do that to each other, but they can&apos;t share data cheaply either.
      </>
    ),
  },
  {
    title: 'Thread per request: a thread mostly waits',
    definition: (
      <>
        In the classic design each request gets one thread for its whole life. While the request waits for the database, the network or
        the disk, its thread waits too.
      </>
    ),
    example: (
      <>
        5 ms CPU + 95 ms database = 100 ms. The thread computes for 5 / 100 = 5% of that time and waits 95%. One thread can finish 1 /
        0.1 = 10 requests per second, although the CPU work alone would allow 1 / 0.005 = 200 per second per core.
      </>
    ),
    gotcha: (
      <>
        That waiting is why you need many threads, not because the CPU is busy. It also means threads don&apos;t make anything faster:
        each request still takes 100 ms, however many threads you have.
      </>
    ),
  },
  {
    title: 'Sizing a thread pool: in flight = rate × time held',
    definition: (
      <>
        A <T k="threadPool">thread pool</T> is a fixed set of threads created at startup and reused. How many you need is plain
        arithmetic, known as <T k="little">Little&apos;s law</T>: things in flight = arrival rate × time each one is held. Turn it
        around for the maximum: max rate = pool size ÷ time held.
      </>
    ),
    example: (
      <>
        200 rps × 0.1 s = 20 threads busy at once. With a pool of 10: max = 10 ÷ 0.1 = 100 rps (check: 100 × 0.1 = 10). The other 100
        rps wait for a free thread and time out. 20 threads × 1 MB ≈ 20 MB of stacks (indicative).
      </>
    ),
    gotcha: (
      <>
        Use the time the thread is {strong('held')}, waiting included. If the database slows from 95 to 195 ms, each request holds its
        thread 200 ms and the same 200 rps now needs 200 × 0.2 = 40 threads. And 10,000 slow clients at 1 MB each would need ≈ 10 GB of
        stacks (indicative), which is why thread-per-request stops at a few thousand threads.
      </>
    ),
  },
  {
    title: 'Blocking vs. non-blocking I/O',
    definition: (
      <>
        With <T k="blocking">blocking I/O</T> the thread stops until the answer arrives. With non-blocking I/O the thread starts the
        query, gets on with other work, and is told later when the answer is ready.
      </>
    ),
    example: (
      <>
        Blocking: one thread sends a query and sits for 95 ms, so it handles 10 rps. Non-blocking: the same thread spends 5 ms starting
        request 1&apos;s query, 5 ms starting request 2&apos;s, and so on; in 100 ms it fits 100 ÷ 5 = 20 requests&apos; CPU work, so
        it handles 20 ÷ 0.1 = 200 rps.
      </>
    ),
    gotcha: (
      <>
        Non-blocking makes {strong('waiting')} cheap; it does not make the database answer sooner (each request still takes 100 ms). And
        every step must be non-blocking: one blocking library call in the chain stalls the thread again.
      </>
    ),
  },
  {
    title: 'The event loop',
    definition: (
      <>
        An <T k="eventLoop">event loop</T> is one thread running a loop: take the next ready event (a new request, a database answer
        that just arrived), run its short piece of code, go back for the next. It never waits, so one thread juggles many requests that
        are waiting.
      </>
    ),
    example: (
      <>
        At 180 rps with 100 ms per request, 180 × 0.1 = 18 requests are in flight on 1 thread. CPU: 180 × 5 ms = 900 ms of work per
        second = 90% of one core. Its ceiling is 1 ÷ 0.005 = 200 rps, set by CPU, not by threads.
      </>
    ),
    gotcha: (
      <>
        Never block it. A 300 ms CPU task in a handler (resizing an image, building a PDF) freezes every other request for 300 ms; at
        180 rps, 180 × 0.3 = 54 requests pile up behind it. One loop also uses only one core, so servers usually run one loop per core
        (indicative).
      </>
    ),
  },
  {
    title: 'Database connection pool',
    definition: (
      <>
        Opening a database connection is expensive: network handshakes (F01), logging in, and the database setting up memory for you,
        around 20–50 ms (indicative). A <T k="connPool">connection pool</T> keeps a few open and lends them out. Size it the same way:
        connections in use = rps × query time.
      </>
    ),
    example: (
      <>
        5 connections, each held 95 ms: max = 5 ÷ 0.095 = 52.63…, about {strong('52.6 rps')}. 200 rps needs 200 × 0.095 = 19
        connections. With only 5, request number 53 each second waits for a connection while {strong('holding its thread')}: this is
        pool exhaustion, and the waiting requests time out.
      </>
    ),
    gotcha: (
      <>
        Bigger is not always better. The database has its own limit (PostgreSQL allows 100 connections by default, indicative), so 10
        servers × 20 connections = 200 won&apos;t even connect, and a database with 8 cores doesn&apos;t run 200 queries faster than
        20.
      </>
    ),
  },
  {
    title: 'Background workers',
    definition: (
      <>
        For slow work the user doesn&apos;t need to watch (a PDF, an email), the request just writes a job to a job table or job queue
        and replies at once. A <T k="worker">background worker</T>, a separate process, picks the job up and runs it later.
      </>
    ),
    example: (
      <>
        Building a PDF inline takes 3 s, so each order holds a web thread 3.1 s and the user waits 3.1 s; at 2 orders/s that is 2 × 3.1
        = 6.2 threads stuck. With a worker the order request only inserts a job (100 ms), and the workers carry 2 × 3 = 6 jobs in
        progress. Same total work, but users get an instant reply and the web threads stay free.
      </>
    ),
    gotcha: (
      <>
        Workers crash, so jobs get retried and may run {strong('twice')}. Make every job <T k="idempotent">idempotent</T>, like F02&apos;s
        retried {code('POST')}: before emailing, check {code('emailed_at')} and skip if it is set. Delivery guarantees of real queues are
        F14.
      </>
    ),
  },
  {
    title: 'Race condition (lost update)',
    definition: (
      <>
        A <T k="race">race condition</T> is a bug where the result depends on the exact timing of two threads touching the same data.
        The classic one is the lost update.
      </>
    ),
    example: (
      <>
        {code('likes')} is 41. Thread A reads 41, thread B reads 41, A writes 41 + 1 = 42, B writes 41 + 1 = 42. Two likes, but the
        count went up by 1. Fixes: a lock (one thread at a time), an atomic increment, or let the database do it in one statement:{' '}
        {code('UPDATE posts SET likes = likes + 1 WHERE id = 7')}.
      </>
    ),
    gotcha: (
      <>
        It passes every test with one user and shows up only under load, when timings overlap. A lock inside one process does not help
        across 3 servers (F03), so the database statement is usually the right fix; how databases isolate whole transactions is F18.
      </>
    ),
  },
];

export const MYTHS: { myth: string; truth: string }[] = [
  {
    myth: 'More threads means more throughput.',
    truth: 'Only until the next limit. With a 5-connection pool the server tops out at 52.6 rps whether it has 10 threads or 100; the extra 90 threads just add ≈ 90 MB (indicative) and wait for connections.',
  },
  {
    myth: 'Async (an event loop) makes each request faster.',
    truth: 'Each request still takes 100 ms. Async makes waiting cheap so one thread can hold many requests, and heavy CPU work actually makes it worse by freezing everyone.',
  },
  {
    myth: 'A bigger connection pool makes the database faster.',
    truth: 'The database has a fixed number of cores and a connection limit. 200 rps × 0.095 s = 19 connections is enough; 200 connections only adds queueing inside the database.',
  },
  {
    myth: "If it worked in testing, there's no race condition.",
    truth: 'A single tester never sends two requests at the same instant. Races appear only when real traffic overlaps.',
  },
];

export const CONCEPT =
  'One server drawn with three resource bars: Threads, DB connections and CPU. Whichever resource runs out first sets your throughput, and fixing it reveals the next one. Steady-state model, no randomness.';

export const NOTE_EVENT_LOOP = 'The event loop always uses 1 thread';

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'Toy server (pool too small)', input: { model: 'threadPool', load: 200, threads: 10, pool: 5 } },
  { name: 'Too few threads', input: { model: 'threadPool', load: 200, threads: 10, pool: 20 } },
  { name: 'One event loop', input: { model: 'eventLoop', load: 180, threads: 10, pool: 20 } },
];

export const MISSIONS: string[] = [
  'Load Toy server, then raise DB connection pool from 5 to 10: the bottleneck moves from DB pool to threads, Served rises from 52.6 to 100 rps and Turned away falls from 147.4 to 100 rps. Fixing one limit reveals the next.',
  'Load Too few threads, then raise Worker threads from 10 to 25: Turned away falls from 100 to 0 rps, exactly 200 × 0.1 = 20 threads are busy (80%), and thread memory grows from 10 to 25 MB.',
  "Load One event loop, then raise Incoming load from 180 to 250 rps: the single thread's core hits 100% (saturated) at 200 rps and 50 rps (20%) are turned away; that's why CPU-heavy work must never run on an event loop.",
];

export const MISSIONS_FOOTNOTE =
  'Bonus: from One event loop, switch Model to Thread pool. With the preset\'s 10 threads, served falls from 180 to 10 / 0.1 = 100 rps (80 rps, 44.4%, turned away) and memory rises from 1 to 10 MB: one thread that never waits beat ten that do.';

export const RULE_OF_THUMB: string[] = [
  'Size every pool with arithmetic: things in flight = requests per second × seconds each one is held (200 rps × 0.1 s = 20 threads), then add headroom.',
  'Use a thread pool for simple code at moderate concurrency and an event loop (or virtual threads) for thousands of mostly-waiting requests; never run heavy CPU work on an event loop.',
  "If the user doesn't need the result to see the next page, do it in a background worker, and make every job safe to run twice.",
];

export const TOOLS_NOTE = 'Indicative; written from memory, not checked against vendor docs.';

export const TOOLS: { tool: string; kind: string; good: string; watch: string }[] = [
  {
    tool: 'Node.js event loop (oss)',
    kind: 'JavaScript runtime where your code runs on one event-loop thread with non-blocking I/O',
    good: 'Many thousands of mostly-waiting connections with little memory each',
    watch: 'Any CPU-heavy handler (JSON of many MB, image work, crypto) freezes every request; use worker threads or one process per core',
  },
  {
    tool: 'Apache Tomcat thread pool (oss)',
    kind: 'Java web server running thread-per-request from a fixed pool',
    good: 'Simple, step-by-step code that is easy to read and debug',
    watch: 'The default pool is 200 threads (indicative); a slow database fills it quickly and everything else queues',
  },
  {
    tool: 'Java virtual threads (oss, Java 21+)',
    kind: 'Very cheap threads managed by the JVM; a blocked one gives up its real thread',
    good: 'Writing plain blocking code while holding thousands of waiting requests',
    watch: 'They make threads cheap, not connections: you still need a sized database pool, or thousands of threads will swamp it',
  },
  {
    tool: 'HikariCP (oss)',
    kind: 'Popular Java database connection pool',
    good: 'Fast borrowing and returning, timeouts for waiting on a connection, leak detection',
    watch: 'Default pool size is 10 (indicative); size it from rps × query time rather than raising it blindly',
  },
  {
    tool: 'PgBouncer (oss)',
    kind: 'Connection pooler that sits in front of PostgreSQL and shares a few real connections among many clients',
    good: 'Letting many app servers share a database that allows only ~100 connections (indicative default)',
    watch: 'In its most efficient mode (transaction pooling), features tied to one session (session SET, some prepared statements) behave differently',
  },
  {
    tool: 'Celery (Python, oss) / Sidekiq (Ruby, oss)',
    kind: 'Background-job frameworks: the web app enqueues a job, worker processes run it',
    good: 'Retries, scheduling and many workers with little code',
    watch: 'Both retry failed jobs automatically (Sidekiq up to 25 times by default, indicative), so jobs must be idempotent; they need a broker such as Redis',
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-05-logs-and-queues',
  translations: [
    { intuition: 'Write the slow job down and let a worker do it later', mastery: 'Producer / consumer decoupling through a work queue' },
    { intuition: 'Jobs are piling up faster than workers finish them', mastery: 'Consumer lag (read as the age of the oldest job, not a count)' },
    { intuition: "A crashed worker's job is handed out again", mastery: 'At-least-once delivery; redelivery after a visibility timeout' },
    { intuition: 'Running a job twice must be harmless', mastery: 'Idempotent consumer with a dedup key' },
    { intuition: 'A job that fails every single time', mastery: 'Poison message, parked in a dead-letter queue' },
    { intuition: 'Add workers to go faster, up to a limit', mastery: 'Consumer-group parallelism, capped by partition count' },
  ],
  changes: [
    'A job table that every worker polls becomes a dedicated queue or log (SQS, Kafka), because thousands of workers polling one table overload the database.',
    'Retries and redeliveries are guaranteed to happen, so duplicates are normal traffic: every consumer is idempotent by design, not by luck.',
    'The backlog becomes something you watch and alert on (how old the oldest job is), with a dead-letter queue so one broken job can\'t block the rest.',
  ],
};

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${ID}-q1`,
    kind: 'scenario',
    question:
      'Your checkout API gets 300 rps at peak. Each request holds its thread for 200 ms: 10 ms of CPU work and 190 ms waiting on the payment service and the database. Before adding headroom, how many threads must be busy at the same time at peak?',
    options: [
      { id: 'a', text: '3.' },
      { id: 'b', text: '60.', correct: true },
      { id: 'c', text: '300.' },
      { id: 'd', text: '1,500.' },
    ],
    hint: 'Things in flight = arrival rate × time each one is held. Convert 200 ms to seconds.',
    explanation: (
      <>
        B: 300 × 0.2 s = 60 threads; with headroom you might run 80 (≈ 80 MB of stacks, indicative). A counts only the 10 ms of CPU (300
        × 0.01 = 3), but a blocked thread is held while it waits too. C assumes each request holds a thread for a full second. D divides
        instead of multiplying (300 ÷ 0.2 = 1,500).
      </>
    ),
  },
  {
    id: `${ID}-q2`,
    kind: 'scenario',
    question:
      'On results day your grading portal gets 150 rps. It has 40 threads, each request holds its thread about 120 ms, and a HikariCP pool of 10 connections where each query holds a connection 100 ms. CPU is at 10%, all 40 threads are busy, and many requests time out. What is the best first fix?',
    options: [
      { id: 'a', text: 'Raise the thread pool from 40 to 200.' },
      {
        id: 'b',
        text: "Grow the connection pool to about 20 (150 × 0.1 = 15 in use, plus headroom), after checking the database's connection limit.",
        correct: true,
      },
      { id: 'c', text: 'Move to a server with twice the CPU cores.' },
      { id: 'd', text: 'Skip the pool and open a fresh connection for each request so nobody waits.' },
    ],
    hint: 'Work out the maximum rps for threads and for connections separately. Which is below 150?',
    explanation: (
      <>
        B: 10 connections ÷ 0.1 s = 100 rps max, below 150, so the pool is exhausted and requests wait for a connection while holding
        their threads; that is why all 40 threads look busy. Threads alone allow 40 ÷ 0.12 = 333 rps. A adds 160 threads that only wait
        for the same 10 connections, plus ≈ 160 MB (indicative). C fixes nothing: CPU is at 10%. D makes every request pay a ~20–50 ms
        connect (indicative) and opens 150 connections a second against a database that may allow only 100 at once.
      </>
    ),
  },
  {
    id: `${ID}-q3`,
    kind: 'scenario',
    question:
      'Your Node.js API serves 400 rps comfortably; each request needs about 1 ms of CPU. You add an endpoint that makes a thumbnail with 250 ms of CPU work inside the request handler. Now every endpoint, even /health, stalls in bursts. Why?',
    options: [
      { id: 'a', text: 'Node.js starts one thread per request and ran out of threads.' },
      {
        id: 'b',
        text: 'The thumbnail work blocks the event loop: for 250 ms its one thread can run nothing else, so about 400 × 0.25 = 100 requests pile up each time.',
        correct: true,
      },
      { id: 'c', text: 'The thumbnails exhausted the database connection pool.' },
      { id: 'd', text: "The network card can't carry the image bytes." },
    ],
    hint: 'How many threads run your JavaScript, and what can they do while computing a thumbnail?',
    explanation: (
      <>
        B: all your handlers share one event-loop thread, and CPU work never yields, so every other request waits behind it; move
        thumbnails to a background worker (or a worker thread). A is wrong: Node doesn&apos;t use a thread per request, which is exactly
        why it handles 400 rps on one thread. C is wrong: making a thumbnail is CPU work, not a database query. D is wrong: the stall
        hits even {code('/health')}, which sends almost no bytes; the pattern is &quot;everything stops together&quot;, the signature of a
        blocked loop.
      </>
    ),
  },
  {
    id: `${ID}-q4`,
    kind: 'scenario',
    question:
      'Two threads handle a "like" on post 7 at the same moment. The code reads the post (likes = 41), adds 1 in the app, and writes the result back. After both requests finish, likes is 42. What happened, and what is the best fix?',
    options: [
      {
        id: 'a',
        text: 'A lost update: both threads read 41 and both wrote 42. Do the increment in the database in one statement: UPDATE posts SET likes = likes + 1 WHERE id = 7.',
        correct: true,
      },
      { id: 'b', text: 'The database dropped one of two writes that arrived in the same millisecond; retry failed writes.' },
      { id: 'c', text: 'The browser merged the two clicks into one request; disable caching.' },
      { id: 'd', text: 'The connection pool was too small, so one update never ran; make the pool bigger.' },
    ],
    hint: 'Write out what each thread read and what each wrote, step by step.',
    explanation: (
      <>
        A: A reads 41, B reads 41, both write 41 + 1 = 42, so one like vanishes. The single {code('UPDATE')} reads and adds in one step
        inside the database, so it works even across several servers, where a lock inside one process would not. B is wrong: both
        writes succeeded; the second simply overwrote the first with the same stale value. C is wrong: the setup says two requests were
        handled. D is wrong: a short pool makes a request wait or time out, it doesn&apos;t silently produce a wrong count.
      </>
    ),
  },
];

export const DESIGN = {
  id: `${ID}-design`,
  prompt: (
    <>
      Your university&apos;s 10,000 students order official transcripts online. The evening before an application deadline is the peak:
      3,000 students are active, each making about 120 requests in the hour (log in, check status, order). Ordinary requests are the
      chapter&apos;s toy request (5 ms CPU + 95 ms database). About {strong('1 request per second')} at peak is &quot;order a
      transcript&quot;, which also builds a PDF ({strong('3 s of CPU')}) and emails it ({strong('1 s waiting')} on the email provider).
      The web server has 4 cores. Choose the thread pool size and the DB pool size, decide where PDF and email happen, and say what
      happens when a job is retried.
    </>
  ),
  requirements: [
    'Pages respond in about 100 ms even at peak.',
    'Nobody stares at a spinner while a PDF is built.',
    'No student ever gets two copies of an email or two orders.',
  ] as string[],
  walkthrough: [
    'Peak load: 3,000 × 120 = 360,000 requests in the hour; 360,000 ÷ 3,600 s = 100 rps, of which 1 rps are orders (99 ordinary).',
    'Inline is a trap: threads in flight = 99 × 0.1 + 1 × (0.1 + 3 + 1) = 9.9 + 4.1 = 14. CPU = 99 × 0.005 + 1 × 3.005 = 0.495 + 3.005 = 3.5 cores of 4 = 87.5%. Each ordering student waits 4.1 s, and a burst of 2 orders/s (98 + 2) needs 0.49 + 6.01 = 6.5 cores > 4: every page on the site slows down.',
    'Move PDF and email to background workers: the order request only inserts a row in a jobs table (a job queue, named only; F14 covers real queues) and replies "We\'ll email your transcript in a few minutes". Now every request is the toy request: 100 × 0.1 = 10 threads in flight, CPU 100 × 0.005 = 0.5 cores = 12.5%.',
    'Thread pool: 10 in flight; keep it at most half full so a database that slows to ~195 ms (200 ms held, 100 × 0.2 = 20) still fits: 20 threads, ≈ 20 MB of stacks (indicative).',
    'DB pool: 100 × 0.095 = 9.5 connections in use; at ≤ 80%, 9.5 ÷ 0.8 = 11.9, so 12 connections (max 12 ÷ 0.095 = 126.3 rps, 26% above peak). Connections are the scarce shared resource, so they get the tighter target.',
    'Workers: 1 job/s × 4 s = 4 jobs in progress; CPU 1 × 3 s = 3 cores. Run 6 worker processes on a separate 4-core machine: slots allow 6 ÷ 4 = 1.5 jobs/s, CPU allows 4 ÷ 3 = 1.33 jobs/s, so capacity is 1.33 jobs/s and the machine is 3 ÷ 4 = 75% busy at peak. A 5-minute burst of 2 orders/s builds a backlog of (2 − 1.33) × 300 = 200 jobs, which drains at 1.33 − 1 = 0.33 jobs/s in 200 ÷ 0.33 = 600 s: emails arrive up to ~10 minutes late, but the website never slows.',
    "Database budget: workers use 1 connection each (6) + web 12 = 18, well under PostgreSQL's default 100 (indicative).",
    "Claiming jobs without a race: two workers must not grab the same job. Claim it in one statement: UPDATE jobs SET status = 'running' WHERE id = 42 AND status = 'pending'; if 0 rows changed, another worker got it first.",
    'Retries: a worker emails the transcript, then crashes before marking the job done; the job is retried and would send a second email. Make the job idempotent, keyed by the order id: skip building the PDF if pdf_url is set, skip emailing if emailed_at is set, and pass the order id to the email provider as an idempotency key (if it supports one, indicative) to close the gap between "sent" and "marked". A double-clicked Order button is the F02 case: send a request id and put a unique constraint on (student_id, request_id).',
  ] as string[],
  rubric: [
    'You turned "10,000 students" into rps with arithmetic someone can re-check.',
    'You sized threads and connections from rate × time held, with stated headroom, and showed the resulting maximum rps.',
    "You showed by numbers (threads, CPU, user wait) why PDF and email don't belong in the request.",
    'You sized the workers and said what a burst does to the backlog rather than to the website.',
    'You made jobs idempotent with a concrete key and explained both the crashed-worker retry and the double-click.',
  ] as string[],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'Process', def: DEFS.process },
  { term: 'Thread', def: DEFS.thread },
  { term: 'Blocking I/O', def: DEFS.blocking },
  { term: 'Thread pool', def: DEFS.threadPool },
  { term: "Little's law", def: DEFS.little },
  { term: 'Event loop', def: DEFS.eventLoop },
  { term: 'Connection pool', def: DEFS.connPool },
  { term: 'Background worker', def: DEFS.worker },
  { term: 'Idempotent', def: DEFS.idempotent },
  { term: 'Race condition', def: DEFS.race },
];
