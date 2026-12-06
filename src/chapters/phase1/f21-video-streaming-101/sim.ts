export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';
export type NetId = 'steady' | 'tunnel' | 'slow';
export type ModeId = 'fixed1080' | 'fixed480' | 'adaptive';

export interface SimInput {
  net: NetId;
  mode: ModeId;
  segS: number; // 2, 4 or 6
  target: number; // 2-12 step 2
}

export interface Metric {
  label: string;
  value: string;
  tone: Tone;
  hint?: string;
}

export interface SegRecord {
  i: number;
  rung: number; // index into LADDER
  bits: number;
  waitS: number;
  start: number;
  finish: number;
  bw: number; // bandwidth at download start
  thr: number; // measured Mbps
  bufBefore: number; // just before arrival
  bufAfter: number; // just after arrival
  stallS: number; // stall that ended with this arrival (0 if none)
  stallAt: number; // time the stall began (-1 if none)
}

export interface BufPoint {
  t: number;
  buf: number;
}

export interface Band {
  from: number;
  to: number;
}

export interface SimResult {
  net: NetId;
  mode: ModeId;
  segS: number;
  target: number;
  n: number;
  segs: SegRecord[];
  points: BufPoint[];
  stallBands: Band[];
  startupS: number;
  stallCount: number;
  stallS: number;
  rebufferPct: number;
  avgMbps: number;
  switches: number;
  dataMB: number;
  endT: number;
  saturated: boolean;
  metrics: Metric[];
  events: string[];
}

// All constants are indicative toy numbers.
export const CLIP_S = 60;
export const LADDER = [
  { name: '240p', mbps: 0.4 },
  { name: '480p', mbps: 1 },
  { name: '720p', mbps: 2.5 },
  { name: '1080p', mbps: 5 },
] as const;
export const SAFETY = 0.8;
export const MAX_BUF_S = 20;
export const EPS = 1e-9;
export const WALL_CAP_S = 600;
export const SEG_OPTIONS = [2, 4, 6] as const;

export function bwAt(net: NetId, t: number): number {
  const s = Math.floor(t + EPS);
  if (net === 'tunnel') return s >= 10 && s < 30 ? 0.5 : 4;
  if (net === 'slow') return 1.5;
  return 4;
}

export const DEFAULTS: SimInput = { net: 'steady', mode: 'adaptive', segS: 4, target: 4 };

export function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, finite(n, lo)));
}

/** Seconds, up to 2 decimals, trailing zeros dropped. */
export function fmtS(n: number): string {
  const v = Math.round(finite(n) * 100) / 100;
  return String(v === 0 ? 0 : v);
}
/** Mbps / ratios with 2 decimals. */
export const fmtMbps = (n: number): string => finite(n).toFixed(2);
/** MB up to 2 decimals, trailing zeros dropped. */
export const fmtMB = (n: number): string => fmtS(n);

interface Download {
  finish: number;
  capped: boolean;
}

function download(net: NetId, start: number, bits: number): Download {
  let t = start;
  let left = bits;
  for (let guard = 0; guard < 5000; guard += 1) {
    if (t > WALL_CAP_S) return { finish: t, capped: true };
    const sec = Math.floor(t + EPS);
    const bw = bwAt(net, sec);
    const room = sec + 1 - t;
    const cap = bw * room;
    if (cap >= left - EPS) {
      return { finish: t + left / bw, capped: false };
    }
    left -= cap;
    t = sec + 1;
  }
  return { finish: t, capped: true };
}

function pickRung(mode: ModeId, i: number, lastThr: number | null): number {
  if (mode === 'fixed1080') return 3;
  if (mode === 'fixed480') return 1;
  if (i === 1 || lastThr === null) return 0;
  let best = 0;
  for (let r = 0; r < LADDER.length; r += 1) {
    if (LADDER[r].mbps <= SAFETY * lastThr + EPS) best = r;
  }
  return best;
}

