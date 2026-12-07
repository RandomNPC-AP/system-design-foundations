import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented, Slider } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import { CONCEPT, DEFAULT_NOTE, IDEA, MISSIONS, MISSION_ARITHMETIC, MODEL, PRESETS, PRESET_TABLES } from './data';
import { DEFAULTS, FAILURE_LABEL, SAME_MS, SIZES, simulate, type Failure, type SimInput, type SimResult, type Tone, type TimeoutMode } from './sim';

const SIZE_CHOICES = SIZES.map((s) => ({ value: String(s), label: String(s) }));
const FAILURE_CHOICES: { value: Failure; label: string }[] = (['none', 'crash', 'split', 'two'] as Failure[]).map((f) => ({
  value: f,
  label: FAILURE_LABEL[f],
}));
const TIMEOUT_CHOICES: { value: TimeoutMode; label: string }[] = [
  { value: 'random', label: 'Random spread (150–300 ms)' },
  { value: 'same', label: 'Same for all (200 ms)' },
];

const TONE_STYLE: Record<Tone, string> = {
  ok: 'text-emerald-400',
  warn: 'text-amber-400',
  bad: 'text-rose-400',
  neutral: 'text-zinc-100',
};

const W = 640;
const H = 300;

interface Pos {
  x: number;
  y: number;
}

function layout(sim: SimResult): Record<string, Pos> {
  const out: Record<string, Pos> = {};
  if (sim.split) {
    const a = sim.nodes.filter((nd) => nd.side === 0);
    const bb = sim.nodes.filter((nd) => nd.side === 1);
    a.forEach((nd, i) => (out[nd.id] = { x: 130, y: ((i + 1) * H) / (a.length + 1) }));
    bb.forEach((nd, i) => (out[nd.id] = { x: 510, y: ((i + 1) * H) / (bb.length + 1) }));
    return out;
  }
  const n = sim.nodes.length;
  sim.nodes.forEach((nd, i) => {
    const ang = (-90 + (360 / n) * i) * (Math.PI / 180);
    out[nd.id] = { x: W / 2 + 230 * Math.cos(ang), y: H / 2 + 100 * Math.sin(ang) };
  });
  return out;
}

