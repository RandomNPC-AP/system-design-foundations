export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';
export type Storage = 'row' | 'col' | 'comp';
export type Dates = 'all' | 'monthNo' | 'monthPart' | 'dayPart';

export interface SimInput {
  storage: Storage;
  cols: number; // k, 1 to 20
  dates: Dates;
  workers: number; // one of WORKERS
}

export interface Metric {
  label: string;
  value: string;
  tone: Tone;
  hint?: string;
}

export interface SimResult {
  storage: Storage;
  k: number;
  dates: Dates;
  w: number;
  rowsRead: number;
  rowsNeed: number;
  bytesPerRow: number;
  bytes: number;
  fewer: number;
  scanS: number;
  cost: number | null;
  per1000: number | null;
  waited: number;
  evicted: number;
  saturationLabel: string | null;
  metrics: Metric[];
  events: string[];
}

// All constants are indicative toy numbers.
export const ROWS = 100_000_000;
export const DAYS = 360;
export const COLS = 20;
export const RAW_B = 10;
export const COMP_B = 2;
export const ROW_B = COLS * RAW_B;
export const TABLE_B = ROWS * ROW_B;
export const MBPS = 400_000_000;
export const PRICE_TB = 5;
export const CACHE_B = 16_000_000_000;
export const CHECKOUTS = 30;
export const WORKERS = [1, 4, 16, 64] as const;

export const DEFAULTS: SimInput = { storage: 'col', cols: 2, dates: 'all', workers: 16 };

const STORAGES: readonly Storage[] = ['row', 'col', 'comp'];
const DATES: readonly Dates[] = ['all', 'monthNo', 'monthPart', 'dayPart'];

export const STORAGE_NAMES: Record<Storage, string> = {
  row: 'Row store (production DB)',
  col: 'Column store',
  comp: 'Column store + compression',
};
export const DATES_NAMES: Record<Dates, string> = {
  all: 'All 12 months',
  monthNo: 'Last month, not partitioned',
  monthPart: 'Last month, partitioned',
  dayPart: 'Last day, partitioned',
};

const READ_SHARE: Record<Dates, number> = { all: 1, monthNo: 1, monthPart: 1 / 12, dayPart: 1 / 360 };
const NEED_SHARE: Record<Dates, number> = { all: 1, monthNo: 1 / 12, monthPart: 1 / 12, dayPart: 1 / 360 };

function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, finite(n, lo)));
}

export const fmtInt = (n: number): string => Math.round(finite(n)).toLocaleString('en-US');

/** Decimal bytes with 3 significant figures: 20.0 GB, 2.00 GB, 33.3 MB, 556 KB. */
export function fmtBytes(b: number): string {
  const v = Math.max(0, finite(b));
  const units: [number, string][] = [
    [1e12, 'TB'],
    [1e9, 'GB'],
    [1e6, 'MB'],
    [1e3, 'KB'],
    [1, 'B'],
  ];
  for (let i = 0; i < units.length; i++) {
    const [size, name] = units[i];
    if (v >= size || i === units.length - 1) {
      const scaled = v / size;
      if (Number(scaled.toPrecision(3)) >= 1000 && i > 0) {
        const [bigSize, bigName] = units[i - 1];
        return `${(v / bigSize).toPrecision(3)} ${bigName}`;
      }
      return `${i === units.length - 1 ? String(Math.round(scaled)) : scaled.toPrecision(3)} ${name}`;
    }
  }
  return '0 B';
}

/** Time: x.x s when >= 1 s, x.x ms when >= 1 ms, else n µs. */
export function fmtTime(sec: number): string {
  const s = Math.max(0, finite(sec));
  if (s >= 1 || Number((s * 1000).toFixed(1)) >= 1000) return `${s.toFixed(1)} s`;
  if (s >= 0.001) return `${(s * 1000).toFixed(1)} ms`;
  return `${Math.round(s * 1e6).toLocaleString('en-US')} µs`;
}

