export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';

export type Approach = 'naive' | '2pc' | 'saga' | 'outbox';
export type Failure = 'none' | 'oos' | 'paydown' | 'crashmid' | 'crashpub';
export type DownKey = '10s' | '1min' | '10min';

export interface SimInput {
  approach: Approach;
  failure: Failure;
  rtt: number; // r: 10 to 100 ms, step 10
  down: DownKey;
}

export interface Metric {
  label: string;
  value: string;
  tone: Tone;
  hint?: string;
}

export type RowTone = 'run' | 'wait' | 'fail' | 'commit';
export interface StepRow {
  step: string;
  service: string;
  what: string;
  at: number | null; // ms; null = no state change (shown as a dash)
  tone: RowTone;
}

export type BoxKey = 'orders' | 'payments' | 'inventory' | 'email';
export type BoxTone = 'agree' | 'later' | 'disagree';
export interface ServiceBox {
  key: BoxKey;
  title: string;
  state: string;
  tone: BoxTone;
}

export interface FinalState {
  order: string;
  wallet: string;
  stock: number;
  email: string;
}

export type AgreeKind = 'yes' | 'temp' | 'no';
export type UKind = 'success' | 'fail' | 'dropped';

export interface SimResult {
  a: Approach;
  f: Failure;
  r: number;
  D: number;
  U: number;
  uMsg: string;
  uKind: UKind;
  F: number;
  W: number | null; // null = never
  windowStart: number;
  agree: AgreeKind;
  agreeWhat: string;
  L: number;
  B: number;
  inDoubt: boolean;
  comp: number;
  dup: number;
  final: FinalState;
  boxes: ServiceBox[];
  rows: StepRow[];
  metrics: Metric[];
  events: string[];
}

// All constants are indicative toy numbers.
export const C_MS = 5;
export const TIMEOUT = 1000;
export const RELAY_MS = 1000;
export const HOT_RATE = 2;
export const DOWN_MS: Record<DownKey, number> = { '10s': 10000, '1min': 60000, '10min': 600000 };

export const DEFAULTS: SimInput = { approach: 'naive', failure: 'none', rtt: 10, down: '1min' };

export const APPROACHES: Approach[] = ['naive', '2pc', 'saga', 'outbox'];
export const FAILURES: Failure[] = ['none', 'oos', 'paydown', 'crashmid', 'crashpub'];

export const finite = (n: number, fallback = 0): number => (Number.isFinite(n) ? n : fallback);

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, finite(n, lo)));

/** Under 10,000 ms: `1,040 ms`. 10,000 ms and above: seconds, 1 decimal (`60.0 s`). */
export function fmtMs(ms: number): string {
  const v = Math.round(finite(ms));
  if (v < 10000) return `${v.toLocaleString('en-US')} ms`;
  return `${(Math.round(v / 100) / 10).toFixed(1)} s`;
}

export const fmtInt = (n: number): string => Math.round(finite(n)).toLocaleString('en-US');

interface P {
  r: number;
  c: number;
  T: number;
  R: number;
  D: number;
}

interface Core {
  U: number;
  uMsg: string;
  uKind: UKind;
  F: number;
  W: number | null;
  windowStart: number;
  agree: AgreeKind;
  agreeWhat: string;
  L: number;
  comp: number;
  dup: number;
  final: FinalState;
  emailBox: string;
  at: Record<BoxKey, number | null>;
  disagree: BoxKey[];
  rows: StepRow[];
}

const row = (step: string, service: string, what: string, at: number | null, tone: RowTone): StepRow => ({ step, service, what, at, tone });

const ST = {
  insertConfirmed: 'insert order 501 as confirmed',
  charge: 'charge $25: wallet $40 → $15, committed in its own database',
  reserve: 'reserve 1 hoodie: stock 3 → 2, committed in its own database',
};

