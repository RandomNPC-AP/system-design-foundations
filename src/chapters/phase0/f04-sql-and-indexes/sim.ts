export type IndexOpt = 'none' | 'dept' | 'deptYear' | 'emailDept';
export type MatchOpt = 'one' | 'p01' | 'p1' | 'p5' | 'p20';
export type Tone = 'neutral' | 'ok' | 'warn' | 'bad';
export type Plan = 'Seq Scan' | 'Index Scan';

export interface SimInput {
  rows: number;
  index: IndexOpt;
  match: MatchOpt;
  extra: number;
}

export const ROW_OPTIONS: { value: number; label: string }[] = [
  { value: 1_000, label: '1k' },
  { value: 10_000, label: '10k' },
  { value: 100_000, label: '100k' },
  { value: 1_000_000, label: '1M' },
  { value: 10_000_000, label: '10M' },
];

export const INDEX_LABEL: Record<IndexOpt, string> = {
  none: 'None',
  dept: '(dept)',
  deptYear: '(dept, year)',
  emailDept: '(email, dept)',
};

export const MATCH_LABEL: Record<MatchOpt, string> = {
  one: '1 row',
  p01: '0.1%',
  p1: '1%',
  p5: '5%',
  p20: '20%',
};

const MATCH_PCT: Record<MatchOpt, number> = { one: 0, p01: 0.1, p1: 1, p5: 5, p20: 20 };

/** Indicative toy constants (see the chapter's Play tab). */
export const SCAN_US = 0.1;
export const RANDOM_US = 1;
export const ROW_US = 1;
export const YEAR_SPLIT = 4;
export const CEILING_MS = 10000;

export interface Metric {
  label: string;
  value: string;
  tone: Tone;
}

export interface SimResult {
  n: number;
  depth: number;
  m: number;
  lead: number;
  fetched: number;
  usable: boolean;
  plan: Plan;
  examined: number;
  queryUs: number;
  queryLabel: string;
  scanUs: number;
  scanLabel: string;
  /** Finite placeholder (0) when !usable; never display it then. */
  indexUs: number;
  indexLabel: string;
  scanBar: number; // 0..1
  indexBar: number; // 0..1
  examinedCells: number;
  returnedCells: number;
  writesPerInsert: number;
  insertUs: number;
  insertLabel: string;
  indexCount: number;
  explain: string;
  metrics: Metric[];
  saturated: boolean;
  events: string[];
}

function finite(x: number, fallback = CEILING_MS * 1000): number {
  return Number.isFinite(x) ? x : fallback;
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, finite(x, lo)));
}

export function fmtInt(x: number): string {
  return Math.round(finite(x)).toLocaleString('en-US');
}

function trim(x: number, digits: number): string {
  return x.toFixed(digits).replace(/\.?0+$/, '');
}

/** Below 1,000 us show whole us, else ms with up to 2 decimals (trailing zeros trimmed). */
export function fmtTime(us: number): string {
  const v = finite(us);
  if (v < 1000) return `${Math.round(v)} µs`;
  return `${trim(v / 1000, 2)} ms`;
}

function fmtPct(p: number): string {
  return `${trim(finite(p, 0), 6)}%`;
}

