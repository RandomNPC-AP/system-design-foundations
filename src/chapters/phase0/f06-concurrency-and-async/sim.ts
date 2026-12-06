export type Model = 'threadPool' | 'eventLoop';
export type Resource = 'threads' | 'pool' | 'cpu';

export interface SimInput {
  model: Model;
  load: number; // rps, 0-400
  threads: number; // 0-200
  pool: number; // 0-40
}

export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';

export interface Metric {
  label: string;
  value: string;
  tone: Tone;
}

export interface Bar {
  key: Resource;
  label: string;
  /** 0..1 for drawing; null when the resource has size 0 (shown as a dash). */
  util: number | null;
  valueText: string;
  tone: 'ok' | 'warn' | 'bad' | 'neutral';
  isBottleneck: boolean;
  detail: string;
}

export interface LimitRow {
  key: Resource;
  label: string;
  /** null = no limit in this model. */
  limit: number | null;
  text: string;
}

export interface SimResult {
  maxThroughput: number;
  bottleneck: Resource;
  overloaded: boolean;
  served: number;
  turnedAway: number;
  turnedAwayPct: number;
  inFlight: number;
  threadsInUse: number;
  waitingThreads: number;
  connInUse: number;
  threadUtil: number | null;
  poolUtil: number | null;
  cpuUtil: number;
  memoryMB: number;
  limits: LimitRow[];
  bars: Bar[];
  metrics: Metric[];
  events: string[];
}

export const CPU_MS = 5;
export const DB_MS = 95;
export const REQ_MS = CPU_MS + DB_MS;
export const CORES = 4;
export const STACK_MB = 1;
const CPU_S = 0.005;
const DB_S = 0.095;
const REQ_S = 0.1;
const BUSY = 0.8;
const EPS = 1e-9;

function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, finite(n, lo)));
}

/** One decimal at most; whole numbers show without a decimal. */
export function fmt(n: number): string {
  return finite(n).toLocaleString('en-US', { maximumFractionDigits: 1, minimumFractionDigits: 0 });
}

const pct = (u: number): string => `${fmt(finite(u) * 100)}%`;

const NAMES: Record<Resource, string> = { threads: 'threads', pool: 'DB pool', cpu: 'CPU' };

