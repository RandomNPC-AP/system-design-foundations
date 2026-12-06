export type Model = 'relational' | 'keyValue' | 'document' | 'wideColumn' | 'graph';
export type Query = 'post' | 'profile' | 'fof' | 'city';
export type Tone = 'neutral' | 'ok' | 'warn' | 'bad';
export type Fit = 'good' | 'okay' | 'poor';

export interface SimInput {
  model: Model;
  query: Query;
  /** Items per user (N): posts per user and friends per user. */
  items: number;
  /** Users (n), one of USER_OPTIONS. */
  users: number;
}

export const MODELS: Model[] = ['relational', 'keyValue', 'document', 'wideColumn', 'graph'];
export const QUERIES: Query[] = ['post', 'profile', 'fof', 'city'];

export const MODEL_LABEL: Record<Model, string> = {
  relational: 'Relational',
  keyValue: 'Key-value',
  document: 'Document',
  wideColumn: 'Wide-column',
  graph: 'Graph',
};

export const QUERY_LABEL: Record<Query, string> = {
  post: 'Open post by id',
  profile: 'Profile + latest posts',
  fof: 'Friends of friends',
  city: 'Filter by city',
};

export const USER_OPTIONS: { value: number; label: string }[] = [
  { value: 1_000, label: '1k' },
  { value: 100_000, label: '100k' },
  { value: 10_000_000, label: '10M' },
];

/** Indicative toy constants (see the chapter's Play tab). */
export const PROFILE_KB = 1;
export const POST_KB = 1;
export const ID_KB = 0.1;
export const PAGE = 10;
export const SCAN_PAGE = 1000;
export const RECORD_LIMIT_KB = 400;
export const GOOD_TOUCHED = 1000;
export const GOOD_DATA_KB = 100;
export const POOR_TOUCHED = 1_000_000;
export const POOR_DATA_KB = 10_000;
export const POOR_RT = 3;
export const CEILING_KB = 1_000_000_000;

export const WRITES_PER_POST: Record<Model, number> = {
  relational: 1,
  keyValue: 2,
  document: 1,
  wideColumn: 2,
  graph: 2,
};

export interface Metric {
  label: string;
  value: string;
  tone: Tone;
}

export interface SimResult {
  n: number;
  N: number;
  L: number;
  docKB: number;
  kvUserKB: number;
  links: number;
  rt: number;
  touched: number;
  dataKB: number;
  dataLabel: string;
  saturated: boolean;
  writes: number;
  maxRecordKB: number;
  unsupported: boolean;
  fit: Fit;
  metrics: Metric[];
  events: string[];
}

function finite(x: number, fallback = CEILING_KB): number {
  return Number.isFinite(x) ? x : fallback;
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, finite(x, lo)));
}

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

export function fmtInt(x: number): string {
  return Math.round(finite(x)).toLocaleString('en-US');
}

function trim(x: number, digits: number): string {
  const s = x.toFixed(digits);
  return s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s;
}

/** Below 1,000 KB: KB (1 decimal). Below 1,000,000 KB: MB (2 decimals). Else GB (2 decimals). Decimal units. */
export function fmtData(kb: number, saturated = false): string {
  if (saturated) return '>1 TB (saturated)';
  const v = finite(kb);
  if (v < 1000) return `${trim(v, 1)} KB`;
  if (v < 1_000_000) return `${trim(v / 1000, 2)} MB`;
  return `${trim(v / 1_000_000, 2)} GB`;
}

interface Cost {
  rt: number;
  touched: number;
  dataKB: number;
}

function cost(model: Model, query: Query, n: number, N: number, L: number, docKB: number, kvUserKB: number, links: number): Cost {
  switch (model) {
    case 'relational':
      if (query === 'post') return { rt: 1, touched: 1, dataKB: 1 };
      if (query === 'profile') return { rt: 1, touched: 1 + L, dataKB: 1 + L };
      if (query === 'fof') return { rt: 1, touched: links, dataKB: ID_KB * links };
      return { rt: 1, touched: n, dataKB: n };
    case 'keyValue':
      if (query === 'post') return { rt: 1, touched: 1, dataKB: 1 };
      if (query === 'profile') return { rt: 2, touched: 1 + L, dataKB: kvUserKB + L };
      if (query === 'fof') return { rt: 2, touched: 1 + N, dataKB: (1 + N) * kvUserKB };
      return { rt: Math.max(1, Math.ceil(n / SCAN_PAGE)), touched: n, dataKB: n * kvUserKB };
    case 'document':
      if (query === 'post' || query === 'profile') return { rt: 1, touched: 1, dataKB: docKB };
      if (query === 'fof') return { rt: 2, touched: 1 + N, dataKB: (1 + N) * docKB };
      return { rt: 1, touched: n, dataKB: n * docKB };
    case 'wideColumn':
      if (query === 'post') return { rt: 1, touched: 1, dataKB: 1 };
      if (query === 'profile') return { rt: 1, touched: 1 + L, dataKB: 1 + L };
      if (query === 'fof') return { rt: 2, touched: links, dataKB: ID_KB * links };
      return { rt: 1, touched: n, dataKB: n };
    case 'graph':
      if (query === 'post') return { rt: 1, touched: 1, dataKB: 1 };
      if (query === 'profile') return { rt: 1, touched: 1 + 2 * N, dataKB: 1 + (POST_KB + ID_KB) * N };
      if (query === 'fof') return { rt: 1, touched: 1 + links, dataKB: 1 + ID_KB * links };
      return { rt: 1, touched: n, dataKB: n };
  }
}

