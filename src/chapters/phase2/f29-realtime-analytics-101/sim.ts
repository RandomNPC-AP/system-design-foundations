export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';
export type Strategy = 'click' | 'pre' | 'dedupe';

export interface SimInput {
  rate: number; // E, 1,000 to 20,000 step 1,000
  strategy: Strategy;
  share: number; // hottest ad share, percent 0 to 80 step 10
  salt: number; // k: one of SALTS
}

export interface Metric {
  label: string;
  value: string;
  tone: Tone;
  hint?: string;
}

export interface SimResult {
  e: number;
  s: Strategy;
  hPct: number;
  k: number;
  kEff: number;
  dbW: number;
  dbUtil: number;
  rowsMin: number;
  hotRow: number;
  rowUtil: number;
  rowQueueMin: number;
  spread: number;
  hotPart: number;
  evenPart: number;
  busy: number;
  other: number;
  wUtil: number;
  backlogMin: number;
  workerLoads: number[];
  workerTags: string[][];
  dupMin: number;
  overBilledMin: number;
  memB: number;
  memPerWorker: number;
  dashRows: number;
  rawRows: number;
  metrics: Metric[];
  events: string[];
}

// All constants are indicative toy numbers.
export const W = 8;
export const WORKER_CAP = 1000;
export const ROW_CAP = 1000;
export const DB_CAP = 5000;
export const ADS = 1000;
export const DUP = 0.02;
export const WINDOW_S = 600;
export const ID_B = 40;
export const CPC = 0.1;
export const SALTS = [1, 4, 16] as const;

export const STRATEGY_LABEL: Record<Strategy, string> = {
  click: 'UPDATE per click',
  pre: 'Pre-aggregate',
  dedupe: 'Pre-aggregate + dedupe',
};

export const DEFAULTS: SimInput = { rate: 4000, strategy: 'click', share: 20, salt: 1 };

function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, finite(n, lo)));
}

export const fmtInt = (n: number): string => Math.round(finite(n)).toLocaleString('en-US');

/** Commas; 1 decimal when under 100 and not whole; whole numbers otherwise. */
export const fmtRate = (n: number): string => {
  const v = finite(n);
  if (Math.abs(v - Math.round(v)) < 1e-9 || Math.abs(v) >= 100) return fmtInt(v);
  return v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
};

export const fmtPct = (x: number): string => `${Math.round(finite(x) * 100)}%`;

export const fmtMB = (bytes: number): string => {
  const mb = finite(bytes) / 1e6;
  return `${mb < 10 ? mb.toFixed(1) : fmtInt(mb)} MB`;
};

export const fmtUsd = (n: number): string => `$${fmtInt(n)}`;

const toneOf = (u: number): Tone => (u <= 0.7 ? 'ok' : u <= 1 ? 'warn' : 'bad');