export function simulate(input: SimInput): SimResult {
  const model = input.model;
  const loop = model === 'eventLoop';
  const L = clamp(input.load, 0, 400);
  const T = clamp(Math.round(finite(input.threads)), 0, 200);
  const P = clamp(Math.round(finite(input.pool)), 0, 40);

  // 1. Limits
  const threadLimit: number | null = loop ? null : finite(T / REQ_S);
  const poolLimit = finite(P / DB_S);
  const coresUsable = loop ? 1 : CORES;
  const cpuLimit = finite(coresUsable / CPU_S);

  // 2. Smallest wins; ties resolve threads, pool, cpu
  const candidates: { key: Resource; v: number }[] = [];
  if (threadLimit !== null) candidates.push({ key: 'threads', v: threadLimit });
  candidates.push({ key: 'pool', v: poolLimit });
  candidates.push({ key: 'cpu', v: cpuLimit });
  let best = candidates[0];
  for (const c of candidates) {
    if (c.v < best.v - EPS) best = c;
  }
  const maxThroughput = finite(best.v);
  const bottleneck = best.key;

  // 3. Load
  const served = finite(Math.min(L, maxThroughput));
  const turnedAway = finite(L - served);
  const turnedAwayPct = L > 0 ? finite((turnedAway / L) * 100) : 0;
  const overloaded = L > maxThroughput + EPS;
  const inFlight = finite(served * REQ_S);

  // 4. Utilisation
  const cpuUtil = clamp((served * CPU_S) / coresUsable, 0, 1);
  const threadsInUse = loop ? (L > 0 ? 1 : 0) : overloaded ? T : finite(served * REQ_S);
  const threadUtil: number | null = loop ? cpuUtil : T > 0 ? clamp(threadsInUse / T, 0, 1) : null;
  const waitingThreads = !loop && overloaded && bottleneck !== 'threads' ? Math.max(0, finite(T - served * REQ_S)) : 0;
  const connInUse = finite(served * DB_S);
  const poolUtil: number | null = P > 0 ? clamp(connInUse / P, 0, 1) : null;
  const memoryMB = loop ? 1 * STACK_MB : T * STACK_MB;

  const utilOf: Record<Resource, number | null> = { threads: threadUtil, pool: poolUtil, cpu: cpuUtil };
  const toneOf = (u: number | null, isBottleneck: boolean): Bar['tone'] => {
    if (u === null) return 'neutral';
    if (u >= 1 - EPS && (overloaded || isBottleneck)) return 'bad';
    if (u >= 1 - EPS) return 'bad';
    if (u > BUSY) return 'warn';
    return 'ok';
  };

  // Limits table
  const limits: LimitRow[] = [
    {
      key: 'threads',
      label: 'Threads',
      limit: threadLimit,
      text: threadLimit === null ? 'none (1 thread, never waits)' : `${T} ÷ 0.1 = ${fmt(threadLimit)} rps`,
    },
    { key: 'pool', label: 'DB connections', limit: poolLimit, text: `${P} ÷ 0.095 = ${fmt(poolLimit)} rps` },
    {
      key: 'cpu',
      label: 'CPU',
      limit: cpuLimit,
      text: `${coresUsable} ${coresUsable === 1 ? 'core' : 'cores'} ÷ 0.005 = ${fmt(cpuLimit)} rps`,
    },
  ];

  // Bars
  const isSat = (k: Resource): boolean => overloaded && bottleneck === k;
  const barText = (k: Resource): string => {
    const u = utilOf[k];
    if (u === null) return '—';
    return isSat(k) ? `${pct(u)} (saturated)` : pct(u);
  };
  const bars: Bar[] = [
    {
      key: 'threads',
      label: loop ? 'Threads (event loop)' : 'Threads',
      util: threadUtil,
      valueText: loop ? `1 thread · ${pct(cpuUtil)} busy` : threadUtil === null ? '—' : barText('threads'),
      tone: toneOf(threadUtil, bottleneck === 'threads'),
      isBottleneck: bottleneck === 'threads',
      detail: loop ? '1 thread' : `${fmt(threadsInUse)} of ${T} in use`,
    },
    {
      key: 'pool',
      label: 'DB connections',
      util: poolUtil,
      valueText: barText('pool'),
      tone: toneOf(poolUtil, bottleneck === 'pool'),
      isBottleneck: bottleneck === 'pool',
      detail: `${fmt(connInUse)} of ${P} in use`,
    },
    {
      key: 'cpu',
      label: 'CPU',
      util: cpuUtil,
      valueText: barText('cpu'),
      tone: toneOf(cpuUtil, bottleneck === 'cpu'),
      isBottleneck: bottleneck === 'cpu',
      detail: `${fmt(served * CPU_S)} of ${coresUsable} ${coresUsable === 1 ? 'core' : 'cores'}`,
    },
  ];

  // Events
  const events: string[] = [];
  if (L === 0) {
    events.push('No traffic: every thread and connection is idle.');
  } else {
    if (!loop && T === 0) {
      events.push(`The thread pool has 0 threads: nobody can pick up a request, so all ${fmt(L)} rps are turned away.`);
    }
    if (P === 0) {
      events.push(
        `The connection pool is empty: every request needs the database, so nothing can finish and all ${fmt(L)} rps are turned away.`,
      );
    }
    if (overloaded && bottleneck === 'threads' && T > 0) {
      events.push(
        `All ${T} threads are busy: each is held 100 ms, so ${T} threads finish at most ${T} ÷ 0.1 = ${fmt(maxThroughput)} rps. The other ${fmt(turnedAway)} rps wait for a thread and time out.`,
      );
    }
    if (overloaded && bottleneck === 'pool' && P > 0) {
      events.push(
        `Pool exhausted: ${P} connections each held 95 ms allow at most ${P} ÷ 0.095 = ${fmt(maxThroughput)} rps. The other ${fmt(turnedAway)} rps wait for a connection and time out.`,
      );
    }
    if (!loop && waitingThreads > 0) {
      events.push(
        `All ${T} threads look busy, but only ${fmt(served * REQ_S)} are doing work; ${fmt(waitingThreads)} are stuck waiting for a connection. Adding threads won't help; the pool is the limit.`,
      );
    }
    if (loop && overloaded && bottleneck === 'cpu') {
      events.push(
        "The event loop's one thread is 100% busy: 5 ms of CPU per request on one core allows at most 1 ÷ 0.005 = 200 rps. Any CPU-heavy handler lowers this further.",
      );
    }
    const bu = utilOf[bottleneck];
    if (!overloaded && bu !== null && bu > BUSY) {
      events.push(
        `${NAMES[bottleneck] === 'CPU' ? 'CPU' : NAMES[bottleneck] === 'DB pool' ? 'The DB pool' : 'Threads'} is above 80% busy: it still keeps up, but a small spike or a slower database will push it over.`,
      );
    }
    if (!loop && !overloaded && threadUtil !== null && threadUtil < 0.3 && T >= 50) {
      events.push(
        `Only ${fmt(threadsInUse)} of ${T} threads are in use: the idle ones still reserve about ${T} MB of memory (indicative).`,
      );
    }
    if (loop) {
      events.push(
        `One thread holds ${fmt(inFlight)} requests in flight: it starts each query and moves on instead of waiting 95 ms.`,
      );
    }
    if (!loop && overloaded && cpuUtil < 0.2) {
      events.push(`CPU is only ${pct(cpuUtil)} busy while requests time out: this server is stuck waiting, not computing.`);
    }
  }

  // Metrics
  const metrics: Metric[] = [
    { label: 'Served', value: `${fmt(served)} rps`, tone: overloaded ? 'warn' : 'ok' },
    {
      label: 'Turned away',
      value: `${fmt(turnedAway)} rps (${fmt(turnedAwayPct)}%)`,
      tone: turnedAway > EPS ? 'bad' : 'ok',
    },
    {
      label: 'Max throughput',
      value: overloaded
        ? `${fmt(maxThroughput)} rps · ${NAMES[bottleneck]} (saturated)`
        : `${fmt(maxThroughput)} rps · nearest limit: ${NAMES[bottleneck]}`,
      tone: overloaded ? 'bad' : 'neutral',
    },
    { label: 'In flight (= served × 0.1 s)', value: `${fmt(inFlight)} requests`, tone: 'neutral' },
    {
      label: 'Waiting for a connection',
      value: waitingThreads > 0 ? `${fmt(waitingThreads)} threads` : '—',
      tone: waitingThreads > 0 ? 'warn' : 'neutral',
    },
    { label: 'Thread memory (indicative)', value: `${fmt(memoryMB)} MB`, tone: 'neutral' },
  ];

  return {
    maxThroughput, bottleneck, overloaded, served, turnedAway, turnedAwayPct, inFlight, threadsInUse,
    waitingThreads, connInUse, threadUtil, poolUtil, cpuUtil, memoryMB, limits, bars, metrics, events,
  };
}
