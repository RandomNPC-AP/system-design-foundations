import { useMemo, useState } from 'react';
import { ArrowDown, Server } from 'lucide-react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented, Slider } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import { CONCEPT, MISSIONS, MISSIONS_FOOTNOTE, NOTE_EVENT_LOOP, PRESETS } from './data';
import { fmt, simulate, type Bar, type Model, type SimInput, type Tone } from './sim';

const DEFAULTS: SimInput = { model: 'threadPool', load: 200, threads: 10, pool: 5 };

const MODELS: { value: Model; label: string }[] = [
  { value: 'threadPool', label: 'Thread pool' },
  { value: 'eventLoop', label: 'Event loop' },
];

const BAR_STYLE: Record<Bar['tone'], string> = {
  ok: 'bg-emerald-500/70',
  warn: 'bg-amber-500/70',
  bad: 'bg-rose-500/70',
  neutral: 'bg-zinc-700',
};

const BAR_TEXT: Record<Bar['tone'], string> = {
  ok: 'text-emerald-400',
  warn: 'text-amber-400',
  bad: 'text-rose-400',
  neutral: 'text-zinc-500',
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
  const loop = input.model === 'eventLoop';
  const servedShare = input.load > 0 ? Math.min(100, (sim.served / input.load) * 100) : 0;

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
          <ControlField label="Model" help="One blocked thread per request, or one thread that never waits.">
            <Segmented value={input.model} options={MODELS} onChange={(model) => patch({ model })} />
          </ControlField>
          <ControlField
            label="Incoming load"
            help="Requests per second arriving at this one server."
            value={<span className="font-mono tabular-nums">{input.load} rps</span>}
          >
            <Slider aria-label="Incoming load in requests per second" value={input.load} min={0} max={400} step={10} onChange={(load) => patch({ load })} />
          </ControlField>
          <ControlField
            label="Worker threads"
            help="Size of the thread pool; each thread reserves about 1 MB (indicative)."
            value={<span className="font-mono tabular-nums">{loop ? '1 (event loop)' : input.threads}</span>}
          >
            {loop ? (
              <p className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-400">{NOTE_EVENT_LOOP}</p>
            ) : (
              <Slider aria-label="Worker threads" value={input.threads} min={0} max={200} step={5} onChange={(threads) => patch({ threads })} />
            )}
          </ControlField>
          <ControlField
            label="DB connection pool"
            help="Open database connections the server can lend out at once."
            value={<span className="font-mono tabular-nums">{input.pool}</span>}
          >
            <Slider aria-label="Database connection pool size" value={input.pool} min={0} max={40} step={1} onChange={(pool) => patch({ pool })} />
          </ControlField>
        </div>

        <div className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono tabular-nums text-sky-300">
                <ArrowDown className="mr-1 inline size-3.5 opacity-70" aria-hidden />
                {fmt(input.load)} rps in
              </span>
              <span className="font-mono tabular-nums">
                <span className="text-sky-400">{fmt(sim.served)} served</span>
                <span className="text-zinc-600"> · </span>
                <span className={sim.turnedAway > 0 ? 'text-rose-400' : 'text-zinc-500'}>{fmt(sim.turnedAway)} turned away</span>
              </span>
            </div>
            <div
              className="flex h-2 w-full overflow-hidden rounded-sm border border-zinc-800 bg-zinc-950"
              role="img"
              aria-label={`${fmt(sim.served)} rps served, ${fmt(sim.turnedAway)} rps turned away`}
            >
              <div className="h-full bg-sky-500/70 transition-[width] motion-reduce:transition-none" style={{ width: `${servedShare}%` }} />
              <div className="h-full bg-rose-500/70 transition-[width] motion-reduce:transition-none" style={{ width: input.load > 0 ? `${100 - servedShare}%` : '0%' }} />
            </div>
          </div>

          <div className="rounded-md border border-zinc-800 p-2">
            <div className="mb-2 flex items-center gap-1.5 text-xs text-zinc-300">
              <Server className="size-3.5 opacity-70" aria-hidden />
              One server · {loop ? 'event loop' : 'thread pool'}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {sim.bars.map((b) => (
                <div
                  key={b.key}
                  className={cn('space-y-1 rounded-md border p-1.5', b.isBottleneck ? 'border-sky-400' : 'border-zinc-800')}
                >
                  <div className="flex items-center justify-between gap-1 text-xs text-zinc-300">
                    <span>{b.label}</span>
                    {b.isBottleneck && <span className="font-mono text-sky-400">bottleneck</span>}
                  </div>
                  <div
                    className="flex h-24 w-full items-end overflow-hidden rounded-sm border border-zinc-800 bg-zinc-950"
                    role="img"
                    aria-label={`${b.label}: ${b.valueText}`}
                  >
                    <div
                      className={cn('w-full transition-[height] motion-reduce:transition-none', BAR_STYLE[b.tone])}
                      style={{ height: `${(b.util ?? 0) * 100}%` }}
                    />
                  </div>
                  <div className={cn('font-mono text-xs tabular-nums', BAR_TEXT[b.tone])}>{b.valueText}</div>
                  <div className="font-mono text-xs tabular-nums text-zinc-500">{b.detail}</div>
                </div>
              ))}
            </div>
          </div>

          <table className="w-full text-left text-xs">
            <caption className="pb-1 text-left text-zinc-500">Limits: the most rps each resource allows</caption>
            <tbody className="text-zinc-300">
              {sim.limits.map((l) => (
                <tr key={l.key} className="border-t border-zinc-800">
                  <td className="py-1 pr-2 text-zinc-400">{l.label}</td>
                  <td className={cn('py-1 font-mono tabular-nums', sim.bottleneck === l.key ? 'text-sky-400' : '')}>{l.text}</td>
                </tr>
              ))}
            </tbody>
          </table>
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
