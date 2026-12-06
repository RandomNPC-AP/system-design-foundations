import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented, Slider, Toggle } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import { CONCEPT, MISSIONS, PRESETS, WORKLOAD, WORKLOAD_CAPTION } from './data';
import { DB_CAP, Q, eventRate, simulate, type SimInput, type Tone, type Ttl } from './sim';

const DEFAULTS: SimInput = { cacheSize: 20, ttl: 60, inval: true, protect: true };

const TTL_OPTS: { value: string; label: string }[] = [
  { value: '10', label: '10 s' },
  { value: '60', label: '60 s' },
  { value: '300', label: '300 s' },
  { value: 'never', label: 'Never' },
];

const TONE_STYLE: Record<Tone, string> = {
  ok: 'text-emerald-400',
  warn: 'text-amber-400',
  bad: 'text-rose-400',
  neutral: 'text-zinc-100',
};

const COL_H = 96; // px, tallest column = 700 reads/s

function parseTtl(v: string): Ttl {
  return v === 'never' ? 'never' : v === '10' ? 10 : v === '300' ? 300 : 60;
}

export default function Sandbox() {
  const [input, setInput] = useState<SimInput>(DEFAULTS);
  const sim = useMemo(() => simulate(input), [input]);
  const patch = (p: Partial<SimInput>) => setInput((prev) => ({ ...prev, ...p }));
  const C = sim.C;

  const pathOver = sim.dbUtil > 1;
  const fillPct = Math.min(100, sim.dbUtil * 100);
  const peakPct = Math.min(100, sim.peakUtil * 100);
  const showPeak = sim.hotDisappears;

  return (
    <div className="space-y-4">
      <p className="max-w-prose text-sm text-zinc-300">{CONCEPT}</p>

      <div className="overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-900/40">
        <table className="w-full text-left text-xs">
          <caption className="p-2 text-left text-xs text-zinc-500">{WORKLOAD_CAPTION}</caption>
          <thead>
            <tr className="text-zinc-500">
              <th className="p-2 font-medium">Rank</th>
              <th className="p-2 font-medium">Events</th>
              <th className="p-2 font-medium">Share of reads</th>
              <th className="p-2 font-medium">Reads/s per event</th>
              <th className="p-2 font-medium">Herd per refill</th>
            </tr>
          </thead>
          <tbody className="text-zinc-300">
            {WORKLOAD.map((r) => (
              <tr key={r.rank} className="border-t border-zinc-800 align-top">
                <td className="p-2 font-medium text-zinc-100">{r.rank}</td>
                <td className="p-2 font-mono tabular-nums">{r.events}</td>
                <td className="p-2 font-mono tabular-nums">{r.share}</td>
                <td className="p-2 font-mono tabular-nums">{r.per}</td>
                <td className="p-2 font-mono tabular-nums">{r.herd}</td>
              </tr>
            ))}
          </tbody>
        </table>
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
            label="Cache size"
            help="How many event pages fit in the cache; it keeps the most-read ones."
            value={<span className="font-mono tabular-nums">{C} events</span>}
          >
            <Slider aria-label="Cache size in events" value={C} min={0} max={100} step={1} onChange={(cacheSize) => patch({ cacheSize })} />
          </ControlField>
          <ControlField label="TTL" help="How long a cached page is reused before it expires and is re-read from the database.">
            <Segmented value={String(input.ttl)} options={TTL_OPTS} onChange={(v) => patch({ ttl: parseTtl(v) })} />
          </ControlField>
          <ControlField
            label="Delete on edit"
            help="After an organiser edits an event, delete its cached copy so the next read loads the new version."
          >
            <Toggle checked={input.inval} onChange={(inval) => patch({ inval })}>
              Delete cached copy on edit
            </Toggle>
          </ControlField>
          <ControlField
            label="Stampede protection"
            help="When a popular page is missing, one request refills it and the others wait instead of all querying the database."
          >
            <Toggle checked={input.protect} onChange={(protect) => patch({ protect })}>
              One request refills, others wait
            </Toggle>
          </ControlField>
        </div>

        <div className="space-y-4 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
          <h3 className="text-xs font-medium text-zinc-100">Request path</h3>
          <div className="flex items-center gap-1.5 text-xs" role="img" aria-label="App to cache to database">
            <span className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-zinc-100">App</span>
            <span className="flex flex-col items-center text-sky-400">
              <span className="font-mono tabular-nums">{Q.toLocaleString('en-US')} reads/s</span>
              <ArrowRight className="size-3.5 opacity-70" aria-hidden />
            </span>
            <span className="rounded-md border border-sky-500/40 bg-sky-500/10 px-2 py-1.5 text-sky-300">Cache</span>
            <span className={cn('flex flex-col items-center', pathOver ? 'text-rose-400' : 'text-sky-400')}>
              <span className="font-mono tabular-nums">{sim.dbQps.toFixed(1)}/s</span>
              <ArrowRight className="size-3.5 opacity-70" aria-hidden />
            </span>
            <span className={cn('rounded-md border px-2 py-1.5', pathOver ? 'border-rose-500/40 bg-rose-500/10 text-rose-300' : 'border-zinc-800 bg-zinc-950 text-zinc-100')}>
              Database
            </span>
          </div>

          <div>
            <div className="flex items-baseline justify-between text-xs">
              <span className="text-zinc-400">Database load</span>
              <span className={cn('font-mono tabular-nums', pathOver ? 'text-rose-400' : 'text-zinc-300')}>
                {pathOver ? `${sim.dbQps.toFixed(1)}/s · over capacity (saturated)` : `${sim.dbQps.toFixed(1)}/s of ${DB_CAP}/s`}
              </span>
            </div>
            <div
              className="relative mt-1 h-3 w-full overflow-hidden rounded-sm border border-zinc-800 bg-zinc-950"
              role="img"
              aria-label={`Database load ${(sim.dbUtil * 100).toFixed(1)}% of capacity`}
            >
              <div
                className={cn('h-full transition-[width] motion-reduce:transition-none', pathOver ? 'bg-rose-500/70' : 'bg-sky-500/70')}
                style={{ width: `${fillPct}%` }}
              />
              {showPeak && (
                <div
                  className={cn('absolute top-0 h-full w-0.5', sim.peakSat ? 'bg-rose-300' : 'bg-amber-400')}
                  style={{ left: `calc(${peakPct}% - 1px)` }}
                />
              )}
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              Fill = average load ÷ 500/s.{' '}
              {showPeak
                ? `Marker = peak during the Spring Fest refill (${sim.peakDb.toFixed(1)}/s${sim.peakSat ? ', saturated' : ''}).`
                : 'No refill marker: the hottest key never disappears.'}
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
        <h3 className="text-xs font-medium text-zinc-100">Popularity strip</h3>
        <p className="font-mono text-xs tabular-nums text-sky-300">
          {C === 0 ? 'No events cached' : `${C} events cached · ${(sim.hPop * 100).toFixed(1)}% of reads`}
        </p>
        <div className="flex items-end gap-px" style={{ height: COL_H }} role="img" aria-label="Reads per second for each of the 100 events; cached events highlighted">
          {Array.from({ length: 100 }, (_, i) => {
            const rank = i + 1;
            const r = eventRate(rank);
            const cached = rank <= C;
            return (
              <div
                key={rank}
                title={`Event ${rank}: ${r}/s${cached ? ' (cached)' : ''}`}
                className={cn('flex-1 transition-colors motion-reduce:transition-none', cached ? 'bg-sky-500/70' : 'bg-zinc-700')}
                style={{ height: Math.max(2, (r / 700) * COL_H) }}
              />
            );
          })}
        </div>
        <p className="text-xs text-zinc-500">
          One column per event, height = reads/s (event 1 is 700/s, events 2-10 are 100/s, 11-50 are 7.5/s, 51-100 are 2/s). Sky = cached,
          grey = not cached.
        </p>
      </div>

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
        <p className="mt-2 text-xs text-zinc-500">
          Constants are indicative toy numbers: 1 ms cache read, 20 ms database query, 500 queries/s database capacity, 2,000 reads/s.
        </p>
      </div>
    </div>
  );
}
