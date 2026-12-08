import { useMemo, useState, type ReactNode } from 'react';
import { ArrowRight, Database, Server } from 'lucide-react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented, Slider } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import {
  ARRIVAL_TABLE, CONCEPT, DEFAULT_NOTE, IDEA, MISSIONS, MISSION_ARITHMETIC, PRESETS, PRESET_TABLES, RESULTS_TABLE, WORKLOAD, WORKLOAD_NOTE,
} from './data';
import {
  BACKEND, DEFAULTS, GATEWAY_OPTIONS, L, LIMITER_OPTIONS, PATTERN_OPTIONS, T_END, WIN, simulate,
  type AppId, type SimInput, type SimResult, type Tone,
} from './sim';

const TONE_STYLE: Record<Tone, string> = {
  ok: 'text-emerald-400',
  warn: 'text-amber-400',
  bad: 'text-rose-400',
  neutral: 'text-zinc-100',
};

const ROW_H = 36;
const TICK_H = 9;

function Panel({ title, children, note }: { title: string; children: ReactNode; note?: ReactNode }) {
  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <h3 className="text-xs font-medium text-zinc-100">{title}</h3>
      {children}
      {note && <p className="text-xs text-zinc-500">{note}</p>}
    </div>
  );
}

function SimpleTable({ title, head, rows, note }: { title: string; head: string[]; rows: ReactNode[][]; note?: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-900/40">
      <table className="w-full text-left text-xs">
        <caption className="p-2 text-left font-medium text-zinc-100">{title}</caption>
        <thead>
          <tr className="text-zinc-500">
            {head.map((h) => (
              <th key={h} className="p-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="text-zinc-300">
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-zinc-800 align-top">
              {r.map((c, j) => (
                <td key={j} className={j === 0 ? 'p-2 text-zinc-100' : 'p-2 font-mono tabular-nums'}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {note && <p className="border-t border-zinc-800 p-2 text-xs text-zinc-500">{note}</p>}
    </div>
  );
}

function Timeline({ sim }: { sim: SimResult }) {
  const pct = (t: number) => `${(t / T_END) * 100}%`;
  const bracketEnd = Math.min(T_END, sim.peakAppStart + WIN);
  return (
    <Panel
      title="Arrivals per second: allowed vs 429"
      note="Each tick is one request: emerald allowed, rose got 429. Requests in the same second stack upward. The bracket marks the busiest 60 s for the app with the highest peak."
    >
      <div className="flex gap-2">
        <div className="w-8 shrink-0" />
        <div className="relative h-4 flex-1 font-mono text-[11px] tabular-nums text-zinc-500">
          <span className="absolute left-0">0 s</span>
          <span className="absolute -translate-x-1/2 whitespace-nowrap text-amber-400" style={{ left: pct(WIN) }}>
            window boundary
          </span>
          <span className="absolute right-0">120 s</span>
        </div>
      </div>
      <div className="space-y-1.5">
        {sim.apps.map((app) => {
          const mine = sim.reqs.filter((r) => r.app === app);
          const stack: Record<number, number> = {};
          const isPeak = app === sim.peakAppId;
          return (
            <div key={app} className="flex items-stretch gap-2">
              <span className="w-8 shrink-0 self-center font-mono text-xs tabular-nums text-zinc-400">{app}</span>
              <div className="relative flex-1 rounded-sm border border-zinc-800 bg-zinc-950" style={{ height: ROW_H + (isPeak ? 14 : 0) }}>
                <div
                  className="absolute inset-y-0 border-l border-dashed border-amber-500/70"
                  style={{ left: pct(WIN) }}
                  aria-hidden
                />
                {mine.map((r, k) => {
                  const n = stack[r.t] ?? 0;
                  stack[r.t] = n + 1;
                  return (
                    <span
                      key={k}
                      className={cn('absolute w-[3px] rounded-[1px]', r.allowed ? 'bg-emerald-400' : 'bg-rose-400')}
                      style={{ left: `calc(${pct(r.t)} + 0.5px)`, bottom: 2 + n * (TICK_H + 1), height: TICK_H }}
                      aria-hidden
                    />
                  );
                })}
                {isPeak && sim.peakApp > 0 && (
                  <div
                    className="absolute bottom-0 flex items-center justify-center border-x border-b border-sky-400/70"
                    style={{ left: pct(sim.peakAppStart), width: `${((bracketEnd - sim.peakAppStart) / T_END) * 100}%`, height: 12 }}
                  >
                    <span className="whitespace-nowrap bg-zinc-950 px-1 font-mono text-[11px] tabular-nums text-sky-400">
                      {sim.peakApp} in 60 s · limit {L}
                    </span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

function Door({ sim }: { sim: SimResult }) {
  const gwBoxes = sim.gateways;
  const redis = sim.gw === 'shared' && sim.limiter !== 'none';
  return (
    <Panel title="Front door: apps, gateway copies and backend">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-col gap-1">
          {sim.apps.map((a: AppId) => (
            <span key={a} className="rounded-md border border-zinc-700 px-2 py-0.5 font-mono text-xs tabular-nums text-zinc-300">
              app {a}
            </span>
          ))}
        </div>
        <ArrowRight className="size-3.5 shrink-0 text-sky-400" aria-hidden />
        <div className="flex flex-col gap-1">
          {gwBoxes.map((g) => (
            <div key={g.g} className="rounded-md border border-sky-500/50 bg-sky-500/10 px-2 py-1 text-xs text-sky-300">
              <div className="font-mono tabular-nums">
                G{g.g}
                {sim.gw !== 'one' && <span className="opacity-80"> {g.share}</span>}
              </div>
              {sim.gw === 'local' && sim.limiter !== 'none' && (
                <div className="font-mono text-[11px] tabular-nums text-amber-400">{sim.lim}/min each</div>
              )}
              <div className="font-mono text-[11px] tabular-nums opacity-80">
                {g.allowed} ok · {g.rejected} 429
              </div>
            </div>
          ))}
        </div>
        {redis && (
          <>
            <div className="flex flex-col items-center gap-1 text-[11px] text-sky-400" aria-hidden>
              <span className="w-8 border-t border-dashed border-sky-400" />
            </div>
            <div className="rounded-md border border-dashed border-sky-500/60 px-2 py-1 text-xs text-sky-300">
              <div className="flex items-center gap-1">
                <Database className="size-3.5 opacity-70" aria-hidden />
                Redis
              </div>
              <div className="font-mono text-[11px] tabular-nums">
                +{sim.extraMs} ms · {sim.calls} calls
              </div>
            </div>
          </>
        )}
        <ArrowRight className="size-3.5 shrink-0 text-sky-400" aria-hidden />
        <div
          className={cn(
            'rounded-md border px-2 py-1 text-xs',
            sim.saturated ? 'border-rose-500/60 bg-rose-500/10 text-rose-400' : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
          )}
        >
          <div className="flex items-center gap-1">
            <Server className="size-3.5 opacity-70" aria-hidden />
            Backend {BACKEND}/min
          </div>
          <div className="font-mono text-[11px] tabular-nums">
            busiest {sim.peakAll} in 60 s{sim.saturated ? ' · backend saturated' : ''}
          </div>
        </div>
      </div>
    </Panel>
  );
}

function PerGateway({ sim }: { sim: SimResult }) {
  return (
    <SimpleTable
      title="Per-gateway view"
      head={['Gateway', 'Share of requests', 'Arrived', 'Allowed', '429']}
      rows={sim.gateways.map((g) => [
        `G${g.g}`,
        sim.gw === 'one' ? '100% (routing does not matter)' : g.share,
        String(g.arrivals),
        String(g.allowed),
        String(g.rejected),
      ])}
      note={
        sim.gw === 'local'
          ? `Each copy enforces ${sim.lim} per 60 s per app${sim.limiter === 'token' ? ` (bucket ${sim.bucket}, 1 token every 10 s)` : ''}; G1 takes 6 of every 10 requests, so it rejects first.`
          : undefined
      }
    />
  );
}

export default function Sandbox() {
  const [input, setInput] = useState<SimInput>(DEFAULTS);
  const sim = useMemo(() => simulate(input), [input]);
  const patch = (p: Partial<SimInput>) => setInput((prev) => ({ ...prev, ...p }));

  const limName = LIMITER_OPTIONS.find((o) => o.value === sim.limiter)?.label ?? '';
  const patName = PATTERN_OPTIONS.find((o) => o.value === sim.pattern)?.label ?? '';
  const gwName = GATEWAY_OPTIONS.find((o) => o.value === sim.gw)?.label ?? '';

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
        <div className="mt-2">
          <SimpleTable title={ARRIVAL_TABLE.title} head={ARRIVAL_TABLE.head} rows={ARRIVAL_TABLE.rows} />
        </div>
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
          label="Limiter"
          help="How the gateway decides whether an app is over 20 requests a minute."
          value={limName}
        >
          <Segmented value={sim.limiter} options={LIMITER_OPTIONS} onChange={(limiter) => patch({ limiter })} />
        </ControlField>
        <ControlField
          label="Burst size (b)"
          help="Token bucket only: how many tokens the bucket holds, the most an idle app can send at once."
          value={<span className="font-mono tabular-nums">{sim.limiter === 'token' ? `b = ${sim.b}` : `b = ${sim.b} (unused)`}</span>}
        >
          <Slider aria-label="Burst size" value={sim.b} min={1} max={20} step={1} onChange={(burst) => patch({ burst })} />
        </ControlField>
        <ControlField
          label="Traffic pattern"
          help="Which fixed 2-minute list of arrivals is replayed (table in the description)."
          value={patName}
        >
          <Segmented value={sim.pattern} options={PATTERN_OPTIONS} onChange={(pattern) => patch({ pattern })} />
        </ControlField>
        <ControlField
          label="Gateways"
          help="One copy counting in memory, three copies sharing one Redis counter, or three copies each enforcing a third."
          value={gwName}
        >
          <Segmented value={sim.gw} options={GATEWAY_OPTIONS} onChange={(gw) => patch({ gw })} />
        </ControlField>
      </div>

      <Timeline sim={sim} />
      <Door sim={sim} />
      <PerGateway sim={sim} />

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
          <SimpleTable title={RESULTS_TABLE.title} head={RESULTS_TABLE.head} rows={RESULTS_TABLE.rows} note={RESULTS_TABLE.note} />
        </div>
      </details>
    </div>
  );
}
