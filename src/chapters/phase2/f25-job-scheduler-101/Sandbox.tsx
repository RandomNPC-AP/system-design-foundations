import { useMemo, useState, type ReactNode } from 'react';
import { ArrowRight, Database } from 'lucide-react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented, Slider } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import { CONCEPT, DEFAULT_NOTE, IDEA, MISSIONS, MISSION_ARITHMETIC, PRESETS, PRESET_TABLES, WORKLOAD, WORKLOAD_NOTE } from './data';
import {
  DEFAULTS, P_OPTIONS, S_OPTIONS, fmtDur, fmtInt, fmtPollS, fmtRate, fmtSpread, simulate,
  type SimInput, type SimResult, type Tone,
} from './sim';

const SPREAD_CHOICES = S_OPTIONS.map((s) => ({ value: String(s), label: fmtSpread(s) }));
const POLL_CHOICES = P_OPTIONS.map((p) => ({ value: String(p), label: fmtPollS(p / 1000) }));
const MAX_DOTS = 50;

const TONE_STYLE: Record<Tone, string> = {
  ok: 'text-emerald-400',
  warn: 'text-amber-400',
  bad: 'text-rose-400',
  neutral: 'text-zinc-100',
};

function Panel({ title, children, note }: { title: string; children: ReactNode; note?: ReactNode }) {
  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <h3 className="text-xs font-medium text-zinc-100">{title}</h3>
      {children}
      {note && <p className="text-xs text-zinc-500">{note}</p>}
    </div>
  );
}

function Timeline({ sim }: { sim: SimResult }) {
  const spreadS = sim.s * 60;
  const total = Math.max(sim.batchS, spreadS, 60) * 1.1;
  const pct = (x: number) => `${Math.min(100, Math.max(0, (x / total) * 100))}%`;
  const hasBacklog = sim.backlogS > 0;
  const dueEnd = spreadS;
  const gapStart = sim.s === 0 ? 0 : dueEnd;
  return (
    <Panel
      title="Due times vs worker capacity (00:00 onward)"
      note="Amber: when jobs fall due. Sky: when workers start them. Rose: due but not started yet."
    >
      <div className="space-y-1.5">
        <div className="flex items-center gap-2">
          <span className="w-16 shrink-0 text-[11px] text-zinc-500">Due</span>
          <div className="relative h-6 flex-1 rounded-sm border border-zinc-800 bg-zinc-950">
            {sim.s === 0 ? (
              <div className="absolute inset-y-0 left-0 w-1 bg-amber-500/80 motion-reduce:transition-none" />
            ) : (
              <div
                className="absolute inset-y-2 left-0 bg-amber-500/50 motion-reduce:transition-none"
                style={{ width: pct(dueEnd) }}
              />
            )}
          </div>
          <span className="w-28 shrink-0 font-mono text-[11px] tabular-nums text-amber-400">
            {sim.dueRate === null ? `${fmtInt(sim.n)} at 00:00` : `${fmtRate(sim.dueRate)}/min`}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-16 shrink-0 text-[11px] text-zinc-500">Started</span>
          <div className="relative h-6 flex-1 rounded-sm border border-zinc-800 bg-zinc-950">
            <div className="absolute inset-y-2 left-0 bg-sky-500/60 motion-reduce:transition-none" style={{ width: pct(sim.batchS) }} />
            {hasBacklog && (
              <div
                className="absolute inset-y-0 bg-rose-500/25 motion-reduce:transition-none"
                style={{ left: pct(gapStart), width: pct(Math.max(sim.batchS - gapStart, 0)) }}
                aria-hidden
              />
            )}
          </div>
          <span className="w-28 shrink-0 font-mono text-[11px] tabular-nums text-sky-400">{fmtRate(sim.r)}/min</span>
        </div>
        <div className="flex items-center justify-between pl-[4.5rem] pr-[7.5rem] font-mono text-[11px] tabular-nums text-zinc-500">
          <span>00:00</span>
          <span>{fmtDur(total)}</span>
        </div>
      </div>
      {hasBacklog ? (
        <p className="text-xs text-rose-400">
          backlog · last job <span className="font-mono tabular-nums">{fmtDur(sim.worstS)}</span> late
        </p>
      ) : (
        <p className="text-xs text-emerald-400">no backlog · workers keep up; each job waits only for a poll</p>
      )}
    </Panel>
  );
}

