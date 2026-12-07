export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';

export interface SimInput {
  jobs: number; // N, 1,000 to 50,000 step 1,000
  workers: number; // W, 1 to 100
  spreadMin: number; // S: one of S_OPTIONS (minutes)
  pollMs: number; // one of P_OPTIONS (milliseconds)
}

export interface Metric {
  label: string;
  value: string;
  tone: Tone;
  hint?: string;
}

export interface SimResult {
  n: number;
  w: number;
  s: number;
  pms: number;
  p: number;
  r: number;
  dueRate: number | null;
  util: number | null;
  busyS: number;
  batchS: number;
  backlogS: number;
  worstS: number;
  avgS: number;
  pollQps: number;
  pollUtil: number;
  saturated: boolean;
  crashLateS: number;
  needW: number;
  metrics: Metric[];
  events: string[];
}

// All constants are indicative toy numbers.
export const JOB_S = 2;
export const LEASE_S = 300;
export const POLL_CAP = 500;
export const LATE_OK_S = 900;
export const S_OPTIONS = [0, 5, 30, 60] as const;
export const P_OPTIONS = [100, 1000, 10000, 60000] as const;

export const DEFAULTS: SimInput = { jobs: 10000, workers: 10, spreadMin: 0, pollMs: 10000 };

function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, finite(n, lo)));
}

export const fmtInt = (n: number): string => Math.round(finite(n)).toLocaleString('en-US');

/** Whole numbers with commas when integral, otherwise 1 decimal. */
export const fmtRate = (n: number): string => {
  const v = finite(n);
  return Math.abs(v - Math.round(v)) < 1e-9 ? fmtInt(v) : v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
};

export const fmtPct = (x: number): string => `${(finite(x) * 100).toFixed(1)}%`;

