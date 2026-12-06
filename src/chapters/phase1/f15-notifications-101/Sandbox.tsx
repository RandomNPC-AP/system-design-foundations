import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented, Slider } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import { CONCEPT, DEFAULT_NOTE, MISSIONS, MISSION_ARITHMETIC, PRESETS, PRESET_TABLES, WORKLOAD, WORKLOAD_NOTE } from './data';
import { CODE_TTL_S, CRASH_AT_S, DEFAULTS, URGENT_AT_S, fmtInt, simulate, type Safeguards, type SimInput, type SimResult, type Tone } from './sim';

const R_CHOICES = [50, 100, 200, 500].map((r) => ({ value: String(r), label: `${r}/s` }));

const MODES: { value: Safeguards; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'dedupe', label: 'Dedupe key' },
  { value: 'lanes', label: 'Priority lanes' },
  { value: 'both', label: 'Both' },
];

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

function Edge({ label, tone }: { label?: string; tone: 'sky' | 'amber' | 'idle' }) {
  const color = tone === 'sky' ? 'text-sky-400' : tone === 'amber' ? 'text-amber-400' : 'text-zinc-600';
  return (
    <div className={cn('flex min-w-14 flex-col items-center px-1 text-[11px]', color)}>
      {label && <span className="font-mono tabular-nums">{label}</span>}
      <ArrowRight className="size-3.5" aria-hidden />
    </div>
  );
}

function Pipeline({ sim }: { sim: SimResult }) {
  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <h3 className="text-xs font-medium text-zinc-100">Pipeline</h3>
      <div className="overflow-x-auto">
        <div className="flex min-w-max items-center">
          <div className="flex flex-col gap-1.5">
            <Node label={`Snow-day alert (${fmtInt(sim.n)} students, at 0 s)`} tone="sky" />
            <Node label="Login code (1 student, at 10 s)" tone="amber" />
          </div>
          <Edge tone="sky" />
          <div className="flex flex-col items-center gap-1.5">
            <Node label="Notification service" tone="sky" />
            <Node label="Sent table (dedupe keys)" tone={sim.dedupe ? 'emerald' : 'idle'} />
          </div>
          <Edge tone="sky" />
          {sim.lanes ? (
            <div className="flex flex-col gap-1.5">
              <Node label="Urgent lane" tone="amber" />
              <Node label="Broadcast lane" tone="sky" />
            </div>
          ) : (
            <Node label="1 queue, oldest first" tone="sky" />
          )}
          <Edge tone="sky" />
          <div className="flex flex-col items-center gap-1.5">
            <Node label="4 send workers (400/s)" tone="sky" />
            <Node label={`Dead-letter list (${fmtInt(sim.dead)})`} tone={sim.dead > 0 ? 'rose' : 'idle'} />
          </div>
          <Edge label={`${sim.s}/s`} tone={sim.throttled ? 'amber' : 'sky'} />
          <Node label={`Push provider (${sim.r}/s)`} tone={sim.throttled ? 'amber' : 'sky'} />
          <Edge tone="sky" />
          <Node label="Phones" tone="emerald" />
        </div>
      </div>
      <p className="text-xs text-zinc-500">
        Sky = flowing, amber = the provider is throttling or the urgent path, rose = dead letters, grey = off. The sent table is on only with a dedupe key.
      </p>
    </div>
  );
}

const WAVE_NAMES = ['Wave 1', 'Retry 1', 'Retry 2', 'Retry 3'];

