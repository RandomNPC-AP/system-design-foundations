import { useMemo, useState, type ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented, Slider } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import {
  CONCEPT, CONTROL_HELP, DEFAULT_NOTE, IDEA, MISSIONS, MISSION_ARITHMETIC, PRESETS, PRESET_TABLES, WORKLOAD, WORKLOAD_NOTE,
} from './data';
import {
  DEFAULTS, INTERVAL_CHOICES, LABEL_CHOICES, PLAN_CHOICES, fmtBytes, fmtInt, simulate,
  type Interval, type LabelKey, type Plan, type SimInput, type SimResult, type Tone,
} from './sim';

const TONE_STYLE: Record<Tone, string> = {
  ok: 'text-emerald-400',
  warn: 'text-amber-400',
  bad: 'text-rose-400',
  neutral: 'text-zinc-100',
};

type BoxTone = 'sky' | 'amber' | 'rose' | 'emerald' | 'idle';
const BOX_STYLE: Record<BoxTone, string> = {
  sky: 'border-sky-500/50 bg-sky-500/10 text-sky-300',
  amber: 'border-amber-500/50 bg-amber-500/10 text-amber-300',
  rose: 'border-rose-500/50 bg-rose-500/10 text-rose-300',
  emerald: 'border-emerald-500/60 bg-emerald-500/10 text-emerald-300',
  idle: 'border-zinc-800 bg-zinc-950 text-zinc-500',
};

function Box({ label, sub, tone }: { label: string; sub?: string; tone: BoxTone }) {
  return (
    <div className={cn('rounded-md border px-2 py-1 text-center text-xs', BOX_STYLE[tone])}>
      <div>{label}</div>
      {sub && <div className="font-mono text-[11px] tabular-nums opacity-80">{sub}</div>}
    </div>
  );
}

function Op({ children }: { children: ReactNode }) {
  return <span className="font-mono text-xs text-zinc-500">{children}</span>;
}

function Panel({ title, children, note }: { title: string; children: ReactNode; note?: string }) {
  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <h3 className="text-xs font-medium text-zinc-100">{title}</h3>
      {children}
      {note && <p className="text-xs text-zinc-500">{note}</p>}
    </div>
  );
}

function Strip({ sim }: { sim: SimResult }) {
  const vTone: BoxTone = sim.label === 'user' ? 'rose' : sim.label === 'customer' ? 'amber' : 'sky';
  return (
    <Panel title="Label multiplier" note="Servers × (5 endpoints × 10 series × label values + 50 machine series) = series.">
      <div className="flex flex-wrap items-center gap-2">
        <Box label="Servers" sub={String(sim.S)} tone="sky" />
        <Op>×</Op>
        <Op>(</Op>
        <Box label="5 endpoints" sub="× 10 series" tone="sky" />
        <Op>×</Op>
        <Box label="Label values" sub={fmtInt(sim.v)} tone={vTone} />
        <Op>+</Op>
        <Box label="Machine" sub="50" tone="sky" />
        <Op>)</Op>
        <Op>=</Op>
        <Box label="Series" sub={fmtInt(sim.series)} tone={vTone} />
      </div>
    </Panel>
  );
}

function Bar({ label, pct, sat }: { label: string; pct: number; sat: boolean }) {
  const w = Math.min(Math.max(pct, 0), 1) * 100;
  return (
    <div className="space-y-0.5">
      <div className="flex justify-between text-[11px] text-zinc-400">
        <span>{label}</span>
        <span className={cn('font-mono tabular-nums', sat && 'text-rose-400')}>{sat ? 'saturated' : `${(pct * 100).toFixed(1)}%`}</span>
      </div>
      <div className="h-2 w-40 overflow-hidden rounded bg-zinc-950">
        <div className={cn('h-full motion-reduce:transition-none', sat ? 'bg-rose-500/70' : 'bg-sky-500/60')} style={{ width: `${w}%` }} />
      </div>
    </div>
  );
}

