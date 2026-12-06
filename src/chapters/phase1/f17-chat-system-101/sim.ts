export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';

export interface SimInput {
  u: number; // online users at peak, 10,000-1,000,000 step 10,000
  k: number; // connections per chat server, one of K_OPTIONS
  h: number; // heartbeat interval in seconds, one of H_OPTIONS
  g: number; // group size, 2-50
}

export interface Metric {
  label: string;
  value: string;
  tone: Tone;
  hint?: string;
}

export interface SimResult {
  u: number;
  k: number;
  h: number;
  g: number;
  servers: number;
  perServer: number;
  share: number;
  sameMs: number;
  crossMs: number;
  avgMs: number;
  hbPerS: number;
  hbUtil: number;
  saturated: boolean;
  staleS: number;
  hbVsMsgs: number;
  sendsPerS: number;
  storeWrites: number;
  deliveriesPerS: number;
  liveS: number;
  laterS: number;
  crossPerS: number;
  bytesDay: number;
  bytesYear: number;
  metrics: Metric[];
  events: string[];
}

// All constants are indicative toy numbers.
export const MSG_EVERY_S = 60;
export const MSGS_DAY = 40;
export const MSG_BYTES = 200;
export const RECIP_ONLINE = 0.5;
export const MISSES = 3;
export const PRESENCE_CAP = 50_000;
export const UP_MS = 25;
export const STORE_MS = 5;
export const LOOKUP_MS = 1;
export const HOP_MS = 2;
export const DOWN_MS = 25;
export const DAYS_YEAR = 365;
export const K_OPTIONS = [10_000, 50_000, 100_000] as const;
export const H_OPTIONS = [5, 30, 60] as const;

export const DEFAULTS: SimInput = { u: 100_000, k: 50_000, h: 30, g: 2 };

function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, finite(n, lo)));
}

export const fmtInt = (n: number): string => Math.round(finite(n)).toLocaleString('en-US');
const pct = (x: number): string => `${(finite(x) * 100).toFixed(1)}%`;

/** Bytes per day: whole MB below 1 GB, else 1 decimal GB. */
export function fmtDay(bytes: number): string {
  const v = finite(bytes);
  return v < 1e9 ? `${fmtInt(v / 1e6)} MB` : `${(v / 1e9).toFixed(1)} GB`;
}

/** Bytes per year: 1 decimal GB below 1 TB, else 2 decimals TB. */
export function fmtYear(bytes: number): string {
  const v = finite(bytes);
  return v < 1e12 ? `${(v / 1e9).toFixed(1)} GB` : `${(v / 1e12).toFixed(2)} TB`;
}

