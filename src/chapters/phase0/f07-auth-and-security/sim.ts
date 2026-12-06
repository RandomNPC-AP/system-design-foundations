export type Mechanism = 'session' | 'jwt';
export type RequestRate = 100 | 1000 | 10000 | 100000;
export type Lifetime = 1 | 5 | 15 | 60 | 1440;

export interface SimInput {
  mechanism: Mechanism;
  rps: RequestRate;
  lifetimeMin: Lifetime;
  attempts: number; // 0-20, 0 = no limit
}

export type Tone = 'ok' | 'warn' | 'bad';

export interface SimResult {
  users: number;
  lookupsPerReq: number;
  storeLookups: number;
  storeLookupsLabel: string;
  storePct: number;
  storeLoadLabel: string;
  saturated: boolean;
  revocationLabel: string;
  revocationMin: number;
  refreshLabel: string;
  savedLabel: string;
  guessesPerDay: number;
  guessesLabel: string;
  listTimeSec: number;
  listTimeLabel: string;
  edgeBurst: number | null;
  edgeLabel: string;
  events: string[];
}

/** Indicative toy constants (see spec). */
export const SECS_PER_REQ = 10;
export const STORE_CAP = 50000;
export const ATTACKER_GPS = 100;
export const LIST = 10000;
export const MIN_PER_DAY = 1440;
export const SEC_PER_DAY = 86400;
const PCT_CEILING = 999;

function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, finite(n, lo)));
}

function commas(n: number): string {
  return Math.round(finite(n)).toLocaleString('en-US');
}

export function fmtRate(n: number): string {
  const v = finite(n);
  if (v < 1) return `${v.toFixed(2)}/s`;
  if (v < 100) return `${v.toFixed(1)}/s`;
  return `${commas(v)}/s`;
}

export function fmtPercent(n: number): string {
  const v = finite(n);
  if (v < 0.01) return '<0.01%';
  if (v < 10) return `${v.toFixed(1)}%`;
  return `${commas(v)}%`;
}

function fmtDuration(sec: number): string {
  const s = finite(sec);
  if (s < 120) return `${commas(s)} s`;
  if (s < 120 * 60) return `${commas(s / 60)} min`;
  if (s < 48 * 3600) return `${(s / 3600).toFixed(1)} h`;
  return `${(s / 86400).toFixed(1)} days`;
}

function fmtRefresh(n: number): string {
  const v = finite(n);
  return v < 1 ? v.toFixed(2) : Number.isInteger(v) ? String(v) : v.toFixed(1);
}

