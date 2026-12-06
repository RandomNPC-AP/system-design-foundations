import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  transaction:
    'A group of reads and writes that the database treats as one unit: between BEGIN and COMMIT, either all of it is saved or, on ROLLBACK or a crash, none of it.',
  acid: "Four promises a transaction makes: Atomicity (all or nothing), Consistency (your rules still hold), Isolation (others don't see half-done work), Durability (committed means it survives a crash).",
  wal: "An append-only file where the database records every change, and finally a commit record, and flushes it to disk before saying 'committed'; after a crash it replays committed work and undoes the rest.",
  isolation:
    'A setting that says how much one transaction may see of others running at the same time; stronger levels (Read Committed → Repeatable Read → Serializable) prevent more anomalies but wait or retry more.',
  dirty:
    'Reading a value another transaction has written but not yet committed, which may still be rolled back, so you saw a number that never officially existed.',
  nonRepeatable:
    'Reading the same row twice inside one transaction and getting two different values, because another transaction committed a change in between.',
  lost: 'Two transactions read the same value and each writes back a new value computed from it, so the second write wipes out the first: two likes on 10 give 11.',
  skew: 'Two transactions each check a rule that spans several rows, then each changes a different row; each change was fine alone, but together they break the rule (both on-call doctors leave).',
  mvcc: 'Multi-version concurrency control: the database keeps older committed versions of a row so readers see a consistent version (a snapshot) instead of waiting for writers.',
  deadlock:
    'Two transactions each hold a lock the other needs, so both would wait forever; the database detects it, aborts one, and that one must be retried.',
} as const;

type DefKey = keyof typeof DEFS;

function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const code = (s: string) => <code className="font-mono text-xs">{s}</code>;
const b = (s: ReactNode) => <strong className="font-medium text-zinc-100">{s}</strong>;

export const SUMMARY =
  'Group several writes so they happen all together or not at all, see what goes wrong when two transactions overlap (dirty reads, lost updates, write skew), and pick the isolation level or fix that stops each one.';

export const PREREQS: ReactNode[] = [
  <>
    From F04: {code("UPDATE accounts SET balance = balance - 30 WHERE id = 'A'")} changes one row found by its primary key, and {code('SELECT')} reads rows
    without changing them.
  </>,
  <>
    From F06: two requests that read the same value and write back value + 1 can lose one update (a race condition); the fix there was one{' '}
    {code('UPDATE … SET likes = likes + 1')}.
  </>,
  'CS basics: RAM is lost when the power goes; disk keeps its contents. Writing to disk is slower than writing to RAM.',
];

export const ANALOGY: ReactNode =
  'Two flatmates keep the house fund in one paper budget book: both read "£40 left", both spend £30, and each writes their own new total, "£10", so one spend disappears from the book while the real fund is £20 overdrawn. So they agree to write in pencil until they sign the line (commit), rub it out if they change their mind (rollback), and, when the sums matter, say "nobody else opens the book while I\'m doing mine" (a lock). The analogy breaks down on speed: a database runs thousands of these "books" a second and usually makes anyone wait only milliseconds.';

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: (
      <>
        Real changes take several statements: a $30 transfer debits A, then credits B. If the server crashes in between, $30 disappears; if another request
        reads in between, it sees money that isn&apos;t anywhere. And two requests that read-then-write the same row at once silently lose an update.
      </>
    ),
  },
  {
    label: 'Fix',
    body: (
      <>
        Wrap the statements in a <T k="transaction">transaction</T>: {code('BEGIN … COMMIT')} saves all of them or none, a log on disk makes committed
        work survive a crash, and an <T k="isolation">isolation level</T> decides how much overlapping transactions see of each other. Atomic{' '}
        {code('UPDATE')}s, row locks and retries close the gaps the default level leaves.
      </>
    ),
  },
  {
    label: 'When not to use it',
    body: (
      <>
        A single statement is already its own transaction. Never hold one open across an HTTP call or a user&apos;s thinking time: it holds locks the whole
        time. Across two databases it doesn&apos;t apply (see F26).
      </>
    ),
  },
];

export const TOY_CAPTION = 'Toy dataset used across Learn and Play. T1 and T2 are always two transactions running at the same time.';

export const TOY_TABLE: { name: string; rows: ReactNode; rule: ReactNode }[] = [
  {
    name: 'Bank transfer',
    rows: <>{code('accounts')}: A = $100, B = $50</>,
    rule: 'Money is neither created nor destroyed: A + B = $150; no balance below $0',
  },
  { name: 'Like counter', rows: <>{code('posts')}: post 7 has likes = 10</>, rule: 'Two likes → 12' },
  {
    name: 'Two doctors',
    rows: <>{code('doctors')}: Alice and Bob, both on_call = true for shift 7</>,
    rule: 'At least 1 doctor on call',
  },
];

export const TOY_NOTE_2 =
  'In the transfer, T1 moves $30 from A to B and T2 is an auditor that adds up A + B. Every outcome in this chapter comes from fixed, fully written-out two-transaction timelines, so each number can be checked by hand.';

export const TOY_NOTE: ReactNode = (
  <>
    Durations (lock hold times, flush times) and database defaults are {b('indicative')}; real databases differ, and the chapter says where.
  </>
);

