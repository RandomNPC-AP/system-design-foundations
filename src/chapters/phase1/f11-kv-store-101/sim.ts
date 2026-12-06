export type Copy = 'A' | 'B' | 'C';
export type DownOption = 'None' | 'A' | 'C' | 'A + B';
export type Conflict = 'lww' | 'both';
export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';

export interface SimInput {
  w: number; // 1-3
  r: number; // 1-3
  down: DownOption;
  conflict: Conflict;
}

export interface Metric {
  label: string;
  value: string;
  tone: Tone;
}

export interface SimResult {
  w: number;
  r: number;
  live: Copy[];
  down: Copy[];
  m: number;
  lat: number[];
  canWrite: boolean;
  canRead: boolean;
  writeMs: number | null;
  readMs: number | null;
  overlap: boolean;
  missPairs: number | null;
  totalPairs: number | null;
  stalePct: number | null;
  writeSets: Copy[][];
  readSets: Copy[][];
  waitFor: Copy[]; // the W fastest live copies a write waits for
  cart: string[] | null;
  kept: number | null;
  metrics: Metric[];
  events: string[];
}

export const N = 3;
export const COPIES: Copy[] = ['A', 'B', 'C'];
export const LAT: Record<Copy, number> = { A: 2, B: 5, C: 40 };
export const DOWN: Record<DownOption, Copy[]> = { None: [], A: ['A'], C: ['C'], 'A + B': ['A', 'B'] };
export const CART_START = ['pen'];
export const ADD_1 = { item: 'notebook', clicked: '.100', stamp: '.100' };
export const ADD_2 = { item: 'mug', clicked: '.120', stamp: '.070' };

function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, finite(n, lo)));
}

export function comb(n: number, k: number): number {
  if (k < 0 || n < 0 || k > n) return 0;
  let out = 1;
  for (let i = 1; i <= k; i++) out = (out * (n - k + i)) / i;
  return Math.round(out);
}

/** All size-k subsets of items, in order. */
export function subsets<T>(items: T[], k: number): T[][] {
  if (k <= 0) return [[]];
  if (k > items.length) return [];
  const out: T[][] = [];
  items.forEach((it, i) => {
    for (const rest of subsets(items.slice(i + 1), k - 1)) out.push([it, ...rest]);
  });
  return out;
}

const unavailable = (need: number, m: number) => `unavailable · needs ${need} live copies, ${m} up`;

