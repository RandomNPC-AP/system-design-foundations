export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';
export type Limiter = 'none' | 'fixed' | 'sliding' | 'token';
export type Pattern = 'steady' | 'boundary' | 'heavy';
export type Gateways = 'one' | 'shared' | 'local';
export type AppId = 'A' | 'B' | 'C' | 'H';

export interface SimInput {
  limiter: Limiter;
  burst: number; // b, 1 to 20
  pattern: Pattern;
  gw: Gateways;
}

export interface Metric {
  label: string;
  value: string;
  tone: Tone;
  hint?: string;
}

export interface Req {
  t: number;
  app: AppId;
  i: number; // per-app index
  gw: 1 | 2 | 3;
  allowed: boolean;
  unfair: boolean;
}

export interface GatewayStat {
  g: 1 | 2 | 3;
  share: string;
  arrivals: number;
  allowed: number;
  rejected: number;
}

export interface FirstReject {
  app: AppId;
  t: number;
  gw: 1 | 2 | 3;
  retryAfter: number;
}

export interface SimResult {
  limiter: Limiter;
  b: number;
  pattern: Pattern;
  gw: Gateways;
  lim: number;
  bucket: number;
  apps: AppId[];
  reqs: Req[];
  arrivals: number;
  allowed: number;
  rejected: number;
  peakApp: number;
  peakAppId: AppId;
  peakAppStart: number;
  peakAll: number;
  ratio: number;
  loadPct: number;
  saturated: boolean;
  calls: number;
  extraMs: number;
  unfair: number;
  unfairByApp: Record<AppId, number>;
  rejectedByApp: Record<AppId, number>;
  first: FirstReject | null;
  gateways: GatewayStat[];
  metrics: Metric[];
  events: string[];
}

// All constants are indicative toy numbers.
export const L = 20;
export const WIN = 60;
export const BACKEND = 80;
export const HOP_MS = 1;
export const N = 3;
export const ROUTE: (1 | 2 | 3)[] = [1, 1, 2, 1, 1, 2, 1, 3, 1, 2];
export const T_END = 120;

export const LIMITER_OPTIONS: { value: Limiter; label: string }[] = [
  { value: 'none', label: 'No limit' },
  { value: 'fixed', label: 'Fixed window' },
  { value: 'sliding', label: 'Sliding window counter' },
  { value: 'token', label: 'Token bucket' },
];
export const PATTERN_OPTIONS: { value: Pattern; label: string }[] = [
  { value: 'steady', label: 'Steady' },
  { value: 'boundary', label: 'Burst at a window boundary' },
  { value: 'heavy', label: 'One heavy app among many' },
];
export const GATEWAY_OPTIONS: { value: Gateways; label: string }[] = [
  { value: 'one', label: '1 gateway' },
  { value: 'shared', label: '3 · shared counter' },
  { value: 'local', label: '3 · local limit ÷ 3' },
];

export const DEFAULTS: SimInput = { limiter: 'fixed', burst: 5, pattern: 'steady', gw: 'one' };

function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, finite(n, lo)));
}

export const fmtInt = (n: number): string => Math.round(finite(n)).toLocaleString('en-US');

/** 2 decimals with trailing zeros dropped: 2, 1.15, 0.75. */
export const fmtRatio = (x: number): string => String(Number(finite(x).toFixed(2)));

/** Up to 1 decimal, rounded half up, trailing .0 dropped: 86.3, 48.8, 150. */
export const fmtPct1 = (x: number): string => String(Math.round(finite(x) * 10) / 10);

const APP_ORDER: AppId[] = ['A', 'B', 'C', 'H'];

interface Counter {
  window: number;
  prev: number;
  curr: number;
  units: number;
  last: number;
}

interface Arrival {
  t: number;
  app: AppId;
  i: number;
}

export function buildArrivals(pattern: Pattern): Arrival[] {
  const out: { t: number; app: AppId; ord: number }[] = [];
  const add = (app: AppId, t: number) => out.push({ t, app, ord: APP_ORDER.indexOf(app) });
  if (pattern === 'boundary') {
    for (const app of ['A', 'B', 'C'] as AppId[]) {
      for (let t = 50; t <= 69; t++) for (let k = 0; k < 3; k++) add(app, t);
    }
  } else {
    (['A', 'B', 'C'] as AppId[]).forEach((app, o) => {
      for (let t = o; t < T_END; t += 4) add(app, t);
    });
    if (pattern === 'heavy') {
      for (let t = 0; t < T_END; t++) {
        add('H', t);
        add('H', t);
      }
    }
  }
  // stable sort: by t, then app order, then list order
  const idx = out.map((r, n) => ({ ...r, n }));
  idx.sort((x, y) => x.t - y.t || x.ord - y.ord || x.n - y.n);
  const count: Record<string, number> = {};
  return idx.map((r) => {
    const i = count[r.app] ?? 0;
    count[r.app] = i + 1;
    return { t: r.t, app: r.app, i };
  });
}

