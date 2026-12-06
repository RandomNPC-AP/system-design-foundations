import { useMemo, useState } from 'react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented, Slider } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import { CONCEPT, MISSIONS, MISSIONS_FOOTNOTE, MODEL_FOOTNOTE, PRESETS } from './data';
import { FAST_MS, SLOW_OPTIONS, ms, pctText, simulate, type SimInput, type Tone } from './sim';

const DEFAULTS: SimInput = { sTenths: 10, n: 5, slowMs: 500 };
const MAX_BOXES = 10;

const SLOW_CHOICES = SLOW_OPTIONS.map((v) => ({ value: String(v), label: `${v.toLocaleString('en-US')} ms` }));

const TONE_STYLE: Record<Tone, string> = {
  ok: 'text-emerald-400',
  warn: 'text-amber-400',
  bad: 'text-rose-400',
  neutral: 'text-zinc-100',
};

const MARKERS = [
  { x: 0.5, label: 'p50' },
  { x: 0.95, label: 'p95' },
  { x: 0.99, label: 'p99' },
];

export default function Sandbox() {
  const [input, setInput] = useState<SimInput>(DEFAULTS);
  const sim = useMemo(() => simulate(input), [input]);
  const patch = (p: Partial<SimInput>) => setInput((prev) => ({ ...prev, ...p }));
  const sLabel = `${(sim.s * 100).toFixed(1)}%`;
  const boxes = Math.min(sim.n, MAX_BOXES);
  const fastShare = sim.qFast * 100;
  const slowText = ms(sim.slowMs);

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

      <div className="space-y-4 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
        <div className="grid gap-4 md:grid-cols-3">
          <ControlField
            label="Slow-call share s"
            help="How often one backend call hits a slow moment instead of answering in 10 ms."
            value={sLabel}
          >
            <Slider
              aria-label="Slow-call share in tenths of a percent"
              value={input.sTenths}
              min={0}
              max={100}
              step={1}
              onChange={(sTenths) => patch({ sTenths })}
            />
          </ControlField>
          <ControlField
            label="Fan-out N"
            help="How many backend calls the page sends in parallel and must wait for."
            value={sim.n}
          >
            <Slider aria-label="Fan-out N" value={input.n} min={1} max={100} step={1} onChange={(n) => patch({ n })} />
          </ControlField>
          <ControlField
            label="Slow call takes"
            help="How long a slow call takes; a fast one always takes 10 ms."
            value={slowText}
          >
            <Segmented
              value={String(sim.slowMs)}
              options={SLOW_CHOICES}
              onChange={(v) => patch({ slowMs: Number(v) })}
            />
          </ControlField>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
          <h3 className="text-xs font-medium text-zinc-100">One page, {sim.n} parallel calls</h3>
          <div className="flex items-center gap-3">
            <div className="shrink-0 rounded-md border border-sky-400/60 bg-zinc-950 px-2 py-1.5 text-xs text-sky-300">Page</div>
            <ul className="min-w-0 flex-1 space-y-1">
              {Array.from({ length: boxes }, (_, i) => (
                <li key={i} className="flex items-center gap-2 text-xs">
                  <span className="h-px w-4 shrink-0 bg-sky-400/60" aria-hidden />
                  <span className="shrink-0 rounded-md border border-zinc-700 bg-zinc-950 px-1.5 py-0.5 text-zinc-300">
                    Backend {i + 1}
                  </span>
                  <span className="truncate font-mono tabular-nums text-zinc-500">
                    {FAST_MS} ms · slow {sLabel}: {slowText}
                  </span>
                </li>
              ))}
              {sim.n > MAX_BOXES && (
                <li className="font-mono text-xs tabular-nums text-zinc-500">+ {sim.n - MAX_BOXES} more</li>
              )}
            </ul>
          </div>
        </div>

        <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
          <h3 className="text-xs font-medium text-zinc-100">100 page loads</h3>
          <div
            className="grid grid-cols-10 gap-1.5"
            role="img"
            aria-label={`${sim.slowDots} of 100 page loads are slow`}
          >
            {sim.dots.map((slow, i) => (
              <span
                key={i}
                className={cn('size-3.5 justify-self-center rounded-full', slow ? 'bg-amber-400' : 'bg-emerald-500/70')}
              />
            ))}
          </div>
          <p className="flex gap-3 text-xs text-zinc-500">
            <span>
              <span className="mr-1 inline-block size-2 rounded-full bg-emerald-500/70" />
              fast page
            </span>
            <span>
              <span className="mr-1 inline-block size-2 rounded-full bg-amber-400" />
              slow page
            </span>
          </p>
        </div>
      </div>

      <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
        <h3 className="text-xs font-medium text-zinc-100">Page latency distribution</h3>
        <div className="relative pb-5 pt-5">
          <div
            className="flex h-3 w-full overflow-hidden rounded-sm border border-zinc-800 bg-zinc-950"
            role="img"
            aria-label={`${pctText(sim.qFast)} of pages take 10 ms, ${pctText(sim.pSlow)} take ${slowText}`}
          >
            <div className="h-full bg-emerald-500/70" style={{ width: `${fastShare}%` }} />
            <div className="h-full bg-amber-400/80" style={{ width: `${100 - fastShare}%` }} />
          </div>
          {MARKERS.map((m) => (
            <div key={m.label} className="absolute bottom-0 top-0" style={{ left: `${m.x * 100}%` }}>
              <span className="absolute -translate-x-1/2 font-mono text-xs text-zinc-400">{m.label}</span>
              <span className="absolute inset-y-5 -translate-x-1/2 border-l border-dashed border-zinc-300" aria-hidden />
            </div>
          ))}
        </div>
        <p className="font-mono text-xs tabular-nums text-zinc-500">
          <span className="text-emerald-400">{pctText(sim.qFast)} at {FAST_MS} ms</span>
          {' · '}
          <span className={sim.saturated ? 'text-rose-400' : 'text-amber-400'}>{pctText(sim.pSlow)} at {slowText}</span>
        </p>
      </div>

      <dl className="grid grid-cols-2 gap-2 text-xs md:grid-cols-4">
        {sim.metrics.map((m) => (
          <div key={m.label} className="rounded-md border border-zinc-800 bg-zinc-900/40 p-2">
            <dt className="text-zinc-500">
              <span title={m.hint} className="cursor-help border-b border-dotted border-zinc-600">
                {m.label}
              </span>
            </dt>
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

      <p className="max-w-prose text-xs text-zinc-500">{MODEL_FOOTNOTE}</p>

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
