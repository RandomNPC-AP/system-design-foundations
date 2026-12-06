export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';
export type LabelKey = 'none' | 'status' | 'customer' | 'user';
export type Interval = 5 | 15 | 60;
export type Plan = 'raw15' | 'raw365' | 'rollup';

export interface SimInput {
  servers: number; // 10-200, step 10
  label: LabelKey;
  interval: Interval;
  plan: Plan;
}

export interface Metric {
  label: string;
  value: string;
  tone: Tone;
  hint?: string;
}

export interface SimResult {
  S: number;
  v: number;
  I: Interval;
  plan: Plan;
  label: LabelKey;
  series: number;
  extra: number;
  endpointSeries: number;
  sps: number;
  ingestUtil: number;
  ramB: number;
  ramUtil: number;
  nodes: number;
  saturated: boolean;
  samplesDay: number;
  rawDay: number;
  compDay: number;
  rawPart: number;
  rollPart: number;
  store: number;
  rawYear: number;
  points: number;
  /** null when plan is raw15 (no year exists). */
  rawDays: number;
  metrics: Metric[];
  events: string[];
}

// All constants are indicative toy numbers.
export const ENDPOINTS = 5;
export const EP_SERIES = 10;
export const MACHINE = 50;
export const LABEL_VALUES: Record<LabelKey, number> = { none: 1, status: 4, customer: 1000, user: 100000 };
export const LABEL_NAME: Record<LabelKey, string> = { none: 'none', status: 'status code', customer: 'customer id', user: 'user id' };
export const RAW_B = 16;
export const COMP_B = 2;
export const ROLLUP_S = 300;
export const ROLLUP_B = 8;
export const SERIES_RAM_B = 4000;
export const NODE_RAM_B = 32e9;
export const NODE_SERIES = 8_000_000;
export const NODE_SAMPLES = 500_000;
export const DAY_S = 86_400;
export const YEAR_DAYS = 365;
export const RAW_DAYS: Record<Plan, number> = { raw15: 15, raw365: 365, rollup: 15 };
export const INTERVALS: Interval[] = [5, 15, 60];
export const PLANS: Plan[] = ['raw15', 'raw365', 'rollup'];
export const LABELS: LabelKey[] = ['none', 'status', 'customer', 'user'];

export const DEFAULTS: SimInput = { servers: 20, label: 'none', interval: 15, plan: 'rollup' };

function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, finite(n, lo)));
}

/** Whole number with commas, round half up. */
export const fmtInt = (n: number): string => Math.floor(finite(n) + 0.5).toLocaleString('en-US');

/** Percentage, 1 decimal; `<0.1%` below 0.1%. */
export const fmtPct = (ratio: number): string => {
  const r = finite(ratio);
  if (r < 0.001) return '<0.1%';
  return `${(r * 100).toFixed(1)}%`;
};

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];

/** Bytes in powers of 1,000, 3 significant figures. */
export const fmtBytes = (bytes: number): string => {
  const b = Math.max(finite(bytes), 0);
  if (b < 999.5) return `${Math.round(b)} B`;
  let i = Math.min(Math.floor(Math.log10(b) / 3), UNITS.length - 1);
  let v = b / 1000 ** i;
  if (Number(v.toPrecision(3)) >= 1000 && i < UNITS.length - 1) {
    i += 1;
    v = b / 1000 ** i;
  }
  return `${v.toPrecision(3)} ${UNITS[i]}`;
};

export const LABEL_CHOICES: { value: LabelKey; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'status', label: 'Status code (4)' },
  { value: 'customer', label: 'Customer id (1,000)' },
  { value: 'user', label: 'User id (100,000)' },
];
export const INTERVAL_CHOICES = INTERVALS.map((i) => ({ value: String(i), label: `${i} s` }));
export const PLAN_CHOICES: { value: Plan; label: string }[] = [
  { value: 'raw15', label: 'Raw 15 days' },
  { value: 'raw365', label: 'Raw 1 year' },
  { value: 'rollup', label: 'Raw 15 d + 5-min 1 yr' },
];