export function simulate(input: SimInput): SimResult {
  const n = clamp(Math.round(input.users), 1_000, 10_000_000);
  const N = clamp(Math.round(input.items), 2, 500);
  const L = Math.min(PAGE, N);
  const docKB = round1(PROFILE_KB + N * POST_KB + N * ID_KB);
  const kvUserKB = round1(PROFILE_KB + 2 * N * ID_KB);
  const links = N + N * N;
  const { model, query } = input;

  const c = cost(model, query, n, N, L, docKB, kvUserKB, links);
  const rt = clamp(c.rt, 1, 10_000);
  const touched = clamp(Math.round(c.touched), 1, 10_000_000);
  const rawKB = finite(c.dataKB, CEILING_KB);
  const saturated = rawKB >= CEILING_KB;
  const dataKB = Math.min(round1(rawKB), CEILING_KB);
  const dataLabel = fmtData(dataKB, saturated);
  const writes = WRITES_PER_POST[model];
  const maxRecordKB = model === 'document' ? docKB : model === 'keyValue' ? kvUserKB : 1;

  const unsupported = query === 'city' && (model === 'keyValue' || model === 'wideColumn');
  const poor =
    unsupported || rt >= POOR_RT || touched > POOR_TOUCHED || dataKB > POOR_DATA_KB || maxRecordKB > RECORD_LIMIT_KB;
  const good = !poor && rt === 1 && touched <= GOOD_TOUCHED && dataKB <= GOOD_DATA_KB;
  const fit: Fit = poor ? 'poor' : good ? 'good' : 'okay';

  const rtTone: Tone = rt === 1 ? 'ok' : rt === 2 ? 'warn' : 'bad';
  const touchedTone: Tone = touched <= GOOD_TOUCHED ? 'ok' : touched <= POOR_TOUCHED ? 'warn' : 'bad';
  const dataTone: Tone = dataKB <= GOOD_DATA_KB ? 'ok' : dataKB <= POOR_DATA_KB ? 'warn' : 'bad';
  const fitTone: Tone = fit === 'good' ? 'ok' : fit === 'okay' ? 'warn' : 'bad';

  const metrics: Metric[] = [
    { label: 'Round trips per request', value: fmtInt(rt), tone: rtTone },
    { label: 'Records touched', value: fmtInt(touched), tone: touchedTone },
    { label: 'Data read (indicative)', value: dataLabel, tone: dataTone },
    { label: 'Writes per new post', value: fmtInt(writes), tone: 'neutral' },
    { label: 'Fit', value: fit, tone: fitTone },
  ];

  const events: string[] = [];
  const nn = fmtInt(n);
  if (query === 'city') {
    if (model === 'keyValue') {
      events.push(
        `A key-value store can only get by key, and city isn't a key. Your app reads all ${nn} user values, 1,000 per round trip: ${fmtInt(rt)} round trips.`,
      );
    } else if (model === 'wideColumn') {
      events.push(
        "Wide-column tables are read by partition key. Filtering on city means scanning every partition (Cassandra's ALLOW FILTERING) or building a new table keyed by city.",
      );
    } else {
      events.push(
        `No index on city, so the database checks all ${nn} records in one query. This model lets you add an index on city when the question becomes regular (F04).`,
      );
    }
    if (model === 'document') {
      events.push(`Each of the ${nn} documents carries ${N} embedded posts, so the scan reads ${dataLabel} instead of ${fmtData(n)}.`);
    }
  }
  if (model === 'document' && maxRecordKB > RECORD_LIMIT_KB) {
    events.push(
      `Each user document embeds all ${N} posts: ${trim(docKB, 1)} KB, over the 400 KB per-record ceiling (indicative). Store posts in their own collection and keep only the latest 10 embedded.`,
    );
  }
  if (model === 'document' && (query === 'post' || query === 'profile') && docKB > GOOD_DATA_KB) {
    events.push(`To show ${query === 'post' ? '1 post' : `${L} posts`} the database loads the author's whole ${trim(docKB, 1)} KB document.`);
  }
  if (model === 'keyValue' && query === 'profile') {
    events.push(`Round 1 gets the user value with its post id list; round 2 batch-gets ${L} posts. The join happens in your app.`);
  }
  if (query === 'fof' && (model === 'keyValue' || model === 'document' || model === 'wideColumn')) {
    events.push(`Round 1 reads your ${N} friend ids; round 2 reads each friend's list. Your app merges ${fmtInt(N * N)} entries and removes duplicates.`);
  }
  if (model === 'document' && query === 'fof') {
    events.push(`Each friend's document also carries their ${N} embedded posts, so you load ${dataLabel} to collect ${fmtInt(N * N)} ids.`);
  }
  if (model === 'graph' && query === 'profile' && N > PAGE) {
    events.push(`POSTED edges have no order: the graph reads all ${N} posts to sort them and keep ${L}.`);
  }
  if (query === 'fof' && (touched > POOR_TOUCHED || dataKB > POOR_DATA_KB)) {
    events.push(`Friends of friends grows as N²: ${N} friends × ${N} each = ${fmtInt(N * N)} links to read.`);
  }
  if (model === 'wideColumn') {
    events.push('Each new post is written twice, to user_page and posts_by_id: that\'s denormalisation.');
  } else if (model === 'keyValue') {
    events.push('Each new post = put the post + rewrite the user value to add its id.');
  } else if (model === 'graph') {
    events.push('Each new post creates a Post node and a POSTED edge.');
  }
  if (saturated) events.push('Data read is above 1 TB: shown as saturated.');
  if (fit === 'poor' && !events.some((e) => !e.startsWith('Each new post'))) {
    events.push('Poor fit: this request exceeds a round-trip, record or data threshold.');
  }

  return { n, N, L, docKB, kvUserKB, links, rt, touched, dataKB, dataLabel, saturated, writes, maxRecordKB, unsupported, fit, metrics, events };
}