export function simulate(input: SimInput): SimResult {
  const w = clamp(Math.round(input.w), 1, N);
  const r = clamp(Math.round(input.r), 1, N);
  const downKey: DownOption = input.down in DOWN ? input.down : 'None';
  const down = DOWN[downKey];
  const live = COPIES.filter((c) => !down.includes(c));
  const m = live.length;
  const lat = live.map((c) => LAT[c]).sort((a, b) => a - b);

  const canWrite = m >= w;
  const canRead = m >= r;
  const writeMs = canWrite ? finite(lat[w - 1]) : null;
  const readMs = canRead ? finite(lat[r - 1]) : null;
  const overlap = r + w > N;

  let missPairs: number | null = null;
  let totalPairs: number | null = null;
  let stalePct: number | null = null;
  if (canWrite && canRead) {
    totalPairs = comb(m, w) * comb(m, r);
    missPairs = comb(m, w) * comb(m - w, r);
    stalePct = totalPairs > 0 ? Math.round(finite((100 * missPairs) / totalPairs) * 10) / 10 : 0;
  }

  const liveByLat = [...live].sort((a, b) => LAT[a] - LAT[b]);
  const waitFor = canWrite ? liveByLat.slice(0, w) : [];
  const writeSets = canWrite ? subsets(live, w) : [];
  const readSets = canRead ? subsets(live, r) : [];

  let cart: string[] | null = null;
  let kept: number | null = null;
  if (canWrite) {
    if (input.conflict === 'both') {
      cart = [...CART_START, ADD_1.item, ADD_2.item];
      kept = 2;
    } else {
      cart = [...CART_START, ADD_1.item]; // .100 > .070
      kept = 1;
    }
  }

  const metrics: Metric[] = [];
  const lat2tone = (ms: number): Tone => (ms <= 5 ? 'ok' : 'warn');
  metrics.push({
    label: 'Write latency',
    value: writeMs === null ? unavailable(w, m) : `${writeMs} ms · ${w} of 3 copies when saved`,
    tone: writeMs === null ? 'bad' : lat2tone(writeMs),
  });
  metrics.push({
    label: 'Read latency',
    value: readMs === null ? unavailable(r, m) : `${readMs} ms`,
    tone: readMs === null ? 'bad' : lat2tone(readMs),
  });
  metrics.push({
    label: 'Reads overlap the latest write',
    value: overlap ? `R + W = ${r + w} > 3: guaranteed` : `R + W = ${r + w} ≤ 3: not guaranteed`,
    tone: overlap ? 'ok' : 'warn',
  });
  metrics.push({
    label: 'Stale-read chance',
    value:
      missPairs === null || totalPairs === null || stalePct === null
        ? '—'
        : `${missPairs} of ${totalPairs} pairs (${stalePct}%)`,
    tone: stalePct === null ? 'neutral' : stalePct === 0 ? 'ok' : stalePct <= 34 ? 'warn' : 'bad',
  });
  metrics.push({
    label: 'Cart after two concurrent adds',
    value:
      cart === null
        ? '— (writes refused)'
        : input.conflict === 'both'
          ? `[${cart.join(', ')}] · 2 of 2 (merged by app)`
          : `[${cart.join(', ')}] · 1 of 2 adds kept`,
    tone: cart === null ? 'neutral' : input.conflict === 'both' ? 'ok' : 'bad',
  });

  const events: string[] = [];
  if (!overlap && missPairs !== null && totalPairs !== null) {
    events.push(
      `R + W = ${r + w} is not more than N = 3, so a read can ask only copies that don't have the newest write yet: ${missPairs} of ${totalPairs} pairs return the old cart. Copies agree only eventually.`,
    );
  }
  if (overlap && canWrite && canRead) {
    events.push(
      `R + W = ${r + w} > 3: any ${r} copies you ask include at least one of the ${w} that stored the write, so the newest version always comes back.`,
    );
  }
  if (w === 1 && canWrite) {
    events.push(
      `'Saved' after one copy (${writeMs} ms). If the other copies missed it and that one machine fails, the write is gone, though the user saw 'saved'.`,
    );
  }
  if (w === 3 && downKey === 'None') {
    events.push(
      "Every write waits for the slowest copy, C at 40 ms: a quorum is as slow as the slowest member it waits for (F08's fan-out tail).",
    );
  }
  if (downKey === 'A' && (w >= 2 || r >= 2)) {
    events.push('A, the 2 ms copy, is down, so any quorum of 2 must include C: the 2nd fastest live reply is now 40 ms.');
  }
  if (!canWrite) {
    events.push(
      `Writes refused: W = ${w} needs ${w} live copies but only ${m} of 3 are up. A smaller W, or writing to a stand-in node that hands the write over later (hinted handoff), would keep accepting writes.`,
    );
  }
  if (!canRead) {
    events.push(`Reads refused: R = ${r} needs ${r} live copies but only ${m} of 3 are up.`);
  }
  if (down.length > 0) {
    events.push(
      `${down.join(' and ')} ${down.length > 1 ? 'are' : 'is'} down and ${down.length > 1 ? 'miss' : 'misses'} every write meanwhile. When ${down.length > 1 ? 'they return' : 'it returns'}, read repair and background comparisons (anti-entropy) copy over what ${down.length > 1 ? 'they' : 'it'} missed.`,
    );
  }
  if (m === 1 && canWrite) {
    events.push(
      'Only C is up, so each new write exists on one machine. Nothing reads stale right now because there is one copy to ask; when A and B return they hold old carts until repaired.',
    );
  }
  if (canWrite) {
    if (input.conflict === 'lww') {
      events.push(
        'Both devices read [pen] and wrote a whole cart back at the same moment. Last-write-wins kept the larger stamp (notebook, .100) and silently dropped mug, clicked 20 ms later, because its node\'s clock ran 50 ms slow (see F16).',
      );
    } else {
      events.push(
        'The store kept both versions as siblings. The next read returns both, and the app merges them into [pen, notebook, mug].',
      );
    }
    if (overlap) {
      events.push(
        "Quorums don't stop this clash: R + W > N makes reads see the newest write, not prevent two writers from writing at once.",
      );
    }
  }

  return {
    w, r, live, down, m, lat, canWrite, canRead, writeMs, readMs, overlap,
    missPairs, totalPairs, stalePct, writeSets, readSets, waitFor, cart, kept, metrics, events,
  };
}
