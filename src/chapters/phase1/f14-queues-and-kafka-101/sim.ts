export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';

export interface SimInput {
  inRate: number; // messages/s during the rush, 0-1,000 step 50
  p: number; // partitions, 1-12
  c: number; // consumers in the group, 1-12
  crash: boolean;
}

export interface Metric {
  label: string;
  value: string;
  tone: Tone;
  hint?: string;
}

export interface ConsumerView {
  index: number; // 1-based
  partitions: number[]; // 0-based partition ids; empty when idle
  load: number; // msg/s arriving for this consumer
  idle: boolean;
}

export interface SimResult {
  inRate: number;
  p: number;
  c: number;
  crash: boolean;
  a: number;
  idle: number;
  kHi: number;
  nHi: number;
  kLo: number;
  nLo: number;
  loadHi: number;
  loadLo: number;
  laneRate: number;
  capacity: number;
  out: number;
  lagGrowth: number;
  behind: boolean;
  busyUtil: number;
  saturated: boolean;
  bHi: number;
  bLo: number;
  backlog: number;
  dHi: number;
  dLo: number;
  drainS: number;
  dupes: number;
  consumers: ConsumerView[];
  metrics: Metric[];
  events: string[];
}

// All constants are indicative toy numbers.
export const CAP = 100;
export const RUSH_S = 300;
export const QUIET = 60;
export const COMMIT_S = 5;

export const DEFAULTS: SimInput = { inRate: 200, p: 4, c: 4, crash: false };

function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, finite(n, lo)));
}