function newCounter(t: number, bucket: number): Counter {
  return { window: Math.floor(t / WIN), prev: 0, curr: 0, units: bucket * 60, last: t };
}

function roll(c: Counter, t: number): void {
  const k = Math.floor(t / WIN);
  if (k !== c.window) {
    c.prev = k === c.window + 1 ? c.curr : 0;
    c.curr = 0;
    c.window = k;
  }
}

/** Decide on a copy of the counter; used for Retry-After without changing c. */
function decide(limiter: Limiter, c: Counter, t: number, lim: number, bucket: number, commit: boolean): boolean {
  const s: Counter = commit ? c : { ...c };
  if (limiter === 'token') {
    s.units = Math.min(bucket * 60, s.units + lim * (t - s.last));
    s.last = t;
    if (s.units >= 60) {
      s.units -= 60;
      return true;
    }
    return false;
  }
  roll(s, t);
  if (limiter === 'fixed') {
    if (s.curr + 1 <= lim) {
      s.curr += 1;
      return true;
    }
    return false;
  }
  const e = t - s.window * WIN;
  if (s.prev * (WIN - e) + WIN * (s.curr + 1) <= WIN * lim) {
    s.curr += 1;
    return true;
  }
  return false;
}

function retryAfter(limiter: Limiter, c: Counter, t: number, lim: number, bucket: number): number {
  for (let d = 1; d <= 300; d++) {
    if (decide(limiter, c, t + d, lim, bucket, false)) return d;
  }
  return 300;
}

interface Replay {
  allowed: boolean[];
  gws: (1 | 2 | 3)[];
  first: FirstReject | null;
}

function replay(arr: Arrival[], limiter: Limiter, gw: Gateways, b: number): Replay {
  const lim = gw === 'local' ? Math.floor(L / N) : L;
  const bucket = gw === 'local' ? Math.max(1, Math.floor(b / N)) : b;
  const counters = new Map<string, Counter>();
  const allowed: boolean[] = [];
  const gws: (1 | 2 | 3)[] = [];
  let first: FirstReject | null = null;
  for (const r of arr) {
    const g = gw === 'one' ? 1 : ROUTE[r.i % 10];
    gws.push(g);
    if (limiter === 'none') {
      allowed.push(true);
      continue;
    }
    const key = gw === 'local' ? `${r.app}:${g}` : r.app;
    let c = counters.get(key);
    if (!c) {
      c = newCounter(r.t, bucket);
      counters.set(key, c);
    }
    const ok = decide(limiter, c, r.t, lim, bucket, true);
    allowed.push(ok);
    if (!ok && first === null) {
      // c already reflects this request's refill / window roll; the check is a no-op on state
      first = { app: r.app, t: r.t, gw: g, retryAfter: retryAfter(limiter, c, r.t, lim, bucket) };
    }
  }
  return { allowed, gws, first };
}

function peaks(reqs: Req[], apps: AppId[]): { app: number; appId: AppId; appStart: number; all: number } {
  let best = { app: 0, appId: apps[0], appStart: 0, all: 0 };
  for (let s = 0; s < T_END; s++) {
    let all = 0;
    for (const a of apps) {
      let n = 0;
      for (const r of reqs) if (r.allowed && r.app === a && r.t >= s && r.t < s + WIN) n++;
      all += n;
      if (n > best.app) best = { ...best, app: n, appId: a, appStart: s };
    }
    if (all > best.all) best = { ...best, all };
  }
  return best;
}

