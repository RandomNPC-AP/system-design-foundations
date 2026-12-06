export type Scheme = 'auto' | 'uuid' | 'snowflake';
export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';

export interface SimInput {
  scheme: Scheme;
  load: number; // ids per second, one of LOADS
  machines: number; // 1-16
  skew: number; // ms M1's clock runs ahead, 0-100 step 10
}

export interface Metric {
  label: string;
  value: string;
  tone: Tone;
  hint?: string;
}

export interface SimResult {
  scheme: Scheme;
  load: number;
  machines: number;
  skew: number;
  hasSkew: boolean;
  cap: number; // shared ids/s ceiling (0 = none)
  util: number; // fraction of cap (0 when none)
  saturated: boolean;
  k: number; // snowflake ids per ms per machine
  perMachine: number; // ids/s per machine
  machinesNeeded: number;
  mis: number;
  misApprox: boolean;
  swapped: boolean[];
  pairs: number[];
  pauseMs: number;
  held: number;
  dupIfTrusted: number;
  pages: number;
  keyBytes: number;
  n: number;
  pDup: number;
  metrics: Metric[];
  events: string[];
}

// All constants are indicative toy numbers.
export const LOADS = [1000, 10000, 100000, 1000000, 10000000] as const;
export const DB_CAP = 5000;
export const SEQ_PER_MS = 4096;
export const MACHINE_IDS = 1024;
export const TS_MS = 2199023255552;
export const YEAR_MS = 31557600000;
export const LIFETIME = '69.7 years · until Sep 2095';
export const PAIR_DELTAS = [5, 15, 25, 35, 45, 65, 85, 120] as const;
export const PAGES = 10000;
export const INSERTS = 100;
export const YEAR_S = 31536000;
export const UUID_SPACE = 2 ** 122;
/** Illustrative swap pattern for UUID v4: exactly the expected half (4 of 8). */
export const UUID_SWAPPED: boolean[] = [true, false, true, false, false, true, false, true];

export const DEFAULTS: SimInput = { scheme: 'snowflake', load: 10000, machines: 4, skew: 0 };

function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, finite(n, lo)));
}

export const fmtInt = (n: number): string => Math.round(finite(n)).toLocaleString('en-US');

/** One decimal at most, commas, no trailing .0. */
export const fmtK = (n: number): string =>
  finite(n).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 1 });

