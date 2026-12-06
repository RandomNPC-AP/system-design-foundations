// Pure, deterministic replay of two overlapping transactions. No randomness, no floating point.
// All durations and defaults mentioned in the chapter are indicative; the rules follow PostgreSQL-style MVCC,
// except Read Uncommitted, which follows the textbook / SQL Server behaviour.

export type Scenario = 'transfer' | 'counter' | 'doctors';
export type Level = 'none' | 'ru' | 'rc' | 'rr' | 'ser';
export type Fix = 'plain' | 'atomic' | 'forupdate';
export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';
/** idle = nothing happens; ran = executed; wait = blocked on a lock; bad = rolled back or anomaly; commit = COMMIT succeeded. */
export type CellTone = 'idle' | 'ran' | 'wait' | 'bad' | 'commit';
export type RolledBack = 'none' | 'T2 retried' | 'T1 (crash)' | 'T1 died, nothing undone';

export interface SimInput {
  scenario: Scenario;
  level: Level;
  fix: Fix;
  crash: boolean;
}

export interface Row {
  step: string;
  t1: string;
  t2: string;
  committed: string;
  tone1: CellTone;
  tone2: CellTone;
}

export interface Metric {
  label: string;
  value: string;
  tone: Tone;
  hint?: string;
}

export interface StripItem {
  label: string;
  value: string;
  expected?: string;
  bad: boolean;
}

export interface Facts {
  reads?: [number, number, number];
  audit?: number;
  a?: number;
  b?: number;
  total?: number;
  likes?: number;
  onCall?: number;
}

export interface SimResult {
  input: SimInput;
  timeline: Row[];
  finalValues: string;
  expected: string;
  ok: boolean;
  anomalyName: string;
  anomaly: { name: string; why: string } | null;
  retries: 0 | 1;
  rolledBack: RolledBack;
  waits: number;
  events: string[];
  metrics: Metric[];
  strip: StripItem[];
  facts: Facts;
}

export const DEFAULTS: SimInput = { scenario: 'transfer', level: 'rc', fix: 'plain', crash: false };

export const LEVEL_LABEL: Record<Level, string> = {
  none: 'None (autocommit)',
  ru: 'Read Uncommitted',
  rc: 'Read Committed',
  rr: 'Repeatable Read',
  ser: 'Serializable',
};

const SCENARIOS: Scenario[] = ['transfer', 'counter', 'doctors'];
const LEVELS: Level[] = ['none', 'ru', 'rc', 'rr', 'ser'];
const FIXES: Fix[] = ['plain', 'atomic', 'forupdate'];

export function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

const money = (n: number): string => `$${Math.round(finite(n))}`;
const int = (n: number): string => String(Math.round(finite(n)));

/** Unknown options fall back to the default; Fix is forced to plain outside Like counter / Two doctors; Crash to false outside Transfer. */
export function normalise(raw: SimInput): SimInput {
  const scenario = SCENARIOS.includes(raw.scenario) ? raw.scenario : DEFAULTS.scenario;
  const level = LEVELS.includes(raw.level) ? raw.level : DEFAULTS.level;
  const fix = scenario !== 'transfer' && FIXES.includes(raw.fix) ? raw.fix : 'plain';
  const crash = scenario === 'transfer' && raw.crash === true;
  return { scenario, level, fix, crash };
}

// ---------------------------------------------------------------------------------------------
// Transfer + audit: replayed directly from the step table.
// ---------------------------------------------------------------------------------------------

interface TransferOut {
  rows: Row[];
  reads: [number, number, number];
  audit: number;
  a: number;
  b: number;
}

