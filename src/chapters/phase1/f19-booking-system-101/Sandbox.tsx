import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented, Slider } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import { CONCEPT, DEFAULT_NOTE, MISSIONS, MISSION_ARITHMETIC, PRESETS, PRESET_TABLES, WORKLOAD, WORKLOAD_NOTE } from './data';
import { DB_CAP, DEFAULTS, LOCK_MS, SEATS, fmtInt, simulate, type Guard, type SimInput, type SimResult, type Tone } from './sim';

const GUARDS: { value: Guard; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'unique', label: 'Unique constraint' },
  { value: 'conditional', label: 'Conditional update' },
  { value: 'lock', label: 'Lock (FOR UPDATE)' },
];

const T_CHOICES = [2, 5, 10, 30].map((t) => ({ value: String(t), label: `${t} min` }));

const TONE_STYLE: Record<Tone, string> = {
  ok: 'text-emerald-400',
  warn: 'text-amber-400',
  bad: 'text-rose-400',
  neutral: 'text-zinc-100',
};

type NodeTone = 'sky' | 'amber' | 'rose' | 'emerald' | 'idle';

const NODE_STYLE: Record<NodeTone, string> = {
  sky: 'border-sky-500/50 bg-sky-500/10 text-sky-300',
  amber: 'border-amber-500/50 bg-amber-500/10 text-amber-300',
  rose: 'border-rose-500/50 bg-rose-500/10 text-rose-300',
  emerald: 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300',
  idle: 'border-zinc-800 bg-zinc-950 text-zinc-500',
};

function Node({ label, sub, tone }: { label: string; sub?: string; tone: NodeTone }) {
  return (
    <div className={cn('rounded-md border px-2 py-1 text-center text-xs', NODE_STYLE[tone])}>
      <div>{label}</div>
      {sub && <div className="font-mono text-[11px] tabular-nums opacity-80">{sub}</div>}
    </div>
  );
}

function Edge({ label, tone }: { label?: string; tone: 'sky' | 'amber' | 'rose' | 'idle' }) {
  const color = tone === 'sky' ? 'text-sky-400' : tone === 'amber' ? 'text-amber-400' : tone === 'rose' ? 'text-rose-400' : 'text-zinc-600';
  return (
    <div className={cn('flex min-w-14 flex-col items-center px-1 text-[11px]', color)}>
      {label && <span className="font-mono tabular-nums">{label}</span>}
      <ArrowRight className="size-3.5" aria-hidden />
    </div>
  );
}

