import { useMemo, useState, type ReactNode } from 'react';
import { ArrowRight, Repeat } from 'lucide-react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented, Slider, Toggle } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import { CONCEPT, DEFAULT_NOTE, IDEA, MISSIONS, MISSION_ARITHMETIC, PRESETS, PRESET_TABLES, WORKLOAD, WORKLOAD_NOTE } from './data';
import {
  DEFAULTS, LAT_MAX_MS, MONTH_MIN, RETRY_LABEL, S, T_OPTIONS, fmtAmp, fmtDuration, fmtRate, fmtTimeout, fmtUtil, latencyAt, simulate,
  type RetryMode, type SimInput, type SimResult, type Tone,
} from './sim';

const RETRY_CHOICES = (Object.keys(RETRY_LABEL) as RetryMode[]).map((v) => ({ value: v, label: RETRY_LABEL[v] }));
const TIMEOUT_CHOICES = T_OPTIONS.map((t) => ({ value: String(t), label: fmtTimeout(t) }));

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

function Box({ tone, title, children }: { tone: 'sky' | 'emerald' | 'rose' | 'amber' | 'zinc'; title: string; children?: ReactNode }) {
  const style = {
    sky: 'border-sky-500/50 bg-sky-500/10 text-sky-300',
    emerald: 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300',
    rose: 'border-rose-500/50 bg-rose-500/10 text-rose-300',
    amber: 'border-amber-500/50 bg-amber-500/10 text-amber-300',
    zinc: 'border-zinc-700 bg-zinc-900/60 text-zinc-300',
  }[tone];
  return (
    <div className={cn('rounded-md border px-2 py-1 text-xs', style)}>
      <div className="font-medium">{title}</div>
      {children && <div className="font-mono text-[11px] tabular-nums opacity-90">{children}</div>}
    </div>
  );
}

function Flow({ sim }: { sim: SimResult }) {
  const saturated = sim.latencyMs === null;
  const looping = sim.amplification >= 2;
  const queuePct = saturated ? 100 : Math.min(100, Math.max(2, (((sim.latencyMs ?? S) - S) / 400) * 100));
  const busyPct = Math.min(100, sim.rho * 100);
  const wasteShow = sim.wasted > 0.05;
  return (
    <Panel
      title="Request flow: offered load, front door, queue, server"
      note="Offered load includes retries. Sky: requests flowing. Rose: saturated or failing. Emerald: answered in time."
    >
      <div className="flex flex-wrap items-center gap-2">
        <Box tone="sky" title="Users">
          {fmtRate(sim.b)}/s
        </Box>
        <ArrowRight className="size-3.5 shrink-0 text-sky-400" aria-hidden />
        <div
          className={cn(
            'flex items-center gap-1 rounded-md border border-dashed px-2 py-1 text-xs',
            looping ? 'border-rose-500/60 text-rose-400' : 'border-sky-500/40 text-sky-300',
          )}
        >
          <Repeat className="size-3.5 opacity-70" aria-hidden />
          <span className="font-mono tabular-nums">retries {fmtAmp(sim.amplification)}</span>
        </div>
        <ArrowRight className="size-3.5 shrink-0 text-sky-400" aria-hidden />
        <Box tone={sim.shed ? 'amber' : 'zinc'} title="Front door">
          {sim.shed ? 'admit ≤ 80/s' : `offered ${fmtRate(sim.offered)}/s`}
        </Box>
        {sim.shed && (
          <div className="flex items-center gap-1 text-xs text-rose-400">
            <ArrowRight className="size-3.5 shrink-0" aria-hidden />
            <span className="font-mono tabular-nums">{fmtRate(sim.shedRate)}/s → 503 in ~1 ms</span>
          </div>
        )}
        <ArrowRight className="size-3.5 shrink-0 text-sky-400" aria-hidden />
        <div className="min-w-[8rem] flex-1 space-y-1">
          <div className="text-xs text-zinc-300">Queue</div>
          <div className="h-3 rounded-sm border border-zinc-800 bg-zinc-950">
            <div
              className={cn('h-full motion-reduce:transition-none', saturated ? 'bg-rose-500/60' : 'bg-sky-500/60')}
              style={{ width: `${queuePct}%` }}
            />
          </div>
          <div className={cn('font-mono text-[11px] tabular-nums', saturated ? 'text-rose-400' : 'text-zinc-500')}>
            {saturated ? 'growing every second (saturated)' : `wait ${fmtRate((sim.latencyMs ?? S) - S)} ms`}
          </div>
        </div>
        <ArrowRight className="size-3.5 shrink-0 text-sky-400" aria-hidden />
        <div className="min-w-[8rem] flex-1 space-y-1">
          <div className="text-xs text-zinc-300">Server busy</div>
          <div className="relative h-3 rounded-sm border border-zinc-800 bg-zinc-950">
            <div
              className={cn('h-full motion-reduce:transition-none', saturated ? 'bg-rose-500/60' : busyPct > 80 + 1e-9 ? 'bg-amber-500/60' : 'bg-emerald-500/50')}
              style={{ width: `${busyPct}%` }}
            />
            <div className="absolute inset-y-0 border-l border-dashed border-zinc-400" style={{ left: '80%' }} aria-hidden />
          </div>
          <div className={cn('font-mono text-[11px] tabular-nums', saturated ? 'text-rose-400' : 'text-zinc-500')}>
            {saturated ? '100% · queue growing (saturated)' : `${fmtUtil(sim.rho)} · dashed line = 80%`}
          </div>
        </div>
        <ArrowRight className="size-3.5 shrink-0 text-sky-400" aria-hidden />
        <div className="space-y-1">
          <Box tone={sim.good > 0 ? 'emerald' : 'rose'} title="Answered in time">
            {fmtRate(sim.good)}/s
          </Box>
          <Box tone={wasteShow ? 'rose' : 'zinc'} title="Finished after the caller left">
            {fmtRate(sim.wasted)}/s
          </Box>
        </div>
      </div>
    </Panel>
  );
}

