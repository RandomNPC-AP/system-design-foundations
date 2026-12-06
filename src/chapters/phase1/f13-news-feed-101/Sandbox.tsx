import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented, Slider } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import {
  CONCEPT, DEFAULT_NOTE, MISSIONS, MISSION_ARITHMETIC, PRESETS, PRESET_TABLES, WORKLOAD, WORKLOAD_NOTE,
} from './data';
import { DEFAULTS, T_OPTIONS, simulate, type Mode, type SimInput, type SimResult, type Tone } from './sim';

const MODES: { value: Mode; label: string }[] = [
  { value: 'pull', label: 'Pull' },
  { value: 'push', label: 'Push' },
  { value: 'hybrid', label: 'Hybrid' },
];

const T_CHOICES = T_OPTIONS.map((t) => ({ value: String(t), label: t.toLocaleString('en-US') }));

const TONE_STYLE: Record<Tone, string> = {
  ok: 'text-emerald-400',
  warn: 'text-amber-400',
  bad: 'text-rose-400',
  neutral: 'text-zinc-100',
};

function Node({ label, sub, active }: { label: string; sub?: string; active: boolean }) {
  return (
    <div
      className={cn(
        'rounded-md border px-2 py-1 text-center text-xs',
        active ? 'border-sky-500/50 bg-sky-500/10 text-sky-300' : 'border-zinc-800 bg-zinc-950 text-zinc-500',
      )}
    >
      <div>{label}</div>
      {sub && <div className="font-mono text-[11px] tabular-nums opacity-80">{sub}</div>}
    </div>
  );
}

function Edge({ label, active }: { label: string; active: boolean }) {
  return (
    <div className={cn('flex min-w-16 flex-col items-center px-1 text-[11px]', active ? 'text-sky-400' : 'text-zinc-600')}>
      <span className="font-mono tabular-nums">{label}</span>
      <ArrowRight className="size-3.5" aria-hidden />
    </div>
  );
}

function Lanes({ sim }: { sim: SimResult }) {
  const writesLabel = sim.writesDay > 0 ? `${Math.round(sim.writesPerS).toLocaleString('en-US')}/s` : '0/s';
  const pulledSources = sim.k > 0;
  const followeeLabel = sim.normalPulled
    ? `${sim.f} reads, 10 at a time`
    : '0 reads';
  return (
    <div className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <div>
        <h3 className="text-xs font-medium text-zinc-100">When someone posts</h3>
        <div className="mt-2 space-y-2 overflow-x-auto">
          <div className="flex items-center">
            <Node label="Author" sub={sim.normalPushed ? `${sim.f} followers` : 'not pushed'} active={sim.normalPushed} />
            <Edge label={writesLabel} active={sim.writesDay > 0} />
            <Node label="Background worker" sub="10,000 writes/s" active={sim.writesDay > 0} />
            <Edge label="append id" active={sim.writesDay > 0} />
            <Node label="Feed lists" sub={sim.usesList ? '800 ids each' : 'none'} active={sim.usesList} />
          </div>
          <div className="flex items-center">
            <Node label="Big account" sub={sim.hasBig ? `${sim.c.toLocaleString('en-US')} followers` : 'none'} active={sim.bigPushed} />
            <Edge
              label={sim.bigPushed ? `${sim.c.toLocaleString('en-US')} writes per post` : sim.hasBig ? '0 (pulled at read)' : 'no big account'}
              active={sim.bigPushed}
            />
            <Node label="Background worker" active={sim.bigPushed} />
          </div>
        </div>
      </div>
      <div>
        <h3 className="text-xs font-medium text-zinc-100">When you open the app</h3>
        <div className="mt-2 overflow-x-auto">
          <div className="flex items-center">
            <Node label="You" active />
            <div className="flex flex-col gap-1">
              <div className="flex items-center">
                <Edge label={sim.usesList ? '1 read' : '0 reads'} active={sim.usesList} />
                <Node label="Your feed list" active={sim.usesList} />
              </div>
              <div className="flex items-center">
                <Edge label={followeeLabel} active={sim.normalPulled} />
                <Node label="Followee lists" sub={sim.normalPulled ? `${sim.f} lists` : 'not read'} active={sim.normalPulled} />
              </div>
              <div className="flex items-center">
                <Edge label={sim.bigPulled ? '1 read' : '0 reads'} active={sim.bigPulled} />
                <Node label="Big account's list" active={sim.bigPulled} />
              </div>
            </div>
            <Edge label={pulledSources || sim.usesList ? 'merge' : '-'} active />
            <Node label="Merge" active />
            <Edge label="20 ids" active />
            <Node label="Hydrate 20" sub="1 batched read" active />
          </div>
        </div>
      </div>
      <p className="text-xs text-zinc-500">Sky edges are used by the current strategy; grey edges are idle.</p>
    </div>
  );
}