function replayTransfer(level: Level, crash: boolean): TransferOut {
  const none = level === 'none';
  const snapshotLevel = level === 'rr' || level === 'ser';
  const committed = { A: 100, B: 50 };
  let ws: { A?: number; B?: number } = {};
  let snap: { A: number; B: number } | null = null;
  const rows: Row[] = [];
  const show = () => `${money(committed.A)} / ${money(committed.B)}`;
  const push = (step: number, t1: string, t2: string, tone1: CellTone, tone2: CellTone) =>
    rows.push({ step: `s${step}`, t1, t2, committed: show(), tone1, tone2 });

  // What T2 sees for a row at this moment.
  const view = (row: 'A' | 'B'): { v: number; dirty: boolean } => {
    if (snapshotLevel) {
      if (snap === null) snap = { A: committed.A, B: committed.B };
      return { v: snap[row], dirty: false };
    }
    if (level === 'ru' && ws[row] !== undefined) return { v: ws[row] as number, dirty: true };
    return { v: committed[row], dirty: false };
  };

  if (!none) push(1, 'BEGIN', 'BEGIN', 'ran', 'ran');

  // s2: T1 debits A.
  if (none) committed.A = 70;
  else ws = { A: 70 };
  push(2, none ? 'debit A → $70 (saved on its own)' : 'debit A → $70 (uncommitted)', '—', 'ran', 'idle');

  // s3: T2 reads A.
  const r1 = view('A');
  push(3, '—', `read A → ${money(r1.v)}${r1.dirty ? ' (T1 has not committed: dirty read)' : ''}`, 'idle', r1.dirty ? 'bad' : 'ran');

  // s4: T1 credits B, or crashes.
  if (crash) {
    if (!none) ws = {};
    push(4, 'crashes before crediting B', '—', 'bad', 'idle');
  } else {
    if (none) committed.B = 80;
    else ws = { ...ws, B: 80 };
    push(4, none ? 'credit B → $80 (saved on its own)' : 'credit B → $80 (uncommitted)', '—', 'ran', 'idle');
  }

  // s5: T1 commits.
  if (!none && !crash) {
    committed.A = ws.A as number;
    committed.B = ws.B as number;
    ws = {};
    push(5, 'COMMIT', '—', 'commit', 'idle');
  } else {
    push(5, '—', '—', 'idle', 'idle');
  }

  // s6, s7: T2 reads B, then A again.
  const rb = view('B');
  push(6, '—', `read B → ${money(rb.v)}`, 'idle', 'ran');
  const r3 = view('A');
  const nonRepeatable = level === 'rc' && r3.v !== r1.v;
  push(7, '—', `read A again → ${money(r3.v)}${nonRepeatable ? ` (was ${money(r1.v)})` : ''}`, 'idle', nonRepeatable ? 'bad' : 'ran');

  // s8: T2 finishes.
  const audit = r1.v + rb.v;
  push(8, '—', `${none ? '' : 'COMMIT; '}audit = ${money(r1.v)} + ${money(rb.v)} = ${money(audit)}`, 'idle', audit === 150 ? 'commit' : 'bad');

  return { rows, reads: [r1.v, rb.v, r3.v], audit, a: committed.A, b: committed.B };
}

// ---------------------------------------------------------------------------------------------
// Like counter and Two doctors: a tiny lock + snapshot engine that replays the scripts.
// ---------------------------------------------------------------------------------------------

interface OpResult {
  text: string;
  tone?: CellTone;
  /** Decision op that ends the transaction: run the following COMMIT in the same row. */
  merge?: boolean;
}

interface Ctx {
  tx: Tx;
  afterWait: boolean;
  view: (key: string) => number;
  latest: (key: string) => number;
  committedOf: (key: string) => number;
  put: (key: string, v: number) => void;
}

interface Op {
  kind: 'idle' | 'read' | 'write' | 'commit';
  lock?: string[];
  attempt?: string | ((vars: Record<string, number>) => string);
  run: (c: Ctx) => OpResult;
}

interface Tx {
  id: 1 | 2;
  makeOps: () => Op[];
  ops: Op[];
  pc: number;
  ws: Record<string, number>;
  vars: Record<string, number>;
  reads: Set<string>;
  writes: Set<string>;
  snap: Record<string, number> | null;
  snapStep: number | null;
  waiting: boolean;
  prefix: string;
  committedAt: number | null;
  frozenReads: Set<string>;
  frozenWrites: Set<string>;
}

interface Script {
  initial: Record<string, number>;
  ops: (me: 1 | 2) => Op[];
  order: (1 | 2)[];
  show: (committed: Record<string, number>) => string;
}