function Timeline({ sim }: { sim: SimResult }) {
  const codeEnd = URGENT_AT_S + sim.urgentWaitS;
  const axis = Math.max(sim.totalS, codeEnd, URGENT_AT_S + 2);
  const x = (t: number) => (t / axis) * 1000;
  const heights = [26, 18, 14, 10];
  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <h3 className="text-xs font-medium text-zinc-100">Send timeline (0 to {sim.totalS.toFixed(1)} s)</h3>
      <svg viewBox="0 0 1000 80" className="w-full" role="img" aria-label="Timeline of send waves, the worker crash and the login code">
        <line x1="0" y1="58" x2="1000" y2="58" className="stroke-zinc-700" strokeWidth="1" />
        {sim.waves.map((w) => (
          <rect
            key={w.index}
            x={x(w.start)}
            y={58 - heights[w.index - 1]}
            width={Math.max(2, x(w.end) - x(w.start))}
            height={heights[w.index - 1]}
            className="fill-sky-500/60"
          >
            <title>{`${WAVE_NAMES[w.index - 1]}: ${fmtInt(w.count)} sends, ${w.start.toFixed(1)} to ${w.end.toFixed(1)} s`}</title>
          </rect>
        ))}
        <line x1={x(CRASH_AT_S)} y1="4" x2={x(CRASH_AT_S)} y2="62" className="stroke-rose-500" strokeWidth="2" />
        <line x1={x(URGENT_AT_S)} y1="4" x2={x(URGENT_AT_S)} y2="62" className="stroke-amber-500" strokeWidth="2" />
        {sim.urgentWaitS > 0 && (
          <line x1={x(URGENT_AT_S)} y1="68" x2={x(codeEnd)} y2="68" className="stroke-amber-500" strokeWidth="3" />
        )}
        <text x={x(CRASH_AT_S) - 4} y="12" textAnchor="end" className="fill-rose-400 font-mono text-[11px]">crash 5 s</text>
        <text x={x(URGENT_AT_S) + 4} y="12" className="fill-amber-400 font-mono text-[11px]">code 10 s</text>
        <text x="0" y="78" className="fill-zinc-500 font-mono text-[11px]">0 s</text>
        <text x="1000" y="78" textAnchor="end" className="fill-zinc-500 font-mono text-[11px]">{axis.toFixed(1)} s</text>
      </svg>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-400">
        {sim.waves.map((w) => (
          <li key={w.index} className="font-mono tabular-nums">
            <span className="text-sky-400">{WAVE_NAMES[w.index - 1]}</span> {fmtInt(w.count)} sends, {w.start.toFixed(1)} &rarr; {w.end.toFixed(1)} s
          </li>
        ))}
      </ul>
      <p className="text-xs text-zinc-500">
        Sky blocks = send waves (gaps are backoff waits of 1, 2, 4 s). Rose tick = worker crash. Amber tick = login code; the amber bar below it runs until the
        code is sent ({sim.lanes ? 'own lane: no wait' : `${CODE_TTL_S} s expiry`}).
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
          label="Recipients (N)"
          help="How many students get the broadcast (one phone each)."
          value={<span className="font-mono tabular-nums">{fmtInt(sim.n)}</span>}
        >
          <Slider aria-label="Recipients" value={sim.n} min={1000} max={50_000} step={1000} onChange={(n) => patch({ n })} />
        </ControlField>
        <ControlField label="Provider limit (R)" help="How many pushes per second the provider accepts from you; your workers can do 400/s.">
          <Segmented value={String(sim.r)} options={R_CHOICES} onChange={(r) => patch({ r: Number(r) })} />
        </ControlField>
        <ControlField
          label="Temporary failures (f)"
          help='Share of sends in every attempt that fail with "try again later" and are retried.'
          value={<span className="font-mono tabular-nums">{sim.fp} %</span>}
        >
          <Slider aria-label="Temporary failures" value={sim.fp} min={0} max={50} step={5} onChange={(fp) => patch({ fp })} />
        </ControlField>
        <ControlField label="Safeguards" help="Skip messages already sent, give urgent messages their own queue, or both.">
          <Segmented value={sim.mode} options={MODES} onChange={(mode) => patch({ mode })} />
        </ControlField>
      </div>

      <Pipeline sim={sim} />
      <Timeline sim={sim} />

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
