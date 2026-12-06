export type Algorithm = 'rr' | 'lc' | 'sticky';
export type Failure = 'none' | 'down' | 'slow';

export interface SimInput {
  load: number; // rps, 0-600
  servers: number; // 1-6
  algorithm: Algorithm;
  failure: Failure;
}

export type ServerState = 'down' | 'ok' | 'busy' | 'over';

export interface ServerResult {
  index: number; // 1-based
  alive: boolean;
  slow: boolean;
  cap: number;
  load: number;
  served: number;
  dropped: number;
  util: number; // 0 when down
  utilLabel: string; // e.g. '80%', '>200%', 'down'
  fill: number; // 0..1 of the 0-200% track
  state: ServerState;
}

export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';

export interface Metric {
  label: string;
  value: string;
  tone: Tone;
}

export interface SimResult {
  servers: ServerResult[];
  metrics: Metric[];
  events: string[];
  served: number;
  dropped: number;
  droppedPct: number;
  busiest: number;
  fleetCapacity: number;
  spare: number;
  lostInDetection: number | null;
}

export const CAP = 100;
export const SLOW_CAP = 50;
export const HC_INTERVAL_S = 5;
export const HC_MISSES = 3;
export const DETECT_S = HC_INTERVAL_S * HC_MISSES;
export const BUSY = 0.8;
export const UTIL_DISPLAY_MAX = 2.0;

function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, finite(n, lo)));
}

const rps = (n: number): string => Math.round(finite(n)).toLocaleString();

function utilText(util: number): string {
  return util > UTIL_DISPLAY_MAX ? '>200%' : `${Math.round(finite(util) * 100)}%`;
}