export const TRACE_TITLE = 'Toy setup: the bank transfer. T1 moves $30 from A ($100) to B ($50).';

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'BEGIN',
    detail: 'T1 starts a transaction. Committed balances: A $100, B $50, total $150.',
  },
  {
    label: 'Debit A',
    detail: (
      <>
        {code("UPDATE … SET balance = balance - 30 WHERE id = 'A'")}: A becomes $70 inside T1 only. The change is noted in the{' '}
        <T k="wal">write-ahead log</T>; everyone else still reads $100.
      </>
    ),
  },
  {
    label: 'Credit B',
    detail: (
      <>
        {code("UPDATE … SET balance = balance + 30 WHERE id = 'B'")}: B becomes $80 inside T1. Inside T1 the total is 70 + 80 = $150 again.
      </>
    ),
  },
  {
    label: 'COMMIT',
    detail:
      'The database writes a commit record to the log and flushes it to disk (about 1 ms, indicative) before answering "OK". Now everyone sees A $70, B $80.',
  },
  {
    label: 'The price',
    detail:
      'Had the power failed between steps 2 and 3, the log on restart has no commit record for T1, so the debit is undone: A $100, B $50. Without BEGIN (autocommit) the debit was already saved alone: A $70, B $50, and $30 is gone.',
  },
];

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: 'A transaction: BEGIN, COMMIT, ROLLBACK',
    definition: (
      <>
        A <T k="transaction">transaction</T> groups statements into one unit. {code('BEGIN')} starts it; {code('COMMIT')} saves every change at once;{' '}
        {code('ROLLBACK')} (or a crash) throws every change away. Without {code('BEGIN')}, most databases run in autocommit: each statement is its own
        one-statement transaction, saved the moment it finishes.
      </>
    ),
    example: (
      <>
        {code('BEGIN; UPDATE … A - 30; UPDATE … B + 30; COMMIT;')} → A $70, B $80. Same statements, but the app hits an error after the first{' '}
        {code('UPDATE')} and sends {code('ROLLBACK')} → A $100, B $50, as if nothing happened. In autocommit the same error leaves A $70, B $50.
      </>
    ),
    gotcha: (
      <>
        {code('ROLLBACK')} only undoes database changes. If T1 sent a &quot;You paid $30&quot; email or called a payment API before the rollback, that
        already happened. Keep side effects outside the transaction, after {code('COMMIT')}.
      </>
    ),
  },
  {
    title: 'ACID: four promises in plain words',
    definition: (
      <>
        <T k="acid">ACID</T> is four promises. {b('Atomicity:')} all of the transaction or none of it. {b('Consistency:')} your rules (&quot;balance ≥
        0&quot;, &quot;A + B = 150&quot;) still hold afterwards. {b('Isolation:')} other transactions don&apos;t see your half-done work.{' '}
        {b('Durability:')} once {code('COMMIT')} says OK, a crash won&apos;t undo it.
      </>
    ),
    example: (
      <>
        Add the constraint {code('CHECK (balance >= 0)')}. A transfer of $130 from A ($100): the debit would make A −$30, so the database rejects the
        statement and the whole transaction rolls back: A $100, B $50. The rule &quot;A + B stays $150&quot; has no constraint; it holds only because
        your code debits and credits inside one transaction.
      </>
    ),
    gotcha:
      'Consistency is mostly your job. The database enforces only the rules you declared (constraints, foreign keys, unique keys); the other three letters are what the database does to help you keep the rest.',
  },
  {
    title: 'Commit = survives a crash: the write-ahead log',
    definition: (
      <>
        Before changing tables, the database appends each change to a <T k="wal">write-ahead log</T> (WAL). {code('COMMIT')} appends a commit record and
        waits until the log is on disk; the table pages themselves can be written later. After a crash the database reads the log: transactions with a
        commit record are redone, the rest are undone.
      </>
    ),
    example: (
      <>
        T1&apos;s log: {code('debit A 30')}, {code('credit B 30')}, {code('COMMIT T1')}. Crash after {code('debit A 30')} only → no commit record →
        undo: A $100, B $50. Crash 2 ms after &quot;OK&quot; while A and B&apos;s table pages are still only in RAM → the commit record is on disk →
        redo: A $70, B $80. Either way the total is $150.
      </>
    ),
    gotcha:
      '"Durable" means on this machine\'s disk. If that disk dies, you need a copy on a replica (F09). Some settings trade durability for speed (for example, not waiting for the flush), and a crash can then lose the last few commits (indicative).',
  },
  {
    title: 'Dirty reads and non-repeatable reads',
    definition: (
      <>
        A <T k="dirty">dirty read</T> sees another transaction&apos;s uncommitted change. A <T k="nonRepeatable">non-repeatable read</T> reads the same
        row twice in one transaction and gets two answers, because someone committed in between.
      </>
    ),
    example: (
      <>
        The auditor T2 reads A while T1 is mid-transfer. Dirty: it reads $70, T1 then crashes and rolls back, and the audit adds $70 + $50 = $120 from a
        balance that never existed. Non-repeatable: it reads A = $100 (last committed), T1 commits, it reads B = $80 and A again = $70; adding its first A
        to B reports $180.
      </>
    ),
    gotcha:
      'Read Committed (card 7) stops dirty reads but not the second problem. Any report that reads several rows, like "total money in the bank", needs one consistent snapshot (Repeatable Read), or its total can be off by a transfer in flight.',
  },
  {
    title: 'Lost update: read, compute, write back',
    definition: (
      <>
        A <T k="lost">lost update</T> happens when two transactions read a value, compute a new one in the app, and both write it back. It is F06&apos;s
        race condition, and putting it inside {code('BEGIN … COMMIT')} at the common default (Read Committed) does {b('not')} fix it.
      </>
    ),
    example: (
      <>
        likes = 10. T1 reads 10, T2 reads 10, T1 writes 11 and commits, T2 (which waited for T1&apos;s row lock) writes its own 11. Two likes, result{' '}
        {b('11')}, expected {b('12')}. Fix 1: one atomic statement, {code('UPDATE posts SET likes = likes + 1 WHERE id = 7')}: after the wait, T2 adds 1
        to the committed 11 → 12. Fix 2: {code('SELECT likes … FOR UPDATE')} locks the row when you read it, so T2&apos;s read waits and then sees 11 →
        12.
      </>
    ),
    gotcha: (
      <>
        {code('FOR UPDATE')} only helps inside a transaction. In autocommit the lock is released the moment the {code('SELECT')} finishes, so both still
        read 10 (Play: set Level to None).
      </>
    ),
  },
  {
    title: 'Write skew: two different rows, one broken rule',
    definition: (
      <>
        <T k="skew">Write skew</T>: two transactions each check a rule that covers several rows, then each changes a {b('different')} row. Neither
        overwrote the other, so row locks and snapshots see no clash, yet the rule is broken.
      </>
    ),
    example: (
      <>
        Alice and Bob are both on call. T1 (Alice) counts on-call doctors: 2, so she may leave. T2 (Bob) counts: 2, so he may leave. T1 sets Alice off, T2
        sets Bob off, both commit: 0 on call. Fixes: Serializable, which rolls T2 back so its retry counts 1 and Bob stays; or {code('SELECT … FOR UPDATE')}{' '}
        on {b('all')} the on-call rows, so T2&apos;s count waits for T1 and then sees 1.
      </>
    ),
    gotcha: (
      <>
        {code('FOR UPDATE')} can only lock rows that already exist. &quot;Check that nobody holds seat 14, then insert my booking&quot; has nothing to
        lock yet; that is F19&apos;s double-booking problem.
      </>
    ),
  },
  {
    title: 'Isolation levels: which anomaly each one stops',
    definition: (
      <>
        An <T k="isolation">isolation level</T> is a per-transaction setting for how much overlap you tolerate. Stronger levels stop more anomalies by
        making transactions wait or by rolling one back with a &quot;serialization failure&quot;, which your code must catch and retry from{' '}
        {code('BEGIN')}.
      </>
    ),
    example: (
      <div className="space-y-2">
        <p>Indicative, as PostgreSQL implements them:</p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="text-zinc-500">
                <th className="p-1.5 font-medium">Level</th>
                <th className="p-1.5 font-medium">Dirty read</th>
                <th className="p-1.5 font-medium">Non-repeatable read</th>
                <th className="p-1.5 font-medium">Lost update</th>
                <th className="p-1.5 font-medium">Write skew</th>
              </tr>
            </thead>
            <tbody className="text-zinc-300">
              <tr className="border-t border-zinc-800">
                <td className="p-1.5 text-zinc-100">Read Uncommitted (textbook)</td>
                <td className="p-1.5 text-rose-400">possible</td>
                <td className="p-1.5 text-rose-400">possible</td>
                <td className="p-1.5 text-rose-400">possible</td>
                <td className="p-1.5 text-rose-400">possible</td>
              </tr>
              <tr className="border-t border-zinc-800">
                <td className="p-1.5 text-zinc-100">Read Committed</td>
                <td className="p-1.5 text-emerald-400">prevented</td>
                <td className="p-1.5 text-rose-400">possible</td>
                <td className="p-1.5 text-rose-400">possible</td>
                <td className="p-1.5 text-rose-400">possible</td>
              </tr>
              <tr className="border-t border-zinc-800">
                <td className="p-1.5 text-zinc-100">Repeatable Read (snapshot)</td>
                <td className="p-1.5 text-emerald-400">prevented</td>
                <td className="p-1.5 text-emerald-400">prevented</td>
                <td className="p-1.5 text-emerald-400">prevented (2nd writer rolled back)</td>
                <td className="p-1.5 font-medium text-rose-400">possible</td>
              </tr>
              <tr className="border-t border-zinc-800">
                <td className="p-1.5 text-zinc-100">Serializable</td>
                <td className="p-1.5 text-emerald-400">prevented</td>
                <td className="p-1.5 text-emerald-400">prevented</td>
                <td className="p-1.5 text-emerald-400">prevented</td>
                <td className="p-1.5 text-emerald-400">prevented (one rolled back)</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          Defaults (indicative): PostgreSQL, Oracle and SQL Server use Read Committed; MySQL InnoDB uses Repeatable Read; CockroachDB uses Serializable.
        </p>
      </div>
    ),
    gotcha: (
      <>
        Same name, different behaviour. PostgreSQL treats Read Uncommitted as Read Committed, and MySQL&apos;s Repeatable Read still loses the
        read-then-write like (its {code('UPDATE')} uses the latest row, not the snapshot). Serializable means &quot;the result matches {b('some')}{' '}
        one-at-a-time order&quot;, not &quot;runs one at a time&quot;; it needs a retry loop around the whole transaction.
      </>
    ),
  },
  {
    title: 'How it works: row locks, snapshots, deadlocks',
    definition: (
      <>
        Writers take a row lock: a second transaction that wants to change the same row waits until the first commits or rolls back. Readers mostly
        don&apos;t wait: with <T k="mvcc">MVCC</T> the database keeps the old committed version, so a reader sees that (or its snapshot) instead. A{' '}
        <T k="deadlock">deadlock</T> is two transactions each waiting for a lock the other holds.
      </>
    ),
    example: (
      <>
        While T1 holds A = $70 uncommitted, the auditor reads the old $100 without waiting. Deadlock: T1 (A → B, $20) locks A; T2 (B → A, $10) locks B; T1
        now waits for B, T2 for A. The database notices the cycle (PostgreSQL checks after about 1 s, indicative), rolls one back, say T2, with a
        &quot;deadlock detected&quot; error; T1 finishes, T2&apos;s retry runs: A 100 − 20 + 10 = $90, B 50 + 20 − 10 = $60, total $150.
      </>
    ),
    gotcha: (
      <>
        Prevent deadlocks by always locking rows in the same order (lower account id first), and keep transactions short: every lock is held until{' '}
        {code('COMMIT')}, so a transaction that waits 2 s for an API call makes everyone behind its rows wait 2 s too.
      </>
    ),
  },
];

