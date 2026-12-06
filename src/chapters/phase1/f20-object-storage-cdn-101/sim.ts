export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';
export type Distance = 'city' | 'continent' | 'world';
export type SizeKey = '50KB' | '2MB' | '200MB';
export type UploadPath = 'proxy' | 'presigned';

export interface SimInput {
  hit: number; // edge hit ratio, whole percent 0-99
  distance: Distance;
  size: SizeKey;
  path: UploadPath;
}

export interface Metric {
  label: string;
  value: string;
  tone: Tone;
  hint?: string;
  /** Second value shown in emerald (the erasure figure). */
  accent?: string;
}

export interface SimResult {
  hit: number;
  distance: Distance;
  size: SizeKey;
  path: UploadPath;
  sMb: number;
  rttO: number;
  mbpsO: number;
  tE: number;
  tO: number;
  tAvg: number;
  originRps: number;
  egressGB: number;
  egressUSD: number;
  proxy: boolean;
  uploadMBps: number;
  nicUtil: number;
  saturated: boolean;
  logicalTB: number;
  copiesTB: number;
  ecTB: number;
  metrics: Metric[];
  events: string[];
}

// All constants are indicative toy numbers.
export const EDGE_RTT_MS = 10;
export const EDGE_MBPS = 12.5;
export const ORIGIN: Record<Distance, [number, number]> = {
  city: [10, 12.5],
  continent: [50, 10],
  world: [150, 5],
};
export const SIZES_MB: Record<SizeKey, number> = { '50KB': 0.05, '2MB': 2, '200MB': 200 };
export const DOWNLOADS = 100;
export const UPLOADS_DAY = 86_400;
export const UPLOADS_PEAK = 10;
export const NIC_MBPS = 125;
export const EGRESS_USD_GB = 0.09;
export const COPIES = 3;
export const EC_FACTOR = 1.5;

export const DEFAULTS: SimInput = { hit: 80, distance: 'continent', size: '2MB', path: 'presigned' };

function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, finite(n, lo)));
}

/** Kills float noise such as 9.999999999 or 1728.0000000000002. */
function tidy(n: number): number {
  return Math.round(finite(n) * 1e6) / 1e6;
}

export function fmtMs(ms: number): string {
  const v = finite(ms);
  if (v >= 1000) return `${(Math.round(v / 100) / 10).toFixed(1)} s`;
  return `${Number((Math.round(v * 10) / 10).toFixed(1))} ms`;
}

export const fmtInt = (n: number): string => Math.round(finite(n)).toLocaleString('en-US');

export const fmtGB = (n: number): string =>
  finite(n).toLocaleString('en-US', { maximumFractionDigits: 1 });

