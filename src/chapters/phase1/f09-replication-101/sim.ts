export type Mode = 'async' | 'semi' | 'sync';
export type ReadFrom = 'leader' | 'follower' | 'own';

export interface SimInput {
  mode: Mode;
  lagMs: number; // 0-2000, step 50
  readFrom: ReadFrom;
  crashed: boolean;
}

export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';

export interface Metric {
  label: string;
  value: string;
  tone: Tone;
  note?: string;
}

export interface NodeResult {
  id: 'L0' | 'F1' | 'F2';
  name: string;
  role: 'leader' | 'follower' | 'promoted' | 'down';
  /** Lag in ms behind the leader; null for leaders and dead nodes. */
  lag: number | null;
  /** True when this node answers general reads. */
  readsHere: boolean;
}

export interface LinkResult {
  from: 'L0' | 'F1';
  to: 'F1' | 'F2';
  label: string;
  /** sync: sky (waits), async: amber (lags), sync-with-lag-0 shown as sky. */
  waits: boolean;
}

export interface SimResult {
  nodes: NodeResult[];
  links: LinkResult[];
  writeLatencyMs: number;
  staleSharePct: number;
  lostWrites: number;
  refusedWrites: number;
  readCap: number;
  readNodes: number;
  readUtil: number;
  readsDropped: number;
  saturated: boolean;
  metrics: Metric[];
  events: string[];
}

export const WRITE_RATE = 10;
export const LOCAL_MS = 1;
export const RTT_F1 = 2;
export const RTT_F2 = 20;
export const REREAD_MS = 100;
export const READ_CAP = 100;
export const READ_DEMAND = 150;
export const HEARTBEAT_S = 1;
export const MISSES = 3;
export const DETECT_S = HEARTBEAT_S * MISSES;
export const PROMOTE_S = 2;
export const OUTAGE_S = DETECT_S + PROMOTE_S;
export const WRITE_CAP = 100;
export const LAG_MAX = 2000;
export const LAG_STEP = 50;
export const DEFAULT_LAG = 200;
const UTIL_DISPLAY_MAX = 3;

function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

/** At most one decimal, no trailing zero: 2, 2.5. */
function fmt1(n: number): string {
  return String(Math.round(finite(n) * 10) / 10);
}

export function normalizeLag(lagMs: unknown): number {
  const raw = typeof lagMs === 'number' && Number.isFinite(lagMs) ? lagMs : DEFAULT_LAG;
  return clamp(Math.round(raw / LAG_STEP) * LAG_STEP, 0, LAG_MAX);
}

