export type Strategy = 'range' | 'mod' | 'ring';

export interface SimInput {
  strategy: Strategy;
  shards: number; // 2-8
  add: boolean;
  hotPct: number; // 0-50
}

export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';

export interface Metric {
  label: string;
  value: string;
  tone: Tone;
  hint?: string;
}

/** A coloured block of the layout strip: shards own a run of IDs (range) or an arc of hash values (ring). */
export interface Segment {
  shard: number;
  from: number;
  to: number; // inclusive
  size: number;
}

export interface SimResult {
  neff: number;
  keys: number[];
  kept: number[]; // keys that stayed (or all keys when add is off)
  gained: number[]; // keys that arrived by moving
  moved: number;
  movedPct: number;
  shares: number[];
  loads: number[]; // reads/s per shard
  busiestIdx: number;
  busiestRps: number;
  busiestUtil: number;
  saturated: boolean;
  imbalance: number;
  fair: number;
  rangeShards: number;
  newBusiest: number;
  newBusiestIdx: number;
  segments: Segment[];
  tokens: number[]; // ring positions of S0..S(neff-1)
  metrics: Metric[];
  events: string[];
}

export const K = 1680;
export const MULT = 23;
export const TOKENS = [0, 840, 420, 1260, 210, 1050, 630, 1470, 105];
export const TOTAL_READS = 1000;
export const SHARD_CAP = 400;
export const RANGE_Q_FROM = 1596;
export const RANGE_Q_TO = 1679;
export const HOT_KEY = 0;

function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, finite(n, lo)));
}

export const hashValue = (k: number): number => (MULT * k) % K;

/** Owner of a ring position among the first `neff` tokens: first token >= pos clockwise, else wrap to S0. */
function ringOwner(pos: number, neff: number): number {
  let best = -1;
  for (let i = 0; i < neff; i++) {
    if (TOKENS[i] >= pos && (best === -1 || TOKENS[i] < TOKENS[best])) best = i;
  }
  return best === -1 ? 0 : best;
}

/** Shard owning key k when there are `n` base shards, plus one more when `add` is on. */
export function assign(strategy: Strategy, n: number, add: boolean, k: number): number {
  const neff = add ? n + 1 : n;
  if (strategy === 'range') {
    const b = K / n;
    if (add && k >= K - b / 2) return n;
    return Math.min(Math.floor(k / b), n - 1);
  }
  const p = hashValue(k);
  if (strategy === 'mod') return p % neff;
  return ringOwner(p, neff);
}

const pct = (f: number, digits = 1): string => {
  const s = (finite(f) * 100).toFixed(digits);
  return digits === 1 && s.endsWith('.0') ? `${s.slice(0, -2)}%` : `${s}%`;
};
const rps = (n: number): string => Math.round(finite(n)).toLocaleString();

function runs(strategy: Strategy, n: number, add: boolean, neff: number): Segment[] {
  const out: Segment[] = [];
  if (strategy === 'mod') return out;
  if (strategy === 'range') {
    let start = 0;
    let cur = assign(strategy, n, add, 0);
    for (let k = 1; k <= K; k++) {
      const s = k < K ? assign(strategy, n, add, k) : -1;
      if (s !== cur) {
        out.push({ shard: cur, from: start, to: k - 1, size: k - start });
        start = k;
        cur = s;
      }
    }
    return out;
  }
  // ring: arcs over hash values 0..1679, each owner holds the positions up to its token
  const sorted = Array.from({ length: neff }, (_, i) => i).sort((a, b) => TOKENS[a] - TOKENS[b]);
  let prev = -1;
  for (const i of sorted) {
    out.push({ shard: i, from: prev + 1, to: TOKENS[i], size: TOKENS[i] - prev });
    prev = TOKENS[i];
  }
  if (prev < K - 1) {
    // wraps to S0
    out.push({ shard: 0, from: prev + 1, to: K - 1, size: K - 1 - prev });
  }
  return out.filter((s) => s.size > 0);
}