export const fmtUSD = (n: number): string =>
  `$${finite(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function fmtTB(tb: number): string {
  const v = finite(tb);
  return v < 1000 ? `${v.toFixed(1)} TB` : `${(v / 1000).toFixed(2)} PB`;
}

const fmtPct = (x: number): string => `${Number((finite(x) * 100).toFixed(1))}%`;

export function simulate(input: SimInput): SimResult {
  const hit = clamp(Math.round(finite(input.hit, DEFAULTS.hit)), 0, 99);
  const distance: Distance = input.distance in ORIGIN ? input.distance : 'continent';
  const size: SizeKey = input.size in SIZES_MB ? input.size : '2MB';
  const sMb = SIZES_MB[size];
  const proxy = input.path === 'proxy';
  const path: UploadPath = proxy ? 'proxy' : 'presigned';
  const [rttO, mbpsO] = ORIGIN[distance];

  // 1. Download time
  const tE = tidy(EDGE_RTT_MS + (1000 * sMb) / EDGE_MBPS);
  const tO = tidy(rttO + (1000 * sMb) / mbpsO);
  const tAvg = tidy((hit * tE + (100 - hit) * tO) / 100);

  // 2. Origin load and egress
  const originRps = 100 - hit;
  const egressGB = tidy((100 - hit) * sMb * 86.4);
  const egressUSD = tidy(egressGB * EGRESS_USD_GB);

  // 3. Upload bandwidth on the app server at peak
  const uploadMBps = proxy ? tidy(2 * UPLOADS_PEAK * sMb) : 0;
  const nicUtil = finite(uploadMBps / NIC_MBPS);
  const saturated = nicUtil > 1;

  // 4. Raw disk for one year of uploads
  const logicalTB = tidy((UPLOADS_DAY * 365 * sMb) / 1e6);
  const copiesTB = tidy(logicalTB * COPIES);
  const ecTB = tidy(logicalTB * EC_FACTOR);

  // Events
  const events: string[] = [];
  const fmtS = (mb: number) => `${tidy(mb)} MB`;
  if (hit === 0) {
    events.push(
      `No edge has a copy, so all 100 downloads/s travel to the origin: ${fmtMs(tO)} each, and every byte is billed as egress. This is the same as having no CDN.`,
    );
  } else if (distance === 'city') {
    events.push(
      `Your users are as close to the origin as to the edge, so a hit and a miss both take ${fmtMs(tE)}. The CDN saves them no time; it only keeps ${hit}% of the traffic off the origin.`,
    );
  } else {
    events.push(
      `${hit} of every 100 downloads are answered by an edge 10 ms away (${fmtMs(tE)}); the other ${100 - hit} make the ${rttO} ms trip to the origin (${fmtMs(tO)}). Average: ${fmtMs(tAvg)}.`,
    );
  }
  if (hit === 0 && distance === 'city') {
    events.push(
      `Your users are as close to the origin as to the edge, so a hit and a miss both take ${fmtMs(tE)}. The CDN saves them no time; it only keeps ${hit}% of the traffic off the origin.`,
    );
  }
  if (sMb === 200) {
    events.push(
      `Moving 200 MB takes ${tidy(1000 * 200 / EDGE_MBPS / 1000)} s even from the edge: for big files the transfer, not the distance, sets the time. The CDN's big win here is the ${fmtGB(egressGB)} GB/day it keeps off the origin.`,
    );
  }
  if (sMb === 0.05 && distance !== 'city') {
    events.push(
      `A 50 KB file transfers in a few ms, so its time is almost all round trip: ${fmtMs(tE)} from the edge vs ${fmtMs(tO)} from the origin.`,
    );
  }
  if (egressUSD > 1000) {
    events.push(
      `${originRps} requests/s × ${fmtS(sMb)} leave the origin every second, ${fmtGB(egressGB)} GB a day: at $0.09/GB that is ≈ ${fmtUSD(egressUSD)} a day. Raise the edge hit ratio (long max-age, versioned filenames) to cut it.`,
    );
  }
  if (proxy && !saturated) {
    events.push(
      `Each upload crosses the app server twice (in from the browser, out to the bucket): ${tidy(uploadMBps)} MB/s at peak, ${fmtPct(nicUtil)} of its network card, taken away from serving pages. A presigned URL makes it 0.`,
    );
  }
  if (proxy && saturated) {
    events.push(
      `10 uploads/s × ${fmtS(sMb)} × 2 = ${fmtInt(uploadMBps)} MB/s, but the app server's card carries 125 MB/s: uploads queue and time out, and every other request on that server slows down. Let browsers upload directly with presigned URLs (and multipart for big files).`,
    );
  }
  if (!proxy) {
    events.push(
      `The app server only signs a URL for each upload; the ${fmtS(sMb)} go from the browser straight to the bucket, so its network carries 0 MB/s of file bytes.`,
    );
  }
  events.push(
    `${fmtTB(logicalTB)} of files a year. 3 full copies need ${fmtTB(copiesTB)} of raw disk; erasure coding 6 + 3 needs ${fmtTB(ecTB)}, half as much, and survives losing any 3 of the 9 pieces.`,
  );
  if (hit >= 95 && distance === 'world') {
    events.push(
      `Even at ${hit}%, the first view of each file at each edge is a miss: a newly popular file costs one origin fetch per edge before it is cheap.`,
    );
  }

  // Metrics
  const timeTone: Tone = sMb === 200 ? 'neutral' : tAvg <= 200 ? 'ok' : tAvg <= 1000 ? 'warn' : 'bad';
  const rpsTone: Tone = originRps <= 10 ? 'ok' : originRps <= 50 ? 'warn' : 'bad';
  const usdTone: Tone = egressUSD <= 100 ? 'ok' : egressUSD <= 1000 ? 'warn' : 'bad';
  const upTone: Tone = saturated ? 'bad' : nicUtil <= 0.5 ? 'ok' : 'warn';
  const upValue = !proxy
    ? '0 MB/s · browser → bucket directly'
    : saturated
      ? `${fmtInt(uploadMBps)} MB/s needed · app server's network card carries 125 MB/s (saturated)`
      : `${tidy(uploadMBps)} MB/s of 125 (${fmtPct(nicUtil)})`;

  const metrics: Metric[] = [
    {
      label: 'Average download time',
      value: fmtMs(tAvg),
      tone: timeTone,
      hint: `edge hit ${fmtMs(tE)} · origin fetch ${fmtMs(tO)}`,
    },
    {
      label: 'Requests reaching the origin',
      value: `${originRps}/s of 100 · ${hit}% offload`,
      tone: rpsTone,
    },
    {
      label: 'Origin egress per day',
      value: `${fmtGB(egressGB)} GB · ≈ ${fmtUSD(egressUSD)}/day`,
      tone: usdTone,
      hint: `${originRps}/s × ${fmtS(sMb)} × 86,400 s at $0.09/GB`,
    },
    { label: 'App-server upload bandwidth (peak)', value: upValue, tone: upTone },
    {
      label: 'Stored after one year',
      value: `${fmtTB(logicalTB)} of files`,
      tone: 'neutral',
      hint: `86,400 uploads/day × 365 × ${fmtS(sMb)}`,
    },
    {
      label: 'Raw disk: 3 copies vs erasure 6 + 3',
      value: `${fmtTB(copiesTB)} vs`,
      accent: fmtTB(ecTB),
      tone: 'neutral',
    },
  ];

  return {
    hit, distance, size, path, sMb, rttO, mbpsO, tE, tO, tAvg, originRps, egressGB, egressUSD, proxy,
    uploadMBps, nicUtil, saturated, logicalTB, copiesTB, ecTB, metrics, events,
  };
}