export const MYTHS: { myth: string; truth: ReactNode }[] = [
  {
    myth: 'Wrapping the code in a transaction protects it from other users.',
    truth: (
      <>
        A transaction gives all-or-nothing; isolation depends on the level. At Read Committed, the default in PostgreSQL, a read-then-write like inside{' '}
        {code('BEGIN … COMMIT')} still turns 10 + 2 likes into {b('11')} (Play: Lost like).
      </>
    ),
  },
  {
    myth: 'Serializable means the database runs transactions one at a time.',
    truth:
      'They still run at the same time; the database rolls one back when the result couldn\'t match a one-at-a-time order. In the two-doctors timeline Bob\'s transaction is rolled back once and retried, so code without a retry loop just fails.',
  },
  {
    myth: 'Committed data sits in RAM until the database gets round to saving it.',
    truth: (
      <>
        {code('COMMIT')} returns only after the log record is on disk. The table pages may be written later, but after a crash the log redoes them: the
        transfer is still A $70, B $80.
      </>
    ),
  },
  {
    myth: 'Repeatable Read means the same thing in every database.',
    truth: (
      <>
        PostgreSQL&apos;s Repeatable Read rolls back the second writer of the like counter (result 12, 1 retry); MySQL&apos;s default Repeatable Read
        lets the same read-then-write produce 11. Check what {b('your')} database does.
      </>
    ),
  },
];