function RaceStrip({ sim }: { sim: SimResult }) {
  const chips = Array.from({ length: sim.k }, (_, i) => i);
  const loserLabel = (i: number): string => {
    if (sim.guard === 'none') return 'double-sold';
    if (sim.guard === 'unique') return 'duplicate key';
    if (sim.guard === 'conditional') return '0 rows';
    return `waited ${fmtInt(i * LOCK_MS)} ms, then 0 rows`;
  };
  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <h3 className="text-xs font-medium text-zinc-100">Seat 12 race ({sim.k} buyers)</h3>
      <div className="flex items-start gap-2">
        <ul className="grid flex-1 gap-1">
          {chips.map((i) => {
            const winner = i === 0;
            const tone: NodeTone = winner ? 'emerald' : sim.guard === 'none' ? 'rose' : 'amber';
            return (
              <li key={i} className="flex items-center gap-2">
                <span
                  className={cn(
                    'w-28 shrink-0 rounded-md border px-1.5 py-0.5 text-center font-mono text-[11px] tabular-nums',
                    NODE_STYLE[tone],
                  )}
                >
                  {winner ? 'buyer 1: ticket' : `buyer ${i + 1}: ${sim.guard === 'none' ? 'ticket' : 'taken'}`}
                </span>
                <ArrowRight className={cn('size-3.5 shrink-0', winner ? 'text-emerald-400' : sim.guard === 'none' ? 'text-rose-400' : 'text-amber-400')} aria-hidden />
                {sim.guard === 'lock' ? (
                  <span className="flex flex-1 items-center gap-2">
                    <span
                      className="h-1.5 rounded-sm bg-amber-500/60 motion-reduce:transition-none"
                      style={{ width: `${(i * LOCK_MS) / Math.max(1, (sim.k - 1) * LOCK_MS) * 60}%`, minWidth: 2 }}
                      aria-hidden
                    />
                    <span className={cn('font-mono text-[11px] tabular-nums', winner ? 'text-emerald-400' : 'text-amber-400')}>
                      {winner ? 'got the lock first' : loserLabel(i)}
                    </span>
                  </span>
                ) : (
                  <span className={cn('font-mono text-[11px] tabular-nums', winner ? 'text-emerald-400' : sim.guard === 'none' ? 'text-rose-400' : 'text-amber-400')}>
                    {winner ? (sim.guard === 'none' ? 'first insert' : 'sold once') : loserLabel(i)}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        <div className={cn('shrink-0 rounded-md border px-3 py-2 text-center text-xs', NODE_STYLE[sim.tickets > 1 ? 'rose' : 'emerald'])}>
          <div>Seat 12</div>
          <div className="font-mono tabular-nums">{sim.tickets} {sim.tickets === 1 ? 'ticket' : 'tickets'}</div>
        </div>
      </div>
      <p className="text-xs text-zinc-500">
        Emerald = sold once, rose = double-sold, amber = told taken. Under Lock the bars grow {LOCK_MS} ms per buyer in line.
      </p>
    </div>
  );
}

function DropPipeline({ sim }: { sim: SimResult }) {
  const dbTone: NodeTone = sim.saturated ? 'rose' : sim.dbUtil <= 0.8 ? 'sky' : 'amber';
  const barColor = sim.saturated ? 'bg-rose-500/70' : sim.dbUtil <= 0.8 ? 'bg-sky-500/70' : 'bg-amber-500/70';
  const fill = Math.min(100, Math.round(sim.dbUtil * 100));
  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <h3 className="text-xs font-medium text-zinc-100">The 10:00 drop</h3>
      <div className="overflow-x-auto">
        <div className="flex min-w-max items-center">
          <Node label="5,000 students" sub="want 500 seats" tone="sky" />
          <Edge tone="sky" />
          <Node label="Rope line" sub={sim.r === 0 ? 'off' : `${sim.r}/s`} tone={sim.r === 0 ? 'idle' : 'amber'} />
          <Edge label={`${fmtInt(sim.rate)}/s`} tone={sim.saturated ? 'rose' : 'sky'} />
          <Node label="Booking pages" tone="sky" />
          <Edge label={`${fmtInt(sim.dbLoad)} q/s`} tone={sim.saturated ? 'rose' : 'sky'} />
          <div className="space-y-1">
            <Node label="Database" sub={`${fmtInt(sim.dbLoad)} of ${fmtInt(DB_CAP)} queries/s`} tone={dbTone} />
            <div className="h-1.5 w-full rounded-sm bg-zinc-800" aria-hidden>
              <div className={cn('h-1.5 rounded-sm', barColor)} style={{ width: `${fill}%` }} />
            </div>
          </div>
          {sim.errorPages > 0 && (
            <>
              <Edge tone="rose" />
              <Node label="Error pages" sub={fmtInt(sim.errorPages)} tone="rose" />
            </>
          )}
        </div>
      </div>
      <p className="text-xs text-zinc-500">
        Gauge: sky up to 80%, amber up to 100%, rose when saturated. The rope line is the waiting room; off means all 5,000 arrive within 10 s.
      </p>
    </div>
  );
}

function SeatStrip({ sim }: { sim: SimResult }) {
  const cells = useMemo(() => Array.from({ length: SEATS }, (_, i) => i), []);
  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <h3 className="text-xs font-medium text-zinc-100">500 seats in the first hold window</h3>
      <div className="grid gap-px" style={{ gridTemplateColumns: 'repeat(50, minmax(0, 1fr))' }} role="img" aria-label={`${sim.a1} of 500 seats stuck in abandoned holds, the rest paid`}>
        {cells.map((i) => (
          <div key={i} className={cn('aspect-square rounded-[1px]', i < SEATS - sim.a1 ? 'bg-emerald-500/60' : 'bg-amber-500/70')} />
        ))}
      </div>
      <p className="font-mono text-xs tabular-nums text-zinc-400">
        <span className="text-emerald-400">{fmtInt(SEATS - sim.a1)} paid</span> &middot; <span className="text-amber-400">{fmtInt(sim.a1)} stuck</span>{' '}
        &middot; back at +{sim.t} min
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

      <div className="grid gap-4 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 md:grid-cols-2">
        <ControlField
          label="Guard"
          help="What stops a second booking for seat 12: nothing, a duplicate-key error, a 0-row update, or waiting for the lock."
        >
          <Segmented value={sim.guard} options={GUARDS} onChange={(guard) => patch({ guard })} />
        </ControlField>
        <ControlField
          label="Buyers racing for seat 12 (k)"
          help="How many students click the same seat within the same few milliseconds."
          value={<span className="font-mono tabular-nums">{sim.k}</span>}
        >
          <Slider aria-label="Buyers racing for seat 12" value={sim.k} min={2} max={20} step={1} onChange={(k) => patch({ k })} />
        </ControlField>
        <ControlField label="Hold time (T)" help="How long a seat is kept for someone who hasn't paid yet.">
          <Segmented value={String(sim.t)} options={T_CHOICES} onChange={(t) => patch({ t: Number(t) })} />
        </ControlField>
        <ControlField
          label="Waiting room admit rate (R)"
          help="Students let in to the booking pages per second; 0 means no line, everyone at once."
          value={<span className="font-mono tabular-nums">{sim.r === 0 ? 'off' : `${sim.r}/s`}</span>}
        >
          <Slider aria-label="Waiting room admit rate" value={sim.r} min={0} max={300} step={10} onChange={(r) => patch({ r })} />
        </ControlField>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <RaceStrip sim={sim} />
        <div className="space-y-4">
          <DropPipeline sim={sim} />
          <SeatStrip sim={sim} />
        </div>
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

      <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
        <h3 className="text-xs font-medium text-zinc-100">Why this happened</h3>
        <ul className="mt-1.5 space-y-1 text-xs text-zinc-400">
          {sim.events.map((e) => (
            <li key={e}>{e}</li>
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
