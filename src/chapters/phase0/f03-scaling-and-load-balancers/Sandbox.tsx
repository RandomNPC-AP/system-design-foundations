import { useMemo, useState } from 'react';
import { ArrowDown, Network } from 'lucide-react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented, Slider } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import { CONCEPT, MISSIONS, MISSIONS_FOOTNOTE, PRESETS } from './data';
import { simulate, type Algorithm, type Failure, type ServerResult, type SimInput, type Tone } from './sim';

const DEFAULTS: SimInput = { load: 240, servers: 3, algorithm: 'rr', failure: 'none' };

const ALGORITHMS: { value: Algorithm; label: string }[] = [
  { value: 'rr', label: 'Round robin' },
  { value: 'lc', label: 'Least connections' },
  { value: 'sticky', label: 'Sticky' },
];

const FAILURES: { value: Failure; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'down', label: 'One down' },
  { value: 'slow', label: 'One slow' },
];

const BAR_STYLE: Record<ServerResult['state'], string> = {
  ok: 'bg-emerald-500/70',
  busy: 'bg-amber-500/70',
  over: 'bg-rose-500/70',
  down: 'bg-zinc-700',
};

const TONE_STYLE: Record<Tone, string> = {
  ok: 'text-emerald-400',
  warn: 'text-amber-400',
  bad: 'text-rose-400',
  neutral: 'text-zinc-100',
};

export default function Sandbox() {
  const [input, setInput] = useState<SimInput>(DEFAULTS);
  const sim = useMemo(() => simulate(input), [input]);
  const patch = (p: Partial<SimInput>) => setInput((prev) => ({ ...prev, ...p }));

  return (
    <div className="space-y-4">
      <p className="max-w-prose text-sm text-zinc-300">{CONCEPT}</p>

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
            label="Incoming load"
            help="Requests per second arriving at the load balancer."
            value={<span className="font-mono tabular-nums">{input.load} rps</span>}
          >
            <Slider aria-label="Incoming load in requests per second" value={input.load} min={0} max={600} step={10} onChange={(load) => patch({ load })} />
          </ControlField>
          <ControlField
            label="Servers"
            help="How many identical servers sit behind the balancer, 100 rps each."
            value={<span className="font-mono tabular-nums">{input.servers}</span>}
          >
            <Slider aria-label="Number of servers" value={input.servers} min={1} max={6} step={1} onChange={(servers) => patch({ servers })} />
          </ControlField>
          <ControlField label="Algorithm" help="How the balancer picks a server for each request.">
            <Segmented value={input.algorithm} options={ALGORITHMS} onChange={(algorithm) => patch({ algorithm })} />
          </ControlField>
          <ControlField label="Failure" help="Server 1 crashes, or keeps running at half speed (50 rps).">
            <Segmented value={input.failure} options={FAILURES} onChange={(failure) => patch({ failure })} />
          </ControlField>
        </div>

        <div className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
          <div className="flex items-center justify-center gap-1.5 rounded-md border border-sky-500/40 bg-sky-500/10 px-2 py-1.5 text-xs text-sky-300">
            <Network className="size-3.5 opacity-70" aria-hidden />
            Load balancer
            <span className="font-mono tabular-nums">{Math.round(input.load)} rps</span>
          </div>

          <ul className="space-y-2">
            {sim.servers.map((s) => (
              <li key={s.index} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-1.5 text-zinc-300">
                    <ArrowDown className={cn('size-3.5', s.alive ? 'text-sky-400' : 'text-zinc-600')} aria-hidden />
                    <span>Server {s.index}</span>
                    {s.slow && <span className="font-mono tabular-nums text-amber-400">slow · 50 rps</span>}
                    {!s.alive && <span className="font-mono text-rose-400">down</span>}
                  </span>
                  <span className="font-mono tabular-nums text-zinc-400">
                    {s.alive ? `${Math.round(s.load)} rps · ` : '0 rps · '}
                    <span className={s.state === 'over' ? 'text-rose-400' : s.state === 'busy' ? 'text-amber-400' : s.alive ? 'text-emerald-400' : 'text-zinc-500'}>
                      {s.utilLabel}
                    </span>
                  </span>
                </div>
                <div
                  className="relative h-3 w-full overflow-hidden rounded-sm border border-zinc-800 bg-zinc-950"
                  role="img"
                  aria-label={`Server ${s.index}: ${s.alive ? s.utilLabel + ' utilisation' : 'down'}`}
                >
                  <div className={cn('h-full transition-[width] motion-reduce:transition-none', BAR_STYLE[s.state])} style={{ width: `${s.fill * 100}%` }} />
                  <div className="absolute inset-y-0 left-1/2 border-l border-dashed border-zinc-400" aria-hidden />
                </div>
              </li>
            ))}
          </ul>
          <p className="text-xs text-zinc-500">Bar track is 0 to 200%; the dashed line is 100% of capacity.</p>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-2 text-xs md:grid-cols-3">
        {sim.metrics.map((m) => (
          <div key={m.label} className="rounded-md border border-zinc-800 bg-zinc-900/40 p-2">
            <dt className="text-zinc-500">{m.label}</dt>
            <dd className={cn('font-mono tabular-nums', TONE_STYLE[m.tone])}>{m.value}</dd>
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
        <p className="mt-2 text-xs text-zinc-500">{MISSIONS_FOOTNOTE}</p>
      </div>
    </div>
  );
}