export function simulate(input: SimInput): SimResult {
  const mode: Mode = input.mode === 'semi' || input.mode === 'sync' ? input.mode : 'async';
  const readFrom: ReadFrom = input.readFrom === 'leader' || input.readFrom === 'own' ? input.readFrom : 'follower';
  const crashed = input.crashed === true;
  const L = normalizeLag(input.lagMs);

  // Before the crash: leader L0, followers F1 and F2.
  const lagF1Before = mode === 'async' ? L : 0;
  const lagF2Before = mode === 'sync' ? 0 : L;
  const waitBefore = mode === 'async' ? 0 : mode === 'semi' ? RTT_F1 : Math.max(RTT_F1, RTT_F2);

  // After the crash: leader F1 (promoted), only follower F2.
  const lagF2After = mode === 'async' ? L : 0;
  const waitAfter = mode === 'async' ? 0 : RTT_F2;

  const followerLags = crashed ? [lagF2After] : [lagF1Before, lagF2Before];
  const wait = crashed ? waitAfter : waitBefore;

  const writeLatencyMs = finite(LOCAL_MS + wait);
  const lostWrites = finite((WRITE_RATE * lagF1Before) / 1000);
  const refusedWrites = crashed ? WRITE_RATE * OUTAGE_S : 0;

  const staleSharePct = finite(
    readFrom === 'follower' && followerLags.length > 0
      ? (100 * followerLags.filter((lag) => lag > REREAD_MS).length) / followerLags.length
      : 0,
  );

  const readNodes = readFrom === 'leader' ? 1 : followerLags.length;
  const readCap = READ_CAP * Math.max(1, readNodes);
  const readUtil = finite(READ_DEMAND / readCap);
  const readsDropped = finite(Math.max(0, READ_DEMAND - readCap));
  const saturated = readUtil > 1;

  // Nodes and links for the diagram.
  const nodes: NodeResult[] = crashed
    ? [
        { id: 'L0', name: 'Leader', role: 'down', lag: null, readsHere: false },
        { id: 'F1', name: 'F1', role: 'promoted', lag: null, readsHere: readFrom === 'leader' },
        { id: 'F2', name: 'F2', role: 'follower', lag: lagF2After, readsHere: readFrom !== 'leader' },
      ]
    : [
        { id: 'L0', name: 'Leader', role: 'leader', lag: null, readsHere: readFrom === 'leader' },
        { id: 'F1', name: 'F1', role: 'follower', lag: lagF1Before, readsHere: readFrom !== 'leader' },
        { id: 'F2', name: 'F2', role: 'follower', lag: lagF2Before, readsHere: readFrom !== 'leader' },
      ];

  const link = (from: 'L0' | 'F1', to: 'F1' | 'F2', lag: number, rtt: number): LinkResult => {
    const waits = mode === 'sync' || (mode === 'semi' && to === (crashed ? 'F2' : 'F1'));
    return waits
      ? { from, to, waits: true, label: `sync · waits ${rtt} ms` }
      : { from, to, waits: false, label: `async · ${lag} ms behind` };
  };
  const links: LinkResult[] = crashed
    ? [link('F1', 'F2', lagF2After, RTT_F2)]
    : [link('L0', 'F1', lagF1Before, RTT_F1), link('L0', 'F2', lagF2Before, RTT_F2)];

  // Metrics.
  const metrics: Metric[] = [];
  metrics.push({
    label: 'Write latency',
    value: `${writeLatencyMs} ms`,
    tone: writeLatencyMs <= 3 ? 'ok' : 'warn',
  });
  metrics.push({
    label: 'Own re-read stale',
    value: `${Math.round(staleSharePct)}%`,
    tone: staleSharePct === 0 ? 'ok' : staleSharePct >= 100 ? 'bad' : 'warn',
  });
  metrics.push({
    label: crashed ? 'Lost in this crash' : 'If the leader died now',
    value: `≈ ${fmt1(lostWrites)} writes`,
    tone: crashed ? (lostWrites > 0 ? 'bad' : 'ok') : 'neutral',
  });
  metrics.push({
    label: 'Writes refused during failover',
    value: crashed ? `${refusedWrites} (${OUTAGE_S} s outage)` : '—',
    tone: crashed ? 'bad' : 'neutral',
  });
  const pct = readUtil > UTIL_DISPLAY_MAX ? `>${UTIL_DISPLAY_MAX * 100}%` : `${Math.round(readUtil * 100)}%`;
  metrics.push({
    label: 'Read capacity',
    value: saturated ? `${readCap} reads/s · ${pct} (saturated)` : `${readCap} reads/s · ${pct} busy`,
    tone: saturated ? 'bad' : readUtil > 0.8 ? 'warn' : 'ok',
    note: saturated ? `${fmt1(readsDropped)} reads/s dropped` : undefined,
  });

  // Explain why.
  const events: string[] = [];
  const X = fmt1(lostWrites);
  const lagF1 = lagF1Before;
  if (mode === 'async' && L === 0) {
    events.push('Lag 0 ms is an ideal: real async followers are always at least a little behind, so some recent writes are always at risk.');
  }
  if (!crashed) {
    if (mode === 'async' && L > 0) {
      events.push(
        `Async: the leader said 'saved' after ${LOCAL_MS} ms without waiting. Followers trail by ${L} ms, so the newest ≈ ${X} writes exist only on the leader.`,
      );
    } else if (mode === 'semi') {
      events.push(
        `Semi-sync: each write waited ${RTT_F1} ms for F1 to confirm, so F1 always holds every write users were told was saved. F2 still trails by ${L} ms.`,
      );
    } else if (mode === 'sync') {
      events.push(
        `Sync (all): the leader waits for both followers, so for the slowest, F2 at ${RTT_F2} ms: ${writeLatencyMs} ms per write. If F2 stops answering, every write stops.`,
      );
    }
  }
  if (mode === 'sync' && L > 0) events.push('The lag slider has no effect in Sync mode: no follower is allowed to fall behind.');
  if (staleSharePct > 0) {
    events.push(
      `Your re-read ${REREAD_MS} ms after saving hit a follower ${Math.max(...followerLags)} ms behind, so you saw your old value: read-your-own-writes is broken.`,
    );
  }
  if (readFrom === 'own') {
    events.push('You wrote less than 5 s ago, so your re-read went to the leader and showed your change. Everyone else still reads followers.');
  }
  if (readFrom === 'follower' && !crashed && mode === 'semi' && L > 0 && lagF1Before !== lagF2Before) {
    events.push(
      `F1 is up to date but F2 trails by ${L} ms: two refreshes landing on F1 then F2 can show a new post and then hide it (monotonic reads). Pin each user to one follower.`,
    );
  }
  if (readFrom === 'follower' && !crashed && mode === 'async' && L > 0) {
    events.push(`In this model both async followers trail by the same ${L} ms. Real followers drift apart, and then refreshes can go backwards too (card 6).`);
  }
  if (readFrom === 'leader') {
    events.push('All reads go to the leader: both followers are idle copies, so read capacity is one node.');
  }
  if (saturated) {
    events.push(
      `${READ_DEMAND} reads/s arrive but the ${readNodes} node${readNodes === 1 ? '' : 's'} serving reads can answer only ${readCap}: ${fmt1(readsDropped)} reads/s are dropped. Followers are where read capacity comes from.`,
    );
  }
  if (crashed) {
    events.push(
      `The leader missed ${MISSES} heartbeats ${HEARTBEAT_S} s apart (${DETECT_S} s), then promoting F1 took ${PROMOTE_S} s: ${OUTAGE_S} s with no writes, so ${WRITE_RATE} × ${OUTAGE_S} = ${refusedWrites} writes were refused. Those users saw an error and can retry.`,
    );
    if (mode === 'async' && lagF1 > 0) {
      events.push(
        `F1 was ${lagF1} ms behind when the leader died: ≈ ${X} writes that users were told were saved are gone (${WRITE_RATE} writes/s × ${lagF1} / 1000 s).`,
      );
    }
    if (mode !== 'async') {
      events.push('F1 had confirmed every write before users got \'saved\', so promoting it lost nothing.');
      events.push(`F2 is now the only follower and must confirm every write; it's ${RTT_F2} ms away, so writes take ${writeLatencyMs} ms.`);
    }
    events.push(
      "If the old leader comes back still believing it leads, you'd have two leaders (split brain). Real systems fence it off before the new leader takes writes (F24).",
    );
  }

  return {
    nodes, links, writeLatencyMs, staleSharePct, lostWrites, refusedWrites,
    readCap, readNodes, readUtil, readsDropped, saturated, metrics, events,
  };
}
