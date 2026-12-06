export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';
export type Engine = 'btree' | 'lsm';

export interface SimInput {
  engine: Engine;
  writesPct: number; // 0-100, step 10
  keys: number; // one of KEYS
  bloom: boolean; // LSM only
}

export interface Metric {
  label: string;
  value: string;
  tone: Tone;
  hint?: string;
}

export interface SimResult {
  engine: Engine;
  w: number;
  n: number;
  bloom: boolean;
  depth: number;
  branchPgs: number;
  branchRam: number;
  levels: number;
  files: number;
  bloomRam: number;
  ptPages: number;
  rgPages: number;
  rdPages: number;
  readUs: number;
  writeUs: number;
  seqB: number;
  randomIO: number;
  wa: number;
  t: number;
  busy: number;
  busyWrite: number;
  busyRead: number;
  maxOps: number;
  diskBps: number;
  saturated: boolean;
  metrics: Metric[];
  events: string[];
}

// All constants are indicative toy numbers.
export const ENTRY_B = 40;
export const PAGE_B = 4000;
export const BRANCH = 100;
export const RANDOM_US = 100;
export const SEQ_US_PER_B = 0.0025;
export const LOAD = 6000;
export const RANGE_SHARE = 0.5;
export const FP = 0.01;
export const KEYS = [10_000, 1_000_000, 100_000_000] as const;
export const LEVELS: Record<number, number> = { 10_000: 1, 1_000_000: 3, 100_000_000: 5 };

export const DEFAULTS: SimInput = { engine: 'btree', writesPct: 50, keys: 1_000_000, bloom: true };

function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, finite(n, lo)));
}

export const fmtInt = (n: number): string => Math.round(finite(n)).toLocaleString('en-US');
export const fmtKeys = (n: number): string => (n >= 1_000_000 ? `${n / 1_000_000}M` : `${n / 1000}k`);

const pct = (x: number): string => `${(finite(x) * 100).toFixed(1)}%`;

/** Microseconds: 2 decimals under 10 µs, else 1. */
export const fmtUs = (us: number): string => {
  const v = finite(us);
  return `${v < 10 ? v.toFixed(2) : v.toFixed(1)} µs`;
};

const sig3 = (v: number): string => String(Number(finite(v).toPrecision(3)));

/** Bytes as KB below 1 MB, else MB (decimal units, 3 significant digits). */
export const fmtBytes = (b: number): string => {
  const v = finite(b);
  return v < 1e6 ? `${sig3(v / 1e3)} KB` : `${sig3(v / 1e6)} MB`;
};

/** Disk write rate in MB/s: 2 decimals, 1 when 10 or more. */
export const fmtMBps = (bps: number): string => {
  const v = finite(bps) / 1e6;
  return `${v >= 10 ? v.toFixed(1) : v.toFixed(2)} MB/s`;
};

