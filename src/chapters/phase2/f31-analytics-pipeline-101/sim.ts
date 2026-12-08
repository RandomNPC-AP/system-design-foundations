export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';
export type ScheduleKey = '5m' | '1h' | '24h';

export interface SimInput {
  spike: number; // m, 1 to 20
  quota: boolean;
  schedule: ScheduleKey;
  check: boolean;
}

export interface Metric {
  label: string;
  value: string;
  tone: Tone;
  hint?: string;
}

export interface SimResult {
  m: number;
  quota: boolean;
  check: boolean;
  schedule: ScheduleKey;
  s: number;
  noisy: number;
  quiet: number;
  admitted: number;
  inRate: number;
  loadPct: number;
  excess: number;
  backlog: number;
  extraS: number;
  drainS: number;
  saturated: boolean;
  heldRate: number;
  held: number;
  catchS: number;
  runMin: number;
  baseWorst: number;
  typical: number;
  quietWorst: number;
  promise: number;
  daily: number;
  bad: number;
  quarantined: number;
  reachDash: number;
  lakeGB: number;
  billUSD: number;
  noisyUSD: number;
  quietUSD: number;
  noisyShare: number;
  metrics: Metric[];
  events: string[];
}

// All constants are indicative toy numbers.
export const TENANTS = 50;
export const BASE = 20;
export const CAP = 1200;
export const SPIKE_S = 3600;
export const QUOTA = 100;
export const EVENT_B = 500;
export const BAD_RATE = 0.001;
export const USD_PER_M = 1.0;
export const DAY_S = 86400;
export const COLLECT_W = 2;
export const COLLECT_A = 1;
export const LOAD_MIN = 1;
export const RUN_FRAC = 0.1;
export const SCHEDULES: Record<ScheduleKey, number> = { '5m': 5, '1h': 60, '24h': 1440 };
export const SCHEDULE_LABEL: Record<ScheduleKey, string> = { '5m': 'Every 5 min', '1h': 'Hourly', '24h': 'Daily' };
export const SCHEDULE_SHORT: Record<ScheduleKey, string> = { '5m': 'every 5 min', '1h': 'hourly', '24h': 'daily' };
const PROMISE: Record<number, number> = { 5: 15, 60: 90, 1440: 1800 };

export const DEFAULTS: SimInput = { spike: 1, quota: false, schedule: '1h', check: true };

function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, finite(n, lo)));
}

export const fmtInt = (n: number): string => Math.round(finite(n)).toLocaleString('en-US');

export const fmtPct1 = (x: number): string => `${finite(x).toFixed(1)}%`;
export const fmtPct2 = (x: number): string => `${finite(x).toFixed(2)}%`;
export const fmtGB = (x: number): string => finite(x).toFixed(1);
export const fmtUSD = (x: number): string => `$${finite(x).toFixed(2)}`;

/** Minutes: under 60 -> "8.5 min"; otherwise "1 h 9 min" (remainder 1 decimal when not whole). */
export function fmtDur(min: number): string {
  const v = Math.round(Math.max(0, finite(min)) * 10) / 10;
  if (v < 60) return `${v.toFixed(1)} min`;
  const h = Math.floor(v / 60);
  const r = Math.round((v - h * 60) * 10) / 10;
  if (r >= 60) return `${h + 1} h 0 min`;
  return `${h} h ${Number.isInteger(r) ? r : r.toFixed(1)} min`;
}