const CW = 400;
const CH = 180;
const PL = 44;
const PR = 14;
const PT = 12;
const PB = 28;
const px = (rho: number) => PL + rho * (CW - PL - PR);
const py = (ms: number) => PT + (1 - Math.min(ms, LAT_MAX_MS) / LAT_MAX_MS) * (CH - PT - PB);

function Curve({ sim }: { sim: SimResult }) {
  const path = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 99; i++) pts.push(`${px(i / 100).toFixed(1)},${py(latencyAt(i / 100)).toFixed(1)}`);
    return `M${pts.join(' L')}`;
  }, []);
  const saturated = sim.latencyMs === null;
  const dotX = saturated ? px(0.99) : px(Math.min(sim.rho, 0.99));
  const dotY = saturated ? py(LAT_MAX_MS) : py(sim.latencyMs ?? S);
  const label = saturated ? '>5 s (saturated)' : `${Math.round(sim.latencyMs ?? S).toLocaleString('en-US')} ms`;
  const anchorEnd = dotX > CW * 0.6;
  return (
    <Panel
      title="Latency curve L = 20 ÷ (1 − ρ)"
      note="Sky dot: where you are now. Dashed amber line: your client timeout. Above it, requests are slower than the caller will wait."
    >
      <svg viewBox={`0 0 ${CW} ${CH}`} className="w-full max-w-xl" role="img" aria-label="Typical latency against server utilisation, rising steeply near 100 percent">
        <line x1={PL} y1={CH - PB} x2={CW - PR} y2={CH - PB} className="stroke-zinc-700" />
        <line x1={PL} y1={PT} x2={PL} y2={CH - PB} className="stroke-zinc-700" />
        {[0, 0.5, 1].map((r) => (
          <text key={r} x={px(r)} y={CH - PB + 12} textAnchor="middle" className="fill-zinc-500 font-mono text-[9px]">
            {r * 100}%
          </text>
        ))}
        {[0, 2500, 5000].map((v) => (
          <text key={v} x={PL - 4} y={py(v) + 3} textAnchor="end" className="fill-zinc-500 font-mono text-[9px]">
            {v === 0 ? '0' : v === 5000 ? '5,000 ms' : '2,500'}
          </text>
        ))}
        <line x1={PL} y1={py(sim.t)} x2={CW - PR} y2={py(sim.t)} strokeDasharray="4 3" className="stroke-amber-500/70" />
        <text x={CW - PR} y={py(sim.t) - 3} textAnchor="end" className="fill-amber-400 font-mono text-[9px]">
          timeout {fmtTimeout(sim.t)}
        </text>
        <path d={path} fill="none" strokeWidth={1.5} className="stroke-zinc-400" />
        {[0.8, 0.9].map((r) => (
          <g key={r}>
            <circle cx={px(r)} cy={py(latencyAt(r))} r={2} className="fill-zinc-300" />
            <text x={px(r)} y={py(latencyAt(r)) - 6} textAnchor="end" className="fill-zinc-400 font-mono text-[9px]">
              {r * 100}%: {Math.round(latencyAt(r))} ms
            </text>
          </g>
        ))}
        <circle cx={dotX} cy={dotY} r={4} className={saturated ? 'fill-rose-400' : 'fill-sky-400'} />
        <text
          x={anchorEnd ? dotX - 8 : dotX + 8}
          y={saturated ? dotY + 12 : dotY - 6}
          textAnchor={anchorEnd ? 'end' : 'start'}
          className={cn('font-mono text-[10px]', saturated ? 'fill-rose-400' : 'fill-sky-300')}
        >
          {label}
        </text>
      </svg>
    </Panel>
  );
}