const IDLE: Op = { kind: 'idle', run: () => ({ text: '—' }) };
const COMMIT: Op = { kind: 'commit', run: () => ({ text: 'COMMIT' }) };

function names(c: (k: string) => number): string {
  const list: string[] = [];
  if (c('alice') === 1) list.push('Alice');
  if (c('bob') === 1) list.push('Bob');
  return `${list.length > 0 ? list.join(', ') : 'nobody'} (${list.length})`;
}

function counterScript(fix: Fix, level: Level): Script {
  const none = level === 'none';
  const write: Op = {
    kind: 'write',
    lock: ['likes'],
    attempt: (vars) => `write ${vars.v + 1}`,
    run: (c) => {
      const next = c.tx.vars.v + 1;
      const lost = c.committedOf('likes') !== c.tx.vars.v;
      c.put('likes', next);
      const text = none ? `write ${next} (saved)` : c.afterWait ? `write ${next} goes in` : `write ${next} (row locked)`;
      return { text, tone: lost ? 'bad' : 'ran' };
    },
  };
  const plainRead: Op = {
    kind: 'read',
    run: (c) => {
      const v = c.view('likes');
      c.tx.vars.v = v;
      c.tx.reads.add('likes');
      return { text: `read → ${v}` };
    },
  };
  const forUpdateRead: Op = {
    kind: 'read',
    lock: ['likes'],
    attempt: 'read FOR UPDATE',
    run: (c) => {
      const v = c.view('likes');
      c.tx.vars.v = v;
      c.tx.reads.add('likes');
      const text = c.afterWait ? `read returns ${v} (locked)` : none ? `read FOR UPDATE → ${v}` : `read FOR UPDATE → ${v} (locked)`;
      return { text };
    },
  };
  const atomic: Op = {
    kind: 'write',
    lock: ['likes'],
    attempt: 'likes = likes + 1',
    run: (c) => {
      const base = c.latest('likes');
      c.put('likes', base + 1);
      const text = c.afterWait
        ? `re-applies +1 to ${base} → ${base + 1}`
        : none
          ? `likes = likes + 1 → ${base + 1} (saved)`
          : `likes = likes + 1 → ${base + 1} (locked)`;
      return { text };
    },
  };
  const build = (): Op[] => {
    if (fix === 'atomic') return [IDLE, atomic, COMMIT];
    return fix === 'forupdate' ? [forUpdateRead, write, COMMIT] : [plainRead, write, COMMIT];
  };
  const order: (1 | 2)[] = fix === 'forupdate' ? [1, 2, 1, 1, 2, 2] : [1, 2, 1, 2, 1, 2];
  return { initial: { likes: 10 }, ops: build, order, show: (c) => String(c.likes) };
}