export function simulate(raw: SimInput): SimResult {
  const e = clamp(Math.round(finite(raw.rate) / 1000) * 1000, 1000, 20000);
  const s: Strategy = raw.strategy === 'pre' || raw.strategy === 'dedupe' ? raw.strategy : 'click';
  const hPct = clamp(Math.round(finite(raw.share) / 10) * 10, 0, 80);
  const k = (SALTS as readonly number[]).includes(raw.salt) ? raw.salt : 1;
  const kEff = hPct > 0 ? k : 1;
  const isClick = s === 'click';

  // 1. Database writes
  const rowsMin = isClick ? 0 : ADS + (hPct > 0 ? k : 0);
  const dbW = finite(isClick ? e : rowsMin / 60);
  const dbUtil = dbW / DB_CAP;

  // 2. Hottest row (click only)
  const hotRow = finite(hPct > 0 ? (e * hPct) / (100 * k) : e / ADS);
  const rowUtil = hotRow / ROW_CAP;
  const rowQueueMin = finite(Math.max(0, hotRow - ROW_CAP) * 60);

  // 3. Busiest worker (pre, dedupe)
  const spread = Math.min(k, W);
  const hotPart = finite((e * hPct) / (100 * spread));
  const evenPart = finite((e * (100 - hPct)) / (100 * W));
  const busy = hotPart + evenPart;
  const other = evenPart;
  const wUtil = busy / WORKER_CAP;
  const backlogMin = finite(Math.max(0, busy - WORKER_CAP) * 60);

  const workerLoads: number[] = [];
  const workerTags: string[][] = [];
  for (let i = 0; i < W; i++) {
    const hasSlice = hPct > 0 && i < spread;
    workerLoads.push(hasSlice ? busy : other);
    const tags: string[] = [];
    if (hasSlice) {
      if (k === 1) tags.push('42');
      else for (let j = i; j < k; j += W) tags.push(`42#${j}`);
    }
    workerTags.push(tags);
  }

  // 4. Duplicates and dedupe memory
  const dupMin = s === 'dedupe' ? 0 : finite(DUP * e * 60);
  const overBilledMin = finite(dupMin * CPC);
  const memB = s === 'dedupe' ? finite(e * WINDOW_S * ID_B) : 0;
  const memPerWorker = memB / W;

  // 5. Dashboard read
  const dashRows = 60 * kEff;
  const rawRows = finite((3600 * e * hPct) / 100);

  const metrics: Metric[] = [];

  // Database writes
  if (isClick) {
    metrics.push(
      dbW > DB_CAP
        ? {
            label: 'Database writes',
            value: `${fmtInt(dbW)}/s needed · max 5,000/s (saturated, +${fmtInt((dbW - DB_CAP) * 60)} queued per minute)`,
            tone: 'bad',
            hint: 'one UPDATE per click event',
          }
        : { label: 'Database writes', value: `${fmtRate(dbW)}/s of 5,000/s`, tone: toneOf(dbUtil), hint: 'one UPDATE per click event' },
    );
  } else {
    metrics.push({
      label: 'Database writes',
      value: `${fmtRate(dbW)}/s (${fmtInt(rowsMin)} rows/min) of 5,000/s`,
      tone: toneOf(dbUtil),
      hint: 'one row per ad (or sub-key) per minute',
    });
  }

  // Hottest row
  if (isClick) {
    metrics.push(
      hotRow > ROW_CAP
        ? {
            label: 'Hottest row',
            value: `${fmtRate(hotRow)}/s on one row · max 1,000/s (hot row locked, saturated, +${fmtInt(rowQueueMin)} waiting per minute)`,
            tone: 'bad',
          }
        : {
            label: 'Hottest row',
            value: `${fmtRate(hotRow)}/s of 1,000/s · ${kEff} ${kEff === 1 ? 'row' : 'rows'} for ad 42`,
            tone: toneOf(rowUtil),
          },
    );
  } else {
    metrics.push({
      label: 'Hottest row',
      value: `${kEff} ${kEff === 1 ? 'row' : 'rows'} for ad 42, written once a minute`,
      tone: 'ok',
    });
  }

  // Busiest worker
  if (isClick) {
    metrics.push({ label: 'Busiest worker', value: 'not used: app servers UPDATE the database directly', tone: 'neutral' });
  } else {
    const hint = `${fmtRate(hotPart)}/s of ad 42 on ${spread} ${spread === 1 ? 'worker' : 'workers'} + ${fmtRate(evenPart)}/s of the other ads; a worker without ad 42 carries ${fmtRate(other)}/s`;
    metrics.push(
      busy > WORKER_CAP
        ? {
            label: 'Busiest worker',
            value: `${fmtRate(busy)}/s · max 1,000/s (saturated, +${fmtInt(backlogMin)} behind per minute)`,
            tone: 'bad',
            hint,
          }
        : { label: 'Busiest worker', value: `${fmtRate(busy)}/s of 1,000/s`, tone: toneOf(wUtil), hint },
    );
  }

  // Counted twice
  if (s === 'dedupe') {
    metrics.push({
      label: 'Counted twice',
      value: `0 · seen ids ${fmtMB(memB)} (${fmtMB(memPerWorker)} per worker, 10 min)`,
      tone: memB > 250e6 ? 'warn' : 'ok',
    });
  } else {
    metrics.push({
      label: 'Counted twice',
      value: `+${fmtInt(dupMin)}/min (2% of events) · ${fmtUsd(overBilledMin)}/min over-billed`,
      tone: 'bad',
    });
  }

  // Dashboard read
  metrics.push({
    label: 'Dashboard read',
    value: `${fmtInt(dashRows)} rows for ad 42's last hour`,
    tone: dashRows <= 240 ? 'ok' : 'warn',
    hint: `a GROUP BY over raw clicks would scan ${fmtInt(rawRows)}`,
  });

  // Events
  const events: string[] = [];
  const eTxt = fmtInt(e);
  if (isClick) {
    events.push(
      `Every click event is its own UPDATE: ${eTxt}/s of the database's 5,000 writes/s, and each one holds its row's lock about 1 ms (F18).`,
    );
    if (hotRow > ROW_CAP) {
      events.push(
        `Ad 42 gets ${hPct}% of ${eTxt}/s = ${fmtRate(hotRow)}/s on each of its ${k} ${k === 1 ? 'row' : 'rows'}. One row takes at most 1,000 updates/s, because each holds the lock about 1 ms, so ${fmtRate(hotRow - ROW_CAP)}/s join the lock queue: ${fmtInt(rowQueueMin)} more waiting every minute, and those clicks' requests wait too.`,
      );
    }
    if (dbW > DB_CAP) {
      events.push(
        `${eTxt} single-row writes/s is more than the database's 5,000/s: every write queues, not only ad 42's. Splitting rows doesn't help here; writing fewer rows does (pre-aggregate).`,
      );
    }
    if (k > 1 && hPct > 0) {
      events.push(
        `Ad 42's count is split over ${k} rows picked at random, so each row takes ${fmtRate(hotRow)}/s; reading its total means adding ${k} rows.`,
      );
    }
    events.push('UPDATE per click has no dedupe step: every retried, re-delivered or double-clicked event adds 1 again.');
  } else {
    events.push(
      `Each worker counts clicks in a hash map per (ad, minute) and writes one row per key when the minute ends: ${fmtInt(rowsMin)} rows a minute = ${fmtRate(dbW)}/s instead of ${eTxt}/s. Dashboards are up to 60 s behind.`,
    );
    if (busy > WORKER_CAP && spread < W) {
      events.push(
        `All of ad 42's ${hPct}% lands on ${spread} ${spread === 1 ? 'worker' : 'workers'}: the busiest gets ${fmtRate(hotPart)}/s of ad 42 plus ${fmtRate(evenPart)}/s of the other ads = ${fmtRate(busy)}/s, over its 1,000/s, and falls ${fmtInt(backlogMin)} events further behind every minute while workers without ad 42 carry ${fmtRate(other)}/s.`,
      );
    } else if (busy > WORKER_CAP) {
      events.push(
        `Load is already even, ${eTxt} ÷ 8 = ${fmtRate(busy)}/s per worker, so salting can't help: 8 workers × 1,000/s = 8,000/s in total. Add workers.`,
      );
    }
    if (k > 1 && hPct > 0) {
      events.push(
        `Ad 42 is salted into ${k} sub-keys (42#0 … 42#${k - 1}) on ${spread} workers; each writes its own partial count, and the dashboard adds ${k} rows per minute back up.`,
      );
    }
    if (k === 16) {
      events.push(
        'There are only 8 workers, so 16 sub-keys land 2 per worker: they spread no further than 8 would, and every read adds 16 rows instead of 8.',
      );
    }
  }
  if (hPct === 0 && k > 1) {
    events.push('No ad is hot, so there is nothing to split: salting would only add rows to read.');
  }
  if (s !== 'dedupe') {
    events.push(
      `2% of events repeat a click id (app retries, at-least-once re-delivery, double-clicks on one ad view): ${fmtInt(dupMin)} clicks a minute are counted twice, ${fmtUsd(overBilledMin)} a minute over-billed at $0.10 a click.`,
    );
  } else {
    events.push(
      `Each worker remembers the click ids of the last 10 minutes: ${eTxt} × 600 = ${fmtInt(e * WINDOW_S)} ids × 40 B = ${fmtMB(memB)} (${fmtMB(memPerWorker)} per worker). Repeats inside the window are dropped; one arriving later would be counted and left for the nightly recount.`,
    );
    if (memB > 250e6) {
      events.push(
        `The seen-id set grows with rate × window: ${fmtMB(memB)} now. A longer window would catch later repeats but cost proportionally more memory.`,
      );
    }
  }
  if (hPct > 0) {
    events.push(
      `The dashboard reads ${fmtInt(dashRows)} summary rows for ad 42's last hour, instead of grouping ${fmtInt(rawRows)} raw clicks.`,
    );
  }

  return {
    e, s, hPct, k, kEff, dbW, dbUtil, rowsMin, hotRow, rowUtil, rowQueueMin, spread, hotPart, evenPart, busy, other,
    wUtil, backlogMin, workerLoads, workerTags, dupMin, overBilledMin, memB, memPerWorker, dashRows, rawRows, metrics, events,
  };
}