export function simulate(raw: SimInput): SimResult {
  const engine: Engine = raw.engine === 'lsm' ? 'lsm' : 'btree';
  const n = (KEYS as readonly number[]).includes(raw.keys) ? raw.keys : 1_000_000;
  const w = clamp(Math.round(finite(raw.writesPct) / 10) * 10, 0, 100) / 100;
  const bloom = Boolean(raw.bloom);

  // 1. Lookup path
  let depth = 1;
  while (BRANCH ** depth < n && depth < 10) depth += 1;
  let branchPgs = 0;
  for (let i = 0; i <= depth - 2; i += 1) branchPgs += BRANCH ** i;
  const branchRam = branchPgs * PAGE_B;
  const levels = LEVELS[n] ?? 3;
  const files = levels + 1;
  const bloomRam = (n * 10) / 8;

  // 2. Read cost
  const bt = engine === 'btree';
  const ptPages = bt ? 1 : bloom ? 1 + FP * (files - 1) : files;
  const rgPages = bt ? 1 : files;
  const rdPages = (1 - RANGE_SHARE) * ptPages + RANGE_SHARE * rgPages;
  const readUs = rdPages * RANDOM_US;

  // 3. Write cost
  const randomIO = bt ? 2 : 0;
  const seqB = bt ? ENTRY_B : (2 + 2 * levels) * ENTRY_B;
  const writeUs = randomIO * RANDOM_US + seqB * SEQ_US_PER_B;
  const wa = bt ? (PAGE_B + ENTRY_B) / ENTRY_B : 2 + levels;

  // 4. One disk at 6,000 ops/s
  const t = Math.max(w * writeUs + (1 - w) * readUs, 1e-9);
  const busy = finite((LOAD * t) / 1e6);
  const busyWrite = finite((LOAD * w * writeUs) / 1e6);
  const busyRead = finite((LOAD * (1 - w) * readUs) / 1e6);
  const maxOps = Math.floor(finite(1e6 / t));
  const diskBps = LOAD * w * wa * ENTRY_B;
  const saturated = busy > 1;

  const busyTxt = `${(busy * 100).toFixed(1)}%`;
  const maxTxt = fmtInt(maxOps);
  const noReads = w >= 1 ? ' (no reads in this mix)' : '';

  const avgTxt = rdPages.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
  const metrics: Metric[] = [];
  metrics.push({
    label: 'Lookup path',
    value: bt
      ? `${depth} levels · ${fmtInt(branchPgs)} pages (${fmtBytes(branchRam)}) in RAM · 1 disk read`
      : `memtable + ${files} files · ${bloom ? `filters ${fmtBytes(bloomRam)} in RAM` : 'no filters'}`,
    tone: 'neutral',
  });
  metrics.push({
    label: 'Pages read per lookup',
    value: `point ${bt ? 1 : ptPages.toFixed(2).replace(/\.00$/, '')} · range ${rgPages}${noReads}`,
    tone: rdPages <= 1.1 ? 'ok' : rdPages <= 3 ? 'warn' : 'bad',
    hint: `average ${avgTxt} ${avgTxt === '1' ? 'page' : 'pages'} = ${fmtUs(readUs)}`,
  });
  metrics.push({
    label: 'Write path',
    value: bt
      ? `2 random page I/Os + 40 B log = ${fmtUs(writeUs)}`
      : `0 random · ${fmtInt(seqB)} B sequential = ${fmtUs(writeUs)}`,
    tone: bt ? 'warn' : 'ok',
  });
  metrics.push({
    label: 'Write amplification',
    value: `${wa}× · ${fmtMBps(diskBps)} written to disk`,
    tone: wa <= 10 ? 'ok' : wa <= 50 ? 'warn' : 'bad',
    hint: w === 0 ? 'no writes in this mix: 0 MB/s' : undefined,
  });
  metrics.push({ label: 'Disk time per operation', value: fmtUs(t), tone: 'neutral', hint: 'average over the mix' });
  metrics.push({
    label: 'Disk busy at 6,000 ops/s',
    value: saturated ? `${busyTxt} needed · this disk maxes out at ${maxTxt} ops/s (saturated)` : `${busyTxt} · max ${maxTxt} ops/s`,
    tone: saturated ? 'bad' : busy > 0.7 ? 'warn' : 'ok',
  });

  const events: string[] = [];
  const updates = fmtInt(LOAD * w);
  if (bt) {
    if (saturated) {
      events.push(
        `Each update reads a 4 KB leaf and writes it back: 2 random page I/Os, 200 µs. ${updates} updates/s need ${busyTxt} of one disk, which can only do ${maxTxt} ops/s at this mix.`,
      );
    }
    if (w > 0) {
      events.push(
        `Changing 40 B rewrites a 4,000 B page plus 40 B of log: ${wa}× write amplification, ${fmtMBps(diskBps)} of disk writes for ${fmtMBps(LOAD * w * ENTRY_B)} of real changes.`,
      );
    }
    if (w < 1) {
      events.push(
        branchPgs > 1
          ? `Root and ${fmtInt(branchPgs - 1)} branch pages stay in RAM (${fmtBytes(branchRam)}), so every lookup, point or range, is 1 disk read: the leaf.`
          : `The root page stays in RAM (${fmtBytes(branchRam)}), so every lookup, point or range, is 1 disk read: the leaf.`,
      );
    }
    if (n === 100_000_000) {
      events.push('100M keys need 4 levels instead of 3, but the extra level sits in RAM: reads stay at 1 page; the RAM bill grows to 40.4 MB.');
    }
  } else {
    events.push(
      `Each write is appended to the log and the memtable, then flushed once and merged ${levels} times, all in order: ${fmtInt(seqB)} B of sequential I/O (${fmtUs(writeUs)}), no random page writes.`,
    );
    if (!bloom && w < 1) {
      events.push(
        `Without bloom filters a point lookup checks the memtable and all ${files} files, newest first, because the key lives in the oldest one: ${files} page reads.`,
      );
    }
    if (bloom) {
      events.push(
        `Bloom filters say 'definitely not here' for the ${files - 1} newer files 99% of the time: a point lookup reads 1 + 0.01 × ${files - 1} = ${ptPages.toFixed(2)} pages, using ${fmtBytes(bloomRam)} of RAM.`,
      );
    }
    if (RANGE_SHARE > 0 && w < 1) {
      events.push(
        `A range read can't use bloom filters (they answer one exact key), so it reads a page from all ${files} files: ${files} pages where a B-tree reads 1.`,
      );
    }
    if (saturated) {
      events.push(
        `Writes are cheap, but reads check up to ${files} files: ${rdPages.toFixed(2)} pages per read on average. At ${Math.round(100 - w * 100)}% reads the disk needs ${busyTxt}.`,
      );
    }
    events.push(
      `Compaction rewrites every entry once per level (${levels} levels) in the background; that disk work is counted in the ${fmtUs(writeUs)} per write.`,
    );
  }
  if (busy > 0.7 && !saturated) {
    events.push(`The disk is ${pct(busy)} busy: a burst, or compaction catching up, would push it over.`);
  }

  return {
    engine, w, n, bloom, depth, branchPgs, branchRam, levels, files, bloomRam,
    ptPages: finite(ptPages), rgPages, rdPages: finite(rdPages), readUs: finite(readUs), writeUs: finite(writeUs),
    seqB, randomIO, wa, t: finite(t), busy, busyWrite, busyRead, maxOps, diskBps: finite(diskBps), saturated, metrics, events,
  };
}
