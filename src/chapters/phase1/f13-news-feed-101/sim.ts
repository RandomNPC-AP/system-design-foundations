export type Mode = 'pull' | 'push' | 'hybrid';
export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';

export interface SimInput {
  mode: Mode;
  f: number; // followees per user, 10-500
  c: number; // big account's followers, 0-1,000,000
  t: number; // celebrity threshold, one of T_OPTIONS
}

export interface Metric {
  label: string;
  value: string;
  tone: Tone;
  hint?: string;
}

export interface Bar {
  mode: Mode;
  label: string;
  total: number;
  text: string;
}

export interface SimResult {
  mode: Mode;
  f: number;
  c: number;
  t: number;
  normalPushed: boolean;
  normalPulled: boolean;
  hasBig: boolean;
  bigPushed: boolean;
  bigPulled: boolean;
  usesList: boolean;
  writesDay: number;
  writesPerS: number;
  workerUtil: number;
  saturated: boolean;
  readsPerOpen: number;
  readsDay: number;
  totalDay: number;
  k: number;
  rounds: number;
  openMs: number;
  slowOpen: boolean;
  bigDelayS: number;
  bigDelayLabel: string;
  listMemB: number;
  hotReadsS: number;
  bars: Bar[];
  metrics: Metric[];
  events: string[];
}

// All constants are indicative toy numbers.
export const U = 1_000_000;
export const POSTS_DAY = 2_000_000;
export const OPENS_DAY = 20_000_000;
export const BIG_POSTS = 4;
export const DAY_S = 86_400;
export const WORKER_CAP = 10_000;
export const LIST_MS = 1;
export const BATCH = 10;
export const ROUND_MS = 5;
export const HYDRATE_MS = 5;
export const OPEN_GOAL_MS = 200;
export const LIST_LEN = 800;
export const ID_BYTES = 8;
export const POST_BYTES = 1000;
export const T_OPTIONS = [100, 1000, 10000, 100000] as const;

export const DEFAULTS: SimInput = { mode: 'push', f: 100, c: 0, t: 10000 };

function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, finite(n, lo)));
}

/** Operations per day: >= 1e9 as "X.XX B", >= 1e6 as whole "M", else with commas. */
export function fmtOps(n: number): string {
  const v = finite(n);
  if (v >= 1e9) return `${(v / 1e9).toFixed(2)} B`;
  if (v >= 1e6) return `${Math.round(v / 1e6).toLocaleString('en-US')} M`;
  return Math.round(v).toLocaleString('en-US');
}

const fmtInt = (n: number): string => Math.round(finite(n)).toLocaleString('en-US');
const fmtSecs = (s: number): string => (s < 10 ? s.toFixed(1) : String(Math.round(s)));

interface Core {
  normalPushed: boolean;
  normalPulled: boolean;
  hasBig: boolean;
  bigPushed: boolean;
  bigPulled: boolean;
  usesList: boolean;
  writesDay: number;
  readsPerOpen: number;
  readsDay: number;
  totalDay: number;
}

function core(mode: Mode, F: number, C: number, T: number): Core {
  const normalPushed = mode === 'push' || (mode === 'hybrid' && F < T);
  const normalPulled = !normalPushed;
  const hasBig = C > 0;
  const bigPushed = hasBig && (mode === 'push' || (mode === 'hybrid' && C < T));
  const bigPulled = hasBig && !bigPushed;
  const usesList = normalPushed || bigPushed;
  const writesDay = finite((normalPushed ? POSTS_DAY * F : 0) + (bigPushed ? BIG_POSTS * C : 0));
  const readsPerOpen = finite((usesList ? 1 : 0) + (normalPulled ? F : 0) + (bigPulled ? C / U : 0));
  const readsDay = finite(OPENS_DAY * readsPerOpen);
  return {
    normalPushed, normalPulled, hasBig, bigPushed, bigPulled, usesList,
    writesDay, readsPerOpen, readsDay, totalDay: finite(writesDay + readsDay),
  };
}

