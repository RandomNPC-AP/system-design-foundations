export type Guard = 'none' | 'unique' | 'conditional' | 'lock';
export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';

export interface SimInput {
  guard: Guard;
  k: number; // buyers racing for seat 12, 2-20
  t: number; // hold time in minutes, one of T_OPTIONS
  r: number; // waiting room admit rate per second, 0-300 (0 = off)
}

export interface Metric {
  label: string;
  value: string;
  tone: Tone;
  hint?: string;
}

export interface SimResult {
  guard: Guard;
  k: number;
  t: number;
  r: number;
  tickets: number;
  doubleSold: number;
  rejected: number;
  waitMs: number;
  rate: number;
  dbLoad: number;
  dbUtil: number;
  saturated: boolean;
  served: number;
  errPerS: number;
  arrivalS: number;
  errorPages: number;
  lineWaitS: number;
  fillS: number;
  noSeat: number;
  abandonPct: number;
  kicked: number;
  returns: number;
  totalAbandoned: number;
  a1: number;
  sellOutS: number;
  metrics: Metric[];
  events: string[];
}

// All constants are indicative toy numbers.
export const SEATS = 500;
export const BUYERS = 5000;
export const OFF_S = 10;
export const Q = 5;
export const DB_CAP = 1000;
export const LOCK_MS = 50;
export const ABANDON_PCT = 20;
export const SLOW_PCT = 10;
export const PAY_SLOW_MIN = 3;
export const T_OPTIONS = [2, 5, 10, 30] as const;

export const DEFAULTS: SimInput = { guard: 'unique', k: 5, t: 10, r: 50 };

function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, finite(n, lo)));
}

export const fmtInt = (n: number): string => Math.round(finite(n)).toLocaleString('en-US');