/** Cost: 2 decimals when >= $0.01, otherwise 2 significant figures. */
export function fmtCost(c: number): string {
  const v = Math.max(0, finite(c));
  if (v >= 0.01 || v === 0) return `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const decimals = Math.min(12, -Math.floor(Math.log10(v)) + 1);
  return `$${v.toFixed(decimals)}`;
}

const bytesTone = (b: number): Tone => (b <= 1e9 ? 'ok' : b <= 1e10 ? 'warn' : 'bad');
const timeTone = (s: number): Tone => (s <= 1 ? 'ok' : s <= 10 ? 'warn' : 'bad');

export function simulate(raw: SimInput): SimResult {
  const storage: Storage = STORAGES.includes(raw.storage) ? raw.storage : 'col';
  const k = clamp(Math.round(finite(raw.cols, 2)), 1, COLS);
  const dates: Dates = DATES.includes(raw.dates) ? raw.dates : 'all';
  const w = storage === 'row' ? 1 : (WORKERS as readonly number[]).includes(raw.workers) ? raw.workers : 16;

  // 1. Rows
  const rowsRead = finite(ROWS * READ_SHARE[dates]);
  const rowsNeed = finite(ROWS * NEED_SHARE[dates]);

  // 2. Bytes
  const bytesPerRow = storage === 'row' ? ROW_B : storage === 'col' ? k * RAW_B : k * COMP_B;
  const bytes = finite(rowsRead * bytesPerRow, 1);
  const fewer = finite(TABLE_B / Math.max(bytes, 1), 1);

  // 3. Time and cost
  const scanS = finite(bytes / (w * MBPS));
  const cost = storage === 'row' ? null : finite((bytes / 1e12) * PRICE_TB);
  const per1000 = cost === null ? null : finite(cost * 1000);

  // 4. Production DB impact (row store only)
  const waited = storage === 'row' ? Math.round(finite(scanS * CHECKOUTS)) : 0;
  const evicted = storage === 'row' ? Math.min(bytes, CACHE_B) : 0;

  const bytesTxt = fmtBytes(bytes);
  const timeTxt = fmtTime(scanS);
  const rowsReadTxt = fmtInt(rowsRead);
  const rowsNeedTxt = fmtInt(rowsNeed);
  const saturationLabel =
    storage === 'row'
      ? `saturated for ${timeTxt} · ~${fmtInt(waited)} checkouts waited · ${fmtBytes(evicted)} of 16 GB cache evicted`
      : null;
  const costTxt = cost === null ? '' : fmtCost(cost);
  const per1000Txt = per1000 === null ? '' : fmtCost(per1000);

  const metrics: Metric[] = [
    {
      label: 'Bytes scanned',
      value: bytesTxt,
      tone: bytesTone(bytes),
      hint: `${rowsReadTxt} rows × ${fmtInt(bytesPerRow)} B per row`,
    },
    {
      label: 'Rows read · needed',
      value: `${rowsReadTxt} read · ${rowsNeedTxt} needed`,
      tone: Math.round(rowsRead) === Math.round(rowsNeed) ? 'ok' : 'warn',
    },
    {
      label: 'Scan time',
      value: timeTxt,
      tone: timeTone(scanS),
      hint: `${bytesTxt} ÷ (${w} × 400 MB/s)`,
    },
    {
      label: 'Cost (indicative, $5/TB)',
      value: cost === null ? 'not billed per byte: runs on the production DB' : `${costTxt} per query · ${per1000Txt} per 1,000 runs`,
      tone: per1000 !== null && per1000 < 1 ? 'ok' : 'neutral',
    },
    {
      label: 'Production DB',
      value: saturationLabel ?? 'untouched',
      tone: saturationLabel === null ? 'ok' : 'bad',
    },
    {
      label: 'vs a full row-store scan',
      value: `${fmtInt(fewer)}× fewer bytes`,
      tone: fewer >= 10 ? 'ok' : 'neutral',
    },
  ];

  const events: string[] = [];
  const perValue = storage === 'comp' ? COMP_B : RAW_B;
  if (storage === 'row') {
    events.push(
      `The production database stores each order as one 200 B row, so a query that needs ${k} column${k === 1 ? '' : 's'} still reads all 20: ${bytesTxt}.`,
    );
    events.push(
      `One machine reads 400 MB/s, so the scan keeps its disk busy for ${timeTxt}. Checkout shares that disk: about ${fmtInt(waited)} checkouts (30/s) waited behind the report.`,
    );
    if (bytes >= CACHE_B) {
      events.push(
        `The scan pushed ${bytesTxt} through a 16 GB cache: every hot page checkout needed was evicted, and the next checkouts must re-read them from disk.`,
      );
    } else {
      events.push(`${fmtBytes(evicted)} of the 16 GB cache was replaced by report pages that checkout will never ask for.`);
    }
  } else {
    events.push(
      `A column store keeps each column in its own file: ${k} of 20 columns = ${fmtInt(k * perValue)} B per row instead of 200 B.`,
    );
    if (k === 20) {
      events.push(
        `All 20 columns are read, so the column store reads as many raw bytes as a row store. Name only the columns you need; SELECT * costs ${per1000Txt} per 1,000 runs.`,
      );
    }
    if (storage === 'comp') {
      events.push(
        'Compressed columns average 2 B per value instead of 10 B (5×, indicative): dictionary codes and run-length counts replace repeated values.',
      );
    }
  }
  if (dates === 'monthNo') {
    events.push(
      `The query wants 1 month, but the table isn't split by date: all 12 months (${rowsReadTxt} rows) are read and 11 of every 12 rows are thrown away.`,
    );
  } else if (dates === 'monthPart' || dates === 'dayPart') {
    events.push(
      `Partition pruning: only ${dates === 'monthPart' ? 30 : 1} of 360 daily partitions are opened (${rowsReadTxt} rows); the others are never read.`,
    );
  }
  if (storage !== 'row') {
    events.push(
      `${w} worker${w === 1 ? '' : 's'} × 400 MB/s = ${Number((w * 0.4).toFixed(1))} GB/s, so ${bytesTxt} takes ${timeTxt}. Workers change the time, not the bytes billed.`,
    );
    events.push(`Billed by bytes scanned: ${bytesTxt} × $5 per TB = ${costTxt}; 1,000 runs cost ${per1000Txt}.`);
    events.push('The warehouse reads last night\'s copy, so the production database does no work, and the answer is up to a day old.');
    if (w === 1 && scanS > 1) {
      events.push(`One worker at 400 MB/s needs ${timeTxt}; 16 workers would take ${fmtTime(scanS / 16)}, for the same ${costTxt}.`);
    }
  }

  return {
    storage, k, dates, w, rowsRead, rowsNeed, bytesPerRow, bytes, fewer, scanS, cost, per1000,
    waited, evicted, saturationLabel, metrics, events,
  };
}
