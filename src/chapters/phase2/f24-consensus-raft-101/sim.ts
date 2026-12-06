export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';
export type Failure = 'none' | 'crash' | 'split' | 'two';
export type TimeoutMode = 'random' | 'same';
export type Size = 3 | 4 | 5 | 7;

export interface SimInput {
  size: number; // one of SIZES
  failure: Failure;
  timeouts: TimeoutMode;
  flush: number; // ms, 1-20
}

export interface Metric {
  label: string;
  value: string;
  tone: Tone;
  hint?: string;
}

export type NodeRole = 'leader' | 'follower' | 'candidate' | 'down';

export interface NodeView {
  id: string;
  role: NodeRole;
  /** Role text drawn inside the node, e.g. "leader · term 2". */
  roleLabel: string;
  timeoutMs: number;
  /** In a group that cannot reach a majority. */
  stuck: boolean;
  /** 0 = group A (N1's side of a split), 1 = the rest. */
  side: 0 | 1;
}

export interface Arrow {
  to: string;
  rtt: number;
  counts: boolean;
}

export interface SimResult {
  n: number;
  Q: number;
  f: number;
  failure: Failure;
  same: boolean;
  flush: number;
  nodes: NodeView[];
  leader: string | null;
  term: number;
  canLead: boolean;
  split: boolean;
  /** Names of the two groups when failure is a split. */
  groupALabel: string;
  groupBLabel: string;
  arrows: Arrow[];
  commitRtt: number;
  commitMs: number;
  pauseMs: number;
  voteRtt: number;
  candTimeout: number;
  upCount: number;
  metrics: Metric[];
  events: string[];
}

// All constants are indicative toy numbers.
export const D: Record<string, number> = { N1: 1, N2: 1, N3: 3, N4: 5, N5: 7, N6: 9, N7: 11 };
export const TIMEOUT: Record<string, number> = { N1: 290, N2: 210, N3: 180, N4: 240, N5: 160, N6: 270, N7: 255 };
export const SAME_MS = 200;
export const HEARTBEAT = 50;
export const SIZES = [3, 4, 5, 7] as const;
export const FAILURES: Failure[] = ['none', 'crash', 'split', 'two'];
export const IDS = ['N1', 'N2', 'N3', 'N4', 'N5', 'N6', 'N7'];

export const DEFAULTS: SimInput = { size: 5, failure: 'none', timeouts: 'random', flush: 1 };

export const FAILURE_LABEL: Record<Failure, string> = {
  none: 'None',
  crash: 'Leader crashes',
  split: 'Network split',
  two: 'Two nodes crash',
};

function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, finite(n, lo)));
}

const rtt = (a: string, b: string): number => (D[a] ?? 0) + (D[b] ?? 0);

/** (Q - 1)-th smallest round trip from x to the other nodes of set. Call only when set has at least Q nodes. */
function round(x: string, set: string[], Q: number): number {
  const list = set
    .filter((j) => j !== x)
    .map((j) => rtt(x, j))
    .sort((a, b) => a - b);
  return finite(list[Q - 2] ?? list[list.length - 1] ?? 0);
}

function ordinal(k: number): string {
  if (k === 1) return '1st';
  if (k === 2) return '2nd';
  if (k === 3) return '3rd';
  return `${k}th`;
}

export function rangeLabel(ids: string[]): string {
  if (ids.length === 0) return '';
  if (ids.length === 1) return ids[0];
  return `${ids[0]}–${ids[ids.length - 1]}`;
}