export function simulate(raw: SimInput): SimResult {
  const limiter: Limiter = ['none', 'fixed', 'sliding', 'token'].includes(raw.limiter) ? raw.limiter : 'fixed';
  const b = clamp(Math.round(finite(raw.burst, 5)), 1, 20);
  const pattern: Pattern = ['steady', 'boundary', 'heavy'].includes(raw.pattern) ? raw.pattern : 'steady';
  const gw: Gateways = ['one', 'shared', 'local'].includes(raw.gw) ? raw.gw : 'one';
  const lim = gw === 'local' ? Math.floor(L / N) : L;
  const bucket = gw === 'local' ? Math.max(1, Math.floor(b / N)) : b;

  const arr = buildArrivals(pattern);
  const apps: AppId[] = pattern === 'heavy' ? ['A', 'B', 'C', 'H'] : ['A', 'B', 'C'];
  const main = replay(arr, limiter, gw, b);
  const shared = gw === 'local' && limiter !== 'none' ? replay(arr, limiter, 'shared', b) : null;

  const unfairByApp: Record<AppId, number> = { A: 0, B: 0, C: 0, H: 0 };
  const rejectedByApp: Record<AppId, number> = { A: 0, B: 0, C: 0, H: 0 };
  const reqs: Req[] = arr.map((r, n) => {
    const allowed = main.allowed[n];
    const unfair = shared !== null && !allowed && shared.allowed[n];
    if (!allowed) rejectedByApp[r.app] += 1;
    if (unfair) unfairByApp[r.app] += 1;
    return { t: r.t, app: r.app, i: r.i, gw: main.gws[n], allowed, unfair };
  });

  const arrivals = reqs.length;
  const allowed = reqs.filter((r) => r.allowed).length;
  const rejected = arrivals - allowed;
  const pk = peaks(reqs, apps);
  const peakApp = pk.app;
  const peakAll = pk.all;
  const ratio = finite(peakApp / L);
  const loadPct = finite((peakAll / BACKEND) * 100);
  const saturated = peakAll > BACKEND;
  const calls = gw === 'shared' && limiter !== 'none' ? arrivals : 0;
  const extraMs = gw === 'shared' && limiter !== 'none' ? HOP_MS : 0;
  const unfair = reqs.filter((r) => r.unfair).length;

  const gatewayIds: (1 | 2 | 3)[] = gw === 'one' ? [1] : [1, 2, 3];
  const shareLabel: Record<number, string> = gw === 'one' ? { 1: '100%' } : { 1: '60%', 2: '30%', 3: '10%' };
  const gateways: GatewayStat[] = gatewayIds.map((g) => {
    const mine = reqs.filter((r) => r.gw === g);
    const a = mine.filter((r) => r.allowed).length;
    return { g, share: shareLabel[g], arrivals: mine.length, allowed: a, rejected: mine.length - a };
  });

  const first = main.first;
  const ratioTxt = fmtRatio(ratio);
  const pctTxt = fmtPct1(loadPct);

  const metrics: Metric[] = [];
  metrics.push({
    label: 'Allowed / 429',
    value: `${allowed} allowed · ${rejected} got 429`,
    tone: limiter === 'none' ? 'neutral' : rejected === 0 ? 'ok' : 'warn',
    hint: `${arrivals} requests replayed`,
  });
  metrics.push({
    label: 'Busiest 60 s for one app',
    value: `${peakApp} (app ${pk.appId}) vs limit ${L} · ${ratioTxt}×`,
    tone: peakApp <= L ? 'ok' : peakApp <= 30 ? 'warn' : 'bad',
    hint: 'most allowed requests from one app in any 60 s span',
  });
  metrics.push({
    label: 'Backend busiest minute',
    value: saturated
      ? `${peakAll} in its busiest minute · backend saturated (${pctTxt}%)`
      : `${peakAll} of ${BACKEND}/min (${pctTxt}%)`,
    tone: saturated ? 'bad' : loadPct <= 80 ? 'ok' : 'warn',
    hint: 'all apps together, any 60 s span',
  });
  metrics.push({
    label: 'Limit check cost',
    value:
      limiter === 'none'
        ? 'none'
        : gw === 'shared'
          ? `+${HOP_MS} ms per request · ${calls} Redis calls`
          : 'in memory · ~0 ms',
    tone: 'neutral',
  });
  metrics.push({
    label: 'Unfair 429s',
    value:
      gw === 'local' && limiter !== 'none'
        ? `${unfair} a shared counter wouldn't send`
        : '0 (one counter per app)',
    tone: unfair > 0 ? 'bad' : 'ok',
    hint:
      gw === 'local' && limiter !== 'none'
        ? apps.map((a) => `${a} ${unfairByApp[a]}`).join(' · ')
        : undefined,
  });
  metrics.push({
    label: 'First 429',
    value: first
      ? `app ${first.app} at t = ${first.t} s${gw === 'local' ? ` on G${first.gw}` : ''} · Retry-After: ${first.retryAfter} s`
      : 'none',
    tone: 'neutral',
  });

  const limName = LIMITER_OPTIONS.find((o) => o.value === limiter)?.label ?? 'Fixed window';
  const events: string[] = [];
  events.push(
    `Every app may make ${L} requests per ${WIN} s. ${limName} decides which of the ${arrivals} replayed requests count against that.`,
  );
  if (limiter === 'none') {
    events.push(
      `Nothing counts requests: all ${arrivals} reach the backend, so one app can take ${peakApp} in a minute and the other apps share whatever is left.`,
    );
  }
  if (saturated) {
    events.push(
      `The backend handles ${BACKEND} requests a minute but got ${peakAll} in its busiest 60 s (${pctTxt}%): requests queue and slow down for every app. Per-app limits cap each app; if the sum of everyone's limits is above capacity, that's F32's overload problem.`,
    );
  }
  if (limiter === 'fixed' && peakApp > L) {
    events.push(
      `App ${pk.appId}'s counter went back to 0 at t = 60, so ${L} requests just before the boundary and ${L} just after all counted as 'under 20 a minute': ${peakApp} in one 60 s span, ${ratioTxt}× the limit.`,
    );
  }
  if (limiter === 'fixed' && pattern === 'boundary') {
    events.push("All three apps' windows reset at the same second, so their boundary bursts landed together on the backend.");
  }
  if (limiter === 'sliding') {
    const late = reqs.find((r) => !r.allowed && r.t >= WIN);
    if (late) {
      events.push(
        `At t = 60 the counter still remembers the previous window: 20 × (60 − e)/60 of it counts, so app ${late.app} gets one request every 3 s until the old window fades, not a fresh 20.`,
      );
    }
    if (pattern === 'boundary') {
      events.push(
        `The estimate assumes last minute's 20 requests were spread evenly; they were bunched at t = 50–56, so it allowed ${peakApp} instead of the exact 20 a sliding log would allow.`,
      );
    }
  }
  if (limiter === 'token') {
    events.push(
      `Each app's bucket holds up to ${bucket} tokens and refills 1 every ${gw === 'local' ? 10 : 3} s: a quiet app can send ${bucket} at once, then 1 per ${gw === 'local' ? 10 : 3} s. In any 60 s it can get at most ${bucket} + ${lim}.`,
    );
    if (b >= 15 && (pattern === 'heavy' || pattern === 'boundary')) {
      events.push(
        `A bucket of ${b} lets a heavy app take ${b} requests in one moment, on top of its steady 20 a minute: the backend has to absorb every app's burst at once.`,
      );
    }
  }
  if (rejected > 0 && first) {
    events.push(
      `${rejected} requests got 429 Too Many Requests. The first, app ${first.app} at t = ${first.t} s, was told Retry-After: ${first.retryAfter} s, the wait until its counter would allow one more; a good client waits that long, then backs off further (F15).`,
    );
  }
  if (pattern === 'heavy' && rejected > 0 && gw !== 'local' && rejectedByApp.A + rejectedByApp.B + rejectedByApp.C === 0) {
    events.push(
      `Only H went over its plan, so only H got 429s (${rejectedByApp.H}); A, B and C stayed under 20 a minute and never noticed the limit.`,
    );
  }
  if (gw === 'shared') {
    events.push(
      `All three copies ask one counter in Redis per request: ${calls} calls (rejected requests included), +${HOP_MS} ms each. Exact, but the counter is now on every request's path; if Redis is down, the gateway must choose to allow (fail open) or reject (fail closed).`,
    );
  }
  if (gw === 'one') {
    events.push(
      'One gateway copy is a single point of failure for every service behind it. Real setups run several behind a load balancer (F03), which is where the counter question starts.',
    );
  }
  if (gw === 'local' && unfair > 0) {
    events.push(
      `Each copy allows only 6 per minute per app, but 6 of every 10 of an app's requests reach G1 (connections stick), so G1 rejects while G2 and G3 have room: ${unfair} 429s a shared counter wouldn't send.`,
    );
  }
  if (gw === 'local' && limiter === 'token' && b < 6) {
    events.push(
      `Each copy's bucket is max(1, ⌊${b} ÷ 3⌋) = ${bucket}: splitting the burst across copies leaves almost no burst anywhere.`,
    );
  }

  return {
    limiter, b, pattern, gw, lim, bucket, apps, reqs, arrivals, allowed, rejected,
    peakApp, peakAppId: pk.appId, peakAppStart: pk.appStart, peakAll, ratio, loadPct, saturated,
    calls, extraMs, unfair, unfairByApp, rejectedByApp, first, gateways, metrics, events,
  };
}