/** Whole numbers with commas when integral, otherwise 1 decimal. */
export function fmtNum(n: number): string {
  const v = finite(n);
  if (Number.isInteger(v)) return v.toLocaleString('en-US');
  return v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** Seconds with the decimal dropped when .0, plus minutes when >= 600 s. */
export function fmtSeconds(s: number): string {
  const v = finite(s);
  const base = `${fmtNum(Math.round(v * 10) / 10)} s`;
  return v >= 600 ? `${base} · ${fmtNum(Math.round((v / 60) * 10) / 10)} min` : base;
}

const pct = (u: number): string => `${Math.round(finite(u) * 100)}%`;

export function simulate(input: SimInput): SimResult {
  const IN = clamp(Math.round(finite(input.inRate) / 50) * 50, 0, 1000);
  const P = clamp(Math.round(finite(input.p, 4)), 1, 12);
  const C = clamp(Math.round(finite(input.c, 4)), 1, 12);
  const crash = Boolean(input.crash);

  // 1. Who owns what
  const A = Math.max(1, Math.min(C, P));
  const idle = C - A;
  const r = P % A;
  const kHi = Math.ceil(P / A);
  const nHi = r === 0 ? A : r;
  const kLo = Math.floor(P / A);
  const nLo = A - nHi;

  // 2. Load and drain during the rush
  const loadHi = finite((IN * kHi) / P);
  const loadLo = finite((IN * kLo) / P);
  const laneRate = finite(IN / P);
  const capacity = A * CAP;
  const out = finite(nHi * Math.min(loadHi, CAP) + nLo * Math.min(loadLo, CAP));
  const lagGrowth = Math.max(0, finite(IN - out));
  const behind = lagGrowth > 0;
  const busyUtil = finite(loadHi / CAP);
  const saturated = loadHi > CAP;

  // 3. Backlog and time to drain
  const bHi = Math.max(0, loadHi - CAP) * RUSH_S;
  const bLo = Math.max(0, loadLo - CAP) * RUSH_S;
  const backlog = finite(nHi * bHi + nLo * bLo);
  const dHi = finite(CAP - (QUIET * kHi) / P, 40);
  const dLo = finite(CAP - (QUIET * kLo) / P, 40);
  const drainS = finite(Math.max(bHi > 0 ? bHi / dHi : 0, nLo > 0 && bLo > 0 ? bLo / dLo : 0));

  // 4. Duplicates after a crash
  const dupes = crash ? finite(Math.min(loadHi, CAP) * COMMIT_S) : 0;

  // Consumers and their partitions (assigned by count, in order)
  const consumers: ConsumerView[] = [];
  let next = 0;
  for (let i = 0; i < C; i++) {
    if (i >= A) {
      consumers.push({ index: i + 1, partitions: [], load: 0, idle: true });
      continue;
    }
    const k = i < nHi ? kHi : kLo;
    const parts: number[] = [];
    for (let j = 0; j < k; j++) parts.push(next++);
    consumers.push({ index: i + 1, partitions: parts, load: finite((IN * k) / P), idle: false });
  }

  // Events
  const events: string[] = [];
  if (IN === 0) {
    events.push('No orders are arriving: every consumer is idle and nothing can be behind.');
  }
  if (idle > 0 && IN > 0) {
    events.push(
      `${C} consumers but only ${P} partitions: each partition is read by at most one consumer in a group, so ${idle} consumers sit idle. Add partitions, not consumers.`,
    );
  }
  if (nLo > 0 && IN > 0) {
    events.push(
      `${P} partitions don't split evenly over ${A} consumers: ${nHi} own ${kHi} partitions and ${nLo} own ${kLo}, so the busiest get ${fmtNum(loadHi)}/s while the others get ${fmtNum(loadLo)}/s.`,
    );
  }
  if (behind) {
    events.push(
      `Orders arrive at ${fmtNum(IN)}/s but the group finishes ${fmtNum(out)}/s, so lag grows by ${fmtNum(lagGrowth)} every second: ${fmtNum(backlog)} messages behind after the 5-minute rush.`,
    );
    events.push(
      `When arrivals drop to 60/s the busiest consumer drains its ${fmtNum(bHi)} extra messages at ${fmtNum(dHi)}/s: caught up after ${fmtSeconds(drainS)}.`,
    );
  } else if (busyUtil > 0.8) {
    events.push(
      `The busiest consumer is ${pct(busyUtil)} busy: it keeps up, but a slightly bigger rush or a slower message will start the lag growing.`,
    );
  }
  if (crash && IN > 0) {
    events.push(
      `Consumer 1 processed ${fmtNum(Math.min(loadHi, CAP))}/s for up to 5 s without committing. Its replacement restarts from the last commit and redoes ${fmtNum(dupes)} messages: at-least-once delivery. Make the consumer idempotent so duplicates are harmless.`,
    );
    events.push(
      `Had it committed before processing, those ${fmtNum(dupes)} messages would be skipped instead: at-most-once loses work silently.`,
    );
  }
  if (crash && IN === 0) {
    events.push('Consumer 1 crashed, but it had processed nothing since its last commit, so nothing is redone.');
  }
  if (drainS > 600) {
    events.push(
      `Catching up takes ${fmtNum(Math.round((drainS / 60) * 10) / 10)} minutes: if this rush happens every lunchtime and the backlog outlives your patience (or retention), you need more partitions and consumers, not a bigger queue.`,
    );
  }

  // Metrics
  const busyTone: Tone = saturated ? 'bad' : busyUtil <= 0.7 ? 'ok' : 'warn';
  const busyValue = saturated
    ? `${fmtNum(loadHi)}/s of 100 · falling behind (saturated)`
    : `${fmtNum(loadHi)}/s of 100 · ${pct(busyUtil)}`;
  const drainTone: Tone = drainS === 0 ? 'ok' : drainS <= 300 ? 'warn' : 'bad';
  const metrics: Metric[] = [
    {
      label: 'Drain rate',
      value: `${fmtNum(out)} of ${fmtNum(capacity)} msg/s · ${idle} idle`,
      tone: idle === 0 ? 'ok' : 'warn',
      hint: `${A} active = min(${C} consumers, ${P} partitions)`,
    },
    { label: 'Busiest consumer', value: busyValue, tone: busyTone, hint: `owns ${kHi} of ${P} partitions` },
    {
      label: 'Lag growth',
      value: behind ? `+${fmtNum(lagGrowth)}/s · falling behind` : '0 · keeping up',
      tone: behind ? 'bad' : 'ok',
    },
    {
      label: 'Backlog after the 5-min rush',
      value: `${fmtNum(backlog)} messages`,
      tone: backlog === 0 ? 'ok' : backlog <= 30000 ? 'warn' : 'bad',
    },
    {
      label: 'Time to drain after the rush',
      value: drainS === 0 ? '0 s' : fmtSeconds(drainS),
      tone: drainTone,
      hint: `arrivals drop to 60/s; busiest consumer drains at ${fmtNum(dHi)}/s`,
    },
    {
      label: 'Duplicates if a consumer crashes',
      value: crash ? `${fmtNum(dupes)} redone` : 'off',
      tone: crash ? 'warn' : 'neutral',
      hint: `${fmtNum(Math.min(loadHi, CAP))}/s × 5 s since the last commit`,
    },
  ];

  return {
    inRate: IN, p: P, c: C, crash, a: A, idle, kHi, nHi, kLo, nLo, loadHi, loadLo, laneRate, capacity, out,
    lagGrowth, behind, busyUtil, saturated, bHi, bLo, backlog, dHi, dLo, drainS, dupes, consumers, metrics, events,
  };
}