// ---------------------------------------------------------------------------------------------
// Play tab
// ---------------------------------------------------------------------------------------------

export const CONCEPT: ReactNode =
  'You pick a scenario (transfer with an auditor, like counter, two doctors), the isolation level, the coding fix, and whether T1 crashes mid-transfer. The sandbox replays a fixed, step-by-step timeline of T1 and T2 side by side and shows what each step read and wrote, who waited for a lock, who was rolled back and retried, the final values, and which anomaly (if any) happened and why. One idea: every anomaly is a specific interleaving; each fix works by making T2 wait, making it start over, or doing the read and write in one step.';

export const UNLUCKY_NOTE =
  'Each scenario replays one fixed schedule chosen to expose its anomaly. This is one unlucky timing; most timings are fine, which is why these bugs pass tests (F06\'s myth).';

export const ENGINE_NOTE =
  'Rules follow PostgreSQL-style MVCC, except Read Uncommitted, which shows the textbook behaviour (dirty reads, as in SQL Server NOLOCK) because PostgreSQL treats it as Read Committed and the dirty read would be invisible. MySQL InnoDB would differ in the Like counter at Repeatable Read (Plain → 11, Atomic → 12 with no retry); that is stated in card 7, myth 4 and the tools table, not simulated. All durations and defaults are indicative.';

export const SCRIPTS: { scenario: string; t1: ReactNode; t2: ReactNode }[] = [
  {
    scenario: 'Transfer + audit',
    t1: <>{code('BEGIN')} · debit A $30 · credit B $30 · {code('COMMIT')}</>,
    t2: (
      <>
        {code('BEGIN')} · read A · read B · read A again · {code('COMMIT')}; audit = first A + B
      </>
    ),
  },
  { scenario: 'Like counter', t1: 'add 1 like, written per the Fix', t2: 'add 1 like, written per the Fix' },
  { scenario: 'Two doctors', t1: 'Alice: count on-call doctors; if ≥ 2, go off call', t2: 'Bob: same' },
];

export const FIX_TABLE: { fix: string; counter: ReactNode; doctors: ReactNode }[] = [
  {
    fix: 'Plain read-then-write',
    counter: (
      <>
        {code('SELECT likes')} → app computes +1 → {code('UPDATE posts SET likes = :new')}
      </>
    ),
    doctors: (
      <>
        {code('SELECT count(*) … WHERE on_call')} → if ≥ 2, {code('UPDATE doctors SET on_call = false WHERE name = :me')}
      </>
    ),
  },
  {
    fix: 'Atomic UPDATE',
    counter: <>{code('UPDATE posts SET likes = likes + 1 WHERE id = 7')} (no separate read)</>,
    doctors: (
      <>
        The shift keeps a count in one row: {code('UPDATE shifts SET on_call = on_call - 1 WHERE id = 7 AND on_call >= 2')}; 1 row changed → the app marks
        me off; 0 rows → I stay
      </>
    ),
  },
  {
    fix: 'SELECT … FOR UPDATE',
    counter: (
      <>
        {code('SELECT likes … FOR UPDATE')} → +1 → {code('UPDATE')}
      </>
    ),
    doctors: (
      <>
        {code('SELECT name FROM doctors WHERE shift = 7 AND on_call FOR UPDATE')} → app counts the rows → if ≥ 2, {code('UPDATE')}
      </>
    ),
  },
];

export const RULES: ReactNode[] = [
  <>
    {b('None (autocommit):')} each statement is its own transaction and is saved the moment it finishes. Nothing is ever undone, and a{' '}
    {code('FOR UPDATE')} lock is released when its {code('SELECT')} ends. Every autocommit timeline is steps s2–s5 only: T1&apos;s read, T2&apos;s read,
    T1&apos;s write, T2&apos;s write; nothing waits.
  </>,
  <>
    {b('Reads')} never wait (except {code('FOR UPDATE')}). Read Uncommitted sees the newest value, committed or not. Read Committed sees the latest
    committed value at the moment of the statement. Repeatable Read and Serializable see a snapshot taken at the transaction&apos;s first statement.
  </>,
  <>
    {b('Writes and FOR UPDATE')} lock the row until {code('COMMIT')} or rollback; another transaction that wants to write or lock the same row waits
    (amber).
  </>,
  <>
    {b('After waiting,')} at Read Uncommitted / Read Committed the waiter uses the latest committed row: an atomic {code('UPDATE')} re-applies +1 or
    re-checks its {code('WHERE')}; a {code('FOR UPDATE')} read re-reads and re-checks its {code('WHERE')}; a plain {code('UPDATE')} writes the value it
    computed earlier, overwriting. At Repeatable Read / Serializable, if the row was changed by a transaction that committed after the waiter&apos;s
    snapshot, the waiter gets a serialization failure, is rolled back and retried once from {code('BEGIN')}, with no competitor left.
  </>,
  <>
    {b('Serializable')} also checks at {code('COMMIT')}: if each transaction read something the other then changed (the plain two-doctors timeline),
    the later committer gets a serialization failure and retries.
  </>,
  <>
    {b('Crash')} (Transfer only): T1 dies at step s4, before crediting B. At any transaction level its uncommitted debit is undone on restart (the WAL
    has no commit record). In autocommit the debit was already saved at s2 and stays.
  </>,
];