function naive(f: Failure, p: P): Core {
  const { r, c, T, D } = p;
  const t1 = c;
  const t2 = r + 2 * c;
  const t3 = 2 * r + 3 * c;
  const t4 = 3 * r + 3 * c;
  const common = { dup: 0, comp: 0 };
  const rows: StepRow[] = [row('N1', 'Orders', ST.insertConfirmed, t1, 'run')];
  if (f === 'paydown') {
    rows.push(row('N2', 'Payments', `no answer: Payments is off, nothing charged; Orders waits ${fmtMs(T)} and gives up`, c + T, 'wait'));
    rows.push(row('N2', 'Orders', 'return an error to Ana; order 501 stays confirmed', c + T, 'fail'));
    return {
      ...common, U: c + T, uMsg: 'Something went wrong', uKind: 'fail', F: c + T, W: null, windowStart: 0,
      agree: 'no', agreeWhat: 'order confirmed, never paid', L: 0,
      final: { order: 'confirmed', wallet: '$40', stock: 3, email: 'none' }, emailBox: 'no email',
      at: { orders: t1, payments: null, inventory: null, email: null }, disagree: ['orders'], rows,
    };
  }
  rows.push(row('N2', 'Payments', ST.charge, t2, 'run'));
  if (f === 'crashmid') {
    rows.push(row('crash', 'Orders', 'process crashes after the charge, before the reserve: Ana sees "connection dropped"', t2, 'fail'));
    rows.push(row('restart', 'Orders', `down ${fmtMs(D)}; on restart nothing remembers order 501 was half done, so it does nothing`, null, 'wait'));
    return {
      ...common, U: t2, uMsg: 'connection dropped', uKind: 'dropped', F: t2, W: null, windowStart: t2,
      agree: 'no', agreeWhat: 'paid, no hoodie', L: 0,
      final: { order: 'confirmed', wallet: '$15', stock: 3, email: 'none' }, emailBox: 'no email',
      at: { orders: t1, payments: t2, inventory: null, email: null }, disagree: ['payments', 'inventory'], rows,
    };
  }
  if (f === 'oos') {
    rows.push(row('N3', 'Inventory', 'reserve 1 hoodie: 0 rows changed, stock is 0 (fails)', t3, 'fail'));
    rows.push(row('N3', 'Orders', 'return an error to Ana; nothing undoes the charge', t3, 'fail'));
    return {
      ...common, U: t3, uMsg: 'Something went wrong', uKind: 'fail', F: t3, W: null, windowStart: t2,
      agree: 'no', agreeWhat: 'paid, no hoodie', L: 0,
      final: { order: 'confirmed', wallet: '$15', stock: 0, email: 'none' }, emailBox: 'no email',
      at: { orders: t1, payments: t2, inventory: null, email: null }, disagree: ['payments', 'inventory'], rows,
    };
  }
  rows.push(row('N3', 'Inventory', ST.reserve, t3, 'run'));
  if (f === 'crashpub') {
    rows.push(row('crash', 'Orders', 'process crashes before publishing OrderConfirmed: Ana sees "connection dropped"', t3, 'fail'));
    rows.push(row('restart', 'Orders', `down ${fmtMs(D)}; on restart nothing records that a publish was owed`, null, 'wait'));
    return {
      ...common, U: t3, uMsg: 'connection dropped', uKind: 'dropped', F: t3, W: null, windowStart: t2,
      agree: 'no', agreeWhat: 'order confirmed, no email', L: c,
      final: { order: 'confirmed', wallet: '$15', stock: 2, email: 'none' }, emailBox: 'no email',
      at: { orders: t1, payments: t2, inventory: t3, email: null }, disagree: ['orders', 'email'], rows,
    };
  }
  rows.push(row('N4', 'Broker → Email', 'publish OrderConfirmed 501; Email sends "Thanks, Ana"', t4, 'commit'));
  return {
    ...common, U: t4, uMsg: 'Order confirmed', uKind: 'success', F: t4, W: t4 - t2, windowStart: t2,
    agree: 'temp', agreeWhat: '', L: c,
    final: { order: 'confirmed', wallet: '$15', stock: 2, email: 'sent' }, emailBox: '1 email',
    at: { orders: t1, payments: t2, inventory: t3, email: t4 }, disagree: [], rows,
  };
}

