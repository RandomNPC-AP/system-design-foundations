export type Mode = 'short' | 'long' | 'sse' | 'ws';
export type ClientCount = 1 | 100 | 1000 | 10000;

export interface SimInput {
  mode: Mode;
  interval: number; // s, 1-30 (short polling only)
  updatesPerMin: number; // 0-60
  clients: ClientCount;
}

export interface SimResult {
  requestsPerMin: number;
  messagesPerMin: number;
  wastedShare: number; // 0..1
  staleMs: number | null; // null = no updates
  staleLabel: string;
  connectionsHeld: number;
  connPct: number;
  loadPct: number;
  loadLabel: string;
  saturated: boolean;
  workPerSec: number;
  events: string[];
}

/** Indicative toy constants (see spec). */
export const ONE_WAY_MS = 25;
export const LP_TIMEOUT_S = 30;
export const WORK_CAP = 2000;
export const CONN_BUDGET = 20000;
const LOAD_CEILING = 999;

function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, finite(n, lo)));
}

function fmtNum(n: number): string {
  return Math.round(finite(n)).toLocaleString('en-US');
}

function fmtPct(n: number): string {
  const v = finite(n);
  if (v === 0) return '0';
  if (v < 10) return v.toFixed(2);
  if (v < 100) return v.toFixed(1).replace(/\.0$/, '');
  return Math.round(v).toLocaleString('en-US');
}

function fmtOne(n: number): string {
  return finite(n).toFixed(1).replace(/\.0$/, '');
}

export function simulate(input: SimInput): SimResult {
  const T = clamp(input.interval, 1, 30);
  const U = clamp(Math.round(finite(input.updatesPerMin)), 0, 60);
  const N: number = [1, 100, 1000, 10000].includes(input.clients) ? input.clients : 1;
  const mode = input.mode;

  // Per client, per minute.
  let reqs = 0;
  let resps = 0;
  let empty = 0;
  let staleMs = ONE_WAY_MS;
  const P = 60 / T; // T >= 1

  if (mode === 'short') {
    reqs = P;
    resps = P;
    empty = Math.max(P - U, 0);
    staleMs = (T * 1000) / 2 + ONE_WAY_MS;
  } else if (mode === 'long') {
    if (U === 0) {
      resps = 60 / LP_TIMEOUT_S;
      empty = resps;
    } else {
      resps = U * Math.ceil(60 / U / LP_TIMEOUT_S);
      empty = resps - U;
    }
    reqs = resps;
    staleMs = ONE_WAY_MS;
  } else {
    reqs = 0;
    resps = U;
    empty = 0;
    staleMs = ONE_WAY_MS;
  }

  const requestsPerMin = finite(N * reqs);
  const messagesPerMin = finite(N * resps);
  const wastedShare = messagesPerMin > 0 ? clamp((N * empty) / messagesPerMin, 0, 1) : 0;
  const avgStale: number | null = U > 0 ? finite(staleMs) : null;
  const connectionsHeld = mode === 'short' ? 0 : N;
  const workPerSec = finite((mode === 'short' || mode === 'long' ? requestsPerMin : messagesPerMin) / 60);
  const loadPct = clamp(finite((workPerSec / WORK_CAP) * 100, LOAD_CEILING), 0, LOAD_CEILING);
  const connPct = finite((connectionsHeld / CONN_BUDGET) * 100);
  const saturated = loadPct >= 100;

  const loadLabel = saturated
    ? loadPct >= LOAD_CEILING
      ? '>999% (saturated)'
      : `${fmtPct(loadPct)}% (saturated)`
    : `${fmtPct(loadPct)}%`;

  const events: string[] = [];
  const wastedPct = Math.round(wastedShare * 100);

  if (U === 0) {
    events.push(
      `No updates this minute: staleness is undefined (shown as —); polling still sends ${fmtNum(requestsPerMin)} requests that all come back empty.`,
    );
  }
  if (mode === 'short') {
    if (wastedShare >= 0.5) {
      events.push(
        `${fmtNum(N * empty)} of ${fmtNum(messagesPerMin)} responses per minute (${wastedPct}%) were empty: phones asked before anything had changed.`,
      );
    }
    if (U > P) {
      events.push(
        `Updates arrive faster than phones ask: each response carries about ${fmtOne(U / P)} updates bunched together, each waiting about ${fmtOne(T / 2)} s on average.`,
      );
    }
    events.push(
      `Each phone asks ${fmtOne(P)} times a minute; staleness is about half the interval (${fmtOne(T / 2)} s) plus 25 ms travel.`,
    );
  } else {
    events.push('Poll interval only affects short polling.');
  }
  if (mode === 'long') {
    if (U <= 1) {
      events.push(
        `Fewer than 2 updates per minute: held requests hit the 30 s timeout and come back empty (${fmtNum(N * empty)} empty responses/min).`,
      );
    } else {
      events.push(`Each answer ends the request, so every update costs a fresh request: ${fmtNum(requestsPerMin)} requests/min.`);
    }
  }
  if (mode !== 'short') {
    events.push(
      `${fmtNum(N)} connections held open the whole time; each costs server memory even when nothing happens (${fmtPct(connPct)}% of the 20,000 indicative budget).`,
    );
  }
  if (mode === 'sse' || mode === 'ws') {
    events.push('This feed only flows server→phone, so SSE and WebSocket cost the same here; WebSocket earns its keep when phones also send.');
  }
  if (saturated) {
    events.push(
      `Saturated: one small server handles about 2,000 requests or pushes per second (indicative); this setup needs ${fmtNum(workPerSec)}/s, so requests would queue and real staleness would be worse than shown.`,
    );
  }

  return {
    requestsPerMin,
    messagesPerMin,
    wastedShare,
    staleMs: avgStale,
    staleLabel: avgStale === null ? '— (no updates)' : `${fmtNum(avgStale)} ms`,
    connectionsHeld,
    connPct,
    loadPct,
    loadLabel,
    saturated,
    workPerSec,
    events,
  };
}
