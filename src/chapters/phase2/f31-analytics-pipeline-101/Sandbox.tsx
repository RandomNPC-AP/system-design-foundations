import { useMemo, useState, type ReactNode } from 'react';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented, Slider, Toggle } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import { CONCEPT, DEFAULT_NOTE, IDEA, MISSIONS, MISSION_ARITHMETIC, PRESETS, PRESET_TABLES, WORKLOAD, WORKLOAD_NOTE } from './data';
import {
  CAP, DEFAULTS, SCHEDULE_LABEL, fmtDur, fmtGB, fmtInt, simulate,
  type ScheduleKey, type SimInput, type SimResult, type Tone,
} from './sim';

const SCHEDULE_CHOICES = (Object.keys(SCHEDULE_LABEL) as ScheduleKey[]).map((k) => ({ value: k, label: SCHEDULE_LABEL[k] }));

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

function Tenants({ sim }: { sim: SimResult }) {
  const dots = Array.from({ length: 50 }, (_, i) => i);
  return (
    <Panel title="Tenants" note="One noisy tenant (amber), 49 quiet ones (sky), 5 rows of 10.">
      <div className="grid w-fit grid-cols-10 gap-1" role="img" aria-label="50 tenants, one noisy">
        {dots.map((i) => (
          <span
            key={i}
            className={cn('size-3 rounded-full border', i === 0 && sim.m > 1 ? 'border-amber-500/70 bg-amber-500/50' : 'border-sky-500/60 bg-sky-500/40')}
            aria-hidden
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-3 font-mono text-[11px] tabular-nums">
        <span className={sim.m > 1 ? 'text-amber-400' : 'text-sky-400'}>noisy · {sim.m}×</span>
        <span className="text-sky-400">quiet · 20/s</span>
      </div>
    </Panel>
  );
}

function Stage({ name, sub, tone = 'sky' }: { name: string; sub?: ReactNode; tone?: 'sky' | 'rose' | 'emerald' | 'amber' }) {
  const style = {
    sky: 'border-sky-500/50 bg-sky-500/10 text-sky-300',
    rose: 'border-rose-500/60 bg-rose-500/10 text-rose-300',
    emerald: 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300',
    amber: 'border-amber-500/50 bg-amber-500/10 text-amber-300',
  }[tone];
  return (
    <div className={cn('rounded-md border px-2 py-1 text-xs', style)}>
      <div className="font-medium">{name}</div>
      {sub && <div className="font-mono text-[11px] tabular-nums opacity-80">{sub}</div>}
    </div>
  );
}

function Pipeline({ sim }: { sim: SimResult }) {
  const fill = Math.min(100, (sim.inRate / CAP) * 100);
  const backlogPct = Math.min(100, (sim.excess / 200) * 100);
  return (
    <Panel title="Pipeline" note="SDK → ingestion → queue → lake → transform → warehouse → dashboards.">
      <div className="flex flex-wrap items-center gap-2">
        <Stage name="SDK" sub="batch 60 s" />
        <ArrowRight className="size-3.5 shrink-0 text-sky-400 motion-reduce:transition-none" aria-hidden />
        <Stage
          name="Ingestion API"
          sub={
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="size-3.5 opacity-70" aria-hidden />
              {sim.quota ? 'quota 100/s' : 'no quota'}
            </span>
          }
          tone={sim.quota ? 'amber' : 'sky'}
        />
        <ArrowRight className="size-3.5 shrink-0 text-sky-400" aria-hidden />
        <div className={cn('min-w-32 rounded-md border px-2 py-1 text-xs', sim.saturated ? 'border-rose-500/60 text-rose-300' : 'border-sky-500/50 text-sky-300')}>
          <div className="font-medium">Queue</div>
          <div className="mt-1 h-1.5 w-full rounded-sm bg-zinc-800">
            <div
              className={cn('h-full rounded-sm motion-reduce:transition-none', sim.saturated ? 'bg-rose-500/70' : 'bg-sky-500/60')}
              style={{ width: `${sim.saturated ? backlogPct : fill}%` }}
            />
          </div>
          <div className="font-mono text-[11px] tabular-nums opacity-80">{fmtInt(sim.backlog)} waiting</div>
        </div>
        <ArrowRight className="size-3.5 shrink-0 text-sky-400" aria-hidden />
        <Stage name="Raw lake" sub={`${fmtGB(sim.lakeGB)} GB/day`} />
        <ArrowRight className="size-3.5 shrink-0 text-sky-400" aria-hidden />
        <Stage name="Transform" sub={SCHEDULE_LABEL[sim.schedule].toLowerCase()} />
        <ArrowRight className="size-3.5 shrink-0 text-sky-400" aria-hidden />
        <Stage name="Warehouse" />
        <ArrowRight className="size-3.5 shrink-0 text-sky-400" aria-hidden />
        <Stage name="Dashboards" tone="emerald" />
      </div>
      {sim.check ? (
        <div className="inline-flex items-center gap-2 rounded-md border border-sky-500/40 px-2 py-1 text-xs text-sky-300">
          <span>Ingestion API → Quarantine</span>
          <span className="font-mono tabular-nums">{fmtInt(sim.quarantined)}/day</span>
        </div>
      ) : (
        <div className="inline-flex items-center gap-2 rounded-md border border-dashed border-rose-500/60 px-2 py-1 text-xs text-rose-400">
          <span>bad events → straight to Dashboards</span>
          <span className="font-mono tabular-nums">{fmtInt(sim.reachDash)}/day</span>
        </div>
      )}
    </Panel>
  );
}

function FreshnessBar({ sim }: { sim: SimResult }) {
  const extra = sim.extraS / 60;
  const segs: { label: string; v: number; cls: string }[] = [
    { label: 'collect & land 2 min', v: 2, cls: 'bg-sky-500/60' },
    { label: `wait for run ${sim.s} min`, v: sim.s, cls: 'bg-sky-500/35' },
    { label: `run ${sim.runMin} min`, v: sim.runMin, cls: 'bg-sky-500/80' },
    { label: 'load 1 min', v: 1, cls: 'bg-sky-500/50' },
  ];
  if (extra > 0) segs.push({ label: `flood +${fmtDur(extra)}`, v: extra, cls: 'bg-rose-500/60' });
  const total = Math.max(sim.quietWorst, sim.promise) * 1.05;
  const pct = (x: number) => `${Math.min(100, (x / total) * 100)}%`;
  return (
    <Panel title="Freshness (worst case, quiet tenant)">
      <div className="relative h-6 rounded-sm border border-zinc-800 bg-zinc-950">
        <div className="flex h-full w-full overflow-hidden rounded-sm">
          {segs.map((g) => (
            <div key={g.label} className={cn('h-full border-r border-zinc-950 motion-reduce:transition-none', g.cls)} style={{ width: pct(g.v) }} title={g.label} />
          ))}
        </div>
        <div
          className="absolute inset-y-0 border-l border-dashed border-amber-400"
          style={{ left: pct(sim.promise) }}
          aria-label={`promise ${fmtDur(sim.promise)}`}
        />
      </div>
      <ul className="flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[11px] tabular-nums text-zinc-400">
        {segs.map((g) => (
          <li key={g.label} className={g.label.startsWith('flood') ? 'text-rose-400' : undefined}>
            {g.label}
          </li>
        ))}
        <li className="text-amber-400">promise {fmtDur(sim.promise)}</li>
      </ul>
      {sim.quietWorst > sim.promise ? (
        <p className="text-xs text-rose-400">
          promise breached · worst <span className="font-mono tabular-nums">{fmtDur(sim.quietWorst)}</span> vs{' '}
          <span className="font-mono tabular-nums">{fmtDur(sim.promise)}</span>
        </p>
      ) : (
        <p className="text-xs text-emerald-400">within promise</p>
      )}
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
          label="Noisy tenant spike (m)"
          help="How many times its usual 20 events/s one tenant sends during a 1-hour festival flood."
          value={<span className="font-mono tabular-nums">{sim.m}×</span>}
        >
          <Slider aria-label="Noisy tenant spike" value={sim.m} min={1} max={20} step={1} onChange={(spike) => patch({ spike })} />
        </ControlField>
        <ControlField
          label="Per-tenant quota"
          help="Cap every tenant at 100 events/s at the door; extra events wait on users' phones."
          value={<span className="font-mono tabular-nums">{sim.quota ? 'on · 100/s each' : 'off'}</span>}
        >
          <Toggle checked={sim.quota} onChange={(quota) => patch({ quota })}>
            Quota
          </Toggle>
        </ControlField>
        <ControlField
          label="Transform schedule"
          help="How often the job that cleans raw events and loads the warehouse runs."
          value={<span className="font-mono tabular-nums">{SCHEDULE_LABEL[sim.schedule]}</span>}
        >
          <Segmented value={sim.schedule} options={SCHEDULE_CHOICES} onChange={(schedule) => patch({ schedule })} />
        </ControlField>
        <ControlField
          label="Schema check at the door"
          help="Check each event's shape and quarantine the ones that fail, instead of passing them on."
          value={<span className="font-mono tabular-nums">{sim.check ? 'on' : 'off'}</span>}
        >
          <Toggle checked={sim.check} onChange={(check) => patch({ check })}>
            Schema check
          </Toggle>
        </ControlField>
      </div>

      <div className="grid gap-4 lg:grid-cols-[auto_1fr]">
        <Tenants sim={sim} />
        <Pipeline sim={sim} />
      </div>
      <FreshnessBar sim={sim} />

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
