export type Safeguards = 'none' | 'dedupe' | 'lanes' | 'both';
export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';

export interface SimInput {
  n: number; // recipients, 1,000-50,000
  r: number; // provider limit per second, one of R_OPTIONS
  fp: number; // temporary failure percent, 0-50
  mode: Safeguards;
}

export interface Metric {
  label: string;
  value: string;
  tone: Tone;
  hint?: string;
}

export interface Wave {
  index: number; // 1-4
  start: number;
  end: number;
  count: number;
}

export interface SimResult {
  n: number;
  r: number;
  fp: number;
  mode: Safeguards;
  dedupe: boolean;
  lanes: boolean;
  s: number;
  throttled: boolean;
  redelivered: number;
  dup: number;
  skipped: number;
  fails: number[]; // F[0..4]
  retries: number;
  dead: number;
  accepted: number;
  attempts: number;
  waves: Wave[];
  totalS: number;
  firstPassS: number;
  urgentWaitS: number;
  aheadOfCode: number;
  expired: boolean;
  delivered: number;
  opened: number;
  metrics: Metric[];
  events: string[];
}

// All constants are indicative toy numbers.
export const WORKER_CAP = 400;
export const R_OPTIONS = [50, 100, 200, 500] as const;
export const MAX_ATTEMPTS = 4;
export const BACKOFF_S = [1, 2, 4] as const;
export const CRASH_AT_S = 5;
export const CRASH_BATCH = 200;
export const URGENT_AT_S = 10;
export const URGENT_GOAL_S = 5;
export const CODE_TTL_S = 60;
export const BROADCAST_GOAL_S = 60;
export const DEVICE_PCT = 90;
export const OPEN_PCT = 10;

export const DEFAULTS: SimInput = { n: 10_000, r: 100, fp: 0, mode: 'none' };

function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, finite(n, lo)));
}

export const fmtInt = (n: number): string => Math.round(finite(n)).toLocaleString('en-US');

/** Seconds with 1 decimal, plus minutes when at least 120 s. */
export function fmtTime(s: number): string {
  const v = finite(s);
  return v >= 120 ? `${v.toFixed(1)} s (\u2248 ${(v / 60).toFixed(1)} min)` : `${v.toFixed(1)} s`;
}

/** Whole seconds drop the decimal. */
const fmtWait = (s: number): string => {
  const v = finite(s);
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
};