function twoPC(f: Failure, p: P): Core {
  const { r, c, T, D } = p;
  const tVote = r + c;
  const tDec = r + 2 * c;
  const tCommit = 2 * r + 3 * c;
  const tPub = 3 * r + 3 * c;
  const common = { dup: 0, comp: 0 };
  const prep = (stock: string): StepRow[] => [
    row('P1', 'Orders', 'prepare own row (order 501 confirmed, not yet visible), vote yes', c, 'run'),
    row('P1', 'Payments', 'prepare: charge $25 logged, wallet row locked, vote yes', tVote, 'run'),
    row('P1', 'Inventory', stock, tVote, 'run'),
  ];
  const yesInv = 'prepare: hoodie 3 → 2 logged, stock row locked, vote yes';
  const commitRows = (at: number): StepRow[] => [
    row('P3', 'Orders', 'commit: order 501 confirmed', at, 'commit'),
    row('P3', 'Payments', 'commit: wallet $15', at, 'commit'),
    row('P3', 'Inventory', 'commit: stock 2, row unlocked', at, 'commit'),
  ];

  if (f === 'oos') {
    const rows = [
      row('P1', 'Orders', 'prepare own row, vote yes', c, 'run'),
      row('P1', 'Payments', 'prepare: charge $25 logged, wallet row locked, vote yes', tVote, 'run'),
      row('P1', 'Inventory', 'vote no: stock is 0, nothing locked', tVote, 'fail'),
      row('P2', 'Coordinator', 'a no vote: log decision abort', tDec, 'wait'),
      row('P3', 'Payments', 'abort: prepared charge thrown away, wallet $40', tCommit, 'wait'),
      row('P3', 'Orders', 'abort: no order saved; Ana sees "Out of stock"', tCommit, 'commit'),
    ];
    return {
      ...common, U: tCommit, uMsg: 'Out of stock', uKind: 'fail', F: tCommit, W: 0, windowStart: tCommit,
      agree: 'yes', agreeWhat: '', L: 0,
      final: { order: 'none (aborted)', wallet: '$40', stock: 0, email: 'none' }, emailBox: 'no email',
      at: { orders: null, payments: null, inventory: null, email: null }, disagree: [], rows,
    };
  }
  if (f === 'paydown') {
    const tAbort = T + c;
    const tEnd = T + r + 2 * c;
    const rows = [
      row('P1', 'Orders', 'prepare own row, vote yes', c, 'run'),
      row('P1', 'Payments', `no vote: Payments is off; coordinator waits ${fmtMs(T)}`, T, 'wait'),
      row('P1', 'Inventory', yesInv, tVote, 'run'),
      row('P2', 'Coordinator', 'timeout: log decision abort', tAbort, 'wait'),
      row('P3', 'Inventory', 'abort: prepared reserve thrown away, row unlocked, stock 3', tEnd, 'wait'),
      row('P3', 'Orders', 'abort: no order saved; Ana sees "Something went wrong"', tEnd, 'fail'),
    ];
    return {
      ...common, U: tEnd, uMsg: 'Something went wrong', uKind: 'fail', F: tEnd, W: 0, windowStart: tEnd,
      agree: 'yes', agreeWhat: '', L: T + 2 * c,
      final: { order: 'none (aborted)', wallet: '$40', stock: 3, email: 'none' }, emailBox: 'no email',
      at: { orders: null, payments: null, inventory: null, email: null }, disagree: [], rows,
    };
  }
  if (f === 'crashmid') {
    const tRestart = tDec + D;
    const tC = D + 2 * r + 3 * c;
    const tP = D + 3 * r + 3 * c;
    const L = D + r + 3 * c;
    const rows = [
      ...prep(yesInv),
      row('P2', 'Coordinator', 'all votes yes: log decision commit', tDec, 'run'),
      row('crash', 'Coordinator', 'crashes before sending phase 2: Ana sees "connection dropped"', tDec, 'fail'),
      row('wait', 'Payments', `in doubt: voted yes, may not decide alone, wallet row locked; coordinator down ${fmtMs(D)}`, null, 'wait'),
      row('wait', 'Inventory', `in doubt: voted yes, may not decide alone, hoodie row locked for ${fmtMs(L)}`, null, 'wait'),
      row('restart', 'Coordinator', `restarts after ${fmtMs(D)}, reads its log: commit 501`, tRestart, 'wait'),
      ...commitRows(tC),
      row('P4', 'Broker → Email', 'publish OrderConfirmed 501; Email sends "Thanks, Ana"', tP, 'commit'),
    ];
    return {
      ...common, U: tDec, uMsg: 'connection dropped', uKind: 'dropped', F: tP, W: r, windowStart: tC,
      agree: 'temp', agreeWhat: '', L,
      final: { order: 'confirmed', wallet: '$15', stock: 2, email: 'sent' }, emailBox: '1 email (late)',
      at: { orders: tC, payments: tC, inventory: tC, email: tP }, disagree: [], rows,
    };
  }
  const rows = [...prep(yesInv), row('P2', 'Coordinator', 'all votes yes: log decision commit', tDec, 'run'), ...commitRows(tCommit)];
  if (f === 'crashpub') {
    rows.push(row('crash', 'Coordinator', 'crashes before publishing: Ana sees "connection dropped"', tCommit, 'fail'));
    rows.push(row('restart', 'Coordinator', `down ${fmtMs(D)}; on restart nothing records that a publish was owed`, null, 'wait'));
    return {
      ...common, U: tCommit, uMsg: 'connection dropped', uKind: 'dropped', F: tCommit, W: null, windowStart: tCommit,
      agree: 'no', agreeWhat: 'order confirmed, no email', L: r + 3 * c,
      final: { order: 'confirmed', wallet: '$15', stock: 2, email: 'none' }, emailBox: 'no email',
      at: { orders: tCommit, payments: tCommit, inventory: tCommit, email: null }, disagree: ['orders', 'email'], rows,
    };
  }
  rows.push(row('P4', 'Broker → Email', 'publish OrderConfirmed 501; Email sends "Thanks, Ana"', tPub, 'commit'));
  return {
    ...common, U: tPub, uMsg: 'Order confirmed', uKind: 'success', F: tPub, W: r, windowStart: tCommit,
    agree: 'temp', agreeWhat: '', L: r + 3 * c,
    final: { order: 'confirmed', wallet: '$15', stock: 2, email: 'sent' }, emailBox: '1 email',
    at: { orders: tCommit, payments: tCommit, inventory: tCommit, email: tPub }, disagree: [], rows,
  };
}