function Flow({ sim }: { sim: SimResult }) {
  const shown = Math.min(sim.w, MAX_DOTS);
  const dots = Array.from({ length: shown }, (_, i) => i);
  return (
    <Panel title="Job table, workers and polling">
      <div className="flex flex-wrap items-center gap-2">
        <div className="rounded-md border border-sky-500/50 bg-sky-500/10 px-2 py-1 text-xs text-sky-300">
          <div className="flex items-center gap-1">
            <Database className="size-3.5 opacity-70" aria-hidden />
            Job table
          </div>
          <div className="font-mono text-[11px] tabular-nums opacity-80">
            {sim.s === 0 ? `${fmtInt(sim.n)} jobs at 00:00` : `${fmtInt(sim.n)} jobs spread over ${sim.s} min`}
          </div>
        </div>
        <ArrowRight className="size-3.5 shrink-0 text-sky-400" aria-hidden />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap gap-1">
            {dots.map((i) => (
              <span
                key={i}
                className={cn(
                  'relative inline-block size-3 rounded-full border',
                  i === 0 ? 'border-amber-500/70 bg-zinc-950' : 'border-sky-500/60 bg-sky-500/40',
                )}
                aria-hidden
              >
                {i === 0 && <span className="absolute left-1/2 top-1/2 h-px w-4 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-amber-400" />}
              </span>
            ))}
            {sim.w > MAX_DOTS && <span className="font-mono text-[11px] tabular-nums text-zinc-500">+{sim.w - MAX_DOTS} more</span>}
          </div>
          <div className="font-mono text-[11px] tabular-nums text-zinc-400">{sim.w} workers × 30/min</div>
        </div>
      </div>
      <div
        className={cn(
          'flex flex-wrap items-center gap-2 rounded-md border border-dashed px-2 py-1 text-xs',
          sim.saturated ? 'border-rose-500/60 text-rose-400' : 'border-sky-500/40 text-sky-300',
        )}
      >
        <span>poll every {fmtPollS(sim.p)}</span>
        <span className="font-mono tabular-nums">{fmtRate(sim.pollQps)} queries/s</span>
        {sim.saturated && <span className="font-medium">database overloaded (saturated)</span>}
      </div>
      <div className="inline-block rounded-md border border-amber-500/50 bg-amber-500/10 px-2 py-1 text-xs text-amber-300">
        1 job re-runs after the 5-min lease
      </div>
    </Panel>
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
        <h3 className="text-xs font-medium text-zinc-100">Fixed workload</h3>
        <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-xs text-zinc-400">
          {WORKLOAD.map((w, i) => (
            <li key={i}>{w}</li>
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
          label="Jobs scheduled for tonight (N)"
          help="Jobs whose run time is midnight (or within the spread window after it); each takes 2 s."
          value={<span className="font-mono tabular-nums">{fmtInt(sim.n)}</span>}
        >
          <Slider aria-label="Jobs scheduled for tonight" value={sim.n} min={1000} max={50000} step={1000} onChange={(jobs) => patch({ jobs })} />
        </ControlField>
        <ControlField
          label="Workers (W)"
          help="Worker processes polling the job table; each runs one job at a time, 30 a minute."
          value={<span className="font-mono tabular-nums">{sim.w}</span>}
        >
          <Slider aria-label="Workers" value={sim.w} min={1} max={100} step={1} onChange={(workers) => patch({ workers })} />
        </ControlField>
        <ControlField
          label="Spread after midnight (S)"
          help="Jitter window: each job gets a stable offset after 00:00; 0 means every job is due at 00:00:00."
        >
          <Segmented value={String(sim.s)} options={SPREAD_CHOICES} onChange={(v) => patch({ spreadMin: Number(v) })} />
        </ControlField>
        <ControlField label="Poll interval (P)" help='How often an idle worker asks the table "anything due?".'>
          <Segmented value={String(sim.pms)} options={POLL_CHOICES} onChange={(v) => patch({ pollMs: Number(v) })} />
        </ControlField>
      </div>

      <Timeline sim={sim} />
      <Flow sim={sim} />

      <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
        {sim.metrics.map((m) => (
          <div key={m.label} className="rounded-md border border-zinc-800 bg-zinc-900/40 p-2">
            <dt className="text-zinc-500">{m.label}</dt>
            <dd className={cn('font-mono tabular-nums', TONE_STYLE[m.tone])}>{m.value}</dd>
            {m.hint && <dd className="font-mono text-[11px] tabular-nums text-zinc-500">{m.hint}</dd>}
          </div>
        ))}
      </dl>
      <p className="font-mono text-[11px] tabular-nums text-zinc-500">
        Workers needed for every job within 15 min: {fmtInt(sim.needW)}
      </p>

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
