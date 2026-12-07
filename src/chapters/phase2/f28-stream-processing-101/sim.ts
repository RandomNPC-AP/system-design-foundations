export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';
export type WindowKind = 'tumbling' | 'sliding';
export type Basis = 'processing' | 'event';
export type Lateness = '0' | '30' | '120';
export type CrashMode = 'none' | 'noCkpt' | 'ckptAppend' | 'ckptUpsert';

export interface SimInput {
  window: WindowKind;
  basis: Basis;
  lateness: Lateness;
  crash: CrashMode;
}

export interface Tap {
  id: number;
  user: 'ana' | 'ben' | 'chen';
  et: number; // event time, seconds after 10:00:00
  at: number; // arrival time, seconds after 10:00:00
  note: string;
}

// All constants are indicative toy numbers; times are seconds after 10:00:00.
export const TAPS: readonly Tap[] = [
  { id: 1, user: 'ana', et: 5, at: 6, note: '' },
  { id: 2, user: 'chen', et: 12, at: 13, note: '' },
  { id: 3, user: 'chen', et: 20, at: 22, note: '' },
  { id: 4, user: 'ana', et: 25, at: 26, note: '' },
  { id: 5, user: 'ben', et: 30, at: 180, note: 'on the metro, no signal' },
  { id: 6, user: 'chen', et: 50, at: 52, note: '' },
  { id: 7, user: 'ana', et: 58, at: 64, note: 'crosses a minute boundary' },
  { id: 8, user: 'ana', et: 65, at: 66, note: '' },
  { id: 9, user: 'chen', et: 75, at: 76, note: '' },
  { id: 10, user: 'ana', et: 70, at: 270, note: 'phone in flight mode' },
  { id: 11, user: 'ana', et: 100, at: 101, note: '' },
  { id: 12, user: 'chen', et: 112, at: 135, note: 'weak Wi-Fi' },
  { id: 13, user: 'ben', et: 125, at: 126, note: '' },
  { id: 14, user: 'ana', et: 132, at: 133, note: '' },
  { id: 15, user: 'chen', et: 150, at: 151, note: '' },
  { id: 16, user: 'ben', et: 165, at: 167, note: '' },
  { id: 17, user: 'ana', et: 177, at: 183, note: 'crosses a minute boundary' },
  { id: 18, user: 'chen', et: 190, at: 191, note: '' },
  { id: 19, user: 'ben', et: 200, at: 201, note: '' },
  { id: 20, user: 'ana', et: 255, at: 256, note: '' },
];

export const WM_DELAY = 10;
export const CKPT_EVERY = 60;
export const CRASH_AT = 170;
export const END_AT = 300;
export const LATENESS_S: Record<Lateness, number> = { '0': 0, '30': 30, '120': 120 };
export const LATE_TAP_IDS: readonly number[] = [5, 10, 12];

export const DEFAULTS: SimInput = { window: 'tumbling', basis: 'event', lateness: '30', crash: 'none' };

export const WINDOW_OPTIONS: { value: WindowKind; label: string }[] = [
  { value: 'tumbling', label: 'Tumbling 1 min' },
  { value: 'sliding', label: 'Sliding 2 min, every 1 min' },
];
export const BASIS_OPTIONS: { value: Basis; label: string }[] = [
  { value: 'processing', label: 'Processing time' },
  { value: 'event', label: 'Event time' },
];
export const LATENESS_OPTIONS: { value: Lateness; label: string }[] = [
  { value: '0', label: '0 s' },
  { value: '30', label: '30 s' },
  { value: '120', label: '2 min' },
];
export const CRASH_OPTIONS: { value: CrashMode; label: string }[] = [
  { value: 'none', label: 'No crash' },
  { value: 'noCkpt', label: 'No checkpoint' },
  { value: 'ckptAppend', label: 'Checkpoint + append' },
  { value: 'ckptUpsert', label: 'Checkpoint + upsert' },
];

function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

const pad = (n: number): string => String(n).padStart(2, '0');

/** 10:mm:ss from seconds after 10:00:00 (handles the 09:59 sliding window). */
export function fmtClock(sec: number): string {
  const t = 36000 + Math.round(finite(sec));
  return `${pad(Math.floor(t / 3600))}:${pad(Math.floor((t % 3600) / 60))}:${pad(t % 60)}`;
}