function BudgetBar({ sim }: { sim: SimResult }) {
  const lasts = sim.exhaustMin === null;
  const pct = lasts ? 100 : Math.min(100, Math.max(1, ((sim.exhaustMin ?? MONTH_MIN) / MONTH_MIN) * 100));
  const alertStyle = sim.alert === 'page' ? 'text-rose-400' : sim.alert === 'ticket' ? 'text-amber-400' : 'text-emerald-400';
  const alertText = sim.alert === 'page' ? 'page a person' : sim.alert === 'ticket' ? 'open a ticket' : 'no alert';
  return (
    <Panel title="Error budget over 30 days" note="Bar = how far into the month this burn rate gets before the 43.2 min budget (0.1% of requests) is gone.">
      <div className="relative h-5 rounded-sm border border-zinc-800 bg-zinc-950">
        <div
          className={cn(
            'h-full motion-reduce:transition-none',
            lasts ? 'bg-emerald-500/40' : sim.alert === 'page' ? 'bg-rose-500/50' : 'bg-amber-500/50',
          )}
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] tabular-nums">
        <span className="text-zinc-500">day 0</span>
        <span className={lasts ? 'text-emerald-400' : sim.alert === 'page' ? 'text-rose-400' : 'text-amber-400'}>
          {lasts ? 'lasts the month' : `gone in ${fmtDuration(sim.exhaustMin ?? MONTH_MIN)}`}
        </span>
        <span className="text-zinc-500">day 30</span>
      </div>
      <p className="text-xs text-zinc-400">
        Alert state: <span className={cn('font-mono font-medium', alertStyle)}>{sim.alert}</span> · {alertText}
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
          label="Incoming load (B)"
          help="Users' requests per second as a share of the 100/s the server can finish."
          value={
            <span className="font-mono tabular-nums">
              {sim.b}% = {sim.b}/s
            </span>
          }
        >
          <Slider aria-label="Incoming load" value={sim.b} min={50} max={200} step={5} onChange={(load) => patch({ load })} />
        </ControlField>
        <ControlField
          label="Retries"
          help="How many times a failed request is tried again, and by how many layers."
          value={<span className="font-mono tabular-nums">{RETRY_LABEL[input.retries]}</span>}
        >
          <Segmented value={input.retries} options={RETRY_CHOICES} onChange={(retries) => patch({ retries })} />
        </ControlField>
        <ControlField
          label="Client timeout (T)"
          help="How long a caller waits before giving up (and retrying, if it retries)."
          value={<span className="font-mono tabular-nums">{fmtTimeout(sim.t)}</span>}
        >
          <Segmented value={String(sim.t)} options={TIMEOUT_CHOICES} onChange={(v) => patch({ timeoutMs: Number(v) })} />
        </ControlField>
        <ControlField
          label="Load shedding"
          help="Reject requests above 80/s at the front door with a fast 503."
          value={<span className="font-mono tabular-nums">{sim.shed ? 'on · admit ≤ 80/s' : 'off'}</span>}
        >
          <Toggle checked={sim.shed} onChange={(shed) => patch({ shed })}>
            Shed above 80/s
          </Toggle>
        </ControlField>
      </div>

      <Flow sim={sim} />
      <Curve sim={sim} />
      <BudgetBar sim={sim} />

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