function doctorsScript(fix: Fix, level: Level): Script {
  const none = level === 'none';
  const nameOf = (me: 1 | 2) => (me === 1 ? 'Alice' : 'Bob');
  const keyOf = (me: 1 | 2) => (me === 1 ? 'alice' : 'bob');
  const otherKey = (me: 1 | 2) => (me === 1 ? 'bob' : 'alice');

  const plainRead: Op = {
    kind: 'read',
    run: (c) => {
      const n = c.view('alice') + c.view('bob');
      c.tx.vars.n = n;
      c.tx.reads.add('alice');
      c.tx.reads.add('bob');
      return { text: `count → ${n}` };
    },
  };
  const forUpdateRead: Op = {
    kind: 'read',
    lock: ['alice', 'bob'],
    attempt: 'locks the on-call rows',
    run: (c) => {
      const n = c.view('alice') + c.view('bob');
      c.tx.vars.n = n;
      c.tx.reads.add('alice');
      c.tx.reads.add('bob');
      const list = names(c.view);
      const text = c.afterWait ? `read re-checks on_call → ${list}` : none ? `read FOR UPDATE → ${list}` : `locks the on-call rows → ${list}`;
      return { text };
    },
  };
  const decide = (me: 1 | 2): Op => ({
    kind: 'write',
    lock: [keyOf(me)],
    attempt: `${nameOf(me)} off`,
    run: (c) => {
      const n = c.tx.vars.n;
      if (n >= 2) {
        c.put(keyOf(me), 0);
        const gone = none && c.committedOf(otherKey(me)) === 0;
        const text = none
          ? `${nameOf(me)} off (saved)`
          : me === 1
            ? 'Alice off (her row locked)'
            : 'Bob off (his row; no wait)';
        return { text, tone: gone ? 'bad' : 'ran' };
      }
      return { text: none ? `${n} < 2, stay on call` : `${n} < 2, stay on call; COMMIT`, merge: !none };
    },
  });
  const atomic = (me: 1 | 2): Op => ({
    kind: 'write',
    lock: ['count'],
    attempt: 'conditional decrement',
    run: (c) => {
      const base = c.latest('count');
      if (base >= 2) {
        c.put('count', base - 1);
        c.put(keyOf(me), 0);
        const tail = none ? `(count ${base - 1}, saved)` : `(count ${base - 1} uncommitted, locked)`;
        return { text: `decrement → 1 row ${tail}, ${nameOf(me)} off` };
      }
      return {
        text: c.afterWait
          ? `re-checks on_call >= 2 on the new row → false → 0 rows, ${nameOf(me)} stays`
          : `decrement → 0 rows, ${nameOf(me)} stays`,
      };
    },
  });
  const build = (me: 1 | 2): Op[] => {
    if (fix === 'atomic') return [IDLE, atomic(me), COMMIT];
    return fix === 'forupdate' ? [forUpdateRead, decide(me), COMMIT] : [plainRead, decide(me), COMMIT];
  };
  const order: (1 | 2)[] = fix === 'forupdate' ? [1, 2, 1, 1, 2, 2] : [1, 2, 1, 2, 1, 2];
  return {
    initial: { alice: 1, bob: 1, count: 2 },
    ops: build,
    order,
    show: (c) => names((k) => c[k]),
  };
}

interface EngineOut {
  rows: Row[];
  committed: Record<string, number>;
  retries: number;
}