export function simulate(input: SimInput): SimResult {
  const R = ([100, 1000, 10000, 100000] as number[]).includes(input.rps) ? input.rps : 1000;
  const L = Math.max(finite(input.lifetimeMin, 1), 1);
  const A = clamp(Math.round(finite(input.attempts)), 0, 20);
  const jwt = input.mechanism === 'jwt';

  const U = R * SECS_PER_REQ;

  let lookupsPerReq = 1;
  let storeLookups: number = R;
  let refreshLabel = '— (sessions don’t refresh)';
  let revocationMin = 0;
  let revocationLabel = '≈ 0 (next request)';
  let savedLabel = '—';
  let refreshPerUserHr = 0;
  let savingsX: number | null = null;

  if (jwt) {
    lookupsPerReq = 0;
    const refreshPerSec = finite(U / (L * 60));
    storeLookups = refreshPerSec;
    refreshPerUserHr = finite(60 / L);
    revocationMin = L;
    savingsX = storeLookups > 0 ? finite(R / storeLookups) : null;
    refreshLabel = `${fmtRefresh(refreshPerUserHr)} per user per hour`;
    revocationLabel = L >= 1440 ? 'up to 24 h (1,440 min)' : `up to ${fmtDuration(L * 60)}`;
    savedLabel = savingsX === null ? '—' : `${commas(savingsX)}×`;
  }
  storeLookups = finite(storeLookups);

  const storePct = clamp(finite((storeLookups / STORE_CAP) * 100, PCT_CEILING), 0, PCT_CEILING);
  const saturated = storePct >= 100;
  const storeLoadLabel = saturated
    ? storePct >= PCT_CEILING
      ? '>999% (saturated)'
      : `${commas(storePct)}% (saturated)`
    : fmtPercent(storePct);

  let guessesPerDay: number;
  let listTimeSec: number;
  let edgeBurst: number | null;
  if (A === 0) {
    guessesPerDay = ATTACKER_GPS * SEC_PER_DAY;
    listTimeSec = LIST / ATTACKER_GPS;
    edgeBurst = null;
  } else {
    guessesPerDay = A * MIN_PER_DAY;
    listTimeSec = (LIST / A) * 60;
    edgeBurst = 2 * A;
  }
  guessesPerDay = finite(guessesPerDay);
  listTimeSec = finite(listTimeSec);

  const events: string[] = [];
  const listTime = fmtDuration(listTimeSec);

  if (!jwt) {
    events.push(
      `Every request costs 1 store lookup: ${commas(R)}/s on the session store (${fmtPercent(storePct)} of its ~50,000/s indicative capacity). Logging out deletes the row, so a stolen session id stops working on its next request.`,
    );
    if (saturated) {
      events.push(
        `Saturated: the session store handles about 50,000 lookups/s (indicative) and is asked for ${commas(R)}/s, so every request queues behind its identity check. Add store capacity, or move to short-lived tokens.`,
      );
    }
    if (input.lifetimeMin !== 15) {
      events.push('Token lifetime only applies to JWTs; a server session lasts until it is deleted or its idle timeout ends.');
    }
  } else {
    events.push(
      `Servers check each token's signature and expiry themselves: 0 lookups per request. The lookups moved to refreshes: ${commas(U)} users × ${fmtRefresh(refreshPerUserHr)} per hour = ${fmtRate(storeLookups)}, ${savingsX === null ? '—' : commas(savingsX)}× fewer than sessions.`,
    );
    events.push(
      `A stolen access token keeps working for up to ${commas(L)} min after you revoke it: servers only check the signature and \`exp\`, they never ask the store. Deleting the refresh token stops the next renewal, not this token.`,
    );
    if (L >= 1440) {
      events.push(
        'Day-long access tokens: a stolen phone’s token works for up to 24 h after you revoke it. Keep access tokens to 5–15 min and let a refresh token renew them.',
      );
    }
    if (L <= 1) {
      events.push(
        `1-minute tokens: each user refreshes 60 times an hour (${fmtRate(storeLookups)} across the fleet), so the store carries ${fmtPercent(storePct)} of its capacity again; you've rebuilt much of a session's cost.`,
      );
    }
    if (saturated) {
      events.push(
        `Saturated: refreshes ask the session store for ${fmtRate(storeLookups)} against its ~50,000/s indicative capacity.`,
      );
    }
  }

  if (A === 0) {
    events.push(
      'No login limit: one script can try about 100 passwords a second (indicative), so the 10,000 most common passwords are tried on an account in 100 s.',
    );
  } else {
    events.push(
      `Limit ${A}/min per account: at most ${commas(A * MIN_PER_DAY)} guesses a day, so the 10,000-password list takes ${listTime}.`,
    );
    events.push(
      `Fixed-window edge: ${A} attempts at 10:00:59 and ${A} more at 10:01:00 are all allowed, ${2 * A} in 2 s, because the counter restarts at 0 each minute. A token bucket (F33) smooths this; the daily total is unchanged.`,
    );
    if (A > 10) {
      events.push(
        `${A} tries a minute is ${commas(A * MIN_PER_DAY)} guesses a day per account; real users rarely mistype more than a few times in a row.`,
      );
    }
  }

  return {
    users: U,
    lookupsPerReq,
    storeLookups,
    storeLookupsLabel: fmtRate(storeLookups),
    storePct,
    storeLoadLabel,
    saturated,
    revocationLabel,
    revocationMin,
    refreshLabel,
    savedLabel,
    guessesPerDay,
    guessesLabel: commas(guessesPerDay),
    listTimeSec,
    listTimeLabel: listTime,
    edgeBurst,
    edgeLabel: edgeBurst === null ? '— (no limit)' : `${edgeBurst} in 2 s`,
    events,
  };
}
