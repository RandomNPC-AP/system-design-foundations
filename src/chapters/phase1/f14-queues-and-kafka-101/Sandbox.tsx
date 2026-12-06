import { useMemo, useState } from 'react';
import { ControlField } from '@/components/ui/ControlField';
import { Slider, Toggle } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import {
  CONCEPT, DEFAULT_NOTE, MISSIONS, MISSION_ARITHMETIC, PRESETS, PRESET_TABLES, WORKLOAD, WORKLOAD_NOTE,
} from './data';
import { CAP, DEFAULTS, fmtNum, simulate, type SimInput, type SimResult, type Tone } from './sim';

const TONE_STYLE: Record<Tone, string> = {
  ok: 'text-emerald-400',
  warn: 'text-amber-400',
  bad: 'text-rose-400',
  neutral: 'text-zinc-100',
};

const ROW = 24;

function Pipeline({ sim }: { sim: SimResult }) {
  const rows = Math.max(sim.p, sim.c);
  const height = rows * ROW + 28;
  const laneY = (j: number) => 28 + j * ROW + 10;
  const consY = (i: number) => 28 + i * ROW + 10;
  const ownerOf: Record<number, number> = {};
  sim.consumers.forEach((c, i) => c.partitions.forEach((p) => (ownerOf[p] = i)));
  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <h3 className="text-xs font-medium text-zinc-100">Who owns which partition</h3>
      <div className="overflow-x-auto">
        <svg viewBox={`0 0 480 ${height}`} className="w-full min-w-96" role="img" aria-label="Partition lanes and the consumers that own them">
          <text x="10" y="14" className="fill-zinc-500 text-[10px]">
            Producer → topic orders ({sim.p} lanes)
          </text>
          <text x="310" y="14" className="fill-zinc-500 text-[10px]">
            Group kitchen ({sim.c} consumers)
          </text>
          {Array.from({ length: sim.p }, (_, j) => (
            <g key={`l${j}`}>
              <rect x="10" y={laneY(j) - 9} width="120" height="18" rx="3" className="fill-zinc-950 stroke-zinc-700" />
              <text x="18" y={laneY(j) + 4} className="fill-zinc-300 font-mono text-[10px]">
                {`P${j} · ${fmtNum(sim.laneRate)}/s`}
              </text>
              {ownerOf[j] !== undefined && (
                <line x1="130" y1={laneY(j)} x2="300" y2={consY(ownerOf[j])} className="stroke-sky-500/60" strokeWidth="1.2" />
              )}
            </g>
          ))}
          {sim.consumers.map((c, i) => {
            const over = c.load > CAP;
            const struck = sim.crash && i === 0;
            return (
              <g key={`c${i}`}>
                <rect
                  x="300"
                  y={consY(i) - 9}
                  width="170"
                  height="18"
                  rx="3"
                  className={cn(
                    'fill-zinc-950',
                    c.idle ? 'stroke-zinc-800' : over ? 'stroke-rose-500' : 'stroke-sky-500/60',
                  )}
                />
                <text
                  x="308"
                  y={consY(i) + 4}
                  className={cn('font-mono text-[10px]', c.idle ? 'fill-zinc-600' : over ? 'fill-rose-400' : 'fill-zinc-300')}
                >
                  {c.idle ? `C${c.index} · idle` : `C${c.index} · ${fmtNum(c.load)}/s`}
                </text>
                {struck && <line x1="304" y1={consY(i)} x2="466" y2={consY(i)} className="stroke-rose-400" strokeWidth="1.2" />}
                {struck && (
                  <text x="462" y={consY(i) + 4} textAnchor="end" className="fill-amber-400 font-mono text-[10px]">
                    {`redoes ${fmtNum(sim.dupes)}`}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
      <p className="text-xs text-zinc-500">
        Sky lines: a lane read by its one owner. Idle consumers have no lane. Rose consumer: load above 100/s.
      </p>
    </div>
  );
}

function LoadBars({ sim }: { sim: SimResult }) {
  const active = sim.consumers.filter((c) => !c.idle);
  const maxLoad = Math.max(CAP, ...active.map((c) => c.load));
  const scale = maxLoad * 1.1;
  const H = 128;
  const capPx = (CAP / scale) * H;
  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <h3 className="text-xs font-medium text-zinc-100">Load per active consumer</h3>
      {active.length === 0 || sim.inRate === 0 ? (
        <p className="text-xs text-zinc-500">No orders arriving: every bar is 0.</p>
      ) : null}
      <div className="relative overflow-x-auto pt-4">
        <div className="relative flex items-end gap-1.5" style={{ height: H }} role="img" aria-label="Messages per second arriving at each active consumer">
          <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-zinc-500" style={{ bottom: capPx }} />
          {active.map((c) => {
            const okPx = (Math.min(c.load, CAP) / scale) * H;
            const overPx = (Math.max(0, c.load - CAP) / scale) * H;
            const struck = sim.crash && c.index === 1;
            return (
              <div key={c.index} className="flex min-w-8 flex-1 flex-col items-center justify-end" style={{ height: H }}>
                {c.load > CAP && (
                  <span className="mb-0.5 whitespace-nowrap font-mono text-[10px] tabular-nums text-rose-400">
                    +{fmtNum(c.load - CAP)}/s behind
                  </span>
                )}
                <div className="flex w-full flex-col justify-end">
                  <div className="w-full bg-rose-500/60 motion-reduce:transition-none" style={{ height: overPx }} />
                  <div className={cn('w-full', struck ? 'bg-amber-500/50' : 'bg-emerald-500/50')} style={{ height: okPx }} />
                </div>
              </div>
            );
          })}
        </div>
        <div className="mt-1 flex gap-1.5">
          {active.map((c) => (
            <div
              key={c.index}
              className={cn(
                'min-w-8 flex-1 text-center font-mono text-[10px] tabular-nums',
                sim.crash && c.index === 1 ? 'text-amber-400 line-through' : 'text-zinc-500',
              )}
            >
              C{c.index}
            </div>
          ))}
        </div>
      </div>
      <p className="text-xs text-zinc-500">
        Bar height = messages/s arriving for that consumer. Dashed line = its capacity of 100/s; the part above it (rose) is what falls behind.
        {sim.crash ? ' Consumer 1 (amber, struck through) crashes and redoes work.' : ''}
      </p>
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

      <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
        <h3 className="text-xs font-medium text-zinc-100">Fixed workload</h3>
        <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-xs text-zinc-400">
          {WORKLOAD.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
        <p className="mt-1.5 text-xs text-zinc-500">{WORKLOAD_NOTE}</p>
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

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-4 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
          <ControlField
            label="Incoming messages/s"
            help="Orders per second arriving during the 5-minute lunch rush."
            value={<span className="font-mono tabular-nums">{fmtNum(sim.inRate)}</span>}
          >
            <Slider aria-label="Incoming messages per second" value={sim.inRate} min={0} max={1000} step={50} onChange={(inRate) => patch({ inRate })} />
          </ControlField>
          <ControlField
            label="Partitions (P)"
            help="Slices of the topic; each is read by at most one consumer in the group."
            value={<span className="font-mono tabular-nums">{sim.p}</span>}
          >
            <Slider aria-label="Partitions" value={sim.p} min={1} max={12} step={1} onChange={(p) => patch({ p })} />
          </ControlField>
          <ControlField
            label="Consumers in the group (C)"
            help="Kitchen consumers sharing the partitions; each handles 100 messages/s."
            value={<span className="font-mono tabular-nums">{sim.c}</span>}
          >
            <Slider aria-label="Consumers in the group" value={sim.c} min={1} max={12} step={1} onChange={(c) => patch({ c })} />
          </ControlField>
          <ControlField
            label="A consumer crashes"
            help="Consumer 1 dies just before committing; its replacement redoes everything since the last commit."
          >
            <Toggle checked={input.crash} onChange={(crash) => patch({ crash })}>
              Crash consumer 1
            </Toggle>
          </ControlField>
        </div>
        <LoadBars sim={sim} />
      </div>

      <Pipeline sim={sim} />

      <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
        {sim.metrics.map((m) => (
          <div key={m.label} className="rounded-md border border-zinc-800 bg-zinc-900/40 p-2">
            <dt className="text-zinc-500">{m.label}</dt>
            <dd className={cn('font-mono tabular-nums', TONE_STYLE[m.tone])}>{m.value}</dd>
            {m.hint && <dd className="font-mono text-[11px] tabular-nums text-zinc-500">{m.hint}</dd>}
          </div>
        ))}
      </dl>

      {sim.events.length > 0 && (
        <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
          <h3 className="text-xs font-medium text-zinc-100">Why this happened</h3>
          <ul className="mt-1.5 space-y-1 text-xs text-zinc-400">
            {sim.events.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
        <h3 className="text-sm font-medium text-zinc-100">Try this in 60 seconds</h3>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-zinc-300">
          {MISSIONS.map((m) => (
            <li key={m}>{m}</li>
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