export function simulate(input: SimInput): SimResult {
  const n = clamp(Math.round(finite(input.shards, 3)), 2, 8);
  const h = clamp(input.hotPct, 0, 50) / 100;
  const { strategy, add } = input;
  const neff = add ? n + 1 : n;

  const keys: number[] = Array(neff).fill(0);
  const gained: number[] = Array(neff).fill(0);
  let moved = 0;
  for (let k = 0; k < K; k++) {
    const s = assign(strategy, n, add, k);
    keys[s] += 1;
    if (add) {
      const before = assign(strategy, n, false, k);
      if (before !== s) {
        gained[s] += 1;
        moved += 1;
      }
    }
  }
  const kept = keys.map((v, i) => v - gained[i]);
  const movedPct = finite(moved / K);

  const shares = keys.map((v, i) => finite((1 - h) * (v / K) + (i === 0 ? h : 0)));
  let busiestIdx = 0;
  for (let i = 1; i < neff; i++) if (shares[i] > shares[busiestIdx]) busiestIdx = i;
  const busiest = shares[busiestIdx];
  const fair = 1 / neff;
  const imbalance = finite(busiest / fair);
  const loads = shares.map((s) => finite(s * TOTAL_READS));
  const busiestRps = loads[busiestIdx];
  const busiestUtil = finite(busiestRps / SHARD_CAP);
  const saturated = busiestRps > SHARD_CAP;

  const rangeSet = new Set<number>();
  for (let k = RANGE_Q_FROM; k <= RANGE_Q_TO; k++) rangeSet.add(assign(strategy, n, add, k));
  const rangeShards = rangeSet.size;

  const newCounts: number[] = Array(neff).fill(0);
  for (let k = K; k < 2 * K; k++) newCounts[assign(strategy, n, add, k)] += 1;
  let newBusiestIdx = 0;
  for (let i = 1; i < neff; i++) if (newCounts[i] > newCounts[newBusiestIdx]) newBusiestIdx = i;
  const newBusiest = finite(newCounts[newBusiestIdx] / K);

  const tokens = TOKENS.slice(0, neff);
  const segments = runs(strategy, n, add, neff);

  // Events
  const events: string[] = [];
  if (add && strategy === 'mod') {
    events.push(
      `The rule changed from p mod ${n} to p mod ${n + 1}. A key stays only if both remainders match, so ${moved.toLocaleString()} of 1,680 keys (${pct(movedPct, 2)}) move to a different shard.`,
    );
  }
  if (add && strategy === 'ring') {
    const src = ringOwner(TOKENS[n], n);
    events.push(
      `S${n} lands at ring position ${TOKENS[n]} and takes only the ${moved.toLocaleString()} keys on its arc, all from S${src}. Every other key keeps its shard.`,
    );
  }
  if (add && strategy === 'range') {
    events.push(
      `S${n - 1} held the newest IDs, so it is split in half: S${n} takes IDs ${K - K / n / 2}-1679 (${moved.toLocaleString()} keys). Other shards don't move.`,
    );
  }
  if (strategy === 'range') {
    events.push(
      `New students get the highest IDs, so every sign-up lands on S${neff - 1}. One shard takes 100% of new writes while the other ${neff - 1} take none.`,
    );
    events.push('IDs 1596-1679 are neighbours, and range sharding keeps neighbours together: 1 shard answers.');
  } else {
    events.push(
      `Hashing scatters neighbouring IDs, so 'the 84 newest students' must ask all ${neff} shards and wait for the slowest (scatter-gather, see F08's fan-out tail).`,
    );
  }
  if (h > 0) {
    events.push(
      `Student 0 alone sends ${rps(h * TOTAL_READS)}/s to S0. More shards shrink everyone else's share, but not this key's.`,
    );
  }
  if (saturated) {
    events.push(
      `S0 needs ${rps(busiestRps)}/s but a shard serves 400/s. Adding shards can't split one key: cache it (F12) or split it into several keys (M01).`,
    );
  }
  if (h === 0) {
    const maxKeys = Math.max(...keys);
    if (maxKeys > 1.25 * (K / neff)) {
      const i = keys.indexOf(maxKeys);
      events.push(
        `With only ${neff} positions on the ring, S${i}'s arc holds ${maxKeys.toLocaleString()} keys, ${(maxKeys / (K / neff)).toFixed(2)}× its fair share. Real rings give each server many positions (virtual nodes) to even this out.`,
      );
    }
  }
  if (strategy === 'mod' && neff === 9) {
    events.push("1,680 doesn't divide by 9, so six shards hold 187 keys and three hold 186.");
  }
  if (imbalance > 2) {
    events.push(
      `The busiest shard carries ${imbalance.toFixed(2)}× its fair share; the whole system is limited by that one shard, not the average.`,
    );
  }

  // Metrics
  const loadTone: Tone = busiestUtil <= 0.8 ? 'ok' : busiestUtil <= 1 ? 'warn' : 'bad';
  const loadValue = saturated
    ? `S${busiestIdx} · ${rps(busiestRps)}/s · over capacity (saturated)`
    : `S${busiestIdx} · ${rps(busiestRps)}/s · ${(busiestUtil * 100).toFixed(1)}%`;
  const movedTone: Tone = !add ? 'neutral' : movedPct < 0.34 ? 'ok' : movedPct < 0.6 ? 'warn' : 'bad';
  const fairText = (fair * 100).toFixed(1).replace(/\.0$/, '');
  const newTone: Tone = newBusiest <= 1.25 * fair ? 'ok' : newBusiest <= 2 * fair ? 'warn' : 'bad';
  const metrics: Metric[] = [
    { label: 'Busiest shard load', value: loadValue, tone: loadTone },
    {
      label: 'Imbalance (busiest ÷ fair share)',
      value: `${imbalance.toFixed(2)}×`,
      tone: imbalance <= 1.25 ? 'ok' : imbalance <= 2 ? 'warn' : 'bad',
      hint: `fair share = 1/${neff} = ${fairText}%`,
    },
    {
      label: 'Keys moved by adding a shard',
      value: add ? `${moved.toLocaleString()} of 1,680 (${pct(movedPct, 2)})` : '0 (no shard added)',
      tone: movedTone,
    },
    {
      label: 'Shards asked: point / range query',
      value: `1 / ${rangeShards}`,
      tone: rangeShards === 1 ? 'ok' : 'warn',
    },
    { label: 'New sign-ups on busiest shard', value: pct(newBusiest), tone: newTone, hint: `S${newBusiestIdx}` },
  ];

  return {
    neff, keys, kept, gained, moved, movedPct, shares, loads, busiestIdx, busiestRps, busiestUtil, saturated,
    imbalance, fair, rangeShards, newBusiest, newBusiestIdx, segments, tokens, metrics, events,
  };
}
