export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';
export type RetryMode = 'none' | 'client' | 'layers';
export type Regime = 'QUEUE' | 'SATURATED' | 'SHED';
export type Alert = 'page' | 'ticket' | 'none';

export interface SimInput {
  load: number; // % of capacity, 50 to 200 step 5
  retries: RetryMode;
  timeoutMs: number; // one of T_OPTIONS
  shed: boolean;
}

export interface Metric {
  label: string;
  value: string;
  tone: Tone;
  hint?: string;
}

export interface SimResult {
  regime: Regime;
  b: number;
  a: number;
  k: number;
  n: number;
  t: number;
  shed: boolean;
  offered: number;
  amplification: number;
  admitted: number;
  rho: number; // 0..1 (1 when saturated)
  latencyMs: number | null; // null = saturated
  f: number; // per-attempt failure share
  good: number;
  wasted: number;
  finished: number;
  shedRate: number;
  userFail: number;
  burn: number;
  exhaustMin: number | null;
  alert: Alert;
  passes: number;
  metrics: Metric[];
  events: string[];
}

// All constants are indicative toy numbers.
export const C = 100;
export const S = 20;
export const SHED_CAP = 80;
export const ALLOWED = 0.001;
export const MONTH_MIN = 43200;
export const LAT_MAX_MS = 5000;
export const PAGE_BURN = 15;
export const T_OPTIONS = [500, 1000, 2000] as const;
export const RETRIES: Record<RetryMode, { a: number; k: number }> = {
  none: { a: 1, k: 1 },
  client: { a: 3, k: 1 },
  layers: { a: 3, k: 3 },
};
export const RETRY_LABEL: Record<RetryMode, string> = {
  none: 'None',
  client: 'Client: 3 attempts',
  layers: '3 layers × 3 attempts',
};
export const MAX_PASSES = 1000;

export const DEFAULTS: SimInput = { load: 80, retries: 'none', timeoutMs: 1000, shed: false };

function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, finite(n, lo)));
}

/** Latency curve L = S / (1 - rho) in ms, clamped to LAT_MAX_MS; rho >= 1 gives the ceiling. */
export function latencyAt(rho: number): number {
  const r = finite(rho);
  if (r >= 1) return LAT_MAX_MS;
  return Math.min(LAT_MAX_MS, finite(S / (1 - Math.max(0, r)), LAT_MAX_MS));
}

/** Share of admitted attempts slower than T at a attempts/s. */
export function late(a: number, t: number): number {
  const x = finite(a);
  if (x >= C) return 1;
  return clamp(Math.exp(-(t * (1 - x / C)) / S), 0, 1);
}

/** Expected attempts per user request when each attempt fails with probability f. */
export function amp(f: number, a: number, k: number): number {
  let prod = 1;
  for (let i = 0; i < k; i++) {
    const q = Math.pow(f, Math.pow(a, i));
    let g = 0;
    for (let j = 0; j < a; j++) g += Math.pow(q, j);
    prod *= g;
  }
  return finite(prod, 1);
}

/* ---------- formatting ---------- */

const dropZeros = (s: string): string => (s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s);

