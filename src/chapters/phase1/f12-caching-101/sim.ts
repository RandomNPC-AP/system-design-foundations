export type Ttl = 10 | 60 | 300 | 'never';
export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';

export interface SimInput {
  cacheSize: number; // 0-100 events
  ttl: Ttl;
  inval: boolean; // delete on edit
  protect: boolean; // stampede protection
}

export interface Metric {
  label: string;
  value: string;
  tone: Tone;
  hint?: string;
}

export interface SimResult {
  C: number;
  ttl: Ttl;
  hPop: number;
  steadyMiss: number;
  expiryMiss: number;
  dbQps: number;
  dbUtil: number;
  missShare: number;
  h: number;
  avgMs: number;
  p99Ms: number;
  saturated: boolean;
  hotCached: boolean;
  hotDisappears: boolean;
  burst: number;
  waiting: number;
  peakDb: number;
  peakUtil: number;
  peakSat: boolean;
  /** seconds, or null when there is no limit */
  staleWindow: number | null;
  staleReads: number | null;
  metrics: Metric[];
  events: string[];
}

export const Q = 2000;
export const DB_CAP = 500;
export const T_CACHE = 1;
export const T_DB = 20;
export const LAMBDA_HOT = 700;
export const EPS = 1e-9;
export const TTL_OPTIONS: Ttl[] = [10, 60, 300, 'never'];

/** Reads/s of event rank r (1-100). */
export function eventRate(rank: number): number {
  if (rank === 1) return 700;
  if (rank <= 10) return 100;
  if (rank <= 50) return 7.5;
  return 2;
}

function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, finite(n, lo)));
}

export function hPopOf(C: number): number {
  if (C <= 0) return 0;
  return finite(0.35 + 0.05 * (Math.min(C, 10) - 1) + 0.00375 * clamp(C - 10, 0, 40) + 0.001 * clamp(C - 50, 0, 50));
}

export function herdSumOf(C: number): number {
  return (C >= 1 ? 14 : 0) + 2 * clamp(C - 1, 0, 9) + 1 * clamp(C - 10, 0, 90);
}

const pct = (x: number, d = 1) => `${finite(x * 100).toFixed(d)}%`;
const rate = (x: number) => `${finite(x).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}/s`;
const ms = (x: number) => `${finite(x).toFixed(1)} ms`;
const int = (x: number) => Math.round(finite(x)).toLocaleString('en-US');