function runEngine(level: Level, script: Script): EngineOut {
  const none = level === 'none';
  const snapshotLevel = level === 'rr' || level === 'ser';
  const committed: Record<string, number> = { ...script.initial };
  const lastCommit: Record<string, number> = {};
  const locks: Record<string, 1 | 2 | undefined> = {};
  const rows: Row[] = [];
  let retries = 0;

  // Autocommit has no BEGIN / COMMIT: drop the COMMIT entries.
  const makeOps = (me: 1 | 2) => () => (none ? script.ops(me).filter((o) => o.kind !== 'commit') : script.ops(me));
  let order: (1 | 2)[] = [];
  const counts = { 1: 0, 2: 0 };
  const full = { 1: script.ops(1), 2: script.ops(2) };
  for (const id of script.order) {
    const op = full[id][counts[id]];
    counts[id] += 1;
    if (!none || op.kind !== 'commit') order.push(id);
  }

  const mk = (id: 1 | 2): Tx => ({
    id,
    makeOps: makeOps(id),
    ops: makeOps(id)(),
    pc: 0,
    ws: {},
    vars: {},
    reads: new Set(),
    writes: new Set(),
    snap: null,
    snapStep: null,
    waiting: false,
    prefix: '',
    committedAt: null,
    frozenReads: new Set(),
    frozenWrites: new Set(),
  });
  const T: Record<1 | 2, Tx> = { 1: mk(1), 2: mk(2) };

  let step = 1;
  if (!none) {
    rows.push({ step: 's1', t1: 'BEGIN', t2: 'BEGIN', committed: script.show(committed), tone1: 'ran', tone2: 'ran' });
  }
  step = 2;

  const release = (tx: Tx) => {
    for (const k of Object.keys(locks)) if (locks[k] === tx.id) locks[k] = undefined;
  };

  const touch = (tx: Tx, op: Op) => {
    if (snapshotLevel && tx.snapStep === null && op.kind !== 'idle') {
      tx.snapStep = step;
      tx.snap = { ...committed };
    }
  };

  const fail = (tx: Tx, text: string): { text: string; tone: CellTone } => {
    release(tx);
    retries += 1;
    tx.ws = {};
    tx.vars = {};
    tx.reads = new Set();
    tx.writes = new Set();
    tx.snap = null;
    tx.snapStep = null;
    tx.waiting = false;
    tx.ops = tx.makeOps();
    tx.pc = 0;
    tx.prefix = 'T2 retry: BEGIN, ';
    order = order.filter((id) => id !== tx.id);
    for (let i = 0; i < tx.ops.length; i += 1) order.push(tx.id);
    return { text, tone: 'bad' };
  };

  const doCommit = (tx: Tx): { text: string; tone: CellTone } => {
    const other = T[tx.id === 1 ? 2 : 1];
    if (level === 'ser' && tx.snapStep !== null && other.committedAt !== null && other.committedAt > tx.snapStep) {
      const hitsMyReads = [...other.frozenWrites].some((k) => tx.reads.has(k));
      const hitsTheirReads = [...tx.writes].some((k) => other.frozenReads.has(k));
      if (hitsMyReads && hitsTheirReads) return fail(tx, 'serialization failure at COMMIT, rolled back');
    }
    for (const k of Object.keys(tx.ws)) {
      committed[k] = tx.ws[k];
      lastCommit[k] = step;
    }
    tx.committedAt = step;
    tx.frozenReads = new Set(tx.reads);
    tx.frozenWrites = new Set(tx.writes);
    tx.ws = {};
    release(tx);
    const dead = script.show(committed).startsWith('nobody');
    return { text: 'COMMIT', tone: dead ? 'bad' : 'commit' };
  };

  const exec = (tx: Tx): { text: string; tone: CellTone } => {
    const op = tx.ops[tx.pc];
    touch(tx, op);
    const afterWait = tx.waiting;
    tx.waiting = false;
    if (op.kind === 'commit') {
      tx.pc += 1;
      const r = doCommit(tx);
      return r.tone === 'bad' && r.text !== 'COMMIT' ? r : { text: tx.prefix + r.text, tone: r.tone };
    }
    if (!none && snapshotLevel && op.lock && tx.snapStep !== null && op.lock.some((k) => (lastCommit[k] ?? -1) > (tx.snapStep as number))) {
      return fail(tx, 'serialization failure, rolled back');
    }
    if (!none && op.lock) for (const k of op.lock) locks[k] = tx.id;
    tx.pc += 1;
    const ctx: Ctx = {
      tx,
      afterWait,
      view: (k) => {
        if (k in tx.ws) return tx.ws[k];
        if (snapshotLevel && tx.snap) return tx.snap[k];
        if (level === 'ru') {
          const o = T[tx.id === 1 ? 2 : 1];
          if (k in o.ws) return o.ws[k];
        }
        return committed[k];
      },
      latest: (k) => (k in tx.ws ? tx.ws[k] : committed[k]),
      committedOf: (k) => committed[k],
      put: (k, v) => {
        tx.writes.add(k);
        if (none) {
          committed[k] = v;
          lastCommit[k] = step;
        } else tx.ws[k] = v;
      },
    };
    const res = op.run(ctx);
    const text = tx.prefix + res.text;
    tx.prefix = '';
    let tone: CellTone = res.tone ?? (op.kind === 'idle' ? 'idle' : 'ran');
    if (res.merge && tx.ops[tx.pc]?.kind === 'commit') {
      tx.pc += 1;
      const idx = order.indexOf(tx.id);
      if (idx >= 0) order.splice(idx, 1);
      const r = doCommit(tx);
      if (r.text !== 'COMMIT') return r;
      tone = r.tone;
    }
    return { text, tone };
  };

  let guard = 0;
  while (order.length > 0 && guard < 60) {
    guard += 1;
    const headId = order[0];
    const tx = T[headId];
    const other = T[headId === 1 ? 2 : 1];
    const op = tx.ops[tx.pc];
    const cells: Record<1 | 2, { text: string; tone: CellTone }> = {
      1: { text: '—', tone: 'idle' },
      2: { text: '—', tone: 'idle' },
    };
    touch(tx, op);
    const blocked = !none && op.lock !== undefined && op.lock.some((k) => locks[k] !== undefined && locks[k] !== tx.id);
    if (blocked) {
      if (!tx.waiting) {
        tx.waiting = true;
        const att = typeof op.attempt === 'function' ? op.attempt(tx.vars) : (op.attempt ?? 'statement');
        cells[tx.id] = { text: `${tx.prefix}${att} → waiting`, tone: 'wait' };
      } else {
        cells[tx.id] = { text: 'waiting', tone: 'wait' };
        const idx = order.indexOf(other.id);
        if (idx >= 0) {
          order.splice(idx, 1);
          cells[other.id] = exec(other);
        }
      }
    } else {
      order.shift();
      cells[tx.id] = exec(tx);
    }
    rows.push({
      step: `s${step}`,
      t1: cells[1].text,
      t2: cells[2].text,
      committed: script.show(committed),
      tone1: cells[1].tone,
      tone2: cells[2].tone,
    });
    step += 1;
  }
  return { rows, committed, retries };
}