export function simulate(input: SimInput): SimResult {
  const u = clamp(Math.round(finite(input.u, DEFAULTS.u) / 10_000) * 10_000, 10_000, 1_000_000);
  const k = (K_OPTIONS as readonly number[]).includes(input.k) ? input.k : 50_000;
  const h = (H_OPTIONS as readonly number[]).includes(input.h) ? input.h : 30;
  const g = clamp(Math.round(finite(input.g, 2)), 2, 50);

  // 1. Chat servers
  const servers = Math.max(1, Math.ceil(u / k));
  const perServer = finite(u / servers);

  // 2. Cross-server routing and delivery time
  const share = servers > 1 ? (servers - 1) / servers : 0;
  const sameMs = UP_MS + STORE_MS + LOOKUP_MS + DOWN_MS;
  const crossMs = sameMs + HOP_MS;
  const avgMs = sameMs + HOP_MS * share;

  // 3. Heartbeats and presence
  const hbPerS = finite(u / h);
  const hbUtil = finite(hbPerS / PRESENCE_CAP);
  const saturated = hbPerS > PRESENCE_CAP;
  const staleS = h * MISSES;
  const hbVsMsgs = finite(MSG_EVERY_S / h);

  // 4. Messages and deliveries
  const sendsPerS = finite(u / MSG_EVERY_S);
  const storeWrites = sendsPerS;
  const deliveriesPerS = finite(sendsPerS * (g - 1));
  const liveS = deliveriesPerS * RECIP_ONLINE;
  const laterS = deliveriesPerS - liveS;
  const crossPerS = finite(liveS * share);

  // 5. Storage
  const bytesDay = u * MSGS_DAY * MSG_BYTES;
  const bytesYear = bytesDay * DAYS_YEAR;

  // Events
  const events: string[] = [];
  events.push(
    `${fmtInt(u)} online phones at ${fmtInt(k)} connections each need ceil(${fmtInt(u)} ÷ ${fmtInt(k)}) = ${servers} chat servers. If one crashes, its ${fmtInt(perServer)} users are cut off at once and all reconnect within seconds (a reconnect storm, M08).`,
  );
  if (servers === 1) {
    events.push(
      'Everyone is on one chat server, so every delivery stays on that server and no hop is needed. Run a second one anyway: with one server, a crash takes everyone offline.',
    );
  } else {
    events.push(
      `With ${servers} servers and users placed at random, the recipient is on another server ${pct(share)} of the time: ${fmtInt(crossPerS)} deliveries/s need a registry lookup and a server-to-server hop, adding 2 ms (avg ${avgMs.toFixed(1)} ms).`,
    );
  }
  if (saturated) {
    events.push(
      `Heartbeats: ${fmtInt(u)} phones every ${h} s = ${fmtInt(hbPerS)}/s, but the presence store handles 50,000/s: over capacity. Updates queue up, so 'online' and 'last seen' fall behind reality, and heartbeats are ${fmtInt(hbVsMsgs)}× the message traffic.`,
    );
  } else if (hbUtil > 0.7) {
    events.push(
      `Heartbeats use ${pct(hbUtil)} of the presence store: a bigger evening or a shorter interval will overload it.`,
    );
  }
  if (h === 5 && !saturated) {
    events.push(
      `Beating every 5 s spots a dead phone within 15 s, but heartbeats are 12× the message traffic (${fmtInt(hbPerS)}/s vs ${fmtInt(sendsPerS)}/s).`,
    );
  }
  if (staleS >= 90) {
    events.push(
      `A phone that dies right after a heartbeat still shows 'online' for up to ${staleS} s (${h} s × 3 missed beats): a shorter interval would notice sooner, at more traffic.`,
    );
  }
  if (g > 2) {
    events.push(
      `A ${g}-member group message is stored once (${fmtInt(storeWrites)} writes/s) and delivered ${g - 1} times (${fmtInt(deliveriesPerS)}/s): storage doesn't grow with group size, deliveries do.`,
    );
  }
  events.push(
    `About half the recipients don't have the app open: ${fmtInt(laterS)} deliveries/s wait in the conversation history, get a push notification (F15), and arrive when the phone syncs 'everything after seq X'.`,
  );
  events.push(
    `${fmtInt(u)} users × 40 messages × 200 B = ${fmtDay(bytesDay)} a day, ${fmtYear(bytesYear)} a year for one copy; keeping 3 copies (F09) triples it.`,
  );

  // Metrics
  const hbTone: Tone = saturated ? 'bad' : hbUtil <= 0.7 ? 'ok' : 'warn';
  const staleTone: Tone = staleS <= 30 ? 'ok' : staleS <= 90 ? 'warn' : 'bad';

  const metrics: Metric[] = [
    {
      label: 'Chat servers',
      value: `${servers} servers · ${fmtInt(perServer)} connections each`,
      tone: 'neutral',
      hint: `ceil(${fmtInt(u)} ÷ ${fmtInt(k)})`,
    },
    {
      label: 'Cross-server deliveries',
      value: `${pct(share)} · ${fmtInt(crossPerS)}/s · avg ${avgMs.toFixed(1)} ms`,
      tone: 'neutral',
      hint: `(servers − 1) ÷ servers under random placement; same server ${sameMs} ms, other server ${crossMs} ms`,
    },
    {
      label: 'Heartbeats',
      value: saturated ? `${fmtInt(hbPerS)}/s · over capacity (saturated)` : `${fmtInt(hbPerS)}/s · ${pct(hbUtil)} of presence store`,
      tone: hbTone,
      hint: `${fmtInt(u)} ÷ ${h} s = ${fmtInt(hbVsMsgs)}× the ${fmtInt(sendsPerS)} messages/s`,
    },
    {
      label: 'Stale "online" (worst case)',
      value: `up to ${staleS} s`,
      tone: staleTone,
      hint: `${h} s × 3 missed heartbeats`,
    },
    {
      label: 'Deliveries',
      value: `${fmtInt(sendsPerS)} sent/s → ${fmtInt(deliveriesPerS)}/s · ${fmtInt(liveS)} live · ${fmtInt(laterS)} wait for sync`,
      tone: 'neutral',
      hint: `each message goes to ${g - 1} other members; half have the app open`,
    },
    {
      label: 'Message storage',
      value: `${fmtInt(storeWrites)} writes/s · ${fmtDay(bytesDay)}/day · ${fmtYear(bytesYear)}/year`,
      tone: 'neutral',
      hint: `${fmtInt(u)} × 40 messages × 200 B, one copy`,
    },
  ];

  return {
    u, k, h, g, servers, perServer, share, sameMs, crossMs, avgMs, hbPerS, hbUtil, saturated, staleS, hbVsMsgs,
    sendsPerS, storeWrites, deliveriesPerS, liveS, laterS, crossPerS, bytesDay, bytesYear, metrics, events,
  };
}