export function simulate(raw: SimInput): SimResult {
  const m = clamp(Math.round(finite(raw.spike, 1)), 1, 20);
  const quota = raw.quota === true;
  const check = raw.check === true;
  const schedule: ScheduleKey = raw.schedule in SCHEDULES ? raw.schedule : '1h';
  const s = SCHEDULES[schedule] ?? 60;

  // 1. Ingest load and the flood
  const noisy = BASE * m;
  const quiet = BASE * (TENANTS - 1);
  const admitted = quota ? Math.min(noisy, QUOTA) : noisy;
  const inRate = quiet + admitted;
  const loadPct = finite((inRate / CAP) * 100);
  const excess = Math.max(0, inRate - CAP);
  const backlog = excess * SPIKE_S;
  const extraS = finite(backlog / CAP);
  const drainS = finite(backlog / (CAP - TENANTS * BASE));
  const saturated = inRate > CAP;

  // 2. Quota: who pays
  const heldRate = quota ? Math.max(0, noisy - QUOTA) : 0;
  const held = heldRate * SPIKE_S;
  const catchS = finite(held / (QUOTA - BASE));

  // 3. Freshness (minutes)
  const runMin = s * RUN_FRAC;
  const baseWorst = COLLECT_W + s + runMin + LOAD_MIN;
  const typical = COLLECT_A + s / 2 + runMin + LOAD_MIN;
  const extraMin = extraS / 60;
  const quietWorst = baseWorst + extraMin;
  const promise = PROMISE[s] ?? 90;

  // 4. Bad events, lake and bill (per day)
  const daily = TENANTS * BASE * DAY_S + (noisy - BASE) * SPIKE_S;
  const noisyDaily = BASE * DAY_S + (noisy - BASE) * SPIKE_S;
  const quietDaily = BASE * DAY_S;
  const bad = daily * BAD_RATE;
  const quarantined = check ? bad : 0;
  const reachDash = check ? 0 : bad;
  const lakeGB = finite((daily * EVENT_B) / 1e9);
  const billUSD = finite((daily / 1e6) * USD_PER_M);
  const noisyUSD = finite((noisyDaily / 1e6) * USD_PER_M);
  const quietUSD = finite((quietDaily / 1e6) * USD_PER_M);
  const noisyShare = finite((noisyDaily / daily) * 100);

  const metrics: Metric[] = [];

  // Ingest load
  metrics.push({
    label: 'Ingest load',
    value: saturated
      ? `${fmtPct1(loadPct)} of capacity · backlog grows ${fmtInt(excess)} events/s (saturated)`
      : `${fmtInt(inRate)} of ${fmtInt(CAP)} events/s (${fmtPct1(loadPct)})`,
    tone: saturated ? 'bad' : loadPct <= 85 ? 'ok' : 'warn',
  });

  // Quiet tenants' extra wait
  metrics.push({
    label: "Quiet tenants' extra wait",
    value:
      backlog > 0
        ? `${fmtDur(extraMin)} · backlog ${fmtInt(backlog)} · clears ${fmtDur(drainS / 60)} after the flood`
        : '0 min · no backlog',
    tone: backlog > 0 ? 'bad' : 'ok',
  });

  // Noisy tenant held back
  metrics.push({
    label: 'Noisy tenant held back',
    value: !quota
      ? '0 · no quota'
      : held === 0
        ? '0 · under its quota'
        : `${fmtInt(held)} events held on phones · caught up ${fmtDur(catchS / 60)} after the flood`,
    tone: held > 0 ? 'warn' : 'neutral',
  });

  // Freshness
  metrics.push({
    label: 'Freshness (quiet tenant)',
    value: `worst ${fmtDur(quietWorst)} · typical ${fmtDur(typical)} · promise ${fmtDur(promise)}`,
    tone: quietWorst > promise ? 'bad' : extraS > 0 ? 'warn' : 'ok',
    hint: `${COLLECT_W} collect & land + ${s} wait + ${runMin} run + ${LOAD_MIN} load${extraS > 0 ? ` + ${fmtDur(extraMin)} flood extra` : ''}`,
  });

  // Bad events
  metrics.push({
    label: 'Bad events',
    value: check
      ? `${fmtInt(quarantined)}/day quarantined · 0 reach dashboards`
      : `${fmtInt(reachDash)}/day reach dashboards`,
    tone: check ? 'ok' : 'bad',
  });

  // Raw lake and bill
  metrics.push({
    label: 'Raw lake and bill',
    value: `${fmtGB(lakeGB)} GB/day · ${fmtUSD(billUSD)}/day · noisy tenant ${fmtPct2(noisyShare)} (${fmtUSD(noisyUSD)}) vs ${fmtUSD(quietUSD)} per quiet tenant`,
    tone: 'neutral',
  });

  // Explain why
  const events: string[] = [];
  events.push(
    `50 tenants × 20 events/s = 1,000 events/s on a normal hour; the shared pipeline lands up to ${fmtInt(CAP)}/s, so there are 200/s to spare.`,
  );
  if (m > 1 && !saturated && !quota) {
    events.push(
      `The noisy tenant sends ${fmtInt(noisy)}/s (${m}× usual), making ${fmtInt(inRate)}/s in total: still under 1,200/s, so the spare room absorbs it and nobody waits.`,
    );
  }
  if (saturated) {
    events.push(
      `With no quota the pipeline takes events first come, first served: ${fmtInt(inRate)}/s against 1,200/s, so ${fmtInt(excess)}/s pile up. After the 1-hour flood ${fmtInt(backlog)} events are queued, and a quiet tenant's event arriving then waits ${fmtDur(extraMin)} behind them.`,
    );
    events.push(
      `Once the flood ends, the backlog drains only with the 200/s of spare room: ${fmtInt(backlog)} ÷ 200 = ${fmtDur(drainS / 60)}. The 49 quiet tenants did nothing different; they share the line.`,
    );
  }
  if (quietWorst > promise) {
    events.push(
      `Quiet tenants' newest data is now up to ${fmtDur(quietWorst)} old, past the ${fmtDur(promise)} promise for this schedule: one tenant's flood broke 49 others' promise.`,
    );
  } else if (extraS > 0) {
    events.push(
      `The flood adds ${fmtDur(extraMin)} to everyone's delay, but on a ${SCHEDULE_SHORT[schedule]} schedule that still fits inside the ${fmtDur(promise)} promise.`,
    );
  }
  if (quota && held > 0) {
    events.push(
      `The quota admits 100/s from the noisy tenant and answers the other ${fmtInt(heldRate)}/s with 429 (F07). Its SDK keeps the ${fmtInt(held)} events on users' phones and retries; after the flood it sends them with its 80/s of spare quota, caught up in ${fmtDur(catchS / 60)}. The tenant that flooded is the one that waits.`,
    );
  }
  if (quota && held === 0 && m > 1) {
    events.push(
      `The noisy tenant's ${fmtInt(noisy)}/s is within its 100/s quota, so nothing is held back: a quota only bites on the tenant above it.`,
    );
  }
  if (quota) {
    events.push(
      `With every tenant capped at 100/s, one tenant can add at most 80/s above normal, so the pipeline tops out at 1,080/s: it can't be filled by one tenant.`,
    );
  }
  events.push(
    `Worst freshness = 2 min to collect and land + up to ${s} min waiting for the next transform run + ${runMin} min run + 1 min load = ${fmtDur(baseWorst)}. The schedule is the biggest stage.`,
  );
  if (s === 1440) {
    events.push(
      `Daily runs are the cheapest (1 run a day vs 288 every 5 min), but a tap just after the run waits for tomorrow's: up to ${fmtDur(baseWorst)} old.`,
    );
  }
  if (check) {
    events.push(
      `${fmtInt(bad)} malformed events a day (0.1%) fail the schema check and go to quarantine with a reason, like F14's dead-letter queue; someone must fix and replay them.`,
    );
  } else {
    events.push(
      `${fmtInt(bad)} malformed events a day go into the lake and on to the warehouse: rows with no tenant_id count for no one, and 'abc' quantities become 0 or fail the transform. Dashboards are quietly wrong.`,
    );
  }
  if (m > 11 && !quota) {
    events.push(
      `The bill splits by events, so the flood raised the noisy tenant's share only from 2.00% to ${fmtPct2(noisyShare)} (${fmtUSD(noisyUSD)}/day), while it delayed 49 other tenants. A bill by volume misses the harm; M22 bills by measured compute.`,
    );
  }

  return {
    m, quota, check, schedule, s, noisy, quiet, admitted, inRate, loadPct, excess, backlog, extraS, drainS, saturated,
    heldRate, held, catchS, runMin, baseWorst, typical, quietWorst, promise, daily, bad, quarantined, reachDash,
    lakeGB, billUSD, noisyUSD, quietUSD, noisyShare, metrics, events,
  };
}