function saga(f: Failure, p: P, outbox: boolean): Core {
  const { r, c, T, R, D } = p;
  const t1 = c;
  const t2 = r + 2 * c;
  const t3 = 2 * r + 3 * c;
  const t4 = 2 * r + 4 * c;
  const common = { dup: 0 };
  const rows: StepRow[] = [row('S1', 'Orders', 'insert order 501 as pending', t1, 'run')];

  if (f === 'paydown') {
    rows.push(row('S2', 'Payments', `no answer: Payments is off, nothing charged; saga runner waits ${fmtMs(T)}`, c + T, 'wait'));
    rows.push(row('comp', 'Orders', 'mark order 501 cancelled (nothing committed elsewhere to undo)', T + 2 * c, 'commit'));
    return {
      ...common, comp: 0, U: T + 2 * c, uMsg: 'Something went wrong', uKind: 'fail', F: T + 2 * c, W: 0, windowStart: T + 2 * c,
      agree: 'yes', agreeWhat: '', L: 0,
      final: { order: 'cancelled', wallet: '$40', stock: 3, email: 'none' }, emailBox: 'no email',
      at: { orders: null, payments: null, inventory: null, email: null }, disagree: [], rows,
    };
  }
  rows.push(row('S2', 'Payments', `${ST.charge}, key ord-501`, t2, 'run'));

  if (f === 'oos') {
    rows.push(row('S3', 'Inventory', 'reserve 1 hoodie: 0 rows changed, stock is 0 (fails)', t3, 'fail'));
    rows.push(row('comp', 'Payments', 'compensate: refund $25, key ord-501-refund, wallet back to $40', 3 * r + 4 * c, 'wait'));
    rows.push(row('comp', 'Orders', 'mark order 501 cancelled; Ana sees "Out of stock, refunded"', 3 * r + 5 * c, 'commit'));
    return {
      ...common, comp: 1, U: 3 * r + 5 * c, uMsg: 'Out of stock, refunded', uKind: 'fail', F: 3 * r + 5 * c, W: 2 * r + 3 * c, windowStart: t2,
      agree: 'temp', agreeWhat: '', L: 0,
      final: { order: 'cancelled', wallet: '$40 (refunded)', stock: 0, email: 'none' }, emailBox: 'no email',
      at: { orders: 3 * r + 5 * c, payments: 3 * r + 4 * c, inventory: null, email: null }, disagree: [], rows,
    };
  }

  if (f === 'crashmid') {
    const tRestart = t2 + D;
    const tCharge = t2 + D + r;
    const tReserve = tRestart + 2 * r + c;
    const tConfirm = tReserve + c;
    rows.push(row('crash', 'Saga runner', 'crashes after the charge, before the reserve: Ana sees "connection dropped"', t2, 'fail'));
    rows.push(row('restart', 'Saga runner', `down ${fmtMs(D)}; restarts and finds order 501 still pending, replays from the top with the same keys`, tRestart, 'wait'));
    rows.push(row('S2', 'Payments', 'replay charge: key ord-501 recognised, no second charge (no write)', tCharge, 'wait'));
    rows.push(row('S3', 'Inventory', ST.reserve, tReserve, 'run'));
    if (outbox) {
      rows.push(row('S4', 'Orders', 'order 501 confirmed + outbox row (event 9001), one local transaction', tConfirm, 'commit'));
      rows.push(row('relay', 'Outbox relay', `polls: publishes event 9001 ${fmtMs(R)} after the commit; Email sends "Thanks, Ana"`, tConfirm + R, 'commit'));
      const F = tConfirm + R;
      return {
        ...common, comp: 0, U: t2, uMsg: 'connection dropped', uKind: 'dropped', F, W: F - t2, windowStart: t2,
        agree: 'temp', agreeWhat: '', L: c,
        final: { order: 'confirmed', wallet: '$15 (charged once)', stock: 2, email: 'sent (late)' }, emailBox: '1 email (late)',
        at: { orders: tConfirm, payments: t2, inventory: tReserve, email: F }, disagree: [], rows,
      };
    }
    rows.push(row('S4', 'Orders', 'order 501 confirmed', tConfirm, 'commit'));
    rows.push(row('S5', 'Broker → Email', 'publish OrderConfirmed 501; Email sends "Thanks, Ana"', tConfirm + r, 'commit'));
    const F = tConfirm + r;
    return {
      ...common, comp: 0, U: t2, uMsg: 'connection dropped', uKind: 'dropped', F, W: F - t2, windowStart: t2,
      agree: 'temp', agreeWhat: '', L: c,
      final: { order: 'confirmed', wallet: '$15 (charged once)', stock: 2, email: 'sent (late)' }, emailBox: '1 email (late)',
      at: { orders: tConfirm, payments: t2, inventory: tReserve, email: F }, disagree: [], rows,
    };
  }

  rows.push(row('S3', 'Inventory', `${ST.reserve}, key ord-501`, t3, 'run'));
  if (outbox) {
    rows.push(row('S4', 'Orders', 'order 501 confirmed + outbox row (event 9001), one local transaction; Ana sees "Order confirmed"', t4, 'commit'));
    rows.push(row('relay', 'Outbox relay', `polls: publishes event 9001 ${fmtMs(R)} after the commit; Email sends "Thanks, Ana"`, t4 + R, 'commit'));
    const F = t4 + R;
    if (f === 'crashpub') {
      rows.push(row('crash', 'Outbox relay', 'crashes after publishing, before marking event 9001 sent', F, 'fail'));
      rows.push(row('restart', 'Outbox relay', `down ${fmtMs(D)}; restarts and publishes event 9001 again`, F + D, 'wait'));
      rows.push(row('dedupe', 'Email', 'event 9001 already in processed-events: duplicate skipped, still 1 email', F + D, 'wait'));
      return {
        comp: 0, dup: 1, U: t4, uMsg: 'Order confirmed', uKind: 'success', F, W: F - t2, windowStart: t2,
        agree: 'temp', agreeWhat: '', L: c,
        final: { order: 'confirmed', wallet: '$15', stock: 2, email: 'sent once (1 duplicate skipped)' }, emailBox: '1 email, 1 duplicate skipped',
        at: { orders: t4, payments: t2, inventory: t3, email: F }, disagree: [], rows,
      };
    }
    return {
      ...common, comp: 0, U: t4, uMsg: 'Order confirmed', uKind: 'success', F, W: F - t2, windowStart: t2,
      agree: 'temp', agreeWhat: '', L: c,
      final: { order: 'confirmed', wallet: '$15', stock: 2, email: 'sent' }, emailBox: '1 email',
      at: { orders: t4, payments: t2, inventory: t3, email: F }, disagree: [], rows,
    };
  }

  rows.push(row('S4', 'Orders', 'order 501 confirmed; Ana sees "Order confirmed"', t4, 'commit'));
  if (f === 'crashpub') {
    rows.push(row('crash', 'Saga runner', 'crashes before publishing: Ana sees "connection dropped"', t4, 'fail'));
    rows.push(row('restart', 'Saga runner', `down ${fmtMs(D)}; on restart order 501 is confirmed, not pending, so nothing records that a publish was owed`, null, 'wait'));
    return {
      ...common, comp: 0, U: t4, uMsg: 'connection dropped', uKind: 'dropped', F: t4, W: null, windowStart: t2,
      agree: 'no', agreeWhat: 'order confirmed, no email', L: c,
      final: { order: 'confirmed', wallet: '$15', stock: 2, email: 'none' }, emailBox: 'no email',
      at: { orders: t4, payments: t2, inventory: t3, email: null }, disagree: ['orders', 'email'], rows,
    };
  }
  const t5 = 3 * r + 4 * c;
  rows.push(row('S5', 'Broker → Email', 'publish OrderConfirmed 501; Email sends "Thanks, Ana"', t5, 'commit'));
  return {
    ...common, comp: 0, U: t5, uMsg: 'Order confirmed', uKind: 'success', F: t5, W: t5 - t2, windowStart: t2,
    agree: 'temp', agreeWhat: '', L: c,
    final: { order: 'confirmed', wallet: '$15', stock: 2, email: 'sent' }, emailBox: '1 email',
    at: { orders: t4, payments: t2, inventory: t3, email: t5 }, disagree: [], rows,
  };
}