export function fmtHM(sec: number): string {
  return fmtClock(sec).slice(0, 5);
}

export function fmtWindow(start: number, end: number): string {
  return `${fmtHM(start)}–${fmtHM(end)}`;
}

export const fmtSigned = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');

/** Durations as `{s} s`, with `· 2 min 10 s` when at least 60 s. */
export function fmtSec(sec: number): string {
  const s = Math.max(0, Math.round(finite(sec)));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${s} s · ${m} min${r ? ` ${r} s` : ''}`;
}

function windowsOf(win: WindowKind, ts: number): [number, number][] {
  const s = Math.floor(ts / 60) * 60;
  return win === 'sliding'
    ? [
        [s - 60, s + 60],
        [s, s + 120],
      ]
    : [[s, s + 60]];
}

interface Counter {
  key: string;
  user: string;
  start: number;
  end: number;
  count: number;
  fired: boolean;
  written: number;
}

interface Snapshot {
  map: Map<string, Counter>;
  wm: number;
  maxEt: number;
}

interface Row {
  t: number;
  user: string;
  start: number;
  end: number;
  v: number;
  delta: number;
  upsert: boolean;
  replay: boolean;
  tap: number | null;
  wm: number | null;
  maxEt: number | null;
}

interface DropRec {
  tap: number;
  start: number;
  end: number;
  at: number;
}

interface RawRun {
  rows: Row[];
  drops: number;
  corrected: number;
  peak: number;
  replayed: number;
  dropIds: number[];
  corrIds: number[];
  dropLog: DropRec[];
}

const fresh = (): Snapshot => ({ map: new Map(), wm: -Infinity, maxEt: -Infinity });

const clone = (st: Snapshot): Snapshot => ({
  map: new Map([...st.map].map(([k, c]) => [k, { ...c }])),
  wm: st.wm,
  maxEt: st.maxEt,
});

type Moment = { t: number; type: 'ev'; tap: Tap } | { t: number; type: 'ck' } | { t: number; type: 'crash' };

function run(win: WindowKind, basis: Basis, lateness: Lateness, crash: CrashMode): RawRun {
  const pt = basis === 'processing';
  const L = pt ? 0 : LATENESS_S[lateness];
  const D = pt ? 0 : WM_DELAY;
  const append = crash !== 'ckptUpsert';
  const rows: Row[] = [];
  const dropIds = new Set<number>();
  const corrIds = new Set<number>();
  const dropLog: DropRec[] = [];
  const dropSeen = new Set<string>();
  let drops = 0;
  let corrected = 0;
  let peak = 0;
  let replayed = 0;
  let replaying = false;
  let currentTap: number | null = null;
  let s = fresh();

  const emit = (t: number, c: Counter): void => {
    const delta = c.count - c.written;
    if (append) {
      if (delta) {
        rows.push({ t, user: c.user, start: c.start, end: c.end, v: delta, delta, upsert: false, replay: replaying, tap: currentTap, wm: Number.isFinite(s.wm) ? s.wm : null, maxEt: Number.isFinite(s.maxEt) ? s.maxEt : null });
      }
    } else {
      rows.push({ t, user: c.user, start: c.start, end: c.end, v: c.count, delta, upsert: true, replay: replaying, tap: currentTap, wm: Number.isFinite(s.wm) ? s.wm : null, maxEt: Number.isFinite(s.maxEt) ? s.maxEt : null });
    }
    c.written = c.count;
    c.fired = true;
  };

  const advance = (t: number, newWm: number): void => {
    if (newWm > s.wm) s.wm = newWm;
    const cs = [...s.map.values()].sort((a, b) => a.end - b.end || a.user.localeCompare(b.user));
    for (const c of cs) if (!c.fired && c.end <= s.wm) emit(t, c);
    for (const c of cs) if (c.fired && c.end + L <= s.wm) s.map.delete(c.key);
  };

  const handle = (tap: Tap, arrival: number, t: number): void => {
    const ts = pt ? arrival : tap.et;
    let anyCorr = false;
    let anyDrop = false;
    for (const [a, b] of windowsOf(win, ts)) {
      if (b + L <= s.wm) {
        anyDrop = true;
        const k = `${tap.id}|${a}|${b}`;
        if (!dropSeen.has(k)) {
          dropSeen.add(k);
          dropLog.push({ tap: tap.id, start: a, end: b, at: t });
        }
        continue;
      }
      if (b <= s.wm) anyCorr = true;
      const key = `${tap.user}|${a}|${b}`;
      let c = s.map.get(key);
      if (!c) {
        c = { key, user: tap.user, start: a, end: b, count: 0, fired: false, written: 0 };
        s.map.set(key, c);
      }
      c.count += 1;
      if (c.fired) {
        anyCorr = true;
        emit(t, c);
      }
    }
    if (anyDrop) {
      drops += 1;
      dropIds.add(tap.id);
    }
    if (anyCorr) {
      corrected += 1;
      corrIds.add(tap.id);
    }
  };

  const evs = [...TAPS].sort((a, b) => a.at - b.at);
  const lastAt = evs[evs.length - 1].at;
  const moments: Moment[] = [];
  for (const tap of evs) moments.push({ t: tap.at, type: 'ev', tap });
  for (let c = CKPT_EVERY; c <= lastAt + CKPT_EVERY; c += CKPT_EVERY) moments.push({ t: c, type: 'ck' });
  if (crash !== 'none') moments.push({ t: CRASH_AT, type: 'crash' });
  moments.sort((a, b) => a.t - b.t || (a.type === 'ck' ? -1 : 1));

  let snap: { st: Snapshot; processedLen: number; drops: number; corrected: number } | null = null;
  let processed: Tap[] = [];

  for (const m of moments) {
    if (m.type === 'ck') {
      if (pt) advance(m.t, m.t);
      snap = { st: clone(s), processedLen: processed.length, drops, corrected };
    } else if (m.type === 'ev') {
      if (pt) advance(m.t, m.t);
      currentTap = m.tap.id;
      handle(m.tap, m.tap.at, m.t);
      processed.push(m.tap);
      if (!pt) {
        s.maxEt = Math.max(s.maxEt, m.tap.et);
        advance(m.t, s.maxEt - D);
      }
      currentTap = null;
      peak = Math.max(peak, s.map.size);
    } else {
      let from = 0;
      if (crash === 'noCkpt' || snap === null) {
        s = fresh();
        drops = 0;
        corrected = 0;
      } else {
        s = clone(snap.st);
        from = snap.processedLen;
        drops = snap.drops;
        corrected = snap.corrected;
      }
      const toReplay = processed.slice(from);
      processed = processed.slice(0, from);
      replayed = toReplay.length;
      replaying = true;
      if (pt) advance(CRASH_AT, CRASH_AT);
      for (const tap of toReplay) {
        currentTap = tap.id;
        handle(tap, CRASH_AT, CRASH_AT);
        processed.push(tap);
        if (!pt) {
          s.maxEt = Math.max(s.maxEt, tap.et);
          advance(CRASH_AT, s.maxEt - D);
        }
        currentTap = null;
        peak = Math.max(peak, s.map.size);
      }
      replaying = false;
    }
  }
  // End of stream: the source says "no more taps", so every open window is sent as final.
  advance(END_AT, Infinity);
  return { rows, drops, corrected, peak, replayed, dropIds: [...dropIds], corrIds: [...corrIds], dropLog };
}

/** Reader view of the sink: per window, summed over students. */
function counted(rows: Row[]): Map<string, number> {
  const per = new Map<string, number>();
  for (const r of rows) {
    const k = `${r.user}|${r.start}|${r.end}`;
    per.set(k, r.upsert ? r.v : (per.get(k) ?? 0) + r.v);
  }
  const byWin = new Map<string, number>();
  for (const [k, v] of per) {
    const [, a, b] = k.split('|');
    const wk = `${a}|${b}`;
    byWin.set(wk, (byWin.get(wk) ?? 0) + v);
  }
  return byWin;
}

function truth(win: WindowKind): Map<string, number> {
  const m = new Map<string, number>();
  for (const tap of TAPS) {
    for (const [a, b] of windowsOf(win, tap.et)) {
      const k = `${a}|${b}`;
      m.set(k, (m.get(k) ?? 0) + 1);
    }
  }
  return m;
}

function wrongWindowTaps(win: WindowKind): number[] {
  return TAPS.filter((t) => JSON.stringify(windowsOf(win, t.at)) !== JSON.stringify(windowsOf(win, t.et))).map((t) => t.id);
}

export interface Correction {
  at: number;
  delta: number;
  total: number;
  tap: number | null;
}

export interface WindowRow {
  key: string;
  start: number;
  end: number;
  label: string;
  truth: number;
  counted: number;
  diff: number;
  right: boolean;
  firstAt: number | null;
  firstCount: number;
  firstWm: number | null;
  firstMaxEt: number | null;
  firstAtEnd: boolean;
  corrections: Correction[];
  droppedTaps: { tap: number; at: number }[];
  resent: boolean;
  resentAt: number | null;
}

export interface Metric {
  label: string;
  value: string;
  tone: Tone;
  hint?: string;
}

export interface TapStatus {
  id: number;
  dropped: boolean;
  late: boolean; // added as a correction
  wmAtArrival: number | null;
}

export interface SimResult {
  input: SimInput;
  pt: boolean;
  L: number;
  D: number;
  windows: WindowRow[];
  taps: TapStatus[];
  right: number;
  total: number;
  wrongTaps: number[];
  dropped: number;
  corrected: number;
  droppedIds: number[];
  correctedIds: number[];
  finalAfter: number;
  peak: number;
  doubled: number;
  replayed: number;
  crashFrom: string;
  resentRows: number;
  wmFinal: number | null;
  metrics: Metric[];
  events: string[];
}

function sanitize(input: SimInput): SimInput {
  return {
    window: input.window === 'sliding' ? 'sliding' : 'tumbling',
    basis: input.basis === 'processing' ? 'processing' : 'event',
    lateness: input.lateness === '0' || input.lateness === '120' ? input.lateness : '30',
    crash: input.crash === 'noCkpt' || input.crash === 'ckptAppend' || input.crash === 'ckptUpsert' ? input.crash : 'none',
  };
}

const ids = (xs: number[]): string => xs.join(', ');
const tapsWord = (n: number): string => (n === 1 ? 'tap' : 'taps');

export function simulate(raw: SimInput): SimResult {
  const input = sanitize(raw);
  const { window: win, basis, lateness, crash } = input;
  const pt = basis === 'processing';
  const L = pt ? 0 : LATENESS_S[lateness];
  const D = pt ? 0 : WM_DELAY;

  const r = run(win, basis, lateness, crash);
  const base = crash === 'none' ? r : run(win, basis, lateness, 'none');
  const got = counted(r.rows);
  const baseGot = counted(base.rows);
  const tr = truth(win);

  const keys = [...new Set([...tr.keys(), ...got.keys()])].sort((a, b) => {
    const [a0, a1] = a.split('|').map(Number);
    const [b0, b1] = b.split('|').map(Number);
    return a0 - b0 || a1 - b1;
  });

  const sum = (m: Map<string, number>): number => [...m.values()].reduce((x, y) => x + y, 0);
  const doubled = crash === 'none' ? 0 : sum(got) - sum(baseGot);

  // Rows that repeat an earlier non-replay row for the same (student, window).
  const earlier = new Set(r.rows.filter((x) => !x.replay).map((x) => `${x.user}|${x.start}|${x.end}`));
  const resentRowsList = r.rows.filter((x) => x.replay && earlier.has(`${x.user}|${x.start}|${x.end}`));

  const windows: WindowRow[] = keys.map((key) => {
    const [start, end] = key.split('|').map(Number);
    const own = r.rows.filter((x) => x.start === start && x.end === end);
    const live = own.filter((x) => !x.replay).sort((a, b) => a.t - b.t);
    const firstT = live.length ? live[0].t : null;
    const first = firstT === null ? [] : live.filter((x) => x.t === firstT);
    const firstCount = first.reduce((a, x) => a + x.delta, 0);
    let running = firstCount;
    const corrections: Correction[] = [];
    if (firstT !== null) {
      const groups = new Map<number, Row[]>();
      for (const x of live) if (x.t > firstT) groups.set(x.t, [...(groups.get(x.t) ?? []), x]);
      for (const [t, g] of [...groups].sort((a, b) => a[0] - b[0])) {
        const d = g.reduce((a, x) => a + x.delta, 0);
        running += d;
        corrections.push({ at: t, delta: d, total: running, tap: g[0].tap });
      }
    }
    const resentHere = resentRowsList.filter((x) => x.start === start && x.end === end);
    const c = got.get(key) ?? 0;
    const tv = tr.get(key) ?? 0;
    return {
      key,
      start,
      end,
      label: fmtWindow(start, end),
      truth: tv,
      counted: c,
      diff: c - tv,
      right: c === tv,
      firstAt: firstT,
      firstCount,
      firstWm: first.length ? first[0].wm : null,
      firstMaxEt: first.length ? first[0].maxEt : null,
      firstAtEnd: firstT === END_AT,
      corrections,
      droppedTaps: r.dropLog.filter((d) => d.start === start && d.end === end).map((d) => ({ tap: d.tap, at: d.at })),
      resent: resentHere.length > 0,
      resentAt: resentHere.length ? CRASH_AT : null,
    };
  });

  const right = windows.filter((w) => w.right).length;
  const total = windows.length;
  const wrongTaps = pt ? wrongWindowTaps(win) : [];
  const finalAfter = pt ? 0 : D + L;

  // Watermark after each arrival (event time only); hover shows it.
  const byArrival = [...TAPS].sort((a, b) => a.at - b.at);
  const wmAt = new Map<number, number>();
  let mx = -Infinity;
  for (const t of byArrival) {
    mx = Math.max(mx, t.et);
    wmAt.set(t.id, mx - WM_DELAY);
  }
  const taps: TapStatus[] = TAPS.map((t) => ({
    id: t.id,
    dropped: r.dropIds.includes(t.id),
    late: r.corrIds.includes(t.id),
    wmAtArrival: pt ? null : (wmAt.get(t.id) ?? null),
  }));
  const wmFinal = pt ? null : mx - WM_DELAY;

  const crashFrom = crash === 'noCkpt' ? 'offset 0' : crash === 'none' ? '' : '10:02:00 checkpoint';
  const peak = r.peak;

  const rightTone: Tone = right === total ? 'ok' : right * 2 >= total ? 'warn' : 'bad';
  const dropTone: Tone = r.drops === 0 ? 'ok' : r.drops === 1 ? 'warn' : 'bad';
  const finalTone: Tone = finalAfter <= 10 ? 'ok' : finalAfter <= 60 ? 'warn' : 'neutral';

  const metrics: Metric[] = [
    {
      label: 'Windows right',
      value: `${right} of ${total}`,
      tone: rightTone,
      hint: 'counted total equals the true event-time total',
    },
    {
      label: 'Taps in the wrong window',
      value: pt ? `${wrongTaps.length} of 20` : '0 · placed by event time',
      tone: wrongTaps.length > 0 ? 'bad' : 'ok',
    },
    {
      label: 'Late taps',
      value: pt ? 'not used: nothing is ever late, only misplaced' : `${r.drops} dropped · ${r.corrected} added late`,
      tone: pt ? 'neutral' : dropTone,
      hint: pt ? undefined : 'taps dropped from (added to) at least one window',
    },
    {
      label: 'Result final after',
      value: `${fmtSec(finalAfter)} after each window ends`,
      tone: finalTone,
      hint: `first result after ${D} s, corrections for ${L} s more`,
    },
    {
      label: 'Double-counted after crash',
      value: crash === 'none' ? 'off' : `${finite(doubled)} · ${r.replayed} taps replayed`,
      tone: crash === 'none' ? 'neutral' : doubled > 0 ? 'bad' : 'ok',
    },
    {
      label: 'State held (peak)',
      value: `${peak} counters`,
      tone: 'neutral',
      hint: 'one per student per open window; allowed lateness keeps windows open longer',
    },
  ];

  // ---- Explain why ----
  const events: string[] = [];
  if (pt) {
    events.push(
      `Taps are counted in the minute they arrived: ${wrongTaps.length} of 20 landed in a different minute from when they were tapped (taps ${ids(wrongTaps)}), so ${total - right} of ${total} windows are off.`,
    );
    if (crash === 'none' && win === 'tumbling') {
      for (const w of windows) {
        if (!w.right) continue;
        const gained = TAPS.filter((t) => t.at >= w.start && t.at < w.end && !(t.et >= w.start && t.et < w.end)).map((t) => t.id);
        const lost = TAPS.filter((t) => t.et >= w.start && t.et < w.end && !(t.at >= w.start && t.at < w.end)).map((t) => t.id);
        if (gained.length || lost.length) {
          events.push(
            `${w.label} shows the right count, ${w.counted}, by luck: it gained ${tapsWord(gained.length)} ${ids(gained)} and lost ${tapsWord(lost.length)} ${ids(lost)}.`,
          );
        }
      }
    }
  } else {
    for (const w of windows) {
      if (w.firstAt === null || w.firstAtEnd || w.firstWm === null || w.firstMaxEt === null) continue;
      events.push(
        `The watermark reached ${fmtClock(w.firstWm)} (newest event time ${fmtClock(w.firstMaxEt)} − 10 s), so ${w.label} was sent with ${w.firstCount} taps.`,
      );
    }
    for (const w of windows) {
      for (const d of w.droppedTaps) {
        const tap = TAPS[d.tap - 1];
        events.push(
          `Tap ${tap.id} (tapped ${fmtClock(tap.et)}, arrived ${fmtClock(tap.at)}, ${tap.at - tap.et} s late) belongs to ${w.label}, which was thrown away when the watermark passed ${fmtClock(w.end + L)}: dropped. A nightly batch recount would catch it.`,
        );
      }
    }
    for (const w of windows) {
      for (const c of w.corrections) {
        if (c.tap === null) continue;
        events.push(
          `Tap ${c.tap} arrived after ${w.label} was sent, but within the allowed lateness (${L} s), so a corrected count of ${c.total} was sent.`,
        );
      }
    }
    if (L === 120) {
      events.push(
        `Keeping windows open 2 extra minutes saves ${r.corrected} late taps but holds up to ${peak} counters and makes every result final only ${finalAfter} s after its minute ends.`,
      );
    }
    if (L === 0) {
      events.push(
        `With no allowed lateness, each window is final the moment it is sent: fast and small (${peak} counters), but ${r.drops} late taps are lost.`,
      );
    }
  }
  if (win === 'sliding') {
    events.push(
      `Each tap belongs to 2 overlapping windows, so the job keeps about twice the counters (${peak}) and a late tap can miss one window but make the next.`,
    );
  }
  if (crash === 'noCkpt') {
    events.push(
      `The job saved nothing, so it re-read all ${r.replayed} taps from offset 0. Its counts are rebuilt correctly, but the append sink receives the ${doubled} taps already reported a second time.`,
    );
  } else if (crash === 'ckptAppend') {
    events.push(
      `Restored the 10:02:00 checkpoint (counters + offsets) and replayed ${r.replayed} taps. The state is right, but rows sent between 10:02:00 and the crash were appended again: ${doubled} taps double-counted.`,
    );
  } else if (crash === 'ckptUpsert') {
    events.push(
      `Restored the 10:02:00 checkpoint and replayed ${r.replayed} taps; the sink overwrote each (student, window) row with the same count, so nothing is double-counted: checkpoint + replay from the saved offset + an idempotent sink.`,
    );
  }
  if (pt && crash !== 'none') {
    const inWin = windowsOf(win, CRASH_AT).map(([a, b]) => fmtWindow(a, b));
    events.push(
      `Replayed taps are handled at 10:02:50, so under processing time they all land in ${inWin.join(' and ')}: another reason to count by event time.`,
    );
    if (crash !== 'noCkpt' && resentRowsList.length === 0) {
      events.push('No window closed between the checkpoint and the crash, so nothing was re-sent.');
    }
  }
  if (!pt) {
    const atEnd = windows.filter((w) => w.firstAtEnd).map((w) => w.label);
    if (atEnd.length) {
      events.push(
        `${atEnd.join(' and ')} ${atEnd.length === 1 ? 'is' : 'are'} sent only at 10:05:00, when the stream ends: with no newer taps, the watermark can't move past ${atEnd.length === 1 ? 'it' : 'them'}.`,
      );
    }
  }

  return {
    input,
    pt,
    L,
    D,
    windows,
    taps,
    right,
    total,
    wrongTaps,
    dropped: r.drops,
    corrected: r.corrected,
    droppedIds: r.dropIds,
    correctedIds: r.corrIds,
    finalAfter,
    peak,
    doubled: finite(doubled),
    replayed: r.replayed,
    crashFrom,
    resentRows: resentRowsList.length,
    wmFinal,
    metrics,
    events,
  };
}