export function simulate(input: SimInput): SimResult {
  const n = clamp(Math.round(input.rows), 1, 10_000_000);
  const depth = n >= 2 ? Math.ceil(Math.log2(n)) : 1;
  const p = input.match === 'one' ? 0 : clamp(MATCH_PCT[input.match] / 100, 0, 1);
  const m = input.match === 'one' ? 1 : clamp(Math.round(n * p), 1, n);
  const lead = Math.min(n, YEAR_SPLIT * m);
  const extra = clamp(Math.round(input.extra), 0, 5);

  const usable = input.index === 'dept' || input.index === 'deptYear';
  const fetched = input.index === 'deptYear' ? m : input.index === 'dept' ? lead : 0;

  const scanUs = finite(n * SCAN_US);
  const indexUs = usable ? finite((depth + fetched) * RANDOM_US) : 0;
  const plan: Plan = usable && indexUs < scanUs ? 'Index Scan' : 'Seq Scan';
  const examined = plan === 'Index Scan' ? depth + fetched : n;
  const queryUs = plan === 'Index Scan' ? indexUs : scanUs;
  const queryMs = Math.min(finite(queryUs / 1000), CEILING_MS);
  const saturated = queryMs >= CEILING_MS;

  const indexCount = extra + (input.index !== 'none' ? 1 : 0);
  const writesPerInsert = 1 + indexCount;
  const insertUs = finite(ROW_US + indexCount * (depth + 1) * RANDOM_US);
  const selectivityPct = (100 * m) / Math.max(n, 1);

  const barDen = Math.max(scanUs, usable ? indexUs : 0, 1);
  const scanBar = clamp(scanUs / barDen, 0, 1);
  const indexBar = usable ? clamp(indexUs / barDen, 0, 1) : 0;

  const examinedCells = plan === 'Seq Scan' ? 100 : clamp(Math.ceil((100 * fetched) / n), 1, 100);
  const returnedCells = clamp(Math.ceil((100 * m) / n), 1, 100);

  const queryLabel = saturated ? '>10 s (saturated)' : fmtTime(queryUs);
  const insertLabel = fmtTime(insertUs);
  const scanLabel = fmtTime(scanUs);
  const indexLabel = usable ? fmtTime(indexUs) : '';

  let explain: string;
  if (plan === 'Seq Scan') {
    explain = `Seq Scan on students  Filter: (dept = 'CS' AND year = 2)  rows examined=${fmtInt(n)}`;
  } else if (input.index === 'deptYear') {
    explain = `Index Scan using students_dept_year_idx on students  rows examined=${fmtInt(depth + m)}`;
  } else {
    explain = `Index Scan using students_dept_idx on students  Filter: (year = 2)  rows removed by filter=${fmtInt(lead - m)}`;
  }

  const rowsTone: Tone = examined <= n / 100 ? 'ok' : 'warn';
  const queryTone: Tone = queryUs < 1000 ? 'ok' : queryUs < 100_000 ? 'warn' : 'bad';
  const writeTone: Tone = writesPerInsert <= 2 ? 'ok' : writesPerInsert <= 4 ? 'warn' : 'bad';

  const metrics: Metric[] = [
    { label: 'Plan', value: plan === 'Seq Scan' ? 'Seq Scan' : `Index Scan via ${INDEX_LABEL[input.index]}`, tone: 'neutral' },
    { label: 'Rows examined', value: `${fmtInt(examined)} (of ${fmtInt(n)} in table)`, tone: rowsTone },
    { label: 'Query time (indicative)', value: queryLabel, tone: queryTone },
    { label: 'Rows returned', value: `${fmtInt(m)} of ${fmtInt(n)} (${fmtPct(selectivityPct)})`, tone: 'neutral' },
    { label: 'Writes per INSERT', value: fmtInt(writesPerInsert), tone: writeTone },
    { label: 'INSERT time (indicative)', value: insertLabel, tone: 'neutral' },
  ];

  const events: string[] = [];
  if (input.index === 'none') {
    events.push(`No index on dept, so the database reads all ${fmtInt(n)} rows and checks each one.`);
  }
  if (input.index === 'emailDept') {
    events.push(
      "Index (email, dept) is sorted by email first. Your query has no email, so it can't jump to dept = 'CS' (leftmost-prefix rule): full scan.",
    );
  }
  if (plan === 'Index Scan') {
    events.push(`Index lookup: ${depth} comparisons (ceil(log2 ${fmtInt(n)})) to find the first match, then ${fmtInt(fetched)} rows fetched.`);
    if (input.index === 'dept') {
      events.push(
        `The dept index fetched ${fmtInt(lead)} CS rows, then threw away ${fmtInt(lead - m)} from other years. A (dept, year) index would fetch only ${fmtInt(m)}.`,
      );
    }
  }
  if (usable && plan === 'Seq Scan') {
    events.push(
      `Index would cost ${depth} + ${fmtInt(fetched)} = ${fmtInt(depth + fetched)} looks at 1 µs (${indexLabel}); a scan reads ${fmtInt(n)} rows at 0.1 µs (${scanLabel}). ${Math.round((100 * fetched) / n)}% of the table must be fetched, so the scan is cheaper.`,
    );
    if (n <= 10_000) {
      events.push(`The table is small: reading all ${fmtInt(n)} rows costs only ${scanLabel}.`);
    }
  }
  if (indexCount >= 3) {
    events.push(`Each INSERT writes the row plus ${indexCount} index entries = ${writesPerInsert} writes.`);
  }
  if (saturated) events.push('Saturated: shown as >10 s.');

  return {
    n, depth, m, lead, fetched, usable, plan, examined, queryUs, queryLabel,
    scanUs, scanLabel, indexUs, indexLabel, scanBar, indexBar, examinedCells, returnedCells,
    writesPerInsert, insertUs, insertLabel, indexCount, explain, metrics, saturated, events,
  };
}