function Bars({ sim }: { sim: SimResult }) {
  const max = Math.max(1, ...sim.bars.map((b) => b.total));
  const min = Math.min(...sim.bars.map((b) => b.total));
  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <h3 className="text-xs font-medium text-zinc-100">Feed work per day, by strategy</h3>
      <ul className="space-y-1.5" aria-label="Total feed operations per day for each strategy">
        {sim.bars.map((bar) => {
          const selected = bar.mode === sim.mode;
          const best = bar.total === min;
          return (
            <li key={bar.mode} className="flex items-center gap-2 text-xs">
              <span className={cn('w-14 shrink-0', selected ? 'text-sky-400' : 'text-zinc-400')}>{bar.label}</span>
              <div className={cn('h-5 flex-1 rounded-sm border bg-zinc-950', selected ? 'border-sky-500' : 'border-zinc-800')}>
                <div
                  className={cn('h-full rounded-sm transition-[width] motion-reduce:transition-none', best ? 'bg-emerald-500/60' : 'bg-zinc-500/60')}
                  style={{ width: `${Math.max(0.5, (bar.total / max) * 100)}%` }}
                />
              </div>
              <span className="w-20 shrink-0 text-right font-mono tabular-nums text-zinc-300">{bar.text}</span>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-zinc-500">
        Operations a day at the current F, C and T. Sky outline = selected strategy; green = least work. Ties share green.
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
          <ControlField label="Strategy" help="When the feed is built: at open (pull), at post (push), or push with big accounts pulled.">
            <Segmented value={input.mode} options={MODES} onChange={(mode) => patch({ mode })} />
          </ControlField>
          <ControlField
            label="Followees per user (F)"
            help="How many accounts a typical user follows (and how many followers a normal account has)."
            value={<span className="font-mono tabular-nums">{sim.f}</span>}
          >
            <Slider aria-label="Followees per user" value={sim.f} min={10} max={500} step={10} onChange={(f) => patch({ f })} />
          </ControlField>
          <ControlField
            label="Big account's followers (C)"
            help="Followers of one extra account that posts 4 times a day; 0 means no big account."
            value={<span className="font-mono tabular-nums">{sim.c.toLocaleString('en-US')}</span>}
          >
            <Slider aria-label="Big account's followers" value={sim.c} min={0} max={1_000_000} step={10_000} onChange={(c) => patch({ c })} />
          </ControlField>
          <ControlField
            label="Celebrity threshold (T)"
            help="Hybrid only: accounts with at least this many followers are pulled at read time."
            value={
              input.mode === 'hybrid' ? (
                <span className="font-mono tabular-nums">{sim.t.toLocaleString('en-US')}</span>
              ) : (
                <span className="text-zinc-500">only used in Hybrid</span>
              )
            }
          >
            <Segmented value={String(sim.t)} options={T_CHOICES} onChange={(t) => patch({ t: Number(t) })} />
          </ControlField>
        </div>
        <Bars sim={sim} />
      </div>

      <Lanes sim={sim} />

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
              <p className="pt-1 text-xs text-zinc-500">Work bars: {t.bars}</p>
            </div>
          ))}
          <p className="text-xs text-zinc-500">{MISSION_ARITHMETIC}</p>
        </div>
      </details>
    </div>
  );
}