export const SCENARIO_OPTIONS = [
  { value: 'transfer', label: 'Transfer + audit' },
  { value: 'counter', label: 'Like counter' },
  { value: 'doctors', label: 'Two doctors' },
] as const;

export const LEVEL_OPTIONS = [
  { value: 'none', label: 'None (autocommit)' },
  { value: 'ru', label: 'Read Uncommitted' },
  { value: 'rc', label: 'Read Committed' },
  { value: 'rr', label: 'Repeatable Read' },
  { value: 'ser', label: 'Serializable' },
] as const;

export const FIX_OPTIONS = [
  { value: 'plain', label: 'Plain read-then-write' },
  { value: 'atomic', label: 'Atomic UPDATE' },
  { value: 'forupdate', label: 'SELECT … FOR UPDATE' },
] as const;

export const FIX_NOT_USED = 'only used in Like counter and Two doctors';
export const CRASH_NOT_USED = 'only used in Transfer + audit';

const base: SimInput = { scenario: 'transfer', level: 'rc', fix: 'plain', crash: false };

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'Lost like', input: { ...base, scenario: 'counter', level: 'rc', fix: 'plain', crash: false } },
  { name: 'Crash mid-transfer', input: { ...base, scenario: 'transfer', level: 'none', fix: 'plain', crash: true } },
  { name: 'Both doctors leave', input: { ...base, scenario: 'doctors', level: 'rr', fix: 'plain', crash: false } },
];

export const PRESET_TABLES: { name: string; rows: [string, string, string][] }[] = [
  {
    name: '1. Lost like (Like counter, Read Committed, Plain)',
    rows: [
      ['Reads', 's2 T1 reads 10; s3 T2 reads 10 (T1 hasn\'t written)', '10, 10'],
      ['Waits', 'T2\'s write at s5 waits for T1\'s row lock through s6', '2 steps waiting'],
      ['Final', 'T2 writes the 10 + 1 it computed at s3 over T1\'s 11', 'likes 11'],
      ['Expected vs actual', '', 'expected 12 · got 11 (bad)'],
      ['Anomaly', '', 'Lost update'],
      ['Rolled back', 'Read Committed never rolls back on a changed row', 'none'],
    ],
  },
  {
    name: '2. Crash mid-transfer (Transfer + audit, None, crash on)',
    rows: [
      ['s2', 'autocommit: the debit is saved on its own', 'committed A $70, B $50'],
      ['T2 reads', 's3 A = 70; s4 T1 crashes; s6 B = 50; s7 A = 70', '70, 50, 70'],
      ['Audit', '70 + 50', '$120'],
      ['Final', 'nothing to undo', 'A $70 · B $50 · total $120'],
      ['Expected vs actual', '', 'total $150 → $120 · audit $150 → $120 (bad)'],
      ['Anomaly', '', 'Half-done transfer (not atomic)'],
      ['Rolled back', '', 'T1 died, nothing undone (bad)'],
      ['Lock waits', '', '0'],
    ],
  },
  {
    name: '3. Both doctors leave (Two doctors, Repeatable Read, Plain)',
    rows: [
      ['Counts', 's2 Alice counts 2; s3 Bob counts 2 (his snapshot, taken at s3, has both)', '2, 2'],
      ['Writes', 's4 Alice\'s row, s5 Bob\'s row: different rows, no lock clash', '0 waits'],
      ['Commits', 's6 T1, s7 T2: neither changed a row the other changed, so Repeatable Read sees no conflict', 'both commit'],
      ['Final', '', 'on call: nobody (0)'],
      ['Expected vs actual', '', 'expected ≥ 1 · got 0 (bad)'],
      ['Anomaly', '', 'Write skew'],
      ['Rolled back / waits', '', 'none · 0'],
    ],
  },
];

export const DEFAULT_NOTE =
  'Default state (no preset): Transfer + audit, Read Committed, Plain, crash off → reads 100, 80, 70, audit $180, final A $70 · B $80 · total $150, anomaly Non-repeatable read, rolled back none, waits 0.';

export const MISSIONS: ReactNode[] = [
  <>
    Load {b('Lost like')}: {b('11')} likes with {b('2')} steps waiting: the transaction made T2 wait but didn&apos;t save the like. Set Fix to{' '}
    {code('Atomic UPDATE')}: {b('12')}, still {b('2')} waits, {b('0')} retries. Now set Fix back to {code('Plain')} and Level to{' '}
    {code('Repeatable Read')}: {b('12')} again, but by rolling T2 back and retrying {b('once')}.
  </>,
  <>
    Load {b('Crash mid-transfer')}: total {b('$120')}, $30 gone. Set Level to {code('Read Committed')}: total {b('$150')}, T1 rolled back by the crash.
    Turn Crash off: total {b('$150')}, but the auditor reports {b('$180')} (it read A as 100, then 70). Set Level to {code('Repeatable Read')}: audit{' '}
    {b('$150')}.
  </>,
  <>
    Load {b('Both doctors leave')}: {b('0')} on call, and Repeatable Read saw nothing wrong. Set Level to {code('Serializable')}: {b('1')} on call,{' '}
    {b('1')} retry, {b('0')} waits. Set Level to {code('Read Committed')} and Fix to {code('SELECT … FOR UPDATE')}: {b('1')} on call, {b('0')} retries,{' '}
    {b('3')} waits. Now set Level to {code('None')}: back to {b('0')}, because the lock was released as soon as each {code('SELECT')} ended.
  </>,
];

export const MISSION_ARITHMETIC =
  'Arithmetic for the missions: all values are rows of the outcome tables. (1) Counter RC Atomic: 12 · 0 · 2; Counter RR Plain: 12 · 1 · 2. (2) Transfer RC/on: reads 100, 50, 100, audit 150, final $100 / $50; RC/off: 100 + 80 = 180; RR/off: 100 + 50 = 150. (3) Doctors Ser Plain: 1 · 1 · 0; RC FOR UPDATE: 1 · 0 · 3; None FOR UPDATE: 0 · 0 · 0.';