export function simulate(input: SimInput): SimResult {
  const net: NetId = input.net === 'tunnel' || input.net === 'slow' ? input.net : 'steady';
  const mode: ModeId = input.mode === 'fixed1080' || input.mode === 'fixed480' ? input.mode : 'adaptive';
  const segS = (SEG_OPTIONS as readonly number[]).includes(input.segS) ? input.segS : 4;
  const target = clamp(Math.round(finite(input.target, 4) / 2) * 2, 2, 12);
  const n = Math.round(CLIP_S / segS);

  let clock = 0;
  let have = 0;
  let played = 0;
  let playing = false;
  let startup: number | null = null;
  let stallS = 0;
  let stalls = 0;
  let stallStart = 0;
  let lastThr: number | null = null;
  let saturated = false;

  const segs: SegRecord[] = [];
  const points: BufPoint[] = [{ t: 0, buf: 0 }];
  const stallBands: Band[] = [];
  const stallLog: { i: number; rung: number; bits: number; at: number; resume: number; bw: number }[] = [];
  const waits: { i: number; w: number }[] = [];

  for (let i = 1; i <= n; i += 1) {
    const rung = pickRung(mode, i, lastThr);
    const bits = LADDER[rung].mbps * segS;

    // Wait for room in the buffer.
    let start = clock;
    let waitS = 0;
    if (playing && have - played + segS > MAX_BUF_S + EPS) {
      waitS = have - played + segS - MAX_BUF_S;
      points.push({ t: start, buf: have - played });
      start += waitS;
      played += waitS;
      points.push({ t: start, buf: have - played });
      waits.push({ i, w: waitS });
    }

    const dl = download(net, start, bits);
    if (dl.capped) saturated = true;
    const finish = dl.finish;
    const span = Math.max(finish - start, EPS);
    const thr = finite(bits / span);
    lastThr = thr;
    const bwStart = bwAt(net, start);

    // Playback between events.
    let bufBefore = have - played;
    let stallHere = 0;
    let stallAt = -1;
    if (playing) {
      const buf = have - played;
      if (buf < finish - start - EPS) {
        played += buf;
        playing = false;
        stalls += 1;
        stallStart = start + buf;
        stallAt = stallStart;
        bufBefore = 0;
        points.push({ t: start, buf });
        points.push({ t: stallStart, buf: 0 });
      } else {
        played += finish - start;
        bufBefore = have - played;
        points.push({ t: finish, buf: bufBefore });
      }
    } else {
      points.push({ t: start, buf: 0 });
      points.push({ t: finish, buf: have - played });
      bufBefore = have - played;
    }

    // Arrival.
    have += segS;
    clock = finish;
    const bufAfter = have - played;
    points.push({ t: finish, buf: bufAfter });

    // Start / resume.
    if (!playing && have - played >= Math.min(target, CLIP_S - played) - EPS) {
      playing = true;
      if (startup === null) {
        startup = clock;
      } else {
        stallHere = clock - stallStart;
        stallS += stallHere;
        stallBands.push({ from: stallStart, to: clock });
        stallLog.push({ i, rung, bits, at: stallStart, resume: clock, bw: bwAt(net, stallStart) });
      }
    }

    segs.push({ i, rung, bits, waitS, start, finish, bw: bwStart, thr, bufBefore, bufAfter, stallS: stallHere, stallAt });
    if (clock > WALL_CAP_S) {
      saturated = true;
      break;
    }
  }

  const endT = playing ? clock + (have - played) : clock;
  points.push({ t: endT, buf: 0 });

  const startupS = finite(startup ?? clock);
  const stallSf = finite(stallS);
  const rebufferPct = finite((stallSf / (CLIP_S + stallSf)) * 100);
  const totalMb = segs.reduce((a, s) => a + s.bits, 0);
  const avgMbps = finite(totalMb / CLIP_S);
  const dataMB = finite(totalMb / 8);
  let switches = 0;
  for (let k = 1; k < segs.length; k += 1) if (segs[k].rung !== segs[k - 1].rung) switches += 1;

  // ---- Events
  const events: string[] = [];
  const first = segs[0];
  const r1 = LADDER[first.rung];
  const needK = Math.ceil(target / segS - EPS);

  if (mode !== 'adaptive' && segs.length > 0) {
    const avgDl = segs.reduce((a, s) => a + (s.finish - s.start), 0) / segs.length;
    if (avgDl > segS + EPS) {
      const rg = LADDER[segs[0].rung];
      const effBw = (rg.mbps * segS) / avgDl;
      events.push(
        `Each ${rg.name} segment is ${fmtS(rg.mbps * segS)} Mb, which takes ${fmtS(avgDl)} s at ${fmtS(effBw)} Mbps to bring ${segS} s of video: the buffer loses ${fmtS(avgDl - segS)} s per segment, so it runs dry again and again.`,
      );
    }
  }
  const shownStalls = stallLog.slice(0, 5);
  for (const s of shownStalls) {
    events.push(
      `Stalled at t = ${fmtS(s.at)} s: the buffer ran empty while segment ${s.i} (${LADDER[s.rung].name}, ${fmtS(s.bits)} Mb) was still downloading at ${fmtS(s.bw)} Mbps; resumed at ${fmtS(s.resume)} s when ${target} s of video were held.`,
    );
  }
  if (stallLog.length > shownStalls.length) {
    events.push(`${stallLog.length - shownStalls.length} more stalls followed the same pattern.`);
  }
  if (mode === 'adaptive') {
    let shown = 0;
    for (let k = 1; k < segs.length && shown < 6; k += 1) {
      if (segs[k].rung === segs[k - 1].rung) continue;
      const prev = segs[k - 1];
      const cap = SAFETY * prev.thr;
      const rn = LADDER[segs[k].rung].name;
      shown += 1;
      events.push(
        segs[k].rung < segs[k - 1].rung
          ? `Segment ${prev.i} arrived at ${fmtMbps(prev.thr)} Mbps; 0.8 × ${fmtMbps(prev.thr)} = ${fmtMbps(cap)} Mbps, so the next segment drops to ${rn}, the highest rung that fits.`
          : `Segment ${prev.i} arrived at ${fmtMbps(prev.thr)} Mbps; 0.8 × ${fmtMbps(prev.thr)} = ${fmtMbps(cap)} Mbps allows ${rn}.`,
      );
    }
    if (net === 'tunnel' && stallLog.length > 0) {
      const s = stallLog[0];
      const seg = segs[s.i - 1];
      events.push(
        `The player only learns about the tunnel from a segment that is already slow: segment ${s.i} was picked before the speed dropped, and the buffer couldn't cover its ${fmtS(seg.finish - seg.start)} s download.`,
      );
    }
    if (net === 'steady') {
      events.push('Measured 4 Mbps × 0.8 = 3.2 Mbps: 1080p needs 6.25 Mbps measured, so 720p is the best safe rung.');
    }
  }
  if (startupS > 2 + EPS) {
    const s240 = (LADDER[0].mbps * segS) / bwAt(net, 0);
    events.push(
      `The first segment is ${r1.name}: ${fmtS(first.bits)} Mb ÷ ${fmtS(first.bw)} Mbps = ${fmtS(first.finish - first.start)} s before anything plays. Starting at 240p would take ${fmtS(s240)} s.`,
    );
  }
  if (needK >= 2) {
    events.push(`A ${target} s target with ${segS} s segments means ${needK} segments must arrive before play starts (and before every resume).`);
  }
  if (waits.length > 0) {
    const w = waits[0];
    events.push(
      `The buffer holds 20 s, so the player waits ${fmtS(w.w)} s before downloading segment ${w.i}: no point fetching video you may never watch.`,
    );
  }
  if (stallSf > CLIP_S + EPS) {
    const bwLast = segs.length > 0 ? bwAt(net, segs[segs.length - 1].start) : 4;
    const mb = mode === 'fixed480' ? 1 : 5;
    events.push(
      `You spent ${fmtS(stallSf)} s waiting to watch 60 s of video: the link (${fmtS(bwLast)} Mbps) is slower than the rung (${fmtS(mb)} Mbps), and no buffer size fixes that. Only a smaller rung does.`,
    );
  }
  if (stalls === 0) {
    events.push('Every segment arrived before the buffer ran out: download time stayed under the video it carried, on average over the buffer you held.');
  }
  if (saturated) {
    events.push('The replay hit the 600 s guard and was stopped; stall time is shown as a ceiling.');
  }

  // ---- Metrics
  const startTone: Tone = startupS <= 2 + EPS ? 'ok' : startupS <= 5 + EPS ? 'warn' : 'bad';
  const stallTone: Tone = stalls === 0 ? 'ok' : stallSf <= 2 + EPS ? 'warn' : 'bad';
  const rebTone: Tone = stalls === 0 ? 'ok' : rebufferPct <= 2 + EPS ? 'warn' : 'bad';
  let stallValue: string;
  if (saturated) stallValue = `${stalls} stalls · >600 s (saturated)`;
  else if (stalls === 0) stallValue = '0 · never ran dry';
  else if (stallSf > CLIP_S + EPS) stallValue = `${stalls} stalls · ${fmtS(stallSf)} s · longer than the clip itself (saturated)`;
  else stallValue = `${stalls} ${stalls === 1 ? 'stall' : 'stalls'} · ${fmtS(stallSf)} s`;

  const metrics: Metric[] = [
    {
      label: 'Startup delay',
      value: `${fmtS(startupS)} s`,
      tone: startTone,
      hint: `first segment at ${r1.name}: ${fmtS(first.bits)} Mb ÷ ${fmtS(first.bw)} Mbps`,
    },
    { label: 'Stalls', value: stallValue, tone: stallTone, hint: 'times the buffer ran empty after play began' },
    {
      label: 'Rebuffer ratio',
      value: `${rebufferPct.toFixed(1)}% of watch time spent stalled`,
      tone: rebTone,
      hint: 'stall ÷ (60 + stall)',
    },
    { label: 'Average bitrate watched', value: `${fmtMbps(avgMbps)} Mbps`, tone: 'neutral', hint: 'Σ rung Mbps × segment length ÷ 60 s' },
    { label: 'Quality switches', value: `${switches}`, tone: 'neutral', hint: 'segments whose rung differs from the one before' },
    { label: 'Data downloaded', value: `${fmtMB(dataMB)} MB`, tone: 'neutral', hint: 'Σ segment Mb ÷ 8' },
  ];

  return {
    net, mode, segS, target, n, segs, points, stallBands, startupS, stallCount: stalls, stallS: stallSf, rebufferPct,
    avgMbps, switches, dataMB, endT: finite(endT), saturated, metrics, events,
  };
}
