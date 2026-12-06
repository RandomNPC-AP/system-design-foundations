export type Connection = 'new12' | 'new13' | 'reused';

export interface SimInput {
  rtt: number; // ms
  loss: number; // percent, 0-20
  dnsCached: boolean;
  connection: Connection;
}

export interface Segment {
  id: 'dns' | 'tcp' | 'tls' | 'http' | 'server' | 'loss';
  label: string;
  ms: number;
}

export interface SimResult {
  rounds: number;
  segments: Segment[];
  totalMs: number;
  totalLabel: string;
  setupShare: number; // 0..1
  lossMs: number;
  saturated: boolean;
  events: string[];
}

export const SERVER_MS = 20;
/** Typical initial TCP retransmission timer (indicative). */
export const RTO_MS = 1000;
export const CEILING_MS = 10000;

function finite(n: number, fallback = CEILING_MS): number {
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, finite(n, lo)));
}

export function simulate(input: SimInput): SimResult {
  const rtt = clamp(input.rtt, 10, 300);
  const loss = clamp(input.loss, 0, 20);

  const dnsRounds = input.dnsCached ? 0 : 1;
  const tcpRounds = input.connection === 'reused' ? 0 : 1;
  const tlsRounds = input.connection === 'reused' ? 0 : input.connection === 'new12' ? 2 : 1;
  const httpRounds = 1;
  const rounds = dnsRounds + tcpRounds + tlsRounds + httpRounds;

  const lossMs = finite(rounds * (loss / 100) * RTO_MS);
  const raw = finite(rounds * rtt + SERVER_MS + lossMs);
  const totalMs = Math.min(raw, CEILING_MS);
  const saturated = raw >= CEILING_MS;

  const segments: Segment[] = [
    { id: 'dns', label: 'DNS', ms: dnsRounds * rtt },
    { id: 'tcp', label: 'TCP', ms: tcpRounds * rtt },
    { id: 'tls', label: 'TLS', ms: tlsRounds * rtt },
    { id: 'http', label: 'Request', ms: httpRounds * rtt },
    { id: 'server', label: 'Server', ms: SERVER_MS },
    { id: 'loss', label: 'Loss wait', ms: lossMs },
  ];

  const setupMs = segments[0].ms + segments[1].ms + segments[2].ms;
  const setupShare = totalMs > 0 ? Math.min(1, setupMs / totalMs) : 0;

  const events: string[] = [];
  if (dnsRounds) events.push('DNS lookup added 1 round trip: the name must become an IP address before any packet can be sent.');
  if (tcpRounds) events.push('TCP handshake added 1 round trip: both sides must agree before data flows.');
  if (input.connection === 'new12') events.push('TLS 1.2 needs 2 round trips; TLS 1.3 needs 1.');
  if (input.connection === 'new13') events.push('TLS 1.3 needs 1 round trip to set up encryption.');
  if (lossMs > 0) {
    events.push(
      `About ${Math.round(lossMs)} ms expected lost to retransmissions: a dropped packet is only resent after a timeout of roughly 1 s (indicative).`,
    );
  }
  if (setupShare > 0.5) events.push('More than half the time is setup, not content: reuse the connection to skip it.');
  if (saturated) events.push('Saturated: shown as >10 s.');

  return {
    rounds,
    segments,
    totalMs,
    totalLabel: saturated ? '>10 s (saturated)' : `${Math.round(totalMs).toLocaleString()} ms`,
    setupShare,
    lossMs,
    saturated,
    events,
  };
}