const withCommas = (s: string): string => {
  const neg = s.startsWith('-');
  const body = neg ? s.slice(1) : s;
  const [ip, fp] = body.split('.');
  const grouped = ip.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${neg ? '-' : ''}${grouped}${fp ? `.${fp}` : ''}`;
};

export const fmtInt = (n: number): string => withCommas(String(Math.round(finite(n))));

/** Rates: 1 decimal, .0 dropped, commas. */
export const fmtRate = (n: number): string => withCommas(dropZeros(finite(n).toFixed(1)));

/** Amplification: 2 decimals, trailing zeros dropped. */
export const fmtAmp = (n: number): string => `${dropZeros(finite(n).toFixed(2))}×`;

/** Utilisation as a percentage: 1 decimal, .0 dropped. */
export const fmtUtil = (rho: number): string => `${dropZeros((finite(rho) * 100).toFixed(1))}%`;

export const fmtMs = (ms: number): string => `${fmtInt(ms)} ms`;

/** Share of failures as a percentage: 2 decimals, trailing zeros dropped, <0.01% below 0.01%. */
export function fmtFail(share: number): string {
  const p = finite(share) * 100;
  if (p < 0.01) return '<0.01%';
  return `${dropZeros(p.toFixed(2))}%`;
}

export function fmtBurn(burn: number): string {
  const b = finite(burn);
  if (b < 0.01) return '<0.01×';
  if (b < 10) return `${b.toFixed(2)}×`;
  return `${withCommas(dropZeros(b.toFixed(1)))}×`;
}

export function fmtDuration(min: number): string {
  const m = Math.max(0, finite(min));
  if (m < 60) {
    const totalS = Math.round(m * 60);
    if (totalS < 3600) return `${Math.floor(totalS / 60)} min ${totalS % 60} s`;
  }
  if (m < 1440) {
    const t = Math.round(m);
    if (t < 1440) {
      const h = Math.floor(t / 60);
      const r = t % 60;
      return r === 0 ? `${h} h` : `${h} h ${r} min`;
    }
  }
  const hh = Math.round(m / 60);
  const d = Math.floor(hh / 24);
  const r = hh % 24;
  return r === 0 ? `${d} d` : `${d} d ${r} h`;
}

export const fmtTimeout = (ms: number): string => `${dropZeros((finite(ms) / 1000).toFixed(1))} s`;

export function simulate(raw: SimInput): SimResult {
  const b = clamp(Math.round(finite(raw.load) / 5) * 5, 50, 200);
  const retryMode: RetryMode = raw.retries in RETRIES ? raw.retries : 'none';
  const { a, k } = RETRIES[retryMode];
  const n = Math.pow(a, k);
  const t = (T_OPTIONS as readonly number[]).includes(raw.timeoutMs) ? raw.timeoutMs : 1000;
  const shed = !!raw.shed;

  /* 2. Regime */
  let regime: Regime;
  let x = b;
  let passes = 0;
  if (!shed && b >= C) regime = 'SATURATED';
  else if (shed && b > SHED_CAP) regime = 'SHED';
  else {
    regime = 'QUEUE';
    for (let i = 0; i < MAX_PASSES; i++) {
      passes = i + 1;
      const next = finite(b * amp(late(x, t), a, k), C * 100);
      if (!shed && next >= C) {
        regime = 'SATURATED';
        x = next;
        break;
      }
      if (shed && next > SHED_CAP) {
        regime = 'SHED';
        x = next;
        break;
      }
      if (Math.abs(next - x) < 1e-9) {
        x = next;
        break;
      }
      x = next;
    }
  }

  /* 3. Outputs */
  let offered = b;
  let admitted = b;
  let rho = 0;
  let good = 0;
  let wasted = 0;
  let finished = 0;
  let shedRate = 0;
  let f = 0;
  let latencyMs: number | null = S;

  if (regime === 'SHED') {
    const c = SHED_CAP * (1 - late(SHED_CAP, t));
    if (1 - c / b <= 0) {
      // not reachable on allowed inputs; guard
      regime = 'QUEUE';
      x = Math.min(x, SHED_CAP);
    } else {
      f = Math.pow(1 - c / b, 1 / n);
      offered = c / (1 - f);
      admitted = SHED_CAP;
      rho = 0.8;
      latencyMs = S / (1 - rho);
      good = c;
      shedRate = offered - SHED_CAP;
      finished = SHED_CAP;
      wasted = SHED_CAP * late(SHED_CAP, t);
    }
  }
  if (regime === 'SATURATED') {
    offered = b * n;
    admitted = C;
    rho = 1;
    latencyMs = null;
    good = 0;
    finished = C;
    wasted = C;
    shedRate = 0;
    f = 1;
  } else if (regime === 'QUEUE') {
    offered = x;
    admitted = x;
    rho = x / C;
    latencyMs = S / (1 - rho);
    f = late(x, t);
    good = x * (1 - f);
    wasted = x * f;
    finished = x;
  }

  offered = finite(offered);
  admitted = finite(admitted);
  rho = clamp(rho, 0, 1);
  good = finite(good);
  wasted = finite(wasted);
  finished = finite(finished);
  shedRate = Math.max(0, finite(shedRate));
  f = clamp(f, 0, 1);
  if (latencyMs !== null) latencyMs = latencyMs > LAT_MAX_MS ? null : finite(latencyMs, LAT_MAX_MS);
  const saturated = latencyMs === null;

  /* 4. SLO numbers */
  const amplification = finite(offered / b, 1);
  const userFail = clamp(1 - good / b, 0, 1);
  const burn = finite(userFail / ALLOWED);
  const exhaustMin = burn > 1 ? finite(MONTH_MIN / burn, MONTH_MIN) : null;
  const alert: Alert = burn > PAGE_BURN ? 'page' : burn > 1 ? 'ticket' : 'none';

  /* Text helpers */
  const bTxt = fmtRate(b);
  const tTxt = fmtTimeout(t);
  const offeredTxt = fmtRate(offered);
  const ampTxt = fmtAmp(amplification);
  const exhaustTxt = exhaustMin === null ? 'the month' : fmtDuration(exhaustMin);
  const burnTxt = fmtBurn(burn);
  const failTxt = fmtFail(userFail);
  const goodTxt = fmtRate(good);
  const wastedTxt = fmtRate(wasted);
  const shedTxt = fmtRate(shedRate);
  const rhoTxt = fmtUtil(rho);
  const latTxt = latencyMs === null ? '>5 s (saturated)' : fmtMs(latencyMs);

  /* Metrics */
  const metrics: Metric[] = [];
  metrics.push({
    label: 'Load the server sees',
    value: `${offeredTxt}/s · ${ampTxt} your users' ${bTxt}/s`,
    tone: amplification <= 1.1 ? 'ok' : amplification <= 2 ? 'warn' : 'bad',
    hint: `users' requests plus retries: ${a} attempt${a === 1 ? '' : 's'} per layer × ${k} layer${k === 1 ? '' : 's'}, up to ${n}×`,
  });
  metrics.push({
    label: 'Server busy',
    value: saturated ? '100% · queue growing (saturated)' : regime === 'SHED' ? `80% · shedding ${shedTxt}/s with fast 503s` : rhoTxt,
    tone: saturated ? 'bad' : regime === 'SHED' ? 'ok' : rho <= 0.8 + 1e-9 ? 'ok' : 'warn',
    hint: 'finished work ÷ 100 requests/s capacity',
  });
  metrics.push({
    label: 'Typical latency',
    value: latTxt,
    tone: latencyMs === null ? 'bad' : Math.round(latencyMs) <= 100 ? 'ok' : latencyMs <= 500 ? 'warn' : 'bad',
    hint:
      latencyMs === null
        ? '20 ms ÷ (1 − 1): the queue never drains'
        : `20 ms ÷ (1 − ${dropZeros(rho.toFixed(4))})${regime === 'SHED' ? '; rejected requests get a 503 in ~1 ms' : ''}`,
  });
  metrics.push({
    label: 'Goodput',
    value: `${goodTxt}/s answered in time · ${fmtRate(finished)}/s finished`,
    tone: good <= 0 ? 'bad' : userFail <= ALLOWED ? 'ok' : 'warn',
    hint: `finished minus work for callers who already gave up (${wastedTxt}/s)`,
  });
  metrics.push({
    label: 'Users failed (SLI)',
    value: `${failTxt} · SLO allows 0.1%`,
    tone: userFail <= ALLOWED ? 'ok' : userFail <= 0.015 ? 'warn' : 'bad',
    hint: `1 − goodput ÷ ${bTxt}/s; a retried request counts once`,
  });
  metrics.push({
    label: 'Error budget',
    value: `${burnTxt} burn · ${exhaustMin === null ? 'lasts the month' : `gone in ${exhaustTxt}`}`,
    tone: burn <= 1 ? 'ok' : burn <= PAGE_BURN ? 'warn' : 'bad',
    hint: 'page above 15×, ticket above 1×',
  });

  /* Events */
  const events: string[] = [];
  if (regime === 'SATURATED') {
    events.push(
      `${offeredTxt}/s arrive and only 100/s can be finished: the line grows by ${fmtRate(Math.max(0, offered - C))} every second, so soon every request waits longer than the ${tTxt} timeout.`,
    );
    events.push(
      'The server still finishes 100 requests a second, but every answer arrives after its caller gave up: throughput 100/s, goodput 0/s.',
    );
    if (n > 1) {
      events.push(
        `Every attempt times out, so every layer uses all its attempts: ${bTxt}/s from users become ${bTxt} × ${n} = ${offeredTxt}/s. The retries are what keep it down even if users stop clicking.`,
      );
      if (b < C) {
        events.push(
          `Your users alone (${bTxt}/s) fit under 100/s, but the first timeouts triggered retries, the retries pushed the server past 100%, and then everything timed out: a retry storm.`,
        );
      }
    }
  } else {
    const wait = latencyMs === null ? 0 : latencyMs - S;
    events.push(
      `The server is ${rhoTxt} busy: a request typically takes 20 ms ÷ (1 − ${dropZeros(rho.toFixed(4))}) = ${latTxt}, of which ${fmtInt(wait)} ms is waiting in line.`,
    );
    if (regime === 'QUEUE' && rho > 0.8 + 1e-9) {
      events.push('Above 80% busy the wait grows fast: 80% → 100 ms, 90% → 200 ms, 95% → 400 ms. A small spike from here costs a lot.');
    }
    if (regime === 'QUEUE' && f > 0.001) {
      events.push(
        `${fmtFail(f)} of requests take longer than the ${tTxt} timeout because of the queue; their callers give up, but the server still finishes them: ${wastedTxt}/s of wasted work.`,
      );
    }
    if (regime === 'QUEUE' && n > 1 && amplification > 1.001) {
      events.push(
        `Retries add ${fmtRate(offered - b)}/s (${ampTxt}). With spare capacity they turn ${fmtFail(f)} failed attempts into ${failTxt} failed users: worth it here.`,
      );
    }
    if (regime === 'SHED') {
      events.push(
        `The front door admits 80/s and answers the other ${shedTxt}/s with a 503 in about 1 ms, using no server time: the 80 admitted stay at 100 ms, so ${goodTxt}/s are answered in time instead of 0.`,
      );
      if (n > 1) {
        events.push(
          `Clients retry the 503s immediately: ${shedTxt}/s of rejections are mostly retries. Honouring Retry-After with backoff (F15) would cut that load without changing goodput. (Counting attempts instead of users, ${fmtFail(f)} of attempts fail; the SLI counts ${failTxt} of users.)`,
        );
      }
      events.push(
        `Shedding protects the server from total load; it can't serve more than 80/s. To fail fewer than ${failTxt} of users, add capacity (F03) or switch off nice-to-have work.`,
      );
    }
  }
  if (t === 500 && f > 0.01) {
    events.push(
      'A 0.5 s timeout counts requests that would have finished in 0.6 s as failures, and each one is retried: a timeout too tight for the queue makes its own load.',
    );
  }
  if (alert === 'page') {
    events.push(`Burn rate ${burnTxt}: at this rate the month's error budget is gone in ${exhaustTxt}. Page a person now.`);
  } else if (alert === 'ticket') {
    events.push(`Burn rate ${burnTxt}: the budget would run out in ${exhaustTxt}, before the month ends. Open a ticket; nobody needs to wake up.`);
  } else {
    events.push(`Burn rate ${burnTxt}: under budget. A CPU or queue spike here goes on the dashboard, not the pager.`);
  }

  return {
    regime, b, a, k, n, t, shed, offered, amplification, admitted, rho, latencyMs, f, good, wasted, finished,
    shedRate, userFail, burn, exhaustMin, alert, passes, metrics, events,
  };
}