// ---------------------------------------------------------------------------------------------
// Public simulate()
// ---------------------------------------------------------------------------------------------

const EV = {
  noneOff:
    "No transaction: T1's debit was saved by itself at step 2, so until step 4 anyone reading saw A $70 + B $50 = $120. It ended at $150 only because nothing crashed.",
  noneCrash:
    'No transaction: the debit of A was saved by itself and the credit never ran. There is nothing to roll back, so $30 is gone: total $120.',
  dirty: 'Dirty read: at Read Uncommitted the auditor read A = $70 at step 3, before T1 committed.',
  dirtyLuck: 'T1 committed afterwards, so the $70 happened to become real and the audit came out right ($150). That was luck.',
  dirtyCrash: 'T1 then crashed and was rolled back, so the audit added up a $70 that never existed: $120 instead of $150.',
  nonRepeatable:
    'Non-repeatable read: the auditor read A = $100 (last committed) at step 3 and $70 at step 7, because T1 committed in between. Its first A plus B = $80 reports $180.',
  wal: 'T1 crashed before COMMIT. On restart the write-ahead log has no commit record for it, so its debit of A is undone: A $100, B $50, total $150. All or nothing.',
  snapshot:
    'Snapshot: the auditor sees the database as it was at its first read (step 3), A $100 and B $50, every time it reads, and never waits for T1.',
  mvcc: 'The auditor read A while T1 held its new value: MVCC handed it the last committed version instead of making it wait.',
  fixIgnored: 'Fix only changes Like counter and Two doctors; the transfer already uses one-statement updates.',
  lost: 'Lost update: both transactions read 10 and each wrote 10 + 1 = 11, so one like vanished.',
  noLockNone: "Without a transaction, FOR UPDATE's lock is released the moment the SELECT finishes, so it protects nothing.",
  serFail:
    'Serialization failure: T2 tried to change a row that T1 changed and committed after T2’s snapshot. The database rolled T2 back and the retry started from the new value.',
  atomicNone: 'A single statement is its own tiny transaction, so the atomic UPDATE is correct even without BEGIN: 12, and nothing waits.',
  atomicRc: 'Atomic UPDATE: likes = likes + 1 reads and writes in one step; after the wait T2 added 1 to the committed 11, giving 12 with no retry.',
  forUpdateRc: "FOR UPDATE locked the row at read time: T2's read waited for T1's COMMIT, then read 11 instead of 10.",
  skew: 'Write skew: each doctor counted 2 on call, then each went off call on their own row. No row was written twice, so row locks never clashed: nobody is on call.',
  skewRr:
    'Repeatable Read stops lost updates, not write skew: the snapshot checks rows you both *wrote*, and these two wrote different rows.',
  serPlain:
    'Serializable spotted that each transaction read a row the other changed, a result no one-at-a-time order gives, and rolled T2 back at COMMIT. The retry counted 1, so Bob stayed.',
  docAtomic:
    'One shared count row turns two separate decisions into writes to the same row: T2 went second, found on_call = 1 and changed 0 rows.',
  docForUpdate: "Locking the rows you read: T2's count waited for T1, then saw only Bob on call (1), so Bob stayed.",
} as const;