function eventsFor(a: Approach, f: Failure, core: Core, p: P, B: number): string[] {
  const { r, D } = p;
  const L = fmtMs(core.L);
  const W = core.W === null ? 'never' : fmtMs(core.W);
  const ev: string[] = [];
  if (a === 'naive') {
    if (f === 'none') ev.push(`Every step succeeded, but each committed on its own: for ${W} the charge was visible with no hoodie reserved and no email yet.`);
    if (f === 'oos') ev.push("Payments committed the $25 charge in its own database before Inventory said 'out of stock'. Nothing told Payments to undo it: Ana paid for a hoodie she won't get.");
    if (f === 'paydown') ev.push('Order 501 was saved as confirmed before Payments was called; when the call timed out after 1,000 ms the code just returned an error, leaving a confirmed order that nobody paid for.');
    if (f === 'crashmid') ev.push('The order service crashed after the charge and before the reserve. On restart nothing remembered order 501 was half done: paid, confirmed, no hoodie reserved, no email.');
  }
  if (f === 'crashpub' && a !== 'outbox') {
    ev.push('Dual write: the database commit finished and the process died before publishing. On restart nothing in the database says an event is owed, so the Email service never hears about order 501.');
  }
  if (a === '2pc') {
    if (f === 'none') ev.push(`Every participant prepared (locked and promised), the coordinator logged 'commit', and all three committed together. The hoodie row stayed locked ${L} across 2 round trips, against 5 ms for one local transaction.`);
    if (f === 'oos') ev.push("Inventory voted no in the prepare phase, so the coordinator told everyone to abort. Payments' prepared charge was thrown away: Ana was never charged, and nothing needed undoing.");
    if (f === 'paydown') ev.push(`Payments never voted, so the coordinator waited 1,000 ms before deciding abort. Meanwhile Inventory had prepared and kept the hoodie row locked ${L}: ${fmtInt(B)} other buyers waited on it.`);
    if (f === 'crashmid') ev.push(`Stuck: the coordinator logged 'commit' and crashed before telling anyone. Inventory and Payments had voted yes and may not decide alone, so they held their locks for ${L} until it came back. 2PC blocks; it doesn't elect a replacement (F24).`);
    if (f === 'none' || f === 'crashmid' || f === 'crashpub') ev.push("The broker can't take part in prepare/commit, so publishing the event after the commit is still a dual write.");
  }
  if (a === 'saga' || a === 'outbox') {
    if (f === 'none' && a === 'saga') ev.push(`Every step committed on its own; for ${W} the charge was visible before the reserve, the confirmation and the email.`);
    if (f === 'oos') ev.push(`The reserve failed after the charge had committed, so the saga ran the compensation in reverse: refund $25. For ${W} Ana's wallet showed $15 for an order that was never going to ship.`);
    if (f === 'paydown') ev.push('The charge timed out after 1,000 ms; nothing had committed outside Orders, so the saga only marked order 501 cancelled: 0 compensations.');
    if (f === 'crashmid') ev.push(`The orchestrator crashed after the charge. On restart it found order 501 still pending and replayed the saga with key ord-501: Payments recognised the key and didn't charge again (2 charge requests, 1 charge). Ana was charged with no confirmed order for ${W}.`);
    ev.push('Each step committed on its own and held a lock only for its 5 ms local transaction: nothing waits on another service.');
  }
  if (a === 'outbox') {
    if (f === 'none' || f === 'oos' || f === 'crashmid') {
      if (f !== 'oos') ev.push(`The order change and its event row committed in one local transaction, so the event can't be lost; the relay published it ${fmtMs(p.R)} later: that is the consistency window.`);
      else ev.push(`No order was confirmed, so no outbox event was written: the relay had nothing to publish.`);
    }
    if (f === 'crashpub') ev.push(`The relay published event 9001, then crashed before marking it sent; restarted after ${fmtMs(D)}, it published 9001 again. The Email service had already recorded 9001 in its processed-events table and skipped it: 1 duplicate delivered, 0 applied twice.`);
  }
  if (r >= 50) ev.push(`Each call costs ${r} ms; a checkout that crosses regions pays it on every step (and 2PC holds its locks across two of them).`);
  return ev;
}