function Pipeline({ sim }: { sim: SimResult }) {
  return (
    <Panel title="Pipeline" note="A bar over 100% turns rose and the node reads saturated.">
      <div className="flex flex-wrap items-center gap-2">
        <Box label="App servers" sub={`${sim.S} servers`} tone="sky" />
        <div className="flex flex-col items-center">
          <span className="font-mono text-[11px] tabular-nums text-sky-400">{fmtInt(sim.sps)} samples/s</span>
          <ArrowRight className="size-3.5 text-sky-400" aria-hidden />
          <span className="text-[11px] text-zinc-500">scrape every {sim.I} s</span>
        </div>
        <div className={cn('space-y-1.5 rounded-md border px-2 py-1.5', sim.saturated ? BOX_STYLE.rose : BOX_STYLE.sky)}>
          <div className="text-xs">TSDB node{sim.saturated ? ' · saturated' : ''}</div>
          <Bar label="RAM" pct={sim.ramUtil} sat={sim.ramUtil > 1} />
          <Bar label="Ingest" pct={sim.ingestUtil} sat={sim.ingestUtil > 1} />
        </div>
        <ArrowRight className="size-3.5 text-zinc-500" aria-hidden />
        <Box label="Disk" sub={fmtBytes(sim.store)} tone="emerald" />
      </div>
    </Panel>
  );
}

function BytesBar({ sim }: { sim: SimResult }) {
  const max = Math.max(sim.rawDay, 1);
  const rows = [
    { label: 'raw 16 B/sample', v: sim.rawDay, cls: 'bg-sky-500/60' },
    { label: 'compressed 2 B/sample', v: sim.compDay, cls: 'bg-emerald-500/60' },
  ];
  return (
    <Panel title="Bytes for one day">
      <div className="space-y-1.5">
        {rows.map((r) => (
          <div key={r.label} className="flex items-center gap-2 text-xs">
            <span className="w-40 shrink-0 text-zinc-400">{r.label}</span>
            <div className="h-3 flex-1 overflow-hidden rounded bg-zinc-950">
              <div className={cn('h-full motion-reduce:transition-none', r.cls)} style={{ width: `${(r.v / max) * 100}%` }} />
            </div>
            <span className="w-20 shrink-0 text-right font-mono tabular-nums text-zinc-100">{fmtBytes(r.v)}</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function Timeline({ sim }: { sim: SimResult }) {
  const rawW = (sim.plan === 'raw365' ? 365 : 15) / 365;
  return (
    <Panel title="Retention timeline, one year">
      <div className="flex h-5 w-full overflow-hidden rounded-md border border-zinc-800 bg-zinc-950 text-[11px]">
        <div className="flex items-center justify-center bg-sky-500/70 text-zinc-950 motion-reduce:transition-none" style={{ width: `${rawW * 100}%`, minWidth: '1.5rem' }}>
          raw
        </div>
        {sim.plan === 'rollup' && (
          <div className="flex flex-1 items-center justify-center bg-sky-500/25 text-sky-300">5-minute rollups</div>
        )}
        {sim.plan === 'raw15' && <div className="flex flex-1 items-center justify-center bg-zinc-800/60 text-zinc-500">not kept</div>}
      </div>
      <p className="text-xs text-zinc-500">
        {sim.plan === 'raw365' ? 'Every sample for 365 days.' : sim.plan === 'raw15' ? 'Raw detail for the last 15 days only.' : 'Raw for 15 days; one rollup point per 5 minutes for the whole year.'}
      </p>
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
        <button type="button" onClick={() => setInput(DEFAULTS)} className="rounded-md border border-zinc-800 px-2 py-1 text-xs text-zinc-400 hover:text-zinc-200">
          Reset
        </button>
      </div>

      <div className="grid gap-4 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 md:grid-cols-2">
        <ControlField label="App servers (S)" help={CONTROL_HELP.servers} value={<span className="font-mono tabular-nums">{sim.S}</span>}>
          <Slider aria-label="App servers" value={sim.S} min={10} max={200} step={10} onChange={(servers) => patch({ servers })} />
        </ControlField>
        <ControlField label="Extra label" help={CONTROL_HELP.label}>
          <Segmented<LabelKey> value={sim.label} options={LABEL_CHOICES} onChange={(label) => patch({ label })} />
        </ControlField>
        <ControlField label="Scrape interval (I)" help={CONTROL_HELP.interval}>
          <Segmented value={String(sim.I)} options={INTERVAL_CHOICES} onChange={(i) => patch({ interval: Number(i) as Interval })} />
        </ControlField>
        <ControlField label="Retention plan" help={CONTROL_HELP.plan}>
          <Segmented<Plan> value={sim.plan} options={PLAN_CHOICES} onChange={(plan) => patch({ plan })} />
        </ControlField>
      </div>

      <Strip sim={sim} />
      <Pipeline sim={sim} />
      <BytesBar sim={sim} />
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