/** Percent from a fraction: 2 decimals under 10%, otherwise 1 decimal. */
export function fmtPct(fraction: number): string {
  const p = finite(fraction) * 100;
  return p < 10 ? `${p.toFixed(2)}%` : `${p.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

const SUP: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻',
};

/** 2 significant digits as "9.4 × 10⁻¹¹". */
export function fmtSci(x: number): string {
  const v = finite(x);
  if (v === 0) return '0';
  const [m, e] = v.toExponential(1).split('e');
  const sup = String(Number(e))
    .split('')
    .map((ch) => SUP[ch] ?? ch)
    .join('');
  return `${m} × 10${sup}`;
}

export function simulate(input: SimInput): SimResult {
  const scheme: Scheme = input.scheme === 'auto' || input.scheme === 'uuid' ? input.scheme : 'snowflake';
  const L = (LOADS as readonly number[]).includes(input.load) ? input.load : 10000;
  const M = clamp(Math.round(finite(input.machines, 4)), 1, 16);
  const s = clamp(Math.round(finite(input.skew, 0) / 10) * 10, 0, 100);
  const hasSkew = M >= 2 && s > 0;

  // 1. Throughput headroom
  let cap = 0;
  let util = 0;
  let saturated = false;
  let k = 0;
  let machinesNeeded = 0;
  const perMachine = finite(L / M);
  if (scheme === 'auto') {
    cap = DB_CAP;
    util = finite(L / DB_CAP);
    saturated = L > DB_CAP;
  } else if (scheme === 'snowflake') {
    cap = M * SEQ_PER_MS * 1000;
    k = finite(L / (M * 1000));
    util = finite(L / cap);
    saturated = k > SEQ_PER_MS;
    machinesNeeded = Math.ceil(L / (SEQ_PER_MS * 1000));
  }

  // 2. Order test
  const pairs = [...PAIR_DELTAS];
  let swapped: boolean[];
  let mis: number;
  let misApprox = false;
  if (scheme === 'auto') {
    swapped = pairs.map(() => false);
    mis = 0;
  } else if (scheme === 'uuid') {
    swapped = [...UUID_SWAPPED];
    mis = 4;
    misApprox = true;
  } else {
    swapped = pairs.map((d) => hasSkew && d < s);
    mis = swapped.filter(Boolean).length;
  }

  // 3. NTP steps M1 back
  const stepApplies = scheme === 'snowflake' && hasSkew;
  const pauseMs = stepApplies ? s : 0;
  const held = stepApplies ? Math.round(finite(k * s)) : 0;
  const dupIfTrusted = stepApplies ? Math.round(finite(Math.min(k, SEQ_PER_MS) * s)) : 0;

  // 4. Index locality
  const pages = scheme === 'uuid' ? finite(PAGES * (1 - Math.pow(1 - 1 / PAGES, INSERTS))) : 1;
  const keyBytes = scheme === 'uuid' ? 16 : 8;

  // 5. Uniqueness
  const n = finite(L * YEAR_S);
  const pDup = scheme === 'uuid' ? finite(-Math.expm1(-(n * n) / (2 * UUID_SPACE))) : 0;

  // Events
  const events: string[] = [];
  if (scheme === 'auto') {
    if (saturated) {
      const need = util <= 10 ? `needs ${fmtPct(util)} of it` : `is ${fmtInt(util)}× what it can do`;
      events.push(
        `Every id is an insert into one database that does 5,000/s; ${fmtInt(L)}/s ${need}. More app servers don't help: they all wait on the same counter.`,
      );
    }
    events.push(
      'One counter hands out 1, 2, 3, … in arrival order, so a reply never sorts before its question and clock skew doesn\'t matter. With 4 shards each counting from 1, four rows would get id 1 (F10).',
    );
  }
  if (scheme === 'uuid') {
    events.push(
      'UUID v4 ids are 122 random bits: a reply\'s id is bigger than its question\'s only by luck, about half the time (≈ 4 of 8).',
    );
    events.push(
      `Random ids land anywhere in the sorted index: 100 inserts touch ≈ ${pages.toFixed(1)} of 10,000 pages instead of 1, and each key is 16 B instead of 8 B.`,
    );
    events.push(
      `${fmtSci(n)} ids a year from 122 random bits: the chance any two repeat is ≈ ${fmtSci(pDup)}. Each machine makes its own ids, so there is no shared counter to saturate.`,
    );
  }
  if (scheme === 'snowflake') {
    if (saturated) {
      events.push(
        `Each machine needs ${fmtK(k)} ids per ms but 12 sequence bits allow 4,096, so the generator waits for the next ms and requests queue. ${fmtInt(machinesNeeded)} machines would cover ${fmtInt(L)}/s.`,
      );
    } else if (util > 0.7) {
      events.push(
        `Machines are using ${fmtPct(util)} of their 4,096 ids per ms: a burst could run the sequence out.`,
      );
    }
    if (mis > 0) {
      events.push(
        `M1's clock runs ${s} ms fast, so a question on M1 is stamped ${s} ms late; a reply on M0 less than ${s} ms later gets a smaller id. ${mis} of 8 pairs sort reply-first: ids are roughly time-sorted across machines, not exactly.`,
      );
    }
    if (hasSkew) {
      events.push(
        `NTP steps M1's clock back ${s} ms. The generator remembers its last ms and waits ${s} ms rather than reuse it, delaying ≈ ${fmtInt(held)} ids. Trusting the clock would reissue ≈ ${fmtInt(dupIfTrusted)} ids that already exist.`,
      );
    }
    if (M === 1 && s > 0) {
      events.push('One machine, one clock: every id is stamped by the same clock, so skew can\'t reorder anything.');
    }
    events.push(
      'The timestamp sits in the top bits, so each new id is the biggest yet and lands at the end of the index: 100 inserts touch 1 page.',
    );
    events.push(
      `${M} of 1,024 machine ids in use: ids stay unique as long as no two machines share one. 41 bits of ms from 2026-01-01 last 69.7 years, until Sep 2095.`,
    );
  }
  if (scheme !== 'snowflake' && s > 0) {
    events.push(
      `The ${s} ms skew doesn't touch these ids: they contain no time. A created_at column stamped by the app servers would still be off by up to ${s} ms.`,
    );
  }

  // Metrics
  let thrValue: string;
  let thrTone: Tone;
  if (scheme === 'auto') {
    if (saturated) {
      thrValue = `${fmtInt(L)}/s needed · one database does 5,000/s · single bottleneck (saturated)`;
      thrTone = 'bad';
    } else {
      thrValue = `${fmtInt(L)}/s of 5,000/s (${fmtPct(util)})`;
      thrTone = util <= 0.7 ? 'ok' : 'warn';
    }
  } else if (scheme === 'uuid') {
    thrValue = `no shared limit · ${fmtInt(perMachine)}/s per machine`;
    thrTone = 'ok';
  } else if (saturated) {
    thrValue = `${fmtK(k)} per ms per machine needed, 4,096 max · sequence runs out (saturated)`;
    thrTone = 'bad';
  } else {
    thrValue = `${fmtInt(L)}/s of ${fmtInt(cap)}/s (${fmtPct(util)}) · ${fmtK(k)} per ms per machine`;
    thrTone = util <= 0.7 ? 'ok' : 'warn';
  }

  const orderValue = misApprox ? '≈ 4 of 8 (random order)' : `${mis} of 8 pairs`;
  const orderTone: Tone = mis === 0 ? 'ok' : mis <= 2 ? 'warn' : 'bad';

  let ntpValue: string;
  let ntpTone: Tone = 'neutral';
  if (scheme !== 'snowflake') {
    ntpValue = 'not affected: no clock in the id';
  } else if (hasSkew) {
    ntpValue = `waits ${s} ms · ≈ ${fmtInt(held)} ids delayed`;
    ntpTone = 'warn';
  } else {
    ntpValue = 'clocks agree: nothing to step back';
  }

  const idxValue =
    scheme === 'uuid'
      ? `≈ ${pages.toFixed(1)} of 10,000 (scattered) · 16 B keys`
      : '1 of 10,000 (end of index) · 8 B keys';

  let uniqValue: string;
  if (scheme === 'auto') uniqValue = 'guaranteed · one counter';
  else if (scheme === 'uuid') uniqValue = `repeat in a year ≈ ${fmtSci(pDup)}`;
  else uniqValue = `unique while machine ids differ · ${M} of 1,024 · lasts to Sep 2095`;

  const metrics: Metric[] = [
    { label: 'Throughput', value: thrValue, tone: thrTone },
    { label: 'Replies sorted before their question', value: orderValue, tone: orderTone },
    { label: 'NTP steps M1 back', value: ntpValue, tone: ntpTone },
    {
      label: 'Index pages touched by 100 inserts',
      value: idxValue,
      tone: scheme === 'uuid' ? 'bad' : 'ok',
    },
    { label: 'Uniqueness', value: uniqValue, tone: 'ok' },
  ];

  return {
    scheme, load: L, machines: M, skew: s, hasSkew, cap, util, saturated, k, perMachine, machinesNeeded,
    mis, misApprox, swapped, pairs, pauseMs, held, dupIfTrusted, pages, keyBytes, n, pDup, metrics, events,
  };
}