export function simulate(raw: SimInput): SimResult {
  const fixIgnored = raw.scenario === 'transfer' && raw.fix !== 'plain';
  const input = normalise(raw);
  const { scenario, level, fix, crash } = input;
  const lvlName = LEVEL_LABEL[level];
  const events: string[] = [];
  const facts: Facts = {};
  let timeline: Row[] = [];
  let finalValues = '';
  let expected = '';
  let ok = true;
  let anomalyName = 'none';
  let why = '';
  let rolledBack: RolledBack = 'none';
  let retries: 0 | 1 = 0;
  let strip: StripItem[] = [];
  let actual = '';

  if (scenario === 'transfer') {
    const t = replayTransfer(level, crash);
    timeline = t.rows;
    const total = t.a + t.b;
    facts.reads = t.reads;
    facts.audit = t.audit;
    facts.a = t.a;
    facts.b = t.b;
    facts.total = total;
    finalValues = `A ${money(t.a)} · B ${money(t.b)} · total ${money(total)}`;
    expected = 'total $150, audit $150';
    actual = `total $150 → ${money(total)} · audit $150 → ${money(t.audit)}`;
    ok = total === 150 && t.audit === 150;
    const dirtyRead = level === 'ru';
    if (level === 'none') {
      if (crash) {
        anomalyName = 'Half-done transfer (not atomic)';
        why = EV.noneCrash;
        rolledBack = 'T1 died, nothing undone';
      } else {
        anomalyName = 'none seen';
        why = EV.noneOff;
      }
    } else if (dirtyRead) {
      anomalyName = crash ? 'Dirty read' : 'Dirty read (harmless this time)';
      why = crash ? EV.dirtyCrash : EV.dirtyLuck;
    } else if (level === 'rc' && t.reads[0] !== t.reads[2]) {
      anomalyName = 'Non-repeatable read';
      why = EV.nonRepeatable;
    }
    if (level !== 'none' && crash) rolledBack = 'T1 (crash)';
    events.push(level === 'none' ? (crash ? EV.noneCrash : EV.noneOff) : '');
    if (dirtyRead) events.push(EV.dirty, crash ? EV.dirtyCrash : EV.dirtyLuck);
    if (level === 'rc' && !crash) events.push(EV.nonRepeatable);
    if (level !== 'none' && crash) events.push(EV.wal);
    if (level === 'rr' || level === 'ser') events.push(EV.snapshot);
    if (level === 'rc' || level === 'rr' || level === 'ser') events.push(EV.mvcc);
    if (fixIgnored) events.push(EV.fixIgnored);
    strip = [
      { label: 'A', value: money(t.a), bad: false },
      { label: 'B', value: money(t.b), bad: false },
      { label: 'Total A + B', value: money(total), expected: '$150', bad: total !== 150 },
      { label: 'Audit total', value: money(t.audit), expected: '$150', bad: t.audit !== 150 },
    ];
  } else if (scenario === 'counter') {
    const e = runEngine(level, counterScript(fix, level));
    timeline = e.rows;
    const likes = e.committed.likes;
    facts.likes = likes;
    retries = e.retries > 0 ? 1 : 0;
    rolledBack = retries === 1 ? 'T2 retried' : 'none';
    finalValues = `likes ${int(likes)}`;
    expected = 'likes 12';
    actual = `expected 12 · got ${int(likes)}`;
    ok = likes === 12;
    if (!ok) {
      anomalyName = 'Lost update';
      why = EV.lost;
    }
    if (!ok) events.push(EV.lost);
    if (!ok && (level === 'ru' || level === 'rc')) {
      events.push(
        `Being inside a transaction didn't help: at ${lvlName} T2 waited for T1's lock, then overwrote T1's 11 with the 11 it computed from its old read.`,
      );
    }
    if (level === 'none' && fix === 'forupdate') events.push(EV.noLockNone);
    if (level === 'rr' || level === 'ser') events.push(EV.serFail);
    if (fix === 'atomic' && (level === 'ru' || level === 'rc')) events.push(EV.atomicRc);
    if (fix === 'atomic' && level === 'none') events.push(EV.atomicNone);
    if (fix === 'forupdate' && (level === 'ru' || level === 'rc')) events.push(EV.forUpdateRc);
    strip = [{ label: 'posts.likes (post 7)', value: int(likes), expected: '12', bad: !ok }];
  } else {
    const e = runEngine(level, doctorsScript(fix, level));
    timeline = e.rows;
    const n = e.committed.alice + e.committed.bob;
    facts.onCall = n;
    retries = e.retries > 0 ? 1 : 0;
    rolledBack = retries === 1 ? 'T2 retried' : 'none';
    finalValues = `on call: ${names((k) => e.committed[k])}`;
    expected = 'on call at least 1';
    actual = `expected ≥ 1 · got ${n}`;
    ok = n >= 1;
    if (!ok) {
      anomalyName = 'Write skew';
      why = EV.skew;
      events.push(EV.skew);
      if (level === 'rr') events.push(EV.skewRr);
    }
    if (level === 'none' && fix === 'forupdate') events.push(EV.noLockNone);
    if (level === 'ser' && fix === 'plain') events.push(EV.serPlain);
    if ((level === 'rr' || level === 'ser') && fix !== 'plain') events.push(EV.serFail);
    if (fix === 'atomic' && (level === 'ru' || level === 'rc' || level === 'none')) events.push(EV.docAtomic);
    if (fix === 'forupdate' && (level === 'ru' || level === 'rc')) events.push(EV.docForUpdate);
    strip = [
      { label: 'Alice on_call', value: e.committed.alice === 1 ? 'true' : 'false', bad: false },
      { label: 'Bob on_call', value: e.committed.bob === 1 ? 'true' : 'false', bad: false },
      { label: 'On call', value: int(n), expected: '≥ 1', bad: !ok },
    ];
  }

  const waits = timeline.filter((r) => r.tone1 === 'wait' || r.tone2 === 'wait').length;
  if (waits > 0) {
    events.push(
      `T2 spent ${waits} steps waiting for T1's row lock: only one transaction can change a row at a time, and locks are held until COMMIT.`,
    );
  }
  const cleanEvents = events.filter((e) => e !== '');
  const anomaly = anomalyName === 'none' ? null : { name: anomalyName, why };

  const rbText: Record<RolledBack, string> = {
    none: 'none',
    'T2 retried': 'T2 retried once',
    'T1 (crash)': 'T1 rolled back (crash)',
    'T1 died, nothing undone': 'T1 died, nothing undone',
  };
  const rbTone: Record<RolledBack, Tone> = {
    none: 'ok',
    'T2 retried': 'warn',
    'T1 (crash)': 'neutral',
    'T1 died, nothing undone': 'bad',
  };
  const anomTone: Tone = anomalyName === 'none' ? 'ok' : anomalyName === 'none seen' || anomalyName === 'Dirty read (harmless this time)' ? 'warn' : 'bad';

  const metrics: Metric[] = [
    { label: 'Final values', value: finalValues, tone: 'neutral' },
    { label: 'Expected vs actual', value: actual, tone: ok ? 'ok' : 'bad' },
    { label: 'Anomaly', value: anomalyName, tone: anomTone, ...(why ? { hint: why } : {}) },
    { label: 'Rolled back / retried', value: rbText[rolledBack], tone: rbTone[rolledBack] },
    {
      label: 'Lock waits',
      value: `${waits} steps waiting`,
      tone: waits === 0 ? 'ok' : 'warn',
      hint: 'rows in which a transaction is blocked on another’s row lock',
    },
  ];

  return {
    input,
    timeline,
    finalValues,
    expected,
    ok,
    anomalyName,
    anomaly,
    retries,
    rolledBack,
    waits,
    events: cleanEvents,
    metrics,
    strip,
    facts,
  };
}