export function simulate(input: SimInput): SimResult {
  const n = (SIZES as readonly number[]).includes(input.size) ? input.size : 5;
  const failure: Failure = FAILURES.includes(input.failure) ? input.failure : 'none';
  const same = input.timeouts === 'same';
  const F = clamp(Math.round(input.flush), 1, 20);
  const nodes = IDS.slice(0, n);
  const Q = Math.floor(n / 2) + 1;
  const f = n - Q;

  // 1. who is up and which group can elect
  let group: string[];
  let down: string[] = [];
  let sideA: string[] = [];
  if (failure === 'crash') {
    down = ['N1'];
    group = nodes.filter((x) => x !== 'N1');
  } else if (failure === 'two') {
    down = ['N1', 'N2'];
    group = nodes.filter((x) => x !== 'N1' && x !== 'N2');
  } else if (failure === 'split') {
    const a = Math.floor(n / 2);
    sideA = nodes.slice(0, a);
    group = nodes.filter((x) => !sideA.includes(x));
  } else {
    group = nodes;
  }
  const canLead = failure === 'none' ? true : group.length >= Q;
  const splitMode = failure === 'split';
  const upCount = failure === 'crash' ? n - 1 : failure === 'two' ? n - 2 : n;

  // 3. leader, election and commit
  const noneRtt = round('N1', nodes, Q);
  const noneCommit = noneRtt + F;
  let leader: string | null = null;
  let term = 1;
  let pauseMs = 0;
  let voteRtt = 0;
  let commitRtt = 0;
  let commitMs = 0;
  let cand = '';
  let candTimeout = 0;
  if (failure === 'none') {
    leader = 'N1';
    commitRtt = noneRtt;
    commitMs = noneCommit;
  } else if (canLead) {
    cand = group.reduce((best, x) => ((TIMEOUT[x] ?? 0) < (TIMEOUT[best] ?? 0) ? x : best), group[0]);
    candTimeout = TIMEOUT[cand] ?? 0;
    voteRtt = round(cand, group, Q);
    pauseMs = finite((same ? SAME_MS : 0) + candTimeout + voteRtt + F);
    leader = cand;
    term = same ? 3 : 2;
    commitRtt = voteRtt;
    commitMs = finite(commitRtt + F);
  }

  const groupALabel = rangeLabel(sideA);
  const groupBLabel = rangeLabel(group);
  const unavailable = 'no quorum (unavailable)';

  // node views
  const nodeViews: NodeView[] = nodes.map((id) => {
    const inA = sideA.includes(id);
    const side: 0 | 1 = inA ? 0 : 1;
    const isDown = down.includes(id);
    const timeoutMs = same ? SAME_MS : TIMEOUT[id] ?? 0;
    if (isDown) return { id, role: 'down', roleLabel: 'down', timeoutMs, stuck: false, side };
    if (failure === 'none') {
      return { id, role: id === 'N1' ? 'leader' : 'follower', roleLabel: id === 'N1' ? 'leader · term 1' : 'follower', timeoutMs, stuck: false, side };
    }
    if (canLead && group.includes(id)) {
      const isLeader = id === leader;
      return { id, role: isLeader ? 'leader' : 'follower', roleLabel: isLeader ? `leader · term ${term}` : 'follower', timeoutMs, stuck: false, side };
    }
    // in a group without a majority
    if (id === 'N1' && splitMode) {
      return { id, role: 'leader', roleLabel: 'leader · term 1', timeoutMs, stuck: true, side };
    }
    return { id, role: 'candidate', roleLabel: 'candidate', timeoutMs, stuck: true, side };
  });

  // replication arrows
  const arrows: Arrow[] = [];
  if (leader) {
    const set = failure === 'none' ? nodes : group;
    const list = set
      .filter((j) => j !== leader)
      .map((j) => ({ to: j, rtt: rtt(leader as string, j) }))
      .sort((a, b) => a.rtt - b.rtt || a.to.localeCompare(b.to));
    list.forEach((x, i) => arrows.push({ to: x.to, rtt: x.rtt, counts: i < Q - 1 }));
  }

  // events
  const events: string[] = [];
  events.push(
    `${n} nodes: a majority is ${Q}, so up to ${f} can be down and the other ${Q} still decide. Two majorities always share at least one node, so they can't decide two different things.`,
  );
  if (n === 4) {
    events.push(
      `4 nodes need 3 for a majority, so they survive 1 failure, the same as 3 nodes, while each commit waits for the 2nd fastest follower instead of the 1st (${commitMs > 0 ? commitMs : round('N1', nodes, Q) + F} ms vs ${2 + F} ms with 3 nodes, at this flush). Odd sizes don't waste a node.`,
    );
  }
  if (n === 7) {
    events.push('7 nodes survive 3 failures, but every commit waits for the 3rd fastest follower and the leader sends each entry to 6 followers.');
  }
  if (failure === 'none') {
    events.push('N1 leads term 1 and sends a heartbeat every 50 ms, so no follower\'s timeout (160–290 ms) ever runs out and no election starts.');
    if (same) events.push('Timeouts only matter when heartbeats stop; with N1 healthy, everyone\'s 200 ms timer keeps being reset.');
  }
  if (leader) {
    events.push(
      `Each entry is committed once ${Q} of ${n} have it on disk: the leader plus its ${Q - 1} fastest followers (${commitRtt} ms round trip + ${F} ms flush = ${commitMs} ms). Slower followers catch up without holding anyone up.`,
    );
  }
  if ((failure === 'crash' || failure === 'two') && canLead) {
    const downText = failure === 'crash' ? 'N1' : 'N1 and N2';
    if (!same) {
      events.push(
        `${downText} stopped sending heartbeats. ${cand}'s timeout (${candTimeout} ms) ran out first, so it started term 2, voted for itself and asked the others; ${Q - 1} votes came back after ${voteRtt} ms + ${F} ms flush: leader at ${pauseMs} ms.`,
      );
    }
  }
  if (failure !== 'none' && canLead && same) {
    events.push(
      `Every follower timed out at the same 200 ms and voted for itself, so no one reached ${Q} votes: term 2 ended with no leader (a split vote). Each then waited a fresh random timeout; ${cand}'s ${candTimeout} ms ran out first and it won term 3 at ${pauseMs} ms.`,
    );
  }
  if (failure !== 'none' && canLead && cand !== 'N1' && commitMs > noneCommit) {
    events.push(
      `${cand} is farther from the others than N1 was, so its commits wait for a ${commitRtt} ms round trip instead of ${noneRtt} ms: where the leader sits sets commit speed.`,
    );
  }
  if (failure !== 'none' && canLead) {
    events.push(
      `${cand} could win only because its log held every committed entry; a node missing one would have been refused votes (the up-to-date log rule).`,
    );
  }
  if (splitMode && canLead) {
    events.push(
      `The network split ${groupALabel} | ${groupBLabel}. ${groupALabel} reach only ${sideA.length} of ${n}, fewer than ${Q}: N1 still believes it leads term 1, but nothing it accepts can commit, so its clients time out instead of getting a different answer. ${groupBLabel} have ${Q} or more and elected ${cand}.`,
    );
    if (n >= 4) {
      events.push(
        `On N1's side, N2 times out and asks for votes in term 2; N1 sees the higher term and steps down, but 2 votes are not ${Q}. That group keeps retrying until the split heals.`,
      );
    }
  }
  if (splitMode && !canLead) {
    events.push(
      `Neither group has ${Q} of ${n}: both keep timing out and starting elections (term 2, 3, 4, …) that can never win. No writes commit anywhere until the split heals. That is the price of never having two leaders.`,
    );
  }
  if (failure === 'two' && !canLead) {
    events.push(
      `Only ${upCount} of ${n} nodes are up and a majority needs ${Q}: no leader can be elected and no entry can commit until a node comes back. ${n} nodes survive only ${f} failure${f === 1 ? '' : 's'}.`,
    );
  }
  if (splitMode) {
    events.push(
      `When the network heals, N1 hears term ${canLead ? term : 'a higher number'}, steps down and throws away anything it accepted but never committed; those clients got a timeout, not OK, and retry.`,
    );
  }
  if (F >= 10) {
    events.push(
      `Every commit and every vote waits for a ${F} ms disk flush${leader ? `: commits take ${commitMs} ms` : ''}. Coordination stores want fast disks (SSDs).`,
    );
  }

  // metrics
  const metrics: Metric[] = [];
  metrics.push({
    label: 'Majority',
    value: `${Q} of ${n} · tolerates ${f} down`,
    tone: n === 4 ? 'warn' : 'neutral',
    hint: `more than half of ${n}; ${n} − ${Q} = ${f}`,
  });
  metrics.push({
    label: 'Leader',
    value: !leader ? `none · ${unavailable}` : failure === 'none' ? 'N1 · term 1' : same ? `${leader} · term 3 (term 2 was a split vote)` : `${leader} · term 2`,
    tone: !leader ? 'bad' : same && failure !== 'none' ? 'warn' : 'ok',
  });
  metrics.push({
    label: 'Commit latency',
    value: leader ? `${commitMs} ms` : unavailable,
    tone: !leader ? 'bad' : commitMs <= 5 ? 'ok' : commitMs <= 15 ? 'warn' : 'bad',
    hint: leader ? `${commitRtt} ms round trip to the ${ordinal(Q - 1)} fastest follower + ${F} ms flush` : undefined,
  });
  metrics.push({
    label: 'Writes paused',
    value: failure === 'none' ? '0 ms' : leader ? `${pauseMs} ms` : `until ${Q} of ${n} can reach each other · ${unavailable}`,
    tone: failure === 'none' ? 'ok' : leader ? (pauseMs <= 400 ? 'warn' : 'bad') : 'bad',
    hint: failure !== 'none' && leader ? `${same ? '200 ms split vote + ' : ''}${candTimeout} ms timeout + ${voteRtt} ms vote round trip + ${F} ms flush` : undefined,
  });
  let groupsValue: string;
  let groupsTone: Tone;
  if (splitMode) {
    groupsValue = `${groupALabel}: stopped · ${groupBLabel}: ${canLead ? 'working' : 'stopped'}`;
    groupsTone = canLead ? 'warn' : 'bad';
  } else {
    groupsValue = `${upCount} of ${n} up · ${Q} needed`;
    groupsTone = upCount < Q ? 'bad' : 'ok';
  }
  metrics.push({ label: 'Nodes and groups', value: groupsValue, tone: groupsTone });

  return {
    n,
    Q,
    f,
    failure,
    same,
    flush: F,
    nodes: nodeViews,
    leader,
    term,
    canLead,
    split: splitMode,
    groupALabel,
    groupBLabel,
    arrows,
    commitRtt,
    commitMs,
    pauseMs,
    voteRtt,
    candTimeout,
    upCount,
    metrics,
    events,
  };
}
