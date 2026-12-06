export type SlowMs = 100 | 500 | 2000;
export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';

export interface SimInput {
  /** Slow-call share in tenths of a percent, integer 0-100 (s = sTenths / 1000). */
  sTenths: number;
  /** Fan-out: parallel backend calls per page, integer 1-100. */
  n: number;
  /** How long a slow call takes. */
  slowMs: number;
}

export interface Metric {
  label: string;
  value: string;
  tone: Tone;
  hint: string;
}

export interface SimResult {
  s: number;
  n: number;
  slowMs: SlowMs;
  qFast: number;
  pSlow: number;
  pageP50: number;
  pageP95: number;
  pageP99: number;
  avgMs: number;
  callP99: number;
  budget: number;
  slowDots: number;
  /** 100 page loads; true = slow, spread evenly. */
  dots: boolean[];
  saturated: boolean;
  metrics: Metric[];
  events: string[];
}

export const FAST_MS = 10;
export const SLOW_OPTIONS: SlowMs[] = [100, 500, 2000];
export const PAGE_P99_GOAL = 0.99;
const EPS = 1e-9;

export function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, finite(n, lo)));
}

/** Whole number with thousands separators. */
export function ms(n: number): string {
  return `${Math.round(finite(n)).toLocaleString('en-US')} ms`;
}

function ms1(n: number): string {
  return `${finite(n).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ms`;
}

/** Share as a percentage with one decimal; <0.1% and >99.9% at the edges. */
export function pctText(p: number): string {
  const x = clamp(p, 0, 1);
  if (x > 0 && x < 0.0005) return '<0.1%';
  if (x > 0.9995 && x < 1) return '>99.9%';
  return `${(x * 100).toFixed(1)}%`;
}

/** Two significant figures: 1.0%, 0.20%, 0.010%. */
function budgetText(b: number): string {
  const x = clamp(b, 0, 1) * 100;
  return x > 0 ? `${x.toPrecision(2)}%` : '0%';
}

function dotsText(pSlow: number, slowDots: number): string {
  if (pSlow > 0 && slowDots === 0) return '<1 of 100';
  if (pSlow < 1 && slowDots === 100) return '>99 of 100';
  return `${slowDots} of 100`;
}

export function simulate(input: SimInput): SimResult {
  const s = clamp(Math.round(finite(input.sTenths)), 0, 100) / 1000;
  const n = clamp(Math.round(finite(input.n, 1)), 1, 100);
  const slow: SlowMs = (SLOW_OPTIONS as number[]).includes(input.slowMs) ? (input.slowMs as SlowMs) : 500;

  const qFast = clamp(Math.pow(1 - s, n), 0, 1);
  const pSlow = clamp(1 - qFast, 0, 1);

  const pct = (x: number): number => (qFast >= x - EPS ? FAST_MS : slow);
  const pageP50 = pct(0.5);
  const pageP95 = pct(0.95);
  const pageP99 = pct(0.99);

  const avgMs = finite(qFast * FAST_MS + pSlow * slow);
  const callP99 = 1 - s >= 0.99 - EPS ? FAST_MS : slow;
  const budget = clamp(1 - Math.pow(PAGE_P99_GOAL, 1 / n), 0, 1);

  const slowDots = clamp(Math.round(100 * pSlow), 0, 100);
  const dots: boolean[] = [];
  for (let i = 0; i < 100; i++) {
    dots.push(Math.floor(((i + 1) * slowDots) / 100) > Math.floor((i * slowDots) / 100));
  }

  const saturated = qFast < 0.01;

  // Metrics
  const trap = pageP99 !== FAST_MS && callP99 === FAST_MS;
  const slowTone = (v: number): Tone => (v === FAST_MS ? 'ok' : 'warn');
  const slowPagesValue = saturated
    ? `${pctText(pSlow)} · ${dotsText(pSlow, slowDots)} (saturated)`
    : `${pctText(pSlow)} · ${dotsText(pSlow, slowDots)}`;
  const metrics: Metric[] = [
    {
      label: 'Slow pages',
      value: slowPagesValue,
      tone: saturated ? 'bad' : pSlow <= EPS ? 'ok' : 'warn',
      hint: '1 − (1 − s)^N',
    },
    { label: 'Page p50', value: ms(pageP50), tone: slowTone(pageP50), hint: 'Fast (10 ms) if the fast share (1 − s)^N is at least 50%, else the slow value' },
    { label: 'Page p95', value: ms(pageP95), tone: slowTone(pageP95), hint: 'Fast (10 ms) if the fast share (1 − s)^N is at least 95%, else the slow value' },
    { label: 'Page p99', value: ms(pageP99), tone: trap ? 'bad' : slowTone(pageP99), hint: 'Fast (10 ms) if the fast share (1 − s)^N is at least 99%, else the slow value' },
    { label: 'Average page', value: ms1(avgMs), tone: 'neutral', hint: '(1 − s)^N × 10 + (1 − (1 − s)^N) × slow' },
    { label: "One call's p99", value: ms(callP99), tone: slowTone(callP99), hint: 'Fast (10 ms) if 1 − s is at least 99%, else the slow value' },
    { label: 'Slow-call budget for a 10 ms page p99', value: budgetText(budget), tone: s <= budget + EPS ? 'ok' : 'warn', hint: '1 − 0.99^(1/N): the most often each call may be slow' },
  ];

  // Events
  const events: string[] = [];
  const X = pctText(pSlow);
  const sT = `${(s * 100).toFixed(1)}%`;
  if (s === 0) {
    events.push('No call is ever slow, so every page takes exactly 10 ms: p50 = p99 = average.');
  } else {
    if (n === 1) {
      events.push(`One call per page: the page is slow exactly as often as that call, ${sT}.`);
    }
    if (pageP99 !== FAST_MS && callP99 === FAST_MS) {
      events.push(
        `Each call is slow only ${sT} of the time, so one call's p99 is 10 ms. But a page waits for ${n} calls and is slow 1 − (1 − s)^${n} = ${X} of the time, more than 1%, so the page's p99 is the slow value.`,
      );
    }
    if (pageP50 !== FAST_MS) {
      events.push(`More than half of pages (${X}) wait on at least one slow call: the slow case is now the typical case.`);
    }
    if (avgMs > 2 * pageP50) {
      events.push(
        `The average (${ms1(avgMs)}) matches no real page: every page takes either 10 ms or ${ms(slow)}. A few slow pages drag the mean up.`,
      );
    }
    if (pageP99 !== FAST_MS && n > 1) {
      events.push(
        `To keep the page's p99 at 10 ms with ${n} calls, each call may be slow at most 1 − 0.99^(1/${n}) = ${budgetText(budget)} of the time; now it is ${sT}.`,
      );
    }
    if (saturated) {
      events.push(
        `Practically every page (${X}) hits a slow call: ${n} calls each slow ${sT} of the time leave a fast page only (1 − s)^${n} = ${pctText(qFast)} of the time.`,
      );
    }
    if (n >= 20 && s >= 0.01 - EPS && !saturated) {
      events.push(
        `Adding up gives N × s = ${(n * s * 100).toFixed(1)}%, but the real figure is ${X}: pages with two or more slow calls would be counted twice.`,
      );
    }
  }

  return {
    s, n, slowMs: slow, qFast, pSlow, pageP50, pageP95, pageP99, avgMs, callP99, budget,
    slowDots, dots, saturated, metrics, events,
  };
}