function Ring({ sim }: { sim: SimResult }) {
  const pos = layout(sim);
  const leaderPos = sim.leader ? pos[sim.leader] : undefined;
  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <h3 className="text-xs font-medium text-zinc-100">Node ring</h3>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Cluster nodes, roles and replication arrows">
        {sim.split && (
          <>
            <line x1={W / 2} y1={8} x2={W / 2} y2={H - 8} className="stroke-amber-400" strokeDasharray="6 4" strokeWidth={1.5} />
            <text x={W / 2 + 6} y={18} className="fill-amber-400 text-[11px]">
              network split
            </text>
          </>
        )}
        {leaderPos &&
          sim.arrows.map((a) => {
            const p = pos[a.to];
            if (!p) return null;
            return (
              <g key={a.to}>
                <line
                  x1={leaderPos.x}
                  y1={leaderPos.y}
                  x2={p.x}
                  y2={p.y}
                  className={a.counts ? 'stroke-emerald-500/70' : 'stroke-zinc-600'}
                  strokeWidth={a.counts ? 2 : 1}
                  strokeDasharray={a.counts ? undefined : '3 3'}
                />
                <text
                  x={(leaderPos.x + p.x) / 2}
                  y={(leaderPos.y + p.y) / 2 - 3}
                  textAnchor="middle"
                  className={cn('font-mono text-[10px]', a.counts ? 'fill-emerald-400' : 'fill-zinc-500')}
                >
                  {a.rtt} ms
                </text>
              </g>
            );
          })}
        {sim.nodes.map((nd) => {
          const p = pos[nd.id];
          if (!p) return null;
          const down = nd.role === 'down';
          const stroke = down
            ? 'stroke-rose-500'
            : nd.stuck
              ? 'stroke-zinc-600'
              : nd.role === 'leader'
                ? 'stroke-emerald-400'
                : 'stroke-sky-500/60';
          const fill = down ? 'fill-rose-500/10' : nd.stuck ? 'fill-zinc-900' : nd.role === 'leader' ? 'fill-emerald-500/15' : 'fill-zinc-950';
          return (
            <g key={nd.id}>
              <circle cx={p.x} cy={p.y} r={22} className={cn(stroke, fill)} strokeWidth={2} />
              <text x={p.x} y={p.y + 4} textAnchor="middle" className={cn('font-mono text-xs', down ? 'fill-rose-400' : nd.stuck ? 'fill-zinc-400' : 'fill-zinc-100')}>
                {nd.id}
              </text>
              {down && <line x1={p.x - 16} y1={p.y + 8} x2={p.x + 16} y2={p.y - 8} className="stroke-rose-500" strokeWidth={2} />}
              <text x={p.x} y={p.y + 38} textAnchor="middle" className={cn('text-[10px]', down ? 'fill-rose-400' : nd.role === 'leader' && !nd.stuck ? 'fill-emerald-400' : 'fill-zinc-400')}>
                {nd.roleLabel}
              </text>
              <text x={p.x} y={p.y + 50} textAnchor="middle" className="fill-zinc-500 font-mono text-[10px]">
                {down ? '' : `${nd.timeoutMs} ms`}
              </text>
              {nd.stuck && (
                <text x={p.x} y={p.y - 28} textAnchor="middle" className="fill-zinc-500 text-[10px]">
                  can&apos;t reach a majority
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-400">
        <span>
          <span className="mr-1 inline-block size-2 rounded-sm bg-emerald-500/70" />
          leader and the {sim.Q - 1} fastest followers (counts toward majority)
        </span>
        <span>
          <span className="mr-1 inline-block size-2 rounded-sm bg-zinc-600" />
          not waited for
        </span>
        <span>
          <span className="mr-1 inline-block size-2 rounded-sm bg-rose-500" />
          down
        </span>
        <span className="text-zinc-500">small mono number = election timeout</span>
      </div>
    </div>
  );
}

function Strip({ sim }: { sim: SimResult }) {
  const box = 'rounded-md border px-2 py-1 text-xs';
  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <h3 className="text-xs font-medium text-zinc-100">Election strip</h3>
      {sim.failure === 'none' ? (
        <p className="text-xs text-zinc-500">No election: heartbeats every 50 ms keep every timer from running out.</p>
      ) : !sim.leader ? (
        <p className="text-xs text-rose-400">No election can be won: no group has {sim.Q} of {sim.n} nodes (no quorum, unavailable).</p>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5 font-mono tabular-nums">
          <span className={cn(box, 'border-zinc-700 text-zinc-400')}>0 ms · last heartbeat</span>
          <ArrowRight className="size-3.5 text-zinc-500" aria-hidden />
          {sim.same && (
            <>
              <span className={cn(box, 'border-rose-500/50 bg-rose-500/10 text-rose-300')}>term 2: split vote · {SAME_MS} ms wasted</span>
              <ArrowRight className="size-3.5 text-zinc-500" aria-hidden />
            </>
          )}
          <span className={cn(box, 'border-amber-500/50 bg-amber-500/10 text-amber-300')}>timeout {sim.candTimeout} ms</span>
          <ArrowRight className="size-3.5 text-zinc-500" aria-hidden />
          <span className={cn(box, 'border-amber-500/50 bg-amber-500/10 text-amber-300')}>
            vote round {sim.voteRtt} + {sim.flush} ms
          </span>
          <ArrowRight className="size-3.5 text-zinc-500" aria-hidden />
          <span className={cn(box, 'border-emerald-500/60 bg-emerald-500/10 text-emerald-300')}>
            {sim.leader} leads term {sim.term} at {sim.pauseMs} ms
          </span>
        </div>
      )}
    </div>
  );
}

export default function Sandbox() {
  const [input, setInput] = useState<SimInput>(DEFAULTS);
  const sim = useMemo(() => simulate(input), [input]);
  const patch = (p: Partial<SimInput>) => setInput((prev) => ({ ...prev, ...p }));

  return (
    <div className="space-y-4">
      <p className="max-w-prose text-sm text-zinc-300">{CONCEPT}</p>
      <p className="max-w-prose text-sm text-zinc-300">One idea: {IDEA}</p>

      <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
        <h3 className="text-xs font-medium text-zinc-100">Fixed model (all indicative)</h3>
        <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-xs text-zinc-400">
          {MODEL.map((m, i) => (
            <li key={i}>{m}</li>
          ))}
        </ul>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-zinc-500">Presets</span>
        {PRESETS.map((p) => (
          <button
            key={p.name}
            type="button"
            onClick={() => setInput(p.input)}
            className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-xs text-amber-300 hover:bg-amber-500/20"
          >
            {p.name}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setInput(DEFAULTS)}
          className="rounded-md border border-zinc-800 px-2 py-1 text-xs text-zinc-400 hover:text-zinc-200"
        >
          Reset
        </button>
      </div>

      <div className="grid gap-4 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 md:grid-cols-2">
        <ControlField
          label="Cluster size (n)"
          help="How many nodes vote; a majority is more than half of them."
          value={<span>{sim.n} nodes</span>}
        >
          <Segmented value={String(sim.n)} options={SIZE_CHOICES} onChange={(v) => patch({ size: Number(v) })} />
        </ControlField>
        <ControlField
          label="Failure"
          help="What goes wrong right after a heartbeat: nothing, N1 dies, the network cuts N1's group off, or N1 and N2 die."
          value={<span>{FAILURE_LABEL[sim.failure]}</span>}
        >
          <Segmented value={sim.failure} options={FAILURE_CHOICES} onChange={(failure) => patch({ failure })} />
        </ControlField>
        <ControlField
          label="Election timeouts"
          help="How long each follower waits without a heartbeat before asking for votes."
          value={<span>{sim.same ? 'all 200 ms' : 'random'}</span>}
        >
          <Segmented value={input.timeouts} options={TIMEOUT_CHOICES} onChange={(timeouts) => patch({ timeouts })} />
        </ControlField>
        <ControlField
          label="Disk flush (F)"
          help="Time to flush a log entry or a vote to disk before replying."
          value={<span>{sim.flush} ms</span>}
        >
          <Slider aria-label="Disk flush in milliseconds" value={sim.flush} min={1} max={20} step={1} onChange={(flush) => patch({ flush })} />
        </ControlField>
      </div>

      <Ring sim={sim} />
      <Strip sim={sim} />

      <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
        {sim.metrics.map((m) => (
          <div key={m.label} className="rounded-md border border-zinc-800 bg-zinc-900/40 p-2">
            <dt className="text-zinc-500">{m.label}</dt>
            <dd className={cn('font-mono tabular-nums', TONE_STYLE[m.tone])}>{m.value}</dd>
            {m.hint && <dd className="font-mono text-[11px] tabular-nums text-zinc-500">{m.hint}</dd>}
          </div>
        ))}
      </dl>

      <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
        <h3 className="text-xs font-medium text-zinc-100">Why this happened</h3>
        <ul className="mt-1.5 space-y-1 text-xs text-zinc-400">
          {sim.events.map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ul>
      </div>

      <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
        <h3 className="text-sm font-medium text-zinc-100">Try this in 60 seconds</h3>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-zinc-300">
          {MISSIONS.map((m, i) => (
            <li key={i}>{m}</li>
          ))}
        </ol>
        <p className="mt-2 text-xs text-zinc-500">{DEFAULT_NOTE}</p>
      </div>

      <details className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
        <summary className="cursor-pointer text-xs font-medium text-sky-400">Worked arithmetic for the presets and missions</summary>
        <div className="mt-3 space-y-4">
          {PRESET_TABLES.map((t) => (
            <div key={t.name} className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <caption className="pb-1 text-left font-medium text-zinc-100">{t.name}</caption>
                <thead>
                  <tr className="text-zinc-500">
                    <th className="p-1.5 font-medium">Quantity</th>
                    <th className="p-1.5 font-medium">Arithmetic</th>
                    <th className="p-1.5 font-medium">Value</th>
                  </tr>
                </thead>
                <tbody className="text-zinc-300">
                  {t.rows.map(([q, a, v]) => (
                    <tr key={q} className="border-t border-zinc-800 align-top">
                      <td className="p-1.5">{q}</td>
                      <td className="p-1.5 font-mono tabular-nums">{a}</td>
                      <td className="p-1.5 font-mono tabular-nums text-zinc-100">{v}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
          <p className="text-xs text-zinc-500">{MISSION_ARITHMETIC}</p>
        </div>
      </details>
    </div>
  );
}