/** Duration: ms under 1 s; seconds under 1 min; m s under 1 h; h min above. */
export function fmtDur(sec: number): string {
  const s = Math.max(0, finite(sec));
  if (s < 1) return `${Math.round(s * 1000)} ms`;
  if (s < 59.95) return `${String(Number(s.toFixed(1)))} s`;
  if (s < 3600) {
    const t = Math.round(s);
    if (t >= 3600) return '1 h';
    const m = Math.floor(t / 60);
    const r = t % 60;
    return r === 0 ? `${m} min` : `${m} min ${r} s`;
  }
  const t = Math.round(s / 60);
  const h = Math.floor(t / 60);
  const m = t % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** Poll interval label in seconds, e.g. "0.1 s", "60 s". */
export const fmtPollS = (p: number): string => `${String(Number(finite(p).toFixed(1)))} s`;

export const fmtSpread = (s: number): string => (s === 0 ? '0 min' : `${s} min`);

export function simulate(raw: SimInput): SimResult {
  const n = clamp(Math.round(finite(raw.jobs) / 1000) * 1000, 1000, 50000);
  const w = clamp(Math.round(finite(raw.workers)), 1, 100);
  const s = (S_OPTIONS as readonly number[]).includes(raw.spreadMin) ? raw.spreadMin : 0;
  const pms = (P_OPTIONS as readonly number[]).includes(raw.pollMs) ? raw.pollMs : 10000;
  const p = pms / 1000;

  // 1. Throughput and due rate
  const r = (w * 60) / JOB_S;
  const dueRate = s > 0 ? n / s : null;
  const util = dueRate === null ? null : dueRate / r;

  // 2. Batch time and lateness
  const busyS = finite((n * JOB_S) / w);
  const batchS = Math.max(busyS, s * 60);
  const backlogS = Math.max(0, busyS - s * 60);
  const worstS = finite(backlogS + p);
  const avgS = finite(backlogS / 2 + p / 2);

  // 3. Polling load
  const pollQps = finite((w * 1000) / pms);
  const pollUtil = pollQps / POLL_CAP;
  const saturated = pollQps > POLL_CAP;

  // 4. One crashed worker
  const crashLateS = LEASE_S + p;

  // 5. Workers needed for "every job starts within 15 minutes"
  const needW = Math.ceil(finite((n * JOB_S) / (LATE_OK_S + s * 60 - p), 1));

  const lateTone = (x: number): Tone => (x <= 60 ? 'ok' : x <= 900 ? 'warn' : 'bad');
  const nTxt = fmtInt(n);
  const rTxt = fmtRate(r);
  const pTxt = fmtPollS(p);

  const metrics: Metric[] = [];
  if (dueRate === null || util === null) {
    metrics.push({
      label: 'Due vs throughput',
      value: `${nTxt} due at 00:00:00 · workers do ${rTxt}/min`,
      tone: 'bad',
      hint: `${w} workers × 60 ÷ 2 s`,
    });
  } else {
    metrics.push({
      label: 'Due vs throughput',
      value: `${fmtRate(dueRate)}/min due · workers do ${rTxt}/min (${fmtPct(util)})`,
      tone: util <= 0.8 ? 'ok' : util <= 1 ? 'warn' : 'bad',
      hint: `${w} workers × 60 ÷ 2 s`,
    });
  }
  metrics.push({
    label: 'Midnight batch takes',
    value: fmtDur(batchS),
    tone: 'neutral',
    hint: `max(${nTxt} × 2 s ÷ ${w} workers, ${s} min spread)`,
  });
  metrics.push({
    label: 'Worst lateness',
    value: fmtDur(worstS),
    tone: lateTone(worstS),
    hint: `backlog ${fmtDur(backlogS)} + up to ${pTxt} waiting for a poll`,
  });
  metrics.push({ label: 'Average lateness', value: fmtDur(avgS), tone: lateTone(avgS) });
  metrics.push({
    label: 'Polling load (all day)',
    value: saturated
      ? `${fmtRate(pollQps)} queries/s · database overloaded (saturated)`
      : `${fmtRate(pollQps)} ${pollQps === 1 ? 'query' : 'queries'}/s · ${fmtPct(pollUtil)} of ${POLL_CAP}`,
    tone: saturated ? 'bad' : pollUtil <= 0.5 ? 'ok' : 'warn',
    hint: `${w} workers ÷ ${pTxt}`,
  });
  metrics.push({
    label: 'If one worker crashes',
    value: `1 job re-runs · up to ${fmtDur(crashLateS)} late`,
    tone: 'neutral',
    hint: `its 5-min lease must expire, then the next poll (≤ ${pTxt}) claims it; it may have half-run, so it checks its idempotency key`,
  });

  const events: string[] = [];
  events.push(`${w} workers each finish one 2-second job at a time: ${w} × 30 = ${rTxt} jobs a minute.`);
  if (dueRate === null || util === null) {
    events.push(
      `All ${nTxt} jobs have next_run_at = 00:00:00, so they fall due in the same second: workers take them one after another for ${fmtDur(batchS)}, and the last starts ${fmtDur(worstS)} late. Jobs that don't need the exact minute can be spread over a window for free.`,
    );
  } else if (util > 1) {
    events.push(
      `${nTxt} jobs over ${s} min is ${fmtRate(dueRate)}/min, more than the ${rTxt}/min the workers finish: a backlog grows by ${fmtRate(dueRate - r)} every minute, and the job due at the end of the window starts ${fmtDur(backlogS)} late.`,
    );
  } else {
    events.push(
      `Spread over ${s} min, ${fmtRate(dueRate)}/min fall due and workers finish ${rTxt}/min: they keep up, so each job waits only for the next poll (up to ${pTxt}).`,
    );
    if (util > 0.8) {
      events.push(`Workers are ${fmtPct(util)} busy during the window: a few slow jobs or one crashed worker will start a backlog.`);
    }
  }
  if (worstS > LATE_OK_S) {
    events.push(
      `The last job starts more than 15 minutes late: you'd need ${fmtInt(needW)} workers for this spread, or a longer spread with the workers you have.`,
    );
  }
  if (saturated) {
    events.push(
      `${w} workers each asking every ${pTxt} = ${fmtRate(pollQps)} queries/s, but the database can spare ${POLL_CAP}/s: overloaded. Every claim slows down and the app's own queries wait. Polling every 1 s would make jobs at most 1 s late.`,
    );
  } else if (pollUtil > 0.5) {
    events.push(
      `Polling uses ${fmtPct(pollUtil)} of the database's budget just to ask 'anything due?', almost always hearing 'no'. A longer interval costs at most that many seconds of lateness.`,
    );
  }
  if (pms === 60000) {
    events.push(
      "With a 60 s poll, a job due at 00:00:00 can start at 00:01:00: fine for a nightly report, too late for a 'your class starts in 1 minute' reminder.",
    );
  }
  events.push(
    `If a worker dies mid-job, its claim stays until the 5-minute lease runs out; then the next poll hands the job to another worker, up to ${fmtDur(crashLateS)} late. It may have already sent its email, so the job checks its idempotency key before acting.`,
  );

  return {
    n, w, s, pms, p, r, dueRate, util, busyS, batchS, backlogS, worstS, avgS,
    pollQps, pollUtil, saturated, crashLateS, needW, metrics, events,
  };
}