export function simulate(input: SimInput): SimResult {
  const mode: Mode = input.mode === 'pull' || input.mode === 'hybrid' ? input.mode : 'push';
  const F = clamp(Math.round(finite(input.f, 100) / 10) * 10, 10, 500);
  const C = clamp(Math.round(finite(input.c, 0) / 10000) * 10000, 0, U);
  const T = (T_OPTIONS as readonly number[]).includes(input.t) ? input.t : 10000;

  const m = core(mode, F, C, T);
  const { normalPulled, hasBig, bigPushed, bigPulled, usesList, writesDay, readsPerOpen, readsDay, totalDay } = m;

  const writesPerS = finite(writesDay / DAY_S);
  const workerUtil = finite(writesPerS / WORKER_CAP);
  const saturated = writesPerS > WORKER_CAP;

  const k = (normalPulled ? F : 0) + (bigPulled ? 1 : 0);
  const rounds = Math.ceil(k / BATCH);
  const openMs = (usesList ? LIST_MS : 0) + rounds * ROUND_MS + HYDRATE_MS;
  const slowOpen = openMs > OPEN_GOAL_MS;

  let bigDelayS = 0;
  let bigDelayLabel = 'no big account';
  let bigTone: Tone = 'neutral';
  if (hasBig) {
    if (bigPulled) {
      bigDelayLabel = '0 s · merged at read';
      bigTone = 'ok';
    } else if (saturated) {
      bigDelayLabel = 'never · backlog (saturated)';
      bigTone = 'bad';
    } else {
      bigDelayS = finite(C / WORKER_CAP);
      bigDelayLabel = `${fmtSecs(bigDelayS)} s`;
      bigTone = bigDelayS <= 5 ? 'ok' : bigDelayS <= 60 ? 'warn' : 'bad';
    }
  }

  const listMemB = usesList ? U * LIST_LEN * ID_BYTES : 0;
  const fullPostB = U * LIST_LEN * POST_BYTES;
  const hotReadsS = bigPulled ? finite((OPENS_DAY * (C / U)) / DAY_S) : 0;

  const barDefs: { mode: Mode; label: string }[] = [
    { mode: 'pull', label: 'Pull' },
    { mode: 'push', label: 'Push' },
    { mode: 'hybrid', label: 'Hybrid' },
  ];
  const bars: Bar[] = barDefs.map((b) => {
    const total = core(b.mode, F, C, T).totalDay;
    return { mode: b.mode, label: b.label, total, text: fmtOps(total) };
  });
  const pullTotal = bars[0].total;
  const pushTotal = bars[1].total;

  // Events
  const events: string[] = [];
  if (slowOpen) {
    events.push(
      `Each open pulls ${k} followee lists, 10 at a time: ${rounds} rounds × 5 ms + 5 ms to hydrate = ${openMs} ms, over the 200 ms goal. Pull's cost per open grows with followees.`,
    );
  }
  if (mode !== 'pull' && workerUtil > 0.7 && !saturated) {
    events.push(
      `Workers are ${(workerUtil * 100).toFixed(1)}% busy: ${fmtOps(writesDay)} feed writes a day (${F} followers × 2,000,000 posts) leave little room for a burst.`,
    );
  }
  if (saturated) {
    events.push(
      `Fan-out needs ${fmtInt(writesPerS)} writes/s but the workers manage 10,000/s. The backlog grows every second, so new posts reach feeds later and later. Push's cost grows with followers.`,
    );
  }
  if (bigPushed && !saturated) {
    events.push(
      `The big account's post becomes ${fmtInt(C)} feed writes. At 10,000 writes/s the last follower sees it after ${fmtSecs(bigDelayS)} s, and every post queued behind it waits as long.`,
    );
  }
  if (bigPulled) {
    events.push(
      `The big account (${fmtInt(C)} followers, at or above the threshold) is pulled: its post costs 0 feed writes and shows up on each follower's next open, for ${fmtInt(OPENS_DAY * (C / U))} extra reads a day.`,
    );
    events.push(
      `Its recent-posts list is read about ${fmtInt(hotReadsS)}/s, all on one key: a hot key (F10). Keep it in a cache (F12).`,
    );
  }
  if (mode === 'hybrid' && normalPulled) {
    events.push(
      `Threshold ${fmtInt(T)} is at or below a normal account's ${F} followers, so every account counts as a celebrity and is pulled: Hybrid has turned into Pull.`,
    );
  }
  if (mode === 'hybrid' && !hasBig && m.normalPushed) {
    events.push('No big account and normal accounts are below the threshold, so Hybrid does exactly what Push does.');
  }
  if (mode === 'pull') {
    events.push(
      `Pull keeps no feed lists (0 GB) and does no work when someone posts, but every one of 20,000,000 daily opens reads ${fmtInt(readsPerOpen)} lists.`,
    );
  }
  if (usesList) {
    events.push(
      `Feed lists hold ids only: 1,000,000 × 800 × 8 B = ${(listMemB / 1e9).toFixed(1)} GB. Storing full 1 KB posts would need ${fmtInt(fullPostB / 1e9)} GB; hydration fetches just the 20 shown.`,
    );
  }
  const hi = Math.max(pushTotal, pullTotal);
  const lo = Math.min(pushTotal, pullTotal);
  const ratio = lo > 0 ? finite(hi / lo) : 0;
  events.push(
    `Push does ${fmtOps(pushTotal)} operations a day and Pull ${fmtOps(pullTotal)}: ${ratio.toFixed(1)}× apart, because opens (20,000,000/day) outnumber posts (2,000,000/day) 10 to 1.`,
  );

  // Metrics
  const openTone: Tone = openMs <= 100 ? 'ok' : openMs <= 200 ? 'warn' : 'bad';
  let writesValue: string;
  let writesTone: Tone;
  if (writesDay === 0) {
    writesValue = '0 · workers idle';
    writesTone = 'ok';
  } else if (saturated) {
    writesValue = `${fmtInt(writesPerS)}/s · backlog (saturated)`;
    writesTone = 'bad';
  } else {
    writesValue = `${fmtOps(writesDay)}/day · ${fmtInt(writesPerS)}/s · ${(workerUtil * 100).toFixed(1)}% of workers`;
    writesTone = workerUtil <= 0.7 ? 'ok' : 'warn';
  }

  const metrics: Metric[] = [
    {
      label: 'Feed open time',
      value: `${fmtInt(openMs)} ms`,
      tone: openTone,
      hint: `list ${usesList ? LIST_MS : 0} ms + ${rounds} rounds × 5 ms + hydrate 5 ms`,
    },
    { label: 'Fan-out writes', value: writesValue, tone: writesTone },
    { label: "Big account's post reaches last follower", value: bigDelayLabel, tone: bigTone },
    {
      label: 'Feed work per day',
      value: `${fmtOps(totalDay)} ops`,
      tone: 'neutral',
      hint: `writes ${fmtOps(writesDay)} + reads ${fmtOps(readsDay)}`,
    },
    {
      label: 'Feed-list memory',
      value: usesList ? `${(listMemB / 1e9).toFixed(1)} GB (ids only)` : '0 GB (no feed lists)',
      tone: 'neutral',
    },
  ];
  if (bigPulled) {
    metrics.push({
      label: "Hot source reads/s (big account's list)",
      value: `${fmtInt(hotReadsS)}/s`,
      tone: 'neutral',
      hint: 'all on one key',
    });
  }

  return {
    mode, f: F, c: C, t: T,
    normalPushed: m.normalPushed, normalPulled, hasBig, bigPushed, bigPulled, usesList,
    writesDay, writesPerS, workerUtil, saturated, readsPerOpen, readsDay, totalDay,
    k, rounds, openMs, slowOpen, bigDelayS, bigDelayLabel, listMemB, hotReadsS, bars, metrics, events,
  };
}