export function simulate(raw: SimInput): SimResult {
  const a: Approach = (APPROACHES as string[]).includes(raw.approach) ? raw.approach : 'naive';
  const f: Failure = (FAILURES as string[]).includes(raw.failure) ? raw.failure : 'none';
  const r = clamp(Math.round(finite(raw.rtt) / 10) * 10, 10, 100);
  const D = DOWN_MS[raw.down] ?? 60000;
  const p: P = { r, c: C_MS, T: TIMEOUT, R: RELAY_MS, D };

  const core = a === 'naive' ? naive(f, p) : a === '2pc' ? twoPC(f, p) : saga(f, p, a === 'outbox');

  const L = finite(core.L);
  const B = Math.floor(finite((HOT_RATE * L) / 1000));
  const inDoubt = a === '2pc' && f === 'crashmid';
  const F = finite(core.F);
  const U = finite(core.U);
  const W = core.W === null ? null : finite(core.W);

  const toneOf = (k: BoxKey): BoxTone => {
    if (core.disagree.includes(k)) return 'disagree';
    const t = core.at[k];
    if (core.agree === 'temp' && t !== null && t > core.windowStart) return 'later';
    return 'agree';
  };
  const boxes: ServiceBox[] = [
    { key: 'orders', title: 'Orders', state: `order ${core.final.order}`, tone: toneOf('orders') },
    { key: 'payments', title: 'Payments', state: `wallet ${core.final.wallet}`, tone: toneOf('payments') },
    { key: 'inventory', title: 'Inventory', state: `stock ${core.final.stock}`, tone: toneOf('inventory') },
    { key: 'email', title: 'Email (via broker)', state: core.emailBox, tone: toneOf('email') },
  ];

  const agreeText =
    core.agree === 'yes' ? 'yes' : core.agree === 'temp' ? `temporarily · window ${fmtMs(W ?? 0)}` : `no: ${core.agreeWhat}`;
  const agreeTone: Tone = core.agree === 'yes' ? 'ok' : core.agree === 'no' ? 'bad' : (W ?? 0) <= 100 ? 'ok' : 'warn';
  const uTone: Tone = core.uKind === 'dropped' ? 'bad' : core.uKind === 'success' && U <= 100 ? 'ok' : 'warn';
  const lockText = inDoubt
    ? `${fmtMs(L)} · in doubt: coordinator down, ${fmtInt(B)} buyers blocked`
    : `${fmtMs(L)} · ${fmtInt(B)} other buyers blocked`;
  const lockTone: Tone = inDoubt ? 'bad' : L <= 10 && B === 0 ? 'ok' : 'warn';
  const noneBad = core.comp === 0 && core.dup === 0;

  const metrics: Metric[] = [
    {
      label: 'Final state',
      value: `Order ${core.final.order} · Wallet ${core.final.wallet} · Stock ${core.final.stock} · Email ${core.final.email}`,
      tone: 'neutral',
    },
    { label: 'Services agree?', value: agreeText, tone: agreeTone },
    { label: 'Ana waits', value: `${fmtMs(U)} · "${core.uMsg}"`, tone: uTone },
    { label: 'Everything settled after', value: fmtMs(F), tone: F >= 10000 ? 'warn' : 'neutral', hint: 'when the last service reached its final state' },
    { label: 'Hoodie row locked', value: lockText, tone: lockTone },
    {
      label: 'Compensations · duplicates',
      value: `${core.comp} ${core.comp === 1 ? 'compensation' : 'compensations'} · ${core.dup} duplicate ${core.dup === 1 ? 'delivery' : 'deliveries'} (0 applied twice)`,
      tone: noneBad ? 'ok' : 'warn',
    },
  ];

  return {
    a, f, r, D, U, uMsg: core.uMsg, uKind: core.uKind, F, W, windowStart: core.windowStart,
    agree: core.agree, agreeWhat: core.agreeWhat, L, B, inDoubt, comp: core.comp, dup: core.dup,
    final: core.final, boxes, rows: core.rows, metrics, events: eventsFor(a, f, core, p, B),
  };
}