// ---------------------------------------------------------------------------------------------
// Compare & Bridge
// ---------------------------------------------------------------------------------------------

export const RULE_OF_THUMB: ReactNode[] = [
  'Put every group of writes that must happen together (debit and credit) in one transaction, keep it short, and never wait for a network call or a user inside it.',
  <>
    Change one row with one atomic {code('UPDATE')} ({code('SET n = n + 1')}, {code('WHERE balance >= 30')}); when a decision reads several rows, lock
    what you read with {code('FOR UPDATE')} or run that transaction as Serializable.
  </>,
  'Know your database\'s default level, and wrap transactions in a retry loop that restarts the whole transaction on a serialization failure or deadlock.',
];

export const TOOLS_NOTE = 'Indicative; from memory, not verified against sources.';

export const TOOLS: { tool: string; kind: ReactNode; good: ReactNode; watch: ReactNode }[] = [
  {
    tool: 'PostgreSQL (oss)',
    kind: 'Relational database with MVCC; default Read Committed; Repeatable Read is snapshot isolation; Serializable is real serializability (SSI)',
    good: 'Readers never wait for writers; real Serializable without heavy locking',
    watch: (
      <>
        Read Uncommitted behaves as Read Committed; Repeatable Read and Serializable throw serialization failures ({code('40001')}) you must retry;
        long-open transactions keep old row versions around
      </>
    ),
  },
  {
    tool: 'MySQL with InnoDB (oss)',
    kind: 'Relational database with MVCC; default Repeatable Read',
    good: 'Snapshot reads by default; deadlocks detected at once, one transaction rolled back (error 1213)',
    watch: (
      <>
        Its Repeatable Read still loses a read-then-write update, because {code('UPDATE')} uses the latest row; extra locking around ranges can cause
        surprise waits and deadlocks
      </>
    ),
  },
  {
    tool: 'Microsoft SQL Server (commercial; Azure SQL)',
    kind: 'Relational database; default Read Committed implemented with locks',
    good: (
      <>
        Optional {code('READ_COMMITTED_SNAPSHOT')} and {code('SNAPSHOT')} isolation switch reads to row versions
      </>
    ),
    watch: (
      <>
        With plain locking Read Committed, readers wait for writers; Read Uncommitted ({code('NOLOCK')}) really does give dirty reads
      </>
    ),
  },
  {
    tool: 'Oracle Database (commercial)',
    kind: 'Relational database with MVCC; default Read Committed',
    good: 'Readers never block writers; mature tooling',
    watch: (
      <>
        No Repeatable Read; its {code('SERIALIZABLE')} is snapshot isolation, so write skew is still possible ({code('ORA-08177')} on a concurrent
        update)
      </>
    ),
  },
  {
    tool: 'CockroachDB (oss core / managed)',
    kind: 'Distributed SQL database; Serializable by default',
    good: 'Correct-by-default transactions even across machines',
    watch: (
      <>
        Clients must retry {code('40001')} errors, and contended rows retry often; newer versions also offer Read Committed (indicative)
      </>
    ),
  },
  {
    tool: 'MongoDB (oss / Atlas)',
    kind: 'Document database; single-document writes are atomic, multi-document transactions since 4.0',
    good: 'Changing one document is atomic without a transaction; snapshot reads inside a transaction',
    watch: (
      <>
        Multi-document transactions have a default 60 s limit (indicative) and fail with write conflicts you retry ({code('TransientTransactionError')});
        designing so one document holds what changes together is cheaper
      </>
    ),
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-09-isolation-levels',
  translations: [
    {
      intuition: '"Both flatmates read £40 and each wrote their own total"',
      mastery: 'Lost update in a read-modify-write; fixed by atomic update, SELECT … FOR UPDATE or a version check',
    },
    {
      intuition: '"Each doctor checked, then changed only their own row"',
      mastery: 'Write skew: a multi-row invariant broken under snapshot isolation; fixed by SSI, locking the read set, or materialising the conflict in one row',
    },
    {
      intuition: '"Readers see the last signed line instead of waiting"',
      mastery: 'MVCC snapshot visibility; the oldest open snapshot holds back cleanup of old versions',
    },
    {
      intuition: '"Nobody else opens the book while I\'m doing my sums"',
      mastery: 'Pessimistic concurrency control (row locks, 2PL): the cost is lock waits and deadlocks',
    },
    {
      intuition: '"The database says \'start again\'"',
      mastery: 'Optimistic concurrency / SSI: serialization failure (40001), abort rate and retry amplification',
    },
    {
      intuition: '"Same name, different rules in each database"',
      mastery: 'Engine-specific isolation semantics (PostgreSQL RC vs MySQL RR vs Oracle SERIALIZABLE = snapshot)',
    },
  ],
  changes: [
    'Retries stop being rare: on one hot row the rollback rate climbs towards 100% and only about one transaction commits per hold time, so you redesign the data (atomic updates, split the row) instead of choosing a stronger level.',
    'Long transactions and forgotten open sessions keep old row versions alive, so tables bloat and reads slow down; teams set transaction timeouts and watch the oldest open snapshot.',
    "The isolation level becomes a per-transaction decision made from a written list of invariants and the exact behaviour of your engine's default, not one global setting.",
  ],
};

// ---------------------------------------------------------------------------------------------
// Practice
// ---------------------------------------------------------------------------------------------

const Q = 'f18-transactions-acid-101-q';

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${Q}1`,
    kind: 'scenario',
    question: (
      <>
        A campus café app gives 10 loyalty points per purchase. The code runs {code('BEGIN; SELECT points FROM users WHERE id = 7;')} adds 10 in the app,
        then {code('UPDATE users SET points = :new WHERE id = 7; COMMIT;')} on PostgreSQL with its default level. Student 7 has {b('50')} points and
        makes two purchases at the same instant from two tills. Afterwards they have {b('60')}. What is the best fix?
      </>
    ),
    options: [
      { id: 'a', text: 'A. Nothing to fix in SQL: it is already inside a transaction, so the two tills must have sent one request.' },
      {
        id: 'b',
        text: (
          <>
            B. Replace the read and write with one statement: {code('UPDATE users SET points = points + 10 WHERE id = 7')}.
          </>
        ),
        correct: true,
      },
      { id: 'c', text: "C. Switch to Read Uncommitted so each till sees the other's new value sooner." },
      { id: 'd', text: 'D. Add an index on users.id so the update runs faster than the other till.' },
    ],
    hint: 'Write out what each till read and what each wrote. At Read Committed, what does the second writer do after it waits?',
    explanation: (
      <>
        Both tills read 50 and each wrote 50 + 10 = 60: a lost update. At Read Committed (PostgreSQL&apos;s default) the second {code('UPDATE')} waits
        for the first&apos;s lock, then writes the 60 it already computed. One atomic statement adds 10 to whatever is committed when its turn comes,
        giving <strong>70</strong> (B). A is wrong: a transaction gives all-or-nothing, not protection from a concurrent read-then-write. C is worse:
        Read Uncommitted allows dirty reads and still lets both read 50 if neither has written yet. D can&apos;t help: {code('id')} is the primary key and
        already indexed (F04), and racing faster only changes which till loses.
      </>
    ),
  },
  {
    id: `${Q}2`,
    kind: 'scenario',
    question: (
      <>
        At least one TA must staff the help desk. Priya and Sam are both signed in. Each one&apos;s &quot;sign off&quot; button runs, at Repeatable Read:
        count TAs signed in; if ≥ 2, set <em>my own</em> row to signed out; commit. Both click at the same moment and both are signed out. Which change
        prevents this?
      </>
    ),
    options: [
      { id: 'a', text: 'A. Nothing: Repeatable Read uses a snapshot, so this can\'t happen; it must be a bug in the button.' },
      {
        id: 'b',
        text: (
          <>
            B. Run the sign-off as Serializable with a retry loop (or lock every signed-in TA&apos;s row with {code('SELECT … FOR UPDATE')} before
            counting).
          </>
        ),
        correct: true,
      },
      { id: 'c', text: <>C. Make each update atomic: {code('UPDATE tas SET signed_in = false WHERE name = :me')}.</> },
      { id: 'd', text: 'D. Lower the level to Read Committed so each transaction sees the other\'s change.' },
    ],
    hint: 'Which rows did each transaction write? Did they ever write the same row?',
    explanation: (
      <>
        This is write skew: both counted 2 and each changed a different row, so neither a snapshot nor a row lock sees a clash. Serializable rolls one
        back at commit, and its retry counts 1 and stays; locking all the rows you counted makes the second count wait and then see 1 (B). A is exactly
        the trap: Repeatable Read stops lost updates and non-repeatable reads, not write skew. C is already what they do; the update is to their{' '}
        <em>own</em> row, and the problem is the count. D lets each see only committed changes, and neither committed before the other counted, so both
        still sign off.
      </>
    ),
  },
  {
    id: `${Q}3`,
    kind: 'scenario',
    question: (
      <>
        T1 moves $20 from account A to B: it updates A first, then B. At the same moment T2 moves $10 from B to A: it updates B first, then A. A has $100
        and B $50. What happens?
      </>
    ),
    options: [
      { id: 'a', text: 'A. Both wait for each other forever, and the app hangs until someone restarts the database.' },
      { id: 'b', text: 'B. Both commit, but one transfer overwrites the other and the total is no longer $150.' },
      {
        id: 'c',
        text: 'C. The database detects that each holds the lock the other needs, rolls one back with a deadlock error, and the app should retry it; always locking the lower account id first prevents it.',
        correct: true,
      },
      { id: 'd', text: 'D. The database merges the two transfers into one $10 transfer from A to B.' },
    ],
    hint: "T1 holds A's lock and wants B's; T2 holds B's and wants A's. Who can move first?",
    explanation: (
      <>
        This is a deadlock. The database checks for wait cycles (PostgreSQL after about 1 s, indicative), rolls one transaction back and lets the other
        finish; after the retry A = 100 − 20 + 10 = $90 and B = 50 + 20 − 10 = $60, total $150 (C). Locking accounts in a fixed order (lower id first) means
        both start with the same row, so one simply waits instead. A ignores deadlock detection. B can&apos;t happen: both use atomic updates under row
        locks, and one is rolled back entirely. D isn&apos;t something databases do; each transaction is all-or-nothing on its own.
      </>
    ),
  },
  {
    id: `${Q}4`,
    kind: 'scenario',
    question: (
      <>
        A transfer runs {code('BEGIN; debit A $30; credit B $30; COMMIT;')} and the app receives &quot;OK&quot;. {b('2 ms')} later the server loses
        power. The table pages for A and B had been changed only in RAM. After restart, what do you see?
      </>
    ),
    options: [
      { id: 'a', text: 'A. A $100, B $50: the change was only in RAM, so it is lost.' },
      {
        id: 'b',
        text: 'B. A $70, B $80: the commit record was flushed to the write-ahead log on disk before "OK", and recovery redoes the change.',
        correct: true,
      },
      { id: 'c', text: 'C. A $70, B $50: only the debit had reached disk.' },
      { id: 'd', text: 'D. It depends on luck: there is no way to know.' },
    ],
    hint: 'What does the database wait for before it answers "OK" to COMMIT?',
    explanation: (
      <>
        {code('COMMIT')} returns only after the log, with the commit record, is on disk; on restart the database replays committed work into the tables
        (B). A confuses the table pages (written later) with the log (written first). C would break atomicity: recovery redoes or undoes a transaction as
        a whole, never half. D is wrong because durability is exactly this promise, at default settings; settings that skip the flush can lose the last
        few commits, and a dead disk needs a replica (F09).
      </>
    ),
  },
];

export const DESIGN: { prompt: ReactNode; requirements: ReactNode[]; walkthrough: ReactNode[]; rubric: string[] } = {
  prompt: (
    <>
      &quot;CampusWallet&quot; lets students top up a balance by card, pay at campus cafés, and send money to each other. It has {b('10,000')} users
      today and plans for {b('1,000,000')} (a national chain of campus cafés). Every café payment goes into one merchant account,{' '}
      {code('dining')}. Choose the transaction boundaries for a purchase, a transfer and a top-up; the isolation level; which updates are atomic and how;
      how retries and deadlocks are handled; and estimate how busy the {code('dining')} balance row is at the lunch peak at both sizes. Show the
      arithmetic.
    </>
  ),
  requirements: [
    'Numbers (indicative). Per student per day: 2 café purchases, 0.5 transfers, 0.5 top-ups.',
    '40% of the day\'s purchases happen in the lunch hour.',
    'A purchase transaction takes 5 ms from its first statement to COMMIT (including the log flush).',
    'A row lock is held from the statement that changes the row until COMMIT, so updating dining last holds its lock about 1 ms.',
    'Rules: no balance below $0; every payment is recorded once in a ledger table.',
  ],
  walkthrough: [
    <>
      {b('Volumes.')} 10,000 users: purchases 20,000/day, transfers 5,000, top-ups 5,000 → {b('30,000/day')}. Lunch: 0.4 × 20,000 = 8,000 in 3,600 s ={' '}
      {b('2.2/s')}. At 1,000,000: purchases 2,000,000/day; lunch 800,000 ÷ 3,600 = {b('222.2/s')}; transfers 500,000 ÷ 86,400 = {b('5.8/s')}, top-ups{' '}
      {b('5.8/s')}; peak ≈ {b('234/s')} in total, comfortably one database (F08).
    </>,
    <>
      {b('Purchase boundary.')} One transaction: {code('BEGIN;')} {code('UPDATE wallets SET balance = balance - 4.50 WHERE id = :student AND balance >= 4.50')}{' '}
      (0 rows → insufficient funds → {code('ROLLBACK')}); {code('INSERT INTO ledger …')}; {code("UPDATE wallets SET balance = balance + 4.50 WHERE id = 'dining'")};{' '}
      {code('COMMIT')}. Add {code('CHECK (balance >= 0)')} as a backstop. All-or-nothing: no debit without the credit and the ledger row.
    </>,
    <>
      {b('Isolation level.')} Read Committed (PostgreSQL&apos;s default) is enough, because every balance change is an atomic {code('UPDATE')} that
      re-reads the committed row after waiting: no lost updates, and concurrent purchases at {code('dining')} wait rather than fail. At Repeatable Read the
      same purchases would be rolled back and retried whenever {code('dining')} changed under them (Play: Like counter, Atomic, RR).
    </>,
    <>
      {b('The hot row: dining.')} Busy share ≈ arrivals × hold time. Today: 2.2/s × 0.005 s = {b('1.1%')} even with the full 5 ms hold. At 1,000,000
      with {code('dining')} updated {b('first')}: 222.2 × 0.005 = {b('1.11 → 111%')}: more lock time than a second has, a queue that grows by 222.2 − 200 =
      22.2 purchases every second. Update it {b('last')}: 222.2 × 0.001 = {b('22%')} (ceiling 1,000/s, 4.5× headroom). Growth beyond that: split{' '}
      {code('dining')} into 10 rows chosen by {code('student_id mod 10')} (each 22.2/s × 1 ms = {b('2.2%')}) and report the balance as their sum.
    </>,
    <>
      {b('Retries at RR instead.')} At Repeatable Read about 22% of lunch purchases would find {code('dining')} changed after their snapshot and be
      retried, adding about 22% more transactions exactly at the peak. Another reason to stay at Read Committed with atomic updates.
    </>,
    <>
      {b('Transfers and deadlocks.')} A transfer is debit (conditional) + credit + ledger in one transaction. Two opposite transfers between the same
      students can deadlock, so update the {b('lower wallet id first')}. At 5.8/s spread over 1,000,000 wallets this is rare, but the code still catches
      &quot;deadlock detected&quot; and retries.
    </>,
    <>
      {b('Retry loop.')} Wrap each transaction: on a serialization failure or deadlock error, {code('ROLLBACK')} and rerun the {b('whole')} transaction,
      up to 3 times with a short pause. The client sends a request id (F02 idempotency) stored with a unique constraint on the ledger row, so a client that
      times out and resends doesn&apos;t pay twice.
    </>,
    <>
      {b('Top-ups.')} Charge the card with the payment provider {b('outside')} the transaction (never hold locks during an HTTP call), then record the
      top-up in a short transaction keyed by the provider&apos;s payment id. Making the provider and your database agree when one of them fails is F26.
    </>,
    <>
      {b('Reports.')} The finance &quot;total money in all wallets&quot; report runs at Repeatable Read so it sees one snapshot, not a total that is off
      by a transfer in flight (non-repeatable read).
    </>,
  ],
  rubric: [
    'You put the debit, credit and ledger row of each payment in one transaction and kept side effects (card charge) outside it.',
    'You made every balance change an atomic conditional UPDATE and named a constraint as a backstop.',
    'You chose an isolation level per transaction with a reason (Read Committed for atomic updates, Repeatable Read for the report) and said what the stronger level would cost.',
    "You computed the dining row's busy share at both sizes and fixed the hot row (update it last, then split it), not by picking a stronger level.",
    'You handled deadlocks (lock order) and retries (whole transaction, idempotent request id).',
  ],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'Transaction', def: DEFS.transaction },
  { term: 'ACID', def: DEFS.acid },
  { term: 'Write-ahead log', def: DEFS.wal },
  { term: 'Isolation level', def: DEFS.isolation },
  { term: 'Dirty read', def: DEFS.dirty },
  { term: 'Non-repeatable read', def: DEFS.nonRepeatable },
  { term: 'Lost update', def: DEFS.lost },
  { term: 'Write skew', def: DEFS.skew },
  { term: 'MVCC', def: DEFS.mvcc },
  { term: 'Deadlock', def: DEFS.deadlock },
];