export function simulate(raw: SimInput): SimResult {
  const S = clamp(Math.round(finite(raw.servers) / 10) * 10, 10, 200);
  const label: LabelKey = LABELS.includes(raw.label) ? raw.label : 'none';
  const v = LABEL_VALUES[label];
  const I: Interval = INTERVALS.includes(raw.interval) ? raw.interval : 15;
  const plan: Plan = PLANS.includes(raw.plan) ? raw.plan : 'rollup';

  // 1. Series
  const series = S * (ENDPOINTS * EP_SERIES * v + MACHINE);
  const extra = S * ENDPOINTS * EP_SERIES * (v - 1);
  const endpointSeries = S * ENDPOINTS * EP_SERIES;

  // 2. Ingest and RAM
  const sps = series / I;
  const ingestUtil = sps / NODE_SAMPLES;
  const ramB = series * SERIES_RAM_B;
  const ramUtil = ramB / NODE_RAM_B;
  const nodes = Math.max(Math.ceil(series / NODE_SERIES), Math.ceil(sps / NODE_SAMPLES), 1);
  const ramSat = ramUtil > 1;
  const ingSat = ingestUtil > 1;
  const saturated = ramSat || ingSat;

  // 3. Bytes per day
  const samplesDay = (series * DAY_S) / I;
  const rawDay = samplesDay * RAW_B;
  const compDay = samplesDay * COMP_B;

  // 4. Storage
  const rawDays = RAW_DAYS[plan];
  const rawPart = compDay * rawDays;
  const rollPart = plan === 'rollup' ? series * (DAY_S / ROLLUP_S) * YEAR_DAYS * ROLLUP_B : 0;
  const store = rawPart + rollPart;
  const rawYear = compDay * YEAR_DAYS;

  // 5. Year chart
  const yearRawPoints = (YEAR_DAYS * DAY_S) / I;
  const points = plan === 'raw365' ? yearRawPoints : plan === 'rollup' ? YEAR_DAYS * (DAY_S / ROLLUP_S) : (15 * DAY_S) / I;

  const labelTxt = LABEL_NAME[label];
  const metrics: Metric[] = [];
  metrics.push({
    label: 'Active series',
    value: `${fmtInt(series)} series${label === 'none' ? '' : ` · +${fmtInt(extra)} from the ${labelTxt} label`}`,
    tone: label === 'user' ? 'bad' : label === 'customer' ? 'warn' : 'ok',
    hint: `${S} servers × (5 × 10 × ${fmtInt(v)} + 50)`,
  });
  metrics.push({
    label: 'Ingest',
    value: ingSat
      ? `${fmtInt(sps)}/s · one node appends 500,000/s (saturated)`
      : `${fmtInt(sps)}/s · ${fmtPct(ingestUtil)} of one node`,
    tone: ingSat ? 'bad' : ingestUtil > 0.7 ? 'warn' : 'ok',
    hint: `${fmtInt(series)} series ÷ ${I} s`,
  });
  metrics.push({
    label: 'Series memory',
    value: ramSat ? `${fmtBytes(ramB)} needed · one node has 32 GB (saturated)` : `${fmtBytes(ramB)} of 32 GB (${fmtPct(ramUtil)})`,
    tone: ramSat ? 'bad' : ramUtil > 0.7 ? 'warn' : 'ok',
    hint: `${fmtInt(series)} × 4 KB · nodes needed: ${fmtInt(nodes)}`,
  });
  metrics.push({
    label: 'Bytes per day',
    value: `${fmtBytes(rawDay)} raw → ${fmtBytes(compDay)} compressed (8×)`,
    tone: 'neutral',
    hint: `${fmtInt(samplesDay)} samples × 16 B vs × 2 B`,
  });
  metrics.push({
    label: 'Stored for the plan',
    value: fmtBytes(store),
    tone: 'neutral',
    hint: `raw ${fmtBytes(rawPart)} + rollups ${fmtBytes(rollPart)}`,
  });
  metrics.push({
    label: 'Year chart, one series',
    value: plan === 'raw15' ? `only the last 15 days exist (${fmtInt(points)} points)` : `${fmtInt(points)} points read`,
    tone: plan === 'raw15' ? 'warn' : points <= 200_000 ? 'ok' : points <= 1_000_000 ? 'warn' : 'bad',
  });

  const events: string[] = [];
  events.push(
    `${S} servers × (5 endpoints × 10 series × ${fmtInt(v)} + 50 machine series) = ${fmtInt(series)} series. Each is its own list in the store and holds about 4 KB of RAM while it is active.`,
  );
  if (label === 'status') {
    events.push(`Status code has 4 values, so every endpoint series splits 4 ways: +${fmtInt(extra)} series. A small fixed set of values is a safe label.`);
  } else if (label === 'customer') {
    events.push(
      `Customer id has 1,000 values, so every endpoint series is copied 1,000 times: +${fmtInt(extra)} series, 500× the endpoint baseline. Bounded, but ask whether anyone really charts per customer.`,
    );
  } else if (label === 'user') {
    events.push(
      `User id grows with sign-ups: 100,000 values turn ${fmtInt(50 * S)} endpoint series into ${fmtInt(50 * S * 100000)}. RAM and ingest now grow with users, not servers. Per-user detail belongs in logs and traces (F32).`,
    );
  }
  if (ramSat) {
    events.push(
      `The series index needs ${fmtBytes(ramB)}, but one node has 32 GB: the store runs out of memory, restarts and loses its newest samples. You'd need ${fmtInt(nodes)} nodes, or drop the label.`,
    );
  }
  if (ingSat) {
    events.push(`${fmtInt(sps)} samples arrive each second, but one node appends about 500,000/s: scrapes fall behind and samples are dropped.`);
  }
  const worst = Math.max(ramUtil, ingestUtil);
  if (!saturated && worst > 0.7) {
    events.push(
      `The node is at ${(worst * 100).toFixed(1)}% of its ${ramUtil >= ingestUtil ? 'RAM' : 'ingest'} limit: a few more servers or one more label value will push it over.`,
    );
  }
  events.push(
    `${fmtInt(samplesDay)} samples a day × 16 B = ${fmtBytes(rawDay)} raw. Stored as small differences from the previous sample (about 2 B each), it is ${fmtBytes(compDay)}: 8× smaller.`,
  );
  if (I === 5) {
    events.push("Scraping every 5 s gives 3× the samples and storage of 15 s; the number of series, and so the RAM, doesn't change.");
  } else if (I === 60) {
    events.push(
      'One sample a minute: a quarter of the 15 s samples, but a gauge spike shorter than a minute can fall between two scrapes. Counters still count every event.',
    );
  }
  if (plan === 'raw15') {
    events.push("Only 15 days are kept: a 'same week last month' chart has nothing to show, and old data leaves by dropping whole day-blocks.");
  } else if (plan === 'raw365') {
    events.push(`Keeping every ${I} s sample for a year stores ${fmtBytes(store)}, and a year-long chart of one series reads ${fmtInt(points)} points.`);
  } else {
    events.push(
      `After 15 days each 5-minute window becomes one point (min, max, sum, count): ${fmtBytes(rollPart)} for the year, and a year-long chart reads 105,120 points instead of ${fmtInt(yearRawPoints)}.`,
    );
    if (I === 60) {
      events.push(
        `At 60 s a 5-minute window has only 5 samples, so rollups save little disk (${fmtBytes(store)} vs ${fmtBytes(rawYear)} raw for a year); their win is the 5× cheaper chart.`,
      );
    }
  }

  return {
    S, v, I, plan, label,
    series: finite(series), extra: finite(extra), endpointSeries,
    sps: finite(sps), ingestUtil: finite(ingestUtil), ramB: finite(ramB), ramUtil: finite(ramUtil), nodes,
    saturated, samplesDay: finite(samplesDay), rawDay: finite(rawDay), compDay: finite(compDay),
    rawPart: finite(rawPart), rollPart: finite(rollPart), store: finite(store), rawYear: finite(rawYear),
    points: finite(points), rawDays, metrics, events,
  };
}