export function simulate(input: SimInput): SimResult {
  const n = clamp(Math.round(finite(input.n, 10_000) / 1000) * 1000, 1000, 50_000);
  const r = (R_OPTIONS as readonly number[]).includes(input.r) ? input.r : 100;
  const fp = clamp(Math.round(finite(input.fp, 0) / 5) * 5, 0, 50);
  const mode: Safeguards =
    input.mode === 'dedupe' || input.mode === 'lanes' || input.mode === 'both' ? input.mode : 'none';
  const dedupe = mode === 'dedupe' || mode === 'both';
  const lanes = mode === 'lanes' || mode === 'both';

  // 1. Send rate
  const s = Math.max(1, Math.min(r, WORKER_CAP));
  const throttled = r < WORKER_CAP;

  // 2. Duplicates from the crash
  const redelivered = Math.min(CRASH_BATCH, n, s * CRASH_AT_S);
  const dup = dedupe ? 0 : redelivered;
  const skipped = dedupe ? redelivered : 0;

  // 3. Retry waves
  const fails: number[] = [n];
  for (let k = 1; k <= MAX_ATTEMPTS; k++) fails.push(Math.round(finite((fails[k - 1] * fp) / 100)));
  const retries = fails[1] + fails[2] + fails[3];
  const dead = fails[4];
  const accepted = n - dead;
  const attempts = n + dup + retries;

  // 4. Timing
  const waves: Wave[] = [];
  const count1 = n + dup;
  waves.push({ index: 1, start: 0, end: finite(count1 / s), count: count1 });
  for (let k = 2; k <= MAX_ATTEMPTS; k++) {
    if (fails[k - 1] <= 0) break;
    const start = waves[k - 2].end + BACKOFF_S[k - 2];
    waves.push({ index: k, start, end: finite(start + fails[k - 1] / s), count: fails[k - 1] });
  }
  const totalS = waves[waves.length - 1].end;
  const firstPassS = finite(n / s);

  // 5. Urgent login code
  let urgentWaitS = 0;
  let aheadOfCode = 0;
  if (!lanes) {
    const w = waves.find((x) => x.start <= URGENT_AT_S && URGENT_AT_S < x.end);
    if (w) {
      urgentWaitS = finite(w.end - URGENT_AT_S);
      aheadOfCode = finite(urgentWaitS * s);
    }
  }
  const expired = urgentWaitS > CODE_TTL_S;

  // 6. Funnel
  const delivered = Math.round(finite((accepted * DEVICE_PCT) / 100));
  const opened = Math.round(finite((delivered * OPEN_PCT) / 100));

  // Events
  const events: string[] = [];
  if (throttled) {
    events.push(
      `The provider accepts ${r}/s and your workers could send 400/s, so the provider is the bottleneck: ${fmtInt(n)} \u00f7 ${r} = ${fmtWait(firstPassS)} s for the first pass. More workers won't help; a higher provider limit would.`,
    );
  } else {
    events.push(
      `The provider would take ${r}/s, but your 4 workers send 400/s: now your workers are the limit, and adding one would help.`,
    );
  }
  if (dup > 0) {
    events.push(
      `A worker crashed at 5 s after the provider accepted ${dup} messages but before it told the queue 'done'. The queue handed them out again (at least once, F14), so ${dup} students got the alert twice. A dedupe key per (user, event) would skip them.`,
    );
  }
  if (skipped > 0) {
    events.push(
      `The crashed worker's ${skipped} messages were handed out again, but each (user, event) key was already in the sent table, so all ${skipped} were skipped: 0 duplicates and ${skipped} fewer provider sends.`,
    );
  }
  if (fails[1] > 0) {
    events.push(
      `${fp}% of sends failed with 'try again later' on every attempt: retry waves of ${fmtInt(fails[1])}, ${fmtInt(fails[2])} and ${fmtInt(fails[3])} after waits of 1 s, 2 s and 4 s, spending ${fmtInt(retries)} extra sends of the provider's limit.`,
    );
  } else {
    events.push('No temporary failures: every send was accepted on the first try, so there are no retry waves.');
  }
  if (dead > 0) {
    events.push(
      `${fmtInt(dead)} notifications failed all 4 attempts and went to the dead-letter list, to be checked by a person or retried later instead of looping forever.`,
    );
  }
  if (!lanes) {
    if (urgentWaitS > CODE_TTL_S) {
      events.push(
        `The login code arrived at 10 s behind ${fmtInt(aheadOfCode)} broadcast messages in the same queue and waited ${fmtWait(urgentWaitS)} s, past its 60 s expiry. A separate priority lane lets it go next.`,
      );
    } else if (urgentWaitS > URGENT_GOAL_S) {
      events.push(
        `The login code waited ${fmtWait(urgentWaitS)} s behind ${fmtInt(aheadOfCode)} broadcast messages: it still works, but the student stared at the login screen far longer than 5 s.`,
      );
    } else if (urgentWaitS === 0) {
      events.push(
        "The broadcast's queue was empty when the login code arrived at 10 s, so it went straight out; with a bigger broadcast it would have waited.",
      );
    }
  } else {
    events.push(
      'The login code has its own lane that workers always check first, so it took the next free send slot instead of waiting behind the broadcast.',
    );
  }
  if (totalS > BROADCAST_GOAL_S) {
    const extra = Math.max(0, totalS - firstPassS);
    events.push(
      `The last student got the broadcast after ${fmtWait(Math.round(totalS * 10) / 10)} s: recipients \u00f7 send rate = ${fmtWait(firstPassS)} s, plus ${(Math.round(extra * 10) / 10).toFixed(1)} s of retries, waits${dup > 0 ? ' and duplicates' : ''}.`,
    );
  }
  events.push(
    `${fmtInt(accepted)} accepted, about 90% reach a phone (${fmtInt(delivered)}) and about 10% of those are opened (${fmtInt(opened)}): 'sent' is not 'seen' (indicative rates).`,
  );

  // Metrics
  const totalTone: Tone = totalS <= 60 ? 'ok' : totalS <= 300 ? 'warn' : 'bad';
  const deadTone: Tone = dead === 0 ? 'ok' : dead <= n * 0.001 ? 'warn' : 'bad';
  const waitLabel = lanes
    ? '0 s \u00b7 own lane'
    : expired
      ? `${fmtWait(urgentWaitS)} s \u00b7 expired (60 s code)`
      : `${fmtWait(urgentWaitS)} s`;
  const waitTone: Tone = urgentWaitS <= URGENT_GOAL_S ? 'ok' : urgentWaitS <= CODE_TTL_S ? 'warn' : 'bad';

  const metrics: Metric[] = [
    {
      label: 'Time to send everything',
      value: fmtTime(totalS),
      tone: totalTone,
      hint: `first pass ${fmtInt(n)} \u00f7 ${s} = ${fmtWait(firstPassS)} s, then retries and waits`,
    },
    {
      label: 'Send rate',
      value: throttled ? `${s}/s \u00b7 provider throttled (saturated)` : '400/s \u00b7 worker-limited',
      tone: throttled ? 'warn' : 'ok',
      hint: throttled ? 'your workers could do 400/s' : undefined,
    },
    {
      label: 'Retries and dead letters',
      value: `${fmtInt(retries)} retries \u00b7 ${fmtInt(dead)} dead-lettered`,
      tone: deadTone,
      hint: `waves ${fmtInt(fails[1])}, ${fmtInt(fails[2])}, ${fmtInt(fails[3])} after 1, 2, 4 s`,
    },
    {
      label: 'Duplicate notifications',
      value: dup > 0 ? fmtInt(dup) : `0 \u00b7 ${fmtInt(skipped)} skipped by dedupe key`,
      tone: dup > 0 ? 'bad' : 'ok',
    },
    { label: 'Login code waits', value: waitLabel, tone: waitTone },
    {
      label: 'Funnel',
      value: `${fmtInt(accepted)} sent \u00b7 ${fmtInt(delivered)} delivered \u00b7 ${fmtInt(opened)} opened`,
      tone: 'neutral',
      hint: `provider sends used ${fmtInt(attempts)}`,
    },
  ];

  return {
    n, r, fp, mode, dedupe, lanes, s, throttled, redelivered, dup, skipped, fails, retries, dead, accepted,
    attempts, waves, totalS, firstPassS, urgentWaitS, aheadOfCode, expired, delivered, opened, metrics, events,
  };
}