/** Whole values drop the decimal; otherwise one decimal. */
function fmtNum(n: number): string {
  const v = Math.round(finite(n) * 10) / 10;
  return Number.isInteger(v) ? fmtInt(v) : v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** Seconds, plus minutes to 1 decimal when at least 600 s. */
export function fmtSeconds(s: number): string {
  const v = finite(s);
  return v >= 600 ? `${fmtNum(v)} s · ${(v / 60).toFixed(1)} min` : `${fmtNum(v)} s`;
}

export function simulate(input: SimInput): SimResult {
  const guard: Guard =
    input.guard === 'none' || input.guard === 'conditional' || input.guard === 'lock' ? input.guard : 'unique';
  const k = clamp(Math.round(finite(input.k, 5)), 2, 20);
  const t = (T_OPTIONS as readonly number[]).includes(input.t) ? input.t : 10;
  const r = clamp(Math.round(finite(input.r, 50) / 10) * 10, 0, 300);

  // 1. Seat 12 race
  const tickets = guard === 'none' ? k : 1;
  const doubleSold = guard === 'none' ? k - 1 : 0;
  const rejected = guard === 'none' ? 0 : k - 1;
  const waitMs = guard === 'lock' ? (k - 1) * LOCK_MS : 0;

  // 2. Database load and the line
  const rate = r === 0 ? BUYERS / OFF_S : r;
  const dbLoad = finite(rate * Q);
  const dbUtil = finite(dbLoad / DB_CAP);
  const saturated = dbLoad > DB_CAP;
  const served = Math.min(rate, DB_CAP / Q);
  const errPerS = finite(rate - served);
  const arrivalS = finite(BUYERS / Math.max(rate, 1));
  const errorPages = finite(errPerS * arrivalS);
  const lineWaitS = r === 0 ? 0 : finite(BUYERS / r);
  const fillS = finite(SEATS / Math.max(served, 1));
  const noSeat = BUYERS - SEATS;

  // 3. Holds, abandonment and sell-out
  const slow = t < PAY_SLOW_MIN;
  const abandonPct = ABANDON_PCT + (slow ? SLOW_PCT : 0);
  const kicked = slow ? (SEATS * SLOW_PCT) / 100 : 0;
  let h = SEATS;
  let returns = 0;
  let totalAbandoned = 0;
  let a1 = 0;
  for (let i = 0; i < 10; i++) {
    const a = Math.floor((h * abandonPct) / 100);
    if (a < 1) break;
    if (returns === 0) a1 = a;
    returns += 1;
    totalAbandoned += a;
    h = a;
  }
  const sellOutS = finite(fillS + returns * t * 60);

  // Events
  const events: string[] = [];
  if (guard === 'none') {
    events.push(
      `All ${k} buyers checked seat 12, saw it free and inserted a booking: nothing in the database compared them, so seat 12 now has ${k} tickets (${doubleSold} too many).`,
    );
  } else if (guard === 'unique') {
    events.push(
      `The first insert of (show 7, seat 12) succeeded; the other ${rejected} hit the unique constraint's duplicate-key error and were told 'taken'.`,
    );
  } else if (guard === 'conditional') {
    events.push(
      `The first UPDATE … WHERE holder IS NULL changed 1 row; by the time the other ${rejected} ran, holder was set, so each changed 0 rows and was told 'taken'.`,
    );
  } else {
    events.push(
      `Each buyer waited for the row lock in turn, 50 ms each: the last waited ${fmtInt(waitMs)} ms, then read holder already set and gave up. Safe, but waiting grows with every extra buyer.`,
    );
    if (waitMs > 200) {
      events.push(
        `${k} buyers on one row is high contention: each waiter also holds a database connection while it waits (F06's pool). Short lock times matter more than the lock itself.`,
      );
    }
  }
  if (saturated) {
    events.push(
      `${fmtInt(rate)} students/s × 5 queries = ${fmtInt(dbLoad)} queries/s, but the database does 1,000/s. It serves 200 students/s; the other ${fmtInt(errPerS)}/s get error pages (${fmtInt(errorPages)} in total), and most of them will hit refresh.`,
    );
  } else if (dbUtil > 0.8) {
    events.push(
      `The database is ${Math.round(dbUtil * 100)}% busy: there's no headroom for refreshes or a slow query. Admit a little slower.`,
    );
  }
  if (r === 0) {
    events.push('No waiting room: all 5,000 students arrive in 10 s (500/s), whatever the database can take.');
  } else if (lineWaitS > 300) {
    events.push(
      `Admitting ${r}/s, the last of 5,000 students waits ${fmtNum(lineWaitS)} s, long after the seats were all held at ${fmtNum(fillS)} s. A faster rate (up to 200/s here) shortens the line without risking the database.`,
    );
  }
  events.push(
    `500 seats for 5,000 students: ${fmtInt(noSeat)} go home without a seat whatever the admit rate. Tell them as soon as every seat is held.`,
  );
  events.push(
    `${abandonPct}% of holds are abandoned, so ${fmtInt(a1)} seats sit unpaid for ${t} min, then come back; it takes ${returns} rounds (${fmtInt(totalAbandoned)} abandoned holds) before fewer than 1 seat is abandoned: last seat after ${fmtNum(sellOutS)} s.`,
  );
  if (kicked > 0) {
    events.push(
      `Holds of ${t} min are shorter than the 3 minutes 10% of buyers need to pay: ${fmtInt(kicked)} paying students lose their seat mid-payment and the payment must be refunded (F27).`,
    );
  }
  if (t === 30) {
    events.push(
      `30-minute holds keep ${fmtInt(a1)} seats off sale for half an hour each round: kind to slow payers, slow to sell out.`,
    );
  }

  // Metrics
  const ticketsMetric: Metric =
    tickets === 1
      ? { label: 'Tickets for seat 12', value: `1 · ${rejected} told "taken"`, tone: 'ok' }
      : { label: 'Tickets for seat 12', value: `${tickets} · ${doubleSold} double-sold`, tone: 'bad' };
  const waitMetric: Metric =
    guard === 'lock'
      ? { label: "Last buyer's lock wait", value: `${fmtInt(waitMs)} ms`, tone: waitMs <= 200 ? 'ok' : 'warn', hint: `${k - 1} buyers ahead × 50 ms` }
      : { label: "Last buyer's lock wait", value: '0 ms · no waiting', tone: 'neutral' };
  const dbMetric: Metric = {
    label: 'Database load',
    value: saturated
      ? `${fmtInt(dbLoad)} of 1,000 queries/s · database overloaded (saturated)`
      : `${fmtInt(dbLoad)} of 1,000 queries/s · ${Math.round(dbUtil * 100)}%`,
    tone: saturated ? 'bad' : dbUtil <= 0.8 ? 'ok' : 'warn',
    hint: `${fmtInt(rate)} students/s × 5 queries`,
  };
  const errMetric: Metric =
    errorPages > 0
      ? { label: 'Error pages', value: fmtInt(errorPages), tone: 'bad', hint: `${fmtInt(errPerS)}/s beyond the 200/s the database serves, for ${fmtNum(arrivalS)} s` }
      : { label: 'Error pages', value: '0', tone: 'ok' };
  const lineMetric: Metric =
    r === 0
      ? { label: 'Last student in line waits', value: 'no line · everyone at once', tone: 'neutral' }
      : { label: 'Last student in line waits', value: `${fmtNum(lineWaitS)} s`, tone: lineWaitS <= 60 ? 'ok' : lineWaitS <= 300 ? 'warn' : 'bad' };
  const stuckMetric: Metric = {
    label: 'Seats stuck in abandoned holds',
    value: `${fmtInt(a1)} for ${t} min${kicked > 0 ? ` · ${fmtInt(kicked)} payers timed out` : ''}`,
    tone: kicked > 0 ? 'bad' : 'warn',
    hint: `${fmtInt(totalAbandoned)} abandoned holds over ${returns} rounds`,
  };
  const sellMetric: Metric = {
    label: 'Last seat sold after',
    value: fmtSeconds(sellOutS),
    tone: sellOutS <= 900 ? 'ok' : sellOutS <= 1800 ? 'warn' : 'bad',
    hint: `${fmtNum(fillS)} s to fill + ${returns} × ${t} min of holds`,
  };

  return {
    guard, k, t, r, tickets, doubleSold, rejected, waitMs, rate, dbLoad, dbUtil, saturated, served, errPerS, arrivalS,
    errorPages, lineWaitS, fillS, noSeat, abandonPct, kicked, returns, totalAbandoned, a1, sellOutS,
    metrics: [ticketsMetric, waitMetric, dbMetric, errMetric, lineMetric, stuckMetric, sellMetric],
    events,
  };
}