export function simulate(input: SimInput): SimResult {
  const C = clamp(Math.round(input.cacheSize), 0, 100);
  const ttl: Ttl = TTL_OPTIONS.includes(input.ttl) ? input.ttl : 60;
  const inval = Boolean(input.inval);
  const protect = Boolean(input.protect);

  const hPop = hPopOf(C);
  const perExpiry = protect ? C : herdSumOf(C);
  const expiryMiss = ttl === 'never' ? 0 : finite(perExpiry / ttl);
  const steadyMiss = finite((1 - hPop) * Q);
  const dbQps = finite(steadyMiss + expiryMiss);
  const dbUtil = finite(dbQps / DB_CAP);
  const missShare = clamp(dbQps / Q, 0, 1);
  const h = 1 - missShare;
  const avgMs = finite(T_CACHE + missShare * T_DB);
  const p99Ms = missShare <= 0.01 + EPS ? T_CACHE : T_CACHE + T_DB;
  const saturated = dbQps > DB_CAP;

  const hotCached = C >= 1;
  const hotDisappears = hotCached && (ttl !== 'never' || inval);
  const herd = (LAMBDA_HOT * T_DB) / 1000; // 14
  const burst = !hotDisappears ? 0 : protect ? 1 : herd;
  const waiting = protect && hotDisappears ? herd - 1 : 0;
  const peakDb = finite(dbQps + burst / (T_DB / 1000));
  const peakUtil = finite(peakDb / DB_CAP);
  const peakSat = peakDb > DB_CAP;

  let staleWindow: number | null = 0;
  let staleReads: number | null = 0;
  if (!hotCached) {
    staleWindow = 0;
    staleReads = 0;
  } else if (inval) {
    staleWindow = 0;
    staleReads = 0;
  } else if (ttl === 'never') {
    staleWindow = null;
    staleReads = null;
  } else {
    staleWindow = ttl;
    staleReads = LAMBDA_HOT * ttl;
  }

  // Events
  const events: string[] = [];
  if (C === 0) events.push('No cache: all 2,000 reads/s go to the database, 4× its 500/s limit.');
  if (saturated) {
    events.push(
      `The database needs ${rate(dbQps)} but serves 500/s: queries queue and every miss waits longer. At least 75% of reads must hit (500 ÷ 2,000 = 25% may miss); now ${pct(h)} do.`,
    );
  }
  if (p99Ms === 21 && h >= 0.8) {
    events.push(
      `Average ${ms(avgMs)} looks fast, but ${pct(missShare)} of reads still miss and take 21 ms, so p99 is 21 ms (F08).`,
    );
  }
  if (C > 50) {
    events.push(`Events 51-${C} are read 2 times a second each: every extra slot adds only 0.1 points of hit ratio.`);
  }
  if (ttl === 10 && C >= 1) {
    events.push(
      `TTL 10 s: each cached event misses once every 10 s, adding ${rate(expiryMiss)} of database queries, small next to the ${rate(steadyMiss)} from events that don't fit.`,
    );
  }
  if (!inval && ttl !== 'never' && hotCached) {
    events.push(
      `Edits don't touch the cache, so after Spring Fest changes, its old copy is served until the TTL runs out: up to ${ttl} s, up to ${int(staleReads ?? 0)} reads.`,
    );
  }
  if (!inval && ttl === 'never' && hotCached) {
    events.push(
      "No TTL and no delete on edit: an edited event keeps its old details until it's evicted, and the most-read event is never evicted.",
    );
  }
  if (inval && ttl === 'never') {
    events.push(
      "Delete on edit keeps pages fresh, but with no TTL any delete that's missed (a bulk import, a failed call) leaves an old copy forever. Keep a TTL as a backstop.",
    );
  }
  if (hotDisappears && !protect) {
    const how = ttl !== 'never' ? `expires every ${ttl} s` : 'is deleted on each edit';
    events.push(
      `Spring Fest's key ${how}: during the 20 ms refill, all 14 reads miss and send the same query, so the database briefly gets ${rate(peakDb)}.`,
    );
  }
  if (hotDisappears && protect) {
    events.push('One request refills Spring Fest; the other 13 wait about 20 ms for it, so the database sees 1 query instead of 14.');
  }
  if (ttl === 'never' && !inval && hotCached) {
    events.push("Spring Fest's key never disappears, so there's no stampede, but also no way for an edit to reach readers.");
  }
  if (peakSat && !saturated) {
    events.push(
      `Average load (${pct(dbUtil)}) looks fine, but the refill peak is ${rate(peakDb)}: averages hide the moment a hot key disappears.`,
    );
  }

  // Metrics
  const hitTone: Tone = h >= 0.8 ? 'ok' : h >= 0.5 ? 'warn' : 'bad';
  const avgTone: Tone = saturated ? 'bad' : avgMs <= 5 ? 'ok' : avgMs <= 10 ? 'warn' : 'bad';
  const avgText = saturated
    ? `${ms(avgMs)} (DB saturated: misses queue, real latency keeps growing)`
    : ms(avgMs);
  const p99Text = saturated ? '>21 ms (saturated)' : `${p99Ms} ms`;
  const p99Tone: Tone = saturated ? 'bad' : p99Ms === 1 ? 'ok' : 'warn';
  const dbText = saturated
    ? `${rate(dbQps)} · over capacity (saturated)`
    : `${rate(dbQps)} · ${pct(dbUtil)}`;
  const dbTone: Tone = dbUtil <= 0.7 ? 'ok' : dbUtil <= 1 ? 'warn' : 'bad';

  let hotText: string;
  let hotTone: Tone;
  if (!hotCached) {
    hotText = 'no cache';
    hotTone = 'neutral';
  } else if (!hotDisappears) {
    hotText = 'none (key never disappears)';
    hotTone = 'ok';
  } else {
    const q = `${burst} ${burst === 1 ? 'query' : 'queries'}`;
    const w = protect ? ` · ${waiting} wait` : '';
    const tail = peakSat ? ' (saturated for the refill)' : ` (${pct(peakUtil)})`;
    hotText = `${q}${w} · DB peak ${rate(peakDb)}${tail}`;
    hotTone = peakSat ? 'bad' : peakUtil <= 0.7 ? 'ok' : 'warn';
  }

  let winText: string;
  let winTone: Tone;
  if (!hotCached) {
    winText = '0 s (no cache)';
    winTone = 'ok';
  } else if (inval) {
    winText = '≈ 0 s (deleted on edit)';
    winTone = 'ok';
  } else if (ttl === 'never') {
    winText = 'no limit (never expires)';
    winTone = 'bad';
  } else {
    winText = `up to ${ttl} s`;
    winTone = ttl <= 60 ? 'warn' : 'bad';
  }

  let staleText: string;
  let staleTone: Tone;
  if (staleReads === null) {
    staleText = 'every read until evicted (no limit)';
    staleTone = 'bad';
  } else {
    staleText = int(staleReads);
    staleTone = staleReads === 0 ? 'ok' : staleReads <= 50000 ? 'warn' : 'bad';
  }

  const metrics: Metric[] = [
    { label: 'Hit ratio', value: pct(h), tone: hitTone, hint: `hits ÷ all reads; misses = ${rate(dbQps)}` },
    { label: 'Average latency', value: avgText, tone: avgTone, hint: '1 + 20 × (1 − h)' },
    { label: 'p99 latency', value: p99Text, tone: p99Tone, hint: '21 ms whenever more than 1% of reads miss, F08' },
    { label: 'Database load (capacity 500/s)', value: dbText, tone: dbTone },
    { label: 'Hot-key refill (stampede)', value: hotText, tone: hotTone },
    { label: 'Staleness window', value: winText, tone: winTone },
    { label: 'Stale reads after one edit (Spring Fest, worst case)', value: staleText, tone: staleTone },
  ];

  return {
    C, ttl, hPop, steadyMiss, expiryMiss, dbQps, dbUtil, missShare, h, avgMs, p99Ms, saturated,
    hotCached, hotDisappears, burst, waiting, peakDb, peakUtil, peakSat, staleWindow, staleReads, metrics, events,
  };
}