export function simulate(input: SimInput): SimResult {
  const L = clamp(input.load, 0, 600);
  const n = clamp(Math.round(finite(input.servers, 1)), 1, 6);
  const { algorithm, failure } = input;

  const caps: number[] = [];
  const alive: boolean[] = [];
  for (let i = 1; i <= n; i++) {
    const isAlive = !(failure === 'down' && i === 1);
    alive.push(isAlive);
    caps.push(!isAlive ? 0 : failure === 'slow' && i === 1 ? SLOW_CAP : CAP);
  }
  const m = alive.filter(Boolean).length;
  const C = caps.reduce((a, b) => a + b, 0);

  const loads: number[] = caps.map(() => 0);
  if (m > 0) {
    for (let i = 0; i < n; i++) {
      if (!alive[i]) continue;
      if (algorithm === 'rr') loads[i] = finite(L / m);
      else if (algorithm === 'lc') loads[i] = C > 0 ? finite((L * caps[i]) / C) : 0;
      else if (failure === 'down') loads[i] = finite(L / m);
      else loads[i] = finite((L * (i === 0 ? 2 : 1)) / (n + 1));
    }
  }

  const servers: ServerResult[] = caps.map((cap, i) => {
    if (!alive[i]) {
      return {
        index: i + 1, alive: false, slow: false, cap: 0, load: 0, served: 0, dropped: 0,
        util: 0, utilLabel: 'down', fill: 0, state: 'down',
      };
    }
    const load = loads[i];
    const served = Math.min(load, cap);
    const dropped = Math.max(0, load - cap);
    const util = cap > 0 ? finite(load / cap) : 0;
    const state: ServerState = util > 1 ? 'over' : util > BUSY ? 'busy' : 'ok';
    return {
      index: i + 1, alive: true, slow: failure === 'slow' && i === 0, cap, load, served, dropped,
      util, utilLabel: utilText(util), fill: clamp(Math.min(util, UTIL_DISPLAY_MAX) / UTIL_DISPLAY_MAX, 0, 1), state,
    };
  });

  const served = finite(servers.reduce((a, s) => a + s.served, 0));
  const dropped = m === 0 ? L : clamp(L - served, 0, L);
  const droppedPct = L > 0 ? clamp((dropped / L) * 100, 0, 100) : 0;
  const busiest = m === 0 ? 0 : Math.max(...servers.filter((s) => s.alive).map((s) => s.util));
  const maxCap = m === 0 ? 0 : Math.max(...caps);
  const fleetUtil = C > 0 ? finite(L / C) : null;
  const spare = finite(C - maxCap - L);

  let lostInDetection: number | null = null;
  if (failure === 'down') {
    const preShare = algorithm === 'sticky' ? (2 * L) / (n + 1) : L / n;
    lostInDetection = finite(preShare * DETECT_S);
  }

  // Events
  const events: string[] = [];
  if (L === 0) events.push('No traffic: nothing to balance.');
  if (m === 0) {
    events.push(
      `Every server is down: the load balancer has nowhere to send traffic, so all ${rps(L)} rps are dropped. One server is one point of failure.`,
    );
  } else if (failure === 'down') {
    events.push(
      `Server 1 failed 3 health checks 5 s apart and was removed: its traffic is now spread over the ${m} survivors (${rps(L / m)} rps each).`,
    );
  }
  if (failure === 'down' && lostInDetection !== null) {
    events.push(`Before removal, up to 15 s passed (5 s × 3 misses) and about ${rps(lostInDetection)} requests went to a dead server.`);
  }
  for (const s of servers) {
    if (s.alive && s.load > s.cap) {
      events.push(`Server ${s.index} gets ${rps(s.load)} rps but can finish only ${rps(s.cap)}: ${rps(s.load - s.cap)} rps are dropped.`);
    }
  }
  if (m >= 1 && L > C) {
    events.push(`Incoming ${rps(L)} rps is more than the fleet's ${rps(C)} rps: even a perfect spread drops ${rps(L - C)}. Add servers.`);
  }
  if (failure === 'slow' && algorithm === 'rr') {
    events.push(
      `Round robin gave the slow server the same ${rps(servers[0].load)} rps as the others although it can do only 50: it counts requests, not how busy a server is.`,
    );
  }
  if (failure === 'slow' && algorithm === 'lc') {
    events.push(
      `Least connections sent the slow server only ${rps(servers[0].load)} rps: its requests finish slower, its line stays longer, so new requests go elsewhere.`,
    );
  }
  if (algorithm === 'sticky' && failure !== 'down' && n >= 2) {
    events.push(
      `Sticky sessions pinned 2 of every ${n + 1} users to server 1 (${rps(servers[0].load)} rps) while others get ${rps(servers[1].load)}: uneven users make uneven load.`,
    );
  }
  if (algorithm === 'sticky' && failure === 'down') {
    events.push("Server 1's pinned users were moved to other servers and lost their in-memory sessions (carts) on the way.");
  }
  for (const s of servers) {
    if (s.alive && s.util > BUSY && s.util <= 1) {
      events.push(`Server ${s.index} is above 80%: it still serves everything, but a server this busy gets slow and has no room for a spike.`);
    }
  }
  if (spare < 0 && m >= 1 && L > 0) {
    events.push(`Not N+1: if one more server fails, the remaining ${rps(C - maxCap)} rps is ${rps(-spare)} rps short.`);
  }
  if (busiest > UTIL_DISPLAY_MAX) events.push('Utilisation above 200% is shown as >200%.');

  // Metrics
  const busiestText = m === 0 ? 'all down' : busiest > 1 ? `${utilText(busiest)} (saturated)` : utilText(busiest);
  const metrics: Metric[] = [
    { label: 'Served', value: `${rps(served)} rps`, tone: dropped > 0 ? 'warn' : 'ok' },
    { label: 'Dropped', value: `${rps(dropped)} rps (${droppedPct.toFixed(1)}%)`, tone: dropped > 0 ? 'bad' : 'ok' },
    {
      label: 'Busiest server',
      value: busiestText,
      tone: m === 0 || busiest > 1 ? 'bad' : busiest > BUSY ? 'warn' : 'ok',
    },
    {
      label: 'Fleet capacity',
      value: `${rps(C)} rps${fleetUtil === null ? ' (—)' : ` (${utilText(fleetUtil)} used)`}`,
      tone: fleetUtil !== null && fleetUtil > 1 ? 'bad' : 'neutral',
    },
    {
      label: 'Spare if 1 more fails',
      value: spare >= 0 ? `+${rps(spare)} rps (N+1 OK)` : `short by ${rps(-spare)} rps`,
      tone: spare >= 0 ? 'ok' : 'warn',
    },
    {
      label: 'Lost while detecting',
      value: lostInDetection === null ? '—' : `${rps(lostInDetection)} requests`,
      tone: lostInDetection === null ? 'neutral' : 'bad',
    },
  ];

  return {
    servers, metrics, events, served, dropped, droppedPct, busiest,
    fleetCapacity: C, spare, lostInDetection,
  };
}
